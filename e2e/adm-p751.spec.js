// Parts 30.05–30.06 (briefs P751–P752): the security findings (report) and the performance test results (form floorplan) at 1280, 768 and
// 360 px, with the release reviewer (IT: runs the scans, fixes, asks the director about a risk; records the performance runs) and the UAT
// participant (the auditor: records findings and re-tests them, reads the performance runs; the director decides a risk).
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { open, watch } from './hse-helpers.js';
import { menu, openSecondaryActions } from './shell-helpers.js';
import { bcWorld } from './bc-fixture.js';

// P751 IT: the scope line (findings recorded, the latest scan); the list's count and its search (a one-letter search said); the export's
// outcome and its rows equal to the list with the search; Clear; a scan that cannot start said; a critical's risk form offers only a false
// positive (no hidden "accept"); a commit that is not one is said and kept; a finding that does not exist, and the way back. The auditor
// records a finding checked on Save (a short title, a weakness that is not CWE-n), one already recorded (409, said on the title), and one
// whose answer is lost and saved again as one finding; re-tests the fixed high with a note checked on press. The director refuses a risk
// with a written reason (it opens again). The CFO is refused; a company with nothing tested says it is not a clean result.
// P752 IT: the provenance of a run (environment, tool, commit, who); the export's outcome and its rows; a run that does not exist and the
// way to the latest; a filter with nothing is not "no run recorded" (Clear); the auditor reads, the director is refused; a company with
// no run says it is not a pass.
const small = (page, root) => page.getByTestId(root).locator(':is(button, a, select, input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, summary):visible')
  .evaluateAll((ns) => ns.filter((n) => !n.classList.contains('sr-only')).filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && Math.min(b.width, b.height) < 44; }).map((n) => n.outerHTML.slice(0, 90)));
const noOverflow = (page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const worlds = {};
const worldOf = async (request, info) => { const w = await (worlds[info.project.name] ??= bcWorld(request, `c${info.project.name[0]}${Date.now().toString(36).slice(-5)}`)); w.bind(request); return w; };
const as = (browser, info, w, role, path, empty = false) => open(browser, info, empty ? w.empty : w.c, role, `${w.u(role)}${empty ? '-e' : ''}`, path);
const linked = async (page, info, href, n) => { await expect((await menu(page)).locator(`a[href="${href}"]`)).toHaveCount(n); if (info.project.name !== 'desktop') await page.keyboard.press('Escape'); };
const refused = async (browser, info, w, role, path) => {
  const { page, context } = await as(browser, info, w, role, path);
  await expect(page.getByTestId('no-permission')).toBeVisible();
  await linked(page, info, path, 0);
  await context.close();
};
const params = async (page, info, testid) => { if (info.project.name === 'mobile') await page.getByTestId(`${testid}-open`).click(); return page.getByTestId(testid); };
const closeParams = async (page, info, testid) => { if (info.project.name === 'mobile' && await page.getByTestId(`${testid}-close`).isVisible()) await page.getByTestId(`${testid}-close`).click(); };
const csvRows = (file) => { const lines = readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split('\r\n'); const end = lines.indexOf(''); return lines.slice(1, end < 0 ? undefined : end).length; };
const exportCsv = async (page, item) => {
  await page.getByTestId('ph-more').click();
  const dl = page.waitForEvent('download');
  await page.getByTestId(item).click();
  return (await dl).path();
};
/** A figure as the page writes it (digit grouping removed). */
const plain = (loc) => loc.evaluate((e) => e.textContent.replace(/(\d),(?=\d)/g, '$1'));
const busy = (message) => ({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: { code: 'CONFLICT', message } }) });

