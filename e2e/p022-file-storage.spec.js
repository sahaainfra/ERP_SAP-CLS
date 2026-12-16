import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { isolatedCompany } from './fixtures.js';
import { menu, openSecondaryActions } from './shell-helpers.js';
import { evidence } from './output.js';

test.use({ serviceWorkers: 'block', bypassCSP: true });

async function checkAccessibility(page, scope) {
  await page.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' });
  const problems = await page.evaluate(async selector => {
    const result = await window.axe.run(selector, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] });
    return result.violations.map(issue => ({ id: issue.id, targets: issue.nodes.map(node => node.target) }));
  }, scope);
  expect(problems).toEqual([]);
}

test('P022 settings export, untouched draft, validation and retry', async ({ page }, info) => {
  const fixture = await isolatedCompany(page.request, 'P022', info);
  await page.addInitScript(identity => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), fixture.identity());
  await page.goto('/admin/file-storage');
  const edit = page.getByRole('button', { name: 'Request a change' });
  await expect(edit).toBeEnabled();
  await expect(page.getByTestId('tile-infected')).toHaveText('0');
  await expect(page.getByTestId('setting-document')).toContainText('50');
  if (page.viewportSize().width <= 400) {
    const video = page.getByTestId('setting-video');
    await expect(video.locator('td.num')).toHaveAttribute('data-label', 'Size limit (MB)');
    expect(await video.locator('.file-type-list').evaluate(list =>
      [...list.children].every(chip => chip.getBoundingClientRect().right <= list.getBoundingClientRect().right + 1)
      && list.getBoundingClientRect().right <= document.documentElement.clientWidth)).toBe(true);
  }
  await page.screenshot({ path: evidence('docs/erp/screenshots/p022/page-' + info.project.name + '.png'), fullPage: true });
  await checkAccessibility(page, '.file-settings-page');
  const settings = await page.request.get('/api/v1/core/files/settings', { headers: fixture.headers() });
  const download = page.waitForEvent('download');
  const audit = page.waitForResponse(response => response.url().endsWith('/core/audit/export-log') && response.request().method() === 'POST');
  await openSecondaryActions(page);
  await page.getByRole('button', { name: 'Export settings' }).click();
  const file = await download;
  const logged = await audit;
  expect(logged.ok()).toBeTruthy();
  expect(logged.request().postDataJSON()).toMatchObject({ report: 'file-settings.json', sensitive: true });
  expect(file.suggestedFilename()).toBe('file-settings.json');
  expect(JSON.parse(await readFile(await file.path(), 'utf8'))).toEqual((await settings.json()).data.settings);
  await edit.click();
  const dlg = page.getByRole('dialog');
  await dlg.press('Escape');
  await expect(dlg).toBeHidden();
  await edit.click();
  const reason = dlg.getByLabel(/Reason/);
  await reason.fill('Longer retention for contracts');
  const submit = dlg.getByRole('button', { name: 'Send for approval' });
  expect((await submit.boundingBox()).height).toBeGreaterThanOrEqual(44);
  let writes = 0;
  let allowResponse;
  const delay = new Promise(resolve => { allowResponse = resolve; });
  await page.route('**/core/files/settings/change-requests', async route => {
    writes++;
    if (writes === 1) {
      await delay;
      await route.fulfill({ status: 503, json: { error: { message: 'Temporarily unavailable', code: 'UNAVAILABLE', correlationId: 'p022-retry' } } });
    } else await route.continue();
  });
  await submit.click();
  await expect(dlg.getByRole('alert')).toContainText('Change a file setting');
  expect(writes).toBe(0);
  const types = dlg.getByRole('checkbox');
  for (const input of await types.all()) await input.uncheck();
  await submit.click();
  await expect(dlg.getByRole('alert')).toContainText('Allow at least one file type');
  await expect(types.first()).toBeFocused();
  expect(writes).toBe(0);
  await dlg.getByLabel('.pdf', { exact: true }).check();
  await submit.click();
  await expect(dlg.getByRole('button', { name: 'Saving...' })).toBeDisabled();
  allowResponse();
  await expect(dlg.getByRole('alert')).toContainText('p022-retry');
  await checkAccessibility(page, 'dialog[open]');
  await expect(reason).toHaveValue('Longer retention for contracts');
  await expect(dlg.getByLabel('.pdf', { exact: true })).toBeChecked();
  await page.screenshot({ path: evidence('docs/erp/screenshots/p022/retry-' + info.project.name + '.png') });
  await submit.click();
  await expect(dlg).toBeHidden();
  await expect(page.getByText('Waiting for ITADM')).toBeVisible();
  expect(writes).toBe(2);
  await edit.click();
  await dlg.locator('[name=ttl]').fill('180');
  await reason.fill('Another policy proposal');
  await submit.click();
  await expect(dlg.getByRole('alert')).toContainText('already an open change request');
  await expect(dlg.locator('[name=ttl]')).toHaveValue('180');
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('P022 restricts the menu and direct route by role and company flag', async ({ page }, info) => {
  const fixture = await isolatedCompany(page.request, 'P022R', info);
  const path = '/admin/file-storage';
  const check = async (role, state) => {
    const tab = await page.context().newPage();
    await tab.addInitScript(identity => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), fixture.identity(role));
    await tab.goto(path);
    await expect(tab.getByTestId(state)).toBeVisible();
    await expect(tab.getByTestId('setting-document')).toHaveCount(0);
    await expect(tab.getByRole('button', { name: 'Request a change' })).toHaveCount(0);
    await expect((await menu(tab)).locator('a[href="' + path + '"]')).toHaveCount(0);
    await tab.close();
  };
  await check('PM', 'no-permission');
  const result = await page.request.patch('/api/v1/core/feature-flags/ff.core.p0105', { headers: fixture.headers(), data: {
    scope: { level: 'company', companyId: fixture.id }, enabled: false, reason: 'Verify company-specific file storage access',
  } });
  expect(result.ok()).toBeTruthy();
  await check('SYSADM', 'flag-off');
});

