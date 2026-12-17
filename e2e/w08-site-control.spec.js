import { withDashboardFilters } from './dashboard-filters.js';
import { test, expect } from '@playwright/test';
import { everySize, open, watch } from './cls-page-helpers.js';
import { siteControlSeed } from './w06-pages-seed.js';

// Parts 14.05 to 14.07 and 15.01 (progress periods, productivity, project control, material requests) through the site and procurement routes of W08.
// Development-header mode (port 3100). The CLS checks of P401 Progress Period Close, P402 Client Progress Report, P403 Productivity Dashboard, P404 Productivity Variance, P405 Productivity Norms,
// P406 Productivity Records, P407 Project Cost Control, P408 Quantity & Rate Variance, P409 Unallocated Costs and P410 New Material Request: each figure the server's (the recipes of
// e2e/site-progress.spec.js, site-productivity.spec.js, site-control.spec.js and proc-requests.spec.js), each page's state in the address (kept on reload), every form's problems said before
// anything is sent, sending, approving, closing, reconciling, loading and removing asked first, India time, a lost connection said with a way to try again, a role that may not open the page,
// and three sizes. Each scenario checks desktop, tablet and phone itself.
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
const shift = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const files = { acceptDownloads: true };

test.beforeEach(async ({ browserName: _b }, info) => { test.skip(info.project.name === 'mobile', 'each scenario checks the three sizes itself'); test.setTimeout(300_000); });

