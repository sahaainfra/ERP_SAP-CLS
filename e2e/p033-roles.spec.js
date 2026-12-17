import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { isolatedCompany } from './fixtures.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

test.use({ serviceWorkers: 'block' });
const path = '/admin/roles';
const api = '/api/v1/iam/roles';

async function enter(page, co, role, url = path) {
  await page.addInitScript(v => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), co.identity(role));
  await page.goto(url);
}
async function draft(request, company, code, name) {
  const response = await request.post(api, { headers: company.headers(), data: { code, name, clearance: 'internal' } });
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()).data;
}

test('AC-04 ITADM compares across pages and returns from a role to the audited result page', async ({ page, request }, info) => {
  const co = await isolatedCompany(request, 'P033', info);
  for (let n = 0; n < 26; n++) {
    const suffix = String(n).padStart(2, '0');
    await draft(request, co, 'SAMPLE' + suffix, n ? 'Sample ' + suffix : 'Sample, zero');
  }
  const outside = await draft(request, await isolatedCompany(request, 'P033X', info), 'SAMPLEX', 'Sample outside');
  expect((await request.get(api + '/' + outside.id, { headers: co.headers('ITADM') })).status()).toBe(404);
  await enter(page, co, 'ITADM', '/admin/about');
  await (await menu(page)).getByRole('link', { name: 'Roles', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Search roles' }).fill('sample');
  const phone = page.viewportSize().width < 768;
  if (phone) await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByRole('combobox', { name: 'Kind', exact: true }).selectOption('CUSTOM');
  await page.getByRole('combobox', { name: 'Status', exact: true }).selectOption('DRAFT');
  if (phone) {
    await page.getByRole('combobox', { name: 'Sort by' }).selectOption('-code');
    await page.screenshot({ path: evidence('docs/erp/screenshots/p033/mobile-sheet.png') });
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Filters', exact: true })).toBeFocused();
  } else {
    const heading = page.getByRole('columnheader', { name: 'Code', exact: true });
    await expect(heading).toHaveAttribute('aria-sort', 'ascending');
    await heading.getByRole('button').click();
    await expect(heading).toHaveAttribute('aria-sort', 'descending');
  }
  const first = await (await request.get(api + '?q=sample&filter[kind]=CUSTOM&filter[status]=DRAFT&sort=-code', { headers: co.headers('ITADM') })).json();
  expect(first.meta.total).toBe(26);
  await expect(page.getByText('26 roles, page 1 of 2')).toBeVisible();
  await expect(page.locator('tbody tr a')).toHaveText(first.data.map(r => r.code));
  await page.getByLabel('Select SAMPLE25 to compare').check();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByLabel('Select SAMPLE00 to compare').check();
  await expect(page.getByTestId('role-compare')).toContainText('SAMPLE25 compared with SAMPLE00');
  const link = page.getByRole('link', { name: 'SAMPLE00', exact: true });
  const listUrl = page.url();
  const href = await link.getAttribute('href');
  await link.focus();
  await link.press('Enter');
  await expect(page.getByRole('heading', { name: 'Sample, zero', exact: true })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(listUrl);
  await expect(link).toBeFocused();
  await expect(page.getByLabel('Select SAMPLE00 to compare')).toBeChecked();
  await page.goForward();
  await page.getByRole('button', { name: 'Back to the list' }).click();
  await expect(link).toBeFocused();
  await expect(page.getByRole('button', { name: /^Clone/ })).toHaveCount(0);
  expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.screenshot({ path: evidence('docs/erp/screenshots/p033/after-' + info.project.name + '.png') });
  const audit = page.waitForRequest(req => req.url().endsWith('/core/audit/export-log') && req.method() === 'POST');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('roles.csv');
  expect(await readFile(await file.path(), 'utf8')).toBe('Code,Name,Kind,Status,Category,Clearance,Permissions allowed,People holding it\r\nSAMPLE00,"Sample, zero",CUSTOM,DRAFT,Custom,internal,0,0\r\n');
  expect((await audit).postDataJSON()).toMatchObject({ rows: 1, filters: Object.fromEntries(new URL(listUrl).searchParams) });
  const overshoot = new URL(listUrl);
  overshoot.searchParams.set('page', '99');
  await page.goto(overshoot.href);
  await expect(page).toHaveURL(listUrl);
  await page.goto(href);
  await page.getByRole('button', { name: 'Back to the list' }).click();
  await expect(page).toHaveURL(listUrl);
});

test('AC-05 failed reads hide stale roles and exports; permission and company flag govern entry', async ({ page, context, request }, info) => {
  const co = await isolatedCompany(request, 'P033R', info);
  await enter(page, co, 'ITADM');
  const button = page.getByRole('button', { name: 'Export CSV' });
  await expect(button).toBeEnabled();
  await page.route('**/iam/roles?**', route => route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Role directory unavailable', correlationId: 'p033-read' } } }));
  await page.getByRole('searchbox').fill('nothing-matches');
  await expect(button).toBeDisabled();
  await expect(page.locator('tbody tr')).toHaveCount(0);
  await expect(page.getByRole('alert')).toContainText('p033-read');
  await page.unroute('**/iam/roles?**');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'No roles' })).toBeVisible();
  await expect(button).toBeDisabled();
  const denied = await context.newPage();
  await enter(denied, co, 'PM');
  await expect(denied.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(denied)).getByRole('link', { name: 'Roles', exact: true })).toHaveCount(0);
  const flag = await request.patch('/api/v1/core/feature-flags/ff.iam.p0204', { headers: co.headers(), data: { scope: { level: 'company', companyId: co.id }, enabled: false, reason: 'Role directory fixture' } });
  expect(flag.ok()).toBe(true);
  const off = await context.newPage();
  await enter(off, co, 'ITADM');
  await expect(off.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(off)).getByRole('link', { name: 'Roles', exact: true })).toHaveCount(0);
});
