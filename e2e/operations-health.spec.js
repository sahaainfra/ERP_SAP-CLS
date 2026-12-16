import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { isolatedCompany } from './fixtures.js';
import { menu, openSecondaryActions } from './shell-helpers.js';
import { DatabaseSync } from 'node:sqlite';

test.use({ serviceWorkers: 'block' });

async function open(page, roles, path, companyId, user = 'e2e-health') {
  await page.addInitScript((v) => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), { user, roles, company: companyId });
  const errors = [];
  // companies known only by id make the shell's background calls (device, presence) answer 4xx; a 5xx or a script error still counts
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource: the server responded with a status of 4\d\d/.test(m.text()) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(path);
  return errors;
}

const noOverflow = async (page) => {
  await page.addStyleTag({ content: '* { font-family: Verdana, sans-serif !important; }' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
};

const headers = (roles, companyId, user) => ({ 'x-erp-user': user, 'x-erp-roles': roles, 'x-erp-company': companyId, 'content-type': 'application/json', 'idempotency-key': `e2e-${Math.random().toString(36).slice(2)}` });

test('Operations Health: figures, objectives, alert rules, baseline; a forced error is followed end to end by its correlation ID', async ({ page }, info) => {
  const companyId = String((await isolatedCompany(page.request, 'OPSHEALTH', info)).id);
  const errors = await open(page, 'ITADM', '/admin/operations/health', companyId);
  await expect(page.getByRole('heading', { name: 'Operations Health' })).toBeVisible();
  await expect(page).toHaveTitle(/Operations Health/);
  await expect(page.getByTestId('tile-rpm')).toBeVisible();
  const database = new DatabaseSync('data/e2e.sqlite', { readOnly: true });
  try {
    const { count } = database.prepare("SELECT COUNT(*) AS count FROM core_inbox WHERE status = 'DEAD'").get();
    await expect(page.getByTestId('tile-dlq')).toHaveText(String(count));
  } finally {
    database.close();
  }
  await expect(page.getByTestId('slo-login')).toBeVisible();
  await expect(page.getByTestId('slo-bill_calculation')).toContainText('Calculate a bill');
  // alerts are installation-wide: after the other specs of a full run one may be open (a dead letter, an error spike), so the page must show
  // either the calm state or the count of open alerts in red, matching the store (audit E2E triage)
  const openAlerts = (() => { const d = new DatabaseSync('data/e2e.sqlite', { readOnly: true }); try { return d.prepare("SELECT COUNT(*) AS n FROM core_alerts WHERE status = 'OPEN'").get().n; } finally { d.close(); } })();
  if (openAlerts === 0) await expect(page.getByTestId('no-open-alerts')).toBeVisible();
  else { await expect(page.getByTestId('no-open-alerts')).toHaveCount(0); await expect(page.getByTestId('tile-alerts')).toContainText(String(openAlerts)); }

  await page.locator('summary', { hasText: 'Alert rules' }).click();
  await expect(page.getByTestId('rule-error_spike')).toBeVisible();
  await page.locator('summary', { hasText: 'Performance baseline' }).click();
  await expect(page.getByTestId('baseline-events_list')).toBeVisible();

  await page.getByRole('button', { name: 'Force a test error' }).click();
  const id = page.getByTestId('forced-id').locator('code');
  await expect(id).toHaveText(/.{8,}/);
  const cid = (await id.textContent()).trim();
  await page.getByRole('textbox', { name: 'Correlation ID' }).fill(cid);
  await page.getByRole('button', { name: 'Follow', exact: true }).click();
  const found = page.getByTestId('follow-result');
  await expect(found).toContainText('log lines');
  await expect(found).toContainText('unhandled error');
  await expect(found).toContainText('core.ops.diagnostic');
  await expect(page.getByTestId('waterfall')).toBeVisible();
  const traceId = await page.getByTestId('waterfall').locator('p code').textContent();
  // The background consumer can append spans at any time. Check the exact
  // response used for the download, including the selected trace ID.
  const path = '/api/v1/core/ops/traces/' + traceId + '/otlp';
  const exporting = page.waitForResponse(response =>
    response.request().method() === 'GET' && new URL(response.url()).pathname === path);
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'OTLP JSON' }).click();
  const [download, otlp] = await Promise.all([downloading, exporting]);
  expect(otlp.ok()).toBeTruthy();
  expect(JSON.parse(await readFile(await download.path(), 'utf8'))).toEqual(await otlp.json());
  await noOverflow(page);
  expect(errors.filter((e) => !/500|Failed to load resource/.test(e))).toEqual([]);
});

