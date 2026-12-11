import { expect, test } from '@playwright/test';
import { axeScan, bigEnough, loadAxe, noOverflow } from './cls-page-helpers.js';
import { menu } from './shell-helpers.js';
import { api, company, open, world } from './hse-helpers.js';

const routes = [
  { path: '/rmc/cost-report', role: 'PLANTMGR', denied: 'QCE', page: 'rmc-cost-report', request: '**/api/v1/rmc/cost-report', flag: 'ff.rmc.p2003' },
  { path: '/rmc/receipt', role: 'SE', denied: 'QCE', page: 'rmc-receipt', request: '**/api/v1/rmc/delivery-tickets?**' },
  { path: '/rmc/consumption', role: 'QCE', denied: 'SE', page: 'rmc-consumption', request: '**/api/v1/rmc/consumption' },
  { path: '/rmc/costing', role: 'PLANTMGR', denied: 'QCE', page: 'rmc-costing', request: '**/api/v1/rmc/cost-periods/options' },
];

for (const route of routes) {
  test(`${route.path} respects menu access and recovers after a failed read`, async ({ browser, request }, info) => {
    test.setTimeout(90000);
    const tag = Date.now().toString(36);
    const c = await company(request, tag.toUpperCase());
    const fixture = world(c, tag, [['reader', route.role], ['other', route.denied]]);
    const denied = await open(browser, info, c, route.denied, fixture.u('other'), route.path);
    await expect(denied.page.getByTestId(route.page)).toHaveCount(0);
    await expect(denied.page.getByTestId('no-permission')).toBeVisible();
    await expect((await menu(denied.page)).locator(`a[href="${route.path}"]`)).toHaveCount(0);
    await denied.context.close();
    const { page } = await open(browser, info, c, route.role, fixture.u('reader'), route.path);
    await expect(page.getByTestId(route.page)).toBeVisible();
    await expect((await menu(page)).locator(`a[href="${route.path}"]`)).toHaveCount(1);
    await page.route(route.request, (request) => request.abort());
    await page.reload();
    const error = page.getByTestId('error-state');
    await expect(error).toBeVisible();
    await page.unroute(route.request);
    await error.getByRole('button').click();
    await expect(error).toHaveCount(0);
    await expect(page.getByTestId(route.page)).toBeVisible();
    const root = page.getByTestId(route.page);
    await noOverflow(page);
    await bigEnough(root);
    await loadAxe(page);
    expect(await axeScan(root)).toEqual([]);
    const flag = route.flag ?? (route.path === '/rmc/costing' ? 'ff.rmc.p2003' : 'ff.rmc.p2002');
    await api(request, c, 'SYSADM', 'fixture-admin', 'patch', `/core/feature-flags/${flag}`, {
      scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify RMC route availability',
    });
    await page.reload();
    await expect(page.getByTestId('flag-off')).toBeVisible();
    await expect((await menu(page)).locator(`a[href="${route.path}"]`)).toHaveCount(0);
  });
}
