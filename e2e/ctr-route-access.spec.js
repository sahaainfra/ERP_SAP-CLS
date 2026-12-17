import { expect, test } from '@playwright/test';
import { axeScan, bigEnough, loadAxe, noOverflow } from './cls-page-helpers.js';
import { menu } from './shell-helpers.js';
import { api, open } from './hse-helpers.js';
import { billQtyWorld, certWorld, ctrPvcWorld, ctrSubWorld, ctrWorld, mbWorld, subWorld } from './ctr-fixture.js';

// P594–P630: the commercial manager (the QS on the measurement book) reaches each route from the menu and by its address; QA (QCE) is refused both; a failed read recovers
// with Retry; the page has no sideways scroll, 44 px targets and no axe violation; with the route's flag off the page and its entry go.
const routes = [
  { p: 'P594', path: '/ctr/contracts', page: 'ctr-contracts', request: '**/api/v1/ctr/contracts?**', flag: 'ff.ctr.p2101' },
  { p: 'P595', path: '/ctr/obligations', page: 'ctr-obligations', request: '**/api/v1/ctr/obligations?**', flag: 'ff.ctr.p2101' },
  { p: 'P596', path: '/ctr/amendments', page: 'ctr-amendments', request: '**/api/v1/ctr/amendments?**', flag: 'ff.ctr.p2101' },
  { p: 'P597', path: '/ctr/bank-guarantees', page: 'ctr-bank-guarantees', request: '**/api/v1/ctr/bank-guarantees?**', flag: 'ff.ctr.p2102' },
  { p: 'P598', path: '/ctr/insurances', page: 'ctr-insurances', request: '**/api/v1/ctr/insurances?**', flag: 'ff.ctr.p2102' },
  { p: 'P599', path: '/ctr/securities', page: 'ctr-securities', request: '**/api/v1/ctr/securities/exposure?**', flag: 'ff.ctr.p2102' },
  { p: 'P600', path: '/ctr/work-orders', page: 'ctr-work-orders', request: '**/api/v1/ctr/work-orders?**', flag: 'ff.ctr.p2103', sub: true },
  { p: 'P601', path: '/ctr/wo-margin', page: 'ctr-wo-margin-report', request: '**/api/v1/ctr/wo-margin**', flag: 'ff.ctr.p2103', sub: true },
  { p: 'P602', path: '/ctr/subcontractors', page: 'ctr-subcontractors', request: '**/api/v1/ctr/subcontractors', flag: 'ff.ctr.p2104', sub: true },
  { p: 'P603', path: '/ctr/sub-compliance', page: 'ctr-sub-compliance', request: '**/api/v1/ctr/sub-compliance?**', flag: 'ff.ctr.p2104', sub: true },
  { p: 'P604', path: '/ctr/sub-strength', page: 'ctr-sub-strength', request: '**/api/v1/ctr/subcontractors', flag: 'ff.ctr.p2104', sub: true },
  { p: 'P605', path: '/ctr/variations', page: 'ctr-variations', request: '**/api/v1/ctr/change-requests?**', flag: 'ff.ctr.p2105', sub: true },
  { p: 'P606', path: '/ctr/variation-summary', page: 'ctr-var-summary', request: '**/api/v1/ctr/variation-summary**', flag: 'ff.ctr.p2105', sub: true },
  { p: 'P607', path: '/ctr/claims', page: 'ctr-claims', request: '**/api/v1/ctr/claims?**', flag: 'ff.ctr.p2106', sub: true },
  { p: 'P608', path: '/ctr/claim-watchlist', page: 'ctr-watchlist', request: '**/api/v1/ctr/claim-watchlist**', flag: 'ff.ctr.p2106', sub: true },
  { p: 'P609', path: '/ctr/disputes', page: 'ctr-disputes', request: '**/api/v1/ctr/disputes?**', flag: 'ff.ctr.p2106', sub: true },
  { p: 'P610', path: '/ctr/pvc', page: 'ctr-pvc', request: '**/api/v1/ctr/pvc-formulas', flag: 'ff.ctr.p2107', world: 'pvc' },
  { p: 'P611', path: '/ctr/escalations', page: 'ctr-escalations', request: '**/api/v1/ctr/escalations?**', flag: 'ff.ctr.p2107', world: 'pvc' },
  { p: 'P612', path: '/ctr/ld-exposure', page: 'ctr-ld', request: '**/api/v1/ctr/ld-exposure', flag: 'ff.ctr.p2107', world: 'pvc' },
  { p: 'P613', path: '/bill/mb-record', page: 'bill-mb-form', request: '**/api/v1/bill/mb-entries/options', flag: 'ff.bill.p2201', world: 'mb' },
  { p: 'P614', path: '/bill/mb-entries', page: 'bill-mb-list', request: '**/api/v1/bill/mb-entries?**', flag: 'ff.bill.p2201', world: 'mb' },
  { p: 'P615', path: '/bill/mb-abstract', page: 'bill-abstract', request: '**/api/v1/bill/mb-abstract/projects', flag: 'ff.bill.p2201', world: 'mb' },
  { p: 'P616', path: '/bill/qty-recon', page: 'bill-recon', request: '**/api/v1/bill/qty-recon/options', flag: 'ff.bill.p2202', world: 'billQty' },
  { p: 'P617', path: '/bill/qty-limits', page: 'bill-limits', request: '**/api/v1/bill/qty-recon/options', flag: 'ff.bill.p2202', world: 'billQty' },
  { p: 'P618', path: '/bill/deviations', page: 'bill-deviations', request: '**/api/v1/bill/deviation-statements?**', flag: 'ff.bill.p2202', world: 'billQty' },
  { p: 'P619', path: '/bill/client-bills', page: 'bill-client-bills', request: '**/api/v1/bill/client-bills?**', flag: 'ff.bill.p2203', world: 'billQty' },
  { p: 'P620', path: '/bill/client-bill-new', page: 'bill-cb-form', request: '**/api/v1/bill/client-bills/options', flag: 'ff.bill.p2203', world: 'billQty' },
  // the abstract reads a bill only once one is chosen: it is opened on RA-1 (`at`), and the menu still links the bare route
  { p: 'P621', path: '/bill/client-bill-abstract', at: (w) => `/bill/client-bill-abstract?id=${w.b1}`, page: 'bill-cb-abstract', request: '**/api/v1/bill/client-bills/*', flag: 'ff.bill.p2203', world: 'cert' },
  { p: 'P622', path: '/bill/certification-new', page: 'bill-ce-form', request: '**/api/v1/bill/certifications/options', flag: 'ff.bill.p2204', world: 'cert' },
  { p: 'P623', path: '/bill/certifications', page: 'bill-certifications', request: '**/api/v1/bill/certifications?**', flag: 'ff.bill.p2204', world: 'cert' },
  { p: 'P624', path: '/bill/tax-invoices', page: 'bill-tax-invoices', request: '**/api/v1/bill/tax-invoices?**', flag: 'ff.bill.p2204', world: 'cert' },
  { p: 'P625', path: '/bill/cert-analysis', page: 'bill-cert-analysis', request: '**/api/v1/bill/cert-analysis/projects', flag: 'ff.bill.p2204', world: 'cert' },
  // P626–P630: the QS on the subcontractor pages, the accounts executive (FINEX) on the vendor invoices (the QS holds no vendor invoice grant)
  { p: 'P626', path: '/bill/sub-measure', page: 'bill-sub-measure', request: '**/api/v1/bill/sub-measurements?**', flag: 'ff.bill.p2205', world: 'works' },
  { p: 'P627', path: '/bill/sub-bills', page: 'bill-sub-bills', request: '**/api/v1/bill/sub-bills?**', flag: 'ff.bill.p2205', world: 'works' },
  { p: 'P628', path: '/bill/sub-bill-new', page: 'bill-sb-form', request: '**/api/v1/bill/sub-bills/options', flag: 'ff.bill.p2205', world: 'works' },
  { p: 'P629', path: '/bill/vendor-invoices', page: 'bill-vendor-invoices', request: '**/api/v1/bill/vendor-invoices?**', flag: 'ff.bill.p2206', world: 'works', role: ['FINEX', 'fin'] },
  { p: 'P630', path: '/bill/vendor-invoice-new', page: 'bill-vi-form', request: '**/api/v1/bill/vendor-invoices/options', flag: 'ff.bill.p2206', world: 'works', role: ['FINEX', 'fin'] },
];
// P600–P609 share one world per device (it is slow to make); each test turns its flag back on when it is done.
const shared = {};
// a company's flag row is versioned once written: later changes carry the version the last change returned
const versions = {};
const setFlag = async (request, c, flag, enabled) => { const k = `${c}:${flag}`; const saved = await api(request, c, 'SYSADM', 'fixture-admin', 'patch', `/core/feature-flags/${flag}`, { scope: { level: 'company', companyId: c }, enabled, reason: enabled ? 'Restore after the check' : 'Verify contract route availability', ...(versions[k] ? { version: versions[k] } : {}) }); versions[k] = saved.version; };
const WORLDS = { pvc: ctrPvcWorld, mb: mbWorld, billQty: billQtyWorld, cert: certWorld, works: subWorld };
const worldFor = async (route, request, info) => {
  if (route.world) { shared[`${route.world}:${info.project.name}`] ??= WORLDS[route.world](request, `${route.world[0]}${info.project.name[0]}${Date.now().toString(36).slice(-5)}`); return shared[`${route.world}:${info.project.name}`]; }
  if (!route.sub) return ctrWorld(request, `a${info.project.name[0]}${Date.now().toString(36).slice(-5)}`);
  shared[info.project.name] ??= ctrSubWorld(request, `s${info.project.name[0]}${Date.now().toString(36).slice(-5)}`); return shared[info.project.name];
};

