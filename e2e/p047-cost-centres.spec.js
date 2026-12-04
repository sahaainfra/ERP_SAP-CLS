import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { isolatedCompany } from './fixtures.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

test.use({ serviceWorkers: 'block' });
const path = '/admin/cost-centres';
const label = 'Cost & Profit Centres';

async function enter(page, company, role, url = path) {
  await page.addInitScript(identity => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), company.identity(role));
  await page.goto(url);
}
async function create(request, company, entity, role, data) {
  const response = await request.post('/api/v1/iam/org/' + entity, { headers: company.headers(role), data });
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()).data;
}

test('The ITADM list, hierarchy and CSV reconcile within the company', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'CC47', info);
  const outside = await isolatedCompany(request, 'CC47X', info);
  const centre = (co, data) => create(request, co, 'cost-centres', 'ACCMGR', data);
  const group = await centre(company, { code: 'GROUP', name: 'Operations group', type: 'PROFIT' });
  await centre(outside, { code: 'OUT', name: 'Operations outside' });
  const project = await create(request, company, 'projects', 'PM', { code: 'RD', name: 'East road', type: 'ROAD' });
  const expected = ['Code,Name,Kind,Parent,Mapped to,Status'];
  for (let i = 0; i < 26; i++) {
    const code = 'CC' + String(i).padStart(2, '0');
    const name = i === 25 ? 'Operations, final' : 'Operations ' + i;
    await centre(company, { code, name, parentId: group.id, linkedType: 'PROJECT', linkedId: project.id });
    expected.push([code, i === 25 ? '"Operations, final"' : name, 'COST', 'GROUP', 'PROJECT: East road', 'ACTIVE'].join(','));
  }
  await enter(page, company, 'ITADM', '/admin/about');
  await (await menu(page)).getByRole('link', { name: label, exact: true }).click();
  const summary = page.locator('.organisation-summary');
  await expect(summary).toContainText('Matching records: 27');
  await expect(summary).toContainText('Company ' + company.id);
  await expect(summary).toContainText('Retrieved');
  await expect(page.getByRole('button', { name: 'New cost centre' })).toHaveCount(0);
  await page.getByRole('searchbox').fill('Operations');
  await page.getByRole('combobox', { name: 'Kind', exact: true }).selectOption('COST');
  await page.getByRole('combobox', { name: 'Mapped to', exact: true }).selectOption('PROJECT');
  await page.getByRole('combobox', { name: 'Status', exact: true }).selectOption('ACTIVE');
  await expect(summary).toContainText('Operations · Active · Cost centre · Project');
  await expect(summary).toContainText('Matching records: 26');
  await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(25);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByTestId('cost-centres-row-CC25')).toBeVisible();
  await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(1);
  const button = page.getByRole('button', { name: 'Export CSV' });
  expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.screenshot({ path: evidence('docs/erp/screenshots/p047/list-' + info.project.name + '.png') });
  const exporting = url => url.pathname.endsWith('/iam/org/cost-centres') && url.searchParams.get('pageSize') === '200';
  await page.route(exporting, r => r.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Unavailable' } } }));
  await button.click();
  await expect(page.getByRole('alert')).toContainText('CSV export failed');
  await page.unroute(exporting);
  const audit = page.waitForRequest(r => r.url().endsWith('/core/audit/export-log') && r.method() === 'POST');
  const downloading = page.waitForEvent('download');
  await button.click();
  const file = await downloading;
  expect(file.suggestedFilename()).toBe('cost-centres.csv');
  expect(await readFile(await file.path(), 'utf8')).toBe(expected.join('\r\n') + '\r\n');
  expect((await audit).postDataJSON()).toMatchObject({ rows: 26, filters: { q: 'Operations', sort: 'code', 'filter[type]': 'COST', 'filter[linkedType]': 'PROJECT', 'filter[status]': 'ACTIVE' } });
  await page.getByRole('searchbox').fill('no matches');
  await expect(summary).toContainText('Matching records: 0');
  await expect(button).toBeDisabled();
  await page.getByRole('tab', { name: 'List', exact: true }).press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Hierarchy' })).toBeFocused();
  await expect(summary).toContainText('All records · Matching records: 27');
  await expect(page.getByTestId('cc-GROUP').getByTestId('cc-CC25')).toBeVisible();
  await expect(page.getByTestId('cc-OUT')).toHaveCount(0);
  await page.screenshot({ path: evidence('docs/erp/screenshots/p047/hierarchy-' + info.project.name + '.png') });
});