test('P022 rescans a failed file and keeps quarantined files read-only', async ({ page }, info) => {
  const company = await isolatedCompany(page.request, 'P022S', info);
  await page.addInitScript(identity => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), company.identity());
  const row = { id: 22, name: 'memo.pdf', linkedEntity: 'sample_document', linkedId: 8, uploadedBy: 'sys', uploadedAt: '2026-01-01T06:30:00Z', scanStatus: 'ERROR', canRescan: true };
  const quarantined = { ...row, id: 23, name: 'held.pdf', scanStatus: 'INFECTED', canRescan: false };
  let queued = false;
  await page.route('**/core/files/overview', async route => {
    const response = await route.fetch();
    const body = await response.json();
    body.data.attention = queued ? [quarantined] : [row, quarantined];
    body.data.statuses.ERROR.files = queued ? 0 : 1;
    body.data.statuses.INFECTED.files = 1;
    await route.fulfill({ response, json: body });
  });
  let complete;
  const pending = new Promise(resolve => { complete = resolve; });
  await page.route('**/core/files/22/rescan', async route => {
    expect(route.request().method()).toBe('POST');
    await pending;
    queued = true;
    await route.fulfill({ json: { data: { ...row, scanStatus: 'PENDING' } } });
  });
  await page.goto('/admin/about');
  await (await menu(page)).getByRole('link', { name: 'File Storage', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/file-storage$/);
  await expect(page.getByTestId('attention-held.pdf').getByRole('button')).toHaveCount(0);
  const scan = page.getByRole('button', { name: 'Scan memo.pdf again' });
  await scan.click();
  await expect(scan).toBeDisabled();
  await expect(page.getByText('Queuing the file for another scan…')).toBeVisible();
  complete();
  await expect(page.getByText('The file was queued for another scan.')).toBeVisible();
  await expect(page.getByTestId('attention-memo.pdf')).toHaveCount(0);
  await expect(page.getByTestId('attention-held.pdf')).toBeVisible();
});
