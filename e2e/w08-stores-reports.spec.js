import { test, expect } from '@playwright/test';
import { everySize, open, watch } from './cls-page-helpers.js';
import { storesReportsSeed } from './w06-pages-seed.js';
import proc from '../src/shared/i18n/locales/en/proc.js';
import inv from '../src/shared/i18n/locales/en/inv.js';

// Part 15.10 (spend, cycle time, compliance) and part 16.01 (the stores dashboard, stores and bins, balances, ledger, valuation, adjustments, posting) through the routes of W07 (M-PROC, M-INV).
// Development-header mode (port 3100). The CLS checks of P441 Spend Analysis, P442 Procurement Cycle Time, P443 Procurement Compliance, P444 Stores Dashboard, P445 Stores and Bins, P446 Stock
// Balances, P447 Stock Ledger, P448 Stock Valuation, P449 Stock Adjustments and P450 Stock Posting: each figure the server's, totals reconciled with their rows, report parameters in the address and
// kept on reload, a period backwards said and not asked for, no data told apart from zero, every form's problems said before anything is sent, sending asked first, reasons asked on the page, a
// lost connection said with the values kept, a role that may not open the page, and three sizes.
test.use({ actionTimeout: 15_000 });
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const run = Date.now().toString(36).slice(-4).toUpperCase();
const READ = /read on \d{2}-[A-Z][a-z]{2}-\d{4} at \d{2}:\d{2}/i;
const OFFLINE = /could not be reached|cannot reach the server/i;
const TARGETS = 'button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]):not([type=file]):not(.sr-only), textarea:visible';
const pc = (k) => proc[`check.${k}`];
const ic = (k) => inv[`check.${k}`];
const iso = (n) => new Date(Date.now() + 5.5 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
const param = (page, k) => new URL(page.url()).searchParams.get(k);
const sent = (page, re, methods = ['POST', 'PUT', 'PATCH', 'DELETE']) => {
  const out = [];
  page.on('request', (r) => { if (methods.includes(r.method()) && re.test(r.url())) out.push(`${r.method()} ${r.url()}`); });
  return out;
};
const answer = (page, accept) => new Promise((resolve) => page.once('dialog', async (d) => { const m = d.message(); if (accept) await d.accept(); else await d.dismiss(); resolve(m); }));
const denied = async (browser, info, c, roles, user, path, permission) => {
  const x = await open(browser, info, c, roles, user, path);
  await expect(x.page.locator('main')).toContainText(permission);
};
const money = (s) => Number(String(s).replace(/[^\d.-]/g, ''));
/** The list keeps its search in the address: a record opened from it and Back show the same search and rows. */
async function keptOnBack(page, listCode, q, id) {
  const list = page.getByTestId(`list-${listCode}`);
  await list.locator('.lr-search').fill(q);
  await expect.poll(() => param(page, 'q')).toBe(q);
  await expect(list.getByTestId(`row-${id}`)).toBeVisible();
  await list.getByTestId(`row-${id}`).getByRole('link').first().click();
  await expect(page).toHaveURL(/id=\d+/);
  await page.goBack();
  await expect(page.getByTestId(`list-${listCode}`).locator('.lr-search')).toHaveValue(q);
  await expect(page.getByTestId(`list-${listCode}`).getByTestId(`row-${id}`)).toBeVisible();
}
/** A period that ends before it starts: said, the report not asked for. */
async function backwards(page, path, testid) {
  const asked = sent(page, new RegExp(path), ['GET']);
  await page.getByTestId('an-from').fill(iso(0)); await page.getByTestId('an-to').fill(iso(-5));
  await expect(page.getByTestId(testid)).toContainText(pc('toBeforeFrom'));
  expect(asked.filter((u) => u.includes(`to=${iso(-5)}`))).toEqual([]);
  await page.getByTestId(testid).getByRole('link').first().click();
  await expect(page.locator('#an-to-i')).toBeFocused();
  await page.getByTestId('an-from').fill(''); await page.getByTestId('an-to').fill('');
}

test.beforeEach(async ({ browserName: _b }, info) => { test.skip(info.project.name === 'mobile', 'each scenario checks the three sizes itself'); test.setTimeout(300_000); });

test.describe('procurement reports and the stores pages', () => {
  test.describe.configure({ mode: 'serial' });
  let g;
  test.beforeAll(async ({ request }) => { test.setTimeout(240_000); g = await storesReportsSeed(request, `W8S${run}`); });

  test('FR-281 P441 Spend Analysis: rows add up to the total, grouping and drill-down in the address, a project with nothing said, a period backwards said, the CSV, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PROCMGR', g.U('mgr'), '/proc/spend-analysis', { acceptDownloads: true });
    const errors = watch(page);
    await expect(page.getByTestId('sp-asof')).toContainText(READ);
    await expect(page.getByTestId('sp-scope')).toContainText(proc['n.allProjects']);
    await expect(page.getByTestId('sp-scope')).toContainText('₹');
    await expect(page.getByTestId('sp-total')).toContainText('5,50,000');
    const values = await page.getByTestId('sp-value').allInnerTexts();
    expect(values.reduce((s, v) => s + money(v), 0)).toBe(550000);
    await expect(page.getByTestId('sp-orders')).toHaveText('2');
    await everySize(page, page.getByTestId('proc-sp'), 'p441-report', { selector: TARGETS });
    // by vendor, Ambuja's orders: in the address, as many listed as counted, kept on reload
    await page.getByTestId('sp-group').selectOption('vendor');
    await expect.poll(() => param(page, 'groupBy')).toBe('vendor');
    await expect(page.getByTestId('sp-concentration')).toBeVisible();
    await page.getByTestId('sp-row').filter({ hasText: 'Ambuja' }).getByTestId('sp-open').click();
    await expect.poll(() => param(page, 'pick')).toBe(String(g.v1));
    await expect(page.getByTestId('sp-detail-row')).toHaveCount(1);
    await expect(page.getByTestId('sp-detail-count')).toContainText('1 of 1');
    await expect(page.getByTestId('sp-detail-row')).toContainText(g.poNo);
    await page.reload();
    await expect(page.getByTestId('sp-group')).toHaveValue('vendor');
    await expect(page.getByTestId('sp-detail')).toBeVisible();
    // the CSV says when it is ready and names the period
    const dl = page.waitForEvent('download'); await page.getByTestId('sp-export').click();
    expect((await dl).suggestedFilename()).toMatch(/^spend-by-vendor-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.csv$/);
    await expect(page.getByTestId('sp-note')).toContainText(proc['cls.fileReady']);
    // Tower Y: nothing bought, said once; the drill-down closes
    await page.getByTestId('an-project').selectOption(String(g.pid2));
    await expect(page.getByTestId('sp-empty')).toBeVisible();
    await expect(page.getByTestId('sp-scope')).toContainText(`${g.T}-Y`);
    expect(param(page, 'pick')).toBeNull();
    await page.getByTestId('an-project').selectOption('');
    await backwards(page, '/analytics/spend', 'sp-error');
    await expect(page.getByTestId('sp-total')).toContainText('5,50,000');
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/proc/spend-analysis', 'proc.analytics.view');
    expect(errors).toEqual([]);
  });

  test('FR-282 P442 Procurement Cycle Time: tiles in days, a stage nobody went through said, the bars count the orders, a period backwards said, the project in the address, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PROCMGR', g.U('mgr'), '/proc/cycle-time');
    const errors = watch(page);
    await expect(page.getByTestId('ct-asof')).toContainText(READ);
    await expect(page.getByTestId('ct-count')).toHaveText('1');
    await expect(page.getByTestId('ct-avg')).toHaveText(`10 ${proc['n.days']}`);
    await expect(page.getByTestId('ct-row-days')).toHaveText('10');
    await expect(page.getByTestId('ct-rows-count')).toContainText('1 of 1');
    await expect(page.getByTestId('ct-dist-note')).toContainText('1 of 1');
    await expect(page.getByTestId('ct-dist-row')).toHaveCount(5);
    await expect(page.getByTestId('ct-stage').first()).toContainText(proc['n.noStage']);
    await everySize(page, page.getByTestId('proc-ct'), 'p442-report', { selector: TARGETS });
    await page.getByTestId('an-project').selectOption(String(g.pid2));
    await expect.poll(() => param(page, 'projectId')).toBe(String(g.pid2));
    await expect(page.getByTestId('ct-empty')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('an-project')).toHaveValue(String(g.pid2));
    await expect(page.getByTestId('ct-empty')).toBeVisible();
    await page.getByTestId('an-project').selectOption(String(g.pid));
    await backwards(page, '/analytics/cycle-time', 'ct-error');
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/proc/cycle-time', 'proc.analytics.view');
    expect(errors).toEqual([]);
  });

  test('FR-283 P443 Procurement Compliance: shares as of how many, the listed value against the tile, nothing to count told from 0%, a period backwards said, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PROCMGR', g.U('mgr'), '/proc/procurement-compliance');
    const errors = watch(page);
    await expect(page.getByTestId('co-asof')).toContainText(READ);
    await expect(page.getByTestId('co-single-pct')).toHaveText('100%');
    await expect(page.getByTestId('co-emergency-pct')).toHaveText('50%');
    await expect(page.getByTestId('co-nonl1-pct')).toHaveText('50%');
    await expect(page.getByTestId('co-single-tile')).toContainText('5,50,000');
    await expect(page.getByTestId('co-single-sum')).toContainText('5,50,000');
    await expect(page.getByTestId('co-single-count')).toContainText('2 of 2');
    await expect(page.getByTestId('co-single-row').first().locator('th[scope=row]')).toContainText(g.T);
    await expect(page.getByTestId('co-emergency-row')).toContainText('Slab pour held');
    await expect(page.getByTestId('co-exceptions-none')).toBeVisible();
    await everySize(page, page.getByTestId('proc-co'), 'p443-report', { selector: TARGETS });
    // a period with nothing: no tile says 0%
    await page.getByTestId('an-from').fill(iso(-400)); await page.getByTestId('an-to').fill(iso(-390));
    await expect(page.getByTestId('co-empty')).toBeVisible();
    await expect(page.getByTestId('co-single-pct')).toHaveCount(0);
    await page.getByTestId('an-from').fill(''); await page.getByTestId('an-to').fill('');
    await expect(page.getByTestId('co-single-pct')).toHaveText('100%');
    await backwards(page, '/analytics/compliance', 'co-error');
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/proc/procurement-compliance', 'proc.analytics.view');
    expect(errors).toEqual([]);
  });

  test('FR-284 P444 Stores Dashboard: decision figures first, tables add up to the tiles, the project in the address, no store said, values hidden from the keeper, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'STOREMGR', g.U('sm1'), '/inv/dashboard?view=detail');
    const errors = watch(page);
    await expect(page.getByTestId('sd-asof')).toContainText(READ);
    await expect(page.getByTestId('sd-reorder')).toHaveText('1');
    await expect(page.getByTestId('sd-pending')).toHaveText('1');
    await expect(page.getByTestId('sd-books')).toContainText(inv.booksOk);
    await expect(page.getByTestId('sd-value')).toContainText('6,61,500');
    await expect(page.getByTestId('sd-bystore-total')).toContainText('6,61,500');
    await expect(page.getByTestId('sd-age-total')).toContainText('6,61,500');
    await expect(page.getByTestId('sd-reorder-row')).toContainText('130');
    // the decision tiles come before value
    const order = await page.getByTestId('sd-tiles').locator('[data-testid$="-tile"]').evaluateAll((n) => n.map((x) => x.dataset.testid));
    expect(order.slice(0, 3)).toEqual(['sd-reorder-tile', 'sd-pending-tile', 'sd-books-tile']);
    await everySize(page, page.getByTestId('inv-sd'), 'p444-overview', { selector: TARGETS });
    await page.getByTestId('sd-project').selectOption(String(g.pid));
    await expect.poll(() => param(page, 'projectId')).toBe(String(g.pid));
    await expect(page.getByTestId('sd-value')).toContainText('61,500');
    await expect(page.getByTestId('sd-bystore-row')).toHaveCount(1);
    await page.reload();
    await expect(page.getByTestId('sd-project')).toHaveValue(String(g.pid));
    await page.getByTestId('sd-project').selectOption(String(g.pid2));
    await expect(page.getByTestId('sd-empty')).toContainText(inv.noStoreInProject);
    const k = await open(browser, info, g.c, 'SK', g.U('sk'), '/inv/dashboard?view=detail');
    await expect(k.page.getByTestId('sd-value')).toHaveText('—');
    await expect(k.page.getByTestId('sd-value-tile')).toContainText(inv.valuesHidden);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/dashboard?view=detail', 'inv.stock.view');
    expect(errors).toEqual([]);
  });

  test('FR-285 P445 Stores and Bins: the search kept on Back, a bin checked before it is sent, removing asked first, closing asks its reason on the page, the store form checked, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'STOREMGR', g.U('sm1'), '/inv/stores');
    const errors = watch(page);
    await expect(page.getByTestId('list-inv.stores')).toContainText(g.ssCode);
    await everySize(page, page.getByTestId('inv-st'), 'p445-list', { selector: TARGETS });
    await keptOnBack(page, 'inv.stores', g.ssCode, g.ss);
    await page.goto(`/inv/stores?id=${g.ss}`);
    await expect(page.getByTestId('st-object')).toHaveAttribute('data-status', 'ACTIVE');
    await expect(page.getByTestId('st-asof')).toContainText(READ);
    await expect(page.getByTestId('st-bin')).toHaveCount(2);
    // a bin code with a space and a zone too long: said, nothing sent
    const bins = sent(page, /\/stores\/\d+\/bins/);
    await page.getByTestId('st-bin-code').fill('B 02'); await page.getByTestId('st-bin-zone').fill('z'.repeat(30));
    await page.getByTestId('st-bin-save').click();
    await expect(page.getByTestId('st-error')).toContainText(ic('binCode'));
    expect(bins).toEqual([]);
    await page.getByTestId('st-error').getByRole('link').first().click();
    await expect(page.locator('#st-bin-code-i')).toBeFocused();
    await page.getByTestId('st-bin-code').fill('B-02'); await page.getByTestId('st-bin-save').click();
    await expect(page.getByTestId('st-note')).toContainText(inv.binAdded);
    await expect(page.getByTestId('st-bin')).toHaveCount(3);
    await expect(page.getByTestId('st-bin-code')).toHaveValue('');
    // removing a bin is asked first; dismissed, nothing goes
    const rm = sent(page, /\/inv\/bins\/\d+/);
    const asked = answer(page, false); await page.getByTestId('st-bin').filter({ hasText: 'B-02' }).getByTestId('st-bin-remove').click();
    expect(await asked).toContain('B-02'); expect(rm).toEqual([]);
    // closing asks its reason on the page; a short one is refused there
    const close = sent(page, /\/stores\/\d+\/deactivate/);
    await page.getByTestId('st-deactivate').click();
    await expect(page.getByTestId('st-why-form')).toBeVisible();
    await expect(page.getByTestId('st-why')).toBeFocused();
    await page.getByTestId('st-why').fill('no');
    await page.getByTestId('st-why-go').click();
    await expect(page.getByTestId('st-why-error')).toContainText(ic('reason5'));
    expect(close).toEqual([]);
    await page.getByTestId('st-why-close').click();
    await everySize(page, page.getByTestId('inv-st'), 'p445-object', { selector: TARGETS });
    // a change request with nothing chosen
    await page.getByTestId('st-chg-reason').fill('FIFO for the steel lots');
    await page.getByTestId('st-chg-send').click();
    await expect(page.getByTestId('st-error')).toContainText(ic('changeSomething'));
    // the store form: a code with a space and no name, said first; what was typed stays
    await page.goto('/inv/stores?new=1');
    const made = sent(page, /\/inv\/stores$/);
    await page.getByTestId('stn-code').fill('X 1');
    await page.getByTestId('stn-save').click();
    await expect(page.getByTestId('stn-error')).toContainText(ic('storeCode'));
    await expect(page.getByTestId('stn-error')).toContainText(ic('name120'));
    expect(made).toEqual([]);
    await expect(page.getByTestId('stn-code')).toHaveValue('X 1');
    await everySize(page, page.getByTestId('inv-st-form'), 'p445-form', { selector: TARGETS });
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/stores', 'inv.store.view');
    expect(errors).toEqual([]);
  });

  test('FR-286 P446 Stock Balances: units said, the reservations counted, releasing asks its reason on the page, a reservation checked before it is sent, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'STOREMGR', g.U('sm1'), '/inv/balances');
    const errors = watch(page);
    await expect(page.getByTestId('list-inv.balances')).toContainText('Cement OPC 53');
    await expect(page.getByTestId('sb-units')).toBeVisible();
    await expect(page.getByTestId('sb-asof')).toContainText(READ);
    await expect(page.getByTestId('sb-res-count')).toHaveText('(1)');
    await expect(page.getByTestId('sb-res').locator('th[scope=row]')).toContainText(/RSV/i);
    await everySize(page, page.getByTestId('inv-sb'), 'p446-list', { selector: TARGETS });
    const rel = sent(page, /\/reservations\/\d+\/release/);
    await page.getByTestId('sb-release').click();
    await expect(page.getByTestId('sb-why-form')).toBeVisible();
    await page.getByTestId('sb-why-go').click();
    await expect(page.getByTestId('sb-why-error')).toContainText(ic('reason5'));
    expect(rel).toEqual([]);
    await page.getByTestId('sb-why-close').click();
    // a reservation with nothing chosen and a quantity of four decimals: said, nothing sent
    const res = sent(page, /\/inv\/reservations$/);
    await page.getByTestId('sb-r-qty').fill('1.2345');
    await page.getByTestId('sb-r-save').click();
    await expect(page.getByTestId('sb-error')).toContainText(ic('store'));
    await expect(page.getByTestId('sb-error')).toContainText(ic('qtyAbove'));
    await expect(page.getByTestId('sb-error')).toContainText(ic('sourceNo'));
    expect(res).toEqual([]);
    await expect(page.getByTestId('sb-r-qty')).toHaveValue('1.2345');
    // open a balance: its ledger on the item, and Back returns to the list
    await page.getByTestId('list-inv.balances').getByRole('link').first().click();
    await expect(page).toHaveURL(/\/inv\/ledger\?itemId=\d+&storeId=\d+/);
    await page.goBack();
    await expect(page.getByTestId('list-inv.balances')).toBeVisible();
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/balances', 'inv.stock.view');
    expect(errors).toEqual([]);
  });

  test('FR-287 P447 Stock Ledger: item, store and period in the address, opening + in − out = closing, a period backwards said, reversing asks its reason on the page, the CSV, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'STOREMGR', g.U('sm1'), `/inv/ledger?itemId=${g.cement}&storeId=${g.ss}`, { acceptDownloads: true });
    const errors = watch(page);
    await expect(page.getByTestId('lg-asof')).toContainText(READ);
    await expect(page.getByTestId('lg-item-h')).toContainText('bag');
    await expect(page.getByTestId('lg-row')).toHaveCount(3);
    await expect(page.getByTestId('lg-in')).toHaveText('200');
    await expect(page.getByTestId('lg-out')).toHaveText('50');
    await expect(page.getByTestId('lg-reconcile')).toContainText('150');
    await expect(page.getByTestId('lg-reconcile')).toContainText(inv.reconcileOk);
    await everySize(page, page.getByTestId('inv-lg'), 'p447-ledger', { selector: TARGETS });
    // from the day after the first receipt: the opening of 100 bags first, and still adds up
    await page.getByTestId('lg-from').fill(iso(-7));
    await expect.poll(() => param(page, 'from')).toBe(iso(-7));
    await expect(page.getByTestId('lg-opening-qty')).toHaveText('100');
    await expect(page.getByTestId('lg-row')).toHaveCount(2);
    await expect(page.getByTestId('lg-reconcile')).toContainText(inv.reconcileOk);
    await page.reload();
    await expect(page.getByTestId('lg-from')).toHaveValue(iso(-7));
    await expect(page.getByTestId('lg-opening')).toBeVisible();
    // the end before the start: said, not asked for
    const asked = sent(page, /\/inv\/ledger/, ['GET']);
    await page.getByTestId('lg-to').fill(iso(-9));
    await expect(page.getByTestId('lg-period-error')).toContainText(ic('toBeforeFrom'));
    expect(asked.filter((u) => u.includes(`to=${iso(-9)}`))).toEqual([]);
    await page.getByTestId('lg-to').fill(''); await page.getByTestId('lg-from').fill('');
    await expect(page.getByTestId('lg-row')).toHaveCount(3);
    // reversing asks its reason on the page
    const rev = sent(page, /\/ledger\/\d+\/reverse/);
    await page.getByTestId('lg-reverse').first().click();
    await page.getByTestId('lg-why-go').click();
    await expect(page.getByTestId('lg-why-error')).toContainText(ic('reason5'));
    expect(rev).toEqual([]);
    await page.getByTestId('lg-why-close').click();
    const dl = page.waitForEvent('download'); await page.getByTestId('lg-export').click();
    expect((await dl).suggestedFilename()).toMatch(new RegExp(`^stock-ledger-${g.T}-CEM-`));
    await expect(page.getByTestId('lg-note')).toContainText(inv['cls.fileReady']);
    await denied(browser, info, g.c, 'BD', g.U('bd'), `/inv/ledger?itemId=${g.cement}`, 'inv.stock.view');
    expect(errors).toEqual([]);
  });

  test('FR-288 P448 Stock Valuation: the rows add up to the total, the grouping in the address, the CSV with its total, hidden from the keeper', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'STOREMGR', g.U('sm1'), '/inv/valuation', { acceptDownloads: true });
    const errors = watch(page);
    await expect(page.getByTestId('vl-asof')).toContainText(READ);
    await expect(page.getByTestId('vl-scope')).toContainText('₹');
    await expect(page.getByTestId('vl-total')).toContainText('6,61,500');
    const v = await page.getByTestId('vl-value').allInnerTexts();
    expect(v.reduce((s, x) => s + money(x), 0)).toBe(661500);
    await expect(page.getByTestId('vl-mismatch')).toHaveCount(0);
    await everySize(page, page.getByTestId('inv-vl'), 'p448-report', { selector: TARGETS });
    await page.getByTestId('vl-group').selectOption('category');
    await expect.poll(() => param(page, 'groupBy')).toBe('category');
    await expect(page.getByTestId('vl-row')).toHaveCount(2);
    await expect(page.getByTestId('vl-row').first()).toContainText('Steel');
    await page.reload();
    await expect(page.getByTestId('vl-group')).toHaveValue('category');
    await expect(page.getByTestId('vl-total')).toContainText('6,61,500');
    const dl = page.waitForEvent('download'); await page.getByTestId('vl-export').click();
    const file = await dl; expect(file.suggestedFilename()).toMatch(/^stock-valuation-by-category-\d{4}-\d{2}-\d{2}\.csv$/);
    const { readFile } = await import('node:fs/promises'); const csv = await readFile(await file.path(), 'utf8');
    expect(csv).toContain('"661500"');
    await expect(page.getByTestId('vl-note')).toContainText(inv['cls.fileReady']);
    await denied(browser, info, g.c, 'SK', g.U('sk'), '/inv/valuation', 'inv.stock.values');
    expect(errors).toEqual([]);
  });

  test('FR-289 P449 Stock Adjustments: the search kept on Back, sending asked first, cancelling asks its reason on the page, a return without a reason refused, the form checked, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'STOREMGR', g.U('sm1'), '/inv/adjustments');
    const errors = watch(page);
    await expect(page.getByTestId('list-inv.adjustments')).toContainText(g.adjNo);
    await everySize(page, page.getByTestId('inv-ad'), 'p449-list', { selector: TARGETS });
    await keptOnBack(page, 'inv.adjustments', g.adjNo, g.adj);
    await page.goto(`/inv/adjustments?id=${g.adj}`);
    await expect(page.getByTestId('ad-object')).toHaveAttribute('data-status', 'DRAFT');
    await expect(page.getByTestId('ad-asof')).toContainText(READ);
    await expect(page.getByTestId('ad-line').locator('th[scope=row]')).toContainText('Cement');
    await expect(page.getByTestId('ad-line')).toContainText('-3');
    const sub = sent(page, /\/adjustments\/\d+\/submit/);
    const asked = answer(page, false); await page.getByTestId('ad-submit').click();
    expect(await asked).toContain(g.adjNo); expect(sub).toEqual([]);
    const can = sent(page, /\/adjustments\/\d+\/cancel/);
    await page.getByTestId('ad-cancel').click();
    await page.getByTestId('ad-why-go').click();
    await expect(page.getByTestId('ad-why-error')).toContainText(ic('reason5'));
    expect(can).toEqual([]);
    await page.getByTestId('ad-why-close').click();
    await everySize(page, page.getByTestId('inv-ad'), 'p449-object', { selector: TARGETS });
    // the second store manager: a return without a reason is refused on the page
    const r = await open(browser, info, g.c, 'STOREMGR', g.U('sm2'), `/inv/adjustments?id=${g.adj2}`);
    await expect(r.page.getByTestId('ad-decide')).toBeVisible();
    const dec = sent(r.page, /\/workflow\/tasks\/\d+\/act/);
    await r.page.getByTestId('ad-return').click();
    await expect(r.page.getByTestId('ad-error')).toContainText(ic('reason5'));
    expect(dec).toEqual([]);
    // the form: nothing chosen, a change of zero and no reason, said first
    await page.goto('/inv/adjustments?new=1');
    const made = sent(page, /\/inv\/adjustments$/);
    await page.getByTestId('adn-qty').fill('0');
    await page.getByTestId('adn-save').click();
    for (const k of ['store', 'item', 'qtyChange', 'reason5']) await expect(page.getByTestId('adn-error')).toContainText(ic(k));
    expect(made).toEqual([]);
    await everySize(page, page.getByTestId('inv-ad-form'), 'p449-form', { selector: TARGETS });
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/adjustments', 'inv.adjustment.view');
    expect(errors).toEqual([]);
  });

  test('FR-290 P450 Stock Posting: a movement checked before it is sent, posting asked first, a lost connection keeps the values, the balance after it, opening lines checked by line, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'STOREMGR', g.U('sm1'), '/inv/posting');
    const errors = watch(page);
    const posts = sent(page, /\/inv\/(movements|transfers)$/);
    await page.getByTestId('po-date').fill(iso(2));
    await page.getByTestId('po-reason').fill('no');
    await page.getByTestId('po-save').click();
    for (const k of ['store', 'item', 'qtyAbove', 'rate', 'notFuture', 'reason5']) await expect(page.getByTestId('po-error')).toContainText(ic(k));
    expect(posts).toEqual([]);
    await page.getByTestId('po-error').getByRole('link').first().click();
    await expect(page.locator('#po-store-i')).toBeFocused();
    await everySize(page, page.getByTestId('inv-po'), 'p450-form', { selector: TARGETS });
    // an issue of 5 bags: the unit shown, asked first; dismissed, nothing goes
    await page.getByTestId('po-kind').selectOption('ISSUE');
    await page.getByTestId('po-store').selectOption(String(g.ss));
    await page.getByTestId('po-item').selectOption(String(g.cement));
    await expect(page.locator('label[for], label').filter({ hasText: '(bag)' }).first()).toBeVisible();
    await page.getByTestId('po-qty').fill('5'); await page.getByTestId('po-date').fill(iso(0)); await page.getByTestId('po-reason').fill('Issued for the lift well');
    let asked = answer(page, false); await page.getByTestId('po-save').click();
    expect(await asked).toContain('5 bag'); expect(posts).toEqual([]);
    // the connection lost: said, what was typed stays
    await page.route('**/api/v1/inv/movements', (rt) => rt.abort());
    asked = answer(page, true); await page.getByTestId('po-save').click(); await asked;
    await expect(page.getByTestId('po-error')).toContainText(OFFLINE);
    await expect(page.getByTestId('po-qty')).toHaveValue('5');
    await page.unroute('**/api/v1/inv/movements');
    asked = answer(page, true); await page.getByTestId('po-save').click(); await asked;
    await expect(page.getByTestId('po-note')).toBeVisible();
    await expect(page.getByTestId('po-result-balance')).toHaveText('145');
    // a transfer to no store is said
    await page.getByTestId('po-kind').selectOption('TRANSFER');
    await page.getByTestId('po-save').click();
    await expect(page.getByTestId('po-error')).toContainText(ic('toStore'));
    // opening lines: the second line wrong, named, nothing sent; the text stays
    const op = sent(page, /\/opening-stock/);
    await page.getByTestId('po-paste').fill(`${g.cwCode}, ${g.T}-CEM, 10, 400\n${g.cwCode}, ${g.T}-CEM, ten, 400`);
    await page.getByTestId('po-load').click();
    await expect(page.getByTestId('po-op-error')).toContainText(inv['check.pasteLine'].replace('{n}', '2'));
    expect(op).toEqual([]);
    await page.getByTestId('po-paste').fill(`${g.cwCode}, ${g.T}-CEM, 10, 400`);
    asked = answer(page, false); await page.getByTestId('po-load').click();
    expect(await asked).toContain('1'); expect(op).toEqual([]);
    asked = answer(page, true); await page.getByTestId('po-load').click(); await asked;
    await expect(page.getByTestId('po-op-note')).toBeVisible();
    await expect(page.getByTestId('po-paste')).toHaveValue('');
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/posting', 'inv.stock.post');
    expect(errors).toEqual([]);
  });
});
