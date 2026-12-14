// Part 03.05 — capture the shell independently of changing page content and the development identity bar.
import { expect, test } from '@playwright/test';
import { trackPageRequests } from './page-requests.js';

test.use({ reducedMotion: 'reduce', serviceWorkers: 'block' });

for (const theme of ['light', 'dark', 'high-contrast']) {
  test(`FR-01 FR-04 shell navigation and header in ${theme}`, async ({ page }, info) => {
    const phone = info.project.name === 'mobile';
    await page.addInitScript((selected) => {
      localStorage.setItem('erp.dev.identity', JSON.stringify({ user: 'shell-review', roles: 'PM', company: '1' }));
      localStorage.setItem('erp.appearance', JSON.stringify({ theme: selected, density: 'comfortable', language: 'en' }));
    }, theme);
    const settled = trackPageRequests(page);
    await page.goto('/home');
    const nav = page.locator('#sh-nav');
    await expect(page.locator('.sh-header')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect.poll(settled, { timeout: 20000 }).toEqual([]);
    await page.evaluate(() => document.fonts.ready);
    const options = { animations: 'disabled', maxDiffPixelRatio: 0.01 };
    await expect(page.locator('.sh-header')).toHaveScreenshot('header-' + theme + '.png', options);
    if (phone) {
      const bottom = page.getByTestId('bottom-nav');
      await expect(bottom).toHaveCSS('height', '76px');
      await expect(page.locator('.sh-header')).toHaveCSS('height', '56px');
      await expect(bottom).toHaveScreenshot('bottom-' + theme + '.png', options);
      await page.getByTestId('bottom-more').click();
      const drawer = page.locator('.sh-drawer');
      await expect(nav).toBeVisible();
      await expect(nav.locator('a').first()).toHaveCSS('height', '48px');
      await expect(drawer.getByRole('link', { name: 'Settings', exact: true })).toHaveAttribute('href', '/account/settings');
      await expect(drawer).toHaveScreenshot('drawer-' + theme + '.png', options);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('bottom-more')).toBeFocused();
      return;
    }
    await expect(nav).toHaveScreenshot('navigation-' + theme + '.png', options);
    if (info.project.name === 'tablet') {
      await nav.getByRole('button', { name: 'My Work', exact: true }).click();
      await expect(nav.locator('.sh-flyout')).toHaveScreenshot('flyout-' + theme + '.png', options);
    }
  });
}
