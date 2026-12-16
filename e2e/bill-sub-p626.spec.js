import { auditEvidence } from './output.js';
import { mkdirSync, readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, bigEnough, loadAxe } from './cls-page-helpers.js';
import { company, noOverflow, open, watch, world } from './hse-helpers.js';
import { subWorld } from './ctr-fixture.js';

// Parts 22.05 and 22.06 (subcontractor measurement and bills; vendor invoices): the CLS page work of P626–P630.

// P626–P630 in the browser, at desktop, tablet and phone (subWorld: WO-1 with SB-1 of Rs 48,000 approved and a second measurement recorded,
// WO-2 with 40 cum verified and not billed, WO-3 unmeasured; a cement order with 100 bags accepted, invoice 1 (50 bags) approved and invoice 2
// (10 bags above the order rate) blocked; an empty company for the no-data views):
// P626 Subcontractor measurement: Record and export by permission; the search stays in the address and Back keeps it; the form is checked field by
//   field with the room left on the item; a cancellation asks why on the page, not in a browser dialog; a missing measurement says so.
// P627 Subcontractor bills: Prepare and export by permission; the Work order, Deductions and Compliance columns are filled; Back keeps the list.
// P628 Prepare subcontractor bill: checked field by field with a summary and the focus on the first; the values stay; a valid bill saves; a second
//   bill of a work order with one open is refused; who may not prepare is refused; no work order says so.
// P629 Invoice matching queue: every row reachable through the shared list; the queue, search and page stay in the address; the export is the
//   queue as shown; Register and export by permission.
// P630 Register vendor invoice: checked field by field; a duplicate is said on the invoice number; a matched invoice saves; refused without the grant.
const dir = auditEvidence('p626-p630/result'); mkdirSync(dir, { recursive: true });
const shot = async (page, name, info) => { await page.waitForTimeout(300); await page.screenshot({ path: `${dir}/${info.project.name}-${name}.png`, fullPage: true }); };
const noDialogs = (page) => page.on('dialog', (d) => { throw new Error(`a browser dialog opened: ${d.message()}`); });
// the tests share one world per device and run in order (P628 bills WO-2; P630 invoices 20 of the 40 bags left)
const worlds = {}; const empties = {};
const worldOf = (request, info) => { worlds[info.project.name] ??= subWorld(request, `s${info.project.name[0]}${Date.now().toString(36).slice(-5)}`); return worlds[info.project.name]; };
const emptyOf = async (request, info) => { if (!empties[info.project.name]) { const tag = `e${info.project.name[0]}${Date.now().toString(36).slice(-5)}`; const c = await company(request, tag.toUpperCase()); empties[info.project.name] = { c, s: world(c, tag, [['qs', 'QS'], ['fin', 'FINEX']]) }; } return empties[info.project.name]; };
async function exportCsv(page, list) {
  const menu = list.getByTestId('export-menu'); await menu.locator('summary').click(); const csv = menu.getByRole('button', { name: 'CSV' }); await expect(csv).toBeEnabled();
  const got = page.waitForEvent('download', { timeout: 30_000 }).then((file) => ({ file })); const notice = list.getByTestId('list-notice').filter({ hasText: /\S/ }); const said = notice.waitFor({ timeout: 30_000 }).then(async () => ({ notice: await notice.innerText() })).catch(() => new Promise(() => {}));
  await csv.click(); const out = await Promise.race([got, said]); expect(out.notice, 'the export said instead of downloading').toBeUndefined(); await page.keyboard.press('Escape'); return readFileSync(await out.file.path(), 'utf8');
}
// what each role sees on a register: [role, user, may make, may export]; a role without the view grant is refused
async function byRole(browser, info, w, path, root, make, cases, denied = []) {
  for (const [role, who, canMake, canExport] of cases) {
    const r = await open(browser, info, w.c, role, w.s.u(who), path); await expect(r.page.getByTestId(root)).toBeVisible();
    await expect(r.page.getByTestId(make), `${role} make`).toHaveCount(canMake ? 1 : 0); await expect(r.page.getByTestId('export-menu'), `${role} export`).toHaveCount(canExport ? 1 : 0); await r.context.close();
  }
  for (const [role, who] of denied) { const r = await open(browser, info, w.c, role, w.s.u(who), path); await expect(r.page.getByTestId('no-permission'), `${role} refused`).toBeVisible(); await r.context.close(); }
}
// limited connectivity: a failed read says so with a retry, and the retry recovers
async function offline(page, pattern, ready) {
  await page.route(pattern, (r) => r.abort()); await page.reload(); await expect(page.getByTestId('error-state')).toBeVisible(); await page.unroute(pattern);
  await page.getByTestId('error-state').getByRole('button').first().click(); await expect(ready).toBeVisible();
}

