import { auditEvidence } from './output.js';
import { readFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { noOverflow, open, watch } from './hse-helpers.js';
import { ctrSubWorld } from './ctr-fixture.js';

// P600–P609 in the browser at desktop, tablet and phone, on one synthetic world per device: what each register and report shows, that the
// export is what the filters show, that a filter survives a reload and Back, that actions follow the person's grants, and that the
// manpower and event forms explain what to fix and keep what was typed.
const shot = async (page, name, info) => { const dir = auditEvidence('p600-p609/result'); mkdirSync(dir, { recursive: true }); await page.waitForTimeout(400); await page.screenshot({ path: `${dir}/${info.project.name}-${name}.png`, fullPage: true }); };
const csvLines = async (download) => (await readFile(await download.path(), 'utf8')).replace(/^\uFEFF/, '').trim().split(/\r?\n/);
async function exportCsv(page, root) {
  const menu = root.getByTestId('export-menu'); await menu.locator('summary').click();
  const [download] = await Promise.all([page.waitForEvent('download'), menu.getByRole('button', { name: 'CSV' }).click()]);
  await page.keyboard.press('Escape'); await expect(menu).not.toHaveAttribute('open', '');
  return { name: download.suggestedFilename(), lines: await csvLines(download) };
}
const rowsOf = (root) => root.locator('tbody tr, .lr-card');
const search = (root, title) => root.getByRole('searchbox', { name: `Search ${title}` });

const worlds = {};
const worldOf = (request, info) => { worlds[info.project.name] ??= ctrSubWorld(request, `p${info.project.name[0]}${Date.now().toString(36).slice(-5)}`); return worlds[info.project.name]; };

test('FR-04 FR-05 BR-01 P600 P601 work orders and the back-to-back margin: register, export, Back, acceptance in the page, the negative filter in the address', async ({ browser, request }, info) => {
  test.setTimeout(240_000); const w = await worldOf(request, info);
  const { page } = await open(browser, info, w.c, 'COMMGR', w.s.u('c1'), '/ctr/work-orders'); const errors = watch(page);
  const root = page.getByTestId('ctr-work-orders'); await expect(rowsOf(root)).toHaveCount(2); await expect(root.getByTestId('ctr-wo-new')).toBeVisible(); await noOverflow(page); await shot(page, 'work-orders', info);
  if (info.project.name !== 'mobile') await expect(rowsOf(root).first()).toContainText('Item rate');
  await search(root, 'Work orders').fill(w.wo2.woNo); await expect(rowsOf(root)).toHaveCount(1); await expect(page).toHaveURL(/[?&]q=/);
  const csv = await exportCsv(page, root); expect(csv.lines).toHaveLength(2); expect(csv.lines[1]).toContain(w.wo2.woNo);
  await root.locator(`a[href="/ctr/work-orders?id=${w.wo2.id}"]`).first().click(); await expect(page.getByTestId('ctr-wo-object')).toBeVisible();
  await page.goBack(); await expect(search(root, 'Work orders')).toHaveValue(w.wo2.woNo); await expect(rowsOf(root)).toHaveCount(1);
  // the margin report: both lines, one negative; the filter is kept in the address through a reload
  await page.goto('/ctr/wo-margin'); const wm = page.getByTestId('ctr-wo-margin-report'); await expect(wm.getByTestId('ctr-wm-row')).toHaveCount(2);
  await expect(wm.getByTestId('ctr-wm-shown')).toHaveText('2 line(s) shown'); await expect(page.getByTestId('ctr-wm-margin')).toContainText('0'); await noOverflow(page); await shot(page, 'wo-margin', info);
  await wm.getByTestId('ctr-wm-negative-only').check(); await expect(page).toHaveURL(/negativeOnly=1/); await expect(wm.getByTestId('ctr-wm-row')).toHaveCount(1); await expect(wm.getByTestId('ctr-wm-row')).toHaveAttribute('data-negative', '1');
  await page.reload(); await expect(wm.getByTestId('ctr-wm-negative-only')).toBeChecked(); await expect(wm.getByTestId('ctr-wm-shown')).toHaveText('1 line(s) shown');
  // the subcontractor records the acceptance in the page (no browser prompt)
  const sb = await open(browser, info, w.c, 'SUBCO', w.s.u('sb'), `/ctr/work-orders?id=${w.wo1.id}`); await sb.page.getByTestId('ctr-wo-accept').click();
  const ask = sb.page.getByTestId('ctr-wo-accept-ask'); await expect(ask.getByTestId('ctr-wo-accept-ask-value')).toBeFocused(); await expect(ask.getByTestId('ctr-wo-accept-ask-ok')).toBeDisabled(); await noOverflow(sb.page); await shot(sb.page, 'wo-accept', info);
  await ask.getByTestId('ctr-wo-accept-ask-value').fill('Mr Patel'); await ask.getByTestId('ctr-wo-accept-ask-ok').click(); await expect(sb.page.getByTestId('ctr-wo-object')).toHaveAttribute('data-state', 'ACCEPTED'); await expect(ask).toHaveCount(0); await sb.context.close();
  // the project manager reads both but may neither create nor export
  const pm = await open(browser, info, w.c, 'PM', w.s.u('pm'), '/ctr/work-orders'); const pr = pm.page.getByTestId('ctr-work-orders'); await expect(rowsOf(pr)).toHaveCount(2);
  await expect(pr.getByTestId('ctr-wo-new')).toHaveCount(0); await expect(pr.getByTestId('export-menu')).toHaveCount(0);
  await pm.page.goto('/ctr/wo-margin'); await expect(pm.page.getByTestId('ctr-wm-row')).toHaveCount(2); await pm.context.close();
  expect(errors, errors.join('\n')).toEqual([]);
});

test('FR-01 FR-02 FR-03 P602 P603 P604 subcontractor workspace, compliance and labour strength: filters in the address, actions by grant, the manpower form explains what to fix', async ({ browser, request }, info) => {
  test.setTimeout(240_000); const w = await worldOf(request, info);
  const { page } = await open(browser, info, w.c, 'COMMGR', w.s.u('c1'), '/ctr/subcontractors'); const errors = watch(page);
  const ws = page.getByTestId('ctr-subcontractors'); await expect(ws.getByTestId('ctr-ws-row')).toHaveCount(1); await expect(ws.getByTestId('ctr-ws-shown')).toHaveText('1 subcontractor(s) shown'); await noOverflow(page); await shot(page, 'subcontractors', info);
  const hold = await ws.getByTestId('ctr-ws-row').getAttribute('data-hold'); await ws.getByTestId('ctr-ws-onlyhold').check(); await expect(page).toHaveURL(/onlyHold=1/);
  await expect(ws.getByTestId('ctr-ws-row')).toHaveCount(hold === '1' ? 1 : 0); await page.reload(); await expect(ws.getByTestId('ctr-ws-onlyhold')).toBeChecked();
  await page.goto('/ctr/sub-compliance'); const sc = page.getByTestId('ctr-sub-compliance'); await expect(rowsOf(sc)).toHaveCount(1); await expect(sc.getByTestId('ctr-sc-openform')).toBeVisible();
  const scCsv = await exportCsv(page, sc); expect(scCsv.lines).toHaveLength(2); await noOverflow(page); await shot(page, 'sub-compliance', info);
  await sc.locator(`a[href="/ctr/sub-compliance?id=${w.compliance}"]`).first().click(); await expect(page.getByTestId('ctr-sc-object')).toBeVisible(); await page.goBack(); await expect(rowsOf(sc)).toHaveCount(1);
  // labour strength: the project is in the address; an empty commitment names each field to fix and keeps what was typed
  await page.goto('/ctr/sub-strength'); const ss = page.getByTestId('ctr-sub-strength'); await expect(ss.locator('select[data-testid=ctr-ss-sub]')).toBeVisible();
  await ss.getByTestId('ctr-ss-project').selectOption(String(w.s.A)); await expect(page).toHaveURL(new RegExp(`projectId=${w.s.A}`));
  await expect(ss.getByRole('region', { name: 'Daily strength of Shree Earthworks' })).toBeVisible(); await expect(ss.getByTestId('ctr-ss-manpower').locator('tbody tr')).toHaveCount(1);
  await expect(ss.getByRole('button', { name: 'Remove MASON for Shree Earthworks' })).toBeVisible();
  await ss.getByTestId('ctr-ss-trade').fill('C'); await ss.getByTestId('ctr-ss-save').click();
  await expect(page.getByTestId('ctr-error')).toContainText('Check the commitment: 4 field(s) need attention.'); await expect(ss.locator('select[data-testid=ctr-ss-sub]')).toBeFocused(); await expect(ss.getByTestId('ctr-ss-trade')).toHaveValue('C');
  await expect(ss.locator('form .field-error')).toHaveCount(4); await noOverflow(page); await shot(page, 'sub-strength-errors', info);
  await ss.locator('select[data-testid=ctr-ss-sub]').selectOption(String(w.sub)); await ss.getByTestId('ctr-ss-trade').fill('CARPENTER'); await ss.getByTestId('ctr-ss-committed').fill('6'); await ss.getByTestId('ctr-ss-from').fill('2026-12-01'); await ss.getByTestId('ctr-ss-save').click();
  await expect(page.getByTestId('ctr-note')).toBeVisible(); await expect(ss.getByTestId('ctr-ss-manpower').locator('tbody tr')).toHaveCount(2); await expect(page.getByTestId('ctr-error')).toHaveCount(0);
  // the project manager sees all three but cannot open a month, export, set or remove a commitment
  const pm = await open(browser, info, w.c, 'PM', w.s.u('pm'), '/ctr/sub-compliance'); await expect(rowsOf(pm.page.getByTestId('ctr-sub-compliance'))).toHaveCount(1);
  await expect(pm.page.getByTestId('ctr-sc-openform')).toHaveCount(0); await expect(pm.page.getByTestId('export-menu')).toHaveCount(0);
  await pm.page.goto(`/ctr/sub-strength?projectId=${w.s.A}`); await expect(pm.page.getByTestId('ctr-ss-manpower')).toBeVisible(); await expect(pm.page.getByTestId('ctr-ss-form')).toHaveCount(0); await expect(pm.page.getByTestId('ctr-ss-remove')).toHaveCount(0);
  await pm.context.close(); expect(errors, errors.join('\n')).toEqual([]);
});

test('FR-05 P605 P606 variation register and summary: register, export, Back, the kind in the address, no data shown as nothing rather than zero', async ({ browser, request }, info) => {
  test.setTimeout(240_000); const w = await worldOf(request, info);
  const { page } = await open(browser, info, w.c, 'COMMGR', w.s.u('c1'), '/ctr/variations'); const errors = watch(page);
  const vr = page.getByTestId('ctr-variations'); await expect(rowsOf(vr)).toHaveCount(1); await expect(vr.getByTestId('ctr-cr-new')).toBeVisible(); await noOverflow(page); await shot(page, 'variations', info);
  const csv = await exportCsv(page, vr); expect(csv.lines).toHaveLength(2); expect(csv.lines[1]).toContain(w.cr.crNo);
  await search(vr, 'Variation register').fill('no such change'); await expect(vr.getByRole('heading', { name: 'No results for these filters' })).toBeVisible(); await search(vr, 'Variation register').fill('');
  await vr.locator(`a[href="/ctr/variations?id=${w.cr.id}"]`).first().click(); await expect(page.getByTestId('ctr-cr-object')).toBeVisible(); await page.goBack(); await expect(rowsOf(vr)).toHaveCount(1);
  await page.goto('/ctr/variation-summary'); const vs = page.getByTestId('ctr-var-summary'); await expect(vs.getByTestId('ctr-vs-row')).toHaveCount(1); await expect(vs.getByTestId('ctr-vs-count')).toContainText('1'); await noOverflow(page); await shot(page, 'variation-summary', info);
  await vs.getByTestId('ctr-vs-kind').selectOption('SUBCONTRACT'); await expect(page).toHaveURL(/kind=SUBCONTRACT/); await expect(vs.getByRole('heading', { name: 'Nothing to show' })).toBeVisible(); await expect(vs.getByTestId('ctr-vs-row')).toHaveCount(0);
  await page.reload(); await expect(vs.getByTestId('ctr-vs-kind')).toHaveValue('SUBCONTRACT'); await vs.getByTestId('ctr-vs-kind').selectOption('CLIENT'); await expect(vs.getByTestId('ctr-vs-row')).toHaveCount(1);
  // the auditor reads the summary without the create link in the empty state
  const pm = await open(browser, info, w.c, 'PM', w.s.u('pm'), '/ctr/variations'); await expect(pm.page.getByTestId('ctr-cr-new')).toBeVisible(); await expect(pm.page.getByTestId('export-menu')).toHaveCount(0); await pm.context.close();
  const cfo = await open(browser, info, w.c, 'CFO', w.s.u('cfo'), '/ctr/variation-summary?kind=SUBCONTRACT'); await expect(cfo.page.getByRole('heading', { name: 'Nothing to show' })).toBeVisible(); await expect(cfo.page.getByTestId('ctr-var-summary').getByRole('link', { name: 'Variation register' })).toBeVisible(); await cfo.context.close();
  expect(errors, errors.join('\n')).toEqual([]);
});

test('FR-01 FR-06 P607 P608 P609 claims, time-bar watchlist and disputes: registers, exports, Back, the event form explains what to fix, actions by grant', async ({ browser, request }, info) => {
  test.setTimeout(240_000); const w = await worldOf(request, info);
  const { page } = await open(browser, info, w.c, 'COMMGR', w.s.u('c1'), '/ctr/claims'); const errors = watch(page);
  const cl = page.getByTestId('ctr-claims'); await expect(rowsOf(cl)).toHaveCount(1); await expect(cl.getByTestId('ctr-cl-new')).toBeVisible(); await noOverflow(page); await shot(page, 'claims', info);
  const csv = await exportCsv(page, cl); expect(csv.lines).toHaveLength(2); expect(csv.lines[1]).toContain(w.claim.claimNo);
  await cl.locator(`a[href="/ctr/claims?id=${w.claim.id}"]`).first().click(); await expect(page.getByTestId('ctr-cl-object')).toBeVisible(); await page.goBack(); await expect(rowsOf(cl)).toHaveCount(1);
  await page.goto('/ctr/claim-watchlist'); const cw = page.getByTestId('ctr-watchlist'); await expect(cw.getByTestId('ctr-cw-row')).toHaveCount(2); await expect(cw.getByTestId('ctr-cw-open')).toContainText('2');
  await cw.getByTestId('ctr-cw-desc').fill('Rain'); await cw.getByTestId('ctr-cw-add').click();
  await expect(page.getByTestId('ctr-error')).toContainText('Check the event: 2 field(s) need attention.'); await expect(cw.getByTestId('ctr-cw-project')).toBeFocused(); await expect(cw.getByTestId('ctr-cw-desc')).toHaveValue('Rain');
  await expect(cw.getByLabel('What happened')).toBeVisible(); await noOverflow(page); await shot(page, 'claim-watchlist-errors', info);
  await cw.getByTestId('ctr-cw-project').selectOption(String(w.s.A)); await cw.getByTestId('ctr-cw-desc').fill('Rain stopped the earthwork for three days'); await cw.getByTestId('ctr-cw-add').click();
  await expect(page.getByTestId('ctr-note')).toBeVisible(); await expect(cw.getByTestId('ctr-cw-row')).toHaveCount(3);
  await page.goto('/ctr/disputes'); const dp = page.getByTestId('ctr-disputes'); await expect(rowsOf(dp)).toHaveCount(1); await expect(dp.getByTestId('ctr-dp-new')).toBeVisible();
  const dpCsv = await exportCsv(page, dp); expect(dpCsv.lines[1]).toContain(w.dispute.disputeNo); expect(dpCsv.lines).toContain('Disputes: 1 row(s)'); await noOverflow(page); await shot(page, 'disputes', info);
  await search(dp, 'Disputes').fill(w.dispute.disputeNo); await expect(page).toHaveURL(/[?&]q=/); await dp.locator(`a[href="/ctr/disputes?id=${w.dispute.id}"]`).first().click(); await expect(page.getByTestId('ctr-dp-object')).toBeVisible();
  await page.goBack(); await expect(search(dp, 'Disputes')).toHaveValue(w.dispute.disputeNo);
  // the project manager reads all three but may neither create, record an event nor export
  const pm = await open(browser, info, w.c, 'PM', w.s.u('pm'), '/ctr/claims'); await expect(rowsOf(pm.page.getByTestId('ctr-claims'))).toHaveCount(1); await expect(pm.page.getByTestId('ctr-cl-new')).toHaveCount(0); await expect(pm.page.getByTestId('export-menu')).toHaveCount(0);
  await pm.page.goto('/ctr/claim-watchlist'); await expect(pm.page.getByTestId('ctr-cw-row')).toHaveCount(3); await expect(pm.page.getByTestId('ctr-cw-form')).toHaveCount(0);
  await pm.page.goto('/ctr/disputes'); await expect(rowsOf(pm.page.getByTestId('ctr-disputes'))).toHaveCount(1); await expect(pm.page.getByTestId('ctr-dp-new')).toHaveCount(0); await expect(pm.page.getByTestId('export-menu')).toHaveCount(0);
  await pm.context.close(); expect(errors, errors.join('\n')).toEqual([]);
});
