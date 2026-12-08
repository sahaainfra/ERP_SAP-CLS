import { test, expect } from '@playwright/test';
import { everySize, open, watch } from './cls-page-helpers.js';
import { procOrdersSeed } from './w06-pages-seed.js';
import en from '../src/shared/i18n/locales/en/proc.js';

// Parts 15.04 to 15.07 (comparative statements, purchase orders and amendments, the tracker, rate contracts, service orders and entry sheets, expediting) through the procurement routes of W07 (M-PROC).
// Development-header mode (port 3100). The CLS checks of P421 Comparative Statements, P422 Purchase Orders, P423 Create PO, P424 PO Amendment, P425 Open PO and Delivery Tracker, P426 Rate Contracts,
// P427 Service Orders, P428 Service Entry Sheets, P429 Expediting Dashboard and P430 Expediting Plans: each figure the server's (the recipes of e2e/proc-cs, proc-po, proc-rc and proc-xpd), each
// list's search kept in the address and on Back, the report and overview parameters in the address, every form's problems said before anything is sent, sending asked first, reasons asked on the
// page, totals and tiles reconciled with their rows, India time, a lost connection said, a role that may not open the page, and three sizes. Each scenario checks desktop, tablet and phone itself.
test.use({ actionTimeout: 15_000 });
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const run = Date.now().toString(36).slice(-4).toUpperCase();
const DATE = /\d{2}[- ][A-Z][a-z]{2}[- ]\d{4}/;
const READ = /read on \d{2}-[A-Z][a-z]{2}-\d{4} at \d{2}:\d{2}/i;
const OFFLINE = /could not be reached/i;
const TARGETS = 'button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]):not([type=file]):not(.sr-only), textarea:visible';
const said = (k) => en[`check.${k}`];
const iso = (n) => new Date(Date.now() + 5.5 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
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
/** The list keeps its search in the address: a record opened from it and Back show the same search and rows. */
async function keptOnBack(page, listCode, q, id) {
  const list = page.getByTestId(`list-${listCode}`);
  await list.locator('.lr-search').fill(q);
  await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe(q);
  await expect(list.getByTestId(`row-${id}`)).toBeVisible();
  await list.getByTestId(`row-${id}`).getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`id=${id}`));
  await page.goBack();
  await expect(page.getByTestId(`list-${listCode}`).locator('.lr-search')).toHaveValue(q);
  await expect(page.getByTestId(`list-${listCode}`).getByTestId(`row-${id}`)).toBeVisible();
}
/** A print that cannot reach the server says so on the page. */
async function printLost(page, route, button, where) {
  await page.route(route, (r) => r.abort());
  await page.getByTestId(button).click();
  await expect(page.getByTestId(where)).toContainText(OFFLINE);
  await page.unroute(route);
}

test.beforeEach(async ({ browserName: _b }, info) => { test.skip(info.project.name === 'mobile', 'each scenario checks the three sizes itself'); test.setTimeout(300_000); });

