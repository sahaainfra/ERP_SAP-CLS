import { auditEvidence } from './output.js';
import { mkdirSync, readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, bigEnough, loadAxe } from './cls-page-helpers.js';
import { db, noOverflow, open, watch } from './hse-helpers.js';
import { billQtyWorld } from './ctr-fixture.js';

// P616–P620 in the browser, at desktop, tablet and phone (billQtyWorld: a contract BOQ with 2.1 approaching, 2.2 over and 2.3 within its quantity,
// one deviation statement, one extra item and one draft RA bill; project B has no BOQ):
// P616 Quantity reconciliation: the filters stay in the address through a reload; the forecast is checked field by field and keeps its values;
//   export only for who may export, and a failed export says so; project B shows the no-data state; QA is refused.
// P617 Quantity limits: the project stays in the address.
// P618 Deviations: New and export by permission; the export keeps the search; Back keeps the list; the statement and extra item forms are
//   checked field by field; withdrawing an extra item asks in the page.
// P619 Client bills: Prepare and export by permission; Back keeps the list.
// P620 Prepare RA bill: checked with a summary, a message on each field and the focus on the first; the values stay; a valid bill saves.
const dir = auditEvidence('p616-p620/result'); mkdirSync(dir, { recursive: true });
const shot = async (page, name, info) => { await page.waitForTimeout(300); await page.screenshot({ path: `${dir}/${info.project.name}-${name}.png`, fullPage: true }); };
const noDialogs = (page) => page.on('dialog', (d) => { throw new Error(`a browser dialog opened: ${d.message()}`); });
const worlds = {};
const worldOf = (request, info) => { worlds[info.project.name] ??= billQtyWorld(request, `b${info.project.name[0]}${Date.now().toString(36).slice(-5)}`); return worlds[info.project.name]; };
// Downloads the list's CSV from the export menu, failing if the list says something instead
async function exportCsv(page, list) {
  const menu = list.getByTestId('export-menu'); await menu.locator('summary').click(); const csv = menu.getByRole('button', { name: 'CSV' }); await expect(csv).toBeEnabled();
  const got = page.waitForEvent('download', { timeout: 30_000 }).then((file) => ({ file })); const notice = list.getByTestId('list-notice').filter({ hasText: /\S/ }); const said = notice.waitFor({ timeout: 30_000 }).then(async () => ({ notice: await notice.innerText() })).catch(() => new Promise(() => {}));
  await csv.click(); const out = await Promise.race([got, said]); expect(out.notice, 'the export said instead of downloading').toBeUndefined(); await page.keyboard.press('Escape'); return readFileSync(await out.file.path(), 'utf8');
}

