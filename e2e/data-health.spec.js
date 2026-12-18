import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { Worker } from 'node:worker_threads';
import { evidence } from './output.js';
import { menu, setTheme } from './shell-helpers.js';

// The tests below answer API calls themselves (page.route). Once the application's service worker controls the page, Chromium sends its requests through
// the worker and page.route no longer sees them, so whether a test passed depended on when the worker took over: block it for this file.
test.use({ serviceWorkers: 'block' });

// The loading skeleton and history can announce their own status while a run finishes.
const runNotice = (page) => page.getByRole('status').and(page.locator('.notice'));

async function open(page, roles, path = '/admin/data-health', company = '1', user = 'e2e-health') {
  await page.addInitScript((v) => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), { user, roles, company });
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource: the server responded with a status of 4\d\d/.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(path);
  return errors;
}

test('before any run the page lists every check as "not run yet" and offers to run them', async ({ page }) => {
  await page.route('**/integrity/summary', async (route) => {
    const response = await route.fetch();
    const { data } = await response.json();
    const checks = data.checks.map((check) => ({ ...check, last: null }));
    await route.fulfill({ json: { data: { runAt: null, triggeredBy: null, checks } } });
  });
  await open(page, 'ITADM');
  await expect(page.getByRole('heading', { name: 'Database Integrity Report' })).toBeVisible();
  await expect(page).toHaveTitle(/Data Health/);
  const table = page.getByTestId('checks-table');
  await expect(table.getByText('Orphan foreign keys')).toBeVisible();
  await expect(table.getByText('Journals balance')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'No integrity run yet' })).toBeVisible();
  await expect(page.getByTestId('last-run')).toContainText('not been run');
  await expect(page.getByTestId('count-never')).toHaveText(String(await table.locator('tbody tr').count()));
});

// Integrity checks span every company. Give this test a real migrated installation
// isolated from deliberately incomplete fixtures created by earlier specs in a shard.
// Server setup has its own budget, just like the shared Playwright web servers.
test.describe('Clean installation', () => {
  let server;
  let base;
  test.beforeAll(async () => {
    test.setTimeout(60_000);
    server = new Worker(new URL('./integrity-server.js', import.meta.url), { execArgv: [] });
    [base] = await once(server, 'message');
  });
  test.afterAll(async () => { await server?.terminate(); });

  test('ITADM runs the checks: the summary updates, nothing fails, tables with nothing to check say so', async ({ page }) => {
    const errors = await open(page, 'ITADM', `${base}/admin/data-health`);
    await page.getByRole('button', { name: 'Run checks now' }).first().click();
    await expect(runNotice(page)).toContainText('Checks finished');
    await expect(page.getByTestId('count-fail')).toHaveText('0');
    await expect(page.getByTestId('last-run')).toContainText('Last run');
    await expect(page.getByTestId('last-run')).toContainText('e2e-health');
    await expect(page.getByTestId('check-header_line_totals')).toContainText(/Nothing to check yet|Passed/);
    await expect(page.getByTestId('check-invalid_status_values')).toContainText('Passed');
    expect(errors).toEqual([]);
  });
});

test('drill-down: a check\'s history shows its earlier results', async ({ page }) => {
  await open(page, 'ITADM');
  await page.getByRole('button', { name: 'Run checks now' }).first().click();
  await expect(runNotice(page)).toContainText('Checks finished');
  const row = page.getByTestId('check-orphan_foreign_keys');
  await row.getByRole('button', { name: 'History' }).click();
  const history = row.locator('table'); // the nested history table (its header row is hidden in the phone card layout)
  await expect(history).toBeVisible();
  await expect(history.locator('tbody tr').first()).toContainText('e2e-health');
  await row.getByRole('button', { name: 'Hide history' }).click();
  await expect(history).toHaveCount(0);
});

