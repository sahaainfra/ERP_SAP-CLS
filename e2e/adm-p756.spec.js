// Part 30.10 (brief P756): Go-Live Readiness (report) at 1280, 768 and 360 px, with the release reviewer (IT: evaluates, exports, triages,
// runs scripts, completes its cut-over steps), the programme manager (moves the manual criteria, completes their steps, records the
// go/no-go meeting), the UAT participant (the auditor: runs scripts and raises defects, exports; no triage, no move) and the CFO, whose
// approval the decision waits for.
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { open, watch } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { beWorld } from './be-fixture.js';

// IT: the scope line (criteria met, from the records); the evaluation's outcome; the checklist's and the UAT's CSV export (outcome, rows
// equal to the page); a manual criterion of the programme manager offered to its owner only; a filter with no script (Clear); a defect
// taken into triage; the business check waiting for the programme manager. The programme manager: Met without evidence and a waiver
// without its reason said on the field, then waived; a step's Failed checked, then Done; production needs an approved GO; a meeting checked
// (two attendees, minutes), GO not offered with the reason, then sent once although its answer was lost. The auditor: a failure without
// what went wrong said, then raised once although the answer was lost; the CFO returns the decision with a reason; SE and X-CLI refused; a
// company with nothing generated says "no scripts", never 0 / 0.
const G = '/admin/go-live';
const small = (page, root) => page.getByTestId(root).locator(':is(button, a, select, input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, summary):visible')
  .evaluateAll((ns) => ns.filter((n) => !n.classList.contains('sr-only')).filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && Math.min(b.width, b.height) < 44; }).map((n) => n.outerHTML.slice(0, 90)));
