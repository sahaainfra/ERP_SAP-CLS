// Parts 23.03–23.04 (briefs P651–P655): the debit note, payables, payment proposal, payment and bank account pages.
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { api, open } from './hse-helpers.js';
import { pmWorld, userOf } from './pm-fixture.js';

// P651–P655 at desktop, tablet and phone on the payables and payments fixture (e2e/pm-fixture.js: two vendors, three approved AP bills, a debit
// note waiting and one draft, two company bank accounts, a proposal paid with its UTR and one draft): the lists keep their search in the address
// and export with the grant, the forms check before they send with a focused error summary and keep what was typed, the actions ask on the page,
// a missing record says so, the payables keep their tab, vendor and dates in the address, and the bank account form recovers from a conflict.
let shared;
const worldOf = (request, info) => { shared ??= pmWorld(request, `pm${info.project.name[0]}${Date.now().toString(36).slice(-4)}`); return shared; };
const download = async (page, button) => { const [file] = await Promise.all([page.waitForEvent('download'), button.click()]); return { name: file.suggestedFilename(), text: readFileSync(await file.path()).toString() }; };
const csvOf = async (page, root) => {
  const exports = root.getByTestId('export-menu');
  if (!(await exports.getByRole('button', { name: 'CSV' }).isVisible())) await exports.locator('summary').click();
  const { text } = await download(page, exports.getByRole('button', { name: 'CSV' })); await page.keyboard.press('Escape'); return text;
};
// a row's link: the code alone in a table, the code then the card's fields on a phone
const row = (root, code) => root.getByRole('link', { name: new RegExp(`^${code.replace(/[/.-]/g, '\\$&')}(?![0-9_/-]|[A-Z](?![a-z]))`) });
const as = (browser, info, w, role, path) => open(browser, info, w.c, role, userOf(w, role), path);
const call = (request, w, role, method, path, body) => api(request, w.c, role, userOf(w, role), method, path, body);

test('P651 debit notes: search in the address and kept on Back, export only with fin.debit_note.export, the form only for its maker and checked before it sends, withdraw asks on the page', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'ACCMGR', '/finance/debit-notes');
  const list = page.getByTestId('ap-notes');
  await expect(row(list, w.dn2.docNo).first()).toBeVisible();
  const csv = await csvOf(page, list);
  expect(csv).toContain('Cement billed above the agreed rate'); expect(csv).toContain('Twenty bags short on delivery');
  await list.getByRole('searchbox').first().fill('Twenty bags');
  await expect(page).toHaveURL(/q=Twenty/);
  await expect(row(list, w.dn1.docNo)).toHaveCount(0);
  await row(list, w.dn2.docNo).first().click();
  await expect(page.getByTestId('ap-note')).toHaveAttribute('data-status', 'DRAFT');
  await page.goBack();
  await expect(page.getByTestId('ap-notes').getByRole('searchbox').first()).toHaveValue('Twenty bags');
  await page.goto('/finance/debit-notes?id=999999');
  await expect(page.getByTestId('ap-note-missing')).toBeVisible();
  await context.close();

  const dir = await as(browser, info, w, 'DIR', '/finance/debit-notes');
  await expect(row(dir.page.getByTestId('ap-notes'), w.dn1.docNo).first()).toBeVisible();
  await expect(dir.page.getByTestId('export-menu')).toHaveCount(0);
  await dir.context.close();
  const cfo = await as(browser, info, w, 'CFO', '/finance/debit-notes?new=1');
  await expect(cfo.page.getByTestId('no-permission')).toBeVisible();
  await expect(cfo.page.getByTestId('ap-note-form')).toHaveCount(0);
  await cfo.context.close();

  const fin = await as(browser, info, w, 'FINEX', '/finance/debit-notes?new=1');
  await fin.page.getByTestId('dn-amount').fill('5,900');
  await fin.page.getByTestId('dn-save').click();
  const summary = fin.page.getByTestId('dn-form-errors');
  await expect(summary).toBeFocused();
  for (const text of ['Choose the vendor', 'Say what the note is for', 'Enter an amount above zero']) await expect(summary).toContainText(text);
  await summary.getByRole('link', { name: /Vendor/ }).click();
  await expect(fin.page.getByTestId('dn-partner')).toBeFocused();
  await expect(fin.page.getByTestId('dn-amount')).toHaveValue('5,900');
  await expect(fin.page.getByTestId('dn-amount')).toHaveAttribute('aria-invalid', 'true');
  // the bill is chosen from the vendor's approved bills (it was a number typed from the bill's link); a new vendor clears it
  await expect(fin.page.getByTestId('dn-bill')).toBeDisabled();
  await fin.page.getByTestId('dn-partner').selectOption(String(w.deccan));
  await expect(fin.page.getByTestId('dn-bill').locator('option')).toHaveCount(3);
  await fin.page.getByTestId('dn-bill').selectOption(String(w.bills[1]));
  await expect(fin.page.getByTestId('dn-bill')).toHaveValue(String(w.bills[1]));
  await fin.page.getByTestId('dn-partner').selectOption(String(w.charminar));
  await expect(fin.page.getByTestId('dn-bill')).toHaveValue('');
  await expect(fin.page.getByTestId('dn-bill').locator('option')).toHaveCount(2);
  // withdraw the note waiting for approval: the reason is asked on the page, Not now gives the focus back
  await fin.page.goto(`/finance/debit-notes?id=${w.dn1.id}`);
  await expect(fin.page.getByTestId('ap-note')).toHaveAttribute('data-status', 'SUBMITTED');
  await fin.page.getByTestId('dn-withdraw').click();
  await expect(fin.page.locator('#dn-ask-h')).toBeFocused();
  await fin.page.getByTestId('dn-ask-cancel').click();
  await expect(fin.page.getByTestId('dn-withdraw')).toBeFocused();
  await fin.page.getByTestId('dn-withdraw').click();
  await fin.page.getByTestId('dn-ask-reason').fill('no');
  await fin.page.getByTestId('dn-ask-ok').click();
  await expect(fin.page.getByTestId('dn-ask-errors')).toBeFocused();
  await fin.page.getByTestId('dn-ask-reason').fill('The vendor sent a revised rate');
  await fin.page.getByTestId('dn-ask-ok').click();
  await expect(fin.page.getByTestId('ap-note')).toHaveAttribute('data-status', 'DRAFT');
  await expect(fin.page.getByTestId('dn-note')).toContainText('Withdrawn');
  await fin.context.close();
  const qs = await as(browser, info, w, 'QS', '/finance/debit-notes');
  await expect(qs.page.getByTestId('no-permission')).toBeVisible();
  await qs.context.close();
});