test('FR-01 P626 subcontractor measurement: Record and export by permission, search kept, checked form, cancellation asked on the page', async ({ browser, request }, info) => {
  test.setTimeout(300_000); const w = await worldOf(request, info);
  const { page } = await open(browser, info, w.c, 'QS', w.s.u('qs'), '/bill/sub-measure'); const errors = watch(page); noDialogs(page);
  const list = page.getByTestId('bill-sub-measure'); await expect(page.getByTestId('bill-sm-new')).toBeVisible(); const row = list.locator(`a[href="/bill/sub-measure?id=${w.m2.id}"]`).first();
  if (info.project.name !== 'mobile') await expect(list.locator('tbody tr').filter({ hasText: 'Embankment chainage 0 to 200' }).first()).toContainText(`WO-${w.tag}-1`); // the phone shows cards
  const search = list.getByRole('searchbox').first(); await search.fill('240'); await expect(row).toBeVisible(); await expect(list.locator(`a[href="/bill/sub-measure?id=${w.m1.id}"]`)).toHaveCount(0); await expect(page).toHaveURL(/q=240/); const listUrl = page.url();
  const csv = await exportCsv(page, list); expect(csv).toContain('Embankment chainage 200 to 240'); expect(csv).not.toContain('Embankment chainage 0 to 200');
  await row.click(); await expect(page.getByTestId('bill-sm-object')).toBeVisible(); await page.goBack(); await expect(page).toHaveURL(listUrl); await expect(search).toHaveValue('240');
  await noOverflow(page); await bigEnough(list.locator('.actions-row')); await loadAxe(page); expect(await axeScan(list)).toEqual([]); await shot(page, 'sub-measure', info);
  await offline(page, '**/api/v1/bill/sub-measurements?**', row);
  await page.goto('/bill/sub-measure?id=999999'); await expect(page.getByTestId('bill-sm-missing')).toContainText('This measurement is not here'); await expect(page.getByTestId('no-permission')).toHaveCount(0);
  // the site engineer records: the checks are named on their fields and the room left on the item is checked before the call
  const se = await open(browser, info, w.c, 'SE', w.s.u('se'), '/bill/sub-measure?new=1'); const p = se.page; noDialogs(p); const form = p.getByTestId('bill-sm-form');
  await expect(p.getByTestId('bill-sm-save')).toBeEnabled(); await p.getByTestId('bill-sm-save').click(); await expect(form.getByTestId('bill-error')).toContainText('Please correct the 3 highlighted field(s).'); await expect(p.getByTestId('bill-sm-wo')).toBeFocused();
  await expect(form.locator('label .field-error')).toHaveText(['Choose the work order.', 'Describe what was measured (at least 3 characters).', 'Give a quantity above zero.']);
  await p.getByTestId('bill-sm-wo').selectOption(String(w.w1.id)); await p.getByTestId('bill-sm-item').selectOption(String(w.w1.item)); await p.getByTestId('bill-sm-description').fill('Embankment chainage 240 to 300'); await p.getByTestId('bill-sm-qty').fill('50'); await p.getByTestId('bill-sm-save').click();
  await expect(form.locator('label .field-error')).toHaveText(['Only 30 cum is left on this item; amend the work order first.']); await expect(p.getByTestId('bill-sm-qty')).toBeFocused(); await expect(p.getByTestId('bill-sm-description')).toHaveValue('Embankment chainage 240 to 300');
  await loadAxe(p); expect(await axeScan(form)).toEqual([]); await bigEnough(form.locator('.form-grid, .actions-row')); await noOverflow(p); await shot(p, 'sub-measure-new-errors', info);
  await p.getByTestId('bill-sm-qty').fill('20'); await p.getByTestId('bill-sm-save').click(); const x = p.getByTestId('bill-sm-object'); await expect(x).toHaveAttribute('data-state', 'RECORDED'); await expect(p.getByTestId('bill-sm-qty-value')).toContainText('20');
  await p.getByTestId('bill-sm-cancel').click(); await p.getByTestId('bill-sm-cancel-ask-value').fill('typo'); await p.getByTestId('bill-sm-cancel-ask-ok').click(); await expect(p.getByTestId('bill-sm-cancel-ask')).toContainText('Say why (at least 5 characters).');
  await p.getByTestId('bill-sm-cancel-ask-value').fill('Measured twice by mistake'); await p.getByTestId('bill-sm-cancel-ask-ok').click(); await expect(x).toHaveAttribute('data-state', 'CANCELLED'); await noOverflow(p); await shot(p, 'sub-measure-cancelled', info); await se.context.close();
  await byRole(browser, info, w, '/bill/sub-measure', 'bill-sub-measure', 'bill-sm-new', [['SUBCO', 'sub', true, false], ['PM', 'pm', false, true], ['DIR', 'dr', false, false], ['ACCMGR', 'acc', false, false]], [['QCE', 'qce']]);
  const e = await emptyOf(request, info); const none = await open(browser, info, e.c, 'QS', e.s.u('qs'), '/bill/sub-measure'); await expect(none.page.getByTestId('bill-sub-measure')).toContainText('No measurements'); await shot(none.page, 'sub-measure-no-data', info);
  await none.page.goto('/bill/sub-measure?new=1'); await expect(none.page.getByTestId('bill-sm-no-wo')).toBeVisible(); await none.context.close();
  expect(errors, errors.join('\n')).toEqual([]);
});

