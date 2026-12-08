import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test, expect } from '@playwright/test';
import { everySize, open, sql, watch } from './cls-page-helpers.js';
import { inwardSeed } from './w06-pages-seed.js';
import inv from '../src/shared/i18n/locales/en/inv.js';

// Parts 16.02 (gate entry, exit, register, returnable passes, pass request), 16.03 (create GRN, goods receipts, returns to vendor) and 16.04 (issue material, material issues) through the routes of
// W07 (M-INV). Development-header mode (port 3100). The CLS checks of P451 Gate Entry, P452 Gate Exit Verification, P453 Gate Register, P454 Returnable Gate Passes, P455 Gate Pass Request, P456 Create
// GRN, P457 Goods Receipts, P458 Returns to Vendor, P459 Issue Material and P460 Material Issues: every form's problems said before anything is sent and linked to the field, a lost connection said with
// the values kept, a record made once, reasons asked on the page, a decision that says why, lists kept in the address and on Back, quantities conserved (received = accepted + rejected, issued = posted),
// a role that may not open the page, and three sizes.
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
const otpHash = (id, otp) => createHash('sha256').update(`${id}:${otp}`).digest('hex');

test.beforeEach(async ({ browserName: _b }, info) => { test.skip(info.project.name === 'mobile', 'each scenario checks the three sizes itself'); test.setTimeout(300_000); });

