// Part 03.05 — capture the shell independently of changing page content and the development identity bar.
import { expect, test } from '@playwright/test';
import { trackPageRequests } from './page-requests.js';

test.use({ reducedMotion: 'reduce', serviceWorkers: 'block' });

for (const theme of ['light', 'dark', 'high-contrast']) {
  test(`FR-01 FR-04 shell navigation and header in ${theme}`, async ({ page }, info) => {
    test.skip(info.project.name === 'mobile', 'The phone uses a separate drawer and bottom navigation.');
    await page.addInitScript((selected) => {
      localStorage.setItem('erp.dev.identity', JSON.stringify({ user: 'shell-review', roles: 'PM', company: '1' }));
      localStorage.setItem('erp.appearance', JSON.stringify({ theme: selected, density: 'comfortable', language: 'en' }));
    }, theme);
    const settled = trackPageRequests(page);
    await page.goto('/home');
    const nav = page.locator('#sh-nav');
    await expect(nav).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect.poll(settled, { timeout: 20000 }).toEqual([]);
    await page.evaluate(() => document.fonts.ready);
    const options = { animations: 'disabled', maxDiffPixelRatio: 0.01 };
    await expect(page.locator('.sh-header')).toHaveScreenshot('header-' + theme + '.png', options);
    await expect(nav).toHaveScreenshot('navigation-' + theme + '.png', options);
    if (info.project.name === 'tablet') {
      await nav.getByRole('button', { name: 'My Work', exact: true }).click();
      await expect(nav.locator('.sh-flyout')).toHaveScreenshot('flyout-' + theme + '.png', options);
    }
  });
}
