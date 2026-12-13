// Parts 30.01–30.02 (briefs P747–P748): the integration matrix (report) and reconciliation health (overview) at 1280, 768 and 360 px, with
// the release reviewer (IT: runs the checks) and the UAT participant (the auditor: reads and exports; the CFO runs the reconciliation).
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { open, watch } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { baWorld } from './ba-fixture.js';

// P747 IT (the release reviewer) and the auditor; the CFO is refused: the scope and as-of line, the tiles equal to the server, the tabs and
// their panel by keyboard, the matrix's count and its search (a one-letter search said, not ignored), a status with nothing (Clear), the
// export's outcome and its rows equal to the server's matrix, a check that cannot start (no connection) said, a check run to its end, a
// check already running (409) said, a missing run, the probes, the company with no data said as no data (not a broken hand-off).
// P748 the CFO (runs), the auditor and IT (amounts masked); HRMGR is refused: the as-of line, the tiles and the checks' table equal to the
// server (the failed results add up to the run's failing results), the drill from Critical, a check's View all, the search, a search with
// nothing, the export's outcome and its rows (every result of the run), a run that cannot start, a run to its end, a missing run, masked
// amounts, and no reconciliation yet said as no data, for the CFO (Run) and the auditor (who cannot run it).
const small = (page, root) => page.getByTestId(root).locator(':is(button, a, select, input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, summary):visible')
  .evaluateAll((ns) => ns.filter((n) => !n.classList.contains('sr-only')).filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && Math.min(b.width, b.height) < 44; }).map((n) => n.outerHTML.slice(0, 90)));