test('FR-01 FR-04 P616 quantity reconciliation: filters in the address, the forecast checked field by field, export by permission, no data and refused', async ({ browser, request }, info) => {
  test.setTimeout(240_000); const w = await worldOf(request, info); const A = String(w.s.A);
  const { page } = await open(browser, info, w.c, 'QS', w.s.u('qs'), `/bill/qty-recon?projectId=${A}`); const errors = watch(page); noDialogs(page);
  const rows = page.getByTestId('bill-recon-row'); await expect(rows).toHaveCount(3);
  expect(await rows.evaluateAll((rs) => rs.map((r) => `${r.dataset.code}=${r.dataset.level}`))).toEqual(['2.1=APPROACHING', '2.2=OVER', '2.3=OK']);
  await page.getByTestId('bill-recon-level').selectOption('OVER'); await expect(page).toHaveURL(/level=OVER/); await expect(rows).toHaveCount(1);
  await page.reload(); await expect(page.getByTestId('bill-recon-level')).toHaveValue('OVER'); await expect(page.getByTestId('bill-recon-project')).toHaveValue(A); await expect(rows).toHaveCount(1);
  await page.getByTestId('bill-recon-level').selectOption(''); await expect(page).not.toHaveURL(/level=/); await expect(rows).toHaveCount(3);
  await expect(page.getByTestId('bill-recon-limits')).toHaveAttribute('href', `/bill/qty-limits?projectId=${A}`);
  // export: a failed download says so in the page; then it downloads
  await page.route('**/api/v1/bill/qty-recon/export**', (r) => r.abort()); await page.getByTestId('bill-recon-export').click(); await expect(page.getByTestId('bill-recon-error')).toBeVisible(); await page.unroute('**/api/v1/bill/qty-recon/export**');
  const dl = page.waitForEvent('download'); await page.getByTestId('bill-recon-export').click(); expect((await dl).suggestedFilename()).toMatch(/\.csv$/); await expect(page.getByTestId('bill-recon-error')).toHaveCount(0);
  await noOverflow(page); await loadAxe(page); expect(await axeScan(page.getByTestId('bill-recon'))).toEqual([]); await shot(page, 'qty-recon', info);
  // the forecast: -5 with no basis is named on both fields, the focus goes to the first, the values stay
  await rows.first().getByTestId('bill-recon-open').click(); const detail = page.getByTestId('bill-recon-detail'); await expect(detail).toBeVisible(); await expect(page.getByTestId('bill-forecast-save')).toBeEnabled();
  await page.getByTestId('bill-forecast-qty').fill('-5'); await page.getByTestId('bill-forecast-save').click();
  await expect(detail.getByTestId('bill-error')).toContainText('Please correct the 2 highlighted field(s).'); await expect(page.getByTestId('bill-forecast-qty')).toBeFocused();
  await expect(detail.locator('label .field-error')).toHaveText(['Enter the forecast quantity: a number of zero or more.', 'Say what the forecast is based on (at least 5 characters).']);
  await expect(page.getByTestId('bill-forecast-qty')).toHaveValue('-5'); await expect(page.getByTestId('bill-forecast-qty')).toHaveAttribute('aria-invalid', 'true');
  await loadAxe(page); expect(await axeScan(detail)).toEqual([]); await bigEnough(page.getByTestId('bill-forecast-form')); await noOverflow(page); await shot(page, 'qty-recon-forecast-errors', info);
  await page.getByTestId('bill-forecast-qty').fill('104'); await page.getByTestId('bill-forecast-basis').fill('Revised drawing R2 adds two footings'); await page.getByTestId('bill-forecast-save').click();
  await expect(page.getByTestId('bill-note')).toHaveText('The forecast is saved.'); await expect(detail.locator('.field-error')).toHaveCount(0);
  // no data: project B has no BOQ
  await page.goto(`/bill/qty-recon?projectId=${w.B}`); await expect(page.getByTestId('bill-recon').locator('.empty-state')).toContainText('No items to show'); await expect(rows).toHaveCount(0); await noOverflow(page); await shot(page, 'qty-recon-no-data', info);
  // the site engineer reads without export; QA is refused
  const se = await open(browser, info, w.c, 'SE', w.s.u('se'), `/bill/qty-recon?projectId=${A}&level=OVER`); await expect(se.page.getByTestId('bill-recon-row')).toHaveCount(1); await expect(se.page.getByTestId('bill-recon-export')).toHaveCount(0); await se.context.close();
  const qce = await open(browser, info, w.c, 'QCE', w.s.u('qce'), `/bill/qty-recon?projectId=${A}`); await expect(qce.page.getByTestId('no-permission')).toBeVisible(); await expect(qce.page.getByTestId('bill-recon-table')).toHaveCount(0); await qce.context.close();
  expect(errors, errors.join('\n')).toEqual([]);
});

test('FR-04 P617 quantity limits: the project stays in the address and the items near their limit are listed', async ({ browser, request }, info) => {
  test.setTimeout(180_000); const w = await worldOf(request, info); const A = String(w.s.A);
  const { page } = await open(browser, info, w.c, 'QS', w.s.u('qs'), '/bill/qty-limits'); const errors = watch(page); noDialogs(page);
  await expect(page.getByTestId('bill-limits')).toBeVisible(); await page.getByTestId('bill-limits-project').selectOption(A); await expect(page).toHaveURL(new RegExp(`projectId=${A}`));
  await expect(page.getByTestId('bill-limits-table')).toBeVisible(); await page.reload(); await expect(page.getByTestId('bill-limits-project')).toHaveValue(A); await expect(page.getByTestId('bill-limits-row').first()).toBeVisible();
  const codes = await page.getByTestId('bill-limits-row').evaluateAll((rs) => rs.map((r) => r.innerText)); expect(codes.join(' ')).toContain('2.1'); expect(codes.join(' ')).toContain('2.2'); expect(codes.join(' ')).not.toContain('2.3 ');
  await noOverflow(page); await loadAxe(page); expect(await axeScan(page.getByTestId('bill-limits'))).toEqual([]); await bigEnough(page.getByTestId('bill-limits').locator('.form-grid, .actions-row')); await shot(page, 'qty-limits', info);
  await page.goto(`/bill/qty-limits?projectId=${w.B}`); await expect(page.getByTestId('bill-limits-project')).toHaveValue(String(w.B)); await expect(page.getByTestId('bill-limits-table')).toHaveCount(0); await expect(page.getByTestId('bill-limits').locator('.empty-state')).toBeVisible();
  expect(errors, errors.join('\n')).toEqual([]);
});

