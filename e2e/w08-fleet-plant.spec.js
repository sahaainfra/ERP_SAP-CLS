// Part 17.02: allocations, the Gantt, daily logs, verification, utilisation and fuel (P491-P500) at three sizes, with the restricted roles.
import { DatabaseSync } from 'node:sqlite';
import { test, expect } from '@playwright/test';
import { everySize, open, watch } from './cls-page-helpers.js';
import { fleetSeed } from './w06-pages-seed.js';
import plant from '../src/shared/i18n/locales/en/plant.js';

// Parts 17.02-17.04 (allocations, a new allocation and the availability calendar; the daily log, the log books, their verification and the utilisation report; the fuel issue, the tank dip and the
// fuel issues) through the routes of W08. Development-header mode (port 3100). The CLS checks of P491 Allocations, P492 New Allocation, P493 Gantt, P494 Daily Log, P495 Logs, P496 Log Verification,
// P497 Utilisation, P498 Fuel Issue, P499 Tank Dip and P500 Fuel Issues: state kept in the address and on Back, the time each view was read, problems said before anything is sent and linked to the
// field with what was typed kept (meters only go forward), a lost connection said, actions asked first, reasons asked on the page, a change made by someone else meanwhile or a second action said,
// totals checked against the rows (no division by zero), a role that may not open the page, and three sizes.
test.use({ actionTimeout: 15_000 });
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const run = Date.now().toString(36).slice(-4).toUpperCase();
const READ = /read on \d{2}-[A-Z][a-z]{2}-\d{4} at \d{2}:\d{2}/i;
const OFFLINE = /could not be reached|cannot reach the server/i;
const TARGETS = 'button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]):not([type=file]):not(.sr-only), textarea:visible';
const pc = (k) => plant[`check.${k}`];
const iso = (n) => new Date(Date.now() + 5.5 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
const param = (page, k) => new URL(page.url()).searchParams.get(k);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const sent = (page, re, methods = ['POST', 'PUT', 'PATCH', 'DELETE']) => {
  const out = [];
  page.on('request', (r) => { if (methods.includes(r.method()) && re.test(r.url())) out.push(`${r.method()} ${r.url()}`); });
  return out;
};
const denied = async (browser, info, c, roles, user, path, permission) => {
  const x = await open(browser, info, c, roles, user, path);
  await expect(x.page.locator('main')).toContainText(permission);
};
/** A confirmation: answered no first (nothing is sent), then yes. */
const answer = (page, yes) => page.once('dialog', (d) => (yes ? d.accept() : d.dismiss()));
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
const rows = (statement, ...args) => { const db = new DatabaseSync('data/e2e.sqlite'); db.exec('PRAGMA busy_timeout = 8000;'); try { return db.prepare(statement).all(...args); } finally { db.close(); } };
const bump = (table, id) => { const db = new DatabaseSync('data/e2e.sqlite'); db.exec('PRAGMA busy_timeout = 8000;'); try { db.prepare(`UPDATE ${table} SET version = version + 1 WHERE id = ?`).run(id); } finally { db.close(); } };
/** A reason asked on the page: under 5 characters is refused there, then the reason goes. */
async function why(page, testid, reason) {
  await page.getByTestId(testid).fill('abc'); await page.getByTestId(`${testid}-go`).click();
  await expect(page.getByTestId(`${testid}-error`)).toContainText(pc('reason5'));
  await page.getByTestId(testid).fill(reason); await page.getByTestId(`${testid}-go`).click();
}

test.beforeEach(async ({ browserName: _b }, info) => { test.skip(info.project.name === 'mobile', 'each scenario checks the three sizes itself'); test.setTimeout(300_000); });

test.describe('the allocation, calendar, log and fuel pages', () => {
  test.describe.configure({ mode: 'serial' });
  let g;
  test.beforeAll(async ({ request }) => { test.setTimeout(240_000); g = await fleetSeed(request, `W8F${run}`); });

  test('FR-331 P491 Allocations: the list kept on Back, the tab kept in the address, a movement checked first (meters only go forward), sending a machine asked first, a second sending refused, denied to SK', async ({ browser }, info) => {
    expect(g.a3Status).toBe('APPROVED');
    const { page } = await open(browser, info, g.c, 'PLANTMGR', g.U('plm'), '/plant/allocations');
    const errors = watch(page);
    await keptOnBack(page, 'plant.allocations', g.a3No, g.a3);
    await expect(page.getByTestId('all-new')).toBeVisible();
    await everySize(page, page.getByTestId('plant-al-list'), 'p491-list', { selector: TARGETS });
    // the supervisor sends the planned machine: the tab in the address, the form checked first, asked, and a second page refused
    const sup = await open(browser, info, g.c, 'PMSUP', g.U('sup'), `/plant/allocations?id=${g.a3}`);
    const p = sup.page; const supErrors = watch(p); const posts = sent(p, /\/api\/v1\/plant\/allocations\/\d+\/mobilise$/);
    await expect(p.getByTestId('al-object')).toHaveAttribute('data-phase', 'PLANNED');
    await p.getByTestId('al-tab-mobilisation').click();
    await expect.poll(() => param(p, 'tab')).toBe('mobilisation');
    await p.reload(); await expect(p.getByTestId('al-mobilise')).toBeVisible();
    await expect(p.getByTestId('al-asof')).toContainText(READ);
    await p.getByTestId('al-vehicle').fill('MH12TR4410'); await p.getByTestId('al-dispatch-meter').fill('-5'); await p.getByTestId('al-dispatched-on').fill(iso(2));
    await p.getByTestId('al-mobilise-go').click();
    await expect(p.getByTestId('al-error')).toContainText(pc('qty3'));
    await expect(p.getByTestId('al-error')).toContainText(pc('notFuture'));
    await p.getByTestId('al-error').getByRole('link').first().click();
    await expect(p.locator('#al-dispatchMeter-i')).toBeFocused();
    await expect(p.getByTestId('al-vehicle')).toHaveValue('MH12TR4410');
    expect(posts).toEqual([]);
    await p.getByTestId('al-dispatch-meter').fill('2400'); await p.getByTestId('al-dispatched-on').fill(iso(0));
    await everySize(p, p.getByTestId('plant-al'), 'p491-mobilise', { selector: TARGETS });
    const twice = await open(browser, info, g.c, 'PMSUP', g.U('sup'), `/plant/allocations?id=${g.a3}&tab=mobilisation`);
    await expect(twice.page.getByTestId('al-mobilise')).toBeVisible();
    answer(p, false); await p.getByTestId('al-mobilise-go').click(); expect(posts).toEqual([]);
    answer(p, true); await p.getByTestId('al-mobilise-go').click();
    await expect(p.getByTestId('al-object')).toHaveAttribute('data-phase', 'IN_TRANSIT');
    await expect(p.getByTestId('al-note')).toBeVisible();
    // the arrival: a meter below the departure is said first
    await p.getByTestId('al-arrival-meter').fill('2399'); await p.getByTestId('al-arrive-go').click();
    await expect(p.getByTestId('al-error')).toContainText(pc('meterBack'));
    // the second page, read before the machine left, is refused by the server and keeps what was typed
    await twice.page.getByTestId('al-vehicle').fill('MH12TR9999'); await twice.page.getByTestId('al-dispatch-meter').fill('2400');
    answer(twice.page, true); await twice.page.getByTestId('al-mobilise-go').click();
    await expect(twice.page.getByTestId('al-error')).toBeVisible();
    await expect(twice.page.getByTestId('al-vehicle')).toHaveValue('MH12TR9999');
    expect(rows('SELECT phase, vehicle_no FROM plt_allocations WHERE id = ?', g.a3)[0]).toEqual({ phase: 'IN_TRANSIT', vehicle_no: 'MH12TR4410' });
    await denied(browser, info, g.c, 'SK', g.U('sk'), '/plant/allocations', 'plant.allocation.view');
    expect(errors).toEqual([]); expect(supErrors).toEqual([]);
  });

  test('FR-332 P492 New Allocation: saving never greyed out, problems said first and linked with values kept, sending asked and named, made once when the connection drops, a change by someone else said, refused to PM', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLANTMGR', g.U('plm'), '/plant/allocations/new');
    const errors = watch(page);
    const posts = sent(page, /\/api\/v1\/plant\/allocations(\/\d+(\/submit)?)?$/);
    await expect(page.getByTestId('an-save')).toBeEnabled();
    await page.getByTestId('an-save').click();
    await expect(page.getByTestId('an-error')).toContainText(pc('project'));
    await expect(page.getByTestId('an-error')).toContainText(pc('machine'));
    expect(posts).toEqual([]);
    await page.getByTestId('an-project').selectOption(String(g.pid2)); await page.getByTestId('an-from').fill(iso(50)); await page.getByTestId('an-to').fill(iso(45)); await page.getByTestId('an-rate').fill('1.005');
    await page.getByTestId('an-save').click();
    await expect(page.getByTestId('an-error')).toContainText(pc('toBeforeFrom'));
    await expect(page.getByTestId('an-error')).toContainText(pc('money'));
    await page.getByTestId('an-error').getByRole('link').first().click();
    await expect(page.locator('#an-equipment-i')).toBeFocused();
    await expect(page.getByTestId('an-rate')).toHaveValue('1.005');
    expect(posts).toEqual([]);
    await page.getByTestId('an-to').fill(iso(55)); await page.getByTestId('an-rate').fill('1200');
    await page.getByTestId('an-equipment').selectOption(String(g.ex2));
    await everySize(page, page.getByTestId('plant-al-new'), 'p492-form', { selector: TARGETS });
    answer(page, false); await page.getByTestId('an-submit').click(); expect(posts).toEqual([]);
    await page.route('**/api/v1/plant/allocations/*/submit', (rt) => rt.abort());
    answer(page, true); await page.getByTestId('an-submit').click();
    await expect(page.getByTestId('an-error')).toContainText(OFFLINE);
    await expect(page.getByTestId('an-made')).toBeVisible();
    await page.unroute('**/api/v1/plant/allocations/*/submit');
    answer(page, true); await page.getByTestId('an-submit').click();
    await expect(page.getByTestId('al-object')).toHaveAttribute('data-status', 'SUBMITTED');
    expect(posts.filter((x) => /allocations$/.test(x))).toHaveLength(1);
    // the draft of EX2: changed by someone else meanwhile
    const ed = await open(browser, info, g.c, 'PLANTMGR', g.U('plm'), `/plant/allocations/new?id=${g.a2}`);
    await expect(ed.page.getByTestId('an-rate')).toHaveValue('12000');
    bump('plt_allocations', g.a2);
    await ed.page.getByTestId('an-rate').fill('12500'); await ed.page.getByTestId('an-save').click();
    await expect(ed.page.getByTestId('an-error')).toContainText(/changed/i);
    await expect(ed.page.getByTestId('an-rate')).toHaveValue('12500');
    await denied(browser, info, g.c, 'PM', g.U('pm'), '/plant/allocations/new', 'plant.allocation.create');
    expect(errors).toEqual([]);
  });

  test('FR-333 P493 Gantt: the period and zoom kept in the address, a period out of order said first, a draft moved by a button and a key, undone, a stale move refused, the file, denied to SK', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLANTMGR', g.U('plm'), '/plant/gantt');
    const errors = watch(page);
    await expect(page.getByTestId('gt-asof')).toContainText(READ);
    await page.getByTestId('gt-from').fill(iso(10)); await page.getByTestId('gt-to').fill(iso(0));
    await expect(page.getByTestId('gt-error')).toContainText(pc('toBeforeFrom'));
    await page.getByTestId('gt-to').fill(iso(70)); await page.getByTestId('gt-zoom').selectOption('week');
    await expect.poll(() => param(page, 'zoom')).toBe('week');
    await page.reload();
    await expect(page.getByTestId('gt-to')).toHaveValue(iso(70)); await expect(page.getByTestId('gt-zoom')).toHaveValue('week');
    const row = page.getByTestId('gt-list-row').filter({ hasText: g.a2No });
    await expect(row.getByTestId('gt-later')).toBeVisible();
    // The DB commit precedes the calendar refetch. Check the rendered dates
    // before moving again or simulating another writer.
    const bar = page.locator(`[data-testid=gt-bar][data-id="${g.a2}"]`);
    const initial = await bar.getAttribute('aria-label');
    expect(initial).toBeTruthy();
    await row.getByTestId('gt-later').click();
    await expect(page.getByTestId('gt-note')).toContainText(g.a2No);
    await expect.poll(() => rows('SELECT from_date FROM plt_allocations WHERE id = ?', g.a2)[0].from_date).toBe(iso(6));
    await expect(bar).not.toHaveAttribute('aria-label', initial);
    const moved = await bar.getAttribute('aria-label');
    expect(moved).toBeTruthy();
    await page.getByTestId('gt-undo').click();
    await expect.poll(() => rows('SELECT from_date FROM plt_allocations WHERE id = ?', g.a2)[0].from_date).toBe(iso(5));
    // by the keyboard: the bar takes the arrow keys
    await expect(bar).toHaveAttribute('aria-label', initial);
    await bar.focus(); await page.keyboard.press('ArrowRight');
    await expect.poll(() => rows('SELECT from_date FROM plt_allocations WHERE id = ?', g.a2)[0].from_date).toBe(iso(6));
    // someone changes the draft meanwhile: the move is refused, said, and the calendar read again
    await expect(bar).toHaveAttribute('aria-label', moved);
    bump('plt_allocations', g.a2);
    await page.getByTestId('gt-list-row').filter({ hasText: g.a2No }).getByTestId('gt-later').click();
    await expect(page.getByTestId('gt-error')).toContainText(/changed/i);
    expect(rows('SELECT from_date FROM plt_allocations WHERE id = ?', g.a2)[0].from_date).toBe(iso(6));
    await page.getByTestId('gt-list-row').filter({ hasText: g.a2No }).getByTestId('gt-earlier').click();
    await expect.poll(() => rows('SELECT from_date FROM plt_allocations WHERE id = ?', g.a2)[0].from_date).toBe(iso(5));
    await everySize(page, page.getByTestId('plant-gantt'), 'p493-gantt', { selector: TARGETS });
    const dl = page.waitForEvent('download'); await page.getByTestId('gt-export').click(); await dl;
    await expect(page.getByTestId('gt-export-said')).toBeVisible();
    await denied(browser, info, g.c, 'SK', g.U('sk'), '/plant/gantt', 'plant.allocation.view');
    expect(errors).toEqual([]);
  });

  test('FR-334 P494 Daily Log: an untouched log said first, meters forward and hours within the shift checked and linked, a shift already logged refused, the photograph checked before sending, sending asked, refused to PM', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PMSUP', g.U('sup'), '/plant/log-entry');
    const errors = watch(page);
    const posts = sent(page, /\/api\/v1\/plant\/logs(\/\d+(\/submit|\/files)?)?$/);
    await expect(page.getByTestId('le-save')).toBeEnabled();
    await page.getByTestId('le-save').click();
    await expect(page.getByTestId('le-error')).toContainText(pc('machine'));
    await expect(page.getByTestId('le-error')).toContainText(pc('meterNeeded'));
    expect(posts).toEqual([]);
    await page.getByTestId('le-equipmentId').selectOption(String(g.ex1));
    await expect(page.getByTestId('le-previous')).toContainText('1,225');
    await expect(page.getByTestId('le-startMeter')).toHaveValue('1225');
    await page.getByTestId('le-endMeter').fill('1220'); await page.getByTestId('le-workingHrs').fill('9'); await page.getByTestId('le-idleHrs').fill('4');
    await page.getByTestId('le-save').click();
    await expect(page.getByTestId('le-error')).toContainText(pc('endBelowStart'));
    await expect(page.getByTestId('le-error')).toContainText(pc('shiftTooLong'));
    await expect(page.getByTestId('le-error')).toContainText(pc('idleReason'));
    await page.getByTestId('le-error').getByRole('link').first().click();
    await expect(page.locator('#le-endMeter-i')).toBeFocused();
    await expect(page.getByTestId('le-workingHrs')).toHaveValue('9');
    expect(posts).toEqual([]);
    // the day already logged for EX1 (yesterday): the server refuses the shift and the values stay
    await page.getByTestId('le-logDate').fill(iso(-1)); await page.getByTestId('le-endMeter').fill('1233'); await page.getByTestId('le-workingHrs').fill('8'); await page.getByTestId('le-idleHrs').fill('');
    await page.getByTestId('le-startMeter').fill('1225');
    await page.getByTestId('le-save').click();
    await expect(page.getByTestId('le-error')).toContainText(/already logs this machine/);
    await expect(page.getByTestId('le-endMeter')).toHaveValue('1233');
    // today: saved, the photograph checked before sending, sending asked
    await page.getByTestId('le-logDate').fill(iso(0)); await page.getByTestId('le-save').click();
    await expect(page.getByTestId('le-review')).toBeVisible();
    await expect(page.getByTestId('le-flags')).toBeVisible();
    await page.getByTestId('le-send').click();
    await expect(page.getByTestId('le-error')).toContainText(pc('explainFlag'));
    await expect(page.getByTestId('le-error')).toContainText(pc('meterPhoto'));
    await page.getByTestId('le-anomaly-note').fill('Trenching for the drain without a permit');
    await page.getByTestId('le-photo').setInputFiles({ name: 'meter.png', mimeType: 'image/png', buffer: PNG });
    await expect(page.getByTestId('le-note')).toBeVisible();
    await everySize(page, page.getByTestId('plant-log-entry'), 'p494-log', { selector: TARGETS });
    const before = posts.length;
    answer(page, false); await page.getByTestId('le-send').click(); expect(posts).toHaveLength(before);
    answer(page, true); await page.getByTestId('le-send').click();
    await expect(page.getByTestId('lg-object')).toHaveAttribute('data-status', 'SUBMITTED');
    await denied(browser, info, g.c, 'PM', g.U('pm'), '/plant/log-entry', 'plant.log.create');
    expect(errors).toEqual([]);
  });

  test('FR-335 P495 Logs: the list and the tab kept on Back, a verified log corrected only by an amend that says why on the page, a breakdown checked first and asked, denied to SK', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PMSUP', g.U('sup'), '/plant/logs');
    const errors = watch(page);
    await keptOnBack(page, 'plant.logs', g.l2No, g.l2);
    await everySize(page, page.getByTestId('plant-logs'), 'p495-list', { selector: TARGETS });
    await page.goto(`/plant/logs?id=${g.l1}`);
    await expect(page.getByTestId('lg-object')).toHaveAttribute('data-status', 'APPROVED');
    await expect(page.getByTestId('lg-asof')).toContainText(READ);
    await expect(page.getByTestId('lg-details')).toContainText('1,208');
    await expect(page.getByTestId('lg-history')).toContainText('IST');
    await everySize(page, page.getByTestId('plant-lg'), 'p495-log', { selector: TARGETS });
    // the plant manager amends the verified log: the reason is asked on the page
    const pm = await open(browser, info, g.c, 'PLANTMGR', g.U('plm'), `/plant/logs?id=${g.l1}`);
    await pm.page.getByTestId('lg-amend').click();
    await why(pm.page, 'lg-why', 'Start meter misread from the photograph');
    await expect(pm.page.getByTestId('lg-note')).toBeVisible();
    // breakdowns: the tab in the address, the report checked first, asked
    await page.goto('/plant/logs'); await page.getByTestId('lg-tab-breakdowns').click();
    await expect.poll(() => param(page, 'tab')).toBe('breakdowns');
    await page.goBack(); await expect(page.getByTestId('list-plant.logs')).toBeVisible(); await page.goForward();
    await page.getByTestId('bd-open').click(); await page.getByTestId('bd-go').click();
    await expect(page.getByTestId('bd-error')).toContainText(pc('machine'));
    await expect(page.getByTestId('bd-error')).toContainText(pc('happened5'));
    await page.getByTestId('bd-equipment').selectOption(String(g.ex1)); await page.getByTestId('bd-description').fill('Hydraulic hose burst on the boom');
    answer(page, false); await page.getByTestId('bd-go').click(); await expect(page.getByTestId('bd-form')).toBeVisible();
    answer(page, true); await page.getByTestId('bd-go').click();
    await expect(page.getByTestId('bd-note')).toBeVisible();
    await denied(browser, info, g.c, 'SK', g.U('sk'), '/plant/logs', 'plant.log.view');
    expect(errors).toEqual([]);
  });

  test('FR-336 P496 Log Verification: flagged logs first, the view kept in the address, clean logs approved together after a question, a log decided elsewhere said, a return that says why on the page, denied to SK', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PMSUP', g.U('sup2'), '/plant/log-verification');
    const errors = watch(page);
    await expect(page.getByTestId('lv-asof')).toContainText(READ);
    await expect(page.getByTestId('lv-row').first()).toHaveAttribute('data-flags', /[1-9]/);
    await expect(page.getByTestId('lv-counts')).toContainText('1 without flags');
    await page.getByTestId('lv-view-clean').click();
    await expect.poll(() => param(page, 'view')).toBe('clean');
    await page.reload(); await expect(page.getByTestId('lv-row')).toHaveCount(1);
    await expect(page.getByTestId('lv-row')).toContainText(g.l2No);
    await page.getByTestId('lv-bulk').click();
    await expect(page.getByTestId('lv-error')).toContainText(plant['l.pickFirst']);
    await page.getByTestId('lv-all').click();
    await everySize(page, page.getByTestId('plant-verify'), 'p496-worklist', { selector: TARGETS });
    // a second page decides the same log first: the bulk approval says which did not go
    const other = await open(browser, info, g.c, 'PMSUP', g.U('sup2'), `/plant/logs?id=${g.l2}`);
    await other.page.getByTestId('lg-approve').click(); await expect(other.page.getByTestId('lg-note')).toBeVisible();
    answer(page, false); await page.getByTestId('lv-bulk').click(); await expect(page.getByTestId('lv-check')).toBeChecked();
    answer(page, true); await page.getByTestId('lv-bulk').click();
    await expect(page.getByTestId('lv-error')).toContainText(g.l2No);
    // the flagged log is returned with a reason said on the page
    await page.getByTestId('lv-view-flagged').click();
    await page.getByTestId('lv-row').filter({ hasText: g.l3No }).getByTestId('lv-return').click();
    await why(page, 'lv-why', 'Attach the work authorisation for the drain');
    await expect(page.getByTestId('lv-note')).toBeVisible();
    await expect.poll(() => rows('SELECT status FROM plt_logs WHERE id = ?', g.l3)[0].status).toBe('RETURNED');
    await denied(browser, info, g.c, 'SK', g.U('sk'), '/plant/log-verification', 'plant.log.approve');
    expect(errors).toEqual([]);
  });

  test('FR-337 P497 Utilisation: the four figures agree with the total row, the period kept in the address and checked first, a row opens its logs and stays open, the file, denied to SE', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PM', g.U('pm'), '/plant/utilisation');
    const errors = watch(page);
    await expect(page.getByTestId('ut-asof')).toContainText(READ);
    const total = page.getByTestId('ut-total');
    await expect(page.getByTestId('ut-tile-util-v')).toHaveText(await page.getByTestId('ut-total-util').innerText());
    await expect(total).toContainText(await page.getByTestId('ut-tile-pending-v').innerText());
    await page.getByTestId('ut-group').selectOption('equipment');
    await expect.poll(() => param(page, 'groupBy')).toBe('equipment');
    await page.getByTestId('ut-open').first().click();
    await expect.poll(() => param(page, 'open')).not.toBeNull();
    await page.reload();
    await expect(page.getByTestId('ut-drill-row').first()).toBeVisible();
    await expect(page.getByTestId('ut-row').first()).toContainText(g.ex1Code);
    await everySize(page, page.getByTestId('plant-util'), 'p497-report', { selector: TARGETS });
    await page.getByTestId('ut-from').fill('2024-01-01');
    await expect(page.getByTestId('ut-error')).toContainText(pc('period400'));
    await expect(page.getByTestId('ut-tiles')).toHaveCount(0);
    await page.getByTestId('ut-from').fill(iso(-29));
    const dl = page.waitForEvent('download'); await page.getByTestId('ut-export').click(); await dl;
    await denied(browser, info, g.c, 'SE', g.U('se'), '/plant/utilisation', 'plant.log.report');
    expect(errors).toEqual([]);
  });

  test('FR-338 P498 Fuel Issue: an untouched issue said first, a meter that goes back and litres beyond the tank checked and linked, the photograph checked before sending, sending asked, a change by someone else said, refused to PM', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SK', g.U('sk'), '/plant/fuel-issue');
    const errors = watch(page);
    const posts = sent(page, /\/api\/v1\/plant\/issues(\/\d+(\/submit|\/files)?)?$/);
    await expect(page.getByTestId('fi-save')).toBeEnabled();
    await page.getByTestId('fi-save').click();
    await expect(page.getByTestId('fi-error')).toContainText(pc('tank'));
    await expect(page.getByTestId('fi-error')).toContainText(pc('machine'));
    expect(posts).toEqual([]);
    await page.getByTestId('fi-tankId').selectOption(String(g.tank)); await page.getByTestId('fi-equipmentId').selectOption(String(g.ex1));
    await expect(page.getByTestId('fi-meterReading')).toHaveValue('1222');
    await page.getByTestId('fi-meterReading').fill('1215'); await page.getByTestId('fi-litres').fill('450'); await page.getByTestId('fi-receivedBy').fill('Ramesh Operator');
    await page.getByTestId('fi-save').click();
    await expect(page.getByTestId('fi-error')).toContainText(pc('meterBack'));
    await expect(page.getByTestId('fi-error')).toContainText(pc('overTank'));
    await page.getByTestId('fi-error').getByRole('link').first().click();
    await expect(page.locator('#fi-meterReading-i')).toBeFocused();
    await expect(page.getByTestId('fi-receivedBy')).toHaveValue('Ramesh Operator');
    await page.getByTestId('fi-meterReading').fill('1222'); await page.getByTestId('fi-litres').fill('20');
    await page.getByTestId('fi-save').click();
    await expect(page.getByTestId('fi-error')).toContainText(pc('noAdvance'));
    expect(posts).toEqual([]);
    await page.getByTestId('fi-meterReading').fill('1230'); await page.getByTestId('fi-litres').fill('120');
    await page.getByTestId('fi-save').click();
    await expect(page.getByTestId('fi-review')).toBeVisible();
    await expect(page.getByTestId('fi-calc')).toContainText('15');
    await page.getByTestId('fi-send').click();
    await expect(page.getByTestId('fi-error')).toContainText(pc('pumpPhoto'));
    await everySize(page, page.getByTestId('plant-fuel-issue'), 'p498-issue', { selector: TARGETS });
    // someone changes the draft meanwhile: the update is refused and the values stay
    const id = rows('SELECT id FROM plt_fuel_issues WHERE company_id = ? ORDER BY id DESC LIMIT 1', g.c)[0].id;
    bump('plt_fuel_issues', id);
    await page.getByTestId('fi-litres').fill('125'); await page.getByTestId('fi-save').click();
    await expect(page.getByTestId('fi-error')).toContainText(/changed/i);
    await expect(page.getByTestId('fi-litres')).toHaveValue('125');
    await page.reload();
    await expect(page.getByTestId('fi-litres')).toHaveValue('125');
    await denied(browser, info, g.c, 'PM', g.U('pm'), '/plant/fuel-issue', 'plant.issue.create');
    expect(errors).toEqual([]);
  });

  test('FR-339 P499 Tank Dip: an untouched dip said first, a day to come checked and linked, recording asked first, the difference set against the book by the server, a lost connection said, refused to PM', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SK', g.U('sk'), '/plant/fuel-dip');
    const errors = watch(page);
    const posts = sent(page, /\/api\/v1\/plant\/fuel\/dips$/);
    await expect(page.getByTestId('fd-save')).toBeEnabled();
    await page.getByTestId('fd-save').click();
    await expect(page.getByTestId('fd-error')).toContainText(pc('tank'));
    await expect(page.getByTestId('fd-error')).toContainText(pc('litresNeeded'));
    await page.getByTestId('fd-tank').selectOption(String(g.tank));
    await expect(page.getByTestId('fd-book')).toContainText(/\d/);
    const book = Number((await page.getByTestId('fd-book').innerText()).replace(/[^\d.]/g, '')); const dip = String(book - 10);
    await page.getByTestId('fd-date').fill(iso(1)); await page.getByTestId('fd-litres').fill(dip);
    await page.getByTestId('fd-save').click();
    await expect(page.getByTestId('fd-error')).toContainText(pc('notFuture'));
    await page.getByTestId('fd-error').getByRole('link').first().click();
    await expect(page.locator('#fd-date-i')).toBeFocused();
    await expect(page.getByTestId('fd-litres')).toHaveValue(dip);
    expect(posts).toEqual([]);
    await page.getByTestId('fd-date').fill(iso(0));
    await everySize(page, page.getByTestId('plant-fuel-dip'), 'p499-dip', { selector: TARGETS });
    answer(page, false); await page.getByTestId('fd-save').click(); expect(posts).toEqual([]);
    await page.route('**/api/v1/plant/fuel/dips', (rt) => rt.abort());
    answer(page, true); await page.getByTestId('fd-save').click();
    await expect(page.getByTestId('fd-error')).toContainText(OFFLINE);
    await expect(page.getByTestId('fd-litres')).toHaveValue(dip);
    await page.unroute('**/api/v1/plant/fuel/dips');
    answer(page, true); await page.getByTestId('fd-save').click();
    await expect(page.getByTestId('fd-result')).toBeVisible();
    await expect(page.getByTestId('fd-variance')).toContainText('-10');
    await denied(browser, info, g.c, 'PM', g.U('pm'), '/plant/fuel-dip', 'plant.fuel.dip');
    expect(errors).toEqual([]);
  });

  test('FR-340 P500 Fuel Issues: the list kept on Back, the consumption against the norm, a decision that says why, a second decision refused, a verified issue corrected only by an amend with its reason, denied to SE', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SK', g.U('sk'), '/plant/fuel-issues');
    const errors = watch(page);
    await keptOnBack(page, 'plant.fuel_issues', g.i2No, g.i2);
    await everySize(page, page.getByTestId('plant-fuel-issues'), 'p500-list', { selector: TARGETS });
    // the supervisor decides the waiting issue: a rejection without a reason is refused on the page; a second page is refused
    const sup = await open(browser, info, g.c, 'PMSUP', g.U('sup'), `/plant/fuel-issues?id=${g.i2}`);
    const twice = await open(browser, info, g.c, 'PMSUP', g.U('sup'), `/plant/fuel-issues?id=${g.i2}`);
    await expect(sup.page.getByTestId('fis-decide')).toBeVisible(); await expect(twice.page.getByTestId('fis-decide')).toBeVisible();
    await expect(sup.page.getByTestId('fis-asof')).toContainText(READ);
    await expect(sup.page.getByTestId('fis-consumption')).toContainText('12.5');
    await sup.page.getByTestId('fis-reject').click();
    await expect(sup.page.getByTestId('fis-error')).toContainText(pc('reason5'));
    await everySize(sup.page, sup.page.getByTestId('plant-fis'), 'p500-issue', { selector: TARGETS });
    await sup.page.getByTestId('fis-approve').click(); await expect(sup.page.getByTestId('fis-note')).toBeVisible();
    await twice.page.getByTestId('fis-approve').click(); await expect(twice.page.getByTestId('fis-error')).toBeVisible();
    // the verified first issue: the plant manager amends it with a reason on the page
    const pl = await open(browser, info, g.c, 'PLANTMGR', g.U('plm'), `/plant/fuel-issues?id=${g.i1}`);
    await expect(pl.page.getByTestId('fi-object')).toHaveAttribute('data-status', 'APPROVED');
    await pl.page.getByTestId('fis-amend').click();
    await why(pl.page, 'fis-why', 'Litres keyed against the wrong machine');
    await expect(pl.page.getByTestId('fis-note')).toBeVisible();
    await denied(browser, info, g.c, 'SE', g.U('se'), '/plant/fuel-issues', 'plant.issue.view');
    expect(errors).toEqual([]);
  });
});