test('FR-02 P627 subcontractor bills: Prepare and export by permission, columns filled, the export keeps the search, Back keeps the list', async ({ browser, request }, info) => {
  test.setTimeout(240_000); const w = await worldOf(request, info);
  const { page } = await open(browser, info, w.c, 'QS', w.s.u('qs'), '/bill/sub-bills'); const errors = watch(page); noDialogs(page);
  const list = page.getByTestId('bill-sub-bills'); await expect(page.getByTestId('bill-sb-new')).toBeVisible(); const row = list.locator(`a[href="/bill/sub-bills?id=${w.sb1.id}"]`).first(); await expect(row).toBeVisible();
  if (info.project.name !== 'mobile') { const tr = list.locator('tbody tr').filter({ has: page.locator(`a[href="/bill/sub-bills?id=${w.sb1.id}"]`) }); await expect(tr).toContainText(`WO-${w.tag}-1`); await expect(tr).toContainText('Complete'); await expect(tr).toContainText('5,040'); } // retention, deposit, TDS and cess
  const search = list.getByRole('searchbox').first(); await search.fill('SB-1'); await expect(row).toBeVisible(); await expect(page).toHaveURL(/q=SB-1/); const listUrl = page.url();
  const csv = await exportCsv(page, list); expect(csv).toContain(w.sb1.billNo); expect(csv).toMatch(/: 1 row\(s\)/);
  await row.click(); await expect(page.getByTestId('bill-sb-object')).toHaveAttribute('data-status', 'APPROVED'); await page.goBack(); await expect(page).toHaveURL(listUrl); await expect(search).toHaveValue('SB-1');
  await noOverflow(page); await bigEnough(list.locator('.actions-row')); await loadAxe(page); expect(await axeScan(list)).toEqual([]); await shot(page, 'sub-bills', info);
  await offline(page, '**/api/v1/bill/sub-bills?**', row);
  await page.goto('/bill/sub-bills?id=999999'); await expect(page.getByTestId('bill-sb-missing')).toContainText('This bill is not here'); await expect(page.getByTestId('no-permission')).toHaveCount(0);
  await byRole(browser, info, w, '/bill/sub-bills', 'bill-sub-bills', 'bill-sb-new', [['PM', 'pm', false, true], ['CFO', 'cfo', false, true], ['ACCMGR', 'acc', false, true], ['SE', 'se', false, false], ['DIR', 'dr', false, false]], [['QCE', 'qce']]);
  const e = await emptyOf(request, info); const none = await open(browser, info, e.c, 'QS', e.s.u('qs'), '/bill/sub-bills'); await expect(none.page.getByTestId('bill-sub-bills')).toContainText('No subcontractor bills'); await shot(none.page, 'sub-bills-no-data', info); await none.context.close();
  expect(errors, errors.join('\n')).toEqual([]);
});