test('FR-02 FR-03 BR-01 P618 deviations: New and export by permission, the export keeps the search, the forms checked, withdraw asks in the page', async ({ browser, request }, info) => {
  test.setTimeout(300_000); const w = await worldOf(request, info);
  const { page } = await open(browser, info, w.c, 'QS', w.s.u('qs'), '/bill/deviations'); const errors = watch(page); noDialogs(page);
  const list = page.getByTestId('bill-deviations'); await expect(page.getByTestId('bill-ds-new')).toBeVisible(); const search = list.getByRole('searchbox').first();
  await search.fill(w.ds.docNo); await expect(page).toHaveURL(new RegExp(w.ds.docNo.split('/').pop())); const listUrl = page.url();
  const csv = await exportCsv(page, list); expect(csv).toContain(w.ds.docNo);
  await list.locator(`a[href="/bill/deviations?id=${w.ds.id}"]`).first().click(); await expect(page.getByTestId('bill-ds-object')).toBeVisible(); await page.goBack(); await expect(page).toHaveURL(listUrl); await expect(search).toHaveValue(w.ds.docNo);
  await noOverflow(page); await bigEnough(list.locator('.actions-row')); await shot(page, 'deviations', info);
  // a new statement: nothing picked is named, and a picked item without its reason is named on its row
  await page.goto(`/bill/deviations?new=1&projectId=${w.s.A}`); const form = page.getByTestId('bill-ds-form'); await expect(page.getByTestId('bill-ds-save')).toBeEnabled();
  await page.getByTestId('bill-ds-project').selectOption(''); await page.getByTestId('bill-ds-notes').fill('Monthly statement'); await page.getByTestId('bill-ds-save').click();
  await expect(form.getByTestId('bill-error')).toContainText('Please correct the 1 highlighted field(s).'); await expect(page.getByTestId('bill-ds-project')).toBeFocused(); await expect(form.locator('label .field-error')).toHaveText(['Choose the project.']); await expect(page.getByTestId('bill-ds-notes')).toHaveValue('Monthly statement');
  await page.getByTestId('bill-ds-project').selectOption(String(w.s.A)); await expect(page.getByTestId('bill-ds-candidate').first()).toBeVisible(); await page.getByTestId('bill-ds-pick').first().check(); await page.getByTestId('bill-ds-save').click();
  await expect(form.getByTestId('bill-error')).toContainText('Please correct the 1 highlighted field(s).'); await expect(page.getByTestId('bill-ds-reason').first()).toBeFocused(); await expect(form.locator('[data-testid=bill-ds-candidates] .field-error')).toHaveText(['Give the reason for this item (at least 5 characters).']);
  await loadAxe(page); expect(await axeScan(form)).toEqual([]); await bigEnough(form.locator('.form-grid, .actions-row')); await noOverflow(page); await shot(page, 'deviation-new-errors', info);
  // a new extra item: every missing field is named; the values stay
  await page.goto('/bill/deviations?xnew=1'); const xf = page.getByTestId('bill-xi-form'); await expect(page.getByTestId('bill-xi-save')).toBeEnabled(); await page.getByTestId('bill-xi-instruction').fill('EI/09'); await page.getByTestId('bill-xi-qty').fill('0'); await page.getByTestId('bill-xi-save').click();
  await expect(xf.getByTestId('bill-error')).toContainText('Please correct the 5 highlighted field(s).'); await expect(page.getByTestId('bill-xi-project')).toBeFocused();
  await expect(xf.locator('label .field-error')).toHaveText(['Choose the project.', 'Describe the item (at least 3 characters).', 'Enter the unit.', 'Enter a quantity greater than zero.', 'Give the reason (at least 5 characters).']);
  await expect(page.getByTestId('bill-xi-instruction')).toHaveValue('EI/09'); await loadAxe(page); expect(await axeScan(xf)).toEqual([]); await bigEnough(xf); await noOverflow(page); await shot(page, 'extra-new-errors', info);
  // withdrawing the extra item asks for the reason in the page
  await page.goto(`/bill/deviations?extra=${w.xi.id}`); const x = page.getByTestId('bill-xi-object'); await expect(x).toBeVisible();
  await page.getByTestId('bill-xi-withdraw').click(); const ask = page.getByTestId('bill-xi-withdraw-ask'); await expect(ask.getByTestId('bill-xi-withdraw-ask-value')).toBeFocused(); await expect(page.getByTestId('bill-xi-withdraw')).toHaveAttribute('aria-expanded', 'true');
  await ask.getByTestId('bill-xi-withdraw-ask-value').fill('oops'); await ask.getByTestId('bill-xi-withdraw-ask-ok').click(); await expect(ask.locator('.field-error')).toHaveText('Say why (at least 5 characters).');
  await loadAxe(page); expect(await axeScan(ask)).toEqual([]); await bigEnough(ask); await noOverflow(page); await shot(page, 'extra-withdraw-ask', info);
  await ask.getByRole('button', { name: 'Not now' }).click(); await expect(ask).toHaveCount(0); await expect(page.getByTestId('bill-xi-withdraw')).toBeFocused();
  await page.getByTestId('bill-xi-withdraw').click(); await ask.getByTestId('bill-xi-withdraw-ask-value').fill('The engineer took the instruction back'); await ask.getByTestId('bill-xi-withdraw-ask-ok').click(); await expect(page.getByTestId('bill-note')).toHaveText('Withdrawn.'); await expect(ask).toHaveCount(0);
  // the project manager decides but does not create; the director only reads
  const pm = await open(browser, info, w.c, 'PM', w.s.u('pm'), '/bill/deviations'); await expect(pm.page.getByTestId('bill-deviations')).toBeVisible(); await expect(pm.page.getByTestId('bill-ds-new')).toHaveCount(0); await expect(pm.page.getByTestId('export-menu')).toHaveCount(1);
  await pm.page.goto('/bill/deviations?tab=extras'); await expect(pm.page.getByTestId('bill-xi-new')).toHaveCount(0); await pm.context.close();
  const dr = await open(browser, info, w.c, 'DIR', w.s.u('dr'), '/bill/deviations'); await expect(dr.page.getByTestId('bill-deviations')).toBeVisible(); await expect(dr.page.getByTestId('bill-ds-new')).toHaveCount(0); await expect(dr.page.getByTestId('export-menu')).toHaveCount(0); await shot(dr.page, 'deviations-dir', info); await dr.context.close();
  const se = await open(browser, info, w.c, 'SE', w.s.u('se'), '/bill/deviations'); await expect(se.page.getByTestId('no-permission')).toBeVisible(); await se.context.close();
  expect(errors, errors.join('\n')).toEqual([]);
});