test('P652 payables: the tab, the vendor and the dates are kept in the address, the TDS range is checked, the reports say their date, exports only with fin.bill.export', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'ACCMGR', '/finance/payables');
  await page.getByTestId('ap-ledger-partner').selectOption(String(w.deccan));
  await expect(page).toHaveURL(new RegExp(`partnerId=${w.deccan}`));
  await expect(page.getByTestId('ap-ledger-closing')).toBeVisible();
  await expect(page.getByTestId('ap-ledger-context')).toContainText('Deccan Cement Traders');
  const st = await download(page, page.getByTestId('ap-statement')); expect(st.name).toMatch(/^statement-.*\.pdf$/);
  await page.reload();
  await expect(page.getByTestId('ap-ledger-partner')).toHaveValue(String(w.deccan));
  await page.getByTestId('ap-tab-ageing').click();
  await expect(page).toHaveURL(/tab=ageing/); await expect(page).not.toHaveURL(/partnerId/);
  await expect(page.getByTestId('ap-report-context')).toContainText('As on');
  await expect(page.getByTestId('ap-ageing-totals').locator('td[data-label]').first()).toBeVisible();
  const ageing = await download(page, page.getByTestId('ap-ageing-export')); expect(ageing.text).toContain('Charminar Facility Services');
  // the tab list moves with the arrow keys
  await page.getByTestId('ap-tab-ageing').press('ArrowRight');
  await expect(page.getByTestId('ap-tab-msme')).toBeFocused(); await expect(page).toHaveURL(/tab=msme/);
  await page.getByTestId('ap-tab-tds').click();
  await page.getByTestId('ap-tds-from').fill('2026-11-30'); await page.getByTestId('ap-tds-to').fill('2026-10-01');
  await page.getByTestId('ap-tds-show').click();
  const errors = page.getByTestId('ap-tds-errors');
  await expect(errors).toBeFocused(); await expect(errors).toContainText('The end date cannot be before the start date');
  await expect(page.getByTestId('ap-tds-from')).toHaveValue('2026-11-30');
  await page.getByTestId('ap-tds-from').fill('2026-10-01'); await page.getByTestId('ap-tds-to').fill('2026-10-31');
  await page.getByTestId('ap-tds-show').click();
  await expect(page).toHaveURL(/tab=tds/); await expect(page).toHaveURL(/from=2026-10-01/); await expect(page).toHaveURL(/to=2026-10-31/);
  await expect(page.getByTestId('ap-report-context')).toContainText('2026-10-01 to 2026-10-31');
  await expect(page.getByTestId('ap-tds-total')).toContainText('2,000');
  const tds = await download(page, page.getByTestId('ap-tds-export')); expect(tds.text).toContain('Deccan Cement Traders');
  await page.reload();
  await expect(page.getByTestId('ap-tds-from')).toHaveValue('2026-10-01');
  await expect(page.getByTestId('ap-tab-tds')).toHaveAttribute('aria-selected', 'true');
  await context.close();

  const dir = await as(browser, info, w, 'DIR', `/finance/payables?partnerId=${w.deccan}`);
  await expect(dir.page.getByTestId('ap-ledger-closing')).toBeVisible();
  await expect(dir.page.getByTestId('ap-statement')).toHaveCount(0);
  await dir.page.getByTestId('ap-tab-tds').click();
  await expect(dir.page.getByTestId('ap-tds-total')).toBeVisible();
  await expect(dir.page.getByTestId('ap-tds-export')).toHaveCount(0);
  await dir.context.close();
  const qs = await as(browser, info, w, 'QS', '/finance/payables');
  await expect(qs.page.getByTestId('no-permission')).toBeVisible();
  await qs.context.close();
});