test('Cost centre hierarchy handles failed reads, empty results and access boundaries', async ({ page, context, request }, info) => {
  const company = await isolatedCompany(request, 'CC47R', info);
  await enter(page, company, 'ITADM');
  await expect(page.getByRole('heading', { name: 'No cost centres' })).toBeVisible();
  const url = '**/iam/org/tree';
  await page.route(url, r => r.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Unavailable', correlationId: 'p047-read' } } }));
  await page.getByRole('tab', { name: 'Hierarchy' }).click();
  await expect(page.getByRole('alert')).toContainText('p047-read');
  await expect(page.locator('.organisation-summary')).toHaveCount(0);
  await page.unroute(url);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'No cost or profit centres' })).toBeVisible();
  await expect(page.locator('.organisation-summary')).toContainText('Matching records: 0');
  await expect(page.getByText('Add the first one from the list view.')).toHaveCount(0);
  const denied = await context.newPage();
  await enter(denied, company, 'SUPPLIER');
  await expect(denied.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(denied)).getByRole('link', { name: label, exact: true })).toHaveCount(0);
  const flag = await request.patch('/api/v1/core/feature-flags/ff.iam.p0202', { headers: company.headers(), data: { scope: { level: 'company', companyId: company.id }, enabled: false, reason: 'Cost centre acceptance fixture' } });
  expect(flag.ok()).toBe(true);
  const off = await context.newPage();
  await enter(off, company, 'ITADM');
  await expect(off.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(off)).getByRole('link', { name: label, exact: true })).toHaveCount(0);
});

test('ACCMGR edits a centre and reconciles its inactive and active states', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'CC47M', info);
  await create(request, company, 'cost-centres', 'ACCMGR', { code: 'OPS', name: 'Operations' });
  await enter(page, company, 'ACCMGR');
  await page.getByRole('button', { name: 'Edit OPS' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('input[name=name]').fill('Field operations');
  await dialog.locator('textarea[name=reason]').fill('Reflect the field team assignment');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('cost-centres-row-OPS')).toContainText('Field operations');
  await page.getByRole('button', { name: 'Deactivate OPS' }).click();
  await dialog.locator('textarea[name=reason]').fill('Project is temporarily paused');
  await dialog.getByRole('button', { name: 'Deactivate', exact: true }).click();
  await page.getByRole('combobox', { name: 'Status', exact: true }).selectOption('INACTIVE');
  await expect(page.locator('.organisation-summary')).toContainText('Matching records: 1');
  await expect(page.getByTestId('cost-centres-row-OPS')).toContainText('Inactive');
  await page.getByRole('tab', { name: 'Hierarchy' }).click();
  await expect(page.getByTestId('cc-OPS')).toContainText('Inactive');
  await page.getByRole('tab', { name: 'List', exact: true }).click();
  await page.getByRole('button', { name: 'Activate OPS' }).click();
  await dialog.locator('textarea[name=reason]').fill('Project work has resumed');
  await dialog.getByRole('button', { name: 'Activate', exact: true }).click();
  await expect(page.getByTestId('cost-centres-row-OPS')).toContainText('Active');
  await page.getByRole('combobox', { name: 'Status', exact: true }).selectOption('INACTIVE');
  await expect(page.locator('.organisation-summary')).toContainText('Matching records: 0');
});
