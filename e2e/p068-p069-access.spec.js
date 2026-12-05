import { expect, test } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { menu } from './shell-helpers.js';

for (const [route, flag, allowed, denied] of [
  ['/admin/sample-requests', 'ff.ui.p0302', 'PM', 'SE'],
  ['/admin/workflows', 'ff.eng.p0401', 'PROCMGR', 'SK'],
]) {
  test('AC-04 Menu and direct entry follow company flag and role on ' + route, async ({ page, request, browser }, info) => {
    const co = await isolatedCompany(request, 'REG', info);
    await page.addInitScript(actor => localStorage.setItem('erp.dev.identity', JSON.stringify(actor)), co.identity(allowed));
    await page.goto(route);
    await expect(page.locator('main h1')).toBeVisible();
    await expect((await menu(page)).locator('a[href="' + route + '"]')).toHaveCount(1);
    if (route === '/admin/workflows') await expect(page.getByTestId('wd-new')).toHaveCount(0);

    const restricted = await browser.newContext({ ...info.project.use });
    try {
      await restricted.addInitScript(actor => localStorage.setItem('erp.dev.identity', JSON.stringify(actor)), co.identity(denied));
      const other = await restricted.newPage();
      await other.goto(route);
      await expect(other.getByTestId('no-permission')).toBeVisible();
      await expect((await menu(other)).locator('a[href="' + route + '"]')).toHaveCount(0);
    } finally {
      await restricted.close();
    }

    const off = await request.patch('/api/v1/core/feature-flags/' + flag, { headers: co.headers(), data: {
      scope: { level: 'company', companyId: co.id }, enabled: false, reason: 'Verify route availability',
    } });
    expect(off.ok()).toBeTruthy();
    await page.reload();
    await expect(page.getByTestId('flag-off')).toBeVisible();
    await expect((await menu(page)).locator('a[href="' + route + '"]')).toHaveCount(0);
  });
}