test('P653 payment proposals: search in the address, export only with fin.proposal.export, the form only for its maker and checked before it sends, withdraw and release ask on the page', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'ACCMGR', '/finance/payment-proposals');
  const list = page.getByTestId('pm-proposals');
  await expect(row(list, w.p2.docNo).first()).toBeVisible();
  const csv = await csvOf(page, list);
  expect(csv).toContain(w.p1.docNo); expect(csv).toContain(w.p2.docNo);
  await list.getByRole('searchbox').first().fill(w.p2.docNo);
  await expect(page).toHaveURL(/q=/);
  await expect(row(list, w.p1.docNo)).toHaveCount(0);
  await row(list, w.p2.docNo).first().click();
  await expect(page.getByTestId('pm-run')).toHaveAttribute('data-status', 'DRAFT');
  await page.goBack();
  await expect(page.getByTestId('pm-proposals').getByRole('searchbox').first()).toHaveValue(w.p2.docNo);
  await page.goto('/finance/payment-proposals?id=999999');
  await expect(page.getByTestId('pm-run-missing')).toBeVisible();
  await context.close();

  const dir = await as(browser, info, w, 'DIR', '/finance/payment-proposals');
  await expect(row(dir.page.getByTestId('pm-proposals'), w.p1.docNo).first()).toBeVisible();
  await expect(dir.page.getByTestId('export-menu')).toHaveCount(0);
  await dir.context.close();
  const cfo0 = await as(browser, info, w, 'CFO', '/finance/payment-proposals?new=1');
  await expect(cfo0.page.getByTestId('no-permission')).toBeVisible();
  await expect(cfo0.page.getByTestId('pm-form')).toHaveCount(0);
  await cfo0.context.close();

  // the form: nothing chosen, the summary names the bank and the lines and moves to the bank; the purpose typed is kept
  const fin = await as(browser, info, w, 'FINEX', '/finance/payment-proposals?new=1');
  await fin.page.getByTestId('pm-purpose').fill('Charminar housekeeping');
  await fin.page.getByTestId('pm-save').click();
  const summary = fin.page.getByTestId('pm-form-errors');
  await expect(summary).toBeFocused();
  for (const text of ['Choose the bank account to pay from', 'Pick at least one bill']) await expect(summary).toContainText(text);
  await summary.getByRole('link', { name: /From bank|Bank/ }).first().click();
  await expect(fin.page.getByTestId('pm-bank')).toBeFocused();
  await expect(fin.page.getByTestId('pm-purpose')).toHaveValue('Charminar housekeeping');
  // a wrong amount is named with its line and opens the step of the bills
  await fin.page.getByTestId('pm-bank').selectOption(String(w.hdfc.id)); await fin.page.getByTestId('pm-mode').selectOption('CHEQUE');
  await fin.page.getByTestId('pm-next').click();
  await fin.page.getByTestId(`pm-pick-${w.bills[2]}`).check();
  await fin.page.getByTestId(`pm-amount-${w.bills[2]}`).fill('23,600');
  await fin.page.getByTestId('pm-next').click();
  await fin.page.getByTestId('pm-save-submit').click();
  await expect(summary).toBeFocused(); await expect(summary).toContainText('Enter an amount above zero');
  await expect(fin.page.getByTestId('pm-candidates')).toBeVisible();
  await fin.page.getByTestId(`pm-amount-${w.bills[2]}`).fill('23600');
  await fin.page.getByTestId('pm-save-submit').click();
  await expect(fin.page.getByTestId('pm-run')).toHaveAttribute('data-status', 'SUBMITTED');
  const id = new URL(fin.page.url()).searchParams.get('id');
  // withdraw asks for the reason on the page; Not now gives the focus back; then it is sent again
  await fin.page.getByTestId('pm-withdraw').click();
  await expect(fin.page.locator('#pm-ask-h')).toBeFocused();
  await fin.page.getByTestId('pm-ask-cancel').click();
  await expect(fin.page.getByTestId('pm-withdraw')).toBeFocused();
  await fin.page.getByTestId('pm-withdraw').click();
  await fin.page.getByTestId('pm-ask-ok').click();
  await expect(fin.page.getByTestId('pm-ask-errors')).toBeFocused();
  await fin.page.getByTestId('pm-ask-reason').fill('The cheque date has to change');
  await fin.page.getByTestId('pm-ask-ok').click();
  await expect(fin.page.getByTestId('pm-run')).toHaveAttribute('data-status', 'DRAFT');
  await fin.page.getByTestId('pm-submit').click();
  await expect(fin.page.getByTestId('pm-run')).toHaveAttribute('data-status', 'SUBMITTED');
  await fin.context.close();
  const task = (await call(request, w, 'ACCMGR', 'get', '/workflow/tasks?mine=assigned')).rows.find((x) => x.instance?.docType === 'FIN_PAYMENT' && String(x.instance.docId) === id);
  await call(request, w, 'ACCMGR', 'post', `/workflow/tasks/${task.id}/act`, { action: 'approve' });

  // the CFO releases: the question is asked on the page (it was a browser confirm), then the cheques print
  const cfo = await as(browser, info, w, 'CFO', `/finance/payment-proposals?id=${id}`);
  await expect(cfo.page.getByTestId('pm-run')).toHaveAttribute('data-status', 'APPROVED');
  await cfo.page.getByTestId('pm-release').click();
  await expect(cfo.page.locator('#pm-ask-h')).toBeFocused();
  await expect(cfo.page.getByTestId('pm-ask')).toContainText('23,600');
  await cfo.page.getByTestId('pm-ask-ok').click();
  await expect(cfo.page.getByTestId('pm-run')).toHaveAttribute('data-run', 'RELEASED');
  const cheques = await download(cfo.page, cfo.page.getByTestId('pm-cheques')); expect(cheques.name).toMatch(/^cheques-.*\.pdf$/);
  await cfo.page.getByTestId('pm-tab-payments').click();
  await expect(cfo.page).toHaveURL(/tab=payments/);
  await cfo.page.reload();
  await expect(cfo.page.getByTestId('pm-payment')).toHaveCount(1);
  await cfo.context.close();
});

