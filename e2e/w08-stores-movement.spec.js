import { DatabaseSync } from 'node:sqlite';
import { test, expect } from '@playwright/test';
import { everySize, open, watch } from './cls-page-helpers.js';
import { movementSeed } from './w06-pages-seed.js';
import inv from '../src/shared/i18n/locales/en/inv.js';

// Parts 16.04 (site returns, free-issue reconciliation), 16.05 (transfers, transfer request, receipt, in-transit ageing) and 16.06 (count plans, blind count, count variance, scrap and disposal) through
// the routes of W07 (M-INV). Development-header mode (port 3100). The CLS checks of P461 Site Returns, P462 Free-Issue Reconciliation, P463 Stock Transfers, P464 Transfer Request, P465 Receive Transfer,
// P466 In-Transit Ageing, P467 Count Plans, P468 Blind Count, P469 Count Variance and P470 Scrap, Disposal and Expiry: every form's problems said before anything is sent and linked to the field, a lost
// connection said with the values kept, a record made once, reasons asked on the page, a decision that says why, lists and reports kept in the address and on Back, quantity and value conserved (issued =
// still out + returned; dispatched = received + damaged + short + on the road; final = book + variance), a role that may not open the page, and three sizes.
test.use({ actionTimeout: 15_000 });
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const run = Date.now().toString(36).slice(-4).toUpperCase();
const READ = /read on \d{2}-[A-Z][a-z]{2}-\d{4} at \d{2}:\d{2}/i;
const OFFLINE = /could not be reached|cannot reach the server/i;
const TARGETS = 'button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]):not([type=file]):not(.sr-only), textarea:visible';
const ic = (k) => inv[`check.${k}`];
const iso = (n) => new Date(Date.now() + 5.5 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
const param = (page, k) => new URL(page.url()).searchParams.get(k);
const sent = (page, re, methods = ['POST', 'PUT', 'PATCH', 'DELETE']) => {
  const out = [];
  page.on('request', (r) => { if (methods.includes(r.method()) && re.test(r.url())) out.push(`${r.method()} ${r.url()}`); });
  return out;
};
const denied = async (browser, info, c, roles, user, path, permission) => {
  const x = await open(browser, info, c, roles, user, path);
  await expect(x.page.locator('main')).toContainText(permission);
};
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
const rows = (statement, ...args) => { const db = new DatabaseSync('data/e2e.sqlite'); try { return db.prepare(statement).all(...args); } finally { db.close(); } };
const accounted = (transferId) => rows('SELECT qty_dispatched / 1000.0 AS d, qty_received / 1000.0 AS r, qty_damaged / 1000.0 AS m, qty_shortage / 1000.0 AS s FROM inv_transfer_lines WHERE transfer_id = ? AND deleted_at IS NULL', transferId);

test.beforeEach(async ({ browserName: _b }, info) => { test.skip(info.project.name === 'mobile', 'each scenario checks the three sizes itself'); test.setTimeout(300_000); });

test.describe('the return, transfer, count and scrap pages', () => {
  test.describe.configure({ mode: 'serial' });
  let g;
  test.beforeAll(async ({ request }) => { test.setTimeout(240_000); g = await movementSeed(request, `W8M${run}`); });

  test('FR-301 P461 Site Returns: problems said before sending and linked to the line, a lost connection keeps the values, a return made once, the decision says why, withdrawing asks its reason, issued = out + returned, the list kept on Back, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SK', g.U('sk'), `/inv/site-returns?new=1&issue=${g.issue}`);
    const errors = watch(page);
    await expect(page.getByTestId('return-form')).toBeVisible();
    await everySize(page, page.getByTestId('return-form'), 'p461-form', { selector: TARGETS });
    const posts = sent(page, /\/api\/v1\/inv\/site-returns/);
    await page.getByTestId('sr-send').click();
    await expect(page.getByTestId('sr-error')).toContainText(ic('returnSome'));
    await expect(page.getByTestId('sr-error')).toContainText(ic('reason5'));
    await page.getByTestId('sr-qty-1').fill('1000'); await page.getByTestId('sr-reason').fill('Left');
    await page.getByTestId('sr-send').click();
    await expect(page.getByTestId('sr-error')).toContainText(ic('returnOver'));
    expect(posts).toEqual([]);
    await page.getByTestId('sr-error').getByRole('link').first().click();
    await expect(page.locator('#sr-qty-1-i')).toBeFocused();
    await page.getByTestId('sr-qty-1').fill('15'); await page.getByTestId('sr-reason').fill('Left over after the slab');
    await expect(page.getByTestId('sr-chosen')).toContainText('1');
    // the connection drops: said, values kept
    await page.route('**/api/v1/inv/site-returns', (rt) => rt.abort());
    await page.getByTestId('sr-send').click();
    await expect(page.getByTestId('sr-error')).toContainText(OFFLINE);
    await expect(page.getByTestId('sr-qty-1')).toHaveValue('15');
    await expect(page.getByTestId('sr-reason')).toHaveValue('Left over after the slab');
    await page.unroute('**/api/v1/inv/site-returns');
    // made, but sending it did not go: said, and trying again only sends it
    await page.route('**/api/v1/inv/site-returns/*/submit', (rt) => rt.abort());
    await page.getByTestId('sr-send').click();
    await expect(page.getByTestId('sr-made')).toBeVisible();
    await page.unroute('**/api/v1/inv/site-returns/*/submit');
    await page.getByTestId('sr-send').click();
    await expect(page.getByTestId('return-object')).toHaveAttribute('data-status', 'SUBMITTED');
    expect(rows("SELECT id FROM inv_site_returns WHERE company_id = ? AND reason = 'Left over after the slab'", g.c).length).toBe(1);
    await expect(page.getByTestId('return-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('site-returns'), 'p461-object', { selector: TARGETS });
    // withdrawing asks its reason on the page
    await page.getByTestId('return-withdraw').click();
    await page.getByTestId('return-why').fill('abc'); await page.getByTestId('return-why-go').click();
    await expect(page.getByTestId('return-why-error')).toContainText(ic('reason5'));
    await page.getByTestId('return-why').fill('Counted again on site'); await page.getByTestId('return-why-go').click();
    await expect(page.getByTestId('return-object')).not.toHaveAttribute('data-status', 'SUBMITTED');
    // the store manager decides the seeded return: a refusal says why first
    const m = await open(browser, info, g.c, 'STOREMGR', g.U('sm1'), `/inv/site-returns?id=${g.ret}`);
    const acts = sent(m.page, /\/workflow\/tasks/);
    await m.page.getByTestId('return-reject').click();
    await expect(m.page.getByTestId('return-error')).toContainText(ic('reason5'));
    expect(acts).toEqual([]);
    await m.page.getByTestId('return-approve').click();
    await expect(m.page.getByTestId('return-note')).toBeVisible();
    await m.page.reload();
    await expect(m.page.getByTestId('return-object')).toHaveAttribute('data-status', /APPROVED|POSTED/);
    // issued = still out + returned (quantities are kept in thousandths)
    const [line] = rows('SELECT qty / 1000.0 AS qty, returned_qty / 1000.0 AS back FROM inv_issue_lines WHERE id = ?', g.issueLine);
    expect(line.qty).toBe(60); expect(line.back).toBe(20);
    // the list keeps its search on Back
    await page.goto('/inv/site-returns');
    await keptOnBack(page, 'inv.site_returns', g.retNo, g.ret);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/site-returns', 'inv.site_return.view');
    expect(errors).toEqual([]);
  });

  test('FR-302 P462 Free-Issue Reconciliation: the project and month checked first, kept in the address, named with the read time, totals that add up, the issues behind a row, a lost connection said, denied to the storekeeper', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'QS', g.U('qs'), '/inv/free-issue');
    const errors = watch(page);
    await expect(page.getByTestId('fi-asof')).toContainText(READ);
    const posts = sent(page, /\/free-issue\/reconcile/);
    await page.getByTestId('fi-run').click();
    await expect(page.getByTestId('fi-error')).toContainText(ic('project'));
    expect(posts).toEqual([]);
    await page.getByTestId('fi-error').getByRole('link').first().click();
    await expect(page.locator('#fi-project-i')).toBeFocused();
    await page.getByTestId('fi-project').selectOption(String(g.pid));
    await expect.poll(() => param(page, 'project')).toBe(String(g.pid));
    await expect(page.getByTestId('fi-scope')).toContainText(g.code);
    // the connection drops: said, the project kept
    await page.route('**/api/v1/inv/free-issue/reconcile', (rt) => rt.abort());
    await page.getByTestId('fi-run').click();
    await expect(page.getByTestId('fi-error')).toContainText(OFFLINE);
    await expect(page.getByTestId('fi-project')).toHaveValue(String(g.pid));
    await page.unroute('**/api/v1/inv/free-issue/reconcile');
    await page.getByTestId('fi-run').click();
    await expect(page.getByTestId('fi-note')).toBeVisible();
    await expect(page.getByTestId('fi-table')).toContainText('30');
    await expect(page.getByTestId('fi-off')).toHaveCount(0);
    // the issues behind a row
    await page.getByTestId('fi-table').getByRole('button').first().click();
    await expect(page.getByTestId('fi-drilldown').locator(`a[href*="id=${g.free}"]`)).toBeVisible();
    await page.getByTestId('fi-drill-close').click();
    await expect(page.getByTestId('fi-drilldown')).toHaveCount(0);
    await page.getByTestId('fi-export').click();
    await expect(page.getByTestId('fi-note')).toContainText(inv['cls.fileReady']);
    // kept on reload; a month that is not one is said, nothing asked
    await page.reload();
    await expect(page.getByTestId('fi-project')).toHaveValue(String(g.pid));
    await page.goto(`/inv/free-issue?project=${g.pid}&period=2026-13`);
    await expect(page.getByTestId('fi-bad-period')).toContainText(ic('month'));
    const s = await open(browser, info, g.c, 'STOREMGR', g.U('sm1'), `/inv/free-issue?project=${g.pid}`);
    await expect(s.page.getByTestId('fi-table')).toBeVisible();
    await everySize(s.page, s.page.getByTestId('free-issue'), 'p462-report', { selector: TARGETS });
    await denied(browser, info, g.c, 'SK', g.U('sk'), '/inv/free-issue', 'inv.free_issue.view');
    expect(errors).toEqual([]);
  });

  test('FR-303 P463 Stock Transfers: in transit as a tab kept in the address, the list kept on Back, every line accounted for, the dispatch checked first, the decision says why, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SK', g.U('sk'), '/inv/transfers');
    const errors = watch(page);
    await expect(page.getByTestId('transfer-kpis-asof')).toContainText(READ);
    await page.getByTestId('tr-transit-toggle').click();
    await expect.poll(() => param(page, 'transit')).toBe('1');
    await expect(page.getByTestId('tr-transit-toggle')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('list-inv.transfers').getByTestId(`row-${g.trf}`)).toBeVisible();
    await expect(page.getByTestId('list-inv.transfers').getByTestId(`row-${g.draft}`)).toHaveCount(0);
    await everySize(page, page.getByTestId('transfers'), 'p463-list', { selector: TARGETS });
    await keptOnBack(page, 'inv.transfers', g.trfNo, g.trf);
    expect(param(page, 'transit')).toBe('1');
    // the transfer accounts for every line: dispatched = received + damaged + short + on the road
    await page.goto(`/inv/transfers?id=${g.trf}`);
    await expect(page.getByTestId('transfer-asof')).toContainText(READ);
    await expect(page.getByTestId('transfer-line-1')).toContainText('60');
    await expect(page.getByTestId('transfer-lines')).toContainText(inv['tr.accounted']);
    // the draft: sent, decided, dispatched
    await page.goto(`/inv/transfers?id=${g.draft}`);
    await page.getByTestId('transfer-submit').click();
    await expect(page.getByTestId('transfer-object')).toHaveAttribute('data-status', 'SUBMITTED');
    const m = await open(browser, info, g.c, 'CM', g.U('cm'), `/inv/transfers?id=${g.draft}`);
    const acts = sent(m.page, /\/workflow\/tasks/);
    await m.page.getByTestId('transfer-return').click();
    await expect(m.page.getByTestId('transfer-error')).toContainText(ic('reason5'));
    expect(acts).toEqual([]);
    await m.page.getByTestId('transfer-approve').click();
    await expect(m.page.getByTestId('transfer-note')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('transfer-dispatch')).toBeVisible();
    const out = sent(page, /\/dispatch/);
    await page.getByTestId('td-vehicle').fill('MH1'); await page.getByTestId('td-driver').fill('x'.repeat(81).slice(0, 80));
    await page.getByTestId('td-send').click();
    await expect(page.getByTestId('transfer-error')).toContainText(ic('vehicle'));
    expect(out).toEqual([]);
    await page.getByTestId('transfer-error').getByRole('link').first().click();
    await expect(page.locator('#td-vehicle-i')).toBeFocused();
    await page.getByTestId('td-vehicle').fill('mh 12 cd 4321'); await page.getByTestId('td-driver').fill('Suresh');
    await page.getByTestId('td-send').click();
    await expect(page.getByTestId('transfer-object')).toHaveAttribute('data-status', /DISPATCHED|IN_TRANSIT/);
    expect(out.length).toBe(1);
    for (const l of accounted(g.draft)) expect(l.d).toBe(10);
    await everySize(page, page.getByTestId('transfers'), 'p463-object', { selector: TARGETS });
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/transfers', 'inv.transfer.view');
    expect(errors).toEqual([]);
  });

  test('FR-304 P464 Transfer Request: problems said before sending and linked to the field, a past day refused, a lost connection keeps the values, a request made once, denied to procurement', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SK', g.U('sk'), '/inv/transfer-new');
    const errors = watch(page);
    await expect(page.getByTestId('transfer-new')).toBeVisible();
    await everySize(page, page.getByTestId('transfer-new'), 'p464-form', { selector: TARGETS });
    const posts = sent(page, /\/api\/v1\/inv\/transfers/);
    await page.getByTestId('tn-send').click();
    for (const k of ['store', 'toStore', 'transferSome']) await expect(page.getByTestId('tn-error')).toContainText(ic(k));
    await page.getByTestId('tn-from').selectOption(String(g.a)); await page.getByTestId('tn-to').selectOption(String(g.b));
    await page.getByTestId('tn-required').fill(iso(-1));
    await page.getByTestId('tn-qty-0').fill('5');
    await page.getByTestId('tn-send').click();
    await expect(page.getByTestId('tn-error')).toContainText(ic('requiredPast'));
    await expect(page.getByTestId('tn-error')).toContainText(ic('item'));
    expect(posts).toEqual([]);
    await page.getByTestId('tn-error').getByRole('link').first().click();
    await expect(page.locator('#tn-required-i')).toBeFocused();
    await page.getByTestId('tn-required').fill(iso(3));
    await page.getByTestId('tn-item-0').selectOption(String(g.item));
    await expect(page.getByTestId('tn-uom-0')).toContainText('5');
    await page.getByTestId('tn-reason').fill('Lift core needs cement');
    await expect(page.getByTestId('tn-filled')).toContainText('1');
    await page.route('**/api/v1/inv/transfers', (rt) => rt.abort());
    await page.getByTestId('tn-send').click();
    await expect(page.getByTestId('tn-error')).toContainText(OFFLINE);
    await expect(page.getByTestId('tn-qty-0')).toHaveValue('5');
    await expect(page.getByTestId('tn-reason')).toHaveValue('Lift core needs cement');
    await page.unroute('**/api/v1/inv/transfers');
    await page.route('**/api/v1/inv/transfers/*/submit', (rt) => rt.abort());
    await page.getByTestId('tn-send').click();
    await expect(page.getByTestId('tn-made')).toBeVisible();
    await expect(page.getByTestId('tn-error')).toContainText(/TRF|\//);
    await page.unroute('**/api/v1/inv/transfers/*/submit');
    await page.getByTestId('tn-send').click();
    await expect(page.getByTestId('transfer-object')).toHaveAttribute('data-status', 'SUBMITTED');
    expect(rows("SELECT id FROM inv_transfers WHERE company_id = ? AND reason = 'Lift core needs cement'", g.c).length).toBe(1);
    await denied(browser, info, g.c, 'PROCMGR', g.U('pr'), '/inv/transfer-new', 'inv.transfer.create');
    expect(errors).toEqual([]);
  });

  test('FR-305 P465 Receive Transfer: what arrived checked first, offline said with the values kept, a receipt recorded once, dispatched = received + damaged + short, a discrepancy resolved with its reason, denied to BD', async ({ browser }, info) => {
    const { page, context } = await open(browser, info, g.c, 'SK', g.U('sk2'), '/inv/transfer-receive');
    const errors = watch(page);
    await expect(page.getByTestId('rcs-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('transfer-receive'), 'p465-list', { selector: TARGETS });
    await page.getByTestId(`rc-open-${g.trf}`).click();
    await expect(page.getByTestId('rc-asof')).toContainText(READ);
    const posts = sent(page, /\/transfers\/\d+\/receive/);
    await page.getByTestId('rc-send').click();
    await expect(page.getByTestId('rc-error')).toContainText(ic('receiveSome'));
    await page.getByTestId('rc-rec-1').fill('50'); await page.getByTestId('rc-dam-1').fill('20');
    await page.getByTestId('rc-send').click();
    await expect(page.getByTestId('rc-error')).toContainText(ic('receiveOver'));
    expect(posts).toEqual([]);
    await page.getByTestId('rc-error').getByRole('link').first().click();
    await expect(page.locator('#rc-rec-1-i')).toBeFocused();
    await page.getByTestId('rc-rec-1').fill('55'); await page.getByTestId('rc-dam-1').fill('3'); await page.getByTestId('rc-note-1').fill('Three bags wet');
    await page.getByTestId('rc-final').check();
    await expect(page.getByTestId('rc-line-1')).toContainText(/2 .*short|short.*2/i);
    await everySize(page, page.getByTestId('transfer-receive-form'), 'p465-form', { selector: TARGETS });
    // offline: said first, values kept, nothing sent
    await context.setOffline(true);
    await page.getByTestId('rc-send').click();
    await expect(page.getByTestId('rc-error')).toContainText(inv['tr.offlineKept']);
    await expect(page.getByTestId('rc-rec-1')).toHaveValue('55');
    await context.setOffline(false);
    expect(posts).toEqual([]);
    // recorded, then the next step fails: said, and trying again does not record it twice
    await page.route(`**/api/v1/inv/transfers/${g.trf}`, (rt) => (rt.request().method() === 'GET' ? rt.abort() : rt.continue()));
    await page.route('**/api/v1/core/files**', (rt) => rt.abort());
    await page.getByTestId('rc-photo').setInputFiles({ name: 'wet.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') });
    await page.getByTestId('rc-send').click();
    await expect(page.getByTestId('rc-made')).toBeVisible();
    await expect(page.getByTestId('rc-error')).toContainText(g.trfNo);
    await page.getByTestId('rc-send').click();
    await expect(page.getByTestId('rc-error')).toContainText(g.trfNo);
    await page.unroute(`**/api/v1/inv/transfers/${g.trf}`); await page.unroute('**/api/v1/core/files**');
    expect(posts.length).toBe(1);
    const [l] = accounted(g.trf);
    expect([l.d, l.r, l.m, l.s]).toEqual([60, 55, 3, 2]);
    expect(l.r + l.m + l.s).toBe(l.d);
    // the store manager resolves the damage: asked why on the page
    const m = await open(browser, info, g.c, 'STOREMGR', g.U('sm1'), `/inv/transfers?id=${g.trf}`);
    await expect(m.page.getByTestId('transfer-discrepancies')).toBeVisible();
    await m.page.getByTestId('transfer-discrepancies').getByTestId(/^disc-accept-/).first().click();
    await m.page.getByTestId('transfer-why').fill('abc'); await m.page.getByTestId('transfer-why-go').click();
    await expect(m.page.getByTestId('transfer-why-error')).toContainText(ic('reason5'));
    await m.page.getByTestId('transfer-why').fill('Wet bags taken into stock for blinding'); await m.page.getByTestId('transfer-why-go').click();
    await expect(m.page.getByTestId('transfer-note')).toContainText(inv['tr.resolved']);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/transfer-receive', 'inv.transfer.receive');
    expect(errors).toEqual([]);
  });

  test('FR-306 P466 In-Transit Ageing: the store kept in the address and on reload, named with the read time, bands that cover every row, the rows adding up to what is on the road, the file said ready, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'STOREMGR', g.U('sm1'), '/inv/in-transit');
    const errors = watch(page);
    await expect(page.getByTestId('it-asof')).toContainText(READ);
    await expect(page.getByTestId('it-scope')).toContainText(inv['tr.allStores']);
    await page.getByTestId('it-store').selectOption(String(g.a));
    await expect.poll(() => param(page, 'store')).toBe(String(g.a));
    await expect(page.getByTestId('it-scope')).toContainText(g.aCode);
    await page.reload();
    await expect(page.getByTestId('it-store')).toHaveValue(String(g.a));
    await expect(page.getByTestId('it-table')).toContainText(g.draftNo);
    await expect(page.getByTestId('it-off')).toHaveCount(0);
    // what the rows say is on the road is what the transfers say
    const road = rows("SELECT SUM(l.qty_dispatched - l.qty_received - l.qty_damaged - l.qty_shortage) / 1000.0 AS q FROM inv_transfer_lines l JOIN inv_transfers x ON x.id = l.transfer_id WHERE x.company_id = ? AND x.from_store_id = ? AND x.status IN ('DISPATCHED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED') AND l.deleted_at IS NULL", g.c, g.a)[0].q;
    const shown = await page.getByTestId('it-table').locator('tbody tr').evaluateAll((trs) => trs.reduce((s, tr) => s + Number(tr.querySelectorAll('td')[5].textContent.replace(/[^\d.-]/g, '')), 0));
    expect(shown).toBe(road);
    await page.getByTestId('it-export').click();
    await expect(page.getByTestId('it-note')).toContainText(inv['cls.fileReady']);
    await everySize(page, page.getByTestId('in-transit'), 'p466-report', { selector: TARGETS });
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/in-transit', 'inv.transfer.view');
    expect(errors).toEqual([]);
  });

  test('FR-307 P467 Count Plans: a new plan checked first, the reasons checked and linked to their line, the adjustment asked first, final = book + variance, the list kept on Back, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'STOREMGR', g.U('sm1'), '/inv/count-plans');
    const errors = watch(page);
    await expect(page.getByTestId('counts-due-asof')).toContainText(READ);
    await page.getByTestId('plan-add').click();
    const posts = sent(page, /\/api\/v1\/inv\/count-plans/);
    await page.getByTestId('plan-date').fill('');
    await page.getByTestId('plan-create').click();
    await expect(page.getByTestId('plan-new-error')).toContainText(ic('store'));
    await expect(page.getByTestId('plan-new-error')).toContainText(ic('date'));
    expect(posts).toEqual([]);
    await everySize(page, page.getByTestId('count-plans'), 'p467-list', { selector: TARGETS });
    await keptOnBack(page, 'inv.count_plans', g.doneNo, g.done);
    // the plan in review
    await page.goto(`/inv/count-plans?id=${g.done}`);
    await expect(page.getByTestId('plan-asof')).toContainText(READ);
    await expect(page.getByTestId('plan-var-1')).toHaveText('-2');
    await page.getByTestId('plan-save-reasons').click();
    await expect(page.getByTestId('plan-error')).toContainText(ic('reasonSome'));
    await page.getByTestId('plan-reason-1').fill('ab');
    await page.getByTestId('plan-save-reasons').click();
    await expect(page.getByTestId('plan-error')).toContainText(ic('reason3'));
    expect(posts).toEqual([]);
    await page.getByTestId('plan-error').getByRole('link').first().click();
    await expect(page.locator('#plan-reason-1-i')).toBeFocused();
    await page.getByTestId('plan-reason-1').fill('Two bags torn in handling');
    await page.getByTestId('plan-save-reasons').click();
    await expect(page.getByTestId('plan-note')).toContainText(inv['cn.reasonsSaved']);
    // the adjustment is asked first: declined sends nothing
    const adj = sent(page, /\/adjust/);
    page.once('dialog', (d) => d.dismiss());
    await page.getByTestId('plan-adjust').click();
    await expect.poll(() => adj.length).toBe(0);
    page.once('dialog', (d) => d.accept());
    await page.getByTestId('plan-adjust').click();
    await expect(page.getByTestId('plan-note')).toContainText(inv['cn.adjusted']);
    expect(adj.length).toBe(1);
    const [l] = rows('SELECT book_qty / 1000.0 AS b, final_qty / 1000.0 AS f, variance_qty / 1000.0 AS v FROM inv_count_lines WHERE plan_id = ? AND deleted_at IS NULL', g.done);
    expect([l.b, l.f, l.v]).toEqual([50, 48, -2]);
    expect(l.b + l.v).toBe(l.f);
    await everySize(page, page.getByTestId('count-plans'), 'p467-object', { selector: TARGETS });
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/count-plans', 'inv.count_plan.view');
    expect(errors).toEqual([]);
  });

  test('FR-308 P468 Blind Count: no book shown, counts checked first and linked to their line, a search with no line said, the mode kept in the address, a lost connection keeps the counts, denied to procurement', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SK', g.U('sk'), '/inv/blind-count');
    const errors = watch(page);
    await expect(page.getByTestId('queue-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('blind-queue'), 'p468-queue', { selector: TARGETS });
    await page.getByTestId(`queue-open-${g.running}`).click();
    await expect(page.getByTestId('blind-sheet')).toBeVisible();
    await expect(page.getByTestId('sheet-asof')).toContainText(READ);
    const posts = sent(page, /\/counts/);
    await page.getByTestId('sheet-save').click();
    await expect(page.getByTestId('sheet-error')).toContainText(ic('countSome'));
    await page.getByTestId('sheet-qty-1').fill('-1');
    await page.getByTestId('sheet-save').click();
    await expect(page.getByTestId('sheet-error')).toContainText(ic('qtyZero'));
    expect(posts).toEqual([]);
    await page.getByTestId('sheet-error').getByRole('link').first().click();
    await expect(page.locator('#sheet-qty-1-i')).toBeFocused();
    await page.getByTestId('sheet-scan').fill('ZZZ-NOTHING');
    await expect(page.getByTestId('sheet-empty')).toContainText('ZZZ-NOTHING');
    await page.getByTestId('sheet-scan').fill('');
    await page.getByTestId('sheet-qty-1').fill('140');
    await expect(page.getByTestId('sheet-typed')).toContainText('1');
    await everySize(page, page.getByTestId('blind-sheet'), 'p468-sheet', { selector: TARGETS });
    await page.route('**/api/v1/inv/count-plans/*/counts', (rt) => rt.abort());
    await page.getByTestId('sheet-save').click();
    await expect(page.getByTestId('sheet-error')).toContainText(OFFLINE);
    await expect(page.getByTestId('sheet-qty-1')).toHaveValue('140');
    await page.unroute('**/api/v1/inv/count-plans/*/counts');
    await page.getByTestId('sheet-save').click();
    await expect(page.getByTestId('sheet-note')).toContainText(inv['cn.savedN'].replace('{n}', '1'));
    expect(rows('SELECT counted_qty / 1000.0 AS q FROM inv_count_lines WHERE plan_id = ? AND line_no = 1', g.running)[0].q).toBe(140);
    await page.getByTestId('mode-recount').click();
    await expect.poll(() => param(page, 'mode')).toBe('recount');
    await expect(page.getByTestId('mode-recount')).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await expect(page.getByTestId('mode-recount')).toHaveAttribute('aria-pressed', 'true');
    await denied(browser, info, g.c, 'PROCMGR', g.U('pr'), '/inv/blind-count', 'inv.count_plan.count');
    expect(errors).toEqual([]);
  });

  test('FR-309 P469 Count Variance: the plan and the filter kept in the address, named with the read time, loss said in words, rows that agree with the totals, the file said ready, the book hidden from the counter, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'STOREMGR', g.U('sm1'), `/inv/count-variance?planId=${g.done}`);
    const errors = watch(page);
    await expect(page.getByTestId('cv-asof')).toContainText(READ);
    await expect(page.getByTestId('cv-scope')).toContainText(g.doneNo);
    await expect(page.getByTestId('cv-table')).toContainText(`-2 · ${inv['cn.loss']}`);
    await expect(page.getByTestId('cv-off')).toHaveCount(0);
    await expect(page.getByTestId('cv-loss')).toContainText('80');
    await page.getByTestId('cv-only').uncheck();
    await expect.poll(() => param(page, 'all')).toBe('1');
    await page.reload();
    await expect(page.getByTestId('cv-only')).not.toBeChecked();
    await expect(page.getByTestId('cv-scope')).toContainText(inv['cn.everyLine']);
    await page.getByTestId('cv-export').click();
    await expect(page.getByTestId('cv-note')).toContainText(inv['cls.fileReady']);
    await everySize(page, page.getByTestId('count-variance'), 'p469-report', { selector: TARGETS });
    const k = await open(browser, info, g.c, 'SK', g.U('sk'), `/inv/count-variance?planId=${g.done}`);
    await expect(k.page.getByTestId('cv-blind')).toBeVisible();
    await expect(k.page.getByTestId('cv-table')).toHaveCount(0);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/count-variance', 'inv.count_plan.view');
    expect(errors).toEqual([]);
  });

  test('FR-310 P470 Scrap, Disposal and Expiry: the tab kept in the address, scrap and a disposal checked first and linked to the field, a lost connection keeps the values, cancelling asks its reason, the decision says why, the lists kept on Back, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SK', g.U('sk'), '/inv/scrap');
    const errors = watch(page);
    await expect(page.getByTestId('scrap-tab-register')).toHaveAttribute('aria-current', 'page');
    const posts = sent(page, /\/scrap-entries/);
    await page.getByTestId('entry-save').click();
    for (const k of ['store', 'scrapWhat', 'qtyAbove']) await expect(page.getByTestId('entry-error')).toContainText(ic(k));
    await page.getByTestId('entry-store').selectOption(String(g.a)); await page.getByTestId('entry-what').fill('Binding wire ends');
    await page.getByTestId('entry-qty').fill('3'); await page.getByTestId('entry-uom').fill('kg'); await page.getByTestId('entry-weight').fill('-1');
    await page.getByTestId('entry-save').click();
    await expect(page.getByTestId('entry-error')).toContainText(ic('qtyZero'));
    expect(posts).toEqual([]);
    await page.getByTestId('entry-error').getByRole('link').first().click();
    await expect(page.locator('#entry-weight-i')).toBeFocused();
    await page.getByTestId('entry-weight').fill('3');
    await page.route('**/api/v1/inv/scrap-entries', (rt) => (rt.request().method() === 'POST' ? rt.abort() : rt.continue()));
    await page.getByTestId('entry-save').click();
    await expect(page.getByTestId('entry-error')).toContainText(OFFLINE);
    await expect(page.getByTestId('entry-what')).toHaveValue('Binding wire ends');
    await page.unroute('**/api/v1/inv/scrap-entries');
    await page.getByTestId('entry-save').click();
    await expect(page.getByTestId('entry-note')).toContainText(inv['cn.entryAdded']);
    expect(rows("SELECT id FROM inv_scrap_entries WHERE company_id = ? AND description = 'Binding wire ends'", g.c).length).toBe(1);
    await everySize(page, page.getByTestId('scrap'), 'p470-register', { selector: TARGETS });
    // the disposals: the tab in the address, a new one checked first
    const m = await open(browser, info, g.c, 'STOREMGR', g.U('sm1'), '/inv/scrap');
    const p = m.page;
    await p.getByTestId('scrap-tab-disposals').click();
    await expect.poll(() => param(p, 'tab')).toBe('disposals');
    await expect(p.getByTestId('scrap-tab-disposals')).toHaveAttribute('aria-current', 'page');
    await keptOnBack(p, 'inv.scrap_disposals', g.dispNo, g.disp);
    expect(param(p, 'tab')).toBe('disposals');
    await p.getByTestId('disposal-add').click();
    const made = sent(p, /\/scrap-disposals/);
    await p.getByTestId('disp-create').click();
    for (const k of ['store', 'pickScrap', 'dealer', 'saleAmount']) await expect(p.getByTestId('disposal-new-error')).toContainText(ic(k));
    expect(made).toEqual([]);
    await p.getByTestId('disp-method').selectOption('WRITE_OFF');
    await p.getByTestId('disp-store').selectOption(String(g.a));
    await p.getByTestId(`disp-pick-${g.held}`).check();
    await expect(p.getByTestId('disp-chosen')).toContainText('40');
    await p.getByTestId('disp-reason').fill('Off-cuts too short to use');
    await p.getByTestId('disp-create').click();
    await expect(p.getByTestId('disposal-object')).toBeVisible();
    await expect(p.getByTestId('disposal-asof')).toContainText(READ);
    await expect(p.getByTestId('disposal-weight')).toContainText('40');
    await everySize(p, p.getByTestId('scrap'), 'p470-disposal', { selector: TARGETS });
    await p.getByTestId('disposal-cancel').click();
    await p.getByTestId('disposal-why').fill('abc'); await p.getByTestId('disposal-why-go').click();
    await expect(p.getByTestId('disposal-why-error')).toContainText(ic('reason5'));
    await p.getByTestId('disposal-why').fill('Kept for the next lot'); await p.getByTestId('disposal-why-go').click();
    await expect(p.getByTestId('disposal-object')).toHaveAttribute('data-status', 'CANCELLED');
    expect(rows('SELECT entry_status AS s FROM inv_scrap_entries WHERE id = ?', g.held)[0].s).toBe('HELD');
    // the seeded write-off is decided by another store manager than the one who raised it: a refusal says why first
    const d = await open(browser, info, g.c, 'STOREMGR', g.U('sm2'), `/inv/scrap?id=${g.disp}`);
    const acts = sent(d.page, /\/workflow\/tasks/);
    await d.page.getByTestId('disposal-reject').click();
    await expect(d.page.getByTestId('disposal-error')).toContainText(ic('reason5'));
    expect(acts).toEqual([]);
    await d.page.getByTestId('disposal-approve').click();
    await expect(d.page.getByTestId('disposal-note')).toBeVisible();
    // the expiry: the filter kept in the address
    await p.goto('/inv/scrap?tab=expiry');
    await expect(p.getByTestId('expiry-asof')).toContainText(READ);
    await p.getByTestId('expiry-all').check();
    await expect.poll(() => param(p, 'all')).toBe('1');
    await p.reload();
    await expect(p.getByTestId('expiry-all')).toBeChecked();
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/scrap', 'inv.scrap_disposal.view');
    expect(errors).toEqual([]);
  });
});