const noOverflow = (page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const worlds = {};
const worldOf = async (request, info) => { const w = await (worlds[info.project.name] ??= baWorld(request, `b${info.project.name[0]}${Date.now().toString(36).slice(-5)}`)); w.bind(request); return w; };
const as = (browser, info, w, role, path, empty = false) => open(browser, info, empty ? w.empty : w.c, role, `${w.u(role)}${empty ? '-e' : ''}`, path);
const linked = async (page, info, href, n) => { await expect((await menu(page)).locator(`a[href="${href}"]`)).toHaveCount(n); if (info.project.name !== 'desktop') await page.keyboard.press('Escape'); };
const refused = async (browser, info, w, role, path) => {
  const { page, context } = await as(browser, info, w, role, path);
  await expect(page.getByTestId('no-permission')).toBeVisible();
  await linked(page, info, path, 0);
  await context.close();
};
/** The parameters: inline on a desktop or tablet, a bottom sheet on a phone. */
const params = async (page, info, testid) => { if (info.project.name === 'mobile') await page.getByTestId(`${testid}-open`).click(); return page.getByTestId(testid); };
const closeParams = async (page, info, testid) => { if (info.project.name === 'mobile' && await page.getByTestId(`${testid}-close`).isVisible()) await page.getByTestId(`${testid}-close`).click(); };
/** The rows of a CSV the server wrote: the lines between the header and the blank line before the footer. */
const csvRows = (file) => { const lines = readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split('\r\n'); const end = lines.indexOf(''); return lines.slice(1, end < 0 ? undefined : end).length; };
const exportCsv = async (page, item) => {
  await page.getByTestId('ph-more').click();
  const dl = page.waitForEvent('download');
  await page.getByTestId(item).click();
  return (await dl).path();
};

test('FR-01 FR-02 FR-05 BR-01 P747 integration matrix: scope, tiles and table equal to the server, search, export rows, run states, missing run, no data', async ({ browser, request }, info) => {
  test.setTimeout(Number(process.env.P747_TIMEOUT ?? 300_000));
  const w = await worldOf(request, info);
  const I = '/admin/integration-matrix';
  const o = await w.call('ITADM', 'GET', '/tst/integration');
  const it = await as(browser, info, w, 'ITADM', I);
  const page = it.page; const errors = watch(page);
  await linked(page, info, I, 1);
  // the scope and as-of line; the tiles equal to the server's run
  await expect(page.getByTestId('im-asof')).toContainText(`This company · as of`);
  await expect(page.getByTestId('im-asof')).toContainText(`${o.totals.threads} business threads, ${o.totals.edges} event deliveries between modules`);
  await expect(page.getByTestId('im-threads')).toContainText(`${o.totals.threadsPassed} / ${o.totals.threads}`);
  await expect(page.getByTestId('im-edges')).toContainText(`${o.totals.edgesFailed} / ${o.totals.edges}`);
  // the tabs control their panel and move with the arrow keys
  await expect(page.locator('#im-tab-threads')).toHaveAttribute('aria-controls', 'im-panel');
  await page.locator('#im-tab-threads').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#im-tab-matrix')).toBeFocused();
  await expect(page.locator('#im-tab-matrix')).toHaveAttribute('aria-selected', 'true');
  // the matrix says its count; a one-letter search is said, not ignored, and changes nothing
  await expect(page.getByTestId('im-filter-summary')).toContainText(`${o.totals.edges} event delivery(ies).`);
  let panel = await params(page, info, 'im-params');
  await panel.locator('#im-q').fill('b');
  await panel.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(panel.locator('#im-q-error')).toHaveText('Type at least 2 characters to search.');
  await expect(panel.locator('#im-q')).toHaveAttribute('aria-invalid', 'true');
  expect(new URL(page.url()).searchParams.get('q')).toBeNull();
  const ev = await w.call('ITADM', 'GET', '/tst/integration?q=bill.sub.approved');
  await panel.locator('#im-q').fill('bill.sub.approved');
  await panel.getByRole('button', { name: 'Search', exact: true }).click();
  await closeParams(page, info, 'im-params');
  await expect(page.getByTestId('im-filter-summary')).toContainText(`${ev.matrix.total} event delivery(ies) · "bill.sub.approved".`);
  await expect(page.getByTestId('im-edge')).toHaveCount(ev.matrix.total);
  // a status with nothing: said, and Clear brings back every row
  await page.goto(`${I}?tab=matrix&status=FAIL`);
  await expect(page.getByTestId('empty-state')).toBeVisible();
  await page.getByTestId('im-clear').click();
  await expect(page.getByTestId('im-filter-summary')).toContainText(`${o.totals.edges} event delivery(ies).`);
  // the export says its outcome; its rows are the server's matrix (the search is not applied to the file, as the page says)
  await expect(page.getByTestId('im-export-scope')).toContainText('the search is not applied');
  const file = await exportCsv(page, 'im-export-csv');
  await expect(page.getByTestId('im-export-outcome')).toHaveText('Saved the matrix (the latest run) as CSV.');
  expect(csvRows(file)).toBe(o.totals.edges);
  await noOverflow(page);
  expect(await small(page, 'tst-integration')).toEqual([]);
  // a check that cannot start (no connection) is said; then one runs to its end; then one already running (409) is said
  await page.goto(I);
  await page.route('**/api/v1/tst/integration/runs', (r) => (r.request().method() === 'POST' ? r.abort('internetdisconnected') : r.continue()));
  await page.getByTestId('im-run').click();
  await expect(page.getByTestId('im-run-note')).toContainText('The check could not be started');
  await page.unroute('**/api/v1/tst/integration/runs');
  await page.getByTestId('im-run').click();
  await expect(page.getByTestId('im-run-note')).toContainText(/Check ITR-\d+ finished: (Green|Red)\./, { timeout: 90_000 });
  await page.route('**/api/v1/tst/integration/runs', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: { code: 'CONFLICT', message: 'A check is already running for this company; wait for it to finish.' } }) }) : r.continue()));
  await page.getByTestId('im-run').click();
  await expect(page.getByTestId('im-run-note')).toHaveText('A check is already running for this company; this page shows it when it ends.');
  await page.unroute('**/api/v1/tst/integration/runs');
  // a run that does not exist
  await page.goto(`${I}?run=99999999`);
  await expect(page.getByTestId('ai-missing')).toContainText('That run does not exist');
  await page.getByRole('button', { name: 'Show the latest run' }).click();
  await expect(page.getByTestId('im-threads')).toBeVisible();
  // the probes: one row per probe the server holds
  const lat = await w.call('ITADM', 'GET', '/tst/integration');
  await page.goto(`${I}?tab=latency`);
  await expect(page.getByTestId('im-probe-row')).toHaveCount(lat.probes.length);
  await noOverflow(page);
  expect(await small(page, 'tst-integration')).toEqual([]);
  expect(errors).toEqual([]);
  await it.context.close();

  // the auditor reads and exports, and may not run a check
  const aud = await as(browser, info, w, 'AUD', I);
  await expect(aud.page.getByTestId('im-threads')).toBeVisible();
  await expect(aud.page.getByTestId('im-run')).toHaveCount(0);
  await expect(aud.page.getByTestId('ph-more')).toBeVisible();
  await aud.context.close();
  // the company with no business record: no data, said as such (not a broken hand-off)
  const none = await as(browser, info, w, 'ITADM', I, true);
  await expect(none.page.getByTestId('im-nodata')).toContainText('No business record in this company yet');
  await expect(none.page.getByTestId('im-threads')).toContainText('0 / ');
  await noOverflow(none.page);
  await none.context.close();
  await refused(browser, info, w, 'CFO', I);
});