const noOverflow = (page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const worlds = {};
const worldOf = async (request, info) => { const w = await (worlds[info.project.name] ??= beWorld(request, `g${info.project.name[0]}${Date.now().toString(36).slice(-5)}`)); w.bind(request); return w; };
const as = (browser, info, w, role, path, empty = false) => open(browser, info, empty ? w.empty : w.c, role, `${w.u(role)}${empty ? '-e' : ''}`, path);
const linked = async (page, info, href, n) => { await expect((await menu(page)).locator(`a[href="${href}"]`)).toHaveCount(n); if (info.project.name !== 'desktop') await page.keyboard.press('Escape'); };
const csvRows = (file) => { const lines = readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split('\r\n'); const end = lines.indexOf(''); return lines.slice(1, end < 0 ? undefined : end).length; };
const exportCsv = async (page) => {
  await page.getByTestId('ph-more').click();
  const dl = page.waitForEvent('download');
  await page.getByTestId('gl-export-csv').click();
  return (await dl).path();
};
const healthy = async (page, errors) => { expect(await small(page, 'tst-golive')).toEqual([]); await noOverflow(page); expect(errors).toEqual([]); };
const column = async (page, info, status) => { if (info.project.name === 'mobile') await page.getByTestId('gl-columns').locator(`[data-tab="${status}"]`).click(); };
const lose = async (page, path) => { let lost = true; await page.route(`**/api/v1${path}`, async (r) => { if (r.request().method() !== 'POST' || !lost) return r.continue(); lost = false; await r.fetch(); return r.abort('connectionreset'); }); };

test('FR-02 BR-01 P756 release reviewer: scope, evaluation, exports equal to the page, owner-only criteria, filters, triage, a step waiting for its owner', async ({ browser, request }, info) => {
  test.setTimeout(Number(process.env.P756_TIMEOUT ?? 420_000));
  const w = await worldOf(request, info);
  const o = await w.call('ITADM', 'GET', '/tst/golive');
  const met = o.checklist.items.filter((i) => i.status === 'MET').length;
  const { page, context } = await as(browser, info, w, 'ITADM', G);
  const errors = watch(page);
  const root = page.getByTestId('tst-golive');
  await expect(root).toHaveAttribute('data-ready', 'no');
  await expect(page.getByTestId('gl-asof')).toContainText(`${met} of ${o.checklist.items.length} criteria met`);
  await expect(page.getByTestId('gl-asof')).toContainText(`${o.checklist.mandatoryOpen.length} mandatory not met`);
  await linked(page, info, G, 1);
  await page.getByTestId('gl-evaluate').click();
  await expect(page.getByTestId('gl-notice')).toContainText('Evaluated from the records');
  // the checklist's export: what it holds, its outcome, its rows equal to the board
  await expect(page.getByTestId('gl-export-scope')).toContainText(`the readiness checklist (${o.checklist.items.length} criteria)`);
  expect(csvRows(await exportCsv(page))).toBe(o.checklist.items.length);
  await expect(page.getByTestId('gl-export-outcome')).toContainText(`Saved the readiness checklist (${o.checklist.items.length} criteria) as CSV`);
  // the communication plan belongs to the programme manager: IT is told so and offered no move
  await column(page, info, 'OPEN');
  await expect(page.getByTestId('gl-owner-COMMUNICATION')).toContainText('PCMGR or the programme manager');
  await expect(page.getByTestId('gl-move-COMMUNICATION')).toHaveCount(0);
  await healthy(page, errors);

  // UAT: the count, a filter with no script (Clear), the export of the modules, a defect taken into triage
  await page.goto(`${G}?tab=uat`);
  await expect(page.getByTestId('gl-filter-summary')).toContainText(`${o.uat.scripts.total} script(s)`);
  await expect(page.getByTestId('gl-k-uat')).toContainText(`0 / ${o.uat.modules.length}`);
  await expect(page.getByTestId('gl-export-scope')).toContainText(`the UAT status of ${o.uat.modules.length} module(s)`);
  expect(csvRows(await exportCsv(page))).toBe(o.uat.modules.length);
  await page.goto(`${G}?tab=uat&module=site&status=BLOCKED`);
  await expect(page.getByTestId('gl-filter-summary')).toContainText('0 script(s)');
  await expect(page.getByTestId('gl-filter-summary')).toContainText('Blocked');
  await page.getByTestId('gl-clear').click();
  await expect(page.getByTestId('gl-filter-summary')).toContainText(`${o.uat.scripts.total} script(s)`);
  await page.getByTestId(`gl-triage-${w.defect.id}`).click();
  await expect(page.getByTestId('gl-uat-notice')).toContainText(`Defect ${w.defect.defectNo} taken into triage`);
  await expect(page.locator(`[data-testid="gl-defect"][data-status="TRIAGED"]`)).toHaveCount(1);
  await healthy(page, errors);

  // the cut-over: the business check waits for the programme manager; IT plans nothing
  await page.goto(`${G}?tab=cutover`);
  await expect(page.getByTestId('gl-run-provenance')).toContainText(`Started by ${w.u('PCMGR')}`);
  await expect(page.getByTestId('gl-k-cutover')).toContainText('Window 720 min');
  await expect(page.getByTestId('gl-k-cutover')).not.toContainText('—');
  await expect(page.getByTestId('gl-step-waits-BUSINESS_CHECK')).toContainText('PCMGR');
  await expect(page.getByTestId('gl-step-note-BUSINESS_CHECK')).toHaveCount(0);
  await expect(page.getByTestId('gl-plan-dry')).toHaveCount(0);
  await healthy(page, errors);
  await context.close();
});

test('FR-02 FR-03 FR-04 P756 programme manager: criteria checked on press, a step checked, production needs GO, the meeting checked and sent once', async ({ browser, request }, info) => {
  test.setTimeout(Number(process.env.P756_TIMEOUT ?? 420_000));
  const w = await worldOf(request, info);
  let { page, context } = await as(browser, info, w, 'PCMGR', G);
  let errors = watch(page);
  // Met without evidence and a waiver without its reason, said on their fields; then waived
  await column(page, info, 'OPEN');
  await page.getByTestId('gl-move-COMMUNICATION').locator('summary').click();
  await page.getByTestId('gl-to-MET-COMMUNICATION').click();
  await expect(page.getByTestId('gl-move-errors-COMMUNICATION')).toContainText('Give the evidence');
  await page.getByTestId('gl-to-WAIVED-COMMUNICATION').click();
  await expect(page.getByTestId('gl-move-errors-COMMUNICATION')).toContainText('Say why it is waived');
  await page.getByTestId('gl-note-COMMUNICATION').fill('The director announces go-live in person.');
  await page.getByTestId('gl-to-WAIVED-COMMUNICATION').click();
  await expect(page.getByTestId('gl-board-notice')).toContainText('moved to Waived');
  await column(page, info, 'WAIVED');
  await expect(page.locator('[data-testid="gl-column"][data-status="WAIVED"] [data-testid="gl-item-COMMUNICATION"]')).toBeVisible();
  await healthy(page, errors);

  // the cut-over: Failed without what was done is said; then Done; the next run: production needs an approved GO
  await page.goto(`${G}?tab=cutover`);
  await expect(page.getByTestId('gl-plan-dry')).toHaveCount(0); // one run at a time
  await page.getByTestId('gl-failed-BUSINESS_CHECK').click();
  await expect(page.getByTestId('gl-step-errors')).toContainText('Say what was done');
  await page.getByTestId('gl-step-note-BUSINESS_CHECK').fill('Key figures agree with the legacy reports.');
  await page.getByTestId('gl-done-BUSINESS_CHECK').click();
  await expect(page.getByTestId('gl-cutover-notice')).toContainText('recorded as Done');
  await expect(page.locator('[data-testid="gl-step"][data-code="LIFT_FREEZE"]')).toHaveAttribute('data-status', 'DONE');
  await expect(page.getByTestId('gl-prod-needs-go')).toContainText('GO decision approved by the director');
  await expect(page.getByTestId('gl-plan-prod')).toHaveCount(0);
  // the decision waits for the CFO: no new meeting meanwhile
  await page.goto(`${G}?tab=decision`);
  await expect(page.getByTestId('gl-decision-waiting')).toBeVisible();
  await expect(page.getByTestId('gl-meeting')).toHaveCount(0);
  await healthy(page, errors);
  await context.close();

  // the empty company: the meeting checked (two attendees, minutes), GO not offered with its reason, sent once although the answer is lost
  ({ page, context } = await as(browser, info, w, 'PCMGR', `${G}?tab=decision`, true));
  errors = watch(page);
  await expect(page.getByTestId('gl-meeting')).toContainText('Go needs every mandatory criterion met');
  await page.getByTestId('gl-attendees').fill('Programme manager');
  await page.getByTestId('gl-minutes').fill('Too short.');
  await page.getByTestId('gl-submit-decision').click();
  await expect(page.getByTestId('gl-decision-errors')).toContainText('at least two attendees');
  await expect(page.getByTestId('gl-decision-errors')).toContainText('at least 20 characters');
  await expect(page.getByTestId('gl-attendees')).toHaveValue('Programme manager');
  await page.getByTestId('gl-attendees').fill('Programme manager, CFO, Director');
  await page.getByTestId('gl-minutes').fill('Nothing is tested yet in this company; meet again after UAT.');
  await lose(page, '/tst/golive/decisions');
  await page.getByTestId('gl-submit-decision').click();
  await expect(page.getByTestId('gl-decision-errors')).toBeVisible();
  await expect(page.getByTestId('gl-minutes')).toHaveValue(/meet again after UAT/);
  await page.getByTestId('gl-submit-decision').click();
  await expect(page.getByTestId('gl-decision-notice')).toContainText('sent for approval');
  await expect(page.getByTestId('gl-decision')).toBeVisible();
  // the UAT of the empty company: no scripts, never 0 / 0
  await page.goto(G);
  await expect(page.getByTestId('gl-k-uat')).toContainText('No scripts');
  await expect(page.getByTestId('gl-k-cutover')).toContainText('No run');
  await healthy(page, errors);
  await context.close();
});

test('FR-01 FR-04 P756 UAT participant and CFO: a checked failure raised once, no triage or move, the decision returned with a reason, refused roles, no data', async ({ browser, request }, info) => {
  test.setTimeout(Number(process.env.P756_TIMEOUT ?? 420_000));
  const w = await worldOf(request, info);
  let { page, context } = await as(browser, info, w, 'AUD', `${G}?tab=uat&module=site&status=NOT_RUN`);
  let errors = watch(page);
  const script = page.getByTestId('gl-script').first();
  const code = (await script.locator('.muted.small').first().innerText()).split(' · ')[1];
  await script.locator('[data-testid^="gl-fail-"]').click();
  await page.getByTestId('gl-defect-save').click();
  await expect(page.getByTestId('gl-defect-errors')).toContainText('Say what went wrong');
  const title = `${w.T} The site photo does not upload on 2G`;
  await page.getByTestId('gl-defect-title').fill(title);
  await page.getByTestId('gl-defect-sev').selectOption('S3');
  await lose(page, '/tst/golive/uat/scripts/*/run');
  await page.getByTestId('gl-defect-save').click();
  await expect(page.getByTestId('gl-defect-errors')).toBeVisible();
  await expect(page.getByTestId('gl-defect-title')).toHaveValue(title);
  await page.getByTestId('gl-defect-save').click();
  await expect(page.getByTestId('gl-uat-notice')).toContainText(`Script ${code} recorded as Failed; defect`);
  const o = await w.call('AUD', 'GET', '/tst/golive');
  expect(o.uat.defects.filter((x) => x.title === title)).toHaveLength(1);
  await expect(page.locator('[data-testid^="gl-triage-"]')).toHaveCount(0);
  await healthy(page, errors);
  // the board: no move of the programme manager's criteria
  await page.goto(G);
  await expect(page.locator('[data-testid^="gl-move-"]')).toHaveCount(0);
  await healthy(page, errors);
  await context.close();

  // the CFO returns the decision: its reason is asked and checked
  ({ page, context } = await as(browser, info, w, 'CFO', `${G}?tab=decision`));
  errors = watch(page);
  await page.getByTestId('gl-return').click();
  await page.getByTestId('gl-return-send').click();
  await expect(page.getByTestId('gl-return-errors')).toContainText('Say why it is returned');
  await page.getByTestId('gl-return-reason').fill('Add the training figures of the sites.');
  await page.getByTestId('gl-return-send').click();
  await expect(page.getByTestId('gl-decision-notice')).toContainText('returned to the programme manager');
  await expect(page.getByTestId('gl-decision')).toContainText('Returned');
  await healthy(page, errors);
  await context.close();

  // refused: the site engineer and the client
  for (const r of ['SE', 'X-CLI']) {
    ({ page, context } = await as(browser, info, w, r, G));
    await expect(page.getByTestId('no-permission')).toBeVisible();
    await linked(page, info, G, 0);
    await context.close();
  }
  // the empty company: nothing tested, said as such
  ({ page, context } = await as(browser, info, w, 'AUD', `${G}?tab=uat`, true));
  errors = watch(page);
  await expect(page.getByTestId('tst-golive')).toContainText('Nothing has been tested yet');
  await expect(page.getByTestId('gl-generate')).toHaveCount(0);
  await page.goto(`${G}?tab=cutover`);
  await expect(page.getByTestId('tst-golive')).toContainText('No run has been made yet');
  await healthy(page, errors);
  await context.close();
});
