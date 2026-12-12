// Parts 23.05–23.06 (briefs P656–P660): the receivables, collection, bank reconciliation, imprest and cash position pages.
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { open } from './hse-helpers.js';
import { arWorld, userOf } from './ar-fixture.js';

// P656–P660 at desktop, tablet and phone on the receivables, cash and bank fixture (e2e/ar-fixture.js: a client with three receivables, a posted
// receipt with TDS, a follow-up with a promise, HDFC with its statement imported and one line to match, a site imprest with its float and a voucher):
// the lists keep their tab and search in the address and export with the grant, the forms check before they send with a focused error summary and
// keep what was typed, a form opened by its link is refused to who may not save it, the actions ask on the page, a missing record says so, and the
// collections, the reconciliation, the imprest and the position keep their tab, client, bank, step and date in the address.
let shared;
const worldOf = (request, info) => { shared ??= arWorld(request, `ap${info.project.name[0]}${Date.now().toString(36).slice(-4)}`); return shared; };
const download = async (page, button) => { const [file] = await Promise.all([page.waitForEvent('download'), button.click()]); return { name: file.suggestedFilename(), text: readFileSync(await file.path()).toString() }; };
const csvOf = async (page, root) => {
  const exports = root.getByTestId('export-menu');
  if (!(await exports.getByRole('button', { name: 'CSV' }).isVisible())) await exports.locator('summary').click();
  const { text } = await download(page, exports.getByRole('button', { name: 'CSV' })); await page.keyboard.press('Escape'); return text;
};
// a row's link: the code alone in a table, the code then the card's fields on a phone
const row = (root, code) => root.getByRole('link', { name: new RegExp(`^${code.replace(/[/.-]/g, '\\$&')}(?![0-9_/-]|[A-Z](?![a-z]))`) });
// a receivable's link: its number in the table, its invoice number first on a phone card
const receivable = (root, w, n) => root.getByRole('link', { name: new RegExp(`AR/${w.s.T}/${n}(?![0-9])|/${w.s.T}/0001${n}(?![0-9])`) });
const as = (browser, info, w, role, path) => open(browser, info, w.c, role, userOf(w, role), path);
const yesterday = () => new Date(Date.now() + 5.5 * 3600_000 - 86_400_000).toISOString().slice(0, 10);
const future = () => new Date(Date.now() + 5.5 * 3600_000 + 3 * 86_400_000).toISOString().slice(0, 10);

