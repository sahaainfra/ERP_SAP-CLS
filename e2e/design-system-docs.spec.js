import { test, expect } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

const pages = [
  { id: 'p064', path: '/admin/design-system/lists', name: 'List Report', flag: 'ff.ui.p0303' },
  { id: 'p065', path: '/admin/design-system/object-page', name: 'Object Page', flag: 'ff.ui.p0304' },
];

test.use({ serviceWorkers: 'block' });

test('FR-01 P064 P065 styleguide pages open in the administrator shell', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'DOCS', info);
  await page.addInitScript(identity => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), company.identity());
  for (const doc of pages) {
    await page.goto(doc.path);
    await expect(page.getByRole('heading', { level: 1, name: doc.name })).toBeVisible();
    if (doc.id === 'p064') await expect(page.getByText('Total (₹) (masked for you)')).toBeVisible();
    await page.screenshot({ path: evidence('docs/erp/screenshots/' + doc.id + '/' + info.project.name + '.png') });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect((await menu(page)).locator('a[href="' + doc.path + '"]')).toHaveCount(1);
  }
});

test('FR-01 BR-01 P064 live columns match the signed-in schema and recover after failure', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'COLS', info);
  await page.addInitScript(id => localStorage.setItem('erp.dev.identity', JSON.stringify(id)), company.identity());
  const endpoint = '/api/v1/ui/lists/ui.sample_requests';
  const response = await request.get(endpoint, { headers: company.headers() });
  expect(response.ok()).toBeTruthy();
  const { columns } = (await response.json()).data;
  await page.route('**' + endpoint, route => route.fulfill({ status: 500, json: { error: { code: 'UNAVAILABLE', message: 'Temporary schema failure', correlationId: 'docs-retry' } } }));
  await page.goto(pages[0].path);
  await expect(page.getByTestId('correlation-id')).toHaveText('docs-retry');
  const region = page.getByRole('region', { name: 'Columns of ui.sample_requests' });
  await expect(region).toHaveCount(0);
  await page.unroute('**' + endpoint);
  await page.getByRole('button', { name: /try again/i }).click();
  const rows = region.locator('tbody tr');
  await expect(rows).toHaveCount(columns.length);
  for (const [i, col] of columns.entries()) {
    await expect(rows.nth(i).getByRole('cell')).toHaveText([col.key, col.label + (col.masked ? ' (masked for you)' : ''), col.type,
      col.sortable ? 'Yes' : 'No', col.operators.join(', ') || '-', col.total ? 'Yes' : '']);
  }
  await region.focus();
  await expect(region).toBeFocused();
  const reference = page.getByRole('link', { name: 'Open the reference register' });
  expect((await reference.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await reference.press('Enter');
  await expect(page).toHaveURL(/\/admin\/sample-requests$/);
  await page.goBack();
  await expect(region).toBeVisible();
  await page.route('**' + endpoint, route => route.fulfill({ json: { data: { columns: [] } } }));
  await page.reload();
  await expect(page.getByText('No columns are available for this register.')).toBeVisible();
});

test('FR-07 P065 the preview is independent of real connectivity', async ({ page, request, context }, info) => {
  const company = await isolatedCompany(request, 'DEMO', info);
  await page.addInitScript(id => localStorage.setItem('erp.dev.identity', JSON.stringify(id)), company.identity());
  await page.goto(pages[1].path);
  const toggle = page.getByRole('button', { name: 'Show the offline banner' });
  await toggle.press('Enter');
  await expect(page.getByTestId('demo-offline-banner')).toBeVisible();
  await expect(page.getByTestId('offline-banner')).toHaveCount(0);
  await context.setOffline(true);
  await expect(page.getByTestId('offline-banner')).toBeVisible();
  await page.getByRole('button', { name: 'Back online' }).click();
  await expect(page.getByTestId('demo-offline-banner')).toHaveCount(0);
  await expect(page.getByTestId('offline-banner')).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByTestId('offline-banner')).toHaveCount(0);
});

test('AC-01 P064 P065 menus, bookmarks and reference actions follow company flags and role', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'DOCSOFF', info);
  const other = await isolatedCompany(request, 'DOCSON', info);
  await page.addInitScript(id => {
    if (!localStorage.getItem('erp.dev.identity')) localStorage.setItem('erp.dev.identity', JSON.stringify(id));
  }, company.identity('SE'));
  for (const doc of pages) {
    await page.goto(doc.path);
    await expect(page.getByTestId('no-permission')).toBeVisible();
    await expect((await menu(page)).locator('a[href="' + doc.path + '"]')).toHaveCount(0);
  }
  await page.evaluate(id => localStorage.setItem('erp.dev.identity', JSON.stringify(id)), company.identity());
  const disable = async key => {
    const result = await request.patch('/api/v1/core/feature-flags/' + key, { headers: company.headers(),
      data: { scope: { level: 'company', companyId: company.id }, enabled: false, reason: 'Verify documentation page access' } });
    expect(result.ok()).toBeTruthy();
  };
  await disable('ff.ui.p0302');
  for (const doc of pages) {
    await page.goto(doc.path);
    await expect(page.getByRole('heading', { name: doc.name, level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open the reference register' })).toHaveCount(0);
    await disable(doc.flag);
    await page.reload();
    await expect(page.getByTestId('flag-off')).toBeVisible();
    await expect((await menu(page)).locator('a[href="' + doc.path + '"]')).toHaveCount(0);
  }
  await page.evaluate(id => localStorage.setItem('erp.dev.identity', JSON.stringify(id)), other.identity());
  for (const doc of pages) {
    await page.goto(doc.path);
    await expect(page.getByRole('link', { name: 'Open the reference register' })).toBeVisible();
  }
});