test('SYSADM can read the report but the run button is disabled with a reason', async ({ page }) => {
  await open(page, 'SYSADM');
  await expect(page.getByTestId('checks-table')).toBeVisible();
  const button = page.getByRole('button', { name: 'Run checks now' }).first();
  await expect(button).toBeDisabled();
  await expect(button).toHaveAttribute('title', /Only the IT Administrator/);
});

test('other roles get the no-permission state and no check data; the nav entry is hidden', async ({ page }) => {
  await open(page, 'PM', '/admin/data-health', '1', 'pm-user');
  await expect(page.getByTestId('no-permission')).toBeVisible();
  await expect(page.getByTestId('checks-table')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Data Health' })).toHaveCount(0);
});

test('the report exports a CSV', async ({ page }) => {
  await open(page, 'ITADM');
  await expect(page.getByTestId('checks-table')).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  expect((await download).suggestedFilename()).toBe('data-health.csv');
});

test('turning the feature flag OFF hides the entry and the page at once', async ({ page }, info) => {
  const created = await page.request.post('/api/v1/iam/org/companies', {
    headers: { 'x-erp-user': 'e2e-health', 'x-erp-roles': 'SYSADM', 'x-erp-company': '1', 'idempotency-key': crypto.randomUUID() },
    data: { code: 'DH' + info.project.name.toUpperCase(), legalName: 'Fixture ' + info.project.name, shortName: 'Fixture' },
  });
  expect(created.ok(), await created.text()).toBeTruthy();
  const company = String((await created.json()).data.id);
  await open(page, 'SYSADM', '/admin/data-health', company);
  await expect(page.getByTestId('checks-table')).toBeVisible();
  const res = await page.request.patch('/api/v1/core/feature-flags/ff.core.p0102', {
    headers: { 'x-erp-user': 'e2e-health', 'x-erp-roles': 'SYSADM', 'x-erp-company': company },
    data: { scope: { level: 'company', companyId: Number(company) }, enabled: false, reason: 'e2e: hide data health' },
  });
  expect(res.status()).toBe(200);
  await page.reload();
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Data Health' })).toHaveCount(0);
});

test('a server failure shows the error state with the correlation id and a retry', async ({ page }) => {
  await open(page, 'ITADM');
  await expect(page.getByTestId('checks-table')).toBeVisible();
  await page.route('**/api/v1/core/integrity/summary', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on the server.', details: [], correlationId: 'corr-health-1234' } }) }),
  );
  await page.goto('/admin/data-health');
  await expect(page.getByRole('heading', { name: 'Could not load the integrity report' })).toBeVisible();
  await expect(page.getByText('corr-health-1234')).toBeVisible();
  await page.unroute('**/api/v1/core/integrity/summary');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByTestId('checks-table')).toBeVisible();
});

test('a failing run is reported when the server cannot complete it', async ({ page }) => {
  await open(page, 'ITADM');
  await expect(page.getByTestId('checks-table')).toBeVisible();
  await page.route('**/api/v1/core/integrity/run', (route) =>
    route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'The database is busy.', details: [], correlationId: 'corr-run-5678' } }) }),
  );
  await page.getByRole('button', { name: 'Run checks now' }).first().click();
  await expect(page.getByRole('alert').filter({ hasText: 'Could not run the checks' })).toContainText('corr-run-5678');
  await page.unroute('**/api/v1/core/integrity/run');
  let resume;
  const gate = new Promise((resolve) => { resume = resolve; });
  await page.route('**/api/v1/core/integrity/run', async (route) => {
    await gate;
    await route.continue();
  });
  await page.getByRole('button', { name: 'Run checks now' }).click();
  try {
    await expect(page.getByRole('button', { name: 'Running...' })).toBeDisabled();
    await expect(runNotice(page)).toContainText('Running...');
  } finally {
    resume();
  }
  await expect(runNotice(page)).toContainText('Checks finished');
});

