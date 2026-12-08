import { DatabaseSync } from 'node:sqlite';
import { test, expect } from '@playwright/test';
import { api, everySize, open, watch } from './cls-page-helpers.js';
import { assetSeed } from './w06-pages-seed.js';
import inv from '../src/shared/i18n/locales/en/inv.js';

// Parts 16.07 (reorder parameters and suggestions, ageing, labels), 16.08 (returnable site assets: dashboard, movements, issue and return, hire and recoveries) and 16.09 (small assets and the scan screen)
// through the routes of W07 (M-INV). Development-header mode (port 3100). The CLS checks of P471 Reorder Parameters, P472 Reorder Suggestions, P473 Stock Ageing and Non-moving, P474 Print Labels, P475
// Formwork and Scaffolding, P476 Returnable Asset Movements, P477 Issue or Return Assets, P478 Hire Charges and Recoveries, P479 Small Asset Register and P480 Issue or Return by QR: every form's problems said
// before anything is sent and linked to the field, a lost connection said with the values kept, a record made once, reasons asked on the page, a decision that says why, lists and reports kept in the address
// and on Back, quantity and value conserved (a returnable asset's positions add up before and after a return; a return's split is the quantity; the rows add up to the server's totals), a role that may not
// open the page, and three sizes.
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
const held = (c, item) => rows('SELECT SUM(qty) AS q FROM rta_positions WHERE company_id = ? AND item_id = ? AND deleted_at IS NULL', c, item)[0].q;
/** A reason asked on the page: under 5 characters is refused there, then the reason goes. */
async function why(page, testid, reason) {
  await page.getByTestId(testid).fill('abc'); await page.getByTestId(`${testid}-go`).click();
  await expect(page.getByTestId(`${testid}-error`)).toContainText(ic('reason5'));
  await page.getByTestId(testid).fill(reason); await page.getByTestId(`${testid}-go`).click();
}

test.beforeEach(async ({ browserName: _b }, info) => { test.skip(info.project.name === 'mobile', 'each scenario checks the three sizes itself'); test.setTimeout(300_000); });