test('P654 payments: search in the address and kept on Back, export only with fin.payment.export, the cheque register tab kept in the address, the advice downloads, a missing payment says so', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'ACCMGR', '/finance/payments');
  const list = page.getByTestId('pm-payments');
  await expect(row(list, w.pay1.docNo).first()).toBeVisible();
  expect(await csvOf(page, list)).toContain(w.pay1.docNo);
  await list.getByRole('searchbox').first().fill('Deccan');
  await expect(page).toHaveURL(/q=Deccan/);
  await row(list, w.pay1.docNo).first().click();
  await expect(page.getByTestId('pm-payment-page')).toHaveAttribute('data-status', 'PAID');
  await page.goBack();
  await expect(page.getByTestId('pm-payments').getByRole('searchbox').first()).toHaveValue('Deccan');
  await page.getByTestId('pm-ptab-cheques').click();
  await expect(page).toHaveURL(/tab=cheques/);
  await expect(page.getByTestId('pm-cheque-register')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('pm-ptab-cheques')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('pm-cheque-register')).toBeVisible();
  await page.goto('/finance/payments?id=999999');
  await expect(page.getByTestId('pm-payment-missing')).toBeVisible();
  await context.close();

  const fin = await as(browser, info, w, 'FINEX', `/finance/payments?id=${w.pay1.id}`);
  await expect(fin.page.getByTestId('pm-p-utr')).toContainText('HDFCN5');
  const advice = await download(fin.page, fin.page.getByTestId('pm-advice-pdf')); expect(advice.name).toMatch(/^advice-.*\.pdf$/);
  await fin.context.close();
  const dir = await as(browser, info, w, 'DIR', '/finance/payments');
  await expect(row(dir.page.getByTestId('pm-payments'), w.pay1.docNo).first()).toBeVisible();
  await expect(dir.page.getByTestId('export-menu')).toHaveCount(0);
  await dir.context.close();
  const qs = await as(browser, info, w, 'QS', '/finance/payments');
  await expect(qs.page.getByTestId('no-permission')).toBeVisible();
  await qs.context.close();
});

