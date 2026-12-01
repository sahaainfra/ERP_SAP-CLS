import { test, expect } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { pageCode, registeredPages } from './pages.js';
import { trackPageRequests } from './page-requests.js';

// Development-header mode (port 3100). Part 03.10, FR-05, T-01: the visual regression baseline. Every page of the application, as a super administrator
// sees it, in the light, dark and high-contrast themes at 360, 768 and 1280 px wide: the first screen of each page is compared with the stored image.
// A page whose content changes from run to run (times, counts of what other tests did) is compared with its content masked, so what is checked is the
// frame, the header, the headings, the colours and the layout. The file is named a0 so that it runs first, on a database no other test has used. The baselines are of the Linux image the tests run on; change them on purpose with
// `npm run test:visual:update` and review the images in the pull request.
const H = (roles, company, user) => ({ 'x-erp-user': user, 'x-erp-roles': roles, 'x-erp-company': String(company), 'content-type': 'application/json', 'idempotency-key': `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}` });
const THEMES = ['light', 'dark', 'high-contrast'];
const SIZES = [{ width: 360, height: 740 }, { width: 768, height: 1024 }, { width: 1280, height: 800 }];
// pages whose content is the state of the whole system or of the clock: only their frame is compared
const VOLATILE = new Set(['/admin/integration-matrix', '/admin/reconciliation-health', '/admin/page-audit', '/admin/navigation', '/admin/audit', '/admin/security-events', '/admin/operations', '/admin/operations/health', '/admin/operations/jobs', '/admin/operations/schedules', '/admin/operations/dead-letters', '/admin/integrations/log', '/admin/data-health', '/admin/about', '/admin/architecture', '/admin/security/routes',
  '/admin/migration', '/account/sessions', '/admin/security/login-history', '/work', '/home', '/admin/console', '/admin/feature-flags', '/admin/formulas/shadow', '/admin/sample-requests/overview', '/field']);
// VISUAL_ROUTES_FILE (one route a line) limits the run to the pages a part changed: the whole baseline takes longer than one run may last
const only = process.env.VISUAL_ROUTES_FILE ? new Set(readFileSync(process.env.VISUAL_ROUTES_FILE, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean)) : null;
// D-914: a page without a recorded baseline is not compared (Playwright would write one and fail): it waits for a reviewed baseline
// (docs/erp/E2E_EVIDENCE.md, `npm run test:visual:update` with VISUAL_ROUTES_FILE naming it) and is listed in the run's annotations.
const hasBaseline = (route) => existsSync(new URL(`./a0-visual.spec.js-snapshots/${pageCode(route).replace(/[^A-Za-z0-9-]/g, "-")}-light-1280-desktop-linux.png`, import.meta.url));
const updating = process.argv.includes('--update-snapshots') || process.argv.includes('-u');
const candidates = registeredPages().filter((p) => !p.onboardingOnly && (!only || only.has(p.route)));
const pages = candidates.filter((p) => updating || hasBaseline(p.route));
const withoutBaseline = candidates.filter((p) => !updating && !hasBaseline(p.route)).map((p) => p.route);

async function company(request, code) {
  const res = await request.post('/api/v1/iam/org/companies', { headers: H('SYSADM', 1, 'e2e-setup'), data: { code, legalName: `${code} Infra Pvt Ltd`, shortName: code } });
  expect(res.status(), await res.text()).toBeLessThan(300);
  return (await res.json()).data.id;
}

for (const theme of THEMES) {
  test(`T-01 FR-05 visual baseline of every page, ${theme} theme, at 360, 768 and 1280 px`, async ({ browser, request }, info) => {
    test.skip(info.project.name === 'mobile', 'the three widths are set here');
    if (withoutBaseline.length) info.annotations.push({ type: 'no baseline yet (D-914)', description: withoutBaseline.join(', ') });
    test.setTimeout(7_200_000); // 633 pages x 3 widths at part 166.2: about 1 900 screenshots a theme
    const c = await company(request, `VIS${theme.slice(0, 2).toUpperCase()}`);
    const context = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: SIZES[2], reducedMotion: 'reduce' });
    await context.addInitScript(([v, th]) => { localStorage.setItem('erp.dev.identity', JSON.stringify(v)); localStorage.setItem('erp.appearance', JSON.stringify({ theme: th, density: 'comfortable', language: 'en' })); localStorage.setItem('erp.shell.closed-groups', JSON.stringify([])); }, [{ user: 'e2e-visual', roles: 'SUPADM', company: String(c) }, theme]);
    const page = await context.newPage();
    const settled = trackPageRequests(page);
    for (const p of pages) {
      for (const size of SIZES) {
        await page.setViewportSize(size);
        await page.goto(p.route);
        await expect(page.locator('main')).toBeVisible();
        await expect.poll(settled, { timeout: 30_000, message: `Page requests settled for ${p.route}` }).toEqual([]);
        // a page of changing content: its content is hidden (not covered by a mask, which would cover the fixed bar of a phone when the content grows)
        if (VOLATILE.has(p.route)) await page.addStyleTag({ content: 'main > *:not(:first-child), .sh-crumbs { visibility: hidden !important; }' }); // a rule, so a page that draws again keeps it
        await expect(page).toHaveScreenshot(`${pageCode(p.route)}-${theme}-${size.width}.png`, {
          animations: 'disabled', caret: 'hide', scale: 'css', maxDiffPixelRatio: 0.01, timeout: 60_000, // a large page (the registry grows with every part) under the load of the whole run needs longer than 5 s to settle; the comparison is unchanged
        });
      }
    }
    await context.close();
  });
}