test.describe('the reorder, returnable asset and small asset pages', () => {
  test.describe.configure({ mode: 'serial' });
  let g;
  test.beforeAll(async ({ request }) => { test.setTimeout(240_000); g = await assetSeed(request, `W8A${run}`); });

  test('FR-311 P471 Reorder Parameters: the store kept in the address, a change checked first and linked to its cell, a lost connection keeps it, a change made once, the decision says why, cancelling asks its reason, the list kept on Back, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'STOREMGR', g.U('sm1'), '/inv/reorder-params');
    const errors = watch(page);
    await expect(page.getByTestId('rp-pick-store')).toBeVisible();
    await page.getByTestId('rp-store').selectOption(String(g.a));
    await expect.poll(() => param(page, 'store')).toBe(String(g.a));
    await page.reload();
    await expect(page.getByTestId('rp-store')).toHaveValue(String(g.a));
    await expect(page.getByTestId('rp-table')).toBeVisible();
    await expect(page.getByTestId('rp-below')).toContainText('1');
    await expect(page.getByTestId('rp-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('reorder-params'), 'p471-list', { selector: TARGETS });
    await page.getByTestId('rp-export').click();
    await expect(page.getByTestId('rp-page-note')).toContainText(inv['cls.fileReady']);
    // a change: problems said before anything is sent, linked to the cell
    await page.getByTestId('rp-edit').click();
    await expect(page.getByTestId('rp-editor')).toBeVisible();
    const posts = sent(page, /\/api\/v1\/inv\/reorder-changes/);
    await page.getByTestId('rp-add').click();
    await page.getByTestId('rp-item-1').selectOption(String(g.cement));
    await page.getByTestId('rp-minQty-0').fill('-1'); await page.getByTestId('rp-leadDays-0').fill('400');
    await page.getByTestId('rp-send').click();
    await expect(page.getByTestId('rp-error')).toContainText(ic('itemTwice'));
    await expect(page.getByTestId('rp-error')).toContainText(ic('qtyZero'));
    await expect(page.getByTestId('rp-error')).toContainText(ic('leadDays'));
    expect(posts).toEqual([]);
    await page.getByTestId('rp-error').getByRole('link').first().click();
    await expect(page.locator('#rp-minQty-0-i')).toBeFocused();
    await page.getByTestId('rp-remove-1').click();
    await page.getByTestId('rp-minQty-0').fill('15'); await page.getByTestId('rp-leadDays-0').fill('4'); await page.getByTestId('rp-reason').fill('Slab cycle levels P471');
    await everySize(page, page.getByTestId('rp-editor'), 'p471-form', { selector: TARGETS });
    // the connection drops: said, values kept
    await page.route('**/api/v1/inv/reorder-changes', (rt) => rt.abort());
    await page.getByTestId('rp-send').click();
    await expect(page.getByTestId('rp-error')).toContainText(OFFLINE);
    await expect(page.getByTestId('rp-minQty-0')).toHaveValue('15');
    await expect(page.getByTestId('rp-reason')).toHaveValue('Slab cycle levels P471');
    await page.unroute('**/api/v1/inv/reorder-changes');
    // saved but not sent: said, and trying again only sends it
    await page.route('**/api/v1/inv/reorder-changes/*/submit', (rt) => rt.abort());
    await page.getByTestId('rp-send').click();
    await expect(page.getByTestId('rp-made')).toBeVisible();
    await page.unroute('**/api/v1/inv/reorder-changes/*/submit');
    await page.getByTestId('rp-send').click();
    await expect(page.getByTestId('rchange-object')).toHaveAttribute('data-status', 'SUBMITTED');
    expect(rows("SELECT id FROM inv_reorder_changes WHERE company_id = ? AND reason = 'Slab cycle levels P471'", g.c).length).toBe(1);
    await expect(page.getByTestId('rchange-asof')).toContainText(READ);
    const url = page.url().replace(/^https?:\/\/[^/]+/, '');
    // the other store manager decides: a refusal says why first
    const m = await open(browser, info, g.c, 'STOREMGR', g.U('sm2'), url);
    const acts = sent(m.page, /\/workflow\/tasks/);
    await m.page.getByTestId('rchange-reject').click();
    await expect(m.page.getByTestId('rchange-error')).toContainText(ic('reason5'));
    expect(acts).toEqual([]);
    await m.page.getByTestId('rchange-approve').click();
    await expect(m.page.getByTestId('rchange-note')).toBeVisible();
    await everySize(m.page, m.page.getByTestId('reorder-params'), 'p471-object', { selector: TARGETS });
    // cancelling the draft asks its reason on the page; the list keeps its search on Back
    await page.goto('/inv/reorder-params');
    await keptOnBack(page, 'inv.reorder_changes', g.draftChangeNo, g.draftChange);
    await page.goto(`/inv/reorder-params?id=${g.draftChange}`);
    await page.getByTestId('rchange-cancel').click();
    await why(page, 'rchange-why', 'Monsoon levels not needed now');
    await expect(page.getByTestId('rchange-object')).toHaveAttribute('data-status', 'CANCELLED');
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/reorder-params', 'inv.reorder.view');
    expect(errors).toEqual([]);
  });

  test('FR-312 P472 Reorder Suggestions: the status kept in the address, named with the read time, nothing chosen said first, a lost connection said, a request made once, a dismissal asks its reason, the file said ready, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'STOREMGR', g.U('sm1'), '/inv/reorder-suggestions');
    const errors = watch(page);
    await expect(page.getByTestId('rs-asof')).toContainText(READ);
    const posts = sent(page, /\/reorder-suggestions\/convert/);
    await page.getByTestId('rs-convert').click();
    await expect(page.getByTestId('rs-error')).toContainText(ic('pickSuggestion'));
    expect(posts).toEqual([]);
    await page.route('**/api/v1/inv/reorder-suggestions/run', (rt) => rt.abort());
    await page.getByTestId('rs-run').click();
    await expect(page.getByTestId('rs-error')).toContainText(OFFLINE);
    await page.unroute('**/api/v1/inv/reorder-suggestions/run');
    await page.getByTestId('rs-run').click();
    await expect(page.getByTestId('rs-note')).toBeVisible();
    await expect(page.getByTestId('rs-table')).toBeVisible();
    const [s] = rows("SELECT id FROM inv_reorder_suggestions WHERE company_id = ? AND status = 'OPEN' AND deleted_at IS NULL", g.c);
    await expect(page.getByTestId(`rs-row-${s.id}`)).toBeVisible();
    await everySize(page, page.getByTestId('reorder-suggestions'), 'p472-report', { selector: TARGETS });
    // a dismissal asks its reason on the page (a short one is refused there)
    await page.getByTestId(`rs-dismiss-${s.id}`).click();
    await page.getByTestId('rs-why').fill('no'); await page.getByTestId('rs-why-go').click();
    await expect(page.getByTestId('rs-why-error')).toContainText(ic('reason5'));
    // turned into a request once, however often it is pressed
    await page.getByTestId(`rs-pick-${s.id}`).check();
    await page.getByTestId('rs-convert').dblclick();
    await expect(page.getByTestId('rs-note')).toContainText(inv['rs.converted']);
    expect(posts.length).toBe(1);
    await page.getByTestId('rs-status').selectOption('');
    await expect.poll(() => param(page, 'status')).toBe('ALL');
    await page.reload();
    await expect(page.getByTestId('rs-status')).toHaveValue('');
    await expect(page.getByTestId(`rs-mr-${s.id}`)).toBeVisible();
    await page.getByTestId('rs-export').click();
    await expect(page.getByTestId('rs-note')).toContainText(inv['cls.fileReady']);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/reorder-suggestions', 'inv.reorder.view');
    expect(errors).toEqual([]);
  });

  test('FR-313 P473 Stock Ageing: the tab, store and class kept in the address and on Back, named with the read time, the rows adding up to the bucket totals, the file said ready, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'STOREMGR', g.U('sm1'), '/inv/ageing');
    const errors = watch(page);
    await expect(page.getByTestId('ageing-asof')).toContainText(READ);
    await page.getByTestId('ageing-store').selectOption(String(g.a));
    await expect.poll(() => param(page, 'store')).toBe(String(g.a));
    await expect(page.getByTestId('ageing-scope')).toContainText(g.aCode);
    await page.reload();
    await expect(page.getByTestId('ageing-store')).toHaveValue(String(g.a));
    await expect(page.getByTestId('ageing-table')).toBeVisible();
    await expect(page.getByTestId('ageing-off')).toHaveCount(0);
    // the rows say what the stock ledger holds for the store (30 bags of cement left)
    await expect(page.getByTestId('ageing-table')).toContainText('30');
    await page.getByTestId('ageing-export').click();
    await expect(page.getByTestId('ageing-note')).toContainText(inv['cls.fileReady']);
    await everySize(page, page.getByTestId('ageing'), 'p473-report', { selector: TARGETS });
    await page.getByTestId('ageing-tab-redeploy').click();
    await expect.poll(() => param(page, 'tab')).toBe('redeploy');
    await expect(page.getByTestId('ageing-tab-redeploy')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('redeploy-empty').or(page.getByTestId('redeploy-table'))).toBeVisible();
    await page.goBack();
    await expect(page.getByTestId('ageing-tab-ageing')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('ageing-store')).toHaveValue(String(g.a));
    await page.getByTestId('ageing-class').selectOption('NON_MOVING');
    await expect.poll(() => param(page, 'class')).toBe('NON_MOVING');
    await expect(page.getByTestId('ageing-empty')).toBeVisible();
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/ageing', 'inv.ageing.view');
    expect(errors).toEqual([]);
  });

  test('FR-314 P474 Print Labels: nothing chosen and the copies said first and linked to the field, the kind kept in the address, a lost connection keeps the choice, labels made once, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SK', g.U('sk'), '/inv/labels');
    const errors = watch(page);
    const posts = sent(page, /\/api\/v1\/inv\/labels/);
    await page.getByTestId('lb-copies').fill('0');
    await page.getByTestId('lb-make').click();
    await expect(page.getByTestId('lb-error')).toContainText(ic('pickLabel'));
    await expect(page.getByTestId('lb-error')).toContainText(ic('copies'));
    expect(posts).toEqual([]);
    await page.getByTestId('lb-error').getByRole('link').last().click();
    await expect(page.locator('#lb-copies-i')).toBeFocused();
    await page.getByTestId('lb-search').fill(`${g.T}-CEM`);
    await page.getByTestId('lb-pick-0').check(); await page.getByTestId('lb-copies').fill('2');
    await everySize(page, page.getByTestId('labels'), 'p474-form', { selector: TARGETS });
    await page.route('**/api/v1/inv/labels', (rt) => rt.abort());
    await page.getByTestId('lb-make').click();
    await expect(page.getByTestId('lb-error')).toContainText(OFFLINE);
    await expect(page.getByTestId('lb-pick-0')).toBeChecked();
    await expect(page.getByTestId('lb-copies')).toHaveValue('2');
    await page.unroute('**/api/v1/inv/labels');
    const made = sent(page, /\/api\/v1\/inv\/labels$/);
    await page.getByTestId('lb-make').dblclick();
    await expect(page.getByTestId('lb-sheet')).toBeVisible();
    await expect(page.getByTestId('lb-card-0-1')).toBeVisible();
    await expect(page.getByTestId('lb-note')).toContainText('2');
    expect(made.length).toBe(1);
    await page.getByTestId('lb-type').selectOption('BIN');
    await expect.poll(() => param(page, 'type')).toBe('BIN');
    await page.getByTestId('lb-store').selectOption(String(g.a));
    await expect.poll(() => param(page, 'store')).toBe(String(g.a));
    await page.reload();
    await expect(page.getByTestId('lb-type')).toHaveValue('BIN');
    await expect(page.getByTestId('lb-store')).toHaveValue(String(g.a));
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/labels', 'inv.label.print');
    expect(errors).toEqual([]);
  });

  test('FR-315 P475 Formwork and Scaffolding: named with the read time, every item conserved across its locations, the tab kept in the address, a catalogue entry checked first and linked to the field, a lost connection keeps it, added once, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'STOREMGR', g.U('sm1'), '/inv/rta');
    const errors = watch(page);
    await expect(page.getByTestId('rta-asof')).toContainText(READ);
    await expect(page.getByTestId('rta-table')).toBeVisible();
    await expect(page.getByTestId('rta-off')).toHaveCount(0);
    await expect(page.getByTestId('rta-kpi-overdue')).toContainText('40');
    await expect(page.getByTestId(`rta-row-${g.plate}`)).toContainText('300');
    await expect(page.getByTestId('rta-recon-status')).toBeVisible();
    await everySize(page, page.getByTestId('rta-dashboard'), 'p475-report', { selector: TARGETS });
    await page.getByTestId('rta-tab-catalogue').click();
    await expect.poll(() => param(page, 'tab')).toBe('catalogue');
    await expect(page.getByTestId('rta-tab-catalogue')).toHaveAttribute('aria-current', 'page');
    const posts = sent(page, /\/api\/v1\/inv\/rta\/catalogue/);
    await page.getByTestId('rta-asset-weight').fill('-2');
    await page.getByTestId('rta-asset-add').click();
    await expect(page.getByTestId('rta-asset-error')).toContainText(ic('item'));
    await expect(page.getByTestId('rta-asset-error')).toContainText(ic('money'));
    await expect(page.getByTestId('rta-asset-error')).toContainText(ic('qtyZero'));
    expect(posts).toEqual([]);
    await page.getByTestId('rta-asset-error').getByRole('link').first().click();
    await expect(page.locator('#rta-asset-item-i')).toBeFocused();
    await page.getByTestId('rta-asset-item').selectOption(String(g.pipe));
    await page.getByTestId('rta-asset-weight').fill('4.5'); await page.getByTestId('rta-asset-rate').fill('1.50'); await page.getByTestId('rta-asset-repl').fill('800'); await page.getByTestId('rta-asset-life').fill('48');
    await everySize(page, page.getByTestId('rta-catalogue'), 'p475-form', { selector: TARGETS });
    await page.route('**/api/v1/inv/rta/catalogue', (rt) => (rt.request().method() === 'POST' ? rt.abort() : rt.continue()));
    await page.getByTestId('rta-asset-add').click();
    await expect(page.getByTestId('rta-asset-error')).toContainText(OFFLINE);
    await expect(page.getByTestId('rta-asset-repl')).toHaveValue('800');
    await page.unroute('**/api/v1/inv/rta/catalogue');
    await page.getByTestId('rta-asset-add').dblclick();
    await expect(page.getByTestId('rta-asset-note')).toBeVisible();
    await expect(page.getByTestId(`rta-asset-${g.pipe}`)).toBeVisible();
    expect(rows('SELECT id FROM rta_assets WHERE company_id = ? AND item_id = ? AND deleted_at IS NULL', g.c, g.pipe).length).toBe(1);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/rta', 'inv.movement.view');
    expect(errors).toEqual([]);
  });

  test('FR-316 P476 Returnable Asset Movements: the list kept on Back, the split adds up to the quantity, the decision says why, the positions conserved by the return, withdrawing asks its reason, the print said ready, denied to BD', async ({ browser, request }, info) => {
    const { page } = await open(browser, info, g.c, 'SK', g.U('sk'), '/inv/rta-movements');
    const errors = watch(page);
    await keptOnBack(page, 'inv.rta_movements', g.retNo, g.ret);
    await everySize(page, page.getByTestId('rta-movements'), 'p476-list', { selector: TARGETS });
    const before = held(g.c, g.plate);
    const m = await open(browser, info, g.c, 'STOREMGR', g.U('sm1'), `/inv/rta-movements?id=${g.ret}`);
    await expect(m.page.getByTestId('rtam-asof')).toContainText(READ);
    await expect(m.page.getByTestId('rtam-split')).toContainText(inv['ra.splitOk']);
    await expect(m.page.getByTestId('rtam-split-off')).toHaveCount(0);
    const acts = sent(m.page, /\/workflow\/tasks/);
    await m.page.getByTestId('rtam-reject').click();
    await expect(m.page.getByTestId('rtam-error')).toContainText(ic('reason5'));
    expect(acts).toEqual([]);
    await everySize(m.page, m.page.getByTestId('rta-movements'), 'p476-object', { selector: TARGETS });
    await m.page.getByTestId('rtam-approve').click();
    await expect(m.page.getByTestId('rtam-note')).toBeVisible();
    await m.page.reload();
    await expect(m.page.getByTestId('rtam-object')).toHaveAttribute('data-status', /APPROVED|POSTED/);
    // the return moves 20 from the subcontractor back (15 to the store, 5 to repair): nothing is made or lost
    expect(held(g.c, g.plate)).toBe(before);
    // a movement sent and withdrawn: the reason asked on the page
    const x = await api(request, g.c, 'SK', g.U('sk'), 'post', '/inv/rta/movements', { type: 'TRANSFER', itemId: g.plate, fromStoreId: g.a, toStoreId: g.b, qty: 5, movementDate: iso(0) });
    await api(request, g.c, 'SK', g.U('sk'), 'post', `/inv/rta/movements/${x.id}/submit`, {});
    await page.goto(`/inv/rta-movements?id=${x.id}`);
    await page.getByTestId('rtam-print').click();
    await expect(page.getByTestId('rtam-note')).toContainText(inv['cls.fileReady']);
    await page.getByTestId('rtam-withdraw').click();
    await why(page, 'rtam-why', 'Sent to the wrong store');
    await expect(page.getByTestId('rtam-object')).not.toHaveAttribute('data-status', 'SUBMITTED');
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/rta-movements', 'inv.movement.view');
    expect(errors).toEqual([]);
  });

  test('FR-317 P477 Issue or Return Assets: problems said before sending and linked to the field, a return day before the movement refused, a lost connection keeps the values, a movement made once, a return above what is held refused, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SK', g.U('sk'), '/inv/rta-issue');
    const errors = watch(page);
    const posts = sent(page, /\/api\/v1\/inv\/rta\/movements/);
    await page.getByTestId('ri-send').click();
    for (const k of ['item', 'store', 'frontOrParty', 'project', 'expectedReturn', 'qtyAbove']) await expect(page.getByTestId('ri-error')).toContainText(ic(k));
    expect(posts).toEqual([]);
    await page.getByTestId('ri-error').getByRole('link').first().click();
    await expect(page.locator('#ri-item-i')).toBeFocused();
    await page.getByTestId('ri-item').selectOption(String(g.plate)); await page.getByTestId('ri-from').selectOption(String(g.a)); await page.getByTestId('ri-qty').fill('10');
    await page.getByTestId('ri-front').fill('Tower R core P477'); await page.getByTestId('ri-project').selectOption(String(g.pid)); await page.getByTestId('ri-expected').fill(iso(-3));
    await page.getByTestId('ri-send').click();
    await expect(page.getByTestId('ri-error')).toContainText(ic('expectedBefore'));
    expect(posts).toEqual([]);
    await page.getByTestId('ri-expected').fill(iso(7));
    await everySize(page, page.getByTestId('rta-issue'), 'p477-form', { selector: TARGETS });
    await page.route('**/api/v1/inv/rta/movements', (rt) => rt.abort());
    await page.getByTestId('ri-send').click();
    await expect(page.getByTestId('ri-error')).toContainText(OFFLINE);
    await expect(page.getByTestId('ri-front')).toHaveValue('Tower R core P477');
    await expect(page.getByTestId('ri-qty')).toHaveValue('10');
    await page.unroute('**/api/v1/inv/rta/movements');
    await page.route('**/api/v1/inv/rta/movements/*/submit', (rt) => rt.abort());
    await page.getByTestId('ri-send').click();
    await expect(page.getByTestId('ri-made')).toBeVisible();
    await page.unroute('**/api/v1/inv/rta/movements/*/submit');
    await page.getByTestId('ri-send').click();
    await expect(page.getByTestId('rtam-object')).toHaveAttribute('data-status', 'SUBMITTED');
    expect(rows("SELECT id FROM rta_movements WHERE company_id = ? AND work_front = 'Tower R core P477'", g.c).length).toBe(1);
    // a return of more than is held there is refused before it is sent
    await page.goto('/inv/rta-issue');
    await page.getByTestId('ri-type').selectOption('RETURN'); await page.getByTestId('ri-item').selectOption(String(g.plate));
    await page.getByTestId('ri-holding').selectOption({ index: 1 }); await page.getByTestId('ri-to').selectOption(String(g.a)); await page.getByTestId('ri-good').fill('500');
    await expect(page.getByTestId('ri-split')).toContainText('500');
    const back = sent(page, /\/api\/v1\/inv\/rta\/movements/);
    await page.getByTestId('ri-send').click();
    await expect(page.getByTestId('ri-error')).toContainText(ic('holdOnly'));
    expect(back).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/rta-issue', 'inv.movement.create');
    expect(errors).toEqual([]);
  });

  test('FR-318 P478 Hire Charges and Recoveries: the tab and kind kept in the address, named with the read time, the rows adding up to the totals, a bill checked first and linked to its cell, the file said ready, denied to the storekeeper', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'STOREMGR', g.U('sm1'), '/inv/rta-hire');
    const errors = watch(page);
    await expect(page.getByTestId('hire-asof')).toContainText(READ);
    await expect(page.getByTestId('hire-table')).toBeVisible();
    await expect(page.getByTestId('hire-off')).toHaveCount(0);
    await page.getByTestId('hire-kind').selectOption('HIRE_IN');
    await expect.poll(() => param(page, 'kind')).toBe('HIRE_IN');
    await page.reload();
    await expect(page.getByTestId('hire-kind')).toHaveValue('HIRE_IN');
    await expect(page.getByTestId('hire-off')).toHaveCount(0);
    await page.getByTestId('hire-export').click();
    await expect(page.getByTestId('hire-note')).toContainText(inv['cls.fileReady']);
    await everySize(page, page.getByTestId('rta-hire-page'), 'p478-report', { selector: TARGETS });
    await page.getByTestId('rta-hire-tab-recoveries').click();
    await expect.poll(() => param(page, 'tab')).toBe('recoveries');
    await expect(page.getByTestId('rta-hire-tab-recoveries')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('rec-empty').or(page.getByTestId('rec-table'))).toBeVisible();
    await expect(page.getByTestId('rec-off')).toHaveCount(0);
    // procurement checks the vendor's bill
    const [h] = rows("SELECT id FROM rta_hire_periods WHERE company_id = ? AND kind = 'HIRE_IN' AND deleted_at IS NULL", g.c);
    const p = await open(browser, info, g.c, 'PROCMGR', g.U('pr'), '/inv/rta-hire?kind=HIRE_IN');
    const posts = sent(p.page, /\/rta\/hire\/\d+\/bill/);
    await p.page.getByTestId(`hire-verify-${h.id}`).click();
    await expect(p.page.getByTestId('hire-error')).toContainText(ic('billNo'));
    await expect(p.page.getByTestId('hire-error')).toContainText(ic('money'));
    expect(posts).toEqual([]);
    await p.page.getByTestId('hire-error').getByRole('link').first().click();
    await expect(p.page.locator(`#hire-billno-${h.id}-i`)).toBeFocused();
    await p.page.getByTestId(`hire-billno-${h.id}`).fill('RENT/77'); await p.page.getByTestId(`hire-billamt-${h.id}`).fill('2500');
    await p.page.route('**/api/v1/inv/rta/hire/*/bill', (rt) => rt.abort());
    await p.page.getByTestId(`hire-verify-${h.id}`).click();
    await expect(p.page.getByTestId('hire-error')).toContainText(OFFLINE);
    await expect(p.page.getByTestId(`hire-billno-${h.id}`)).toHaveValue('RENT/77');
    await p.page.unroute('**/api/v1/inv/rta/hire/*/bill');
    await p.page.getByTestId(`hire-verify-${h.id}`).click();
    await expect(p.page.getByTestId('hire-note')).toBeVisible();
    await expect(p.page.getByTestId(`hire-bill-${h.id}`)).toContainText('RENT/77');
    await denied(browser, info, g.c, 'SK', g.U('sk'), '/inv/rta-hire', 'inv.rta_hire.view');
    expect(errors).toEqual([]);
  });

  test('FR-319 P479 Small Asset Register: the list kept on Back, a new asset checked first and linked to the field, a lost connection keeps it, an asset made once, an action checked first, the decision says why, cancelling asks its reason, the tab kept in the address, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SK', g.U('sk'), '/inv/small-assets');
    const errors = watch(page);
    await keptOnBack(page, 'inv.small_assets', g.hammerTag, g.hammer);
    await everySize(page, page.getByTestId('small-assets'), 'p479-list', { selector: TARGETS });
    await page.getByTestId('asset-add').click();
    const posts = sent(page, /\/api\/v1\/inv\/small-assets$/);
    await page.getByTestId('asset-cal-required').check();
    await page.getByTestId('asset-value').fill('1.234');
    await page.getByTestId('asset-create').click();
    for (const k of ['item', 'store', 'money', 'calDue']) await expect(page.getByTestId('asset-new-error')).toContainText(ic(k));
    expect(posts).toEqual([]);
    await page.getByTestId('asset-new-error').getByRole('link').first().click();
    await expect(page.locator('#asset-item-i')).toBeFocused();
    await page.getByTestId('asset-cal-required').uncheck();
    await page.getByTestId('asset-item').selectOption(String(g.drill)); await page.getByTestId('asset-store').selectOption(String(g.a)); await page.getByTestId('asset-serial').fill('RH-200'); await page.getByTestId('asset-value').fill('8000');
    await everySize(page, page.getByTestId('asset-new'), 'p479-form', { selector: TARGETS });
    await page.route('**/api/v1/inv/small-assets', (rt) => (rt.request().method() === 'POST' ? rt.abort() : rt.continue()));
    await page.getByTestId('asset-create').click();
    await expect(page.getByTestId('asset-new-error')).toContainText(OFFLINE);
    await expect(page.getByTestId('asset-serial')).toHaveValue('RH-200');
    await page.unroute('**/api/v1/inv/small-assets');
    await page.getByTestId('asset-create').dblclick();
    await expect(page.getByTestId('asset-object')).toHaveAttribute('data-status', 'DRAFT');
    expect(rows("SELECT id FROM ast_small_assets WHERE company_id = ? AND serial_no = 'RH-200'", g.c).length).toBe(1);
    await expect(page.getByTestId('asset-asof')).toContainText(READ);
    await page.getByTestId('asset-submit').click();
    await expect(page.getByTestId('asset-object')).toHaveAttribute('data-status', 'SUBMITTED');
    const url = page.url().replace(/^https?:\/\/[^/]+/, '');
    const m = await open(browser, info, g.c, 'STOREMGR', g.U('sm2'), url);
    const acts = sent(m.page, /\/workflow\/tasks/);
    await m.page.getByTestId('asset-reject').click();
    await expect(m.page.getByTestId('asset-error')).toContainText(ic('reason5'));
    expect(acts).toEqual([]);
    await m.page.getByTestId('asset-approve').click();
    await expect(m.page.getByTestId('asset-note')).toBeVisible();
    // the calibration of the auto level: checked first, then recorded
    await page.goto(`/inv/small-assets?id=${g.auto}`);
    await expect(page.getByTestId('asset-cal-overdue')).toBeVisible();
    await page.getByTestId('asset-act-issue').click();
    const issues = sent(page, /\/small-assets\/\d+\/issue/);
    await page.getByTestId('af-go').click();
    await expect(page.getByTestId('asset-error')).toContainText(ic('custodian'));
    expect(issues).toEqual([]);
    await page.getByTestId('asset-act-calibrate').click();
    await page.getByTestId('af-certificateNo').fill('C'); await page.getByTestId('af-go').click();
    await expect(page.getByTestId('asset-error')).toContainText(ic('certificate'));
    await expect(page.getByTestId('asset-error')).toContainText(ic('date'));
    await page.getByTestId('af-certificateNo').fill('CAL/2026/91'); await page.getByTestId('af-lab').fill('NABL lab'); await page.getByTestId('af-dueDate').fill(iso(300));
    await everySize(page, page.getByTestId('asset-object'), 'p479-object', { selector: TARGETS });
    await page.getByTestId('af-go').click();
    await expect(page.getByTestId('asset-note')).toContainText(inv['at.calibrated']);
    await expect(page.getByTestId('asset-cal-overdue')).toHaveCount(0);
    // cancelling the draft asks its reason on the page
    await page.goto(`/inv/small-assets?id=${g.draftTool}`);
    await page.getByTestId('asset-cancel').click();
    await why(page, 'asset-why', 'Bought by mistake, going back');
    await expect(page.getByTestId('asset-object')).toHaveAttribute('data-status', 'CANCELLED');
    await page.goto('/inv/small-assets?tab=loss');
    await expect(page.getByTestId('assets-tab-loss')).toHaveAttribute('aria-current', 'page');
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/small-assets', 'inv.small_asset.view');
    expect(errors).toEqual([]);
  });

  test('FR-320 P480 Issue or Return by QR: the tag kept in the address, the person and the code checked first and linked to the field, a lost connection keeps the choice, cancelling a hand-over asks its reason, the employee confirms with their code, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SK', g.U('sk'), `/inv/asset-scan?tag=${encodeURIComponent(g.hammerTag)}`);
    const errors = watch(page);
    await expect(page.getByTestId('scan-tool')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('scan-tool')).toBeVisible();
    await expect(page.getByTestId('scan-asof')).toContainText(READ);
    const posts = sent(page, /\/small-assets\/\d+\/issue/);
    await page.getByTestId('scan-issue').click();
    await expect(page.getByTestId('scan-error')).toContainText(ic('custodian'));
    expect(posts).toEqual([]);
    await page.getByTestId('scan-error').getByRole('link').first().click();
    await expect(page.locator('#scan-who-i')).toBeFocused();
    await page.getByTestId('scan-who').selectOption(String(g.emp));
    await everySize(page, page.getByTestId('asset-scan'), 'p480-form', { selector: TARGETS });
    await page.route('**/api/v1/inv/small-assets/*/issue', (rt) => rt.abort());
    await page.getByTestId('scan-issue').click();
    await expect(page.getByTestId('scan-error')).toContainText(OFFLINE);
    await expect(page.getByTestId('scan-who')).toHaveValue(String(g.emp));
    await page.unroute('**/api/v1/inv/small-assets/*/issue');
    const once = sent(page, /\/small-assets\/\d+\/issue/);
    await page.getByTestId('scan-issue').dblclick();
    await expect(page.getByTestId('scan-note')).toBeVisible();
    await expect(page.getByTestId('scan-state')).toContainText(/waiting/i);
    expect(once.length).toBe(1);
    const acks = sent(page, /\/small-assets\/\d+\/acknowledge/);
    await page.getByTestId('scan-otp').fill('123');
    await page.getByTestId('scan-confirm').click();
    await expect(page.getByTestId('scan-error')).toContainText(ic('otp6'));
    expect(acks).toEqual([]);
    // the employee sees what waits for them and checks their code first
    const e = await open(browser, info, g.c, 'EMP', g.U('emp1'), '/inv/asset-scan');
    await expect(e.page.getByTestId(`mine-${g.hammerTag}`)).toBeVisible();
    await e.page.getByTestId(`mine-code-${g.hammerTag}`).fill('12');
    await e.page.getByTestId(`mine-confirm-${g.hammerTag}`).click();
    await expect(e.page.getByTestId('mine-error')).toContainText(ic('otp6'));
    await everySize(e.page, e.page.getByTestId('asset-scan'), 'p480-mine', { selector: TARGETS });
    // cancelling the hand-over asks its reason on the page
    await page.getByTestId('scan-cancel').click();
    await why(page, 'scan-why', 'Wrong person chosen at the gate');
    await expect(page.getByTestId('scan-note')).toContainText(inv['at.handoverCancelled']);
    await page.getByTestId('scan-clear').click();
    await expect.poll(() => param(page, 'tag')).toBe(null);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/asset-scan', 'inv.small_asset.acknowledge');
    expect(errors).toEqual([]);
  });
});