test('FR-01 FR-02 FR-05 BR-01 P751 security findings: scope, search, export rows, scan failure, gates with evidence, a finding saved once, refusal, no data', async ({ browser, request }, info) => {
  test.setTimeout(Number(process.env.P751_TIMEOUT ?? 300_000));
  const w = await worldOf(request, info);
  const S = '/admin/security-findings';
  const o = await w.call('ITADM', 'GET', '/tst/security');
  const recorded = o.bySeverity.reduce((a, s) => a + s.total, 0);
  const it = await as(browser, info, w, 'ITADM', S);
  const page = it.page; const errors = watch(page);
  await linked(page, info, S, 1);
  // the scope line: the findings recorded and the latest scan; the go-live gate is blocked by the open critical
  await expect.poll(() => plain(page.getByTestId('sx-asof'))).toContain(`This company · ${recorded} finding(s) recorded · latest scan: `);
  await expect(page.getByTestId('tst-security')).toHaveAttribute('data-golive', 'blocked');
  await expect.poll(() => plain(page.getByTestId('sx-filter-summary'))).toContain(`${o.findings.total} finding(s)`);
  // a one-letter search is said, not ignored; a search narrows the list and says it
  const panel = await params(page, info, 'sx-params');
  await panel.locator('#sx-q').fill('c');
  await panel.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(panel.locator('#sx-q-error')).toHaveText('Type at least 2 characters to search.');
  await panel.locator('#sx-q').fill('cache');
  await panel.getByRole('button', { name: 'Search', exact: true }).click();
  await closeParams(page, info, 'sx-params');
  const found = await w.call('ITADM', 'GET', '/tst/security?q=cache');
  expect(found.findings.total).toBeGreaterThan(0);
  await expect.poll(() => plain(page.getByTestId('sx-filter-summary'))).toContain(`${found.findings.total} finding(s) · "cache"`);
  await expect(page.getByTestId('sx-row')).toHaveCount(found.findings.rows.length);
  // the export holds the list (the search included) and says what it saved
  await expect(page.getByTestId('sx-export-scope')).toContainText('the same severity, status, source and search');
  const file = await exportCsv(page, 'sx-export-csv');
  expect(csvRows(file)).toBe(found.findings.total);
  await expect(page.getByTestId('sx-export-outcome')).toContainText(`Saved ${found.findings.total} finding(s) · "cache" as CSV.`);
  await page.getByTestId('sx-clear').click();
  await expect.poll(() => plain(page.getByTestId('sx-filter-summary'))).toContain(`${o.findings.total} finding(s)`);
  await expect(page.getByTestId('sx-clear')).toHaveCount(0);
  await noOverflow(page);
  expect(await small(page, 'tst-security')).toEqual([]);
  // a scan that cannot start is said, and nothing is changed
  await page.route('**/api/v1/tst/security/scans', (r) => r.fulfill(busy('A scan of this kind is running')));
  await page.getByTestId('ph-more').click();
  await page.getByTestId('sx-scan-SAST').click();
  await expect(page.getByTestId('sx-scan-error')).toContainText('scan did not run: A scan of this kind is running. Nothing was changed; run it again.');
  await page.unroute('**/api/v1/tst/security/scans');
  // the critical: its risk form offers only a false positive (a critical is fixed, never accepted); a commit that is not one is said and kept
  await page.goto(`${S}?finding=${w.critical.id}`);
  const fp = page.getByTestId('sx-panel');
  await expect(fp).toContainText(w.critical.findingNo);
  await expect(fp.getByTestId('rk-decision')).toHaveValue('FALSE_POSITIVE');
  await expect(fp.getByTestId('rk-decision').locator('option[value=ACCEPT]')).toHaveCount(0);
  await expect(fp.getByTestId('rk-until')).toHaveCount(0);
  await expect(fp).toContainText('A critical finding is fixed, never accepted');
  await fp.getByTestId('fx-commit').fill('not-a-commit');
  await fp.getByTestId('fx-save').click();
  await expect(fp.getByTestId('sx-panel-errors')).toContainText('Type the commit of the fix: 7 to 40 characters, 0–9 and a–f.');
  await expect(fp.getByTestId('fx-commit')).toHaveValue('not-a-commit');
  await fp.getByTestId('rk-ask').click();
  await expect(fp.getByTestId('sx-panel-errors')).toContainText('Give the reason (at least 5 characters).');
  await noOverflow(page);
  expect(await small(page, 'tst-security')).toEqual([]);
  // a finding that does not exist is said, with the way back to every finding
  await page.goto(`${S}?finding=99999999`);
  await expect(page.getByTestId('ai-missing')).toContainText('That finding does not exist');
  await page.getByRole('button', { name: 'Back to every finding' }).click();
  await expect(page.getByTestId('ai-missing')).toHaveCount(0);
  await expect(page).not.toHaveURL(/finding=/);
  expect(errors).toEqual([]);
  await it.context.close();

  // the auditor (UAT): records a finding checked on Save, one already recorded, and one whose answer is lost (saved again as one finding)
  const aud = await as(browser, info, w, 'AUD', S);
  const ap = aud.page; const audErrors = watch(ap);
  await linked(ap, info, S, 1);
  await openSecondaryActions(ap);
  await ap.getByTestId('sx-record').click();
  const rf = ap.getByTestId('sx-record-form');
  await rf.getByTestId('rf-title').fill('abc');
  await rf.getByTestId('rf-cwe').fill('639');
  await rf.getByTestId('rf-save').click();
  await expect(rf.getByTestId('rf-errors')).toContainText('2 field(s) need attention before saving.');
  await expect(rf.getByTestId('rf-errors')).toContainText('Give the finding a title of at least 5 characters.');
  await expect(rf.getByTestId('rf-errors')).toContainText('Type the weakness like CWE-639, or leave it empty.');
  await rf.getByTestId('rf-title').fill(w.critical.title);
  await rf.getByTestId('rf-endpoint').fill('GET /api/v1/bi/reports');
  await rf.getByTestId('rf-cwe').fill('CWE-89');
  await rf.getByTestId('rf-save').click();
  await expect(rf.getByTestId('rf-errors')).toContainText('The same finding is already recorded.');
  await expect(rf.getByTestId('rf-errors')).toContainText('Already recorded with this title and endpoint');
  await expect(rf.getByTestId('rf-title')).toHaveValue(w.critical.title);
  const title = `${w.T} Session token in a URL`;
  await rf.getByTestId('rf-title').fill(title);
  let lost = true;
  await ap.route('**/api/v1/tst/security/findings', async (r) => { if (r.request().method() !== 'POST' || !lost) return r.continue(); lost = false; await r.fetch(); return r.abort('connectionreset'); });
  await rf.getByTestId('rf-save').click();
  await expect(rf.getByTestId('rf-errors')).toContainText('That was not saved');
  await expect(rf.getByTestId('rf-title')).toHaveValue(title);
  await rf.getByTestId('rf-save').click();
  await expect(ap.getByTestId('sx-notice')).toContainText(/Finding \S+ recorded\./);
  await ap.unroute('**/api/v1/tst/security/findings');
  const mine = await w.call('AUD', 'GET', `/tst/security?status=OPEN&q=${encodeURIComponent('Session token')}`);
  expect(mine.findings.rows.filter((f) => f.title === title)).toHaveLength(1);
  // the re-test of the fixed high: the note is checked on press (the buttons are not silently disabled); it closes the finding
  await ap.goto(`${S}?finding=${w.high.id}`);
  const hp = ap.getByTestId('sx-panel');
  await expect(hp.getByTestId('sx-panel-status')).toHaveAttribute('data-status', 'FIXED');
  await expect(hp.getByTestId('rt-pass')).toBeEnabled();
  await hp.getByTestId('rt-pass').click();
  await expect(hp.getByTestId('sx-panel-errors')).toContainText('Say what the re-test did (at least 5 characters).');
  await hp.getByTestId('rt-note').fill('Another employee id is refused with 403 now');
  await hp.getByTestId('rt-pass').click();
  await expect(hp.getByTestId('sx-panel-notice')).toHaveText(`Finding ${w.high.findingNo} re-tested and closed.`);
  await expect(hp.getByTestId('sx-panel-status')).toHaveAttribute('data-status', 'CLOSED');
  await noOverflow(ap);
  expect(await small(ap, 'tst-security')).toEqual([]);
  expect(audErrors).toEqual([]);
  await aud.context.close();

  // the director refuses the medium's accepted risk with a written reason (no fixed text); the finding is open again
  const dir = await as(browser, info, w, 'DIR', `${S}?finding=${w.medium.id}`);
  const dp = dir.page.getByTestId('sx-panel');
  await linked(dir.page, info, S, 1);
  await dp.getByTestId('sx-reject').click();
  await dp.getByTestId('dc-send').click();
  await expect(dp.getByTestId('sx-panel-errors')).toContainText('Say why (at least 5 characters).');
  await dp.getByTestId('dc-reason').fill('Clear the cache on sign-out before go-live');
  await dp.getByTestId('dc-send').click();
  await expect(dp.getByTestId('sx-panel-notice')).toHaveText(`The decision on finding ${w.medium.findingNo} is refused; it is open again.`);
  await expect(dp.getByTestId('sx-panel-status')).toHaveAttribute('data-status', 'OPEN');
  expect((await w.call('DIR', 'GET', `/tst/security/findings/${w.medium.id}`)).status).toBe('OPEN');
  expect(await small(dir.page, 'tst-security')).toEqual([]);
  await dir.context.close();

  await refused(browser, info, w, 'CFO', S);
  // a company with nothing scanned, reviewed or reported: not tested, never a clean go-live
  const none = await as(browser, info, w, 'AUD', S, true);
  await expect(none.page.getByTestId('tst-security')).toHaveAttribute('data-golive', 'untested');
  await expect(none.page.getByTestId('sx-nodata')).toContainText('this is not a clean result');
  await expect(none.page.getByTestId('sx-critical')).toContainText('Not tested');
  await expect(none.page.getByTestId('sx-authz')).toContainText('No scan');
  await expect(none.page.getByTestId('sx-asof')).toContainText('0 finding(s) recorded · no scan has run yet');
  await noOverflow(none.page);
  expect(await small(none.page, 'tst-security')).toEqual([]);
  await none.context.close();
});

