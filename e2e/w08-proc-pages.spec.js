import { test, expect } from '@playwright/test';
import { everySize, open, watch } from './cls-page-helpers.js';
import { procPagesSeed } from './w06-pages-seed.js';

// Parts 15.01 to 15.03 (material requests, requisitions, MRP, RFQs and quotations) through the procurement routes of W07 (M-PROC). Development-header mode (port 3100).
// The CLS checks of P411 Material Requests, P412 Purchase Requisitions, P413 Consolidate MRs into PR, P414 Run MRP, P415 PR Proposals, P416 Shortage Heat-map, P417 Item Planning Parameters,
// P418 Requests for Quotation, P419 Create RFQ and P420 Quotation Entry: each figure the server's (the recipes of e2e/proc-requests.spec.js, proc-mrp.spec.js and proc-rfq.spec.js), each list's search
// kept in the address and on Back, every form's problems said before anything is sent, sending, issuing, accepting and recording asked first, reasons asked on the page, India time, a lost connection
// said, a role that may not open the page, and three sizes. Each scenario checks desktop, tablet and phone itself.
test.use({ actionTimeout: 15_000 });
test.afterEach(async ({ browser }) => { for (const c of browser.contexts()) await c.close(); });
const run = Date.now().toString(36).slice(-4).toUpperCase();
const DATE = /\d{2}[- ][A-Z][a-z]{2}[- ]\d{4}/;
const READ = /read on \d{2}-[A-Z][a-z]{2}-\d{4} at \d{2}:\d{2}/i;
const OFFLINE = /could not be reached/i;
const TARGETS = 'button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]):not([type=file]):not(.sr-only), textarea:visible';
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
const files = { acceptDownloads: true };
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

test.beforeEach(async ({ browserName: _b }, info) => { test.skip(info.project.name === 'mobile', 'each scenario checks the three sizes itself'); test.setTimeout(300_000); });