test('FR-01 FR-03 FR-05 BR-01 P748 reconciliation health: tiles and table equal to the server, drills, search, export rows, run states, masked amounts, no data', async ({ browser, request }, info) => {
  test.setTimeout(Number(process.env.P747_TIMEOUT ?? 300_000));
  const w = await worldOf(request, info);
  const R = '/admin/reconciliation-health';
  const h = await w.call('CFO', 'GET', '/tst/reconciliation');
  const failing = await w.call('CFO', 'GET', '/tst/reconciliation?status=FAIL');
  const cfo = await as(browser, info, w, 'CFO', R);
  const page = cfo.page; const errors = watch(page);
  await linked(page, info, R, 1);
  // the as-of line; the tiles equal to the server's run; each with its definition
  await expect(page.getByTestId('rh-asof')).toContainText(`This company · figures as of ${h.run.asOf}`);
  await expect(page.getByTestId('rh-critical')).toContainText(String(h.run.critical));
  await expect(page.getByTestId('rh-critical')).toContainText('differences above tolerance that stop the close or the go-live');
  const failingChecks = h.summary.filter((s) => ['FAIL', 'ERROR'].includes(s.status)).length;
  await expect(page.getByTestId('rh-failing')).toContainText(`${failingChecks} / ${h.summary.length}`);
  await expect(page.getByTestId('rh-trace')).toContainText(String(h.trace.pct));
  // the checks as a table: the failed results add up to the run's failing results
  const failed = h.summary.reduce((a, s) => a + s.failed, 0);
  await page.getByTestId('rh-figures').locator('summary').click();
  await expect(page.getByTestId('rh-t-failed')).toHaveText(String(failed));
  expect(failing.exceptions.total).toBe(failed);
  // the drill from Critical lists the failing results, critical first
  await page.getByTestId('rh-critical').click();
  await expect(page.getByTestId('rh-filter-summary')).toContainText(`${failing.exceptions.total} result(s)`);
  await expect(page.getByTestId('rh-exception').first()).toHaveAttribute('data-severity', 'CRITICAL');
  // a check's View all narrows to it
  const sub = h.summary.find((s) => s.code === 'SUBLEDGER_GL');
  await page.goto(R);
  await page.getByTestId('rh-check').filter({ hasText: sub.label }).getByRole('link', { name: /View all/ }).click();
  await expect(page.getByTestId('rh-filter-summary')).toContainText(sub.label);
  await expect(page.getByTestId('rh-exception').first()).toHaveAttribute('data-check', 'SUBLEDGER_GL');
  // the search: one letter said; a search with nothing said, with Clear
  await page.goto(R);
  let panel = await params(page, info, 'rh-params');
  await panel.locator('#rh-q').fill('z');
  await panel.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(panel.locator('#rh-q-error')).toHaveText('Type at least 2 characters to search.');
  await panel.locator('#rh-q').fill('zzzzqq');
  await panel.getByRole('button', { name: 'Search', exact: true }).click();
  await closeParams(page, info, 'rh-params');
  await expect(page.getByTestId('rh-filter-summary')).toContainText('0 result(s) · Failing only · "zzzzqq".');
  await page.getByTestId('rh-clear').click();
  await expect(page.getByTestId('rh-filter-summary')).toContainText(`result(s) · Failing only.`);
  // the export says its outcome; its rows are every result of the run (passing ones included, as the page says)
  let all = 0; for (const s of ['PASS', 'FAIL', 'INFO', 'SKIPPED', 'ERROR']) all += (await w.call('CFO', 'GET', `/tst/reconciliation?status=${s}`)).exceptions.total;
  await expect(page.getByTestId('rh-export-scope')).toContainText('passing ones included');
  const file = await exportCsv(page, 'rh-export-csv');
  await expect(page.getByTestId('rh-export-outcome')).toHaveText(`Saved the results (${h.run.runNo} · every status) as CSV.`);
  expect(csvRows(file)).toBe(all);
  await noOverflow(page);
  expect(await small(page, 'tst-recon')).toEqual([]);
  // a run that cannot start is said; then a run to its end
  await page.route('**/api/v1/tst/reconciliation/runs', (r) => (r.request().method() === 'POST' ? r.abort('internetdisconnected') : r.continue()));
  await page.getByTestId('rh-run').click();
  await expect(page.getByTestId('rh-run-note')).toContainText('The reconciliation could not be started');
  await page.unroute('**/api/v1/tst/reconciliation/runs');
  await page.getByTestId('rh-run').click();
  await expect(page.getByTestId('rh-run-note')).toContainText(/Reconciliation RCN-\d+ finished: (Green|Red|Pass|Fail)/, { timeout: 90_000 });
  // a run that does not exist
  await page.goto(`${R}?run=99999999`);
  await expect(page.getByTestId('ai-missing')).toContainText('That reconciliation run does not exist');
  await page.getByRole('button', { name: 'Show the latest run' }).click();
  await expect(page.getByTestId('rh-critical')).toBeVisible();
  await noOverflow(page);
  expect(await small(page, 'tst-recon')).toEqual([]);
  expect(errors).toEqual([]);
  await cfo.context.close();

  // IT sees the differences with amounts masked
  const it = await as(browser, info, w, 'ITADM', R);
  await expect(it.page.getByTestId('rh-masked-note')).toBeVisible();
  await it.page.getByTestId('rh-figures').locator('summary').click();
  await expect(it.page.locator('[data-testid="rh-figures-table"] tr[data-code="SUBLEDGER_GL"]')).toContainText('Hidden');
  await it.context.close();
  // no reconciliation yet: the CFO is offered Run; the auditor, who cannot run it, is told it is no data (not zero differences)
  const none = await as(browser, info, w, 'CFO', R, true);
  await expect(none.page.getByTestId('empty-state')).toContainText('No reconciliation has run yet');
  await expect(none.page.getByTestId('rh-run').first()).toBeVisible();
  await none.context.close();
  const viewer = await as(browser, info, w, 'AUD', R, true);
  await expect(viewer.page.getByTestId('empty-state')).toContainText('not zero differences');
  await expect(viewer.page.getByTestId('rh-run')).toHaveCount(0);
  await noOverflow(viewer.page);
  await viewer.context.close();
  await refused(browser, info, w, 'HRMGR', R);
});
