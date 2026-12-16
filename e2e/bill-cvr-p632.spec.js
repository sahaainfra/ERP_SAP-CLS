import { readFileSync } from 'node:fs';
import { menu } from './shell-helpers.js';
import { axeScan, bigEnough, loadAxe } from './cls-page-helpers.js';
import { test, expect } from '@playwright/test';
import { api, company, db, fill, noOverflow, open, world } from './hse-helpers.js';
import { evidence } from './output.js';

test('P632 CVR register, outputs and role access', async ({ browser, request }, info) => {
  test.setTimeout(120000);
  const tag = 'CV632' + info.project.name[0].toUpperCase();
  const c = await company(request, tag);
  const s = world(c, tag, [['qs', 'QS'], ['pm', 'PM'], ['guard', 'GUARD']]);
  const d = db();
  const path = '/bill/cvr';
  const ids = [];
  const numbers = [];
  for (const period of ['2025-09', '2025-10', '2025-11']) {
    fill(d, 'ctl_facts', { company_id: c, org_project_id: s.A, actual_cost: 1250000, budget_cost: 5000000, resource_type: 'MATERIAL', period_key: period });
    const report = await api(request, c, 'QS', s.u('qs'), 'post', '/bill/reports', { projectId: s.A, period, assessments: {} });
    ids.push(report.id);
    numbers.push(report.docNo);
  }
  const { page } = await open(browser, info, c, 'QS', s.u('qs'), path);
  const list = page.getByTestId('bill-cvr');
  const row = list.locator('a[href="/bill/cvr?id=' + ids[1] + '"]').first();
  await expect(row).toBeVisible();
  await expect(list.locator('a[href="/bill/qs-dashboard"]')).toBeVisible();
  await page.screenshot({ path: evidence('docs/erp/screenshots/p632/' + info.project.name + '.png'), fullPage: true });
  await noOverflow(page);
  const count = list.getByTestId('list-count');
  await expect(count).toContainText('(3)');
  await bigEnough(list);
  await loadAxe(page);
  expect(await axeScan(list)).toEqual([]);
  if (info.project.name === 'mobile') {
    await list.getByTestId('filter-sheet-open').click();
    await expect(list.getByTestId('filter-sheet-close')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(list.getByTestId('filter-sheet-open')).toBeFocused();
  }
  const download = async button => {
    const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
    return readFileSync(await file.path());
  };
  await list.getByRole('checkbox', { name: 'Select ' + numbers[1], exact: true }).check();
  const selected = (await download(list.getByTestId('export-selected-csv'))).toString();
  expect(selected).toContain('2025-10');
  expect(selected).not.toContain('2025-11');
  await page.goto(path + '?page=99&sort=period&filter%5Bstatus%5D=DRAFT');
  await expect(row).toBeVisible();
  await expect(page).not.toHaveURL(/page=99/);
  await expect(list.locator('a[href*="cvr?id="]').first()).toHaveAttribute('href', path + '?id=' + ids[0]);
  const search = list.getByRole('searchbox').first();
  await search.fill('2025-10');
  await expect(count).toContainText('(1)');
  const url = page.url();
  await row.click();
  await expect(page.getByTestId('bill-cvr-object')).toHaveAttribute('data-status', 'DRAFT');
  expect((await download(page.getByTestId('bill-print'))).toString('ascii', 0, 4)).toBe('%PDF');
  await page.goBack();
  await expect(page).toHaveURL(url);
  await expect(search).toHaveValue('2025-10');
  await expect(count).toContainText('(1)');
  const exports = list.getByTestId('export-menu');
  for (const [format, signature] of [['CSV', 'CVR,Project,Month'], ['XLSX', 'PK'], ['PDF', '%PDF']]) {
    if (!(await exports.locator('button').first().isVisible())) await exports.locator('summary').click();
    const data = await download(exports.getByRole('button', { name: format }));
    expect(data.toString('utf8', 0, 80)).toContain(signature);
    if (format === 'CSV') {
      expect(data.toString()).toContain('2025-10');
      expect(data.toString()).not.toContain('2025-09');
    }
    await page.keyboard.press('Escape');
  }
  const views = list.getByTestId('views-menu');
  await views.locator('summary').click();
  await views.getByRole('textbox').fill('October drafts');
  await views.locator('button[type=submit]').click();
  await expect(list.getByTestId('list-notice')).toContainText('saved');
  await search.fill('no-match');
  await expect(count).toContainText('(0)');
  await expect(list.getByRole('heading', { name: 'No results for these filters' })).toBeVisible();
  const pattern = '**/api/v1/bill/reports?**';
  await page.route(pattern, route => route.abort());
  await page.goto(path);
  await expect(list.getByTestId('error-state')).toBeVisible();
  await page.unroute(pattern);
  await list.getByTestId('error-state').getByRole('button').first().click();
  await expect(row).toBeVisible();
  await views.locator('summary').click();
  await views.getByRole('button', { name: 'October drafts', exact: true }).click();
  await expect(search).toHaveValue('2025-10');
  await expect(count).toContainText('(1)');
  await page.goto(path + '?new=1');
  const preview = '**/api/v1/bill/reports/preview';
  await page.route(preview, route => route.abort());
  await page.getByTestId('bill-cvr-project').selectOption(String(s.A));
  const failure = page.getByTestId('bill-cvr-preview-error');
  await expect(failure).toBeVisible();
  await expect(page.getByTestId('bill-cvr-save')).toBeDisabled();
  await page.unroute(preview);
  await failure.getByRole('button').click();
  await expect(page.getByTestId('bill-cvr-preview')).toBeVisible();
  await expect(page.getByTestId('bill-cvr-save')).toBeEnabled();
  const entry = 'a[href="/bill/cvr"]';
  await expect((await menu(page)).locator(entry)).toHaveCount(1);
  await page.context().close();
  const pm = await open(browser, info, c, 'PM', s.u('pm'), path);
  await expect(pm.page.getByTestId('list-count')).toContainText('(3)');
  await expect(pm.page.getByTestId('bill-cvr-new')).toHaveCount(0);
  await expect(pm.page.getByTestId('export-menu')).toHaveCount(0);
  await pm.page.goto(path + '?new=1');
  await expect(pm.page.getByTestId('no-permission')).toBeVisible();
  await pm.context.close();
  const denied = await open(browser, info, c, 'GUARD', s.u('guard'), path);
  await expect(denied.page.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(denied.page)).locator(entry)).toHaveCount(0);
  await denied.context.close();
  await api(request, c, 'SYSADM', 'fixture-admin', 'patch', '/core/feature-flags/ff.bill.p2209', {
    scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify CVR availability',
  });
  const off = await open(browser, info, c, 'QS', s.u('qs'), path);
  await expect(off.page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(off.page)).locator(entry)).toHaveCount(0);
  await off.context.close();
});