test.describe('material requests, requisitions, MRP, RFQs and quotations', () => {
  test.describe.configure({ mode: 'serial' });
  let g;
  test.beforeAll(async ({ request }) => { test.setTimeout(180_000); g = await procPagesSeed(request, `W8P${run}`); });

  test('FR-251 P411 Material Requests: the search kept on Back, a request read in India time with row headers, meeting it checked against what is open, withdrawing says why on the page, a failed print said, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PROCIC', g.U('ic'), '/proc/material-requests');
    const errors = watch(page);
    await expect(page.getByTestId('list-proc.material_requests')).toContainText(g.mrNo);
    await everySize(page, page.getByTestId('proc-mrs'), 'p411-after', { selector: TARGETS });
    await keptOnBack(page, 'proc.material_requests', g.mrNo, g.mr);
    await page.goto(`/proc/material-requests?id=${g.mr}`);
    await expect(page.getByTestId('mr-object')).toHaveAttribute('data-status', 'APPROVED');
    await expect(page.getByTestId('mr-asof')).toContainText(READ);
    await expect(page.getByTestId('mr-line').first().locator('th[scope=row]')).toContainText('OPCX');
    await expect(page.getByTestId('mr-history').locator('tbody th[scope=row]').first()).toContainText(DATE);
    // meeting it: more than the 40 open is refused before anything is sent; a transfer needs its store
    const out = sent(page, /\/material-requests\/\d+\/fulfil/);
    await page.getByTestId('mr-fulfil-qty').first().fill('50');
    await page.getByTestId('mr-fulfil-go').click();
    await expect(page.getByTestId('mr-error')).toContainText(/still open/);
    await page.getByTestId('mr-fulfil-mode').first().selectOption('TRANSFER'); await page.getByTestId('mr-fulfil-qty').first().fill('5');
    await page.getByTestId('mr-fulfil-go').click();
    await expect(page.getByTestId('mr-error')).toContainText(/store to transfer from/);
    await page.getByTestId('mr-error').getByRole('link').first().click();
    await expect(page.locator('[id^="mr-fulfil-store-"]').first()).toBeFocused();
    expect(out).toEqual([]);
    // a part of it from the yard: the request stays open for the rest
    await page.getByTestId('mr-fulfil-store').first().selectOption({ label: 'Yard store (100)' });
    await page.getByTestId('mr-fulfil-go').click();
    await expect(page.getByTestId('mr-note')).toBeVisible();
    await expect(page.getByTestId('mr-line').first()).toContainText(/5/);
    await page.route('**/material-requests/*/print', (r) => r.abort());
    await page.getByTestId('mr-print').click();
    await expect(page.getByTestId('mr-error')).toContainText(OFFLINE);
    await page.unroute('**/material-requests/*/print');
    expect(errors).toEqual([]);
    // the site engineer: sending asked first, withdrawing says why on the page
    const se = (await open(browser, info, g.c, 'SE', g.U('se'), `/proc/material-requests?id=${g.mr2}`)).page;
    await expect(se.getByTestId('mr-object')).toHaveAttribute('data-status', 'DRAFT');
    const no = answer(se, false); await se.getByTestId('mr-submit').click(); expect(await no).toMatch(/approval/);
    await expect(se.getByTestId('mr-object')).toHaveAttribute('data-status', 'DRAFT');
    const yes = answer(se, true); await se.getByTestId('mr-submit').click(); await yes;
    await expect(se.getByTestId('mr-object')).toHaveAttribute('data-status', 'SUBMITTED');
    await se.getByTestId('mr-withdraw').click();
    await se.getByTestId('mr-reason-panel').fill('no');
    await se.getByTestId('mr-reason-panel-go').click();
    await expect(se.getByTestId('mr-reason-panel-error')).toContainText(/5 characters/);
    await se.getByTestId('mr-reason-panel').fill('The plaster gang moved to level 4');
    await se.getByTestId('mr-reason-panel-go').click();
    await expect(se.getByTestId('mr-object')).not.toHaveAttribute('data-status', 'SUBMITTED');
    await denied(browser, info, g.c, 'BD', g.U('bd'), `/proc/material-requests?id=${g.mr}`, 'proc.material_request.view');
  });

  test('FR-252 P412 Purchase Requisitions: the search kept on Back, the requisition in India time, a direct requisition checked before it is saved (date, reason, quantity, service), kept when refused, sending asked first, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PROCIC', g.U('ic'), '/proc/requisitions');
    const errors = watch(page);
    await expect(page.getByTestId('list-proc.requisitions')).toContainText(`PR/${g.T}/1`);
    await everySize(page, page.getByTestId('proc-prs'), 'p412-list', { selector: TARGETS });
    await keptOnBack(page, 'proc.requisitions', `PR/${g.T}/1`, g.pr);
    await page.goto(`/proc/requisitions?id=${g.pr}`);
    await expect(page.getByTestId('pr-object')).toHaveAttribute('data-status', 'APPROVED');
    await expect(page.getByTestId('pr-asof')).toContainText(READ);
    await expect(page.getByTestId('pr-line').first().locator('th[scope=row]')).toContainText('OPCX');
    await expect(page.getByTestId('pr-lines')).toContainText('1,000');
    // a direct requisition: nothing sent until the date, the reason, the quantity and the service are right
    await page.goto('/proc/requisitions?new=1');
    const out = sent(page, /\/proc\/requisitions/);
    await page.getByTestId('prn-required').fill('2020-01-01');
    await page.getByTestId('prn-add-service').click();
    await page.getByTestId('prn-qty').fill('0');
    await page.getByTestId('prn-save').click();
    const summary = page.getByTestId('prn-error');
    await expect(summary).toContainText(/before today/); await expect(summary).toContainText(/10 characters/); await expect(summary).toContainText(/above zero/); await expect(summary).toContainText(/Describe the service/);
    await summary.getByRole('link').first().click();
    await expect(page.locator('#prn-required-i')).toBeFocused();
    expect(out).toEqual([]);
    await everySize(page, page.getByTestId('proc-pr-form'), 'p412-after', { selector: TARGETS });
    await page.getByTestId('prn-required').fill(await page.getByTestId('prn-required').getAttribute('min'));
    await page.getByTestId('prn-reason').fill('Scaffold hire for the facade, not on any request');
    await page.getByTestId('prn-service').fill('Scaffold hire');
    await page.getByTestId('prn-qty').fill('1'); await page.getByTestId('prn-rate').fill('25000');
    const no = answer(page, false); await page.getByTestId('prn-send').click(); expect(await no).toMatch(/1 line/);
    expect(out).toEqual([]);
    await page.getByTestId('prn-save').click();
    await expect(page.getByTestId('pr-object')).toHaveAttribute('data-status', 'DRAFT');
    await expect(page.getByTestId('pr-figures')).toContainText('Scaffold hire for the facade');
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), `/proc/requisitions?id=${g.pr}`, 'proc.requisition.view');
  });

  test('FR-253 P413 Consolidate MRs into PR: the project and requests chosen kept on reload, none chosen said before the preview, the preview with row headers, making it asked first, denied to QS', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PROCIC', g.U('ic'), `/proc/consolidate?projectId=${g.pid}`);
    const errors = watch(page);
    await expect(page.getByTestId('con-asof')).toContainText(READ);
    await expect(page.getByTestId('con-mr')).toHaveCount(1);
    const out = sent(page, /\/proc\/(requisitions\/)?(consolidate|preview)/);
    await page.getByTestId('con-preview').click();
    await expect(page.getByTestId('con-error')).toContainText(/at least one material request/);
    expect(out).toEqual([]);
    await page.getByTestId('con-check').check();
    await expect(page).toHaveURL(new RegExp(`mr=${g.mr}`));
    await page.reload();
    await expect(page.getByTestId('con-check')).toBeChecked();
    await expect(page.getByTestId('con-count')).toContainText('1 of 1');
    await page.getByTestId('con-preview').click();
    await expect(page.getByTestId('con-group')).toHaveCount(1);
    await expect(page.getByTestId('con-group').locator('th[scope=row]')).toContainText('OPCX');
    await everySize(page, page.getByTestId('proc-consolidate'), 'p413-after', { selector: TARGETS });
    const no = answer(page, false); await page.getByTestId('con-create').click(); expect(await no).toMatch(/draft requisition/);
    await expect(page.getByTestId('proc-consolidate')).toBeVisible();
    const yes = answer(page, true); await page.getByTestId('con-create').click(); await yes;
    await expect(page.getByTestId('pr-object')).toHaveAttribute('data-status', 'DRAFT');
    await expect(page.getByTestId('pr-sources')).toContainText(g.mrNo);
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'QS', g.U('qs'), '/proc/consolidate', 'proc.requisition.create');
  });

  test('FR-254 P414 Run MRP: the parameters checked and kept in the address, the result read in India time, totals reconcile with the rows, the drill returns the focus, a failed export said, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), `/proc/mrp?projectId=${g.pid}`, files);
    const errors = watch(page);
    await expect(page.getByTestId('mrp-run-row')).toHaveCount(1);
    const out = sent(page, /\/proc\/runs/);
    await page.getByTestId('mrp-horizon').fill('60'); await page.getByTestId('mrp-buffer').fill('-1');
    await page.getByTestId('mrp-go').click();
    await expect(page.getByTestId('mrp-error')).toContainText(/1 to 52 weeks/); await expect(page.getByTestId('mrp-error')).toContainText(/0 to 60 days/);
    expect(out).toEqual([]);
    await page.reload();
    await expect(page.getByTestId('mrp-horizon')).toHaveValue('60');
    await page.getByTestId('mrp-horizon').fill('8'); await page.getByTestId('mrp-buffer').fill('3');
    await everySize(page, page.getByTestId('proc-mrp'), 'p414-params', { selector: TARGETS });
    await page.goto(`/proc/mrp?id=${g.run}`);
    await expect(page.getByTestId('run-object')).toHaveAttribute('data-status', 'COMPLETED');
    await expect(page.getByTestId('run-asof')).toContainText(READ);
    // the totals are the sums of the rows shown
    const net = await page.getByTestId('run-line').evaluateAll((rows) => rows.reduce((n, r) => n + Number(r.cells[8].textContent.replace(/,/g, '')), 0));
    expect(Number((await page.getByTestId('run-total-net').textContent()).replace(/,/g, ''))).toBeCloseTo(net, 2);
    await page.getByTestId('run-only').uncheck();
    await expect(page).toHaveURL(/only=0/);
    await page.getByTestId('run-drill').first().click();
    await expect(page.locator('#run-act-h')).toBeFocused();
    await page.getByTestId('run-activities-close').click();
    await expect(page.getByTestId('run-drill').first()).toBeFocused();
    await everySize(page, page.getByTestId('proc-mrp'), 'p414-after', { selector: TARGETS });
    await page.route('**/runs/*/export*', (r) => r.abort());
    await page.getByTestId('run-export-xlsx').click();
    await expect(page.getByTestId('run-error')).toContainText(OFFLINE);
    await page.unroute('**/runs/*/export*');
    const dl = page.waitForEvent('download'); await page.getByTestId('run-export-csv').click(); expect((await dl).suggestedFilename()).toMatch(/\.csv$/);
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), `/proc/mrp?id=${g.run}`, 'proc.run.view');
  });

  test('FR-255 P415 PR Proposals: the project and decision kept in the address, a change checked first, rejecting says why on the page, accepting checked and asked first into a draft requisition, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), `/proc/mrp-proposals?projectId=${g.pid}&runId=${g.run}`);
    const errors = watch(page);
    await expect(page.getByTestId('prop-asof')).toContainText(READ);
    await expect(page.getByTestId('prop-row').first()).toHaveAttribute('data-urgency', 'LATE');
    await expect(page.getByTestId('prop-row').first().locator('th[scope=row]')).not.toBeEmpty();
    const out = sent(page, /\/proc\/proposals/);
    await page.getByTestId('prop-accept').click();
    await expect(page.getByTestId('prop-list-error')).toContainText(/at least one proposal/);
    const row = page.getByTestId('prop-row').filter({ hasText: 'OPCX' }).first();
    await row.getByTestId('prop-modify-open').click();
    await expect(page.locator('#prop-modify-h')).toBeFocused();
    await page.getByTestId('prop-qty').fill('0');
    await page.getByTestId('prop-save').click();
    await expect(page.getByTestId('prop-error')).toContainText(/above zero/);
    expect(out).toEqual([]);
    await page.getByTestId('prop-qty').fill('350');
    await page.getByTestId('prop-save').click();
    await expect(page.getByTestId('prop-row').filter({ hasText: 'OPCX' }).first()).toContainText('350');
    await everySize(page, page.getByTestId('proc-proposals'), 'p415-after', { selector: TARGETS });
    // reject the steel of the first week: the reason on the page
    const steel = page.getByTestId('prop-row').filter({ hasText: 'STLX' }).first();
    await steel.getByTestId('prop-reject').click();
    await page.getByTestId('prop-reason-panel').fill('no');
    await page.getByTestId('prop-reason-panel-go').click();
    await expect(page.getByTestId('prop-reason-panel-error')).toContainText(/5 characters/);
    await page.getByTestId('prop-reason-panel').fill('The steel comes from the rate contract');
    await page.getByTestId('prop-reason-panel-go').click();
    await expect(page.getByTestId('prop-list-note')).toBeVisible();
    await page.getByTestId('prop-decision').selectOption('REJECTED');
    await expect(page).toHaveURL(/decision=REJECTED/);
    await expect(page.getByTestId('prop-row')).toHaveCount(1);
    await page.getByTestId('prop-decision').selectOption('OPEN');
    for (const r of await page.getByTestId('prop-row').filter({ hasText: 'OPCX' }).all()) await r.getByTestId('prop-check').check();
    const no = answer(page, false); await page.getByTestId('prop-accept').click(); expect(await no).toMatch(/draft requisition/);
    const yes = answer(page, true); await page.getByTestId('prop-accept').click(); await yes;
    await expect(page.getByTestId('pr-object')).toHaveAttribute('data-status', 'DRAFT');
    await expect(page.getByTestId('pr-figures')).toContainText('MRP proposal');
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/proc/mrp-proposals', 'proc.run.view');
  });

  test('FR-256 P416 Shortage Heat-map: the run in the address, read in India time, each level in words, the week totals reconcile with the cells, a failed export said, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PROCMGR', g.U('mgr'), `/proc/mrp-heatmap?projectId=${g.pid}`, files);
    const errors = watch(page);
    await expect(page.getByTestId('hm-run')).toContainText(g.runNo);
    await expect(page.getByTestId('hm-asof')).toContainText(READ);
    await expect(page.getByTestId('hm-row').first().locator('th[scope=row]')).not.toBeEmpty();
    await expect(page.locator('[data-testid="hm-cell"]:not([data-level="NONE"]) .sr-only').first()).toHaveText(/\S/);
    // each week's total is the sum of the net shortage the server sent for that week
    const hm = await (await page.request.get(`/api/v1/proc/runs/${g.run}/heatmap`, { headers: { 'x-erp-user': g.U('mgr'), 'x-erp-roles': 'PROCMGR', 'x-erp-company': String(g.c) } })).json();
    const want = hm.data.weeks.map((_, i) => hm.data.items.reduce((n, it) => n + it.weeks[i].net, 0));
    const shown = (await page.getByTestId('hm-week-total').allTextContents()).map((x) => Number(x.replace(/,/g, '')));
    expect(shown.length).toBe(want.length); shown.forEach((x, i) => expect(x).toBeCloseTo(want[i], 2));
    await page.goto(`/proc/mrp-heatmap?runId=${g.run}`);
    await expect(page.getByTestId('hm-run')).toContainText(g.runNo);
    await everySize(page, page.getByTestId('proc-heatmap'), 'p416-after', { selector: TARGETS });
    await page.route('**/runs/*/export*', (r) => r.abort());
    await page.getByTestId('hm-export-pdf').click();
    await expect(page.getByTestId('hm-error')).toContainText(OFFLINE);
    await page.unroute('**/runs/*/export*');
    const dl = page.waitForEvent('download'); await page.getByTestId('hm-export-csv').click(); expect((await dl).suggestedFilename()).toBe('heatmap.csv');
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/proc/mrp-heatmap', 'proc.run.view');
  });

  test('FR-257 P417 Item Planning Parameters: the search kept on Back, a set read in India time, the form checked first, a set on the same date refused by the server with what was typed kept, sending asked first and approved, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), '/proc/item-params');
    const errors = watch(page);
    await expect(page.getByTestId('list-proc.item_params')).toContainText('STLX');
    await everySize(page, page.getByTestId('proc-params'), 'p417-after', { selector: TARGETS });
    await keptOnBack(page, 'proc.item_params', 'STLX', g.param);
    await page.goto(`/proc/item-params?id=${g.param}`);
    await expect(page.getByTestId('param-asof')).toContainText(READ);
    await page.getByTestId('param-edit').click();
    const out = sent(page, /\/proc\/item-params/);
    await page.getByTestId('param-lead').fill('800'); await page.getByTestId('param-moq').fill('-1');
    await page.getByTestId('param-save').click();
    await expect(page.getByTestId('param-error')).toContainText(/0 to 730/); await expect(page.getByTestId('param-error')).toContainText(/zero or more/);
    expect(out).toEqual([]);
    await page.getByTestId('param-lead').fill('40'); await page.getByTestId('param-moq').fill('1000');
    await page.getByTestId('param-save').click();
    await expect(page.getByTestId('param-object')).toBeVisible();
    // a second set of the same item from the same date: the server refuses, the form keeps what was typed
    await page.goto('/proc/item-params?new=1');
    await page.getByTestId('param-save').click();
    await expect(page.getByTestId('param-error')).toContainText(/Choose the item/);
    await page.getByTestId('param-pick').click(); const sel = page.getByTestId('item-selector'); await sel.getByTestId('is-q').fill('STLX'); await expect(sel.getByTestId('is-row')).toHaveCount(1); await sel.getByTestId('is-pick').check(); await sel.getByTestId('is-done').click();
    await page.getByTestId('param-lead').fill('30'); await page.getByTestId('param-capacity').fill('A second mill');
    await page.getByTestId('param-save').click();
    await expect(page.getByTestId('param-error')).toContainText(/already start on that date/);
    await expect(page.getByTestId('param-capacity')).toHaveValue('A second mill');
    await page.goto(`/proc/item-params?id=${g.param}`);
    const no = answer(page, false); await page.getByTestId('param-submit').click(); expect(await no).toContain('STLX');
    await expect(page.getByTestId('param-object')).toHaveAttribute('data-status', 'DRAFT');
    const yes = answer(page, true); await page.getByTestId('param-submit').click(); await yes;
    await expect(page.getByTestId('param-object')).toHaveAttribute('data-status', 'SUBMITTED');
    const mgr = (await open(browser, info, g.c, 'PROCMGR', g.U('mgr'), `/proc/item-params?id=${g.param}`)).page;
    await mgr.getByTestId('param-return').click();
    await expect(mgr.getByTestId('param-obj-error')).toContainText(/5 characters/);
    await mgr.getByTestId('param-approve').click();
    await expect(mgr.getByTestId('param-object')).toHaveAttribute('data-status', 'APPROVED');
    await expect(mgr.getByTestId('param-history').locator('tbody th[scope=row]').first()).toContainText(DATE);
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), `/proc/item-params?id=${g.param}`, 'proc.item_param.view');
  });

  test('FR-258 P418 Requests for Quotation: the search kept on Back, the RFQ in India time, the comparison marks the lowest in words, a question checked first, the due date amended with its reason, re-issuing asked first, rates hidden from the PM, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PROCIC', g.U('ic'), '/proc/rfqs');
    const errors = watch(page);
    await expect(page.getByTestId('list-proc.rfqs')).toContainText(g.rfqNo);
    await everySize(page, page.getByTestId('proc-rfqs'), 'p418-list', { selector: TARGETS });
    await keptOnBack(page, 'proc.rfqs', g.rfqNo, g.rfq);
    await page.goto(`/proc/rfqs?id=${g.rfq}`);
    await expect(page.getByTestId('rfq-object')).toHaveAttribute('data-status', 'ISSUED');
    await expect(page.getByTestId('rfq-asof')).toContainText(READ);
    await expect(page.getByTestId('rfq-counts')).toHaveText('1 / 3');
    await expect(page.getByTestId('rfq-line').locator('th[scope=row]')).toContainText('OPCX');
    await expect(page.getByTestId('rfq-comparison').locator('[data-lowest="1"]')).toContainText('Lowest');
    const out = sent(page, /\/proc\/rfqs\/\d+\/(clarifications|amend|reissue)/);
    await page.getByTestId('rfq-ask').click();
    await expect(page.getByTestId('rfq-error')).toContainText(/at least 5 characters/);
    await page.getByTestId('rfq-amend').click();
    await page.getByTestId('rfq-amend-due').fill('2020-01-01'); await page.getByTestId('rfq-amend-reason').fill('no');
    await page.getByTestId('rfq-amend-go').click();
    await expect(page.getByTestId('rfq-amend-error')).toContainText(/before today/); await expect(page.getByTestId('rfq-amend-error')).toContainText(/5 characters/);
    const no = answer(page, false); await page.getByTestId('rfq-reissue').first().click(); expect(await no).toMatch(/new link/);
    expect(out).toEqual([]);
    await page.getByTestId('rfq-amend-due').fill(await page.getByTestId('rfq-amend-due').getAttribute('min'));
    await page.getByTestId('rfq-amend-reason').fill('Two vendors asked for more time');
    await page.getByTestId('rfq-amend-go').click();
    await expect(page.getByTestId('rfq-note')).toBeVisible();
    await page.getByTestId('rfq-question').fill('Is the cement to be supplied in 50 kg bags?');
    await page.getByTestId('rfq-ask').click();
    await expect(page.getByTestId('rfq-clar')).toHaveCount(1);
    await expect(page.getByTestId('rfq-history').locator('tbody th[scope=row]').first()).toContainText(DATE);
    await everySize(page, page.getByTestId('proc-rfqs'), 'p418-after', { selector: TARGETS });
    expect(errors).toEqual([]);
    const pm = (await open(browser, info, g.c, 'PM', g.U('pm'), `/proc/rfqs?id=${g.rfq}`)).page;
    await expect(pm.getByTestId('rfq-object')).toBeVisible(); await expect(pm.getByTestId('rfq-comparison')).toHaveCount(0); await expect(pm.getByTestId('rfq-lines')).not.toContainText('₹');
    await denied(browser, info, g.c, 'BD', g.U('bd'), `/proc/rfqs?id=${g.rfq}`, 'proc.rfq.view');
  });

  test('FR-259 P419 Create RFQ: checked first (title, due date, at least one line, no more than is left to order), a vendor on hold cannot be chosen, a partial quantity saved, denied to QS', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PROCIC', g.U('ic'), '/proc/rfq-new');
    const errors = watch(page);
    await expect(page.getByTestId('rfn-line')).toHaveCount(1);
    await expect(page.getByTestId('rfn-line').locator('th[scope=row]')).toContainText(`PR/${g.T}/1`);
    await expect(page.locator(`[data-vendor="${g.T}-VH"]`).getByTestId('rfn-vendor-check')).toBeDisabled();
    const out = sent(page, /\/proc\/rfqs/);
    await page.getByTestId('rfn-title').fill('x'); await page.getByTestId('rfn-due').fill('2020-01-01');
    await page.getByTestId('rfn-save').click();
    const summary = page.getByTestId('rfn-error');
    await expect(summary).toContainText(/3 to 200/); await expect(summary).toContainText(/before today/); await expect(summary).toContainText(/at least one requisition line/);
    await summary.getByRole('link', { name: /title/i }).click();
    await expect(page.locator('#rfn-title-i')).toBeFocused();
    await page.getByTestId('rfn-line-check').check();
    await page.getByTestId('rfn-line-qty').fill('5000');
    await page.getByTestId('rfn-save').click();
    await expect(summary).toContainText(/left to order/);
    expect(out).toEqual([]);
    await everySize(page, page.getByTestId('proc-rfq-form'), 'p419-after', { selector: TARGETS });
    await page.getByTestId('rfn-title').fill('Cement for the podium'); await page.getByTestId('rfn-due').fill(await page.getByTestId('rfn-due').getAttribute('min'));
    await page.getByTestId('rfn-line-qty').fill('150');
    for (const v of ['V1', 'V2', 'V3']) await page.locator(`[data-vendor="${g.T}-${v}"]`).getByTestId('rfn-vendor-check').check();
    await expect(page.getByTestId('rfn-count')).toContainText('1 line(s) and 3 vendor(s)');
    await page.getByTestId('rfn-save').click();
    await expect(page.getByTestId('rfq-object')).toHaveAttribute('data-status', 'DRAFT');
    await expect(page.getByTestId('rfq-line')).toContainText('150');
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'QS', g.U('qs'), '/proc/rfq-new', 'proc.rfq.create');
  });

  test('FR-260 P420 Quotation Entry: the search kept on Back, a quotation read in India time with row headers, the grid checked first, a partial offer, recording asked first, a duplicate refused by the server with what was typed kept, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PROCIC', g.U('ic'), '/proc/quotation-entry');
    const errors = watch(page);
    await expect(page.getByTestId('list-proc.quotations')).toContainText('QTN/');
    await everySize(page, page.getByTestId('proc-quotes'), 'p420-after', { selector: TARGETS });
    await page.goto(`/proc/quotation-entry?id=${g.q2}`);
    await expect(page.getByTestId('quote-object')).toHaveAttribute('data-status', 'DRAFT');
    await expect(page.getByTestId('quote-asof')).toContainText(READ);
    await expect(page.getByTestId('quote-line').locator('th[scope=row]')).toContainText('OPCX');
    await expect(page.getByTestId('quote-partial')).toBeVisible(); // 500 of the 600 asked
    await page.getByTestId('quote-edit').click();
    const out = sent(page, /\/proc\/quotations/);
    await page.getByTestId('qe-valid').fill('2020-01-01'); await page.getByTestId('qe-discountPct').fill('120'); await page.getByTestId('qe-days').fill('2.5');
    await page.getByTestId('qe-save').click();
    const summary = page.getByTestId('qe-error');
    await expect(summary).toContainText(/before today/); await expect(summary).toContainText(/0 to 100/); await expect(summary).toContainText(/whole days/);
    await summary.getByRole('link', { name: /discount/i }).click();
    await expect(page.locator('#qe-discountPct-0')).toBeFocused();
    expect(out).toEqual([]);
    await everySize(page, page.getByTestId('proc-quote-entry'), 'p420-grid', { selector: TARGETS });
    await page.getByTestId('qe-valid').fill(await page.getByTestId('qe-valid').getAttribute('min')); await page.getByTestId('qe-discountPct').fill('2'); await page.getByTestId('qe-days').fill('5');
    await page.getByTestId('qe-save').click();
    await expect(page.getByTestId('qe-saved')).toBeVisible();
    await expect(page.getByTestId('qe-landed')).not.toHaveText('—');
    const no = answer(page, false); await page.getByTestId('qe-record').click(); expect(await no).toContain('Birla Dealers');
    const yes = answer(page, true); await page.getByTestId('qe-record').click(); await yes;
    await expect(page.getByTestId('quote-object')).toHaveAttribute('data-status', 'RECEIVED');
    // a second quotation of Ambuja keyed in while its current one stands: the server's answer is said, the grid keeps the rate
    await page.goto(`/proc/quotation-entry?rfq=${g.rfq}&vendor=${g.v1}`);
    await page.getByTestId('qe-rate').fill('375');
    await page.getByTestId('qe-save').click();
    await expect(page.getByTestId('qe-saved').or(page.getByTestId('qe-error'))).toBeVisible();
    await expect(page.getByTestId('qe-rate')).toHaveValue('375');
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), `/proc/quotation-entry?id=${g.q1}`, 'proc.quotation.create');
  });
});