test('P655 bank accounts: the form only for fin.bank.manage, checked before it sends with the focus on its summary, a change by someone else offers Reload, closing returns the focus', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'CFO', '/finance/bank-accounts');
  await expect(page.getByTestId('pm-bank-row')).toHaveCount(2);
  await page.getByTestId('pm-bank-new').click();
  const form = page.getByTestId('pm-bank-form');
  await expect(page.locator('#pm-bank-form-h')).toBeFocused();
  await form.locator('[name="name"]').fill('Axis escrow');
  await form.locator('[name="ifsc"]').fill('UTIB000');
  await page.getByTestId('pm-bank-save').click();
  const summary = page.getByTestId('pm-bank-errors');
  await expect(summary).toBeFocused();
  for (const text of ['Enter a code', 'An IFSC is 11 characters', 'An account number is 9 to 18 digits', 'Choose the ledger account']) await expect(summary).toContainText(text);
  await summary.getByRole('link', { name: /IFSC/ }).click();
  await expect(form.locator('[name="ifsc"]')).toBeFocused();
  await expect(form.locator('[name="name"]')).toHaveValue('Axis escrow');
  await page.getByTestId('pm-bank-close').click();
  await expect(page.getByTestId('pm-bank-new')).toBeFocused();

  // someone else renames the account while it is open: the save is refused with Reload, which reads it again
  await page.getByTestId('pm-bank-edit-SBI-CC').click();
  await form.locator('[name="name"]').fill('SBI cash credit — Hyderabad');
  const now = await call(request, w, 'CFO', 'get', `/fin/bank-accounts/${w.sbi.id}`);
  await call(request, w, 'CFO', 'put', `/fin/bank-accounts/${w.sbi.id}`, { code: now.code, name: 'SBI cash credit (renewed)', bankName: now.bankName, ifsc: now.ifsc, glAccountId: now.glAccountId, fileFormat: now.fileFormat, chequeFrom: null, chequeTo: null, blocked: false, version: now.version });
  await page.getByTestId('pm-bank-save').click();
  await expect(summary).toBeFocused();
  await page.getByTestId('pm-bank-reload').click();
  await expect(form.locator('[name="name"]')).toHaveValue('SBI cash credit (renewed)');
  await form.locator('[name="name"]').fill('SBI cash credit — Hyderabad');
  await page.getByTestId('pm-bank-save').click();
  await expect(page.getByTestId('pm-bank-form')).toHaveCount(0);
  await expect(page.getByTestId('pm-banks')).toContainText('SBI cash credit — Hyderabad');
  await context.close();

  const acc = await as(browser, info, w, 'ACCMGR', '/finance/bank-accounts');
  await expect(acc.page.getByTestId('pm-bank-row')).toHaveCount(2);
  await expect(acc.page.getByTestId('pm-bank-new')).toHaveCount(0);
  await expect(acc.page.getByTestId('pm-bank-edit-HDFC-CA')).toHaveCount(0);
  await acc.context.close();
  const qs = await as(browser, info, w, 'QS', '/finance/bank-accounts');
  await expect(qs.page.getByTestId('no-permission')).toBeVisible();
  await qs.context.close();
});