test('FR-02 FR-03 P628 prepare subcontractor bill: checked field by field, values kept, a valid bill saves, a second open bill is refused', async ({ browser, request }, info) => {
  test.setTimeout(240_000); const w = await worldOf(request, info);
  const { page } = await open(browser, info, w.c, 'QS', w.s.u('qs'), '/bill/sub-bill-new'); const errors = watch(page); noDialogs(page); const form = page.getByTestId('bill-sb-form');
  await expect(page.getByTestId('bill-sb-save')).toBeEnabled(); await page.getByTestId('bill-sb-to').fill('2020-01-01'); await page.getByTestId('bill-sb-add-manual').click(); await page.getByTestId('bill-sb-save').click();
  await expect(form.getByTestId('bill-error')).toContainText('Please correct the 4 highlighted field(s).'); await expect(page.getByTestId('bill-sb-wo')).toBeFocused();
  await expect(form.locator('label .field-error')).toHaveText(['Choose the work order.', 'The period ends before it starts.', 'Give an amount above zero for recovery 1.', 'Say why for recovery 1 (at least 3 characters).']);
  await expect(page.getByTestId('bill-sb-manual-remove')).toHaveText('Remove recovery 1'); await expect(page.getByTestId('bill-sb-to')).toHaveValue('2020-01-01');
  await loadAxe(page); expect(await axeScan(form)).toEqual([]); await bigEnough(form.locator('.form-grid, .actions-row')); await noOverflow(page); await shot(page, 'sub-bill-new-errors', info);
  await page.getByTestId('bill-sb-manual-remove').click(); await expect(page.getByTestId('bill-sb-manual-row')).toHaveCount(0);
  const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10); await page.getByTestId('bill-sb-wo').selectOption(String(w.w2.id)); await page.getByTestId('bill-sb-to').fill(today);
  await expect(page.getByTestId('bill-sb-preview-items').getByTestId('bill-sb-item')).toHaveCount(1); await page.getByTestId('bill-sb-save').click();
  const x = page.getByTestId('bill-sb-object'); await expect(x).toHaveAttribute('data-status', 'DRAFT'); await expect(page.getByTestId('bill-sb-gross')).toContainText('32,000'); await noOverflow(page); await shot(page, 'sub-bill', info);
  // a second bill of WO-2 while its draft is open: refused by the server, said on the page, the values kept
  await page.goto('/bill/sub-bill-new'); await page.getByTestId('bill-sb-wo').selectOption(String(w.w2.id)); await expect(page.getByTestId('bill-sb-preview')).toBeVisible(); await page.getByTestId('bill-sb-save').click();
  await expect(form.getByTestId('bill-error')).toContainText('not finished'); await expect(page.getByTestId('bill-sb-wo')).toHaveValue(String(w.w2.id)); await shot(page, 'sub-bill-new-conflict', info);
  await offline(page, '**/api/v1/bill/sub-bills/options', page.getByTestId('bill-sb-form'));
  const pd = await open(browser, info, w.c, 'PD', w.s.u('pd'), '/bill/sub-bill-new'); await expect(pd.page.getByTestId('no-permission')).toBeVisible(); await expect(pd.page.getByTestId('bill-sb-save')).toHaveCount(0); await pd.context.close();
  const e = await emptyOf(request, info); const none = await open(browser, info, e.c, 'QS', e.s.u('qs'), '/bill/sub-bill-new'); await expect(none.page.getByTestId('bill-sb-no-wo')).toBeVisible(); await shot(none.page, 'sub-bill-new-no-data', info); await none.context.close();
  expect(errors, errors.join('\n')).toEqual([]);
});

