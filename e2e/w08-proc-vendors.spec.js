import { test, expect } from '@playwright/test';
import { everySize, open, watch } from './cls-page-helpers.js';
import { procVendorsSeed } from './w06-pages-seed.js';
import en from '../src/shared/i18n/locales/en/proc.js';

// Parts 15.07 to 15.10 (inspections, shipments, prequalification, the approved vendor list, scorecards and ranking, rate intelligence, exposure and survey, the procurement dashboard) through the
// procurement routes of W07 (M-PROC). Development-header mode (port 3100). The CLS checks of P431 Inspections, P432 Shipments, P433 Prequalifications, P434 Approved Vendor List, P435 Vendor
// Scorecards, P436 Vendor Ranking, P437 Rate Intelligence, P438 Rate Exposure, P439 Market Survey and P440 Procurement Dashboard: each figure the server's (the recipes of e2e/proc-xpd, proc-vnd,
// proc-rti and proc-ana), each list's search kept in the address and on Back, report and overview parameters in the address, every form's problems said before anything is sent, sending asked
// first, reasons asked on the page, tiles and totals reconciled with their rows, no data told apart from zero, a lost connection said, a role that may not open the page, and three sizes.
test.use({ actionTimeout: 15_000 });
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const run = Date.now().toString(36).slice(-4).toUpperCase();
const DATE = /\d{2}[- ][A-Z][a-z]{2}[- ]\d{4}/;
const READ = /read on \d{2}-[A-Z][a-z]{2}-\d{4} at \d{2}:\d{2}/i;
const OFFLINE = /could not be reached|cannot reach the server/i;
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
async function keptOnBack(page, listCode, q, id, param = 'id') {
  const list = page.getByTestId(`list-${listCode}`);
  await list.locator('.lr-search').fill(q);
  await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe(q);
  await expect(list.getByTestId(`row-${id}`)).toBeVisible();
  await list.getByTestId(`row-${id}`).getByRole('link').first().click();
  await expect(page).toHaveURL(new RegExp(`${param}=\\d+`));
  await page.goBack();
  await expect(page.getByTestId(`list-${listCode}`).locator('.lr-search')).toHaveValue(q);
  await expect(page.getByTestId(`list-${listCode}`).getByTestId(`row-${id}`)).toBeVisible();
}
async function printLost(page, route, button, where) {
  await page.route(route, (r) => r.abort());
  await page.getByTestId(button).click();
  await expect(page.getByTestId(where)).toContainText(OFFLINE);
  await page.unroute(route);
}

test.beforeEach(async ({ browserName: _b }, info) => { test.skip(info.project.name === 'mobile', 'each scenario checks the three sizes itself'); test.setTimeout(300_000); });