test('Operations Health: an objective change is a request, approved by the System Administrator', async ({ page, request }, info) => {
  const companyId = String((await isolatedCompany(page.request, 'OPSHEALTH', info)).id);
  const latency = ({ desktop: '250', mobile: '260', tablet: '270' })[info.project.name] ?? '280'; // objectives are shared by every company, so each project asks for its own value
  await open(page, 'ITADM', '/admin/operations/health', companyId, 'e2e-itadm');
  await page.getByTestId('slo-login').getByRole('button', { name: 'Request change' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Target latency (ms)').fill(latency);
  await dialog.getByLabel(/Reason/).fill('tighten the login objective');
  await dialog.getByRole('button', { name: 'Request change' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Change requested' })).toBeVisible();
  const list = await request.get('/api/v1/core/change-requests?filter[type]=ops_config_change', { headers: headers('SYSADM', companyId, 'e2e-sys') });
  const pending = (await list.json()).data.find((r) => r.type === 'ops_config_change');
  expect(pending).toBeTruthy();
  const act = await request.post(`/api/v1/core/change-requests/${pending.id}/act`, { headers: headers('SYSADM', companyId, 'e2e-sys'), data: { action: 'approve', comment: 'ok' } });
  expect(act.status()).toBe(200);
  await page.reload();
  await expect(page.getByTestId('slo-login')).toContainText(`target ${latency} ms`);
});

test('Operations Health: SYSADM views but cannot act; a project manager has no access; the browser reports its errors', async ({ page, context, request }, info) => {
  const companyId = String((await isolatedCompany(page.request, 'OPSHEALTH', info)).id);
  await open(page, 'SYSADM', '/admin/operations/health', companyId, 'e2e-sys');
  await expect(page.getByRole('heading', { name: 'Operations Health' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Force a test error' })).toBeDisabled();
  await openSecondaryActions(page);
  await expect(page.getByRole('button', { name: 'Check alerts now' })).toBeDisabled();

  const pm = await context.newPage();
  await open(pm, 'PM', '/admin/operations/health', companyId, 'e2e-pm');
  await expect(pm.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(pm)).getByRole('link', { name: 'Operations Health', exact: true })).toHaveCount(0);
  await pm.close();

  // A real script error in the browser reaches the server as a redacted report.
  await page.evaluate(() => { setTimeout(() => { throw new Error('e2e-browser-fault PAN ABCDE1234F'); }, 0); });
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await expect.poll(async () => {
    const r = await request.get('/api/v1/core/ops/client-events?type=js_error', { headers: headers('ITADM', companyId, 'e2e-itadm') });
    return JSON.stringify((await r.json()).data);
  }, { timeout: 8000 }).toContain('e2e-browser-fault');
  const all = await (await request.get('/api/v1/core/ops/client-events', { headers: headers('ITADM', companyId, 'e2e-itadm') })).text();
  expect(all).not.toContain('ABCDE1234F');
});

test('P015 reconciles the five-minute sample, handles an empty window and retries a failed read', async ({ page }, info) => {
  const fixture = await isolatedCompany(page.request, 'HLTHKPI', info);
  const path = '/api/v1/core/ops/summary';
  const response = await page.request.get(path, { headers: fixture.headers() });
  expect(response.ok()).toBeTruthy();
  const { data } = await response.json();
  data.generatedAt = '2026-01-01T12:00:00.000Z';
  data.http.last5m = { requests: 25, perMinute: 5, serverErrors: 1, errorRatePct: 4, p50: 0, p95: 10 };
  data.http.topRoutes = [{ route: 'GET /fixture', requests: 25, serverErrors: 1, p50: 0, p95: 10 }];
  let failed = true;
  await page.route('**' + path, route => failed ? route.abort() : route.fulfill({ json: { data } }));
  await open(page, 'SYSADM', '/admin/about', String(fixture.id));
  await (await menu(page)).getByRole('link', { name: 'Operations Health', exact: true }).click();
  const retry = page.getByRole('button', { name: /try again|retry/i });
  await expect(retry).toBeVisible();
  failed = false;
  await retry.click();
  await expect(page.getByTestId('tile-errors')).toHaveText('4%');
  await expect(page.getByTestId('tile-rpm')).toHaveText('5');
  await expect(page.getByTestId('tile-p95')).toHaveText('10 ms');
  const row = page.getByRole('row').filter({ hasText: 'GET /fixture' });
  await expect(row.locator('td')).toHaveText(['GET /fixture', '25', '0 ms', '10 ms', '1']);
  Object.assign(data.http.last5m, { requests: 0, perMinute: 0, serverErrors: 0, errorRatePct: 0, p50: null, p95: null });
  data.http.topRoutes = [];
  await page.reload();
  await expect(page.getByTestId('tile-errors')).toHaveText('No data');
  await expect(page.getByTestId('tile-rpm')).toHaveText('0');
  await expect(page.getByTestId('tile-p95')).toHaveText('-');
  const off = await page.request.patch('/api/v1/core/feature-flags/ff.core.p0107', {
    headers: fixture.headers(), data: { scope: { level: 'company', companyId: fixture.id }, enabled: false, reason: 'exercise health route guard' },
  });
  expect(off.ok()).toBeTruthy();
  await page.reload();
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).getByRole('link', { name: 'Operations Health', exact: true })).toHaveCount(0);
});

test('P015 trace filter clears the previous waterfall and exact span times match the timeline', async ({ page }, info) => {
  const fixture = await isolatedCompany(page.request, 'HLTHTRACE', info);
  const trace = { traceId: 'a'.repeat(32), correlationId: 'health-trace-sample', name: 'Sample trace', status: 'ok', durationMs: 40 };
  const spans = [{ spanId: '1', name: 'Work', kind: 'internal', status: 'ok', offsetMs: 10, durationMs: 20 }];
  await page.route('**/api/v1/core/ops/traces?*', route => route.fulfill({
    json: { data: new URL(route.request().url()).searchParams.has('status') ? [] : [trace] },
  }));
  await page.route('**/api/v1/core/ops/traces/' + trace.traceId, route => route.fulfill({ json: { data: { ...trace, spans } } }));
  await open(page, 'SYSADM', '/admin/operations/health', String(fixture.id));
  await page.locator('summary', { hasText: 'Recent traces' }).click();
  const button = page.getByRole('button', { name: 'Waterfall' });
  await button.focus();
  expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await button.press('Enter');
  const waterfall = page.getByTestId('waterfall');
  await expect(waterfall.locator('thead th').last()).toHaveText('Timeline (0–40 ms)');
  await expect(waterfall.locator('td').nth(1)).toHaveText('10 ms');
  await expect(waterfall.locator('td').nth(2)).toHaveText('20 ms');
  const plot = await waterfall.locator('.health-track').boundingBox();
  const bar = await waterfall.locator('.health-track span').boundingBox();
  expect(Math.abs((bar.x - plot.x) - plot.width / 4)).toBeLessThan(1);
  expect(Math.abs(bar.width - plot.width / 2)).toBeLessThan(1);
  await page.getByRole('combobox', { name: 'Show', exact: true }).selectOption('error');
  await expect(waterfall).toHaveCount(0);
  await expect(button).toHaveCount(0);
});

test('P015 ITADM can retry an alert check and acknowledge an open incident', async ({ page }, info) => {
  const fixture = await isolatedCompany(page.request, 'HLTHACK', info);
  const path = '/api/v1/core/ops/summary';
  const summary = (await (await page.request.get(path, { headers: fixture.headers() })).json()).data;
  const alert = { id: 7001, rule: 'error_spike', severity: 'critical', message: 'Sample spike', status: 'OPEN', firedAt: summary.generatedAt, notified: [] };
  summary.alerts = { open: [alert], recent: [alert] };
  await page.route('**' + path, route => route.fulfill({ json: { data: summary } }));
  let fail = true;
  await page.route('**/ops/evaluate', route => fail ? route.abort() : route.fulfill({ json: { data: { fired: 0 } } }));
  await page.route('**/ops/alerts/7001/acknowledge', route => {
    alert.acknowledgedBy = 'health-operator';
    return route.fulfill({ json: { data: alert } });
  });
  await open(page, 'ITADM', '/admin/operations/health', String(fixture.id));
  const check = page.getByRole('button', { name: 'Check alerts now' });
  await openSecondaryActions(page);
  await check.click();
  await expect(page.locator('.ops-health > [role=alert]')).toBeVisible();
  fail = false;
  await openSecondaryActions(page);
  await check.click();
  await expect(page.getByText('Alert check complete.')).toBeVisible();
  const row = page.getByTestId('alert-7001');
  await expect(page.getByTestId('tile-alerts')).toHaveText('1');
  await row.getByRole('button', { name: 'Acknowledge' }).click();
  await expect(row).toContainText('Open, seen by health-operator');
  await expect(row.getByRole('button')).toHaveCount(0);
});