test('FR-02 P629 invoice matching queue: shared list, queue and search kept in the address, export of the queue as shown, by permission', async ({ browser, request }, info) => {
  test.setTimeout(240_000); const w = await worldOf(request, info);
  const { page } = await open(browser, info, w.c, 'FINEX', w.s.u('fin'), '/bill/vendor-invoices'); const errors = watch(page); noDialogs(page);
  const list = page.getByTestId('bill-vendor-invoices'); await expect(page.getByTestId('bill-vi-new')).toBeVisible(); const one = list.locator(`a[href="/bill/vendor-invoices?id=${w.vi1.id}"]`).first(); const two = list.locator(`a[href="/bill/vendor-invoices?id=${w.vi2.id}"]`).first();
  await expect(one).toBeVisible(); await expect(two).toBeVisible();
  await page.getByTestId('bill-vi-f-blocked').click(); await expect(page).toHaveURL(/filter%5Bhold%5D=BLOCKED/); await expect(list.getByTestId('list-context')).toHaveCount(0); await expect(two).toBeVisible(); await expect(one).toHaveCount(0); await expect(page.getByTestId('bill-vi-f-blocked')).toHaveAttribute('aria-pressed', 'true');
  const search = list.getByRole('searchbox').first(); await search.fill('Ultra'); await expect(page).toHaveURL(/q=Ultra/); await expect(two).toBeVisible(); const listUrl = page.url();
  await page.reload(); await expect(page.getByTestId('bill-vi-f-blocked')).toHaveAttribute('aria-pressed', 'true'); await expect(search).toHaveValue('Ultra'); await expect(two).toBeVisible(); await expect(one).toHaveCount(0);
  const csv = await exportCsv(page, list); expect(csv).toContain(`INV/${w.tag}/2`); expect(csv).not.toContain(`INV/${w.tag}/1`);
  await two.click(); await expect(page.getByTestId('bill-vi-object')).toHaveAttribute('data-blocked', '1'); await page.goBack(); await expect(page).toHaveURL(listUrl); await expect(two).toBeVisible();
  await noOverflow(page); await bigEnough(list.locator('.actions-row')); await loadAxe(page); expect(await axeScan(list)).toEqual([]); await shot(page, 'vendor-invoices', info);
  await page.getByTestId('bill-vi-f-all').click(); await expect(page).not.toHaveURL(/filter%5Bhold%5D/); await expect(one).toBeVisible();
  await offline(page, '**/api/v1/bill/vendor-invoices?**', one);
  await page.goto('/bill/vendor-invoices?id=999999'); await expect(page.getByTestId('bill-vi-missing')).toContainText('This invoice is not here'); await expect(page.getByTestId('no-permission')).toHaveCount(0);
  await byRole(browser, info, w, '/bill/vendor-invoices', 'bill-vendor-invoices', 'bill-vi-new', [['ACCMGR', 'acc', false, true], ['CFO', 'cfo', false, true], ['PD', 'pd', false, true], ['PM', 'pm', false, false], ['DIR', 'dr', false, false]], [['QS', 'qs'], ['COMMGR', 'cm'], ['QCE', 'qce']]);
  const e = await emptyOf(request, info); const none = await open(browser, info, e.c, 'FINEX', e.s.u('fin'), '/bill/vendor-invoices'); await expect(none.page.getByTestId('bill-vendor-invoices')).toContainText('No invoices here'); await shot(none.page, 'vendor-invoices-no-data', info); await none.context.close();
  expect(errors, errors.join('\n')).toEqual([]);
});