test('no horizontal scroll with wide fonts, in every theme', async ({ page }) => {
  await open(page, 'ITADM');
  await expect(page.getByTestId('checks-table')).toBeVisible();
  await page.addStyleTag({ content: '* { font-family: Verdana, sans-serif !important; }' });
  for (const theme of ['light', 'dark', 'high-contrast']) {
    await setTheme(page, theme);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, theme).toBeLessThanOrEqual(0);
  }
});

test('SYSADM opens Data Health from the role menu', async ({ page }) => {
  await open(page, 'SYSADM', '/admin/about');
  await (await menu(page)).getByRole('link', { name: 'Data Health', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/data-health$/);
  await expect(page.getByTestId('checks-table')).toBeVisible();
});

test('latest results reconcile with history, KPI counts and the downloaded CSV', async ({ page }, info) => {
  const runAt = '2026-12-02T18:45:00Z';
  const triggeredBy = 'fixture-it';
  const checks = [
    ['links', 'Orphan links', 'Critical', 'fail', 12, 2],
    ['status', 'Valid statuses', 'High', 'pass', 18, 0],
    ['journal', 'Journal balance', 'Critical', 'not_applicable', 0, 0],
    ['qty', 'Positive quantity', 'High', null, null, null],
  ].map(([code, name, severity, status, checked, failures]) => ({
    code, name, severity, description: name,
    last: status && { id: code, runAt, triggeredBy, status, checked, failures, samples: failures ? [{ id: 24 }, { id: 36 }] : [] },
  }));
  await page.route('**/integrity/summary', (route) => route.fulfill({ json: { data: { runAt, triggeredBy, checks } } }));
  let available = false;
  await page.route('**/integrity/runs?**', (route) => {
    expect(new URL(route.request().url()).searchParams.get('filter[check_code]')).toBe('links');
    return available
      ? route.fulfill({ json: { data: [checks[0].last] } })
      : route.fulfill({ status: 503, json: { error: { code: 'SERVICE_UNAVAILABLE', message: 'Temporarily unavailable', correlationId: 'history-007' } } });
  });
  await open(page, 'SYSADM');
  for (const key of ['pass', 'fail', 'na', 'never']) await expect(page.getByTestId('count-' + key)).toHaveText('1');
  await expect(page.getByTestId('last-run')).toContainText('03-Dec-2026 00:15 IST by fixture-it');
  await expect(page.getByTestId('check-qty').locator('[data-label="Checked"]')).toHaveText('-');
  await expect(page.getByTestId('check-journal').locator('[data-label="Checked"]')).toHaveText('0');
  await page.screenshot({ path: evidence('docs/erp/screenshots/p007/' + info.project.name + '-report.png') });
  const row = page.getByTestId('check-links');
  const toggle = row.getByRole('button', { name: 'History' });
  const bounds = await toggle.boundingBox();
  expect(bounds.height).toBeGreaterThanOrEqual(44);
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(row.getByRole('alert')).toContainText('history-007');
  available = true;
  await row.getByRole('button', { name: 'Try again' }).focus();
  await page.keyboard.press('Enter');
  await expect(row.getByRole('button', { name: 'Hide history' })).toBeFocused();
  const history = row.locator('table tbody tr');
  await expect(history.locator('td')).toHaveText(['03-Dec-2026 00:15', 'Failed', '12', '2', triggeredBy]);
  await row.locator('summary').click();
  await expect(row.locator('li')).toHaveText(['id: 24', 'id: 36']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  const ready = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const download = await ready;
  expect(await readFile(await download.path(), 'utf8')).toBe([
    'Check,Code,Severity,Result,Checked,Failures,Last run (IST)',
    'Orphan links,links,Critical,Failed,12,2,03-Dec-2026 00:15',
    'Valid statuses,status,High,Passed,18,0,03-Dec-2026 00:15',
    'Journal balance,journal,Critical,Nothing to check yet,0,0,03-Dec-2026 00:15',
    'Positive quantity,qty,High,Not run yet,,,', '',
  ].join('\r\n'));
});
