// Parts 30.03–30.04 (briefs P749–P750): the page completion audit (report) and test coverage (report) at 1280, 768 and 360 px, with the
// release reviewer (IT: scans, records and fixes, syncs the catalogue) and the UAT participant (the auditor: reads and exports; the page's
// owner, the HR manager, decides a reschedule).
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { open, watch } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { bbWorld } from './bb-fixture.js';

// P749 IT: the scope line names the latest run; the list's count and its search (a one-letter search said, not ignored); a status with
// nothing (Clear); the export's outcome and its rows equal to the list (with the search, and every page: no longer cut at 200); a scan
// that cannot start and one already running said; a page code that is not in the inventory; a defect marked fixed after its check; a
// manual audit checked on Save (a failed point's note, a defect's title, a file that is not an image), its answer lost and saved again
// as one audit. The HR manager refuses a reschedule with a written reason (no pop-up); the auditor reads and exports; FINEX is refused;
// the company with nothing checked says that no run counted a page as passing.
// P750 IT: the provenance line (run, source, suite, date, commit); the tabs and their panel by keyboard; the part typed freely and checked;
// a one-letter search said; a result filter, its export outcome and rows; the gaps toggle's pressed state; a sync that cannot start and one
// already running; the auditor reads and exports; the director is refused; a company with no catalogue says it is not zero coverage.
const small = (page, root) => page.getByTestId(root).locator(':is(button, a, select, input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, summary):visible')
  .evaluateAll((ns) => ns.filter((n) => !n.classList.contains('sr-only')).filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && Math.min(b.width, b.height) < 44; }).map((n) => n.outerHTML.slice(0, 90)));
