import { test, expect } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { menu } from './shell-helpers.js';
import { tableWorkbook } from '../src/server/modules/eng/xl-xlsx.js';

const path = '/admin/holidays';
const api = '/api/v1/core/holiday-calendars';
const menuLink = (nav) => nav.getByRole('link', { name: 'Holidays', exact: true });
const file = (rows) => ({
  name: 'holidays.xlsx',
  mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  buffer: tableWorkbook({ columns: ['Date', 'Name', 'Type'].map((key) => ({ label: key, key })), rows }),
});

async function identify(page, fixture, role) {
  await page.addInitScript((id) => localStorage.setItem('erp.dev.identity', JSON.stringify(id)), fixture.identity(role));
}

test('P013 workbook import validates every row, reports counts and recovers from failures', async ({ page }, info) => {
  const company = await isolatedCompany(page.request, 'P013FILE', info);
  await identify(page, company, 'SYSADM');
  await page.goto('/admin/about');
  await menuLink(await menu(page)).click();
  await expect(page).toHaveURL(/\/admin\/holidays$/);
  await expect(page.getByRole('heading', { name: 'No calendar yet' })).toBeVisible();
  const add = page.getByRole('button', { name: 'Add calendar' });
  const dialog = page.getByRole('dialog');
  await add.click();
  await page.keyboard.press('Escape');
  await expect(add).toBeFocused();
  await add.click();
  await dialog.getByLabel('Code').fill('TEST');
  await dialog.getByLabel('Name', { exact: true }).fill('Holiday fixture');
  await dialog.getByLabel(/Reason/).fill('Calendar for import tests');
  await page.route('**' + api, (route) => route.abort('connectionreset'));
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(dialog.getByLabel('Code')).toHaveValue('TEST');
  await page.unroute('**' + api);
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  await page.getByLabel('Year').fill('2027');
  const input = page.locator('input[type=file]');
  const first = { Date: '2027-01-02', Name: 'Synthetic holiday', Type: 'National' };
  await input.setInputFiles(file([first, { ...first, Date: 'wrong' }]));
  await expect(page.getByRole('alert')).toContainText('Row 2');
  await expect(page.getByTestId('holiday-' + first.Date)).toHaveCount(0);
  const fixture = file([first]);
  await input.setInputFiles({ ...fixture, buffer: Buffer.from('invalid workbook') });
  await expect(page.getByRole('alert')).toContainText('readable .xlsx');
  const id = await page.getByTestId('calendar-select').inputValue();
  const endpoint = api + '/' + id + '/import';
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route('**' + endpoint, async (route) => { await gate; await route.continue(); });
  const request = page.waitForRequest((r) => r.url().endsWith(endpoint));
  await input.setInputFiles(fixture);
  try {
    expect((await request).postDataJSON()).toEqual({ rows: [{ date: first.Date, name: first.Name, type: 'national' }] });
    await expect(input).toBeDisabled();
    await expect(page.getByText('Importing holidays…')).toBeVisible();
  } finally { release(); }
  await expect(page.getByText('Imported: 1 added, 0 updated, 0 unchanged.')).toBeVisible();
  await page.unroute('**' + endpoint);
  await input.setInputFiles(fixture);
  await expect(page.getByText('Imported: 0 added, 0 updated, 1 unchanged.')).toBeVisible();
  await input.setInputFiles(file([{ ...first, Name: 'Revised holiday' }]));
  await expect(page.getByText('Imported: 0 added, 1 updated, 0 unchanged.')).toBeVisible();
  const remove = page.getByRole('button', { name: 'Delete Revised holiday' });
  const box = await remove.boundingBox();
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  await page.route('**/core/holidays/*', (route) => route.abort('connectionreset'));
  await remove.click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.unroute('**/core/holidays/*');
  await remove.click();
  await expect(remove).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('P013 lets signed-in PM read company holidays and respects the company flag', async ({ page }, info) => {
  const company = await isolatedCompany(page.request, 'P013VIEW', info);
  const created = await page.request.post(api, { headers: company.headers(), data: { code: 'READ', name: 'Read calendar', reason: 'Access fixture' } });
  expect(created.ok()).toBeTruthy();
  await identify(page, company, 'PM');
  await page.goto(path);
  await expect(page.getByTestId('calendar-select')).toContainText('Read calendar');
  await expect(page.getByRole('button', { name: 'Add calendar' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Add holiday' })).toBeDisabled();
  await expect(page.locator('input[type=file]')).toBeDisabled();
  await expect(menuLink(await menu(page))).toBeVisible();
  const denied = await page.request.post(api, { headers: company.headers('PM'), data: { code: 'DENY', name: 'Denied write', reason: 'Access fixture' } });
  expect(denied.status()).toBe(403);
  const flag = await page.request.patch('/api/v1/core/feature-flags/ff.core.p0103', {
    headers: company.headers(), data: { scope: { level: 'company', companyId: company.id }, enabled: false, reason: 'Verify holiday visibility' },
  });
  expect(flag.ok()).toBeTruthy();
  await page.reload();
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect(menuLink(await menu(page))).toHaveCount(0);
});
