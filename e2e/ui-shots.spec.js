// Part 03.10 — visual checks for migrated screens.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isolatedCompany } from './fixtures.js';
import { trackPageRequests } from './page-requests.js';
import { TEMPLATE_PERMISSIONS } from '../src/server/platform/authz/templates.js';

// Use the internal roles from the existing UI sweep to reach business pages.
const roles = Object.keys(TEMPLATE_PERMISSIONS).filter((role) => !/^(X-.*|GUARD|EMP|SUBCO)$/.test(role)).join(',');
const { UI_SHOTS_ROUTES: file, UI_SHOTS_TAG: tag } = process.env;
// Normal Playwright runs discover this file too. Only generate tests when requested.
const routes = file ? readFileSync(file, 'utf8').split(/\r?\n/).map((line) => line.trim()).filter(Boolean) : [];
if (file && !/^[\w-][\w.-]*$/.test(tag ?? '')) throw new Error('Set UI_SHOTS_TAG to a directory name.');
if (file && !routes.length) throw new Error('UI_SHOTS_ROUTES contains no paths.');

test.use({ serviceWorkers: 'block', reducedMotion: 'reduce' });
let identity;
test.beforeAll(async ({ request }, info) => {
  const company = await isolatedCompany(request, 'SHOT', info);
  identity = company.identity(roles);
});

const slugs = new Set();
for (const route of routes) {
  if (!/^\/(?![/\\])/.test(route)) throw new Error(`Expected a local path: ${route}`);
  const slug = route.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '') || 'root';
  if (slugs.has(slug)) throw new Error(`Duplicate screenshot name: ${slug}`);
  slugs.add(slug);

  test(`capture ${route}`, async ({ page }, info) => {
    // The complete guide is over 90,000 pixels tall on desktop.
    const guide = route === '/admin/architecture';
    test.setTimeout(guide ? 180_000 : 90_000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript((user) => {
      localStorage.setItem('erp.dev.identity', JSON.stringify(user));
      localStorage.setItem('erp.appearance', JSON.stringify({ theme: 'light', density: 'comfortable', language: 'en' }));
    }, identity);
    const settled = trackPageRequests(page);
    await page.goto(route);
    await expect.poll(settled, { timeout: 30_000 }).toEqual([]);
    // The guide appends sections over several frames after its last request.
    if (guide) {
      await expect(page.locator('.architecture-report [aria-busy="true"]')).toHaveCount(0, { timeout: 30_000 });
    }
    // For full-page capture, include phone cards that Chromium would leave unpainted.
    if (route === '/admin/operations/schedules') {
      await page.addStyleTag({ content: '.schedule-page .plain-grid tbody tr { content-visibility: visible; }' });
    }
    await page.evaluate(() => document.fonts.ready);
    const folder = join('reports', 'ui-shots', tag, info.project.name);
    const options = { animations: 'disabled', caret: 'hide' };
    await page.screenshot({ ...options, path: join(folder, `${slug}.png`), fullPage: !guide });
    if (guide) {
      // A single bitmap leaves deferred sections blank. Keep the original
      // viewport above, then scroll through the whole document at the same
      // width. Overlap captures so fixed navigation never conceals a line.
      const height = 4500;
      await page.setViewportSize({ width: page.viewportSize().width, height });
      let previous = -1;
      for (let part = 1; ; part++) {
        const { top, end } = await page.evaluate(async () => {
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          return { top: scrollY, end: scrollY + innerHeight >= document.documentElement.scrollHeight - 1 };
        });
        expect(top, 'The guide must advance between captures').toBeGreaterThan(previous);
        await page.screenshot({ ...options, path: join(folder, slug, `part-${String(part).padStart(3, '0')}.png`) });
        if (end) break;
        previous = top;
        await page.evaluate(step => scrollBy({ top: step, behavior: 'instant' }), height - 750);
      }
    }
    expect(errors).toEqual([]);
    await expect(page.locator('[data-testid="page-crashed"], [data-testid="page-load-failed"]')).toHaveCount(0);
  });
}
