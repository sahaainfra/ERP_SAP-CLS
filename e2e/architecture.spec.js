import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { menu, setTheme } from './shell-helpers.js';
import { isolatedCompany } from './fixtures.js';
import { evidence } from './output.js';

// page.route does not see requests that the application's service worker handles: block it so that the answers given here are the ones the page gets.
test.use({ serviceWorkers: 'block' });

async function open(page, roles, path = '/admin/architecture', company = '1') {
  await page.addInitScript((v) => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), { user: 'e2e-arch', roles, company });
  const errors = [];
  // companies known only by id make the shell's background calls (device, presence) answer 4xx; a 5xx or a script error still counts
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource: the server responded with a status of 4\d\d/.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(path);
  return errors;
}

test('administrators read the guide: sections, module map, error codes and the pagination contract', async ({ page }) => {
  const errors = await open(page, 'ITADM');
  await expect(page.getByRole('heading', { name: 'Architecture & API Conventions Guide' })).toBeVisible();
  await expect(page).toHaveTitle(/Architecture/);
  await expect(page.getByRole('heading', { name: '1. Layers' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '4. Request pipeline' })).toBeVisible();
  await expect(page.getByTestId('modules-table').getByText('Reference implementation')).toBeVisible();
  await expect(page.getByTestId('error-codes-table').getByText('VERSION_CONFLICT')).toBeVisible();
  await expect(page.getByText('Maximum page size')).toContainText('200');
  expect(errors).toEqual([]);
});