const noOverflow = (page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const worlds = {};
const worldOf = async (request, info) => { const w = await (worlds[info.project.name] ??= bbWorld(request, `c${info.project.name[0]}${Date.now().toString(36).slice(-5)}`)); w.bind(request); return w; };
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

test('FR-02 FR-03 FR-04 BR-01 P749 page completion audit: scope, search, export rows, scan states, missing page, fix, a checked audit saved once, refusal', async ({ browser, request }, info) => {
  test.setTimeout(Number(process.env.P749_TIMEOUT ?? 300_000));
  const w = await worldOf(request, info);
  const P = '/admin/page-audit';
  const o = await w.call('ITADM', 'GET', '/tst/page-audits');
  const it = await as(browser, info, w, 'ITADM', P);
  const page = it.page; const errors = watch(page);
  await linked(page, info, P, 1);
  // the scope line: the inventory, the business pages and the latest run
  await expect.poll(() => plain(page.getByTestId('pa-asof'))).toContain(`${o.totals.pages} pages in the inventory, ${o.totals.businessNav} business pages in the navigation · latest run ${o.runs[0].runNo} (Static scan)`);
  await expect.poll(() => plain(page.getByTestId('pa-filter-summary'))).toContain(`${o.total} page(s)`);
  // a one-letter search is said, not ignored; a search narrows the list and says it
  let panel = await params(page, info, 'pa-params');
  await panel.locator('#pa-q').fill('h');
  await panel.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(panel.locator('#pa-q-error')).toHaveText('Type at least 2 characters to search.');
  await expect(panel.locator('#pa-q')).toHaveAttribute('aria-invalid', 'true');
  expect(new URL(page.url()).searchParams.get('q')).toBeNull();
  const term = 'admin/';
  const found = await w.call('ITADM', 'GET', `/tst/page-audits?q=${encodeURIComponent(term)}`);
  await panel.locator('#pa-q').fill(term);
  await panel.getByRole('button', { name: 'Search', exact: true }).click();
  await closeParams(page, info, 'pa-params');
  await expect.poll(() => plain(page.getByTestId('pa-filter-summary'))).toContain(`${found.total} page(s) · "${term}"`);
  await expect(page.getByTestId('pa-row')).toHaveCount(Math.min(found.total, 25));
  // the export holds the list: the same search, said in its outcome
  let file = await exportCsv(page, 'pa-export-csv');
  await expect.poll(() => plain(page.getByTestId('pa-export-outcome'))).toBe(`Saved ${found.total} page(s) · "${term}" as CSV.`);
  expect(csvRows(file)).toBe(found.total);
  // a status with nothing (no page passes before a crawl): said, and Clear brings back every page; that export holds every page
  await page.goto(`${P}?status=PASS`);
  await expect(page.getByTestId('empty-state')).toBeVisible();
  await page.getByTestId('pa-clear').click();
  await expect.poll(() => plain(page.getByTestId('pa-filter-summary'))).toContain(`${o.total} page(s)`);
  file = await exportCsv(page, 'pa-export-csv');
  await expect(page.getByTestId('pa-export-outcome')).toContainText('page(s) as CSV.');
  expect(csvRows(file), 'every page, not the first 200').toBe(o.total);
  expect(o.total).toBeGreaterThan(200);
  await noOverflow(page);
  expect(await small(page, 'tst-page-audit')).toEqual([]);
  // a scan that cannot start (no connection), one already running (409), then one to its end
  await page.route('**/api/v1/tst/page-audits/static-scan', (r) => r.abort('internetdisconnected'));
  await page.getByTestId('pa-scan').click();
  await expect(page.getByTestId('pa-scan-error')).toContainText('The static scan did not run');
  await page.unroute('**/api/v1/tst/page-audits/static-scan');
  await page.route('**/api/v1/tst/page-audits/static-scan', (r) => r.fulfill(busy('A scan is running.')));
  await page.getByTestId('pa-scan').click();
  await expect(page.getByTestId('pa-scan-error')).toHaveText('A static scan is already running. Wait for it to finish, then run it again.');
  await page.unroute('**/api/v1/tst/page-audits/static-scan');
  await page.getByTestId('pa-scan').click();
  await expect(page.getByTestId('pa-scan-result')).toContainText('Static scan done', { timeout: 60_000 });
  await expect(page.getByTestId('pa-scan-error')).toHaveCount(0);
  // a page code that is not in the inventory: said in words, with the way back
  await page.goto(`${P}?code=no.such.page`);
  await expect(page.getByTestId('ai-missing')).toContainText('That page is not in the inventory');
  await page.getByRole('button', { name: 'Back to every page' }).click();
  await expect(page.getByTestId('pa-panel')).toHaveCount(0);

  // the audited page: the open defect is marked fixed once its commit and test are named
  await page.goto(`${P}?code=${w.target.code}`);
  const pp = page.getByTestId('pa-panel');
  await expect(pp.locator('[data-testid=pa-audit][data-kind=MANUAL]')).toHaveCount(1);
  await expect(pp.locator('[data-testid=pa-defect][data-status=RESCHEDULE_REQUESTED]')).toHaveCount(1);
  await pp.getByTestId('pa-defect-fix').click();
  await pp.getByTestId('pa-defect-save').click();
  await expect(pp.getByTestId('pa-defect-errors')).toContainText('Name the commit and the test that fixed it');
  await pp.getByTestId('pa-defect-errors').getByRole('link').click();
  await expect(pp.locator(`#fix-${w.audit.id}-2`)).toBeFocused();
  await pp.locator(`#fix-${w.audit.id}-2`).fill('abc1234 e2e/adm-p749.spec.js');
  await pp.getByTestId('pa-defect-save').click();
  await expect(pp.getByTestId('pa-notice')).toHaveText('Defect “The export has no outcome message” is marked fixed.');
  await expect(pp.locator('[data-testid=pa-defect][data-status=FIXED]')).toHaveCount(1);

  // a manual audit: checked on Save, with every message linked; what was typed is kept
  await pp.getByTestId('pa-record').click();
  const form = pp.getByTestId('pa-form');
  await form.locator('#pa-role').selectOption('PM');
  const first = (await w.call('ITADM', 'GET', `/tst/page-audits/pages/${w.target.code}`)).checklist[0].code;
  await form.getByTestId(`pa-point-${first}-FAIL`).check();
  await form.getByTestId('pa-add-defect').click();
  await form.getByTestId('pa-defect-title').fill('abc');
  await form.getByTestId('pa-form-shot').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not an image') });
  await form.getByTestId('pa-form-save').click();
  const errs = form.getByTestId('pa-form-errors');
  await expect(errs).toContainText('3 field(s) need attention before saving.');
  await expect(errs).toContainText('Say what fails');
  await expect(errs).toContainText('Give the defect a title of at least 5 characters');
  await expect(errs).toContainText('Choose an image of at most 10 MB.');
  await expect(form.locator(`#note-${first}`)).toHaveAttribute('aria-invalid', 'true');
  await form.locator(`#note-${first}`).fill('The tabs overflow at 360 px');
  await form.getByTestId('pa-defect-title').fill('The tabs overflow on a phone');
  await form.getByTestId('pa-form-shot').setInputFiles([]);
  // the answer is lost after the server saved it: said, the values kept; Save again records one audit (the same draft key)
  let lost = true;
  await page.route('**/api/v1/tst/page-audits', async (r) => { if (r.request().method() !== 'POST' || !lost) return r.continue(); lost = false; await r.fetch(); return r.abort('connectionreset'); });
  await form.getByTestId('pa-form-save').click();
  await expect(errs).toContainText('The audit was not saved');
  await expect(form.locator(`#note-${first}`)).toHaveValue('The tabs overflow at 360 px');
  await form.getByTestId('pa-form-save').click();
  await expect(pp.getByTestId('pa-notice')).toHaveText('Manual audit recorded for PM with 1 defect(s).');
  await page.unroute('**/api/v1/tst/page-audits');
  await expect(pp.locator('[data-testid=pa-audit][data-kind=MANUAL]')).toHaveCount(2);
  expect((await w.call('ITADM', 'GET', `/tst/page-audits/pages/${w.target.code}`)).audits.filter((a) => a.kind === 'MANUAL').length, 'one audit for the draft saved twice').toBe(2);
  await noOverflow(page);
  expect(await small(page, 'tst-page-audit')).toEqual([]);
  expect(errors).toEqual([]);
  await it.context.close();

  // the page's owner refuses the reschedule with a written reason (no pop-up): the defect is open again
  const hr = await as(browser, info, w, 'HRMGR', `${P}?code=${w.target.code}`);
  const hp = hr.page.getByTestId('pa-panel');
  await hp.getByTestId('pa-request-reject').click();
  await hp.getByTestId('pa-reject-send').click();
  await expect(hp.getByTestId('pa-reject-errors')).toContainText('Say why the reschedule is refused');
  await hp.locator(`#rej-${w.resched.request.id}`).fill('Fix it in this part; the dock is ready');
  await hp.getByTestId('pa-reject-send').click();
  await expect(hp.getByTestId('pa-notice')).toHaveText('The reschedule of defect 1 is refused; the defect stays open.');
  await expect(hp.locator('[data-testid=pa-request][data-status=REJECTED]')).toHaveCount(1);
  await expect(hp.locator('[data-testid=pa-defect][data-status=RESCHEDULE_REQUESTED]')).toHaveCount(0);
  expect(await small(hr.page, 'tst-page-audit')).toEqual([]);
  await hr.context.close();
  // the auditor reads and exports, and may neither scan nor record
  const aud = await as(browser, info, w, 'AUD', `${P}?code=${w.target.code}`);
  await expect(aud.page.getByTestId('pa-panel')).toBeVisible();
  await expect(aud.page.getByTestId('pa-scan')).toHaveCount(0);
  await expect(aud.page.getByTestId('pa-record')).toHaveCount(0);
  await expect(aud.page.getByTestId('ph-more')).toBeVisible();
  await aud.context.close();
  // the company with nothing checked: no run, so no page is counted as passing (not zero passing pages)
  const none = await as(browser, info, w, 'ITADM', P, true);
  await expect(none.page.getByTestId('pa-asof')).toContainText('no crawl or scan has run yet, so no page is counted as passing');
  await expect(none.page.getByTestId('pa-runs')).toContainText('No crawl or scan yet');
  await noOverflow(none.page);
  await none.context.close();
  await refused(browser, info, w, 'FINEX', P);
});

test('FR-01 FR-02 P750 test coverage: provenance, tabs by keyboard, the part checked, search, result export, gaps, sync states, no catalogue', async ({ browser, request }, info) => {
  test.setTimeout(Number(process.env.P749_TIMEOUT ?? 300_000));
  const w = await worldOf(request, info);
  const C = '/admin/test-coverage';
  const o = await w.call('ITADM', 'GET', '/tst/tests');
  const it = await as(browser, info, w, 'ITADM', C);
  const page = it.page; const errors = watch(page);
  await linked(page, info, C, 1);
  // the provenance line: the latest run, its source and suite, its commit
  const r0 = o.runs[0];
  await expect(page.getByTestId('tc-asof')).toContainText(`Results from run ${r0.runNo} (${r0.source} · ${r0.suite})`);
  await expect(page.getByTestId('tc-asof')).toContainText('commit abcdef1');
  await expect(page.getByTestId('tc-failed')).toContainText(String(o.totals.failed));
  // the tabs control their panel and move with the arrow keys
  await expect(page.locator('#tc-tab-coverage')).toHaveAttribute('aria-controls', 'tc-panel');
  await page.locator('#tc-tab-coverage').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#tc-tab-sandbox')).toBeFocused();
  await expect(page.locator('#tc-tab-sandbox')).toHaveAttribute('aria-selected', 'true');
  await page.goto(C);
  // the part is typed freely and checked when applied; a one-letter search is said
  let panel = await params(page, info, 'tc-params');
  await panel.locator('#tc-part').fill('3004');
  await panel.getByTestId('tc-part-apply').click();
  await expect(panel.locator('#tc-part-error')).toHaveText('Type the part like 30.04.');
  await expect(panel.locator('#tc-part')).toHaveValue('3004');
  expect(new URL(page.url()).searchParams.get('part')).toBeNull();
  const part = w.pass.partId ?? '30.03';
  const ofPart = await w.call('ITADM', 'GET', `/tst/tests?part=${part}`);
  await panel.locator('#tc-part').fill(part);
  await panel.getByTestId('tc-part-apply').click();
  await expect.poll(() => new URL(page.url()).searchParams.get('part')).toBe(part);
  panel = page.getByTestId('tc-params');
  if (info.project.name === 'mobile' && !(await panel.isVisible())) panel = await params(page, info, 'tc-params');
  await panel.locator('#tc-q').fill('x');
  await panel.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(panel.locator('#tc-q-error')).toHaveText('Type at least 2 characters to search.');
  await closeParams(page, info, 'tc-params');
  await expect.poll(() => plain(page.getByTestId('tc-filter-summary'))).toContain(`${ofPart.tests.total} test(s) · part ${part}`);
  // a result filter: the list, the export's outcome and its rows agree
  await page.goto(`${C}?result=FAIL`);
  await expect(page.getByTestId('tc-test')).toHaveCount(o.totals.failed);
  const file = await exportCsv(page, 'tc-export-csv');
  await expect(page.getByTestId('tc-export-outcome')).toHaveText(`Saved ${o.totals.failed} test(s) · Fail as CSV.`);
  expect(csvRows(file)).toBe(o.totals.failed);
  await page.getByTestId('tc-clear').click();
  await expect(page.getByTestId('tc-clear')).toHaveCount(0);
  // the gaps toggle says whether it is on
  await expect(page.getByTestId('tc-gaps')).toHaveAttribute('aria-pressed', 'false');
  await page.getByTestId('tc-gaps').click();
  await expect(page.getByTestId('tc-gaps')).toHaveAttribute('aria-pressed', 'true');
  await noOverflow(page);
  expect(await small(page, 'tst-coverage')).toEqual([]);
  // a sync that cannot start (no connection) and one already running (409) are said; then one to its end
  await page.route('**/api/v1/tst/tests/sync', (r) => r.abort('internetdisconnected'));
  await page.getByTestId('tc-sync').click();
  await expect(page.getByTestId('tc-sync-error')).toContainText('The catalogue was not synced');
  await page.unroute('**/api/v1/tst/tests/sync');
  await page.route('**/api/v1/tst/tests/sync', (r) => r.fulfill(busy('A sync is running.')));
  await page.getByTestId('tc-sync').click();
  await expect(page.getByTestId('tc-sync-error')).toHaveText('A catalogue sync is already running. Wait for it, then sync again.');
  await page.unroute('**/api/v1/tst/tests/sync');
  await page.getByTestId('tc-sync').click();
  await expect(page.getByTestId('tc-synced')).toContainText('Catalogue synced', { timeout: 120_000 });
  expect(errors).toEqual([]);
  await it.context.close();

  // the auditor reads and exports, and may not sync
  const aud = await as(browser, info, w, 'AUD', C);
  await expect(aud.page.getByTestId('tc-asof')).toContainText(r0.runNo);
  await expect(aud.page.getByTestId('tc-sync')).toHaveCount(0);
  await expect(aud.page.getByTestId('ph-more')).toBeVisible();
  expect(await small(aud.page, 'tst-coverage')).toEqual([]);
  await aud.context.close();
  // no catalogue: said as no data (not zero coverage), for the auditor (who cannot sync) and for IT (Sync)
  const none = await as(browser, info, w, 'AUD', C, true);
  await expect(none.page.getByTestId('tc-nodata')).toContainText('this is not zero coverage');
  await noOverflow(none.page);
  await none.context.close();
  const itE = await as(browser, info, w, 'ITADM', C, true);
  await expect(itE.page.getByTestId('tc-nodata')).toContainText('Sync the catalogue to read every test');
  await expect(itE.page.getByTestId('tc-sync').first()).toBeVisible();
  await itE.context.close();
  // the HR manager (trainer) has the sandbox tab
  const hr = await as(browser, info, w, 'HRMGR', `${C}?tab=sandbox`);
  await expect(hr.page.locator('#tc-tab-sandbox')).toHaveAttribute('aria-selected', 'true');
  await hr.context.close();
  await refused(browser, info, w, 'DIR', C);
});