test('FR-04 FR-05 BR-02 P619 client bills: Prepare and export by permission, the export keeps the search, Back keeps the list', async ({ browser, request }, info) => {
  test.setTimeout(240_000); const w = await worldOf(request, info);
  const { page } = await open(browser, info, w.c, 'QS', w.s.u('qs'), '/bill/client-bills'); const errors = watch(page); noDialogs(page);
  const list = page.getByTestId('bill-client-bills'); await expect(page.getByTestId('bill-cb-new')).toBeVisible(); const search = list.getByRole('searchbox').first();
  await search.fill(w.cb.billNo.split('/').pop()); await expect(list.locator(`a[href="/bill/client-bills?id=${w.cb.id}"]`).first()).toBeVisible(); const listUrl = page.url(); expect(listUrl).toMatch(/\?/);
  const csv = await exportCsv(page, list); expect(csv).toContain(w.cb.billNo);
  await list.locator(`a[href="/bill/client-bills?id=${w.cb.id}"]`).first().click(); await expect(page.getByTestId('bill-cb-object')).toBeVisible(); await page.goBack(); await expect(page).toHaveURL(listUrl); await expect(search).toHaveValue(w.cb.billNo.split('/').pop());
  await noOverflow(page); await bigEnough(list.locator('.actions-row')); await loadAxe(page); expect(await axeScan(list)).toEqual([]); await shot(page, 'client-bills', info);
  // a failed read recovers
  await page.route('**/api/v1/bill/client-bills?**', (r) => r.abort()); await page.reload(); await expect(page.getByTestId('error-state')).toBeVisible(); await page.unroute('**/api/v1/bill/client-bills?**');
  await page.getByTestId('error-state').getByRole('button').first().click(); await expect(list.locator(`a[href="/bill/client-bills?id=${w.cb.id}"]`).first()).toBeVisible();
  // the project manager approves but does not prepare; the director reads without export; QA is refused
  const pm = await open(browser, info, w.c, 'PM', w.s.u('pm'), '/bill/client-bills'); await expect(pm.page.getByTestId('bill-client-bills')).toBeVisible(); await expect(pm.page.getByTestId('bill-cb-new')).toHaveCount(0); await expect(pm.page.getByTestId('export-menu')).toHaveCount(1); await pm.context.close();
  const dr = await open(browser, info, w.c, 'DIR', w.s.u('dr'), '/bill/client-bills'); await expect(dr.page.getByTestId('bill-client-bills')).toBeVisible(); await expect(dr.page.getByTestId('bill-cb-new')).toHaveCount(0); await expect(dr.page.getByTestId('export-menu')).toHaveCount(0); await shot(dr.page, 'client-bills-dir', info); await dr.context.close();
  const qce = await open(browser, info, w.c, 'QCE', w.s.u('qce'), '/bill/client-bills'); await expect(qce.page.getByTestId('no-permission')).toBeVisible(); await qce.context.close();
  expect(errors, errors.join('\n')).toEqual([]);
});

