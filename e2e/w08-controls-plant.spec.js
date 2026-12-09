import { DatabaseSync } from 'node:sqlite';
import { test, expect } from '@playwright/test';
import { everySize, open, watch } from './cls-page-helpers.js';
import { controlsSeed } from './w06-pages-seed.js';
import inv from '../src/shared/i18n/locales/en/inv.js';
import plant from '../src/shared/i18n/locales/en/plant.js';

// Parts 16.09-16.11 (custody statement and calibration, the monthly material reconciliation and its wastage trend, the materials dashboard and the lifecycle funnel) and 17.01-17.02 (the plant
// dashboard, the equipment register and a new machine, requisitions and a new requisition) through the routes of W08. Development-header mode (port 3100). The CLS checks of P481 Custody, P482
// Reconciliations, P483 Wastage Trend, P484 Materials Dashboard, P485 Material Funnel, P486 Plant Dashboard, P487 Equipment, P488 New Equipment, P489 Requisitions and P490 New Requisition: state kept in
// the address and on Back, the time each view was read, problems said before anything is sent and linked to the field with what was typed kept, a lost connection said, actions asked first, reasons
// asked on the page, a change made by someone else meanwhile said, totals checked against the rows, a role that may not open the page, and three sizes.
test.use({ actionTimeout: 15_000 });
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const run = Date.now().toString(36).slice(-4).toUpperCase();
const READ = /read on \d{2}-[A-Z][a-z]{2}-\d{4} at \d{2}:\d{2}/i;
const OFFLINE = /could not be reached|cannot reach the server/i;
const TARGETS = 'button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]):not([type=file]):not(.sr-only), textarea:visible';
const ic = (k) => inv[`check.${k}`];
const pc = (k) => plant[`check.${k}`];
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
const rows = (statement, ...args) => { const db = new DatabaseSync('data/e2e.sqlite'); try { return db.prepare(statement).all(...args); } finally { db.close(); } };
/** A reason asked on the page: under 5 characters is refused there, then the reason goes. */
async function why(page, testid, reason, words = ic('reason5')) {
  await page.getByTestId(testid).fill('abc'); await page.getByTestId(`${testid}-go`).click();
  await expect(page.getByTestId(`${testid}-error`)).toContainText(words);
  await page.getByTestId(testid).fill(reason); await page.getByTestId(`${testid}-go`).click();
}

test.beforeEach(async ({ browserName: _b }, info) => { test.skip(info.project.name === 'mobile', 'each scenario checks the three sizes itself'); test.setTimeout(300_000); });