test.describe('comparative statements, orders, rate contracts, service orders and expediting', () => {
  test.describe.configure({ mode: 'serial' });
  let g;
  test.beforeAll(async ({ request }) => { test.setTimeout(240_000); g = await procOrdersSeed(request, `W8O${run}`); });

  test('FR-261 P421 Comparative Statements: the search kept on Back, the matrix with row headers and vendor totals, an award to nobody said before it is saved, sending asked first, a failed print said, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PROCIC', g.U('ic'), '/proc/comparative-statements');
    const errors = watch(page);
    await expect(page.getByTestId('list-proc.comparative_statements')).toContainText(g.cs2No);
    await everySize(page, page.getByTestId('proc-cs'), 'p421-list', { selector: TARGETS });
    await keptOnBack(page, 'proc.comparative_statements', g.cs2No, g.cs2);
    await page.goto(`/proc/comparative-statements?id=${g.cs}`);
    await expect(page.getByTestId('cs-object')).toHaveAttribute('data-status', 'APPROVED');
    await expect(page.getByTestId('cs-asof')).toContainText(READ);
    await expect(page.getByTestId('cs-line').first().locator('th[scope=row]')).toContainText('OPCO');
    await expect(page.getByTestId('cs-vendor-total')).toHaveCount(2);
    await expect(page.getByTestId('cs-history').locator('tbody th[scope=row]').first()).toContainText(DATE);
    await page.goto(`/proc/comparative-statements?id=${g.cs2}`);
    await expect(page.getByTestId('cs-object')).toHaveAttribute('data-status', 'DRAFT');
    await expect(page.locator('[data-testid=cs-cell][data-l1="1"]')).toHaveCount(1);
    // an award by hand that gives nobody anything is refused before anything is sent
    const out = sent(page, /\/comparative-statements\/\d+/);
    for (const pick of await page.getByTestId('cs-pick').all()) await pick.fill('0');
    await page.getByTestId('cs-save-selection').click();
    await expect(page.getByTestId('cs-error')).toContainText(said('chooseAward'));
    await page.getByTestId('cs-error').getByRole('link').first().click();
    await expect(page.locator('[id^="cs-pick-"]').first()).toBeFocused();
    if (await page.getByTestId('cs-neg-log').count()) {
      await page.getByTestId('cs-neg-log').click();
      await expect(page.getByTestId('cs-error')).toContainText(said('vendor'));
      await expect(page.getByTestId('cs-error')).toContainText(said('note5'));
    }
    expect(out).toEqual([]);
    await everySize(page, page.getByTestId('proc-cs'), 'p421-after', { selector: TARGETS });
    await page.reload();
    const no = answer(page, false); await page.getByTestId('cs-submit').click(); expect(await no).toContain(g.cs2No);
    await expect(page.getByTestId('cs-object')).toHaveAttribute('data-status', 'DRAFT');
    expect(out).toEqual([]);
    if (await page.getByTestId('cs-print').count()) await printLost(page, '**/comparative-statements/*/print', 'cs-print', 'cs-error');
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), `/proc/comparative-statements?id=${g.cs}`, 'proc.comparative_statement.view');
  });

  test('FR-262 P422 Purchase Orders: the search kept on Back, the order read with what is received and what is left (200 and 400), an advance checked first, sending again asked first, a reason asked on the page, a failed print said, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PROCIC', g.U('ic'), '/proc/purchase-orders');
    const errors = watch(page);
    await expect(page.getByTestId('list-proc.purchase_orders')).toContainText(g.poNo);
    await everySize(page, page.getByTestId('proc-pos'), 'p422-list', { selector: TARGETS });
    await keptOnBack(page, 'proc.purchase_orders', g.poNo, g.po);
    await page.goto(`/proc/purchase-orders?id=${g.po}`);
    await expect(page.getByTestId('po-object')).toHaveAttribute('data-status', 'APPROVED');
    await expect(page.getByTestId('po-asof')).toContainText(READ);
    await expect(page.getByTestId('po-line').first().locator('th[scope=row]')).toContainText('OPCO');
    await expect(page.getByTestId('po-line-received').first()).toHaveText('200');
    await expect(page.getByTestId('po-line-balance').first()).toContainText('400');
    await expect(page.getByTestId('po-receipt')).toHaveCount(1);
    await expect(page.getByTestId('po-history').locator('tbody th[scope=row]').first()).toContainText(DATE);
    const out = sent(page, /\/purchase-orders\/\d+\/(advances|resend|short-close|cancel)/);
    if (await page.getByTestId('po-adv-go').count()) {
      await page.getByTestId('po-adv-amount').fill('0');
      await page.getByTestId('po-adv-go').click();
      await expect(page.getByTestId('po-error')).toContainText(said('moneyAbove'));
      await expect(page.getByTestId('po-error')).toContainText(said('reason5'));
      await page.getByTestId('po-error').getByRole('link').first().click();
      await expect(page.locator('#po-adv-amount-i')).toBeFocused();
    }
    if (await page.getByTestId('po-resend').count()) {
      const no = answer(page, false); await page.getByTestId('po-resend').click(); expect(await no).toContain('Ambuja');
      await expect(page.getByTestId('po-link')).toHaveCount(0);
    }
    if (await page.getByTestId('po-short-close').count()) {
      await page.getByTestId('po-short-close').click();
      await page.getByTestId('po-reason-panel').fill('no');
      await page.getByTestId('po-reason-panel-go').click();
      await expect(page.getByTestId('po-reason-panel-error')).toContainText(/5 characters/);
      await page.getByTestId('po-reason-panel-close').click();
    }
    expect(out).toEqual([]);
    await everySize(page, page.getByTestId('proc-pos'), 'p422-after', { selector: TARGETS });
    await printLost(page, '**/purchase-orders/*/print', 'po-print', 'po-error');
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), `/proc/purchase-orders?id=${g.po}`, 'proc.purchase_order.view');
  });

  test('FR-263 P423 Create PO: the statement or contract chosen first, a direct order needs its reason, a call-off never above what is left on the contract and a part of it accepted, saved as a draft, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PROCIC', g.U('ic'), '/proc/po-new');
    const errors = watch(page);
    await expect(page.getByTestId('proc-po-form')).toBeVisible();
    const out = sent(page, /\/proc\/purchase-orders/);
    await page.getByTestId('pon-save').click();
    await expect(page.getByTestId('pon-error')).toContainText(said('chooseCs'));
    await page.getByTestId('pon-error').getByRole('link').first().click();
    await expect(page.locator('#pon-cs-i')).toBeFocused();
    await page.getByTestId('pon-source').selectOption('DIRECT');
    await page.getByTestId('pon-reason').fill('urgent');
    await page.getByTestId('pon-save').click();
    await expect(page.getByTestId('pon-error')).toContainText(said('reason10'));
    await expect(page.getByTestId('pon-error')).toContainText(said('vendor'));
    // a call-off: more than the 10,000 kg left is refused before it is sent; 2,500 is a part and is saved
    await page.getByTestId('pon-source').selectOption('RATE_CONTRACT');
    await page.getByTestId('pon-rc').selectOption(String(g.rc));
    await expect(page.getByTestId('pon-rc-line')).toHaveCount(1);
    await page.getByTestId('pon-rc-qty').first().fill('10001');
    await page.getByTestId('pon-save').click();
    await expect(page.getByTestId('pon-error')).toContainText(said('qtyBalance'));
    await expect(page.getByTestId('pon-error')).toContainText(said('stateCode'));
    expect(out).toEqual([]);
    await everySize(page, page.getByTestId('proc-po-form'), 'p423-after', { selector: TARGETS });
    await page.getByTestId('pon-state').fill('27');
    await page.getByTestId('pon-rc-qty').first().fill('2500');
    await page.getByTestId('pon-save').click();
    await expect(page.getByTestId('po-object')).toHaveAttribute('data-status', 'DRAFT');
    await expect(page.getByTestId('po-line').first()).toContainText('2,500');
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/proc/po-new', 'proc.purchase_order');
  });

  test('FR-264 P424 PO Amendment: nothing changed and no reason said first, a quantity below the 200 received refused, the comparison with before and after totals, sending asked first, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PROCIC', g.U('ic'), `/proc/po-amend?id=${g.po}`);
    const errors = watch(page);
    await expect(page.getByTestId('proc-po-amend')).toBeVisible();
    const out = sent(page, /\/purchase-orders\/\d+\/amend/);
    await page.getByTestId('amend-compare-go').click();
    await expect(page.getByTestId('amend-error')).toContainText(said('nothingChanged'));
    await expect(page.getByTestId('amend-error')).toContainText(said('reason5'));
    await page.locator(`#amend-qty-${g.poLine}`).fill('150');
    await page.getByTestId('amend-reason').fill('Raft pour reduced');
    await page.getByTestId('amend-compare-go').click();
    await expect(page.getByTestId('amend-error')).toContainText(said('qtyReceived'));
    await page.getByTestId('amend-error').getByRole('link').first().click();
    await expect(page.locator(`#amend-qty-${g.poLine}`)).toBeFocused();
    expect(out).toEqual([]);
    await everySize(page, page.getByTestId('proc-po-amend'), 'p424-form', { selector: TARGETS });
    await page.locator(`#amend-qty-${g.poLine}`).fill('500');
    await page.getByTestId('amend-compare-go').click();
    await expect(page.getByTestId('amend-compare')).toBeVisible();
    await expect(page.getByTestId('amend-sum-before')).not.toHaveText('');
    await expect(page.getByTestId('amend-sum-after')).not.toHaveText(await page.getByTestId('amend-sum-before').innerText());
    await everySize(page, page.getByTestId('proc-po-amend'), 'p424-after', { selector: TARGETS });
    if (await page.getByTestId('amend-submit').count()) {
      const no = answer(page, false); await page.getByTestId('amend-submit').click(); expect(await no).toContain(g.poNo);
    }
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), `/proc/po-amend?id=${g.po}`, 'proc.purchase_order');
  });

  test('FR-265 P425 Open PO and Delivery Tracker: the tile reconciles with the rows shown, the overdue-only choice and the project kept in the address and on reload, the scope said, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PROCIC', g.U('ic'), '/proc/po-tracker');
    const errors = watch(page);
    await expect(page.getByTestId('trk-asof')).toContainText(READ);
    const rows = await page.getByTestId('trk-row').count();
    expect(rows).toBeGreaterThan(0);
    await expect(page.getByTestId('trk-shown')).toHaveText(String(rows));
    await expect(page.getByTestId('trk-open')).toHaveText(String(rows));
    await expect(page.getByTestId('trk-shown-late')).toHaveText(String(await page.locator('[data-testid=trk-row][data-overdue="1"]').count()));
    await expect(page.getByTestId('trk-row').first().locator('th[scope=row]')).toContainText(`PO/`);
    await everySize(page, page.getByTestId('proc-po-tracker'), 'p425-after', { selector: TARGETS });
    await page.getByTestId('trk-project').selectOption(String(g.pid));
    await expect.poll(() => new URL(page.url()).searchParams.get('projectId')).toBe(String(g.pid));
    await page.getByTestId('trk-overdue').check();
    await expect.poll(() => new URL(page.url()).searchParams.get('overdue')).toBe('1');
    await page.reload();
    await expect(page.getByTestId('trk-overdue')).toBeChecked();
    await expect(page.getByTestId('trk-scope')).toContainText(`${g.T}-O`);
    await expect(page.getByTestId('trk-scope')).toContainText(en['o.overdueOnly']);
    // nothing in this company is late yet: the empty answer is said, and the tile agrees
    await expect(page.getByTestId('trk-empty')).toBeVisible();
    await expect(page.getByTestId('trk-overdue-n')).toHaveText('0');
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/proc/po-tracker', 'proc.purchase_order.view');
  });

  test('FR-266 P426 Rate Contracts: the search kept on Back, the contract with what is left, sending asked first, the form checked before it is saved (title, validity, lines, the index formula), denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PROCIC', g.U('ic'), '/proc/rate-contracts');
    const errors = watch(page);
    await expect(page.getByTestId('list-proc.rate_contracts')).toContainText(g.rcNo);
    await everySize(page, page.getByTestId('proc-rcs'), 'p426-list', { selector: TARGETS });
    await keptOnBack(page, 'proc.rate_contracts', g.rcNo, g.rc);
    await page.goto(`/proc/rate-contracts?id=${g.rc}`);
    await expect(page.getByTestId('rc-object')).toHaveAttribute('data-status', 'APPROVED');
    await expect(page.getByTestId('rc-asof')).toContainText(READ);
    await expect(page.getByTestId('rc-line').first().locator('th[scope=row]')).toContainText('STLO');
    await expect(page.getByTestId('rc-remaining').first()).toContainText('10,000');
    await page.goto(`/proc/rate-contracts?id=${g.rc2}`);
    await expect(page.getByTestId('rc-object')).toHaveAttribute('data-status', 'DRAFT');
    const no = answer(page, false); await page.getByTestId('rc-submit').click(); expect(await no).toMatch(/approval/);
    await expect(page.getByTestId('rc-object')).toHaveAttribute('data-status', 'DRAFT');
    await page.goto('/proc/rate-contracts?new=1');
    const out = sent(page, /\/proc\/rate-contracts/);
    await page.getByTestId('rcn-title').fill('St');
    await page.getByTestId('rcn-valid-to').fill('2020-01-01');
    await page.getByTestId('rcn-pv-on').check();
    await page.getByTestId('rcn-save').click();
    const summary = page.getByTestId('rcn-error');
    await expect(summary).toContainText(said('title3')); await expect(summary).toContainText(said('vendor')); await expect(summary).toContainText(said('toBeforeFrom'));
    await expect(summary).toContainText(said('indexCode')); await expect(summary).toContainText(said('month')); await expect(summary).toContainText(said('lines'));
    await summary.getByRole('link').first().click();
    await expect(page.locator('#rcn-title-i')).toBeFocused();
    expect(out).toEqual([]);
    await everySize(page, page.getByTestId('proc-rc-form'), 'p426-after', { selector: TARGETS });
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), `/proc/rate-contracts?id=${g.rc}`, 'proc.rate_contract.view');
  });

  test('FR-267 P427 Service Orders: the search kept on Back, the lines total matching the order value (4,80,000), entry sheets with row headers, the form checked before it is saved, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PROCIC', g.U('ic'), '/proc/service-orders');
    const errors = watch(page);
    await expect(page.getByTestId('list-proc.service_orders')).toContainText(g.soNo);
    await everySize(page, page.getByTestId('proc-sos'), 'p427-list', { selector: TARGETS });
    await keptOnBack(page, 'proc.service_orders', g.soNo, g.so);
    await page.goto(`/proc/service-orders?id=${g.so}`);
    await expect(page.getByTestId('so-object')).toHaveAttribute('data-status', 'APPROVED');
    await expect(page.getByTestId('so-asof')).toContainText(READ);
    await expect(page.getByTestId('so-line').first().locator('th[scope=row]')).toContainText('Security guards');
    await expect(page.getByTestId('so-lines-total')).toContainText('4,80,000');
    await expect(page.getByTestId('so-value')).toContainText('4,80,000');
    await expect(page.getByTestId('so-entry').first().locator('th[scope=row]')).toContainText(g.seNo);
    await page.goto('/proc/service-orders?new=1');
    const out = sent(page, /\/proc\/service-orders/);
    await page.getByTestId('son-title').fill('Housekeeping');
    await page.getByTestId('son-scope').fill('Sweeping');
    await page.getByTestId('son-start').fill(iso(10)); await page.getByTestId('son-end').fill(iso(5));
    await page.getByTestId('son-desc').fill('H');
    await page.getByTestId('son-save').click();
    const summary = page.getByTestId('son-error');
    await expect(summary).toContainText(said('vendor')); await expect(summary).toContainText(said('scope10')); await expect(summary).toContainText(said('endBeforeStart')); await expect(summary).toContainText(said('describe2'));
    await summary.getByRole('link').first().click();
    await expect(page.locator('#son-vendor-i')).toBeFocused();
    expect(out).toEqual([]);
    await everySize(page, page.getByTestId('proc-so-form'), 'p427-after', { selector: TARGETS });
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), `/proc/service-orders?id=${g.so}`, 'proc.service_order.view');
  });

  test('FR-268 P428 Service Entry Sheets: the search kept on Back, the sheet certified by another engineer with its comment checked first, the form refusing a period outside the order and a sheet with nothing certified, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PROCIC', g.U('ic'), '/proc/service-entries');
    const errors = watch(page);
    await expect(page.getByTestId('list-proc.service_entries')).toContainText(g.seNo);
    await everySize(page, page.getByTestId('proc-ses'), 'p428-list', { selector: TARGETS });
    await keptOnBack(page, 'proc.service_entries', g.seNo, g.se);
    await page.goto(`/proc/service-entries?id=${g.se}`);
    await expect(page.getByTestId('se-object')).toHaveAttribute('data-status', 'SUBMITTED');
    await expect(page.getByTestId('se-asof')).toContainText(READ);
    await expect(page.getByTestId('se-line').first().locator('th[scope=row]')).toContainText('Security guards');
    await expect(page.getByTestId('se-lines-total')).toContainText('40,000');
    // the form: a period before the order started, then no quantity at all, are said before anything is sent
    await page.goto(`/proc/service-entries?new=1&so=${g.so}`);
    const out = sent(page, /\/proc\/service-entries/);
    await expect(page.getByTestId('sen-window')).toContainText(DATE);
    await page.getByTestId('sen-from').fill('2020-01-01'); await page.getByTestId('sen-to').fill('2020-01-31');
    await page.getByTestId('sen-qty').first().fill('1');
    await page.getByTestId('sen-save').click();
    await expect(page.getByTestId('sen-error')).toContainText(said('periodInside'));
    await page.getByTestId('sen-from').fill(iso(-5)); await page.getByTestId('sen-to').fill(iso(-1));
    await page.getByTestId('sen-qty').first().fill('');
    await page.getByTestId('sen-send').click();
    await expect(page.getByTestId('sen-error')).toContainText(said('certifyOne'));
    await page.getByTestId('sen-error').getByRole('link').first().click();
    await expect(page.locator('[id^="sen-qty-"]').first()).toBeFocused();
    expect(out).toEqual([]);
    await everySize(page, page.getByTestId('proc-se-form'), 'p428-after', { selector: TARGETS });
    expect(errors).toEqual([]);
    // another engineer certifies: the button says certify, a return needs its reason first
    const se2 = (await open(browser, info, g.c, 'SE', g.U('se2'), `/proc/service-entries?id=${g.se}`)).page;
    await expect(se2.getByTestId('se-decide')).toBeVisible();
    await expect(se2.getByTestId('se-approve')).toHaveText(en['e.certify']);
    const back = sent(se2, /\/workflow\/tasks\/\d+\/act/);
    await se2.getByTestId('se-return').click();
    await expect(se2.getByTestId('se-error')).toBeVisible();
    expect(back).toEqual([]);
    await se2.getByTestId('se-approve').click();
    await expect(se2.getByTestId('se-note')).toBeVisible();
    await denied(browser, info, g.c, 'BD', g.U('bd'), `/proc/service-entries?id=${g.se}`, 'proc.service_entry.view');
  });

  test('FR-269 P429 Expediting Dashboard: each tile agrees with its table or says there is nothing, the project kept in the address and on reload, the scope said, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PROCIC', g.U('ic'), '/proc/expediting');
    const errors = watch(page);
    await expect(page.getByTestId('xd-asof')).toContainText(READ);
    await expect(page.getByTestId('xd-scope')).toContainText(en['x.allProjects']);
    for (const [tile, table] of [['xd-atrisk', 'xd-risk-table'], ['xd-delayed', 'xd-delayed-table'], ['xd-insp', 'xd-insp-table'], ['xd-transit', 'xd-transit-table'], ['xd-blocked', 'xd-blocked-table']]) {
      const n = (await page.getByTestId(tile).innerText()).trim();
      if (n === '0') await expect(page.getByTestId(`${table}-empty`)).toBeVisible();
      else await expect(page.getByTestId(`${table}-count`)).toHaveText(n);
    }
    await everySize(page, page.getByTestId('proc-xd'), 'p429-after', { selector: TARGETS });
    await page.getByTestId('xd-project').selectOption(String(g.pid));
    await expect.poll(() => new URL(page.url()).searchParams.get('projectId')).toBe(String(g.pid));
    await page.reload();
    await expect(page.getByTestId('xd-project')).toHaveValue(String(g.pid));
    await expect(page.getByTestId('xd-scope')).toContainText(`${g.T}-O`);
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/proc/expediting', 'proc.expediting_plan.view');
  });

  test('FR-270 P430 Expediting Plans: the search kept on Back, milestones with row headers, an actual date in the future refused before it is saved, sending asked first, the form checked first, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PROCIC', g.U('ic'), '/proc/expediting-plans');
    const errors = watch(page);
    await expect(page.getByTestId('list-proc.expediting_plans')).toContainText(g.planNo);
    await everySize(page, page.getByTestId('proc-xp'), 'p430-list', { selector: TARGETS });
    await keptOnBack(page, 'proc.expediting_plans', g.planNo, g.plan);
    await page.goto(`/proc/expediting-plans?id=${g.plan}`);
    await expect(page.getByTestId('xp-object')).toHaveAttribute('data-status', 'DRAFT');
    await expect(page.getByTestId('xp-asof')).toContainText(READ);
    await expect(page.getByTestId('xp-ms').first().locator('th[scope=row]')).not.toHaveText('');
    const out = sent(page, /\/expediting-plans/);
    if (await page.getByTestId('xp-actual').count()) {
      await page.getByTestId('xp-actual').first().fill(iso(3));
      await page.getByTestId('xp-save-ms').first().click();
      await expect(page.getByTestId('xp-error')).toContainText(said('notFuture'));
      await page.getByTestId('xp-error').getByRole('link').first().click();
      await expect(page.locator('[id^="xp-ac-"]').first()).toBeFocused();
    }
    const no = answer(page, false); await page.getByTestId('xp-submit').click(); expect(await no).toContain(g.planNo);
    await expect(page.getByTestId('xp-object')).toHaveAttribute('data-status', 'DRAFT');
    expect(out).toEqual([]);
    await everySize(page, page.getByTestId('proc-xp'), 'p430-plan', { selector: TARGETS });
    await page.goto('/proc/expediting-plans?new=1');
    await page.getByTestId('xpn-transit').fill('400');
    await page.getByTestId('xpn-save').click();
    const summary = page.getByTestId('xpn-error');
    await expect(summary).toContainText(said('chooseOrder')); await expect(summary).toContainText(said('date')); await expect(summary).toContainText(said('days365'));
    await summary.getByRole('link').first().click();
    await expect(page.locator('#xpn-project-i')).toBeFocused();
    expect(out).toEqual([]);
    await everySize(page, page.getByTestId('proc-xp-form'), 'p430-after', { selector: TARGETS });
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), `/proc/expediting-plans?id=${g.plan}`, 'proc.expediting_plan.view');
  });
});