test('FR-01 FR-02 FR-04 BR-01 P620 prepare an RA bill: checked with a summary and a message on each field, the values stay, a valid bill saves', async ({ browser, request }, info) => {
  test.setTimeout(240_000); const w = await worldOf(request, info);
  const { page } = await open(browser, info, w.c, 'QS', w.s.u('qs'), '/bill/client-bill-new'); const errors = watch(page); noDialogs(page);
  const form = page.getByTestId('bill-cb-form'); await expect(form).toBeVisible(); await expect(page.getByTestId('bill-cb-save')).toBeEnabled();
  await page.getByTestId('bill-cb-notes').fill('RA for the footings'); await page.getByTestId('bill-cb-gst').fill('120'); await page.getByTestId('bill-cb-add-manual').click(); await page.getByTestId('bill-cb-manual-amount').fill('500');
  await page.getByTestId('bill-cb-save').click(); await expect(form.getByTestId('bill-error')).toContainText(/Please correct the \d+ highlighted field\(s\)\./); await expect(page.getByTestId('bill-cb-project')).toBeFocused();
  const said = await form.locator('label .field-error').allInnerTexts(); expect(said).toContain('Choose the project.'); expect(said).toContain('Enter a GST rate from 0 to 100, or leave it empty for the company rate.'); expect(said).toContain('Give the reason for this deduction (at least 3 characters).');
  await expect(page.getByTestId('bill-cb-notes')).toHaveValue('RA for the footings'); await expect(page.getByTestId('bill-cb-manual-amount')).toHaveValue('500'); await expect(page.getByTestId('bill-cb-manual-remove')).toHaveAttribute('aria-label', 'Remove deduction 1');
  await loadAxe(page); expect(await axeScan(form)).toEqual([]); await bigEnough(form.locator('.form-grid, .actions-row')); await noOverflow(page); await shot(page, 'client-bill-new-errors', info);
  // the contract still has the fixture's draft: the server's refusal is shown and the values stay
  await page.getByTestId('bill-cb-project').selectOption(String(w.s.A)); await page.getByTestId('bill-cb-contract').selectOption(String(w.k)); await page.getByTestId('bill-cb-gst').fill(''); await page.getByTestId('bill-cb-manual-reason').fill('Water used by the contractor');
  await expect(page.getByTestId('bill-cb-preview')).toBeVisible(); await page.getByTestId('bill-cb-save').click(); await expect(form.getByTestId('bill-error')).toContainText('has a bill that is not finished'); await expect(page.getByTestId('bill-cb-manual-reason')).toHaveValue('Water used by the contractor');
  db().prepare("UPDATE bill_client_bills SET status = 'CANCELLED', deleted_at = datetime('now') WHERE id = ?").run(w.cb.id);
  await page.getByTestId('bill-cb-save').click(); await expect(page.getByTestId('bill-cb-object')).toHaveAttribute('data-status', 'DRAFT'); await page.getByTestId('bill-cb-tab-deductions').click(); await expect(page.getByTestId('bill-cb-object')).toContainText('Water used by the contractor');
  await noOverflow(page); await shot(page, 'client-bill-saved', info);
  const pm = await open(browser, info, w.c, 'PM', w.s.u('pm'), '/bill/client-bill-new'); await expect(pm.page.getByTestId('no-permission')).toBeVisible(); await expect(pm.page.getByTestId('bill-cb-save')).toHaveCount(0); await pm.context.close();
  expect(errors, errors.join('\n')).toEqual([]);
});
