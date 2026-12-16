import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { isolatedCompany } from './fixtures.js';
import { evidence } from './output.js';
import { menu, openSecondaryActions } from './shell-helpers.js';

const path = '/admin/formulas';
test.use({ serviceWorkers: 'block' });

async function open(page, fixture, role = 'SYSADM') {
  await page.addInitScript(v => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), fixture.identity(role));
  await page.goto(path);
}

test('P024 conversion result retains its calculated unit', async ({ page }, info) => {
  const fixture = await isolatedCompany(page.request, 'P024U', info);
  await open(page, fixture);
  await expect(page.getByTestId('formula-tax.gst_split')).toBeVisible();
  await page.screenshot({ path: evidence('docs/erp/screenshots/p024/registry-' + info.project.name + '.png') });
  await page.getByTestId('units-panel').locator(':scope > summary').click();
  await page.getByTestId('conv-from').selectOption('MT');
  await page.getByTestId('conv-to').selectOption('KG');
  await page.getByRole('button', { name: 'Convert', exact: true }).click();
  await expect(page.getByTestId('conv-result')).toContainText('100000.000 KG');
  await page.getByTestId('conv-to').selectOption('MT');
  await expect(page.getByTestId('conv-result')).not.toContainText('100000.000 MT');
});

test('P024 draft validation, retry, export and concurrent edit', async ({ page, request }, info) => {
  const fixture = await isolatedCompany(request, 'P024D', info);
  const code = 'boq.p024_' + info.project.name;
  await open(page, fixture);
  const create = page.getByRole('button', { name: 'New formula', exact: true });
  const dialog = page.getByRole('dialog');
  await create.click();
  await dialog.press('Escape');
  await expect(create).toBeFocused();
  await create.click();
  await dialog.locator('[name=code]').fill(code);
  await dialog.locator('[name=description]').fill('Synthetic amount');
  await dialog.locator('[name=expression]').fill('amount = 1');
  await dialog.locator('[name=outputs]').fill('{}');
  await dialog.locator('[name=reason]').fill('Verify a synthetic draft');
  const save = dialog.getByRole('button', { name: 'Save draft' });
  let writes = 0;
  await page.route('**/core/formulas', async route => {
    writes++;
    await route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Temporary outage', correlationId: 'p024-test' } } });
  }, { times: 1 });
  await save.click();
  await expect(dialog.locator('[name=outputs]')).toBeFocused();
  await expect(dialog.getByText('Use a JSON array.')).toBeVisible();
  expect(writes).toBe(0);
  await dialog.locator('[name=outputs]').fill('[{"name":"amount","type":"money"}]');
  await save.click();
  await expect(dialog.getByRole('alert')).toContainText('p024-test');
  await expect(dialog.locator('[name=expression]')).toHaveValue('amount = 1');
  expect((await save.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await page.screenshot({ path: evidence('docs/erp/screenshots/p024/retry-' + info.project.name + '.png') });
  await save.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('formula-detail')).toContainText(code);
  const search = page.getByRole('searchbox', { name: 'Search formulas', exact: true });
  await search.fill('p024_no_matches');
  await expect(page.getByRole('heading', { name: /no formulas match/i })).toBeVisible();
  await search.fill(code);
  await expect(page.locator('tr[data-testid^="formula-"]')).toHaveCount(1);
  await openSecondaryActions(page);
  const download = page.waitForEvent('download');
  const audit = page.waitForResponse(r => r.url().endsWith('/core/audit/export-log') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('formulas.csv');
  expect(await readFile(await file.path(), 'utf8')).toBe('Code,Description,Owner,Financial,Current version,Latest version,Rounding\r\n' + code + ',Synthetic amount,boq,No,,1,half_up\r\n');
  const logged = await audit;
  expect(logged.ok()).toBeTruthy();
  expect(logged.request().postDataJSON()).toMatchObject({ report: 'formulas.csv', rows: 1, sensitive: true });

  await page.getByRole('button', { name: 'Edit draft' }).click();
  await dialog.locator('[name=description]').fill('Local draft change');
  await dialog.locator('[name=reason]').fill('Verify concurrent edit');
  const versionUrl = '/api/v1/core/formulas/' + code + '/versions/1';
  expect((await request.patch(versionUrl, { headers: fixture.headers(), data: { version: 1, description: 'Another editor saved', reason: 'Concurrent update' } })).ok()).toBeTruthy();
  for (let attempt = 0; attempt < 2; attempt++) {
    await save.click();
    await expect(dialog.getByRole('alert')).toContainText('changed by someone else');
    await expect(dialog.locator('[name=description]')).toHaveValue('Local draft change');
    await expect(save).toBeEnabled();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('P024 menu, direct link, and write controls respect permissions and flag', async ({ page, request }, info) => {
  const fixture = await isolatedCompany(request, 'P024R', info);
  for (const role of ['SYSADM', 'PCMGR', 'PM']) {
    const tab = await page.context().newPage();
    await open(tab, fixture, role);
    if (role === 'SYSADM') await expect(tab.getByRole('button', { name: 'New formula' })).toBeEnabled();
    else if (role === 'PCMGR') await expect(tab.getByRole('button', { name: 'New formula' })).toBeDisabled();
    else await expect(tab.getByTestId('no-permission')).toBeVisible();
    await expect((await menu(tab)).locator('a[href="' + path + '"]')).toHaveCount(role === 'PM' ? 0 : 1);
    await tab.close();
  }
  expect((await request.patch('/api/v1/core/feature-flags/ff.core.p0106', { headers: fixture.headers(), data: {
    scope: { level: 'company', companyId: fixture.id }, enabled: false, reason: 'Verify company flag',
  } })).ok()).toBeTruthy();
  await open(page, fixture);
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(0);
});

test('P024 item conversion factor can be added, rejects duplicates, and retries removal', async ({ page }, info) => {
  const fixture = await isolatedCompany(page.request, 'P024C', info);
  const item = 'P024_' + info.project.name;
  await open(page, fixture);
  const panel = page.getByTestId('units-panel');
  await panel.locator(':scope > summary').click();
  const dialog = page.getByRole('dialog', { name: 'Add a conversion factor' });
  const add = async () => {
    await panel.getByRole('button', { name: 'Add conversion' }).click();
    await dialog.locator('[name=from]').selectOption('BAG');
    await dialog.locator('[name=to]').selectOption('KG');
    await dialog.locator('[name=itemCode]').fill(item);
    await dialog.locator('[name=factor]').fill('50');
    await dialog.locator('[name=reason]').fill('Synthetic cement bag');
    await dialog.getByRole('button', { name: 'Add', exact: true }).click();
  };
  await add();
  await expect(dialog).toBeHidden();
  await panel.getByLabel('Show factors for item').fill(item);
  const remove = panel.getByRole('button', { name: 'Remove BAG to KG for ' + item, exact: true });
  await expect(remove).toBeVisible();
  await add();
  await expect(dialog.getByRole('alert')).toContainText('already a conversion');
  await expect(dialog.locator('[name=factor]')).toHaveValue('50');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(panel.getByRole('alert')).toHaveCount(0);
  await page.route('**/core/uom-conversions/*', route => route.fulfill({
    status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Removal unavailable' } },
  }), { times: 1 });
  await remove.click();
  await expect(panel.getByRole('alert')).toHaveText('Removal unavailable');
  await remove.click();
  await expect(remove).toHaveCount(0);
});