test.describe('inspections, shipments, vendors, rates and the procurement dashboard', () => {
  test.describe.configure({ mode: 'serial' });
  let g;
  test.beforeAll(async ({ request }) => { test.setTimeout(240_000); g = await procVendorsSeed(request, `W8V${run}`); });

  test('FR-271 P431 Inspections: the search kept on Back, a result checked before it is sent, sending for the release note asked first, a return without a reason refused, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'QCE', g.U('qce'), '/proc/inspections');
    const errors = watch(page);
    await expect(page.getByTestId('list-proc.inspections')).toContainText(g.inspNo);
    await everySize(page, page.getByTestId('proc-in'), 'p431-list', { selector: TARGETS });
    await keptOnBack(page, 'proc.inspections', g.inspNo, g.insp);
    await page.goto(`/proc/inspections?id=${g.insp}`);
    await expect(page.getByTestId('in-object')).toHaveAttribute('data-status', 'DRAFT');
    await expect(page.getByTestId('in-asof')).toContainText(READ);
    await expect(page.getByTestId('in-punch-none')).toBeVisible();
    // passed with punch points, none named and the date tomorrow: said, nothing sent
    const out = sent(page, /\/inspections\/\d+\/result/);
    await page.getByTestId('in-date').fill(iso(1));
    await page.getByTestId('in-result-select').selectOption('PASSED_WITH_PUNCH');
    await page.getByTestId('in-record-save').click();
    await expect(page.getByTestId('in-error')).toContainText(said('dateNotFuture'));
    await expect(page.getByTestId('in-error')).toContainText(said('punchNeeded'));
    expect(out).toEqual([]);
    await page.getByTestId('in-error').getByRole('link').last().click();
    await expect(page.locator('#in-punch-i')).toBeFocused();
    await page.getByTestId('in-date').fill(iso(0));
    await page.getByTestId('in-punch-text').fill('Paint touch-up on the frame\nNameplate missing');
    await page.getByTestId('in-record-save').click();
    await expect(page.getByTestId('in-note')).toBeVisible();
    await expect(page.getByTestId('in-punch-row')).toHaveCount(2);
    await expect(page.getByTestId('in-punch-row').first().locator('th[scope=row]')).toContainText('Paint');
    // sending for the release note is asked first; dismissed, nothing goes
    const sub = sent(page, /\/inspections\/\d+\/submit/);
    let asked = answer(page, false); await page.getByTestId('in-submit').click();
    expect(await asked).toContain(g.inspNo); expect(sub).toEqual([]);
    asked = answer(page, true); await page.getByTestId('in-submit').click(); await asked;
    await expect(page.getByTestId('in-object')).toHaveAttribute('data-status', 'SUBMITTED');
    await everySize(page, page.getByTestId('proc-in'), 'p431-object', { selector: TARGETS });
    // the second quality engineer: a return without a reason is refused on the page
    const r = await open(browser, info, g.c, 'QCE', g.U('qce2'), `/proc/inspections?id=${g.insp2}`);
    await expect(r.page.getByTestId('in-decide')).toBeVisible();
    await expect(r.page.getByTestId('in-approve')).toHaveText(en['x.release']);
    const dec = sent(r.page, /\/workflow\/tasks\/\d+\/act/);
    await r.page.getByTestId('in-return').click();
    await expect(r.page.getByTestId('in-error')).toContainText(said('reason5'));
    expect(dec).toEqual([]);
    await r.page.getByTestId('in-approve').click();
    await expect(r.page.getByTestId('in-note')).toBeVisible();
    await expect(r.page.getByTestId('in-history').locator('tbody th[scope=row]').first()).toContainText(DATE);
    // the call form: nothing chosen and lengths over the server's, said first
    await page.goto('/proc/inspections?new=1');
    const made = sent(page, /\/proc\/inspections$/);
    await page.getByTestId('inn-inspector').fill('i'.repeat(80));
    await page.getByTestId('inn-save').click();
    await expect(page.getByTestId('inn-error')).toContainText(said('chooseOrder'));
    expect(made).toEqual([]);
    await everySize(page, page.getByTestId('proc-in-form'), 'p431-form', { selector: TARGETS });
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/proc/inspections', 'proc.inspection.view');
    expect(errors).toEqual([]);
  });

  test('FR-272 P432 Shipments: the search kept on Back, a dispatch checked and its clearance refusal said, tracking needs something, delivering asked first, the form against the balance, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PROCIC', g.U('ic'), '/proc/shipments');
    const errors = watch(page);
    await expect(page.getByTestId('list-proc.shipments')).toContainText(g.shNo);
    await everySize(page, page.getByTestId('proc-sh'), 'p432-list', { selector: TARGETS });
    await keptOnBack(page, 'proc.shipments', g.shNo, g.sh);
    await page.goto(`/proc/shipments?id=${g.sh}`);
    await expect(page.getByTestId('sh-object')).toHaveAttribute('data-status', 'PLANNED');
    await expect(page.getByTestId('sh-asof')).toContainText(READ);
    await expect(page.getByTestId('sh-total')).toHaveText('100');
    await expect(page.getByTestId('sh-events-none')).toBeVisible();
    // an arrival before the dispatch: said, nothing sent
    const out = sent(page, /\/shipments\/\d+\/dispatch/);
    await page.getByTestId('sh-date').fill(iso(10));
    await page.getByTestId('sh-eta-input').fill(iso(5));
    await page.getByTestId('sh-dispatch-go').click();
    await expect(page.getByTestId('sh-error')).toContainText(said('etaBeforeDispatch'));
    expect(out).toEqual([]);
    // the inspection is mandatory and no release note is issued: the server refuses, the shipment stays planned
    await page.getByTestId('sh-date').fill(iso(0));
    await page.getByTestId('sh-dispatch-go').click();
    await expect(page.getByTestId('sh-error')).toContainText(/CP-PROC-07|release note/i);
    await expect(page.getByTestId('sh-object')).toHaveAttribute('data-status', 'PLANNED');
    await everySize(page, page.getByTestId('proc-sh'), 'p432-object', { selector: TARGETS });
    // the one on its way: an empty event is refused; a place goes through and the event says India time
    await page.goto(`/proc/shipments?id=${g.sh2}`);
    await expect(page.getByTestId('sh-object')).toHaveAttribute('data-status', 'IN_TRANSIT');
    const tr = sent(page, /\/shipments\/\d+\/track/);
    await page.getByTestId('sh-track-go').click();
    await expect(page.getByTestId('sh-error')).toContainText(said('trackSomething'));
    expect(tr).toEqual([]);
    await page.getByTestId('sh-where').fill('Nashik');
    await page.getByTestId('sh-track-go').click();
    await expect(page.getByTestId('sh-event')).toHaveCount(2);
    await expect(page.getByTestId('sh-event').first().locator('th[scope=row]')).toContainText(DATE);
    const del = sent(page, /\/shipments\/\d+\/deliver/);
    let asked = answer(page, false); await page.getByTestId('sh-deliver').click();
    expect(await asked).toContain(g.sh2No); expect(del).toEqual([]);
    asked = answer(page, true); await page.getByTestId('sh-deliver').click(); await asked;
    await expect(page.getByTestId('sh-object')).toHaveAttribute('data-status', 'DELIVERED');
    // the form: more than the balance and a permit missing, said first; the foot adds up what is to ship
    await page.goto(`/proc/shipments?new=1&project=${g.pid}&po=${g.po}`);
    await expect(page.getByTestId('shn-line')).toHaveCount(1);
    const made = sent(page, /\/proc\/shipments$/);
    await page.getByTestId('shn-qty').fill('999999');
    await expect(page.getByTestId('shn-total')).toHaveText('9,99,999');
    await page.getByTestId('shn-odc').check();
    await page.getByTestId('shn-save').click();
    await expect(page.getByTestId('shn-error')).toContainText(said('qtyBalance'));
    await expect(page.getByTestId('shn-error')).toContainText(said('permit'));
    await expect(page.getByTestId('shn-error')).toContainText(said('permitTo'));
    expect(made).toEqual([]);
    await everySize(page, page.getByTestId('proc-sh-form'), 'p432-form', { selector: TARGETS });
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/proc/shipments', 'proc.shipment.view');
    expect(errors).toEqual([]);
  });

  test('FR-273 P433 Prequalifications: the questionnaire reconciles, sending checked and asked first, a withdrawal reason on the page, a second open one refused with the form kept, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PROCIC', g.U('ic'), '/proc/prequalifications');
    const errors = watch(page);
    await expect(page.getByTestId('list-proc.prequalifications')).toContainText(g.pq2No);
    await everySize(page, page.getByTestId('proc-pq'), 'p433-list', { selector: TARGETS });
    await keptOnBack(page, 'proc.prequalifications', g.pq2No, g.pq2);
    await page.goto(`/proc/prequalifications?id=${g.pq}`);
    await expect(page.getByTestId('pq-object')).toHaveAttribute('data-status', 'APPROVED');
    await expect(page.getByTestId('pq-asof')).toContainText(READ);
    await expect(page.getByTestId('pq-weights')).toHaveText('100%');
    await expect(page.getByTestId('pq-score-foot')).toHaveText(await page.getByTestId('pq-score').innerText());
    await expect(page.getByTestId('pq-avl')).toContainText('WEST');
    if (await page.getByTestId('pq-print').count()) await printLost(page, '**/prequalifications/*/print', 'pq-print', 'pq-error');
    // Birla's draft: sending with two sections unscored and no validity is refused first
    await page.goto(`/proc/prequalifications?new=1&edit=${g.pq2}`);
    await expect(page.getByTestId('pqn-asof')).toContainText(READ);
    const out = sent(page, /\/prequalifications/);
    await page.getByTestId('pqn-send').click();
    await expect(page.getByTestId('pqn-error')).toContainText(said('scoreAll'));
    await expect(page.getByTestId('pqn-error')).toContainText(said('validNeeded'));
    expect(out).toEqual([]);
    await page.getByTestId('pqn-score-CERTIFICATIONS').fill('70'); await page.getByTestId('pqn-score-REFERENCES').fill('70');
    await expect(page.getByTestId('pqn-weighted')).toHaveText('77%');
    await page.getByTestId('pqn-valid').fill(iso(365));
    let asked = answer(page, false); await page.getByTestId('pqn-send').click(); await asked; expect(out).toEqual([]);
    asked = answer(page, true); await page.getByTestId('pqn-send').click(); await asked;
    await expect(page.getByTestId('pq-object')).toHaveAttribute('data-status', 'SUBMITTED');
    await expect(page.getByTestId('pq-score')).toHaveText('77%');
    // withdrawing asks the reason on the page, never a browser prompt
    await page.getByTestId('pq-withdraw').click();
    await page.getByTestId('pq-reason-panel').fill('no');
    await page.getByTestId('pq-reason-panel-go').click();
    await expect(page.getByTestId('pq-reason-panel-error')).toBeVisible();
    await page.getByTestId('pq-reason-panel').fill('The capacity figures are checked again');
    await page.getByTestId('pq-reason-panel-go').click();
    await expect(page.getByTestId('pq-object')).not.toHaveAttribute('data-status', 'SUBMITTED');
    await everySize(page, page.getByTestId('proc-pq'), 'p433-object', { selector: TARGETS });
    // a second open prequalification of Birla: the server refuses and what was typed stays
    await page.goto('/proc/prequalifications?new=1');
    await page.getByTestId('pqn-vendor').selectOption({ label: `${g.T}-V2 · Birla Dealers` });
    await page.getByTestId('pqn-cat-CEMENT').check(); await page.getByTestId('pqn-regions').fill('EAST');
    await page.getByTestId('pqn-save').click();
    await expect(page.getByTestId('pqn-error')).toContainText(/open/i);
    await expect(page.getByTestId('pqn-regions')).toHaveValue('EAST');
    await everySize(page, page.getByTestId('proc-pq-form'), 'p433-form', { selector: TARGETS });
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/proc/prequalifications', 'proc.prequalification.view');
    expect(errors).toEqual([]);
  });

  test('FR-274 P434 Approved Vendor List: the tab and the search kept in the address, the suspensions tab empty said, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PM', g.U('pm'), '/proc/avl');
    const errors = watch(page);
    const list = page.getByTestId('list-proc.avl');
    await expect(list).toContainText('Ambuja Traders');
    await everySize(page, page.getByTestId('proc-avl'), 'p434-list', { selector: TARGETS });
    await list.locator('.lr-search').fill('Ambuja');
    await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe('Ambuja');
    await page.reload();
    await expect(page.getByTestId('list-proc.avl').locator('.lr-search')).toHaveValue('Ambuja');
    // the suspensions: the tab goes into the address and starts its list afresh
    await page.getByTestId('avl-tab-susp').click();
    await expect.poll(() => new URL(page.url()).searchParams.get('tab')).toBe('susp');
    expect(new URL(page.url()).searchParams.get('q')).toBeNull();
    await expect(page.getByTestId('avl-tab-susp')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('list-proc.avl_suspensions')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('avl-tab-susp')).toHaveAttribute('aria-pressed', 'true');
    await everySize(page, page.getByTestId('proc-avl'), 'p434-susp', { selector: TARGETS });
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/proc/avl', 'proc.avl.view');
    expect(errors).toEqual([]);
  });

  test('FR-275 P435 Vendor Scorecards: tiles match the table, not measured told from zero, a period, an input and an action checked first, a suspension proposed with its reason on the page and sent when asked', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PROCMGR', g.U('mgr'), `/proc/vendor-scorecards?partner=${g.v1}`);
    const errors = watch(page);
    await expect(page.getByTestId('vs-asof')).toContainText(READ);
    await expect(page.getByTestId('vs-periods-n')).toHaveText('1');
    await expect(page.getByTestId('vs-period-row')).toHaveCount(1);
    await expect(page.getByTestId('vs-total-n')).toHaveText(await page.getByTestId('vs-total-foot').innerText());
    await expect(page.getByTestId('vs-metric')).toHaveCount(6);
    await expect(page.locator('[data-testid=vs-metric][data-measured=no]')).toHaveCount(5);
    await expect(page.locator('[data-testid=vs-metric][data-measured=no]').first()).toContainText(en['v.notMeasured']);
    await expect(page.getByTestId('vs-weights')).toHaveText('100');
    await expect(page.getByTestId('vs-trend')).toContainText(g.period);
    await expect(page.getByTestId('vs-open-n')).toHaveText('0');
    await everySize(page, page.getByTestId('proc-vs'), 'p435-overview', { selector: TARGETS });
    const out = sent(page, /\/vendor-(scorecards|actions)/);
    await page.getByTestId('vs-period').fill('Q3-2026');
    await page.getByTestId('vs-compute-go').click();
    await expect(page.getByTestId('vs-error')).toContainText(said('period'));
    await page.getByTestId('vs-act-title').fill('Late dispatches');
    await page.getByTestId('vs-act-save').click();
    await expect(page.getByTestId('vs-error')).toContainText(said('carDue'));
    expect(out).toEqual([]);
    await page.getByTestId('vs-act-due').fill(iso(30));
    await page.getByTestId('vs-act-save').click();
    await expect(page.getByTestId('vs-action')).toHaveCount(1);
    await expect(page.getByTestId('vs-open-n')).toHaveText('1');
    // the safety officer: a value above 100 is refused first
    const h = await open(browser, info, g.c, 'HSEO', g.U('hse'), `/proc/vendor-scorecards?partner=${g.v1}`);
    await h.page.getByTestId('vs-in-value').fill('101');
    await h.page.getByTestId('vs-in-save').click();
    await expect(h.page.getByTestId('vs-error')).toContainText(said('score100'));
    // the suspension: its reason on the page, then sent when asked
    await page.getByTestId('vs-propose').click();
    await page.getByTestId('vs-reason-panel').fill('Repeated late dispatches this quarter');
    await page.getByTestId('vs-reason-panel-go').click();
    await expect(page.getByTestId('su-object')).toHaveAttribute('data-status', 'DRAFT');
    await expect(page.getByTestId('su-count')).toHaveText(String(await page.getByTestId('su-entry').count()));
    const sub = sent(page, /\/avl-suspensions\/\d+\/submit/);
    let asked = answer(page, false); await page.getByTestId('su-submit').click(); expect(await asked).toContain('Ambuja Traders'); expect(sub).toEqual([]);
    asked = answer(page, true); await page.getByTestId('su-submit').click(); await asked;
    await expect(page.getByTestId('su-object')).toHaveAttribute('data-status', 'SUBMITTED');
    await page.goto('/proc/vendor-scorecards');
    await expect(page.getByTestId('list-proc.vendor_scorecards')).toContainText('Ambuja Traders');
    await everySize(page, page.getByTestId('proc-vs'), 'p435-list', { selector: TARGETS });
    await denied(browser, info, g.c, 'BD', g.U('bd'), `/proc/vendor-scorecards?partner=${g.v1}`, 'proc.vendor_score.view');
    expect(errors).toEqual([]);
  });

  test('FR-276 P436 Vendor Ranking: the category in the address, the foot counts the rows and the rated, an empty category said, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PROCMGR', g.U('mgr'), '/proc/vendor-ranking');
    const errors = watch(page);
    await expect(page.getByTestId('vr-pick')).toBeVisible();
    await page.getByTestId('vr-category').selectOption({ label: 'Cement' });
    await expect.poll(() => new URL(page.url()).searchParams.get('categoryId')).toBe(String(g.cat));
    await expect(page.getByTestId('vr-row')).toHaveCount(1);
    await expect(page.getByTestId('vr-shown')).toHaveText('1');
    await expect(page.getByTestId('vr-rated')).toHaveText(String(await page.locator('[data-testid=vr-row][data-rated=yes]').count()));
    await expect(page.getByTestId('vr-row').locator('th[scope=row]')).toContainText('Ambuja Traders');
    await expect(page.getByTestId('vr-asof')).toContainText(READ);
    await page.reload();
    await expect(page.getByTestId('vr-row')).toHaveCount(1);
    await everySize(page, page.getByTestId('proc-vr'), 'p436-report', { selector: TARGETS });
    await page.getByTestId('vr-category').selectOption({ label: 'Steel' });
    await expect(page.getByTestId('vr-empty')).toBeVisible();
    await expect(page.getByTestId('vr-row')).toHaveCount(0);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/proc/vendor-ranking', 'proc.vendor_score.view');
    expect(errors).toEqual([]);
  });

  test('FR-277 P437 Rate Intelligence: tiles match the table, the item and the history search kept, a correction checked and asked first, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PROCMGR', g.U('mgr'), '/proc/rate-intelligence');
    const errors = watch(page);
    await expect(page.getByTestId('ri-asof')).toContainText(READ);
    await expect(page.getByTestId('ri-items')).toHaveText(String(await page.getByTestId('ri-item').count()));
    await expect(page.getByTestId('ri-items-shown')).toHaveText(await page.getByTestId('ri-items').innerText());
    await expect(page.getByTestId('ri-benchmark')).toContainText('400');
    await expect(page.getByTestId('ri-month').first().locator('th[scope=row]')).toContainText(/\d{4}-\d{2}/);
    await page.getByTestId('ri-pick').click();
    await expect.poll(() => new URL(page.url()).searchParams.get('item')).toBe(String(g.cement));
    await everySize(page, page.getByTestId('proc-ri'), 'p437-list', { selector: TARGETS });
    const list = page.getByTestId('list-proc.rate_observations');
    await list.locator('.lr-search').fill('Cement');
    await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe('Cement');
    await list.getByRole('link').first().click();
    await expect(page).toHaveURL(/obs=\d+/);
    await expect(page.getByTestId('ro-asof')).toContainText(READ);
    // a correction with no rate and a short reason: said first
    const out = sent(page, /\/rate-observations\/\d+\/correct/);
    await page.getByTestId('ri-correct-reason').fill('typo');
    await page.getByTestId('ri-correct-go').click();
    await expect(page.getByTestId('ri-obs-error')).toContainText(said('moneyAbove'));
    await expect(page.getByTestId('ri-obs-error')).toContainText(said('reason5'));
    await page.getByTestId('ri-correct-rate').fill('398');
    await page.getByTestId('ri-correct-reason').fill('Keyed the price of a different grade');
    let asked = answer(page, false); await page.getByTestId('ri-correct-go').click(); await asked; expect(out).toEqual([]);
    await everySize(page, page.getByTestId('ri-obs'), 'p437-object', { selector: TARGETS });
    asked = answer(page, true); await page.getByTestId('ri-correct-go').click(); await asked;
    await expect(page.getByTestId('ri-obs-landed')).toContainText('398');
    await page.goBack(); await page.goBack();
    await expect(page.getByTestId('list-proc.rate_observations').locator('.lr-search')).toHaveValue('Cement');
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/proc/rate-intelligence', 'proc.rate_intel.view');
    expect(errors).toEqual([]);
  });

  test('FR-278 P438 Rate Exposure: the project in the address, the tiles and the foot agree, no MRP run said, the CSV ready, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PROCMGR', g.U('mgr'), '/proc/rate-exposure');
    const errors = watch(page);
    await expect(page.getByTestId('re-pick')).toBeVisible();
    await page.getByTestId('re-project').selectOption(String(g.pid));
    await expect.poll(() => new URL(page.url()).searchParams.get('projectId')).toBe(String(g.pid));
    await expect(page.getByTestId('re-row')).toHaveCount(1);
    await expect(page.getByTestId('re-rows')).toHaveText('1');
    await expect(page.getByTestId('re-total')).toHaveText(await page.getByTestId('re-foot').innerText());
    await expect(page.getByTestId('re-scope')).toContainText(`${g.T}-V`);
    await expect(page.getByTestId('re-asof')).toContainText(READ);
    await page.reload();
    await expect(page.getByTestId('re-row')).toHaveCount(1);
    const dl = page.waitForEvent('download'); await page.getByTestId('re-export').click();
    expect((await dl).suggestedFilename()).toContain('rate-exposure');
    await expect(page.getByTestId('re-note')).toContainText(en['cls.fileReady']);
    await everySize(page, page.getByTestId('proc-re'), 'p438-report', { selector: TARGETS });
    // Tower W has no MRP run: said, and nothing of Tower V shown
    await page.getByTestId('re-project').selectOption(String(g.pid2));
    await expect(page.getByTestId('re-empty')).toBeVisible();
    await expect(page.getByTestId('re-row')).toHaveCount(0);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/proc/rate-exposure', 'proc.rate_intel.view');
    expect(errors).toEqual([]);
  });

  test('FR-279 P439 Market Survey: an empty survey said first, a lost connection said with the form kept, an index and pasted lines checked, the upload asked first, denied to the direction', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PROCMGR', g.U('mgr'), '/proc/rate-survey');
    const errors = watch(page);
    const out = sent(page, /\/rate-(observations|indices)/);
    await page.getByTestId('rs-date').fill(iso(1));
    await page.getByTestId('rs-save').click();
    await expect(page.getByTestId('rs-error')).toContainText(said('item'));
    await expect(page.getByTestId('rs-error')).toContainText(said('moneyAbove'));
    await expect(page.getByTestId('rs-error')).toContainText(said('dateNotFuture'));
    expect(out).toEqual([]);
    await everySize(page, page.getByTestId('proc-rs'), 'p439-form', { selector: TARGETS });
    await page.getByTestId('rs-item').selectOption({ index: 1 });
    await expect(page.getByTestId('rs-uom')).toHaveValue('bag');
    await page.getByTestId('rs-rate').fill('402');
    await page.getByTestId('rs-date').fill(iso(-1));
    await page.route('**/api/v1/proc/rate-observations', (r) => r.abort());
    await page.getByTestId('rs-save').click();
    await expect(page.getByTestId('rs-error')).toContainText(OFFLINE);
    await expect(page.getByTestId('rs-rate')).toHaveValue('402');
    await page.unroute('**/api/v1/proc/rate-observations');
    // an index group of one letter and a month ahead
    await page.getByTestId('rs-group').fill('C'); await page.getByTestId('rs-period').fill(iso(40).slice(0, 7)); await page.getByTestId('rs-value').fill('118');
    await page.getByTestId('rs-index-save').click();
    await expect(page.getByTestId('rs-index-error')).toContainText(said('group40'));
    await expect(page.getByTestId('rs-index-error')).toContainText(said('monthNotFuture'));
    await page.getByTestId('rs-paste').fill(`STEEL, WEST, ${iso(0).slice(0, 7)}, 103.5\nSTEEL, WEST, soon, 104`);
    await page.getByTestId('rs-paste-go').click();
    await expect(page.getByTestId('rs-index-error')).toContainText(en['check.pasteLine'].replace('{n}', '2'));
    const idx = sent(page, /\/rate-indices/);
    await page.getByTestId('rs-paste').fill(`STEEL, WEST, ${iso(0).slice(0, 7)}, 103.5`);
    let asked = answer(page, false); await page.getByTestId('rs-paste-go').click(); expect(await asked).toContain('1'); expect(idx).toEqual([]);
    asked = answer(page, true); await page.getByTestId('rs-paste-go').click(); await asked;
    await expect(page.getByTestId('rs-index-note')).toBeVisible();
    await expect(page.getByTestId('rs-paste')).toHaveValue('');
    await denied(browser, info, g.c, 'DIR', g.U('dir'), '/proc/rate-survey', 'proc.rate_intel.survey');
    expect(errors).toEqual([]);
  });

  test('FR-280 P440 Procurement Dashboard: the project, period and drill-down in the address, tiles and records agree, no spend told from zero, a period backwards said, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PROCMGR', g.U('mgr'), '/proc/dashboard?view=detail');
    const errors = watch(page);
    await expect(page.getByTestId('proc-pd')).toBeVisible();
    await expect(page.getByTestId('pd-asof')).toContainText(READ);
    await expect(page.getByTestId('pd-spendFy')).toContainText('4,00,000');
    await expect(page.getByTestId('pd-queue-posAwaitingRelease-count')).toHaveText('1');
    await expect(page.getByTestId('pd-cat-row')).toContainText('Cement');
    await expect(page.getByTestId('pd-openPrs')).toHaveText('0');
    // a tile's records: as many listed as the tile counts, kept in the address
    await page.getByTestId('pd-open-single').click();
    await expect.poll(() => new URL(page.url()).searchParams.get('drill')).toBe('single');
    const n = await page.getByTestId('pd-drill-row').count();
    await expect(page.getByTestId('pd-drill-count')).toContainText(`${n}`);
    await page.reload();
    await expect(page.getByTestId('pd-drill')).toBeVisible();
    await page.getByTestId('pd-open-openPrs').click();
    await expect(page.getByTestId('pd-drill-none')).toBeVisible();
    await everySize(page, page.getByTestId('proc-pd'), 'p440-overview', { selector: TARGETS });
    // Tower W: nothing bought, the charts say so instead of showing zero bars; the records close
    await page.getByTestId('an-project').selectOption(String(g.pid2));
    await expect.poll(() => new URL(page.url()).searchParams.get('projectId')).toBe(String(g.pid2));
    await expect(page.getByTestId('pd-scope')).toContainText(`${g.T}-W`);
    await expect(page.getByTestId('pd-cat-none')).toBeVisible();
    await expect(page.getByTestId('pd-drill')).toHaveCount(0);
    await page.getByTestId('an-project').selectOption(String(g.pid));
    await expect(page.getByTestId('pd-cat-row')).toContainText('Cement');
    // a period whose end is before its start is said and not asked for
    const asked = sent(page, /\/analytics\/dashboard/, ['GET']);
    await page.getByTestId('an-from').fill(iso(0)); await page.getByTestId('an-to').fill(iso(-5));
    await expect(page.getByTestId('pd-error')).toContainText(said('toBeforeFrom'));
    expect(asked.filter((u) => u.includes(`to=${iso(-5)}`))).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/proc/dashboard?view=detail', 'proc.analytics.view');
    expect(errors).toEqual([]);
  });
});