test('the error-code table filters, shows an empty state and exports a CSV', async ({ page }) => {
  await open(page, 'SYSADM');
  const table = page.getByTestId('error-codes-table');
  await expect(table.getByText('INTERNAL_ERROR')).toBeVisible();
  await page.getByPlaceholder('Filter by code, status or text').fill('409');
  await expect(table.getByText('VERSION_CONFLICT')).toBeVisible();
  await expect(table.getByText('INTERNAL_ERROR')).toHaveCount(0);
  await page.getByPlaceholder('Filter by code, status or text').fill('zzz-none');
  await expect(page.getByRole('heading', { name: 'No error code matches' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear filter' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  expect((await download).suggestedFilename()).toBe('error-codes.csv');
});

test('the table of contents links jump to a section', async ({ page }) => {
  await open(page, 'SYSADM');
  await page.getByRole('navigation', { name: 'On this page' }).getByRole('link', { name: '8. Health' }).click();
  await expect(page).toHaveURL(/#8-health$/);
  const target = page.getByRole('heading', { name: '8. Health' });
  await expect(target).toBeInViewport();
  await expect.poll(() => target.evaluate((heading) => {
    const box = heading.getBoundingClientRect();
    return heading.contains(document.elementFromPoint(box.left + 2, box.top + box.height / 2));
  })).toBe(true);
});

test('other roles get the no-permission state', async ({ page }) => {
  await open(page, 'PM');
  await expect(page.getByTestId('no-permission')).toBeVisible();
  await expect(page.getByTestId('modules-table')).toHaveCount(0);
});

test('navigation shows Architecture for administrators and hides it from other roles', async ({ page }) => {
  await open(page, 'SYSADM', '/admin/feature-flags');
  await expect((await menu(page)).getByRole('link', { name: 'Architecture', exact: true })).toBeVisible();
  await (await menu(page)).getByRole('link', { name: 'Architecture', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/architecture$/);
  const pm = await page.context().newPage();
  await pm.addInitScript((v) => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), { user: 'pm', roles: 'PM', company: '1' });
  await pm.goto('/admin/feature-flags');
  await expect(pm.getByTestId('no-permission')).toBeVisible();
  await expect(pm.getByRole('link', { name: 'Architecture' })).toHaveCount(0);
  await expect(pm.getByRole('link', { name: 'About' })).toHaveCount(0);
});

test('turning the feature flag OFF for the company hides the entry and the guide at once', async ({ page }, info) => {
  const company = String((await isolatedCompany(page.request, 'P008', info)).id);
  await open(page, 'SYSADM', '/admin/architecture', company);
  await expect(page.getByRole('heading', { name: '1. Layers' })).toBeVisible();
  const res = await page.request.patch('/api/v1/core/feature-flags/ff.core.p0101', {
    headers: { 'x-erp-user': 'e2e-arch', 'x-erp-roles': 'SYSADM', 'x-erp-company': company },
    data: { scope: { level: 'company', companyId: Number(company) }, enabled: false, reason: 'e2e: hide the guide' },
  });
  expect(res.status()).toBe(200);
  await page.reload();
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect(page.getByText('ff.core.p0101 is OFF')).toBeVisible();
  await expect((await menu(page)).getByRole('link', { name: 'Architecture', exact: true })).toHaveCount(0);
});

test('a server failure shows an error with the correlation id and a retry', async ({ page }) => {
  await open(page, 'SYSADM', '/admin/architecture');
  await expect(page.getByRole('heading', { name: '1. Layers' })).toBeVisible();
  await page.route('**/api/v1/core/architecture', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on the server.', details: [], correlationId: 'corr-arch-1234' } }) }),
  );
  await page.goto('/admin/architecture');
  await expect(page.getByRole('heading', { name: 'Could not load the architecture guide' })).toBeVisible();
  await expect(page.getByText('corr-arch-1234')).toBeVisible();
  await page.unroute('**/api/v1/core/architecture');
  await page.getByRole('button', { name: 'Try again' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Architecture & API Conventions Guide' })).toBeFocused();
  await expect(page.getByRole('heading', { name: '1. Layers' })).toBeVisible();
});

test('no horizontal scroll with wide fonts, in every theme', async ({ page }) => {
  await open(page, 'SYSADM', '/admin/architecture');
  await expect(page.getByRole('heading', { name: '1. Layers' })).toBeVisible();
  await page.addStyleTag({ content: '* { font-family: Verdana, sans-serif !important; }' });
  for (const theme of ['light', 'dark', 'high-contrast']) {
    await setTheme(page, theme);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, theme).toBeLessThanOrEqual(0);
  }
});

const endpoint = '**/api/v1/core/architecture';
const guide = {
  markdown: '# Architecture\n\n## Reference\n\nInstallation conventions.',
  modules: [{ code: 'core', name: 'Core', routePrefix: '/core', resources: ['about'], tables: [], status: 'Active' }],
  pagination: { limits: { defaultPageSize: 25, maxPageSize: 200 }, request: ['page'], response: '{data, meta}' },
  errorCodes: [
    { code: 'VERSION_CONFLICT', status: 409, meaning: 'Version changed', action: 'Read, then retry' },
    { code: 'MISSING', status: 404, meaning: 'Absent', action: 'Check ID' },
    { code: 'DUPLICATE', status: 409, meaning: 'Already exists', action: 'Find "original"' },
  ],
};

test('P008 reconciles filtered counts, installed modules and exact CSV output', async ({ page }, info) => {
  await page.route(endpoint, (route) => route.fulfill({ json: { data: guide } }));
  await open(page, 'SYSADM');
  await expect(page.getByText('Modules in this installation: 1')).toBeVisible();
  await expect(page.getByTestId('modules-table').locator('tbody tr')).toHaveCount(1);
  const link = page.getByRole('navigation', { name: 'On this page' }).getByRole('link', { name: 'Error codes' });
  expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await link.click();
  const search = page.getByRole('searchbox', { name: 'Filter error codes' });
  const status = page.getByRole('status').filter({ hasText: 'error codes' });
  await expect(status).toHaveText('Showing 3 of 3 error codes');
  await search.fill(' 409 ');
  await expect(status).toHaveText('Showing 2 of 3 error codes');
  const rows = page.getByTestId('error-codes-table').locator('tbody tr');
  await expect(rows.locator('td:first-child')).toHaveText(['VERSION_CONFLICT', 'DUPLICATE']);
  const button = page.getByRole('button', { name: 'Export CSV' });
  for (const control of [search, button]) expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: evidence('docs/erp/screenshots/p008/' + info.project.name + '-filtered.png') });
  const ready = page.waitForEvent('download');
  await button.click();
  const download = await ready;
  expect(download.suggestedFilename()).toBe('error-codes.csv');
  expect(await readFile(await download.path(), 'utf8')).toBe([
    'Code,HTTP status,Meaning,What to do', 'VERSION_CONFLICT,409,Version changed,"Read, then retry"',
    'DUPLICATE,409,Already exists,"Find ""original"""', '',
  ].join('\r\n'));
  await search.fill('unknown');
  await expect(status).toHaveText('Showing 0 of 3 error codes');
  await expect(button).toBeDisabled();
  await page.getByRole('button', { name: 'Clear filter' }).focus();
  await page.keyboard.press('Enter');
  await expect(search).toBeFocused();
  await expect(rows).toHaveCount(3);
});

test('P008 announces loading and distinguishes an empty installation catalog', async ({ page }) => {
  let release;
  const waiting = new Promise((resolve) => { release = resolve; });
  await page.route(endpoint, async (route) => {
    await waiting;
    await route.fulfill({ json: { data: { ...guide, errorCodes: [], modules: [] } } });
  });
  await open(page, 'ITADM');
  try {
    await expect(page.locator('[aria-busy="true"][role="status"]')).toBeVisible();
  } finally {
    release();
  }
  await expect(page.getByText('Modules in this installation: 0')).toBeVisible();
  await expect(page.getByText('Showing 0 of 0 error codes')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'This installation lists no error codes.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Clear filter' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
});
