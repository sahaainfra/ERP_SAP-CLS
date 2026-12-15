import { withDashboardFilters } from './dashboard-filters.js';
import { test, expect } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { menu } from './shell-helpers.js';

test.use({ serviceWorkers: 'block' });

for (const [device, width, height, role] of [
  ['desktop', 1280, 800, 'PM'], ['tablet', 768, 1024, 'SE'], ['phone', 360, 740, 'SE'],
]) {
  test(`My Work opens from the menu and directly on ${device}`, async ({ page }, info) => {
    test.skip(info.project.name !== (device === 'phone' ? 'mobile' : 'desktop'), 'Run once per viewport.');
    await page.setViewportSize({ width, height });
    const company = await isolatedCompany(page.request, 'P053', info);
    await page.addInitScript(identity => {
      if (!localStorage.getItem('erp.dev.identity')) localStorage.setItem('erp.dev.identity', JSON.stringify(identity));
    }, company.identity(role));
    await page.goto('/');
    await (await menu(page)).locator('a[href="/work"]').first().click();
    await expect(page).toHaveURL(/\/work$/);
    await page.reload();
    const first = page.locator('.dash-grid article').first();
    await expect(first.getByTestId('widget-updated')).toContainText('Updated');
    const period = page.getByRole('form', { name: 'Dashboard filters' }).getByLabel('Period');
    const refresh = first.getByRole('button', { name: /^Refresh / });
    await withDashboardFilters(page, async () => {
      for (const control of [refresh, period]) {
        const bounds = await control.boundingBox();
        expect(bounds.height).toBeGreaterThanOrEqual(44);
        expect(bounds.width).toBeGreaterThanOrEqual(44);
      }
    });
    await refresh.focus();
    await expect(refresh).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (process.env.P053_CAPTURE) {
      await page.evaluate(() => document.querySelector('#page-title')?.scrollIntoView({ block: 'start' }));
      await page.screenshot({ path: process.env.P053_CAPTURE + '-' + device + '.png' });
    }
    const code = await first.getAttribute('data-widget');
    const path = '**/widgets/' + code + '/data*';
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await page.route(path, async route => {
      await gate;
      await route.continue();
    });
    await withDashboardFilters(page, () => period.selectOption('last-fy'));
    try {
      await expect(first.locator('.wd-body')).toHaveAttribute('aria-busy', 'true');
      await expect(first.getByTestId('widget-updated')).toBeEmpty();
      await expect(first.getByTestId('widget-view-all')).toHaveCount(0);
    } finally { release(); }
    await expect(first.getByTestId('widget-updated')).toContainText('Updated');
    await page.unroute(path);
    await page.route(path, route => route.fulfill({ status: 500, json: { error: { code: 'INTERNAL_ERROR', message: 'Refresh interrupted' } } }));
    await refresh.click();
    const error = first.getByRole('alert');
    await expect(error).toBeVisible();
    await expect(first.getByTestId('widget-view-all')).toHaveCount(0);
    await page.unroute(path);
    await error.getByRole('button').click();
    await expect(first.getByTestId('widget-updated')).toContainText('Updated');

    const off = await page.request.patch('/api/v1/core/feature-flags/ff.ui.p0307', {
      headers: company.headers(), data: { scope: { level: 'company', companyId: company.id }, enabled: false, reason: 'Check My Work access' },
    });
    expect(off.ok()).toBeTruthy();
    await page.reload();
    await expect(page.getByTestId('flag-off')).toBeVisible();
    await expect((await menu(page)).locator('a[href="/work"]')).toHaveCount(0);

    const other = await isolatedCompany(page.request, 'P053B', info);
    await page.evaluate(identity => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), other.identity(role));
    await page.goto('/work');
    await expect(first.getByTestId('widget-updated')).toContainText('Updated');
    await withDashboardFilters(page, () => expect(period).toHaveValue('this-fy'));
  });
}
