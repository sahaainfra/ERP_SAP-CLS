import { expect, test } from '@playwright/test';
import { axeScan, bigEnough, loadAxe, noOverflow } from './cls-page-helpers.js';
import { menu } from './shell-helpers.js';
import { api, open } from './hse-helpers.js';
import { ctrWorld } from './ctr-fixture.js';

// P594–P599: the commercial manager reaches each route from the menu and by its address; QA (QCE) is refused both; a failed read recovers
// with Retry; the page has no sideways scroll, 44 px targets and no axe violation; with the route's flag off the page and its entry go.
const routes = [
  { p: 'P594', path: '/ctr/contracts', page: 'ctr-contracts', request: '**/api/v1/ctr/contracts?**', flag: 'ff.ctr.p2101' },
  { p: 'P595', path: '/ctr/obligations', page: 'ctr-obligations', request: '**/api/v1/ctr/obligations?**', flag: 'ff.ctr.p2101' },
  { p: 'P596', path: '/ctr/amendments', page: 'ctr-amendments', request: '**/api/v1/ctr/amendments?**', flag: 'ff.ctr.p2101' },
  { p: 'P597', path: '/ctr/bank-guarantees', page: 'ctr-bank-guarantees', request: '**/api/v1/ctr/bank-guarantees?**', flag: 'ff.ctr.p2102' },
  { p: 'P598', path: '/ctr/insurances', page: 'ctr-insurances', request: '**/api/v1/ctr/insurances?**', flag: 'ff.ctr.p2102' },
  { p: 'P599', path: '/ctr/securities', page: 'ctr-securities', request: '**/api/v1/ctr/securities/exposure?**', flag: 'ff.ctr.p2102' },
];

for (const route of routes) {
  test(`${route.p} ${route.path} respects menu access, recovers after a failed read and follows its flag`, async ({ browser, request }, info) => {
    test.setTimeout(150_000);
    const tag = `a${info.project.name[0]}${Date.now().toString(36).slice(-5)}`; const w = await ctrWorld(request, tag);
    const denied = await open(browser, info, w.c, 'QCE', w.s.u('qce'), route.path);
    await expect(denied.page.getByTestId('no-permission')).toBeVisible();
    await expect(denied.page.getByTestId(route.page)).toHaveCount(0);
    await expect((await menu(denied.page)).locator(`a[href="${route.path}"]`)).toHaveCount(0);
    await denied.context.close();
    const { page } = await open(browser, info, w.c, 'COMMGR', w.s.u('c1'), route.path);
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
    await page.waitForLoadState('networkidle');
    await noOverflow(page);
    await bigEnough(root);
    await loadAxe(page);
    expect(await axeScan(root)).toEqual([]);
    await api(request, w.c, 'SYSADM', 'fixture-admin', 'patch', `/core/feature-flags/${route.flag}`, { scope: { level: 'company', companyId: w.c }, enabled: false, reason: 'Verify contract route availability' });
    await page.reload();
    await expect(page.getByTestId('flag-off')).toBeVisible();
    await expect((await menu(page)).locator(`a[href="${route.path}"]`)).toHaveCount(0);
  });
}
