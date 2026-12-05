import { test, expect } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { evidence } from './output.js';
import { menu } from './shell-helpers.js';

const routes = [
  ['p083', '/admin/controls', 'SYSADM', 'Control Points'],
  ['p084', '/admin/reason-codes', 'SYSADM', 'Reason Codes'],
  ['p085', '/controls/exceptions', 'SK', 'Exceptions Register'],
];
for (const [id, path, role, title] of routes) {
  test(id + ' menu, direct entry, and scoped device layout', async ({ page, request }, info) => {
    const company = await isolatedCompany(request, id.toUpperCase(), info);
    await page.addInitScript(identity => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), company.identity(role));
    await page.goto(path);
    await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
    if (id === 'p083') {
      await page.getByTestId('cp-row-CP-ENG-01').getByRole('button', { name: /Open/ }).click();
      await expect(page.getByTestId('cp-edit')).toBeVisible();
    } else if (id === 'p084') {
      await page.getByTestId('rc-row-reverse-WRONG_POSTING').getByRole('button').click();
      await expect(page.getByRole('heading', { name: 'Change WRONG_POSTING' })).toBeVisible();
    } else {
      await expect(page.getByText('No exception yet')).toBeVisible();
    }
    await page.screenshot({ path: evidence('docs/erp/screenshots/' + id + '/' + info.project.name + '.png'), fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(1);
  });
}

test('P084 changing the selected reason loads its fields and retains an offline draft', async ({ page, request, context }, info) => {
  const company = await isolatedCompany(request, 'RCEDIT', info);
  await page.addInitScript(identity => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), company.identity());
  await page.goto('/admin/reason-codes');
  const rows = page.locator('tbody tr');
  await rows.first().getByRole('button').click();
  await rows.nth(1).getByRole('button').click();
  const form = page.getByRole('form');
  await expect(form.locator('[name="code"]')).toHaveValue(await rows.nth(1).locator('code').innerText());
  const label = form.locator('[name="label"]');
  await label.fill('Updated site reason');
  await context.setOffline(true);
  await expect(form.getByRole('button', { name: 'Save' })).toBeDisabled();
  await expect(label).toHaveValue('Updated site reason');
  await context.setOffline(false);
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('rc-notice')).toBeVisible();
  await expect(rows.nth(1)).toContainText('Updated site reason');
});

test('P085 filters survive history and failed exports can be retried', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'EXREG', info);
  await page.addInitScript(identity => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), company.identity('SK'));
  await page.goto('/controls/exceptions?status=DRAFT&sort=oldest');
  const phone = info.project.name === 'mobile';
  if (phone) await page.getByRole('button', { name: 'Filter the exceptions' }).click();
  const emergency = page.locator('form[role=search] select').nth(3);
  await emergency.selectOption('false');
  if (phone) await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await expect(page).toHaveURL(/emergency=false/);
  const filtered = page.url();
  await page.goto(filtered + '&open=9999');
  await page.goBack();
  await expect(page).toHaveURL(filtered);
  const csv = page.getByRole('button', { name: 'Export CSV' });
  await page.route('**/pcs/exceptions/export?*', route => route.abort(), { times: 1 });
  await csv.click();
  await expect(page.getByRole('alert')).toContainText('Try again');
  const download = page.waitForEvent('download');
  await csv.click();
  expect((await download).suggestedFilename()).toBe('exceptions.csv');
});

test('P083–P085 company flag removes menu entries and blocks direct entry', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'PCFLAG', info);
  const response = await request.patch('/api/v1/core/feature-flags/ff.eng.p0404', {
    headers: company.headers(), data: { scope: { level: 'company', companyId: company.id }, enabled: false, reason: 'Verify protocol route gates' },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
  await page.addInitScript(identity => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), company.identity());
  for (const [, path] of routes) {
    await page.goto(path);
    await expect(page.getByTestId('flag-off')).toBeVisible();
    await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(0);
  }
});

test('P083 a rejected change keeps the entered values and an offline form cannot submit', async ({ page, request, context }, info) => {
  const company = await isolatedCompany(request, 'CPEDIT', info);
  await page.addInitScript(identity => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), company.identity());
  await page.goto('/admin/controls');
  await page.getByTestId('cp-row-CP-ENG-01').getByRole('button', { name: /Open/ }).click();
  const form = page.getByTestId('cp-edit');
  const save = form.getByRole('button', { name: 'Save' });
  await form.locator('select[name="mode"]').selectOption('ENFORCE');
  const reason = form.locator('input[name="reason"]');
  await reason.fill('Request a review after observation.');
  await save.click();
  await expect(form.getByRole('alert')).toContainText('14 days');
  await expect(reason).toHaveValue('Request a review after observation.');
  await context.setOffline(true);
  await expect(save).toBeDisabled();
  await context.setOffline(false);
  await save.focus();
  await expect(save).toBeFocused();
  expect((await save.boundingBox()).height).toBeGreaterThanOrEqual(44);
});
