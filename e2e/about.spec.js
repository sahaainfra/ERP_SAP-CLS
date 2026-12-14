// Part 00.03 — build information and administrator access.
import { test, expect } from '@playwright/test';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

async function open(page, roles, path = '/admin/about', company = '1') {
  await page.addInitScript((v) => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), { user: 'e2e-about', roles, company });
  const errors = [];
  // companies known only by id make the shell's background calls (device, presence) answer 4xx; a 5xx or a script error still counts
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource: the server responded with a status of 4\d\d/.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(path);
  return errors;
}

test('AC-04 administrators see version, build, commit, environment and applied migrations', async ({ page }) => {
  const errors = await open(page, 'SYSADM');
  await expect(page.getByRole('heading', { name: 'About & Build Information' })).toBeVisible();
  await expect(page).toHaveTitle(/About/);
  await expect(page.getByTestId('about-version')).toHaveText(/^\d+\.\d+\.\d+/);
  await expect(page.getByTestId('about-build')).toHaveText('dev');
  await expect(page.getByText(/Migrations applied \(\d+\)/)).toBeVisible();
  await expect(page.getByText('20261030000004_seed_flag_p0003')).toBeVisible();
  expect(errors).toEqual([]);
});

test('AC-04 IT administrators can view it too', async ({ page }) => {
  await open(page, 'ITADM');
  await expect(page.getByTestId('about-build')).toBeVisible();
});

test('AC-04 other roles get the no-permission state and no build data', async ({ page }) => {
  await open(page, 'PM');
  await expect(page.getByTestId('no-permission')).toBeVisible();
  await expect(page.getByTestId('about-build')).toHaveCount(0);
  await expect((await menu(page)).getByRole('link', { name: 'About', exact: true })).toHaveCount(0);
});

test('the shell navigation moves between Feature Flags and About without a reload', async ({ page }) => {
  await open(page, 'SYSADM', '/admin/feature-flags');
  await expect(page.getByRole('heading', { name: 'Feature Flags' })).toBeVisible();
  await (await menu(page)).getByRole('link', { name: 'About', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/about$/);
  await expect(page.getByTestId('about-build')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Feature Flags' })).toBeVisible();
});

test('AC-04 the build ID never appears on the business-facing flags page', async ({ page }) => {
  await open(page, 'SYSADM', '/admin/feature-flags');
  await expect(page.getByRole('heading', { name: 'Feature Flags' })).toBeVisible();
  await expect(page.getByTestId('about-build')).toHaveCount(0);
});

test('AC-05 no horizontal scroll and the migrations table adapts on a phone', async ({ page }) => {
  await open(page, 'SYSADM');
  await expect(page.getByTestId('about-build')).toBeVisible();
  // Wider fonts (as on Linux runners) must not cause sideways scrolling either.
  await page.addStyleTag({ content: '* { font-family: Verdana, sans-serif !important; }' });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

const endpoint = '/api/v1/core/about';
const report = {
  version: '3.4.5',
  buildId: 'p006-fixture',
  commit: '0123abc',
  environment: 'test',
  builtAt: '2026-06-01T17:10:00.000Z',
  deployedAt: '2026-06-01T17:11:00.000Z',
  node: 'v24.0.0',
  migrations: [
    { id: 'before_target_date', appliedAt: '2026-06-01T18:29:59.999Z' },
    { id: 'target_date_start', appliedAt: '2026-06-01T18:30:00.000Z' },
    { id: 'target_date_end', appliedAt: '2026-06-02T18:29:59.999Z' },
    { id: 'after_target_date', appliedAt: '2026-06-02T18:30:00.000Z' },
  ],
};

test('P006 reconciles totals, migration IDs and inclusive IST date boundaries', async ({ page }, info) => {
  await page.route(endpoint, (route) => route.fulfill({ json: { data: report } }));
  await open(page, 'SYSADM');
  const total = page.getByTestId('about-migration-total');
  const result = page.getByRole('region', { name: 'Migration results' });
  const ids = result.locator('tbody code');
  const search = page.getByRole('searchbox', { name: 'Search migrations' });
  const from = page.getByLabel('Applied from');
  const through = page.getByLabel('Applied through');
  await expect(total).toHaveText('Showing 4 of 4 migrations');
  await expect(ids).toHaveText(report.migrations.map((row) => row.id));
  await expect(page.getByTestId('about-build')).toHaveText(report.buildId);
  await expect(page.getByText('01-Jun-2026 22:40')).toBeVisible();

  await from.fill('2026-06-02');
  await through.fill('2026-06-02');
  await expect(total).toHaveText('Showing 2 of 4 migrations');
  await expect(ids).toHaveText(['target_date_start', 'target_date_end']);
  await expect(result.locator('time').first()).toHaveText('02-Jun-2026 00:00');
  await expect(result.locator('time').first()).toHaveAttribute('datetime', report.migrations[1].appliedAt);
  await expect(result.locator('time').last()).toHaveText('02-Jun-2026 23:59');

  await search.fill('TARGET_DATE_END');
  await expect(total).toHaveText('Showing 1 of 4 migrations');
  await expect(ids).toHaveText(['target_date_end']);
  const clear = page.getByRole('button', { name: 'Clear filters' });
  expect((await clear.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await result.focus();
  await expect(result).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('heading', { name: 'Migrations applied (4)' }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: evidence(`docs/erp/screenshots/p006/${info.project.name}-filtered.png`) });

  await from.fill('2026-06-03');
  await expect(page.getByRole('alert')).toContainText('start date must be on or before');
  await expect(from).toHaveAttribute('aria-invalid', 'true');
  await clear.click();
  await expect(total).toHaveText('Showing 4 of 4 migrations');
  await search.fill('p006-missing-migration');
  await expect(total).toHaveText('Showing 0 of 4 migrations');
  await expect(page.getByText('No migrations match these filters')).toBeVisible();
  await expect(result).toHaveCount(0);
});

test('AC-05 P006 shows a timed load, recovers a failed read and shows an empty ledger', async ({ page }, info) => {
  let continueRead;
  const delay = new Promise((resolve) => { continueRead = resolve; });
  await page.route(endpoint, async (route) => {
    await delay;
    await route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Build information is temporarily unavailable', correlationId: 'p006-retry' } } });
  });
  await open(page, 'ITADM');
  await expect(page.getByRole('status', { name: 'Loading build information' })).toHaveAttribute('aria-busy', 'true');
  continueRead();
  await expect(page.getByRole('alert')).toContainText('p006-retry');
  await page.screenshot({ path: evidence(`docs/erp/screenshots/p006/${info.project.name}-retry.png`) });

  await page.unroute(endpoint);
  await page.route(endpoint, (route) => route.fulfill({ json: { data: { ...report, migrations: [] } } }));
  const retry = page.getByRole('button', { name: 'Try again' });
  expect((await retry.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await retry.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Migrations applied (0)' })).toBeFocused();
  await expect(page.getByText('No migrations have been applied')).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Search migrations' })).toHaveCount(0);
});
