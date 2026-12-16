import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { isolatedCompany } from './fixtures.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';
import { toCsv } from '../src/client/platform/format.js';

const path = '/admin/effective-access';
test.use({ serviceWorkers: 'block' });

async function person(request, company) {
  const res = await request.post('/api/v1/iam/users', { headers: company.headers('HRMGR'), data: {
    displayName: 'Test Engineer', email: 'engineer.' + company.id + '@example.com',
  } });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()).data;
}

async function enter(page, company, role, url = path) {
  await page.addInitScript(v => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), company.identity(role));
  await page.goto(url);
}

test('AC-02 P035 ITADM record scope, validation, retry and filtered export', async ({ page, request }, info) => {
  const co = await isolatedCompany(request, 'P035', info);
  const user = await person(request, co);
  await enter(page, co, 'ITADM', path + '?userId=' + user.id);
  const search = page.getByRole('searchbox');
  await search.fill('org.view');
  const row = page.getByTestId('eff-org.view');
  await expect(row).toContainText('Refused');
  await page.screenshot({ path: evidence('docs/erp/screenshots/p035/report-' + info.project.name + '.png') });
  const type = page.getByRole('combobox', { name: 'Record type' });
  const number = page.getByLabel('Record number');
  const reads = [];
  page.on('request', r => { if (r.url().includes('/iam/effective?')) reads.push(r.url()); });
  await type.selectOption('user');
  await expect(row).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Export CSV' })).toHaveCount(0);
  await number.fill('-1');
  await expect(number).toHaveAttribute('aria-invalid', 'true');
  expect(reads).toEqual([]);
  const endpoint = '**/iam/effective?**';
  await page.route(endpoint, route => route.fulfill({ status: 503, json: { error: {
    code: 'UNAVAILABLE', message: 'Temporary reporting failure', correlationId: 'p035-retry',
  } } }));
  await number.fill(String(user.id));
  await expect(page.getByRole('alert')).toContainText('p035-retry');
  await expect(number).toHaveValue(String(user.id));
  await page.unroute(endpoint);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByTestId('eff-record')).toBeVisible();
  await page.getByLabel('Show', { exact: true }).selectOption('refused');
  await expect(row).toContainText('Refused');
  const res = await request.get('/api/v1/iam/effective?userId=' + user.id + '&recordType=user&recordId=' + user.id, { headers: co.headers('ITADM') });
  const data = (await res.json()).data;
  const permissions = data.permissions.filter(p => !p.allowed && (p.key.includes('org.view') || p.description.toLowerCase().includes('org.view')));
  const csv = toCsv(['Permission', 'Result', 'Why', 'Granted by'], permissions.map(p => [p.key, 'Refused', p.reason, '']));
  const download = page.waitForEvent('download');
  const audit = page.waitForResponse(r => r.url().endsWith('/core/audit/export-log') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('effective-permissions.csv');
  expect(await readFile(await file.path(), 'utf8')).toBe(csv);
  const logged = await audit;
  expect(logged.ok()).toBeTruthy();
  expect(logged.request().postDataJSON()).toMatchObject({ rows: permissions.length, sensitive: true, filters: { userId: String(user.id), recordType: 'user', recordId: String(user.id) } });
  await search.fill('no-such-permission');
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
  await type.selectOption('project');
  await expect(number).toHaveValue('');
  await expect(page.getByTestId('eff-record')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('AC-05 P035 untouched form, absent person and cross-company record stay scoped', async ({ page, request }, info) => {
  const co = await isolatedCompany(request, 'P035S', info);
  const other = await isolatedCompany(request, 'P035X', info);
  const own = await person(request, co);
  const foreign = await person(request, other);
  let reads = 0;
  page.on('request', r => { if (r.url().includes('/iam/effective?')) reads++; });
  await enter(page, co, 'ITADM');
  await expect(page.getByRole('heading', { name: 'Choose a person' })).toBeVisible();
  expect(reads).toBe(0);
  const chooser = page.getByLabel('Person', { exact: true });
  await expect(chooser.locator('option[value="' + foreign.id + '"]')).toHaveCount(0);
  await chooser.selectOption(String(own.id));
  // The complete permission list is windowed on large registries.
  await page.getByRole('searchbox').fill('org.view');
  await expect(page.getByTestId('eff-org.view')).toBeVisible();
  expect((await chooser.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await page.getByLabel('Record type').selectOption('user');
  await page.getByLabel('Record number').fill(String(foreign.id));
  await expect(page.getByRole('alert')).toContainText(/does not exist|not found/i);
  await expect(page.getByRole('button', { name: 'Export CSV' })).toHaveCount(0);
  await page.goto(path + '?userId=' + foreign.id);
  await expect(page.getByRole('alert')).toContainText(/does not exist/i);
  await expect(page.getByTestId('eff-org.view')).toHaveCount(0);
  await page.goto(path + '?userId=invalid');
  await expect(page.getByRole('alert')).toContainText('Choose a person');
  await expect(page.getByRole('button', { name: 'Export CSV' })).toHaveCount(0);
});

test('AC-05 P035 permission and company flag govern menu and direct entry', async ({ page, request }, info) => {
  const co = await isolatedCompany(request, 'P035G', info);
  for (const [role, state] of [['ITADM', 'allowed'], ['PM', 'no-permission'], ['ITADM', 'flag-off']]) {
    if (state === 'flag-off') {
      const result = await request.patch('/api/v1/core/feature-flags/ff.iam.p0204', { headers: co.headers(), data: {
        scope: { level: 'company', companyId: co.id }, enabled: false, reason: 'Effective Permissions fixture',
      } });
      expect(result.ok()).toBeTruthy();
    }
    const tab = await page.context().newPage();
    await enter(tab, co, role);
    if (state === 'allowed') await expect(tab.getByRole('heading', { name: 'Effective Permissions', exact: true })).toBeVisible();
    else await expect(tab.getByTestId(state)).toBeVisible();
    await expect((await menu(tab)).locator('a[href="' + path + '"]')).toHaveCount(state === 'allowed' ? 1 : 0);
    await tab.close();
  }
});