test('P656 receivables: tab and search in the address and kept on Back, export only with the grant, the forms refused by link to who may not save them and checked before they send, cancel asks on the page', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'ACCMGR', '/finance/receivables');
  const list = page.getByTestId('ar-receivables');
  const csv = await csvOf(page, list);
  for (const n of ['00011', '00012', '00013']) expect(csv).toContain(n);
  await list.getByRole('searchbox').first().fill('00012');
  await expect(page).toHaveURL(/q=00012/);
  await expect(receivable(list, w, 1)).toHaveCount(0);
  await receivable(list, w, 2).first().click();
  await expect(page.getByTestId('ar-invoice')).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId('ar-receivables').getByRole('searchbox').first()).toHaveValue('00012');
  // the tab is kept in the address; a list's own search does not follow into the other tab; Left and Right move between the tabs
  await page.getByTestId('ar-tab-receipts').click();
  await expect(page).toHaveURL(/tab=receipts/); await expect(page).not.toHaveURL(/q=00012/);
  await expect(row(list, w.receipt.docNo).first()).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('ar-tab-receipts')).toHaveAttribute('aria-selected', 'true');
  await page.getByTestId('ar-tab-receipts').focus(); await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('ar-tab-notes')).toBeFocused(); await expect(page).toHaveURL(/tab=notes/);
  await page.goto('/finance/receivables?id=999999');
  await expect(page.getByTestId('ar-missing')).toBeVisible();
  // cancelling the receipt is asked on the page; Not now gives the focus back
  await page.goto(`/finance/receivables?receipt=${w.receipt.id}`);
  await page.getByTestId('ar-r-cancel').click();
  await expect(page.getByTestId('ar-ask').getByRole('heading')).toBeFocused();
  await page.getByTestId('ar-ask-ok').click();
  await expect(page.getByTestId('ar-ask-errors')).toBeFocused();
  await page.getByTestId('ar-ask-cancel').click();
  await expect(page.getByTestId('ar-r-cancel')).toBeFocused();
  await expect(page.getByTestId('ar-receipt')).toHaveAttribute('data-status', 'APPROVED');
  await context.close();

  const dir = await as(browser, info, w, 'DIR', '/finance/receivables');
  await expect(receivable(dir.page.getByTestId('ar-receivables'), w, 1).first()).toBeVisible();
  await expect(dir.page.getByTestId('export-menu')).toHaveCount(0);
  await dir.context.close();
  for (const path of [`/finance/receivables?new=receipt&partnerId=${w.client}`, '/finance/receivables?new=income']) {
    const cfo = await as(browser, info, w, 'CFO', path);
    await expect(cfo.page.getByTestId('no-permission')).toBeVisible();
    await expect(cfo.page.getByTestId(/ar-(receipt|income)-form/)).toHaveCount(0);
    await cfo.context.close();
  }

  const fin = await as(browser, info, w, 'FINEX', '/finance/receivables?new=receipt');
  await fin.page.getByTestId('ar-amount').fill('25,000');
  await fin.page.getByTestId('ar-save').click();
  const summary = fin.page.getByTestId('ar-receipt-errors');
  await expect(summary).toBeFocused();
  for (const text of ['Choose the client', 'Choose the bank account', 'Enter an amount in rupees']) await expect(summary).toContainText(text);
  await summary.getByRole('link', { name: /Client/ }).click();
  await expect(fin.page.getByTestId('ar-client')).toBeFocused();
  await expect(fin.page.getByTestId('ar-amount')).toHaveValue('25,000');
  await expect(fin.page.getByTestId('ar-amount')).toHaveAttribute('aria-invalid', 'true');
  await fin.page.goto('/finance/receivables?new=income');
  await fin.page.getByTestId('ar-inc-desc').fill('Scrap steel sold');
  await fin.page.getByTestId('ar-inc-save').click();
  await expect(fin.page.getByTestId('ar-income-errors')).toBeFocused();
  for (const text of ['Choose the party', 'Choose the income account', 'Enter an amount']) await expect(fin.page.getByTestId('ar-income-errors')).toContainText(text);
  await expect(fin.page.getByTestId('ar-inc-desc')).toHaveValue('Scrap steel sold');
  await fin.context.close();
});