test('FR-01 BR-01 P630 register vendor invoice: checked field by field, a duplicate said on the invoice number, a matched invoice saves', async ({ browser, request }, info) => {
  test.setTimeout(240_000); const w = await worldOf(request, info);
  const { page } = await open(browser, info, w.c, 'FINEX', w.s.u('fin'), '/bill/vendor-invoice-new'); const errors = watch(page); noDialogs(page); const form = page.getByTestId('bill-vi-form');
  await expect(page.getByTestId('bill-vi-save')).toBeEnabled(); await page.getByTestId('bill-vi-save').click(); await expect(form.getByTestId('bill-error')).toContainText('Please correct the 3 highlighted field(s).'); await expect(page.getByTestId('bill-vi-vendor')).toBeFocused();
  await expect(form.locator('label .field-error')).toHaveText(['Choose the vendor.', 'Choose the purchase order.', 'Give the invoice number.']);
  await page.getByTestId('bill-vi-vendor').selectOption(String(w.vendor)); await page.getByTestId('bill-vi-source').selectOption(String(w.po)); await page.getByTestId('bill-vi-no').fill(`inv/${w.tag}/1`); await page.getByTestId('bill-vi-save').click();
  await expect(page.getByTestId('bill-vi-lines-error')).toHaveText('Tick at least one line of the order.'); await expect(page.getByTestId('bill-vi-pick').first()).toBeFocused();
  await page.getByTestId('bill-vi-pick').first().check(); await page.getByTestId('bill-vi-qty').first().fill('5'); await expect(page.getByTestId('bill-vi-duplicate')).toBeVisible(); await page.getByTestId('bill-vi-save').click();
  await expect(form.getByTestId('bill-error')).toContainText('Please correct the 1 highlighted field(s).'); await expect(form.locator('label .field-error')).toContainText(['registered already']); await expect(page.getByTestId('bill-vi-no')).toBeFocused(); await expect(page.getByTestId('bill-vi-no')).toHaveValue(`inv/${w.tag}/1`);
  await loadAxe(page); expect(await axeScan(form)).toEqual([]); await bigEnough(form.locator('.form-grid, .actions-row')); await bigEnough(form.locator('.bill-check')); await noOverflow(page); await shot(page, 'vendor-invoice-new-duplicate', info);
  await page.getByTestId('bill-vi-no').fill(`INV/${w.tag}/3`); await page.getByTestId('bill-vi-gstin').fill('27aaacc'); await page.getByTestId('bill-vi-save').click(); await expect(form.locator('label .field-error')).toHaveText(['Not a valid GSTIN: 15 characters, such as 27AAACC1234A1Z5.']); await expect(page.getByTestId('bill-vi-gstin')).toHaveValue('27AAACC');
  await page.getByTestId('bill-vi-gstin').fill(''); await page.getByTestId('bill-vi-qty').first().fill('20'); await page.getByTestId('bill-vi-rate').first().fill('400'); await expect(page.getByTestId('bill-vi-preview')).toHaveAttribute('data-match', 'MATCHED'); await page.getByTestId('bill-vi-save').click();
  const x = page.getByTestId('bill-vi-object'); await expect(x).toHaveAttribute('data-match', 'MATCHED'); await expect(page.getByTestId('bill-vi-total')).toContainText('9,440'); await noOverflow(page); await shot(page, 'vendor-invoice', info);
  // the same number again through the API: refused by the server whatever the page says
  const again = await request.post('/api/v1/bill/vendor-invoices', { headers: { 'x-erp-roles': 'FINEX', 'x-erp-company': String(w.c), 'x-erp-user': w.s.u('fin'), 'idempotency-key': `${Date.now()}-again` }, data: { invoiceKind: 'PO', vendorId: w.vendor, poId: w.po, invoiceNo: `INV/${w.tag}/3`, invoiceDate: new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10), source: 'MANUAL', lines: [{ poLineId: w.pl, qty: 1, rate: 400, gstPct: 18 }] } });
  expect(again.status(), await again.text()).toBe(409);
  await page.goto('/bill/vendor-invoice-new'); await offline(page, '**/api/v1/bill/vendor-invoices/options', page.getByTestId('bill-vi-form'));
  const acc = await open(browser, info, w.c, 'ACCMGR', w.s.u('acc'), '/bill/vendor-invoice-new'); await expect(acc.page.getByTestId('no-permission')).toBeVisible(); await expect(acc.page.getByTestId('bill-vi-save')).toHaveCount(0); await acc.context.close();
  const e = await emptyOf(request, info); const none = await open(browser, info, e.c, 'FINEX', e.s.u('fin'), '/bill/vendor-invoice-new'); await expect(none.page.getByTestId('bill-vi-no-source')).toBeVisible(); await shot(none.page, 'vendor-invoice-new-no-data', info); await none.context.close();
  expect(errors, errors.join('\n')).toEqual([]);
});
