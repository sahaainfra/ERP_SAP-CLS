import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { isolatedCompany } from './fixtures.js';
import { evidence } from './output.js';
import { menu } from './shell-helpers.js';

test.use({ serviceWorkers: 'block' });

async function enter(page, company, role, url = '/search') {
  await page.addInitScript(actor => localStorage.setItem('erp.dev.identity', JSON.stringify(actor)), company.identity(role));
  await page.goto(url);
}

test('P049 search export recovers from an unavailable page and audits the confirmed query', async ({ page, request }, info) => {
  const co = await isolatedCompany(request, 'P049', info);
  const res = await request.post('/api/v1/iam/org/projects', { headers: co.headers('PM'), data: {
    code: 'ORCHARD', name: 'Orchard Road', type: 'ROAD',
  } });
  expect(res.ok()).toBeTruthy();
  await expect.poll(async () => (await (await request.get('/api/v1/ui/search?q=Orchard&log=0', { headers: co.headers('PM') })).json()).data?.total,
    { timeout: 20000 }).toBe(1);
  await enter(page, co, 'PM', '/search?q=Orchard');
  await expect(page.getByTestId('search-result')).toContainText('Orchard Road');
  const exp = page.getByRole('button', { name: 'Export CSV' });
  await page.screenshot({ path: evidence('docs/erp/screenshots/p049/search-' + info.project.name + '.png') });
  let release;
  const delay = new Promise(resolve => { release = resolve; });
  await page.route('**/ui/search?**', async route => {
    await delay;
    await route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Export temporarily unavailable', correlationId: 'p049-export' } } });
  });
  await exp.click();
  try { await expect(exp).toBeDisabled(); } finally { release(); }
  await expect(page.getByRole('alert')).toContainText('Export temporarily unavailable');
  await expect(page.getByRole('searchbox')).toHaveValue('Orchard');
  await page.unroute('**/ui/search?**');
  const download = page.waitForEvent('download');
  const audit = page.waitForResponse(r => r.url().endsWith('/core/audit/export-log') && r.request().method() === 'POST');
  await exp.click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('search-results.csv');
  const csv = await readFile(await file.path(), 'utf8');
  const reference = await request.get('/api/v1/ui/search?q=Orchard&page=1&pageSize=100&log=0', { headers: co.headers('PM') });
  const { items } = (await reference.json()).data;
  expect(items).toHaveLength(1);
  const [project] = items;
  expect(csv).toBe('Type,Number,Title,Details,Status,Project\r\n' +
    ['Projects', project.code, project.title, project.subtitle, project.status, project.projectCode].join(',') + '\r\n');
  const logged = await audit;
  expect(logged.ok()).toBeTruthy();
  expect(logged.request().postDataJSON()).toMatchObject({ rows: 1, filters: { q: 'Orchard' } });

  const other = await isolatedCompany(request, 'P049X', info);
  await page.getByRole('spinbutton', { name: 'Company' }).fill(String(other.id));
  await expect(page.getByRole('heading', { name: 'Nothing found for "Orchard"' })).toBeVisible();
  await expect(page.getByTestId('search-result')).toHaveCount(0);
  await expect(exp).toBeDisabled();
});

test('P049 field search validates date order and preserves the draft on retry', async ({ page, request }, info) => {
  const co = await isolatedCompany(request, 'P049F', info);
  await enter(page, co, 'SE');
  const form = page.getByRole('search');
  const search = form.getByRole('searchbox');
  await expect(search).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
  await expect((await menu(page)).locator('a[href="/search"]')).toHaveCount(1);
  await page.goto('/search');
  const from = form.getByLabel('Date from');
  const to = form.getByLabel('Date to');
  await to.fill('2026-01-01');
  await from.fill('2026-01-05');
  await search.fill('unmatched049');
  await expect(page.getByRole('alert')).toContainText('End date must be on or after');
  await expect(to).toHaveAttribute('aria-invalid', 'true');
  await expect(from).toHaveValue('2026-01-05');
  await expect(search).toHaveValue('unmatched049');
  await page.route('**/ui/search?**', route => route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Search unavailable', correlationId: 'p049-read' } } }));
  await to.fill('2026-01-08');
  await expect(page.getByRole('alert')).toContainText('p049-read');
  await page.unroute('**/ui/search?**');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Nothing found for "unmatched049"' })).toBeVisible();
  await expect(to).toHaveValue('2026-01-08');
  expect((await form.getByRole('button', { name: 'Search', exact: true }).boundingBox()).height).toBeGreaterThanOrEqual(44);

  const off = await request.patch('/api/v1/core/feature-flags/ff.ui.p0308', { headers: co.headers(), data: {
    scope: { level: 'company', companyId: co.id }, enabled: false, reason: 'Check field search availability',
  } });
  expect(off.ok()).toBeTruthy();
  await page.reload();
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/search"]')).toHaveCount(0);
});

test('P049 saved filters survive a rejected save and a delete conflict', async ({ page, request }, info) => {
  const co = await isolatedCompany(request, 'P049V', info);
  await enter(page, co, 'PM', '/search?q=Road');
  await page.getByRole('button', { name: 'Save these filters' }).click();
  const dialog = page.getByRole('dialog');
  const save = dialog.getByRole('button', { name: 'Save', exact: true });
  await expect(save).toBeDisabled();
  await dialog.getByLabel('Name').fill('My road filters');
  await page.route('**/ui/saved-views', route => route.fulfill({ status: 409, json: { error: { code: 'CONFLICT', message: 'Name already used', correlationId: 'p049-save' } } }));
  await save.click();
  await expect(dialog.getByRole('alert')).toContainText('p049-save');
  await expect(dialog.getByLabel('Name')).toHaveValue('My road filters');
  await page.unroute('**/ui/saved-views');
  await save.click();
  await expect(page.getByTestId('search-notice')).toContainText('Saved');
  await page.getByText(/^Saved filters/).click();
  const remove = page.getByRole('button', { name: 'Delete saved filters My road filters' });
  await page.route('**/ui/saved-views/*', route => route.fulfill({ status: 409, json: { error: { code: 'CONFLICT', message: 'View changed', correlationId: 'p049-version' } } }));
  await remove.click();
  await expect(page.getByRole('alert')).toContainText('p049-version');
  await page.unroute('**/ui/saved-views/*');
  await remove.click();
  await expect(page.getByTestId('search-notice')).toContainText('Deleted');
  await expect(remove).toHaveCount(0);
});