test('P657 collections: the bucket, the tab, the client and the date in the address; the statement with its total and PDF; the ageing checks its date; TDS only for who sees receipts; the follow-up and the write-off checked', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'ACCMGR', '/finance/collections');
  await expect(page.getByTestId('ar-work-card').first()).toBeVisible();
  await page.getByTestId('ar-bucket').selectOption('90');
  await expect(page).toHaveURL(/bucket=90/);
  await page.reload();
  await expect(page.getByTestId('ar-bucket')).toHaveValue('90');
  await page.getByTestId('arc-tab-statement').click();
  await expect(page).toHaveURL(/tab=statement/); await expect(page).not.toHaveURL(/bucket=/);
  await page.getByTestId('ar-st-client').selectOption(String(w.client));
  await expect(page).toHaveURL(new RegExp(`partnerId=${w.client}`));
  await expect(page.getByTestId('ar-st-total')).toContainText(/\d/);
  const pdf = await download(page, page.getByTestId('ar-st-pdf'));
  expect(pdf.name).toMatch(/^client-statement-.*\.pdf$/);
  await page.reload();
  await expect(page.getByTestId('ar-st-client')).toHaveValue(String(w.client));
  await page.getByTestId('arc-tab-ageing').click();
  await page.getByTestId('ar-asof').fill(future());
  await expect(page.getByTestId('ar-ageing')).toContainText('Enter a date, not after today');
  await expect(page.getByTestId('ar-asof')).toHaveAttribute('aria-invalid', 'true');
  await page.getByTestId('ar-asof').fill('2026-08-20');
  await expect(page).toHaveURL(/asOf=2026-08-20/);
  await expect(page.getByTestId('ar-ageing-total')).toContainText(/\d/);
  await page.reload();
  await expect(page.getByTestId('ar-asof')).toHaveValue('2026-08-20');
  await expect(page.getByTestId('arc-tab-tds')).toBeVisible();
  await context.close();

  const pm = await as(browser, info, w, 'PM', '/finance/collections?tab=tds');
  await expect(pm.page.getByTestId('ar-worklist')).toBeVisible();
  await expect(pm.page.getByTestId('arc-tab-tds')).toHaveCount(0);
  await pm.context.close();

  const fin = await as(browser, info, w, 'FINEX', `/finance/receivables?id=${w.inv[1]}`);
  await fin.page.getByTestId('ar-fu-amount').fill('20000');
  await fin.page.getByTestId('ar-fu-save').click();
  const fu = fin.page.getByTestId('ar-fu-errors');
  await expect(fu).toBeFocused();
  for (const text of ['Write what was said', 'Give the date of the promise']) await expect(fu).toContainText(text);
  await expect(fin.page.getByTestId('ar-fu-amount')).toHaveValue('20000');
  await fin.page.getByTestId('ar-wo-amount').fill('9,99,999');
  await fin.page.getByTestId('ar-wo-save').click();
  await expect(fin.page.getByTestId('ar-wo-errors')).toBeFocused();
  await expect(fin.page.getByTestId('ar-wo-errors')).toContainText('at most the open balance');
  await expect(fin.page.getByTestId('ar-fu-errors')).toHaveCount(0);
  await fin.context.close();
});

test('P658 bank reconciliation: the bank, the step and the date in the address; the import and the posting checked; setting a line aside asked on the page', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const fin = await as(browser, info, w, 'FINEX', '/finance/bank-reconciliation');
  await fin.page.getByTestId('cb-import-go').click();
  await expect(fin.page.getByTestId('cb-import-errors')).toBeFocused();
  await expect(fin.page.getByTestId('cb-import-errors')).toContainText('Choose the statement file');
  await fin.context.close();

  const { page, context } = await as(browser, info, w, 'ACCMGR', '/finance/bank-reconciliation');
  await page.getByTestId('cb-bank').selectOption(String(w.hdfc.id ?? w.hdfc));
  await expect(page).toHaveURL(/bank=\d+/);
  await page.getByTestId('cb-step-match').click();
  await expect(page).toHaveURL(/step=match/);
  await page.reload();
  await expect(page.getByTestId('cb-step-match')).toHaveAttribute('aria-selected', 'true');
  const lines = page.getByTestId('cb-line'); await expect(lines.first()).toBeVisible(); const before = await lines.count();
  expect(before).toBeGreaterThan(0);
  await lines.first().getByRole('button', { name: /Settle this line/ }).click();
  await page.getByTestId('cb-post').click();
  await expect(page.getByTestId('cb-line-errors')).toBeFocused();
  await expect(page.getByTestId('cb-line-errors')).toContainText('Choose the account');
  await page.getByTestId('cb-aside').click();
  await expect(page.getByTestId('cb-ask').getByRole('heading')).toBeFocused();
  await page.getByTestId('cb-ask-cancel').click();
  await expect(page.getByTestId('cb-aside')).toBeFocused();
  await page.getByTestId('cb-aside').click();
  await page.getByTestId('cb-ask-reason').fill('Charges the bank will reverse');
  await page.getByTestId('cb-ask-ok').click();
  await expect(lines).toHaveCount(before - 1);
  await page.getByTestId('cb-step-brs').click();
  await page.getByTestId('cb-asof').fill(future());
  await expect(page.getByTestId('cb-brs')).toContainText('Enter a date, not after today');
  await page.getByTestId('cb-asof').fill(w.day);
  await expect(page).toHaveURL(/step=brs/);
  await context.close();
});