test.describe('the gate, receipt and issue pages', () => {
  test.describe.configure({ mode: 'serial' });
  let g;
  test.beforeAll(async ({ request }) => { test.setTimeout(240_000); g = await inwardSeed(request, `W8I${run}`); });

  test('FR-291 P451 Gate Entry: problems said before sending and linked to the field, a lost connection keeps the values, an entry made once, the decision says why, a weighment checked, cancel asks its reason, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SK', g.U('sk'), '/inv/gate-entry');
    const errors = watch(page);
    await expect(page.getByTestId('gate-entry-new')).toBeVisible();
    await everySize(page, page.getByTestId('gate-entry-new'), 'p451-form', { selector: TARGETS });
    // nothing typed: said, nothing sent, the link moves to the field
    const posts = sent(page, /\/api\/v1\/inv\/inward/);
    await page.getByTestId('ge-save').click();
    for (const k of ['site', 'vehicle', 'driver', 'material']) await expect(page.getByTestId('ge-error')).toContainText(ic(k));
    expect(posts).toEqual([]);
    await page.getByTestId('ge-error').getByRole('link').first().click();
    await expect(page.locator('#ge-site-i')).toBeFocused();
    await page.getByTestId('ge-site').selectOption({ index: 1 });
    await page.getByTestId('ge-vehicle').fill('gj 01 zz 7777'); await expect(page.getByTestId('ge-vehicle')).toHaveValue('GJ 01 ZZ 7777');
    await page.getByTestId('ge-driver').fill('Unknown driver'); await page.getByTestId('ge-phone').fill('98765');
    await page.getByTestId('ge-material').fill('Sand, unannounced load');
    await page.getByTestId('ge-save').click();
    await expect(page.getByTestId('ge-error')).toContainText(ic('phone'));
    expect(posts).toEqual([]);
    await page.getByTestId('ge-phone').fill('9876543210');
    await expect(page.getByTestId('ge-flags')).toBeVisible();
    // the connection drops while sending: said, every value kept
    await page.route('**/api/v1/inv/inward', (rt) => rt.abort());
    await page.getByTestId('ge-save').click();
    await expect(page.getByTestId('ge-error')).toContainText(OFFLINE);
    await expect(page.getByTestId('ge-vehicle')).toHaveValue('GJ 01 ZZ 7777');
    await expect(page.getByTestId('ge-material')).toHaveValue('Sand, unannounced load');
    await page.unroute('**/api/v1/inv/inward');
    // made, but the photo did not go: said, and trying again does not make a second entry
    await page.getByTestId('ge-photo-vehicle').setInputFiles({ name: 'truck.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') });
    await page.route('**/api/v1/core/files**', (rt) => rt.abort());
    await page.getByTestId('ge-save').click();
    await expect(page.getByTestId('ge-made')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('ge-error')).toContainText(/GIN\//);
    await page.unroute('**/api/v1/core/files**');
    // trying again (the document service still refuses photos for a gate entry) keeps the one entry made
    await page.getByTestId('ge-save').click();
    await expect(page.getByTestId('ge-error')).toContainText(/GIN\//);
    await expect(page.getByTestId('ge-made')).toBeVisible();
    const made = rows("SELECT id FROM inv_gate_inward WHERE company_id = ? AND REPLACE(vehicle_no, ' ', '') = 'GJ01ZZ7777'", g.c);
    expect(made.length).toBe(1);
    await page.goto(`/inv/gate-entry?id=${made[0].id}`);
    await page.getByTestId('ge-submit').click();
    await expect(page.getByTestId('ge-object')).toHaveAttribute('data-status', 'SUBMITTED');
    const id = Number(param(page, 'id'));
    await expect(page.getByTestId('ge-asof')).toContainText(READ);
    // the store manager decides: a refusal says why first
    const m = await open(browser, info, g.c, 'STOREMGR', g.U('sm1'), `/inv/gate-entry?id=${id}`);
    await expect(m.page.getByTestId('ge-decide')).toBeVisible();
    const acts = sent(m.page, /\/workflow\/tasks/);
    await m.page.getByTestId('ge-reject').click();
    await expect(m.page.getByTestId('ge-error')).toContainText(ic('reason5'));
    expect(acts).toEqual([]);
    await m.page.getByTestId('ge-approve').click();
    await expect(m.page.getByTestId('ge-note')).toBeVisible();
    await m.context.close();
    await page.reload();
    await expect(page.getByTestId('ge-object')).toHaveAttribute('data-status', 'AT_GATE');
    await everySize(page, page.getByTestId('gate-entry'), 'p451-object', { selector: TARGETS });
    // the weighbridge: checked first
    const weighs = sent(page, /\/weighment/);
    await page.getByTestId('ge-weigh-save').click();
    await expect(page.getByTestId('ge-error')).toContainText(ic('grossOrTare'));
    await page.getByTestId('ge-gross').fill('28000'); await page.getByTestId('ge-tare').fill('28000');
    await page.getByTestId('ge-weigh-save').click();
    await expect(page.getByTestId('ge-error')).toContainText(ic('tareBelowGross'));
    expect(weighs).toEqual([]);
    await page.getByTestId('ge-tare').fill('');
    await page.getByTestId('ge-weigh-save').click();
    await expect(page.getByTestId('ge-note')).toContainText(inv['g.weighed']);
    // cancelling asks its reason on the page
    await page.getByTestId('ge-cancel').click();
    await page.getByTestId('ge-why').fill('abc'); await page.getByTestId('ge-why-go').click();
    await expect(page.getByTestId('ge-why-error')).toContainText(ic('reason5'));
    await page.getByTestId('ge-why').fill('Driver turned back at the gate'); await page.getByTestId('ge-why-go').click();
    await expect(page.getByTestId('ge-object')).toHaveAttribute('data-status', 'CANCELLED');
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/gate-entry', 'inv.inward');
    expect(errors).toEqual([]);
  });

  test('FR-292 P452 Gate Exit Verification: the code checked first, a refusal keeps the code, a pass opens the gate once, a vehicle let out once, read time, denied to the storekeeper', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'STOREMGR', g.U('sm1'), '/inv/gate-exit');
    const errors = watch(page);
    await expect(page.getByTestId('gx-ready')).toContainText('KA01CD5678');
    await expect(page.getByTestId('gx-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('gate-exit'), 'p452-exit', { selector: TARGETS });
    const verifies = sent(page, /\/passes\/verify/);
    await page.getByTestId('gx-verify').click();
    await expect(page.getByTestId('gx-error')).toContainText(ic('passCode'));
    await page.getByTestId('gx-code').fill(g.qr); await page.getByTestId('gx-vehicle').fill('AB');
    await page.getByTestId('gx-verify').click();
    await expect(page.getByTestId('gx-error')).toContainText(ic('vehicle'));
    expect(verifies).toEqual([]);
    await page.getByTestId('gx-vehicle').fill('');
    await page.getByTestId('gx-code').fill('GP:NOSUCHCODE01');
    await page.getByTestId('gx-verify').click();
    await expect(page.getByTestId('gx-error')).toContainText(/must not leave/i);
    await expect(page.getByTestId('gx-code')).toHaveValue('GP:NOSUCHCODE01');
    await page.getByTestId('gx-code').fill(g.qr);
    await page.getByTestId('gx-verify').click();
    await expect(page.getByTestId('gx-ok')).toContainText(g.passNo);
    await expect(page.getByTestId('gx-ok')).toContainText('Bar bending machine');
    await page.getByTestId('gx-code').fill(g.qr);
    await page.getByTestId('gx-verify').click();
    await expect(page.getByTestId('gx-error')).toContainText(/already used/i);
    await expect(page.getByTestId('gx-ok')).toHaveCount(0);
    await page.getByTestId(`gx-leave-${g.waiting}`).click();
    await expect(page.getByTestId('gx-note')).toContainText('KA01CD5678');
    await expect(page.getByTestId('gx-none')).toBeVisible();
    await denied(browser, info, g.c, 'SK', g.U('sk'), '/inv/gate-exit', 'inv.pass.verify');
    expect(errors).toEqual([]);
  });

  test('FR-293 P453 Gate Register: figures read, the side in the address and kept on reload and Back, changing side starts afresh, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SK', g.U('sk'), '/inv/gate-register');
    const errors = watch(page);
    await expect(page.getByTestId('gr-asof')).toContainText(READ);
    await expect(page.getByTestId('gr-kpi-returnablesOut').locator('.kpi-value')).toHaveText('1');
    await expect(page.getByTestId('gr-kpi-outToday').locator('.kpi-value')).toHaveText('1');
    await everySize(page, page.getByTestId('gate-register'), 'p453-register', { selector: TARGETS });
    await page.getByTestId('gr-tab-out').click();
    await expect.poll(() => param(page, 'tab')).toBe('out');
    await expect(page.getByTestId('gr-tab-out')).toHaveAttribute('aria-selected', 'true');
    await keptOnBack(page, 'inv.gate_passes', g.passNo, g.pass);
    expect(param(page, 'tab')).toBe('out');
    await page.reload();
    await expect(page.getByTestId('gr-tab-out')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('list-inv.gate_passes').locator('.lr-search')).toHaveValue(g.passNo);
    // a figure of vehicles in opens that side, its list afresh
    await page.getByTestId('gr-kpi-inToday').click();
    await expect(page.getByTestId('gr-tab-in')).toHaveAttribute('aria-selected', 'true');
    expect(param(page, 'q')).toBeNull();
    await expect(page.getByTestId('list-inv.gate_inward').getByTestId(`row-${g.unloading}`)).toBeVisible();
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/gate-register', 'inv.inward.view');
    expect(errors).toEqual([]);
  });

  test('FR-294 P454 Returnable Gate Passes: all and overdue as tabs marked current, nothing overdue said, the search kept on Back, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SK', g.U('sk'), '/inv/gate-passes');
    const errors = watch(page);
    await expect(page.getByTestId('gp-all-toggle')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId(`row-${g.pass}`)).toBeVisible();
    await everySize(page, page.getByTestId('gate-passes'), 'p454-passes', { selector: TARGETS });
    await page.getByTestId('gp-overdue-toggle').click();
    await expect(page.getByTestId('gp-overdue-toggle')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('gate-passes')).toContainText(inv['g.overdueEmptyTitle']);
    sql('UPDATE inv_gate_passes SET expected_return = ? WHERE id = ?', iso(-2), g.pass);
    await page.reload();
    await expect(page.getByTestId(`row-${g.pass}`)).toBeVisible();
    await keptOnBack(page, 'inv.gate_passes', g.passNo, g.pass);
    expect(param(page, 'overdue')).toBe('1');
    await page.getByTestId(`row-${g.pass}`).getByRole('link').first().click();
    await expect(page.getByTestId('gp-overdue')).toContainText('2');
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/gate-passes', 'inv.pass.view');
    expect(errors).toEqual([]);
  });

  test('FR-295 P455 Gate Pass Request: the request checked first and linked to the field, a past return date and a vendor return said, a lost connection keeps the values, discarding asked, withdrawing asks its reason, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SK', g.U('sk'), '/inv/gate-pass');
    const errors = watch(page);
    await expect(page.getByTestId('gate-pass-form')).toBeVisible();
    await everySize(page, page.getByTestId('gate-pass-form'), 'p455-form', { selector: TARGETS });
    const posts = sent(page, /\/api\/v1\/inv\/passes/);
    await page.getByTestId('gp-save').click();
    for (const k of ['site', 'returnDate', 'destination', 'purpose', 'passItem', 'qtyAbove']) await expect(page.getByTestId('gp-error')).toContainText(ic(k));
    await page.getByTestId('gp-site').selectOption({ index: 1 });
    await page.getByTestId('gp-return').fill(iso(-1));
    await page.getByTestId('gp-destination').fill('Workshop, Pune'); await page.getByTestId('gp-purpose').fill('Repair of the mixer drum');
    await page.getByTestId('gp-item-0').fill('Concrete mixer'); await page.getByTestId('gp-qty-0').fill('1');
    await page.getByTestId('gp-save').click();
    await expect(page.getByTestId('gp-error')).toContainText(ic('returnPast'));
    await page.getByTestId('gp-error').getByRole('link').first().click();
    await expect(page.locator('#gp-return-i')).toBeFocused();
    await page.getByTestId('gp-type').selectOption('VENDOR_RETURN');
    await page.getByTestId('gp-save').click();
    await expect(page.getByTestId('gp-error')).toContainText(ic('vendor'));
    expect(posts).toEqual([]);
    await page.getByTestId('gp-type').selectOption('RETURNABLE');
    await page.getByTestId('gp-return').fill(iso(5));
    await page.getByTestId('gp-add-item').click();
    await page.getByTestId('gp-item-1').fill('Vibrator needle'); await page.getByTestId('gp-qty-1').fill('2');
    await page.route('**/api/v1/inv/passes', (rt) => rt.abort());
    await page.getByTestId('gp-save').click();
    await expect(page.getByTestId('gp-error')).toContainText(OFFLINE);
    await expect(page.getByTestId('gp-item-1')).toHaveValue('Vibrator needle');
    await page.unroute('**/api/v1/inv/passes');
    await page.getByTestId('gp-save').click();
    await expect(page.getByTestId('gp-object')).toHaveAttribute('data-status', 'DRAFT');
    await expect(page.getByTestId('gp-lines-total')).toHaveText('3');
    await expect(page.getByTestId('gp-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('gate-pass'), 'p455-object', { selector: TARGETS });
    // discarding is asked first: no, and it stays
    const deletes = sent(page, /\/api\/v1\/inv\/passes\/\d+$/, ['DELETE']);
    page.once('dialog', (d) => d.dismiss());
    await page.getByTestId('gp-discard').click();
    await expect(page.getByTestId('gp-object')).toBeVisible();
    expect(deletes).toEqual([]);
    await page.getByTestId('gp-submit').click();
    await expect(page.getByTestId('gp-object')).toHaveAttribute('data-status', 'SUBMITTED');
    await page.getByTestId('gp-withdraw').click();
    await page.getByTestId('gp-why').fill('no'); await page.getByTestId('gp-why-go').click();
    await expect(page.getByTestId('gp-why-error')).toContainText(ic('reason5'));
    await page.getByTestId('gp-why').fill('The mixer is needed on site this week'); await page.getByTestId('gp-why-go').click();
    await expect(page.getByTestId('gp-note')).toContainText(inv.withdrawn);
    await expect(page.getByTestId('gp-object')).not.toHaveAttribute('data-status', 'SUBMITTED');
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/gate-pass', 'inv.pass');
    expect(errors).toEqual([]);
  });

  test('FR-296 P456 Create GRN: nothing counted said, accepted above received and a future date linked to the line, the lines counted, a lost connection keeps the count, sent once, an order not found said, denied to accounts', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SK', g.U('sk'), '/inv/grn-new');
    const errors = watch(page);
    await expect(page.getByTestId('gn-source')).toContainText('MH12AB1234');
    await page.getByTestId('gn-po-q').fill('ZZZZ');
    await expect(page.getByTestId('gn-po-none')).toBeVisible();
    await everySize(page, page.getByTestId('grn-new'), 'p456-source', { selector: TARGETS });
    await page.getByTestId(`gn-pick-${g.unloading}`).click();
    await expect(page.getByTestId('gn-line-0')).toBeVisible();
    await expect(page.getByTestId('gn-counted')).toHaveText(inv['r.countedOf'].replace('{n}', '0').replace('{of}', '1'));
    const posts = sent(page, /\/api\/v1\/inv\/grns/);
    await page.getByTestId('gn-save').click();
    await expect(page.getByTestId('gn-error')).toContainText(ic('receivedSome'));
    await page.getByTestId('gn-received-0').fill('100'); await page.getByTestId('gn-accepted-0').fill('101');
    await page.getByTestId('gn-mfg-0').fill(iso(3));
    await page.getByTestId('gn-save').click();
    await expect(page.getByTestId('gn-error')).toContainText(ic('acceptedOver'));
    await expect(page.getByTestId('gn-error')).toContainText(ic('notFuture'));
    await page.getByTestId('gn-error').getByRole('link').first().click();
    await expect(page.locator('#gn-acceptedQty-0-i')).toBeFocused();
    expect(posts).toEqual([]);
    await page.getByTestId('gn-accepted-0').fill('98'); await page.getByTestId('gn-mfg-0').fill(iso(-30));
    await expect(page.getByTestId('gn-rejected-0')).toHaveText('2');
    await expect(page.getByTestId('gn-counted')).toHaveText(inv['r.countedOf'].replace('{n}', '1').replace('{of}', '1'));
    await everySize(page, page.getByTestId('grn-new'), 'p456-count', { selector: TARGETS });
    await page.route('**/api/v1/inv/grns', (rt) => rt.abort());
    await page.getByTestId('gn-send').click();
    await expect(page.getByTestId('gn-error')).toContainText(OFFLINE);
    await expect(page.getByTestId('gn-received-0')).toHaveValue('100');
    await expect(page.getByTestId('gn-accepted-0')).toHaveValue('98');
    await page.unroute('**/api/v1/inv/grns');
    await page.getByTestId('gn-send').click();
    await expect(page.getByTestId('grn-object')).toHaveAttribute('data-status', 'SUBMITTED');
    await expect(page.getByTestId('grn-line-1')).toContainText('100');
    expect(rows('SELECT id FROM inv_grns WHERE company_id = ? AND gate_inward_id = ?', g.c, g.unloading).length).toBe(1);
    await denied(browser, info, g.c, 'ACCMGR', g.U('acc'), '/inv/grn-new', 'inv.grn.create');
    expect(errors).toEqual([]);
  });

  test('FR-297 P457 Goods Receipts: figures read, the search kept on Back, received = accepted + rejected, quality control checked first, the invoice amended on the page, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SK', g.U('sk'), '/inv/grns');
    const errors = watch(page);
    await expect(page.getByTestId('grn-kpis-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('grns'), 'p457-list', { selector: TARGETS });
    await keptOnBack(page, 'inv.grns', g.grnNo, g.grn);
    // quality control on the receipt held for inspection
    const q = await open(browser, info, g.c, 'QCE', g.U('qc'), `/inv/grns?id=${g.grn}`);
    const line = q.page.getByTestId('grn-line-1');
    await expect(line).toContainText('100'); await expect(line).toContainText('90'); await expect(line).toContainText('10');
    const inspects = sent(q.page, /\/inspection/);
    await q.page.getByTestId('grn-inspect').click();
    await expect(q.page.getByTestId('grn-error')).toContainText(ic('inspectSome'));
    await q.page.getByTestId('grn-pass-1').fill('50'); await q.page.getByTestId('grn-fail-1').fill('41');
    await q.page.getByTestId('grn-inspect').click();
    await expect(q.page.getByTestId('grn-error')).toContainText(ic('inspectOver'));
    expect(inspects).toEqual([]);
    await q.page.getByTestId('grn-fail-1').fill('40');
    await q.page.getByTestId('grn-inspect').click();
    await expect(q.page.getByTestId('grn-note')).toContainText(inv['r.inspected']);
    await expect(q.page.getByTestId('grn-insp-1')).toContainText('50');
    await q.context.close();
    // the store manager amends the invoice number on the page
    const m = await open(browser, info, g.c, 'STOREMGR', g.U('sm1'), `/inv/grns?id=${g.grn}`);
    await expect(m.page.getByTestId('grn-asof')).toContainText(READ);
    await everySize(m.page, m.page.getByTestId('grns'), 'p457-object', { selector: TARGETS });
    await m.page.getByTestId('grn-amend').click();
    await m.page.getByTestId('grn-amend-go').click();
    await expect(m.page.getByTestId('grn-error')).toContainText(ic('invoiceNo'));
    await m.page.getByTestId('grn-amend-invoice').fill('INV-778'); await m.page.getByTestId('grn-amend-reason').fill('The vendor reissued the invoice');
    await m.page.getByTestId('grn-amend-go').click();
    await expect(m.page.getByTestId('grn-note')).toContainText(inv['g.amended']);
    await expect(m.page.getByTestId('grn-invoice')).toHaveText('INV-778');
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/grns', 'inv.grn.view');
    expect(errors).toEqual([]);
  });

  test('FR-298 P458 Returns to Vendor: the search kept on Back, a new return checked first, the decision says why, the approved return makes its gate pass, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SK', g.U('sk'), '/inv/rtvs');
    const errors = watch(page);
    await everySize(page, page.getByTestId('rtvs'), 'p458-list', { selector: TARGETS });
    await keptOnBack(page, 'inv.rtvs', g.rtvNo, g.rtv);
    // a new return from the receipt: checked first
    await page.goto(`/inv/rtvs?new=1&grn=${g.grn}`);
    await expect(page.getByTestId('rtv-form')).toBeVisible();
    const posts = sent(page, /\/api\/v1\/inv\/rtvs/);
    await page.getByTestId('rn-send').click();
    await expect(page.getByTestId('rn-error')).toContainText(ic('returnSome'));
    await expect(page.getByTestId('rn-error')).toContainText(ic('reason5'));
    await page.getByTestId('rn-qty-1').fill('999'); await page.getByTestId('rn-reason').fill('Failed the cube test');
    await page.getByTestId('rn-send').click();
    await expect(page.getByTestId('rn-error')).toContainText(ic('returnOver'));
    await page.getByTestId('rn-error').getByRole('link').first().click();
    await expect(page.locator('#rn-qty-1-i')).toBeFocused();
    expect(posts).toEqual([]);
    await expect(page.getByTestId('rn-chosen')).toContainText('1');
    await everySize(page, page.getByTestId('rtv-form'), 'p458-form', { selector: TARGETS });
    // the procurement manager decides the seeded return
    const p = await open(browser, info, g.c, 'PROCMGR', g.U('pr'), `/inv/rtvs?id=${g.rtv}`);
    await expect(p.page.getByTestId('rtv-asof')).toContainText(READ);
    await everySize(p.page, p.page.getByTestId('rtvs'), 'p458-object', { selector: TARGETS });
    await p.page.getByTestId('rtv-reject').click();
    await expect(p.page.getByTestId('rtv-error')).toContainText(ic('reason5'));
    await p.page.getByTestId('rtv-approve').click();
    await expect(p.page.getByTestId('rtv-note')).toBeVisible();
    await expect(p.page.getByTestId('rtv-object')).toHaveAttribute('data-status', 'APPROVED');
    await expect(p.page.getByTestId('rtv-pass')).toContainText('GPS/');
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/rtvs', 'inv.rtv.view');
    expect(errors).toEqual([]);
  });

  test('FR-299 P459 Issue Material: the slip checked first and linked to the field, the lines counted, a subcontractor said, an item found by its code, a lost connection keeps the values, denied to procurement', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SK', g.U('sk'), '/inv/issue-new');
    const errors = watch(page);
    await expect(page.getByTestId('issue-new')).toBeVisible();
    await everySize(page, page.getByTestId('issue-new'), 'p459-form', { selector: TARGETS });
    const posts = sent(page, /\/api\/v1\/inv\/issues/);
    await page.getByTestId('is-save').click();
    for (const k of ['wa', 'store', 'receiverWho']) await expect(page.getByTestId('is-error')).toContainText(ic(k));
    await page.getByTestId('is-wa').selectOption({ index: 1 });
    await expect(page.getByTestId('is-line-0')).toContainText('Cement');
    await expect(page.getByTestId('is-filled')).toHaveText(inv['i.filledOf'].replace('{n}', '0').replace('{of}', '1'));
    await page.getByTestId('is-store').selectOption({ index: 1 }); await page.getByTestId('is-name').fill('Mason gang B');
    await page.getByTestId('is-save').click();
    await expect(page.getByTestId('is-error')).toContainText(ic('issueSome'));
    await page.getByTestId('is-error').getByRole('link').first().click();
    await expect(page.locator('#is-qty-0-i')).toBeFocused();
    await page.getByTestId('is-type').selectOption('SUBCO_CHARGEABLE');
    await page.getByTestId('is-qty-0').fill('10');
    await page.getByTestId('is-save').click();
    await expect(page.getByTestId('is-error')).toContainText(ic('subcontractor'));
    expect(posts).toEqual([]);
    await page.getByTestId('is-type').selectOption('OWN_CREW'); await page.getByTestId('is-name').fill('Mason gang B');
    await page.getByTestId('is-scan-code').fill('zzz'); await page.getByTestId('is-find').click();
    await expect(page.getByTestId('is-error')).toContainText(inv['i.notOnWa']);
    await page.getByTestId('is-scan-code').fill('cement'); await page.getByTestId('is-find').click();
    await expect(page.getByTestId('is-found')).toContainText('Cement');
    await expect(page.getByTestId('is-filled')).toHaveText(inv['i.filledOf'].replace('{n}', '1').replace('{of}', '1'));
    await page.route('**/api/v1/inv/issues', (rt) => rt.abort());
    await page.getByTestId('is-send').click();
    await expect(page.getByTestId('is-error')).toContainText(OFFLINE);
    await expect(page.getByTestId('is-name')).toHaveValue('Mason gang B');
    await expect(page.getByTestId('is-qty-0')).toHaveValue('10');
    await page.unroute('**/api/v1/inv/issues');
    await page.getByTestId('is-send').click();
    await expect(page.getByTestId('issue-object')).toHaveAttribute('data-status', 'APPROVED');
    await denied(browser, info, g.c, 'PROCMGR', g.U('pr'), '/inv/issue-new', 'inv.issue.create');
    expect(errors).toEqual([]);
  });

  test('FR-300 P460 Material Issues: figures read, the search kept on Back, the code and the signature checked first, a wrong code keeps it, the issue posted once in India time and the quantity conserved, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SK', g.U('sk'), '/inv/issues');
    const errors = watch(page);
    await expect(page.getByTestId('issue-kpis-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('issues'), 'p460-list', { selector: TARGETS });
    await keptOnBack(page, 'inv.issues', g.issueNo, g.issue);
    await page.goto(`/inv/issues?id=${g.issue}`);
    await expect(page.getByTestId('issue-asof')).toContainText(READ);
    await expect(page.getByTestId('issue-ack-panel')).toBeVisible();
    await everySize(page, page.getByTestId('issues'), 'p460-object', { selector: TARGETS });
    const acks = sent(page, /\/acknowledge/);
    await page.getByTestId('issue-otp').fill('123'); await page.getByTestId('issue-ack-otp').click();
    await expect(page.getByTestId('issue-error')).toContainText(ic('otp6'));
    await page.getByTestId('issue-ack-sig').click();
    await expect(page.getByTestId('issue-error')).toContainText(ic('signatureName'));
    await expect(page.getByTestId('issue-error')).toContainText(ic('signatureFile'));
    expect(acks).toEqual([]);
    await page.getByTestId('issue-code').click();
    await expect(page.getByTestId('issue-note')).toContainText(inv['i.codeMade']);
    sql('UPDATE inv_issues SET ack_hash = ? WHERE id = ?', otpHash(g.issue, '135790'), g.issue);
    await page.getByTestId('issue-otp').fill('000000'); await page.getByTestId('issue-ack-otp').click();
    await expect(page.getByTestId('issue-error')).toContainText(/not the receiver code/i);
    await expect(page.getByTestId('issue-otp')).toHaveValue('000000');
    await page.getByTestId('issue-otp').fill('135790'); await page.getByTestId('issue-ack-otp').click();
    await expect(page.getByTestId('issue-object')).toHaveAttribute('data-status', 'POSTED');
    await expect(page.getByTestId('issue-ack')).toContainText(/\d{2}-[A-Z][a-z]{2}-\d{4}/);
    // issued 20 bags, posted 20 bags out of the store
    await expect(page.getByTestId('issue-line-1')).toContainText('20');
    await expect(page.getByTestId('issue-postings')).toContainText('20');
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/issues', 'inv.issue.view');
    expect(errors).toEqual([]);
  });
});