test('FR-03 FR-04 BR-01 P752 performance test results: provenance, export rows, missing run, a filter with nothing, refusal, no data', async ({ browser, request }, info) => {
  test.setTimeout(Number(process.env.P751_TIMEOUT ?? 300_000));
  const w = await worldOf(request, info);
  const P = '/admin/performance-tests';
  const o = await w.call('ITADM', 'GET', '/tst/perf');
  const it = await as(browser, info, w, 'ITADM', `${P}?run=${w.fail.id}`);
  const page = it.page; const errors = watch(page);
  await linked(page, info, P, 1);
  await expect.poll(() => plain(page.getByTestId('pf-asof'))).toContain(`This company · ${o.runs.total} run(s) recorded · each journey judged against the SLOs in force`);
  // the provenance of the selected run: environment, tool, commit and who recorded it
  await expect(page.getByTestId('pf-results')).toHaveAttribute('data-run', w.fail.runNo);
  await expect(page.getByTestId('pf-provenance')).toContainText(`${w.fail.runNo} · environment staging · NODE · commit abc1234 · recorded by ${w.u('ITADM')}`);
  await expect(page.getByTestId('pf-machine')).toHaveText('4 vCPU · 8 GB · Node 24');
  await expect(page.getByTestId('pf-result').and(page.locator('[data-status=FAIL]'))).toHaveCount(1);
  await expect(page.locator('[data-testid=pf-run-table] a[aria-current=true]')).toHaveText(w.fail.runNo);
  // the export holds the run's journeys and says what it saved
  await expect(page.getByTestId('pf-export-scope')).toContainText(`the journeys of run ${w.fail.runNo}`);
  const file = await exportCsv(page, 'pf-export-csv');
  expect(csvRows(file)).toBe(w.fail.results.length);
  await expect(page.getByTestId('pf-export-outcome')).toContainText(`Saved the ${w.fail.results.length} journey(s) of run ${w.fail.runNo} as CSV.`);
  await noOverflow(page);
  expect(await small(page, 'tst-perf')).toEqual([]);
  // a run that does not exist is said in the page, with the way to the latest run
  await page.goto(`${P}?run=99999999`);
  await expect(page.getByTestId('ai-missing')).toContainText('That run does not exist');
  await page.getByRole('button', { name: 'Show the latest run' }).click();
  await expect(page.getByTestId('ai-missing')).toHaveCount(0);
  await expect(page.getByTestId('pf-provenance')).toBeVisible();
  // a filter with nothing is not "no run recorded"
  await page.goto(`${P}?profile=SOAK&result=FAIL`);
  await expect(page.getByTestId('pf-nodata')).toHaveCount(0);
  await expect.poll(() => plain(page.getByTestId('pf-filter-summary'))).toContain('0 run(s) · Soak · ');
  await page.getByTestId('pf-clear').click();
  await expect.poll(() => plain(page.getByTestId('pf-filter-summary'))).toContain(`${o.runs.total} run(s)`);
  const panel = await params(page, info, 'pf-params');
  await panel.getByTestId('pf-f-result').selectOption('FAIL');
  await closeParams(page, info, 'pf-params');
  await expect(page.getByTestId('pf-run')).toHaveCount(1);
  await expect(page.getByTestId('pf-run')).toHaveAttribute('data-result', 'FAIL');
  await noOverflow(page);
  expect(await small(page, 'tst-perf')).toEqual([]);
  expect(errors).toEqual([]);
  await it.context.close();

  // the auditor reads the runs (no export); the director is refused
  const aud = await as(browser, info, w, 'AUD', P);
  await linked(aud.page, info, P, 1);
  await expect(aud.page.getByTestId('pf-provenance')).toContainText('commit');
  await expect(aud.page.getByTestId('pf-export-scope')).toHaveCount(0);
  expect(await small(aud.page, 'tst-perf')).toEqual([]);
  await aud.context.close();
  await refused(browser, info, w, 'DIR', P);
  // a company with no run: no SLO measured, not a pass
  const none = await as(browser, info, w, 'AUD', P, true);
  await expect(none.page.getByTestId('pf-nodata')).toContainText('this is not a pass');
  await expect(none.page.getByTestId('tst-perf')).toHaveAttribute('data-verdict', 'NOT_TESTED');
  await noOverflow(none.page);
  await none.context.close();
});
