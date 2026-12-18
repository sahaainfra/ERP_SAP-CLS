import { test, expect } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { trackPageRequests } from './page-requests.js';

// Part 166.4. A new browser context per case measures the production build from
// navigation start, including the shell and the page's own lazy imports.
const screens = [
  ['/home', 'PM', '.launchpad [data-testid="tile-work"]'],
  ['/hr/employees', 'HRMGR', '[data-testid="ed-status"]'],
  ['/tasks', 'PM', '[data-testid="my-tasks"] [role="tab"]'],
  ['/finance/dashboard', 'CFO', '[data-testid="db-period"]'],
  ['/proc/dashboard', 'DIR', '[data-testid="overview-ov-proc"] form select'],
];

// Tracing snapshots of the DOM compete with the first render on large menus.
test.use({ serviceWorkers: 'block', trace: 'off' });
let company;
test.beforeAll(async ({ request }, info) => {
  company = await isolatedCompany(request, 'SPEED', info);
});

async function measureScreen(page, path, role, selector) {
  if (page.viewportSize().width < 600 && ['/proc/dashboard', '/finance/dashboard'].includes(path)) {
    selector = '[data-testid="dashboard-filters-button"]';
  }
  const settled = trackPageRequests(page);
  await page.addInitScript(({ identity, selector }) => {
    localStorage.setItem('erp.dev.identity', JSON.stringify(identity));
    const metric = { ready: null, shift: 0, afterReady: 0, largestLateShift: null };
    window.erpSpeed = metric;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.hadRecentInput) continue;
        metric.shift += entry.value;
        if (metric.ready !== null && entry.startTime >= metric.ready) {
          metric.afterReady += entry.value;
          if (entry.value > (metric.largestLateShift?.value ?? 0)) {
            // GitHub annotations survive even when trace downloads are unavailable.
            // Record geometry and element types only, never document content.
            const rect = ({ x, y, width, height }) => [x, y, width, height].map(Math.round);
            metric.largestLateShift = {
              value: entry.value,
              sources: (entry.sources ?? []).map(({ node, previousRect, currentRect }) => ({
                tag: node?.nodeName, from: rect(previousRect), to: rect(currentRect),
              })),
            };
          }
        }
      }
    }).observe({ type: 'layout-shift', buffered: true });
    function measure() {
      const control = document.querySelector(selector);
      if (control?.checkVisibility() && !control.matches(':disabled, [aria-disabled=true]') && control.getClientRects().length) {
        metric.ready = performance.now();
      } else requestAnimationFrame(measure);
    }
    requestAnimationFrame(measure);
  }, { identity: company.identity(role), selector });

  await page.goto(path);
  await page.waitForFunction(() => window.erpSpeed.ready !== null);
  const control = page.locator(selector).first();
  await expect(control).toBeVisible();
  await expect(control).toBeEnabled();
  await expect.poll(settled, { timeout: 30_000 }).toEqual([]);
  return page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const root = document.documentElement;
    return { ...window.erpSpeed, width: root.clientWidth, overflow: root.scrollWidth - root.clientWidth };
  });
}

for (const [path, role, selector] of screens) {
  test(`FR-01 first usable control, stable layout and page width on ${path}`, async ({ browser }, info) => {
    test.skip(info.project.name === 'tablet', 'Desktop and 360 px phone speed checks');
    // Take the median of three cold contexts, like the project's Lighthouse runs.
    // Layout and width must pass on every visit, including the first one.
    const samples = [];
    for (let i = 0; i < 3; i++) {
      const page = await browser.newPage();
      try {
        const result = await measureScreen(page, path, role, selector);
        samples.push(result);
        if (info.project.name === 'mobile') expect(result.width).toBe(360);
        expect.soft(result.overflow).toBe(0);
        expect.soft(result.shift).toBeLessThanOrEqual(0.1);
        expect.soft(result.afterReady, `Largest post-ready shift on ${path}: ${JSON.stringify(result.largestLateShift)}`).toBeLessThanOrEqual(0.01);
      } finally {
        await page.close();
      }
    }
    await info.attach('page-speed', { body: JSON.stringify(samples), contentType: 'application/json' });
    console.log(info.project.name, path, JSON.stringify(samples));
    const median = samples.map((m) => m.ready).sort((a, b) => a - b)[1];
    expect(median).toBeLessThan(2500);
  });
}

test('U-06 phone table cards switch back to a table at 600 px', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'Exercise the boundary once with touch enabled');
  await page.addInitScript((identity) => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), company.identity());
  await page.goto('/admin/design-system/forms');
  const table = page.locator('.gallery-registry table').first();
  const cell = table.locator('tbody td').first();
  await expect(cell).toBeVisible();
  for (const width of [599, 600, 640, 820, 360]) {
    await page.setViewportSize({ width, height: 800 });
    const phone = width < 600;
    await expect(table).toHaveCSS('display', phone ? 'block' : 'table');
    await expect(cell).toHaveCSS('display', phone ? 'block' : 'table-cell');
    const caption = await cell.evaluate((el) => getComputedStyle(el, '::before').content);
    if (phone) expect(caption).toBe(JSON.stringify(await cell.getAttribute('data-label')));
    else expect(caption).toBe('none');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  }
});