test('P659 imprest: the voucher checked on the phone before it is sent or kept offline, the tab in the address, the cash count checked, a missing voucher said', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const { page, context } = await as(browser, info, w, 'SACC', '/finance/imprest');
  await page.getByTestId('cb-v-amount').fill('380');
  await page.getByTestId('cb-v-save').click();
  const summary = page.getByTestId('cb-voucher-errors');
  await expect(summary).toBeFocused();
  for (const text of ['Write who was paid', 'Say what it is for']) await expect(summary).toContainText(text);
  await expect(page.getByTestId('cb-v-amount')).toHaveValue('380');
  await summary.getByRole('link', { name: /Paid to/ }).click();
  await expect(page.getByTestId('cb-v-payee')).toBeFocused();
  // above the photo threshold (₹500) the phone asks for the bill's photo before it sends, as the server would refuse it
  await page.getByTestId('cb-v-amount').fill('650');
  await page.getByTestId('cb-v-payee').fill('Sri Rama Hardware');
  await page.getByTestId('cb-v-desc').fill('Binding wire for the slab');
  await page.getByTestId('cb-v-save').click();
  await expect(summary).toBeFocused();
  await expect(summary).toContainText('above ₹500');
  await expect(page.getByTestId('cb-photo-error')).toBeVisible();
  await page.getByTestId('cb-tab-vouchers').click();
  await expect(page).toHaveURL(/tab=vouchers/);
  await page.reload();
  await expect(page.getByTestId('cb-vouchers')).toContainText(w.voucher.docNo);
  await page.goto('/finance/imprest?voucher=999999');
  await expect(page.getByTestId('cb-missing')).toBeVisible();
  await context.close();

  const acc = await as(browser, info, w, 'ACCMGR', '/finance/imprest?tab=count');
  await acc.page.getByTestId('cb-d500').fill('two');
  await acc.page.getByTestId('cb-count-save').click();
  await expect(acc.page.getByTestId('cb-count-errors')).toBeFocused();
  await expect(acc.page.getByTestId('cb-count-errors')).toContainText('whole number');
  await acc.page.getByTestId('cb-d500').fill('2');
  await acc.page.getByTestId('cb-count-save').click();
  await expect(acc.page.getByTestId('cb-counts')).toContainText('1,000');
  await acc.context.close();
});

test('P660 cash position: the date in the address and checked; the contra form only for its maker, checked before it sends, its heading focused and Not now back to its button; a missing contra said', async ({ browser, request }, info) => {
  test.setTimeout(300_000);
  const w = await worldOf(request, info);
  const cfo = await as(browser, info, w, 'CFO', '/finance/cash-position');
  await expect(cfo.page.getByTestId('cb-pos-bank').first()).toBeVisible();
  await expect(cfo.page.getByTestId('cb-new-contra')).toHaveCount(0);
  await cfo.page.getByTestId('cb-pos-date').fill(future());
  await expect(cfo.page.getByTestId('cb-position')).toContainText('Enter a date, not after today');
  // today is the page's own date and is left out of the address; another date is kept
  await cfo.page.getByTestId('cb-pos-date').fill(yesterday());
  await expect(cfo.page).toHaveURL(new RegExp(`date=${yesterday()}`));
  await cfo.page.reload();
  await expect(cfo.page.getByTestId('cb-pos-date')).toHaveValue(yesterday());
  await cfo.page.goto('/finance/cash-position?contra=999999');
  await expect(cfo.page.getByTestId('cb-missing')).toBeVisible();
  await cfo.context.close();

  const { page, context } = await as(browser, info, w, 'FINEX', '/finance/cash-position');
  await page.getByTestId('cb-new-contra').click();
  await expect(page.getByRole('heading', { name: 'New contra entry' })).toBeFocused();
  await page.getByTestId('cb-contra-amount').fill('5,000');
  await page.getByTestId('cb-contra-save').click();
  const summary = page.getByTestId('cb-contra-errors');
  await expect(summary).toBeFocused();
  for (const text of ['Choose the bank account', 'Choose the cash', 'Enter an amount', 'Say what it is for']) await expect(summary).toContainText(text);
  await expect(page.getByTestId('cb-contra-amount')).toHaveValue('5,000');
  await page.getByTestId('cb-contra-cancel').click();
  await expect(page.getByTestId('cb-new-contra')).toBeFocused();
  await context.close();
});