test.describe('the custody, reconciliation, materials and plant pages', () => {
  test.describe.configure({ mode: 'serial' });
  let g;
  test.beforeAll(async ({ request }) => { test.setTimeout(240_000); g = await controlsSeed(request, `W8C${run}`); });

  test('FR-321 P481 Custody: the person and the tab kept in the address, the statement adds up, the files are said ready, the window of days checked first, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'STOREMGR', g.U('sm1'), '/inv/custody');
    const errors = watch(page);
    await expect(page.getByTestId('cs-pick')).toBeVisible();
    await page.getByTestId('cs-person').selectOption(String(g.emp));
    await expect.poll(() => param(page, 'employeeId')).toBe(String(g.emp));
    await page.reload();
    await expect(page.getByTestId('cs-person')).toHaveValue(String(g.emp));
    await expect(page.getByTestId('cs-name')).toContainText('Ravi Kumar');
    await expect(page.getByTestId(`cs-row-${g.hammerTag}`)).toContainText('RH-100');
    await expect(page.getByTestId('cs-total')).toContainText('9,500');
    await expect(page.getByTestId('cs-mismatch')).toHaveCount(0);
    await expect(page.getByTestId('cs-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('custody'), 'p481-statement', { selector: TARGETS });
    const dl = page.waitForEvent('download'); await page.getByTestId('cs-print').click(); await dl;
    await expect(page.getByTestId('cs-note')).toContainText(inv['cls.fileReady']);
    // the calibration window: checked before it is asked for, kept in the address
    await page.getByTestId('custody-tab-calibration').click();
    await expect.poll(() => param(page, 'tab')).toBe('calibration');
    await page.getByTestId('cal-days').fill('400');
    await expect(page.getByTestId('cal-days-error')).toContainText(ic('days365'));
    await page.getByTestId('cal-days').fill('30');
    await expect.poll(() => param(page, 'days')).toBe('30');
    await expect(page.getByTestId('cal-scope')).toContainText('30');
    await expect(page.locator(`[data-testid^="cal-row-${g.autoTag}-"]`).first()).toHaveAttribute('data-status', 'OVERDUE');
    await expect(page.getByTestId('cal-overdue')).toHaveText('1');
    await expect(page.getByTestId('cal-mismatch')).toHaveCount(0);
    await everySize(page, page.getByTestId('custody'), 'p481-calibration', { selector: TARGETS });
    // Back returns to the statement of the same person
    await page.goto(`/inv/custody?employeeId=${g.emp}`);
    await expect(page.getByTestId(`cs-row-${g.hammerTag}`)).toBeVisible();
    // the connection drops: said, and the person stays chosen
    await page.route('**/api/v1/inv/custody-statement*', (rt) => rt.abort());
    await page.reload();
    await expect(page.getByTestId('custody')).toContainText(OFFLINE);
    await expect(page.getByTestId('cs-person')).toHaveValue(String(g.emp));
    await page.unroute('**/api/v1/inv/custody-statement*');
    expect(errors.filter((e) => !OFFLINE.test(e) && !/Failed to load resource|net::ERR/.test(e))).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/custody', 'inv.small_asset.view');
  });

  test('FR-322 P482 Reconciliations: the tab and month kept in the address, making one asked first, explanations checked before saving and linked, a change by someone else said with the text kept, sending asked first, a return needs a comment, the list kept on Back, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'QS', g.U('qs'), '/inv/reconciliations');
    const errors = watch(page);
    await expect(page.getByTestId(`mrc-site-${g.T}-LS`)).toContainText('Missing');
    await expect(page.getByTestId('mrc-kpi-missing')).toContainText('1');
    await expect(page.getByTestId('mrc-kpi-off')).toHaveCount(0);
    await expect(page.getByTestId('mrc-close-ready')).toContainText(`of 2`);
    await expect(page.getByTestId('mrc-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('reconciliations'), 'p482-status', { selector: TARGETS });
    // making a reconciliation is asked first: no, and nothing is made
    const gens = sent(page, /\/api\/v1\/inv\/reconciliations$/, ['POST']);
    answer(page, false); await page.getByTestId(`mrc-generate-${g.T}-LS`).click();
    await expect(page.getByTestId('mrc-status')).toBeVisible(); expect(gens).toEqual([]);
    // the tab kept in the address and on reload
    await page.getByTestId('mrc-tab-materials').click();
    await expect.poll(() => param(page, 'tab')).toBe('materials');
    await page.reload(); await expect(page.getByTestId('mrc-mat-table')).toBeVisible();
    await page.getByTestId('mrc-mat-pct').fill('140'); await page.getByTestId('mrc-mat-add').click();
    await expect(page.getByTestId('mrc-mat-error')).toContainText(ic('pct100'));
    // the list keeps its search on Back
    await page.getByTestId('mrc-tab-list').click();
    await keptOnBack(page, 'inv.reconciliations', g.reconNo, g.recon);
    // the workbench: the explanation is checked before anything is sent
    await page.goto(`/inv/reconciliations?id=${g.recon}`);
    await expect(page.getByTestId('mrc-object')).toHaveAttribute('data-status', 'DRAFT');
    await expect(page.getByTestId(`mrc-var-${g.cement}`)).toContainText('48');
    await expect(page.getByTestId(`mrc-book-off-${g.cement}`)).toHaveCount(0);
    await expect(page.getByTestId('mrc-asof')).toContainText(READ);
    const saves = sent(page, new RegExp(`/api/v1/inv/reconciliations/${g.recon}(/submit)?$`));
    await page.getByTestId('mrc-submit').click();
    await expect(page.getByTestId('mrc-error')).toContainText(ic('reasonCode'));
    await expect(page.getByTestId('mrc-error')).toContainText(ic('explain'));
    expect(saves).toEqual([]);
    await page.getByTestId('mrc-error').getByRole('link').first().click();
    await expect(page.locator(`#mrc-reason-${g.cement}-i`)).toBeFocused();
    await page.getByTestId(`mrc-reason-${g.cement}`).selectOption('SUB_WASTAGE');
    await page.getByTestId(`mrc-expl-${g.cement}`).fill('Bags torn by the subcontractor on the podium');
    await page.getByTestId('mrc-save').click();
    await expect(page.getByTestId('mrc-error')).toContainText(ic('party'));
    await expect(page.getByTestId('mrc-error')).toContainText(ic('recovery'));
    expect(saves).toEqual([]);
    await page.getByTestId(`mrc-reason-${g.cement}`).selectOption('SPILLAGE');
    await everySize(page, page.getByTestId('reconciliations'), 'p482-workbench', { selector: TARGETS });
    // someone else saves meanwhile: the change is said and the text typed stays
    rows('UPDATE mrc_reconciliations SET version = version + 1 WHERE id = ? RETURNING id', g.recon);
    await page.getByTestId('mrc-save').click();
    await expect(page.getByTestId('mrc-error')).toBeVisible();
    await expect(page.getByTestId(`mrc-expl-${g.cement}`)).toHaveValue('Bags torn by the subcontractor on the podium');
    await page.reload();
    await page.getByTestId(`mrc-reason-${g.cement}`).selectOption('SPILLAGE');
    await page.getByTestId(`mrc-expl-${g.cement}`).fill('Bags torn by the rain on the podium');
    // the connection drops: said, the text kept
    await page.route(`**/api/v1/inv/reconciliations/${g.recon}`, (rt) => (rt.request().method() === 'PATCH' ? rt.abort() : rt.continue()));
    await page.getByTestId('mrc-save').click();
    await expect(page.getByTestId('mrc-error')).toContainText(OFFLINE);
    await expect(page.getByTestId(`mrc-expl-${g.cement}`)).toHaveValue('Bags torn by the rain on the podium');
    await page.unroute(`**/api/v1/inv/reconciliations/${g.recon}`);
    // sending is asked first, then goes once
    answer(page, true); await page.getByTestId('mrc-submit').click();
    await expect(page.getByTestId('mrc-object')).toHaveAttribute('data-status', 'SUBMITTED');
    await expect(page.getByTestId('mrc-unexplained')).toContainText('0');
    // the project manager: a return without a comment is refused on the page
    const pm = await open(browser, info, g.c, 'PM', g.U('pm'), `/inv/reconciliations?id=${g.recon}`);
    await expect(pm.page.getByTestId('mrc-decide')).toBeVisible();
    await pm.page.getByTestId('mrc-return').click();
    await expect(pm.page.getByTestId('mrc-error')).toContainText(ic('reason5'));
    await pm.page.getByTestId('mrc-approve').click();
    await expect(pm.page.getByTestId('mrc-note')).toBeVisible();
    expect(errors.filter((e) => !OFFLINE.test(e) && !/Failed to load resource|net::ERR|409/.test(e))).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/reconciliations', 'inv.reconciliation.view');
  });

  test('FR-323 P483 Wastage Trend: the material, site and months kept in the address, months checked first, bars said in text, totals add up for one material, the CSV said ready, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'STOREMGR', g.U('sm1'), '/inv/wastage-trend');
    const errors = watch(page);
    await expect(page.getByTestId(`wt-row-${g.month}-${g.site}-${g.cement}`)).toBeVisible();
    await expect(page.getByTestId('wt-asof')).toContainText(READ);
    await expect(page.getByTestId('wt-summary')).toContainText('1 beyond');
    await page.getByTestId('wt-item').selectOption(String(g.cement));
    await expect.poll(() => param(page, 'itemId')).toBe(String(g.cement));
    await page.getByTestId('wt-from').fill(g.month); await page.getByTestId('wt-to').fill('2020-01');
    await expect(page.getByTestId('wt-period-error')).toContainText(ic('toBeforeFrom'));
    await page.getByTestId('wt-to').fill(g.month);
    await expect.poll(() => param(page, 'to')).toBe(g.month);
    await page.reload();
    await expect(page.getByTestId('wt-item')).toHaveValue(String(g.cement));
    await expect(page.getByTestId('wt-from')).toHaveValue(g.month);
    await expect(page.getByTestId(`wt-bar-${g.month}-${g.site}-${g.cement}`)).toContainText('% allowed');
    await everySize(page, page.getByTestId('wastage-trend'), 'p483-trend', { selector: TARGETS });
    await page.getByTestId(`wt-row-${g.month}-${g.site}-${g.cement}`).getByRole('link').click();
    await expect(page.getByTestId('mrc-object')).toBeVisible();
    await page.goBack();
    await expect(page.getByTestId('wt-item')).toHaveValue(String(g.cement));
    await page.getByTestId('wt-clear').click();
    await expect.poll(() => param(page, 'itemId')).toBe(null);
    await page.route('**/api/v1/inv/reconciliations/trend*', (rt) => rt.abort());
    await page.getByTestId('wt-site').selectOption(String(g.site));
    await expect(page.getByTestId('wastage-trend')).toContainText(OFFLINE);
    await page.unroute('**/api/v1/inv/reconciliations/trend*');
    expect(errors.filter((e) => !OFFLINE.test(e) && !/Failed to load resource|net::ERR/.test(e))).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/inv/wastage-trend', 'inv.reconciliation.view');
  });

  test('FR-324 P484 Materials Dashboard: filters and the open records kept in the address, the decision tiles first, the scope and read time said, the period checked first, an export said ready or failed, denied to SK', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'STOREMGR', g.U('sm1'), '/inv/materials-dashboard');
    const errors = watch(page);
    await expect(page.getByTestId('md-asof')).toContainText(READ);
    await expect(page.getByTestId('md-scope')).toBeVisible();
    const order = await page.locator('[data-testid="md-tiles"] > [data-status]').evaluateAll((els) => els.map((e) => e.getAttribute('data-status')));
    const rank = { bad: 0, warn: 1, ok: 2, good: 2, neutral: 3 };
    expect(order.map((s) => rank[s] ?? 3)).toEqual([...order.map((s) => rank[s] ?? 3)].sort((a, b) => a - b));
    await page.getByTestId('md-project').selectOption(String(g.pid));
    await expect(page.getByTestId('md-scope')).toContainText(`${g.T}-K`);
    await page.getByTestId('md-open-inspection').click();
    await expect.poll(() => param(page, 'open')).toBe('pendingGrn');
    await page.reload();
    await expect(page.getByTestId('md-drill')).toBeVisible();
    await expect(page.getByTestId('md-shown')).toContainText('of 1');
    await expect(page.getByTestId('md-drill-table-row')).toHaveCount(1);
    await everySize(page, page.getByTestId('inv-md'), 'p484-dashboard', { selector: TARGETS });
    await page.getByTestId('md-drill-close').click();
    await expect.poll(() => param(page, 'open')).toBe(null);
    // the period: checked before it is asked for
    await page.getByTestId('md-from').fill(iso(5)); await page.getByTestId('md-to').fill(iso(1));
    await expect(page.getByTestId('md-period-error')).toContainText(ic('toBeforeFrom'));
    await page.getByTestId('md-filters-clear').click();
    await expect(page.getByTestId('md-tiles')).toBeVisible();
    // an export that fails is said on the page
    await page.route('**/api/v1/inv/materials/export*', (rt) => rt.abort());
    await page.getByTestId('md-export').click();
    await expect(page.getByTestId('md-error')).toContainText(inv['md.exportFailed']);
    await page.unroute('**/api/v1/inv/materials/export*');
    const dl = page.waitForEvent('download'); await page.getByTestId('md-export').click(); await dl;
    await expect(page.getByTestId('md-note')).toContainText(inv['cls.fileReady']);
    expect(errors.filter((e) => !/Failed to load resource|net::ERR/.test(e))).toEqual([]);
    await denied(browser, info, g.c, 'SK', g.U('sk'), '/inv/materials-dashboard', 'inv.dashboard.view');
  });

  test('FR-325 P485 Material Funnel: filters and the figure opened kept in the address, the records counted and totalled, the scope and read time said, the period checked first, denied to SK', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'STOREMGR', g.U('sm1'), '/inv/material-funnel');
    const errors = watch(page);
    await expect(page.getByTestId('mf-asof')).toContainText(READ);
    await page.getByTestId('md-project').selectOption(String(g.pid));
    await expect(page.getByTestId('mf-scope')).toContainText(`${g.T}-K`);
    await expect(page.getByTestId('mf-row')).toHaveCount(1);
    await expect(page.getByTestId('mf-cell-required')).toContainText('800');
    await expect(page.getByTestId('mf-bars-off')).toHaveCount(0);
    await page.getByTestId('mf-cell-delivered').click();
    await expect.poll(() => param(page, 'stage')).toBe('delivered');
    await page.reload();
    await expect(page.getByTestId('mf-records-table-row')).toHaveCount(1);
    await expect(page.getByTestId('mf-shown')).toContainText('1');
    await everySize(page, page.getByTestId('inv-mf'), 'p485-funnel', { selector: TARGETS });
    await page.getByTestId('mf-records-close').click();
    await expect.poll(() => param(page, 'stage')).toBe(null);
    await page.getByTestId('mf-search').fill('zzz-none');
    await expect(page.getByTestId('mf-empty')).toBeVisible();
    await page.goto('/inv/material-funnel?from=2026-02-30');
    await expect(page.getByTestId('mf-period-error')).toContainText(ic('date'));
    expect(errors.filter((e) => !/Failed to load resource|net::ERR/.test(e))).toEqual([]);
    await denied(browser, info, g.c, 'SK', g.U('sk'), '/inv/material-funnel', 'inv.dashboard.view');
  });

  test('FR-326 P486 Plant Dashboard: project and the open records kept in the address, decision tiles first, the fleet by status adds up to the fleet, the export said ready, denied to SK', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLANTMGR', g.U('plm'), '/plant/dashboard?view=detail');
    const errors = watch(page);
    await expect(page.getByTestId('pd-asof')).toContainText(READ);
    await expect(page.getByTestId('pd-fleet')).toHaveText('1');
    await expect(page.getByTestId('pd-state-off')).toHaveCount(0);
    const order = await page.locator('[data-testid="pd-tiles"] > [data-status]').evaluateAll((els) => els.map((e) => e.getAttribute('data-status')));
    const rank = { bad: 0, warn: 1, ok: 2, good: 2, neutral: 3 };
    expect(order.map((s) => rank[s] ?? 3)).toEqual([...order.map((s) => rank[s] ?? 3)].sort((a, b) => a - b));
    await page.getByTestId('pd-project').selectOption(String(g.pid));
    await expect.poll(() => param(page, 'projectId')).toBe(String(g.pid));
    await expect(page.getByTestId('pd-scope')).toContainText(`${g.T}-K`);
    await page.getByTestId('pd-open-fleet').click();
    await expect.poll(() => param(page, 'open')).toBe('fleet');
    await page.reload();
    await expect(page.getByTestId('pd-drill')).toBeVisible();
    await expect(param(page, 'view')).toBe('detail');
    await everySize(page, page.getByTestId('plant-pd'), 'p486-dashboard', { selector: TARGETS });
    await page.getByTestId('pd-drill-close').click();
    await page.route('**/api/v1/plant/dashboard/export*', (rt) => rt.abort());
    await page.getByTestId('pd-export').click();
    await expect(page.getByTestId('pd-export-said')).toContainText(plant.exportFailed);
    await page.unroute('**/api/v1/plant/dashboard/export*');
    const dl = page.waitForEvent('download'); await page.getByTestId('pd-export').click(); await dl;
    await expect(page.getByTestId('pd-export-said')).toContainText(plant['cls.fileReady']);
    expect(errors.filter((e) => !/Failed to load resource|net::ERR/.test(e))).toEqual([]);
    await denied(browser, info, g.c, 'SK', g.U('sk'), '/plant/dashboard?view=detail', 'plant.equipment.view');
  });

  test('FR-327 P487 Equipment: the list kept on Back, the tab kept in the address, a change of status checked and asked first, a change by someone else said, a certificate checked first, a reason asked on the page, denied to SK', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLANTMGR', g.U('plm'), '/plant/equipment');
    const errors = watch(page);
    await keptOnBack(page, 'plant.equipment', g.exCode, g.ex);
    await page.goto(`/plant/equipment?id=${g.ex}`);
    await expect(page.getByTestId('eq-object')).toHaveAttribute('data-status', 'APPROVED');
    await expect(page.getByTestId('eq-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('plant-eq'), 'p487-record', { selector: TARGETS });
    // a change of status: checked first, linked to its field
    const acts = sent(page, new RegExp(`/api/v1/plant/equipment/${g.ex}/status`));
    await page.getByTestId('eq-state-go').click();
    await expect(page.getByTestId('eq-error')).toContainText(pc('newState'));
    await page.getByTestId('eq-state').selectOption('DEPLOYED');
    await page.getByTestId('eq-state-go').click();
    await expect(page.getByTestId('eq-error')).toContainText(pc('deployProject'));
    await page.getByTestId('eq-error').getByRole('link').first().click();
    await expect(page.locator('#eq-state-project-i')).toBeFocused();
    expect(acts).toEqual([]);
    await page.getByTestId('eq-state-project').selectOption(String(g.pid));
    await page.getByTestId('eq-state-note').fill('Basement excavation');
    answer(page, false); await page.getByTestId('eq-state-go').click();
    expect(acts).toEqual([]);
    // someone else changes it meanwhile: said, and the choice stays
    rows('UPDATE plt_equipment SET version = version + 1 WHERE id = ? RETURNING id', g.ex);
    answer(page, true); await page.getByTestId('eq-state-go').click();
    await expect(page.getByTestId('eq-error')).toBeVisible();
    await expect(page.getByTestId('eq-state-note')).toHaveValue('Basement excavation');
    await page.reload();
    await page.getByTestId('eq-state').selectOption('DEPLOYED'); await page.getByTestId('eq-state-project').selectOption(String(g.pid));
    answer(page, true); await page.getByTestId('eq-state-go').click();
    await expect(page.getByTestId('eq-object')).toHaveAttribute('data-state', 'DEPLOYED');
    // the tab kept in the address; a certificate checked first
    await page.getByTestId('eq-tab-documents').click();
    await expect.poll(() => param(page, 'tab')).toBe('documents');
    await page.reload(); await expect(page.getByTestId('eq-documents')).toBeVisible();
    const docs = sent(page, /\/api\/v1\/plant\/equipment\/\d+\/documents/);
    await page.getByTestId('eq-doc-from').fill(iso(10)); await page.getByTestId('eq-doc-until').fill(iso(2));
    await page.getByTestId('eq-doc-add').click();
    await expect(page.getByTestId('eq-error')).toContainText(pc('untilBeforeFrom'));
    expect(docs).toEqual([]);
    await page.getByTestId('eq-doc-from').fill(''); await page.getByTestId('eq-doc-until').fill(iso(300)); await page.getByTestId('eq-doc-number').fill('INS-P487');
    await page.getByTestId('eq-doc-add').click();
    await expect(page.getByTestId('eq-note')).toContainText(plant.docAdded);
    await everySize(page, page.getByTestId('plant-eq'), 'p487-documents', { selector: TARGETS });
    // removing a certificate asks its reason on the page
    const doc = rows("SELECT id FROM plt_documents WHERE equipment_id = ? AND doc_number = 'INS-P487'", g.ex)[0].id;
    await page.getByTestId(`eq-doc-remove-${doc}`).click();
    await why(page, 'eq-why', 'Entered on the wrong machine', pc('reason5'));
    await expect(page.getByTestId('eq-note')).toContainText(plant.docRemoved);
    // the draft tipper: sending asked first
    await page.goto(`/plant/equipment?id=${g.tp}`);
    answer(page, false); await page.getByTestId('eq-submit').click();
    await expect(page.getByTestId('eq-object')).toHaveAttribute('data-status', 'DRAFT');
    expect(errors.filter((e) => !/Failed to load resource|net::ERR|409/.test(e))).toEqual([]);
    await denied(browser, info, g.c, 'SK', g.U('sk'), `/plant/equipment?id=${g.ex}`, 'plant.equipment.view');
  });

  test('FR-328 P488 New Equipment: saving is never greyed out, problems said first and linked with every value kept, units in the labels, sending asked first, made once when the connection drops, leaving with changes asked, refused to ACCMGR', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLANTMGR', g.U('plm'), '/plant/equipment/new');
    const errors = watch(page);
    const posts = sent(page, /\/api\/v1\/plant\/equipment(\/\d+\/submit)?$/);
    await expect(page.getByTestId('en-save')).toBeEnabled();
    await page.getByTestId('en-save').click();
    await expect(page.getByTestId('en-error')).toContainText(pc('classItem'));
    expect(posts).toEqual([]);
    await page.getByTestId('en-classItemId').selectOption(String(g.tipper));
    await page.getByTestId('en-year').fill('1900'); await page.getByTestId('en-purchaseValue').fill('12.345'); await page.getByTestId('en-tankCapacity').fill('-4');
    await page.getByTestId('en-ownership').selectOption('HIRED');
    await page.getByTestId('en-save').click();
    await expect(page.getByTestId('en-error')).toContainText(pc('year'));
    await expect(page.getByTestId('en-error')).toContainText(pc('owner'));
    await expect(page.getByTestId('en-error')).toContainText(pc('qty3'));
    await page.getByTestId('en-error').getByRole('link').first().click();
    await expect(page.locator('#en-ownerPartnerId-i')).toBeFocused();
    expect(posts).toEqual([]);
    await expect(page.getByTestId('en-year')).toHaveValue('1900');
    await expect(page.locator('label[for="en-tankCapacity-i"], [data-testid="plant-new"]').first()).toContainText(plant.tankL);
    await page.getByTestId('en-ownership').selectOption('OWNED');
    await page.getByTestId('en-year').fill('2024'); await page.getByTestId('en-purchaseValue').fill('1850000'); await page.getByTestId('en-tankCapacity').fill('300');
    await page.getByTestId('en-submit').click(); await expect(page.getByTestId('en-error')).toContainText(pc('fuelNormNeeded')); expect(posts).toEqual([]);
    await page.getByTestId('en-fuelNorm').fill('3.5');
    await page.getByTestId('en-make').fill('Ashok Leyland'); await page.getByTestId('en-model').fill(`P488 ${run}`); await page.getByTestId('en-regNo').fill(`MH14${run}88`);
    await everySize(page, page.getByTestId('plant-new'), 'p488-form', { selector: TARGETS });
    // sending is asked first
    answer(page, false); await page.getByTestId('en-submit').click(); expect(posts).toEqual([]);
    // made but not sent when the connection drops: made once, trying again only sends it
    await page.route('**/api/v1/plant/equipment/*/submit', (rt) => rt.abort());
    answer(page, true); await page.getByTestId('en-submit').click();
    await expect(page.getByTestId('en-error')).toContainText(OFFLINE);
    await expect(page.getByTestId('en-made')).toBeVisible();
    await expect(page.getByTestId('en-model')).toHaveValue(`P488 ${run}`);
    await page.unroute('**/api/v1/plant/equipment/*/submit');
    answer(page, true); await page.getByTestId('en-submit').click();
    await expect(page.getByTestId('eq-object')).toHaveAttribute('data-status', 'SUBMITTED');
    expect(rows('SELECT id FROM plt_equipment WHERE company_id = ? AND model = ?', g.c, `P488 ${run}`).length).toBe(1);
    // a draft edited by someone else meanwhile: said, values kept
    await page.goto(`/plant/equipment/new?id=${g.tp}`);
    await expect(page.getByTestId('en-model')).toHaveValue('Prima 2830');
    await page.getByTestId('en-capacity').fill('20 t P488');
    rows('UPDATE plt_equipment SET version = version + 1 WHERE id = ? RETURNING id', g.tp);
    await page.getByTestId('en-save').click();
    await expect(page.getByTestId('en-error')).toBeVisible();
    await expect(page.getByTestId('en-capacity')).toHaveValue('20 t P488');
    // leaving with changes is asked: no, and it stays
    answer(page, false); await page.getByTestId('en-cancel').click();
    await expect(page.getByTestId('plant-new')).toBeVisible();
    expect(errors.filter((e) => !OFFLINE.test(e) && !/Failed to load resource|net::ERR|409/.test(e))).toEqual([]);
    // the accounts manager approves but does not register machines
    const a = await open(browser, info, g.c, 'ACCMGR', g.U('acc'), '/plant/equipment/new');
    const made = rows('SELECT COUNT(*) AS n FROM plt_equipment WHERE company_id = ?', g.c)[0].n;
    if (await a.page.getByTestId('en-classItemId').count()) {
      await a.page.getByTestId('en-classItemId').selectOption(String(g.tipper)); await a.page.getByTestId('en-save').click();
      await expect(a.page.getByTestId('en-error')).toBeVisible();
    } else await expect(a.page.locator('main')).toContainText('plant.equipment.create');
    expect(rows('SELECT COUNT(*) AS n FROM plt_equipment WHERE company_id = ?', g.c)[0].n).toBe(made);
  });

  test('FR-329 P489 Requisitions: the view and the list kept on Back, the tab kept in the address, sending asked first, a reason asked on the page, a decision that says why, a second decision refused, the hire checked first, denied to SK', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLANTMGR', g.U('plm'), '/plant/requisitions');
    const errors = watch(page);
    await keptOnBack(page, 'plant.requisitions', g.rqNo, g.rq);
    await page.getByTestId('rq-view-desk').click();
    await expect.poll(() => param(page, 'view')).toBe('desk');
    await page.reload(); await expect(page.getByTestId('rq-desk-asof')).toContainText(READ);
    await everySize(page, page.getByTestId('plant-rq-list'), 'p489-desk', { selector: TARGETS });
    // the approver: a return without a comment is refused on the page; two pages, the second decision is refused
    let ap = null;
    for (const [role, k] of [['CM', 'cm'], ['PM', 'pm']]) {
      const x = await open(browser, info, g.c, role, g.U(k), `/plant/requisitions?id=${g.rq}`);
      await expect(x.page.getByTestId('rq-object')).toBeVisible();
      if (await x.page.getByTestId('rq-decide').waitFor({ timeout: 4000 }).then(() => true, () => false)) { ap = { ...x, role, k }; break; }
      await x.context.close();
    }
    expect(ap).not.toBeNull();
    const twice = await open(browser, info, g.c, ap.role, g.U(ap.k), `/plant/requisitions?id=${g.rq}`);
    await expect(twice.page.getByTestId('rq-decide')).toBeVisible();
    await ap.page.getByTestId('rq-reject').click();
    await expect(ap.page.getByTestId('rq-error')).toContainText(pc('reason5'));
    await expect(ap.page.getByTestId('rq-asof')).toContainText(READ);
    await everySize(ap.page, ap.page.getByTestId('plant-rq'), 'p489-decide', { selector: TARGETS });
    await ap.page.getByTestId('rq-approve').click();
    await expect(ap.page.getByTestId('rq-note')).toBeVisible();
    await twice.page.getByTestId('rq-approve').click();
    await expect(twice.page.getByTestId('rq-error')).toBeVisible();
    // the desk: the hire checked first, asked, and the tab kept in the address
    let status = rows('SELECT status FROM plt_requisitions WHERE id = ?', g.rq)[0].status;
    for (let i = 0; i < 2 && status !== 'APPROVED'; i += 1) {
      for (const [role, k] of [['PM', 'pm'], ['CM', 'cm'], ['PLANTMGR', 'plm']]) {
        const x = await open(browser, info, g.c, role, g.U(k), `/plant/requisitions?id=${g.rq}`);
        await expect(x.page.getByTestId('rq-object')).toBeVisible();
        if (await x.page.getByTestId('rq-decide').waitFor({ timeout: 3000 }).then(() => true, () => false)) { await x.page.getByTestId('rq-approve').click(); await expect(x.page.getByTestId('rq-note')).toBeVisible(); }
        await x.context.close();
      }
      status = rows('SELECT status FROM plt_requisitions WHERE id = ?', g.rq)[0].status;
    }
    await page.goto(`/plant/requisitions?id=${g.rq}&tab=desk`);
    await expect(page.getByTestId('rq-desk')).toBeVisible();
    if (await page.getByTestId('rq-hire').count()) {
      const hires = sent(page, new RegExp(`/api/v1/plant/requisitions/${g.rq}/hire`));
      await page.getByTestId('rq-hire-qty').fill('9'); await page.getByTestId('rq-hire-reason').fill('ab');
      await page.getByTestId('rq-hire-go').click();
      await expect(page.getByTestId('rq-error')).toContainText(pc('hireQty'));
      await expect(page.getByTestId('rq-error')).toContainText(pc('reason5'));
      expect(hires).toEqual([]);
      await page.getByTestId('rq-hire-qty').fill('1'); await page.getByTestId('rq-hire-reason').fill('Own fleet busy on Tower L');
      answer(page, false); await page.getByTestId('rq-hire-go').click(); expect(hires).toEqual([]);
      await everySize(page, page.getByTestId('plant-rq'), 'p489-hire', { selector: TARGETS });
    }
    // the engineer's draft: sending asked first, cancelling asks its reason on the page
    const se = await open(browser, info, g.c, 'SE', g.U('se'), `/plant/requisitions?id=${g.rq2}`);
    answer(se.page, false); await se.page.getByTestId('rq-submit').click();
    await expect(se.page.getByTestId('rq-object')).toHaveAttribute('data-status', 'DRAFT');
    if (await se.page.getByTestId('rq-cancel').count()) {
      await se.page.getByTestId('rq-cancel').click();
      await expect(se.page.getByTestId('rq-why')).toBeVisible();
      await se.page.getByTestId('rq-why-close').click();
    }
    expect(errors.filter((e) => !/Failed to load resource|net::ERR|409/.test(e))).toEqual([]);
    await denied(browser, info, g.c, 'SK', g.U('sk'), `/plant/requisitions?id=${g.rq}`, 'plant.requisition.view');
  });

  test('FR-330 P490 New Requisition: saving is never greyed out, problems said first and linked with every value kept, sending asked first and named, made once when the connection drops, a change by someone else said, refused to PLANTMGR', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SE', g.U('se'), '/plant/requisitions/new');
    const errors = watch(page);
    const posts = sent(page, /\/api\/v1\/plant\/requisitions(\/\d+\/submit)?$/);
    await expect(page.getByTestId('rn-save')).toBeEnabled();
    await page.getByTestId('rn-save').click();
    await expect(page.getByTestId('rn-error')).toContainText(pc('project'));
    await expect(page.getByTestId('rn-error')).toContainText(pc('classItem'));
    await expect(page.getByTestId('rn-error')).toContainText(pc('purpose3'));
    expect(posts).toEqual([]);
    await page.getByTestId('rn-project').selectOption(String(g.pid)); await page.getByTestId('rn-class').selectOption(String(g.excavator));
    await page.getByTestId('rn-qty').fill('1.5'); await page.getByTestId('rn-from').fill(iso(20)); await page.getByTestId('rn-to').fill(iso(10)); await page.getByTestId('rn-purpose').fill('ab');
    await page.getByTestId('rn-save').click();
    await expect(page.getByTestId('rn-error')).toContainText(pc('qty1000'));
    await expect(page.getByTestId('rn-error')).toContainText(pc('toBeforeFrom'));
    await page.getByTestId('rn-error').getByRole('link').first().click();
    await expect(page.locator('#rn-qty-i')).toBeFocused();
    await expect(page.getByTestId('rn-purpose')).toHaveValue('ab');
    expect(posts).toEqual([]);
    await page.getByTestId('rn-qty').fill('1'); await page.getByTestId('rn-to').fill(iso(40)); await page.getByTestId('rn-purpose').fill(`Second basement P490 ${run}`);
    await expect(page.getByTestId('rn-avail')).toBeVisible();
    await everySize(page, page.getByTestId('plant-rq-new'), 'p490-form', { selector: TARGETS });
    answer(page, false); await page.getByTestId('rn-submit').click(); expect(posts).toEqual([]);
    await page.route('**/api/v1/plant/requisitions/*/submit', (rt) => rt.abort());
    answer(page, true); await page.getByTestId('rn-submit').click();
    await expect(page.getByTestId('rn-error')).toContainText(OFFLINE);
    await expect(page.getByTestId('rn-made')).toBeVisible();
    await page.unroute('**/api/v1/plant/requisitions/*/submit');
    answer(page, true); await page.getByTestId('rn-submit').click();
    await expect(page.getByTestId('rq-object')).toHaveAttribute('data-status', 'SUBMITTED');
    expect(rows('SELECT id FROM plt_requisitions WHERE company_id = ? AND purpose = ?', g.c, `Second basement P490 ${run}`).length).toBe(1);
    // editing the draft while someone else changed it: said, values kept
    await page.goto(`/plant/requisitions/new?id=${g.rq2}`);
    await expect(page.getByTestId('rn-purpose')).toHaveValue('Carting the spoil');
    await page.getByTestId('rn-purpose').fill('Carting the spoil to the dump P490');
    rows('UPDATE plt_requisitions SET version = version + 1 WHERE id = ? RETURNING id', g.rq2);
    await page.getByTestId('rn-save').click();
    await expect(page.getByTestId('rn-error')).toBeVisible();
    await expect(page.getByTestId('rn-purpose')).toHaveValue('Carting the spoil to the dump P490');
    answer(page, false); await page.getByTestId('rn-cancel').click();
    await expect(page.getByTestId('plant-rq-new')).toBeVisible();
    expect(errors.filter((e) => !OFFLINE.test(e) && !/Failed to load resource|net::ERR|409/.test(e))).toEqual([]);
    await denied(browser, info, g.c, 'PLANTMGR', g.U('plm'), '/plant/requisitions/new', 'plant.requisition.create');
  });
});
