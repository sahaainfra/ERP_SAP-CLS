import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { isolatedCompany } from './fixtures.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

test.use({ serviceWorkers: 'block' });
const path = '/admin/organisation';
const departments = '/api/v1/iam/org/departments';

async function open(page, company, role, url = path) {
  await page.addInitScript(identity => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), company.identity(role));
  await page.goto(url);
}

async function addDepartment(request, company, code, name, kind = 'DEPARTMENT') {
  const response = await request.post(departments, { headers: company.headers('HRMGR'), data: { code, name, kind } });
  expect(response.status(), await response.text()).toBe(201);
}

test('Organisation reconciles company-scoped totals and exports all matching rows and chosen columns', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'ORG44', info);
  const outside = await isolatedCompany(request, 'OTHER44', info);
  await addDepartment(request, outside, 'QA99', 'Quality outside');
  await addDepartment(request, company, 'QADIV', 'Quality division', 'DIVISION');
  const expected = [];
  for (let i = 0; i < 26; i++) {
    const code = 'QA' + String(i).padStart(2, '0');
    const name = i === 25 ? 'Quality, final' : 'Quality ' + i;
    await addDepartment(request, company, code, name);
    expected.push(code + ',' + (i === 25 ? '"Quality, final"' : name) + ',DEPARTMENT,,,ACTIVE');
  }
  await open(page, company, 'ITADM', '/admin/about');
  await (await menu(page)).getByRole('link', { name: 'Organisation', exact: true }).click();
  await expect(page.getByTestId('companies-row-' + company.code)).toBeVisible();
  await expect(page.getByRole('table', { name: 'Companies' }).locator('tbody tr')).toHaveCount(1);
  await page.screenshot({ path: evidence('docs/erp/screenshots/p044/companies-' + info.project.name + '.png') });
  const companiesTab = page.getByRole('tab', { name: 'Companies' });
  await companiesTab.focus();
  await companiesTab.press('ArrowRight');
  await page.getByRole('tab', { name: 'Branches & regions' }).press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Departments' })).toBeFocused();
  await page.getByRole('searchbox', { name: 'Search Departments' }).fill('Quality');
  await page.getByRole('combobox', { name: 'Status' }).selectOption('ACTIVE');
  await page.getByRole('combobox', { name: 'Kind' }).selectOption('DEPARTMENT');
  const summary = page.locator('.organisation-summary');
  await expect(summary).toContainText('Matching records: 26');
  await expect(summary).toContainText('Company ' + company.id);
  await expect(summary).toContainText('Quality · Active · Department');
  await expect(summary).toContainText('Retrieved');
  await expect(page.getByRole('table', { name: 'Departments' }).locator('tbody tr')).toHaveCount(25);
  await expect(page.getByRole('button', { name: 'New department' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByTestId('departments-row-QA25')).toBeVisible();
  await page.getByText('Columns', { exact: true }).click();
  await page.getByRole('group', { name: 'Choose columns' }).getByLabel('Branch').uncheck();
  await page.getByText('Columns', { exact: true }).click();
  const button = page.getByRole('button', { name: 'Export CSV', exact: true });
  expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.screenshot({ path: evidence('docs/erp/screenshots/p044/after-' + info.project.name + '.png') });

  const exportUrl = url => url.pathname === departments && url.searchParams.get('pageSize') === '200';
  await page.route(exportUrl, route => route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Try later' } } }));
  await button.click();
  await expect(page.getByRole('alert')).toContainText('CSV export failed');
  await page.unroute(exportUrl);
  const audit = page.waitForRequest(req => req.url().endsWith('/core/audit/export-log') && req.method() === 'POST');
  const downloading = page.waitForEvent('download');
  await button.click();
  const file = await downloading;
  expect(file.suggestedFilename()).toBe('departments.csv');
  expect(await readFile(await file.path(), 'utf8')).toBe(['Code,Name,Kind,Parent,Head,Status', ...expected, ''].join('\r\n'));
  expect((await audit).postDataJSON()).toMatchObject({ rows: 26, filters: { q: 'Quality', sort: 'code', 'filter[kind]': 'DEPARTMENT', 'filter[status]': 'ACTIVE' } });
  await page.getByRole('searchbox').fill('nothing matches');
  await expect(page.getByRole('heading', { name: 'No departments' })).toBeVisible();
  await expect(summary).toContainText('Matching records: 0');
  await expect(button).toBeDisabled();
});

test('Organisation protects direct and menu access and recovers from a failed report read', async ({ page, context, request }, info) => {
  const company = await isolatedCompany(request, 'ORG44R', info);
  await open(page, company, 'ITADM');
  await expect(page.getByTestId('companies-row-' + company.code)).toBeVisible();
  const url = '**/iam/org/companies?**';
  await page.route(url, route => route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Unavailable', correlationId: 'p044-read' } } }));
  await page.getByRole('combobox', { name: 'Status', exact: true }).selectOption('ACTIVE');
  await expect(page.getByRole('alert')).toContainText('p044-read');
  await expect(page.getByRole('table', { name: 'Companies' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
  await page.unroute(url);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByTestId('companies-row-' + company.code)).toBeVisible();

  const denied = await context.newPage();
  await open(denied, company, 'SUPPLIER');
  await expect(denied.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(denied)).getByRole('link', { name: 'Organisation', exact: true })).toHaveCount(0);
  const flag = await request.patch('/api/v1/core/feature-flags/ff.iam.p0202', { headers: company.headers(), data: { scope: { level: 'company', companyId: company.id }, enabled: false, reason: 'Organisation acceptance fixture' } });
  expect(flag.ok()).toBe(true);
  const disabled = await context.newPage();
  await open(disabled, company, 'ITADM');
  await expect(disabled.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(disabled)).getByRole('link', { name: 'Organisation', exact: true })).toHaveCount(0);
});