test.describe('progress periods, productivity, project control and material requests', () => {
  test.describe.configure({ mode: 'serial' });
  let g;
  test.beforeAll(async ({ request }) => { test.setTimeout(180_000); g = await siteControlSeed(request, `W8C${run}`); });

  test('FR-241 P401 Progress Period Close: the list in the address, a closed period in India time with row headers, a period checked before it is saved, sending asked first, withdrawing says why, a failed print said, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PM', g.U('pm'), '/site/periods');
    const errors = watch(page);
    await expect(page.getByTestId('list-site.periods')).toContainText(g.periodNo);
    await expect(page.getByTestId('per-new')).toHaveCount(0);
    await everySize(page, page.getByTestId('site-periods'), 'p401-after', { selector: TARGETS });
    await page.goto(`/site/periods?id=${g.period}`);
    await expect(page.getByTestId('per-object')).toHaveAttribute('data-status', 'APPROVED');
    await expect(page.getByTestId('per-asof')).toContainText(READ);
    await expect(page.getByTestId('per-locked')).toBeVisible();
    await expect(page.getByTestId('per-wbs-row').first().locator('th[scope=row]')).not.toBeEmpty();
    await expect(page.getByTestId('per-history').locator('tbody th[scope=row]').first()).toContainText(DATE);
    await page.route('**/site/periods/*/print', (r) => r.abort());
    await page.getByTestId('per-print').click();
    await expect(page.getByTestId('per-obj-error')).toContainText(OFFLINE);
    await page.unroute('**/site/periods/*/print');
    expect(errors).toEqual([]);

    const plan = (await open(browser, info, g.c, 'PLAN', g.U('plan'), `/site/periods?id=${g.period2}`)).page;
    const out = sent(plan, /\/site\/periods\//);
    await expect(plan.getByTestId('per-object')).toHaveAttribute('data-status', 'DRAFT');
    await plan.getByTestId('per-edit').click();
    await plan.getByTestId('per-end').fill(shift(g.today, -30));
    await plan.getByTestId('per-save').click();
    await expect(plan.getByTestId('per-error')).toContainText(/must not be before the start/);
    await expect(plan.locator('#per-end')).toHaveAttribute('aria-invalid', 'true');
    await plan.getByTestId('per-error').getByRole('link').first().click();
    await expect(plan.locator('#per-end')).toBeFocused();
    expect(out).toEqual([]);
    await plan.getByTestId('per-form-close').click();
    const no = answer(plan, false); await plan.getByTestId('per-submit').click(); expect(await no).toContain(g.period2No);
    await expect(plan.getByTestId('per-object')).toHaveAttribute('data-status', 'DRAFT');
    expect(out).toEqual([]);
    const yes = answer(plan, true); await plan.getByTestId('per-submit').click(); await yes;
    await expect(plan.getByTestId('per-object')).toHaveAttribute('data-status', 'SUBMITTED');
    await plan.getByTestId('per-withdraw').click();
    await plan.getByTestId('per-reason-panel').fill('no');
    await plan.getByTestId('per-reason-panel-go').click();
    await expect(plan.getByTestId('per-reason-panel-error')).toContainText(/5 characters/);
    await plan.getByTestId('per-reason-panel').fill('The cost figure is still being checked');
    await plan.getByTestId('per-reason-panel-go').click();
    await expect(plan.getByTestId('per-object')).not.toHaveAttribute('data-status', 'SUBMITTED');
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/site/periods', 'site.period.view');
  });

  test('FR-242 P402 Client Progress Report: the project and period in the address, India time, the S-curve values and tables with row headers, a failed export said and retried, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PM', g.U('pm'), `/site/client-progress?projectId=${g.pid}&periodId=${g.period}`, files);
    const errors = watch(page);
    await expect(page.getByTestId('cli-report')).toHaveAttribute('data-live', '0');
    await expect(page.getByTestId('cli-read')).toContainText(READ);
    await expect(page.getByTestId('cli-report')).not.toContainText('₹');
    await expect(page.getByTestId('cli-wbs-row').first().locator('th[scope=row]')).not.toBeEmpty();
    await page.getByTestId('cli-curve-values').locator('summary').click();
    await expect(page.getByTestId('cli-curve-values').locator('tbody th[scope=row]').first()).toContainText(DATE);
    await page.reload();
    await expect(page.getByTestId('cli-period')).toHaveValue(String(g.period));
    await page.route('**/progress/client-report/export*', (r) => r.abort());
    await page.getByTestId('cli-pdf').click();
    await expect(page.getByTestId('cli-file-error')).toContainText(OFFLINE);
    await page.unroute('**/progress/client-report/export*');
    const down = page.waitForEvent('download'); await page.getByTestId('cli-xlsx').click();
    expect((await down).suggestedFilename()).toContain('.xlsx');
    await expect(page.getByTestId('cli-file-note')).toContainText(/XLSX/);
    await everySize(page, page.getByTestId('site-client-progress'), 'p402-after', { selector: TARGETS });
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/site/client-progress', 'site.period.view');
  });

  test('FR-243 P403 Productivity Dashboard: the filters in the address, the tiles with units, an end before the start stopped before asking, a lost connection retried, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SE', g.U('se'), `/site/productivity?projectId=${g.pid}`);
    const errors = watch(page);
    await expect(page.getByTestId('pd-read')).toContainText(READ);
    await expect(page.getByTestId('pd-tiles')).toContainText(/man-days/);
    await expect(page.getByTestId('pd-crew').or(page.getByTestId('pd-empty')).first()).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('pd-project')).toHaveValue(String(g.pid));
    const asks = [];
    page.on('request', (r) => { if (/\/site\/productivity\/dashboard\?/.test(r.url())) asks.push(r.url()); });
    await page.goto(`/site/productivity?projectId=${g.pid}&from=${g.today}&to=${shift(g.today, -10)}`);
    await expect(page.getByTestId('pd-range-error')).toContainText(/must not be before the start/);
    await expect(page.locator('#pd-to')).toHaveAttribute('aria-invalid', 'true');
    expect(asks).toEqual([]);
    await withDashboardFilters(page, () => page.getByTestId('pd-from').fill(shift(g.today, -29)));
    await withDashboardFilters(page, () => page.getByTestId('pd-to').fill(g.today));
    await expect(page.getByTestId('pd-range-error')).toHaveCount(0);
    await expect(page.getByTestId('pd-tiles')).toBeVisible();
    await page.route('**/site/productivity/dashboard?*', (r) => r.abort());
    await withDashboardFilters(page, () => page.getByTestId('pd-site').selectOption({ index: 1 }));
    await expect(page.getByTestId('error-state')).toBeVisible();
    await page.unroute('**/site/productivity/dashboard?*');
    await page.getByTestId('error-state').getByRole('button').first().click();
    await expect(page.getByTestId('pd-tiles')).toBeVisible();
    await everySize(page, page.getByTestId('site-productivity'), 'p403-after', { selector: TARGETS });
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/site/productivity', 'site.productivity.view');
  });

  test('FR-244 P404 Productivity Variance: the grouping in the address, a loss checked before it is saved, removing asked first, the totals with units, a failed export said, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SE', g.U('se'), `/site/productivity-report?projectId=${g.pid}&groupBy=CREW`);
    const errors = watch(page);
    const out = sent(page, /\/site\/productivity\/losses/);
    await expect(page.getByTestId('pr-read')).toContainText(READ);
    await expect(page.getByTestId('pr-total-lost')).toContainText(/man-days/);
    await page.reload();
    await expect(page.getByTestId('pr-groupby')).toHaveValue('CREW');
    // The grouping comes from the URL. Wait for the report containing the loss rows.
    await expect(page.getByTestId('pr-total-lost')).toContainText(/man-days/);
    const before = await page.getByTestId('pr-loss-row').count();
    await page.getByTestId('pr-loss-site').selectOption({ index: 1 });
    await page.getByTestId('pr-loss-hours').fill('300');
    await page.getByTestId('pr-loss-save').click();
    await expect(page.getByTestId('pr-loss-error')).toContainText(/240/);
    await expect(page.locator('#pr-loss-hours')).toHaveAttribute('aria-invalid', 'true');
    expect(out).toEqual([]);
    await page.getByTestId('pr-loss-hours').fill('2');
    await page.getByTestId('pr-loss-save').click();
    await expect(page.getByTestId('pr-loss-note')).toBeVisible();
    await expect(page.getByTestId('pr-loss-row')).toHaveCount(before + 1);
    const no = answer(page, false); await page.getByTestId('pr-loss-remove').last().click(); expect(await no).toMatch(/Remove the lost hours/);
    expect(out.filter((x) => x.startsWith('DELETE'))).toEqual([]);
    const yes = answer(page, true); await page.getByTestId('pr-loss-remove').last().click(); await yes;
    await expect(page.getByTestId('pr-loss-row')).toHaveCount(before);
    await everySize(page, page.getByTestId('site-productivity-report'), 'p404-after', { selector: TARGETS });
    expect(errors).toEqual([]);

    const pm = (await open(browser, info, g.c, 'PM', g.U('pm'), `/site/productivity-report?projectId=${g.pid}`, files)).page;
    await pm.route('**/productivity/report/export*', (r) => r.abort());
    await pm.getByTestId('pr-export-csv').click();
    await expect(pm.getByTestId('pr-file-error')).toContainText(OFFLINE);
    await pm.unroute('**/productivity/report/export*');
    const down = pm.waitForEvent('download'); await pm.getByTestId('pr-export-xlsx').click();
    expect((await down).suggestedFilename()).toContain('.xlsx');
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/site/productivity-report', 'site.productivity.view');
  });

  test('FR-245 P405 Productivity Norms: the list in the address, a norm checked before it is saved, sending, approving and loading asked first, returning says why, India time, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PLAN', g.U('plan'), '/site/productivity-norms');
    const errors = watch(page);
    const out = sent(page, /\/site\/productivity\/norms/);
    await expect(page.getByTestId('list-site.prod_norms')).toBeVisible();
    await page.getByTestId('norm-boq-go').click();
    await expect(page.getByTestId('norm-boq-error')).toContainText(/Choose the project/);
    await page.getByTestId('norm-boq-project').selectOption(String(g.pid));
    const no = answer(page, false); await page.getByTestId('norm-boq-go').click(); expect(await no).toMatch(/BOQ/);
    expect(out).toEqual([]);
    await everySize(page, page.getByTestId('site-productivity-norms'), 'p405-after', { selector: TARGETS });
    await page.goto('/site/productivity-norms?new=1');
    await page.getByTestId('norm-save').click();
    await expect(page.getByTestId('norm-error')).toContainText(/Choose the project/);
    await expect(page.getByTestId('norm-error')).toContainText(/output above zero/);
    await expect(page.locator('#norm-output')).toHaveAttribute('aria-invalid', 'true');
    expect(out).toEqual([]);
    await page.goto(`/site/productivity-norms?id=${g.norm2}`);
    await expect(page.getByTestId('norm-asof')).toContainText(READ);
    const n1 = answer(page, false); await page.getByTestId('norm-submit').click(); await n1;
    await expect(page.getByTestId('norm-object')).toHaveAttribute('data-status', 'DRAFT');
    expect(out).toEqual([]);
    const y1 = answer(page, true); await page.getByTestId('norm-submit').click(); await y1;
    await expect(page.getByTestId('norm-object')).toHaveAttribute('data-status', 'SUBMITTED');
    expect(errors).toEqual([]);

    const pm = (await open(browser, info, g.c, 'PM', g.U('pm'), `/site/productivity-norms?id=${g.norm2}`)).page;
    await pm.getByTestId('norm-comment').fill('no');
    await pm.getByTestId('norm-return').click();
    await expect(pm.getByTestId('norm-decide-error')).toContainText(/5 characters/);
    const n2 = answer(pm, false); await pm.getByTestId('norm-approve').click(); await n2;
    await expect(pm.getByTestId('norm-object')).toHaveAttribute('data-status', 'SUBMITTED');
    await pm.getByTestId('norm-comment').fill('Checked against the BOQ');
    const y2 = answer(pm, true); await pm.getByTestId('norm-approve').click(); await y2;
    await expect(pm.getByTestId('norm-object')).toHaveAttribute('data-status', 'APPROVED');
    await expect(pm.getByTestId('norm-history').locator('tbody th[scope=row]').first()).toContainText(DATE);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/site/productivity-norms', 'site.productivity.view');
  });

  test('FR-246 P406 Productivity Records: a drill-down filter kept on reload, the links at 44 px in a labelled navigation, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SE', g.U('se'), '/site/productivity-records?filter[activity]=A10');
    const errors = watch(page);
    await expect(page.getByTestId('list-site.productivity')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Productivity Records/i);
    await expect(page.getByRole('navigation', { name: /Related pages/ }).getByTestId('prec-dashboard')).toBeVisible();
    await page.reload();
    expect(decodeURIComponent(page.url())).toContain('filter[activity]=A10');
    await expect(page.getByTestId('list-site.productivity')).toBeVisible();
    await everySize(page, page.getByTestId('site-productivity-records'), 'p406-after', { selector: TARGETS });
    await page.getByTestId('prec-report').click();
    await expect(page.getByTestId('site-productivity-report')).toBeVisible();
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/site/productivity-records', 'site.productivity');
  });

  test('FR-247 P407 Project Cost Control: the grouping in the address, the drill-down takes the focus and gives it back, reconciling asked first, a wrong month stopped before asking, denied to SE and BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PM', g.U('pm'), `/site/control?projectId=${g.pid}&by=byResource`);
    const errors = watch(page);
    const out = sent(page, /\/site\/control\/reconciliation/);
    await expect(page.getByTestId('ctl-read')).toContainText(READ);
    await expect(page.getByTestId('ctl-budget')).toContainText('10,00,000');
    await page.reload();
    await expect(page.getByTestId('ctl-by')).toHaveValue('byResource');
    await withDashboardFilters(page, () => page.getByTestId('ctl-by').selectOption('byWbs'));
    await expect(page.getByTestId('ctl-row').first().locator('th[scope=row]')).not.toBeEmpty();
    const cell = page.getByTestId('ctl-row').filter({ hasText: 'Substructure' }).getByTestId('ctl-cell-actual');
    await cell.click();
    await expect(page.locator('#ctl-drill-h')).toBeFocused();
    await expect(page.getByTestId('ctl-drill-row').first().locator('th[scope=row]')).not.toBeEmpty();
    await page.getByTestId('ctl-drill-close').click();
    await expect(page.getByTestId('ctl-drill')).toHaveCount(0);
    await expect(cell).toBeFocused();
    const no = answer(page, false); await page.getByTestId('ctl-reconcile').click(); expect(await no).toMatch(/Reconcile/);
    expect(out).toEqual([]);
    const yes = answer(page, true); await page.getByTestId('ctl-reconcile').click(); await yes;
    await expect(page.getByTestId('ctl-recon-note')).toBeVisible();
    await expect(page.getByTestId('ctl-recon-last')).toContainText(DATE);
    await everySize(page, page.getByTestId('site-control'), 'p407-after', { selector: TARGETS });
    const asks = [];
    page.on('request', (r) => { if (/\/site\/control\/dashboard\?/.test(r.url())) asks.push(r.url()); });
    await page.goto(`/site/control?projectId=${g.pid}&period=2026-13`);
    await expect(page.getByTestId('ctl-period-error')).toContainText(/YYYY-MM/);
    expect(asks).toEqual([]);
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'SE', g.U('se'), '/site/control', 'site.control.view');
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/site/control', 'site.control.view');
  });

  test('FR-248 P408 Quantity & Rate Variance: the grouping in the address, the rows and totals with row headers, a failed export said and retried, a wrong month stopped, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'PM', g.U('pm'), `/site/control-variance?projectId=${g.pid}&groupBy=RESOURCE`, files);
    const errors = watch(page);
    await expect(page.getByTestId('cvr-read')).toContainText(READ);
    await page.reload();
    await expect(page.getByTestId('cvr-by')).toHaveValue('RESOURCE');
    await expect(page.getByTestId('cvr-row').first().locator('th[scope=row]')).not.toBeEmpty();
    await expect(page.getByTestId('cvr-totals').locator('th[scope=row]')).toBeVisible();
    await page.route('**/control/variance/export*', (r) => r.abort());
    await page.getByTestId('cvr-export-pdf').click();
    await expect(page.getByTestId('cvr-file-error')).toContainText(OFFLINE);
    await page.unroute('**/control/variance/export*');
    const down = page.waitForEvent('download'); await page.getByTestId('cvr-export-csv').click();
    expect((await down).suggestedFilename()).toContain('.csv');
    await expect(page.getByTestId('cvr-file-note')).toContainText(/CSV/);
    await everySize(page, page.getByTestId('site-control-variance'), 'p408-after', { selector: TARGETS });
    await page.goto(`/site/control-variance?projectId=${g.pid}&period=11-2026`);
    await expect(page.getByTestId('cvr-period-error')).toContainText(/YYYY-MM/);
    expect(errors).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/site/control-variance', 'site.control.view');
  });

  test('FR-249 P409 Unallocated Costs: the list in the address, a proposal checked before it is sent, sending and approving asked first, withdrawing says why, India time, denied to SE and BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'QS', g.U('qs'), '/site/control-unallocated');
    const errors = watch(page);
    await expect(page.getByTestId('list-site.control_unallocated')).toBeVisible();
    await everySize(page, page.getByTestId('site-control-unallocated'), 'p409-list', { selector: TARGETS });
    await page.goto(`/site/control-unallocated?id=${g.alloc}`);
    const out = sent(page, /\/site\/control\/unallocated\//);
    await expect(page.getByTestId('alloc-asof')).toContainText(READ);
    await page.getByTestId('alloc-submit').click();
    await expect(page.getByTestId('alloc-error')).toContainText(/Choose the WBS node/);
    await expect(page.locator('#alloc-wbs')).toHaveAttribute('aria-invalid', 'true');
    expect(out).toEqual([]);
    await page.getByTestId('alloc-wbs').selectOption({ index: 2 });
    if (await page.locator('#alloc-code:enabled').count()) await page.getByTestId('alloc-code').selectOption({ index: 1 });
    await everySize(page, page.getByTestId('site-control-unallocated'), 'p409-after', { selector: TARGETS });
    const no = answer(page, false); await page.getByTestId('alloc-submit').click(); expect(await no).toMatch(/Send the allocation/);
    expect(out).toEqual([]);
    const yes = answer(page, true); await page.getByTestId('alloc-submit').click(); await yes;
    await expect(page.getByTestId('alloc-object')).toHaveAttribute('data-status', 'SUBMITTED');
    await page.getByTestId('alloc-withdraw').click();
    await page.getByTestId('alloc-reason-panel').fill('no');
    await page.getByTestId('alloc-reason-panel-go').click();
    await expect(page.getByTestId('alloc-reason-panel-error')).toContainText(/5 characters/);
    await page.getByTestId('alloc-reason-panel').fill('The node is to be confirmed by the PM');
    await page.getByTestId('alloc-reason-panel-go').click();
    await expect(page.getByTestId('alloc-object')).not.toHaveAttribute('data-status', 'SUBMITTED');
    await page.getByTestId('alloc-wbs').selectOption({ index: 2 });
    if (await page.locator('#alloc-code:enabled').count()) await page.getByTestId('alloc-code').selectOption({ index: 1 });
    const again = answer(page, true); await page.getByTestId('alloc-submit').click(); await again;
    await expect(page.getByTestId('alloc-object')).toHaveAttribute('data-status', 'SUBMITTED');
    expect(errors).toEqual([]);

    const pm = (await open(browser, info, g.c, 'PM', g.U('pm'), `/site/control-unallocated?id=${g.alloc}`)).page;
    const n2 = answer(pm, false); await pm.getByTestId('alloc-approve').click(); expect(await n2).toMatch(/Approve the allocation/);
    await expect(pm.getByTestId('alloc-object')).toHaveAttribute('data-status', 'SUBMITTED');
    const y2 = answer(pm, true); await pm.getByTestId('alloc-approve').click(); await y2;
    await expect(pm.getByTestId('alloc-object')).toHaveAttribute('data-status', 'ALLOCATED');
    await expect(pm.getByTestId('alloc-history').locator('tbody th[scope=row]').first()).toContainText(DATE);
    await denied(browser, info, g.c, 'SE', g.U('se'), '/site/control-unallocated', 'site.control.view');
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/site/control-unallocated', 'site.control.view');
  });

  test('FR-250 P410 New Material Request: a request checked before it is saved with links to the field, sending asked first, a lost connection keeps what was typed, denied to BD', async ({ browser }, info) => {
    const { page } = await open(browser, info, g.c, 'SE', g.U('se'), '/proc/material-requests/new');
    const errors = watch(page);
    const out = sent(page, /\/proc\/material-requests/, ['POST']);
    await expect(page.getByTestId('proc-mr-new')).toBeVisible();
    await page.getByTestId('mrn-save').click();
    await expect(page.getByTestId('mrn-error')).toContainText(/Choose the site/);
    await expect(page.getByTestId('mrn-error')).toContainText(/Add at least one item/);
    await page.getByTestId('mrn-site').selectOption({ index: 1 });
    await page.getByTestId('mrn-required').fill(shift(g.today, -1));
    await page.getByTestId('mrn-add').click();
    const sel = page.getByTestId('item-selector'); await sel.getByTestId('is-q').fill('OPCX'); await expect(sel.getByTestId('is-row')).toHaveCount(1); await sel.getByTestId('is-pick').check(); await sel.getByTestId('is-done').click();
    await expect(page.getByTestId('mrn-line')).toHaveCount(1);
    await page.getByTestId('mrn-save').click();
    await expect(page.getByTestId('mrn-error')).toContainText(/not be before today/);
    await expect(page.getByTestId('mrn-error')).toContainText(/quantity above zero/);
    await expect(page.locator('#mrn-required')).toHaveAttribute('aria-invalid', 'true');
    await page.getByTestId('mrn-error').getByRole('link', { name: /Quantity/ }).click();
    await expect(page.locator('#mrn-qty-0')).toBeFocused();
    expect(out).toEqual([]);
    await page.getByTestId('mrn-qty').fill('40');
    await page.getByTestId('mrn-required').fill(shift(g.today, 3));
    await page.getByTestId('mrn-purpose').fill('Slab pour on level 3');
    await expect(page.getByTestId('mr-stock')).toBeVisible();
    await everySize(page, page.getByTestId('proc-mr-new'), 'p410-after', { selector: TARGETS });
    await page.route('**/proc/material-requests', (r) => (r.request().method() === 'POST' ? r.abort() : r.continue()));
    await page.getByTestId('mrn-save').click();
    await expect(page.getByTestId('mrn-error')).toBeVisible();
    await expect(page.getByTestId('mrn-qty')).toHaveValue('40');
    await expect(page.getByTestId('mrn-purpose')).toHaveValue('Slab pour on level 3');
    await page.unroute('**/proc/material-requests');
    const before = out.length;
    const no = answer(page, false); await page.getByTestId('mrn-send').click(); expect(await no).toMatch(/1 line/);
    expect(out.length).toBe(before);
    const yes = answer(page, true); await page.getByTestId('mrn-send').click(); await yes;
    await expect(page).toHaveURL(/\/proc\/material-requests\?id=\d+/);
    expect(errors.filter((e) => !/Failed to fetch|ERR_FAILED|net::/.test(e))).toEqual([]);
    await denied(browser, info, g.c, 'BD', g.U('bd'), '/proc/material-requests/new', 'proc.material_request.create');
  });
});
