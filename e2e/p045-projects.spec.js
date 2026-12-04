import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { isolatedCompany } from './fixtures.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

test.use({ serviceWorkers: 'block' });
const path = '/admin/projects';
async function enter(page, company, role, route = path) {
  await page.addInitScript(v => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), company.identity(role));
  await page.goto(route);
}
async function create(request, company, entity, data) {
  const response = await request.post('/api/v1/iam/org/' + entity, { headers: company.headers('PM'), data });
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()).data;
}
async function csv(page, button, filename, expected, filters) {
  const downloading = page.waitForEvent('download');
  const audit = page.waitForRequest(r => r.url().endsWith('/core/audit/export-log') && r.method() === 'POST');
  await button.click();
  const file = await downloading;
  expect(file.suggestedFilename()).toBe(filename);
  expect(await readFile(await file.path(), 'utf8')).toBe(expected.join('\r\n') + '\r\n');
  expect((await audit).postDataJSON()).toMatchObject({ report: filename, rows: expected.length - 1, filters });
}
test('Projects and Sites reconcile filtered company and project exports', async ({ page, request }, info) => {
  const c = await isolatedCompany(request, 'P45', info);
  const outside = await isolatedCompany(request, 'P45X', info);
  const bridge = { code: 'BR01', name: 'Bridge renewal', type: 'BRIDGE', startDate: '2028-02-29', endDate: '2028-03-01' };
  const project = await create(request, c, 'projects', bridge);
  await create(request, outside, 'projects', bridge);
  const road = await create(request, c, 'projects', { code: 'RD01', name: 'East road', type: 'ROAD' });
  await create(request, c, 'sites', { projectId: project.id, code: 'A1', name: 'Bank, north', siteType: 'CAMP' });
  await create(request, c, 'sites', { projectId: road.id, code: 'A2', name: 'Road camp', siteType: 'CAMP' });
  await enter(page, c, 'ITADM', '/admin/about');
  await (await menu(page)).getByRole('link', { name: 'Projects & Sites', exact: true }).click();
  const projects = page.locator('section[aria-labelledby="projects-heading"]');
  const sites = page.locator('section[aria-labelledby="sites-heading"]');
  await expect(projects).toContainText('Matching records: 2');
  await expect(sites).toContainText('Matching records: 2');
  await expect(projects).toContainText('Company ' + c.id);
  await expect(projects).toContainText('Retrieved');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: evidence('docs/erp/screenshots/p045/after-' + info.project.name + '.png') });
  await projects.getByRole('combobox', { name: 'Type' }).selectOption('BRIDGE');
  await projects.getByRole('combobox', { name: 'Status' }).selectOption('DRAFT');
  await expect(projects).toContainText('Matching records: 1');
  await expect(projects).toContainText('Draft · Bridge');
  await expect(projects).toContainText('29-Feb-2028');
  await expect(sites).toContainText('Matching records: 2');
  await expect(page.getByRole('button', { name: 'New project' })).toHaveCount(0);
  const exportButton = root => root.getByRole('button', { name: 'Export CSV', exact: true });
  await csv(page, exportButton(projects), 'projects.csv', ['Code,Name,Type,Branch,Client,Project manager,Start,Sites,Status', 'BR01,Bridge renewal,BRIDGE,,,,2028-02-29,1,DRAFT'], { 'filter[type]': 'BRIDGE', 'filter[status]': 'DRAFT' });
  await sites.getByRole('combobox', { name: 'Type' }).selectOption('CAMP');
  await csv(page, exportButton(sites), 'sites.csv', ['Code,Project,Name,Type,Address,In-charge,Geofence,Status', 'A1,BR01,"Bank, north",CAMP,,,NONE,DRAFT', 'A2,RD01,Road camp,CAMP,,,NONE,DRAFT'], { 'filter[siteType]': 'CAMP' });
  const link = projects.getByRole('link', { name: 'BR01' });
  expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await link.focus();
  await link.press('Enter');
  await expect(page.getByRole('heading', { name: /BR01/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Request activation' })).toHaveCount(0);
  await expect(page.locator('.tile')).toContainText(['1', 'Vacant', '29-Feb-2028', '01-Mar-2028']);
  await page.getByRole('tab', { name: 'Details' }).press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Sites' })).toBeFocused();
  const panel = page.getByRole('tabpanel', { name: 'Sites' });
  await expect(panel).toContainText('Project BR01');
  await expect(panel).toContainText('Matching records: 1');
  await panel.getByRole('table').scrollIntoViewIfNeeded();
  await page.screenshot({ path: evidence('docs/erp/screenshots/p045/project-sites-' + info.project.name + '.png') });
  const exportUrl = url => url.pathname.endsWith('/iam/org/sites') && url.searchParams.get('pageSize') === '200';
  await page.route(exportUrl, route => route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Temporary export failure' } } }));
  await exportButton(panel).click();
  await expect(panel.getByRole('alert')).toContainText('CSV export failed');
  await page.unroute(exportUrl);
  await csv(page, exportButton(panel), 'sites.csv', ['Code,Name,Type,Address,In-charge,Geofence,Status', 'A1,"Bank, north",CAMP,,,NONE,DRAFT'], { 'filter[projectId]': String(project.id) });
  await panel.getByRole('searchbox').fill('no match');
  await expect(panel).toContainText('Matching records: 0');
  await expect(exportButton(panel)).toBeDisabled();
});

test('Projects guards its menu and direct link and recovers an unavailable report', async ({ page, context, request }, info) => {
  const c = await isolatedCompany(request, 'P45R', info);
  await create(request, c, 'projects', { code: 'RD01', name: 'Road', type: 'ROAD' });
  await enter(page, c, 'ITADM');
  const projects = page.locator('section[aria-labelledby="projects-heading"]');
  await expect(projects.getByRole('link', { name: 'RD01' })).toBeVisible();
  const url = '**/iam/org/projects?**';
  await page.route(url, route => route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Try later', correlationId: 'p045-read' } } }));
  await projects.getByRole('combobox', { name: 'Type' }).selectOption('ROAD');
  await expect(projects.getByRole('alert')).toContainText('p045-read');
  await expect(projects.getByRole('table')).toHaveCount(0);
  await expect(projects.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
  await page.unroute(url);
  await projects.getByRole('button', { name: 'Try again' }).click();
  await expect(projects.getByRole('link', { name: 'RD01' })).toBeVisible();
  const denied = await context.newPage();
  await enter(denied, c, 'SUPPLIER');
  await expect(denied.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(denied)).getByRole('link', { name: 'Projects & Sites', exact: true })).toHaveCount(0);
  const response = await request.patch('/api/v1/core/feature-flags/ff.iam.p0202', { headers: c.headers(), data: { enabled: false, scope: { level: 'company', companyId: c.id }, reason: 'Project acceptance fixture' } });
  expect(response.ok()).toBe(true);
  const disabled = await context.newPage();
  await enter(disabled, c, 'ITADM');
  await expect(disabled.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(disabled)).getByRole('link', { name: 'Projects & Sites', exact: true })).toHaveCount(0);
});
