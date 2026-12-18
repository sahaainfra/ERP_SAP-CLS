// Part 03.05 — capture the shell independently of changing page content and the development identity bar.
import { expect, test } from '@playwright/test';
import { configureCompany, isolatedCompany } from './fixtures.js';
import { trackPageRequests } from './page-requests.js';

test.use({ reducedMotion: 'reduce', serviceWorkers: 'block' });

for (const theme of ['light', 'dark', 'high-contrast']) {
  test(`FR-01 FR-04 shell navigation and header in ${theme}`, async ({ page, request }, info) => {
    const phone = info.project.name === 'mobile';
    // These references show the PM shell before a first project has been created.
    const fixture = await isolatedCompany(request, 'SHVIS', info);
    await configureCompany(request, fixture);
    await page.addInitScript(([selected, identity]) => {
      localStorage.setItem('erp.dev.identity', JSON.stringify(identity));
      localStorage.setItem('erp.appearance', JSON.stringify({ theme: selected, density: 'comfortable', language: 'en' }));
    }, [theme, fixture.identity('PM', 'shell-review')]);
    const settled = trackPageRequests(page);
    await page.goto('/home');
    const nav = page.locator('#sh-nav');
    await expect(page.locator('.sh-header')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect.poll(settled, { timeout: 20000 }).toEqual([]);
    await expect(page.locator('.sh-header .sh-context')).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    const options = { animations: 'disabled', maxDiffPixelRatio: 0.01 };
    const header = page.locator('.sh-header');
    // Surface the control positions in CI annotations even when the screenshot archive is unavailable.
    // Only report layout and CSS classes, never the signed-in person's text.
    const geometry = await header.evaluate(el => [el, ...el.children].flatMap(control => {
      const { x, y, width, height } = control.getBoundingClientRect();
      return width && height ? [`${control.className} ${[x, y, width, height].map(Math.round).join(',')}`] : [];
    }));
    await expect(header, `Header ${theme} (x,y,width,height) ${geometry.join(' | ')}`).toHaveScreenshot('header-' + theme + '.png', options);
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