for (const route of routes) {
  test(`${route.p} ${route.path} respects menu access, recovers after a failed read and follows its flag`, async ({ browser, request }, info) => {
    test.setTimeout(150_000);
    const w = await worldFor(route, request, info); const [role, user] = route.role ?? (['mb', 'billQty', 'cert', 'works'].includes(route.world) ? ['QS', 'qs'] : ['COMMGR', 'c1']);
    const at = route.at ? route.at(w) : route.path;
    const denied = await open(browser, info, w.c, 'QCE', w.s.u('qce'), at);
    await expect(denied.page.getByTestId('no-permission')).toBeVisible();
    await expect(denied.page.getByTestId(route.page)).toHaveCount(0);
    await expect((await menu(denied.page)).locator(`a[href="${route.path}"]`)).toHaveCount(0);
    await denied.context.close();
    const { page, settle } = await open(browser, info, w.c, role, w.s.u(user), at, { probe: true });
    await expect(page.getByTestId(route.page)).toBeVisible();
    await expect((await menu(page)).locator(`a[href="${route.path}"]`)).toHaveCount(1);
    await page.keyboard.press('Escape');
    await page.route(route.request, (r) => r.abort());
    await page.reload();
    const error = page.getByTestId('error-state');
    await expect(error).toBeVisible();
    await page.unroute(route.request);
    await error.getByRole('button').first().click();
    await expect(error).toHaveCount(0);
    const root = page.getByTestId(route.page);
    await expect(root).toBeVisible();
    await settle();
    await page.evaluate(() => document.fonts.ready);
    await noOverflow(page);
    await bigEnough(root);
    await loadAxe(page);
    expect(await axeScan(root)).toEqual([]);
    await setFlag(request, w.c, route.flag, false);
    await page.reload();
    await expect(page.getByTestId('flag-off')).toBeVisible();
    await expect((await menu(page)).locator(`a[href="${route.path}"]`)).toHaveCount(0);
    if (route.sub || route.world) await setFlag(request, w.c, route.flag, true);
  });
}
