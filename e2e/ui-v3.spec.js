import { test, expect } from '@playwright/test';
import { once } from 'node:events';
import { PASSWORD } from './iam-fixture-password.js';
import { configureCompany, isolatedCompany } from './fixtures.js';
import { trackPageRequests } from './page-requests.js';
import { onlyRoutes, registeredPages } from './pages.js';
import { TEMPLATE_PERMISSIONS } from '../src/server/platform/authz/templates.js';

// Part 166.2, T-01 to T-04: every registered page, opened in a company of its own by a user holding every internal role (the super administrator
// alone sees only the platform pages: the others would show their no-access state, not their content), on the viewport of the project
// (desktop 1280, mobile 360):
//  T-01 the page names itself with the shared PageHeader (or, when it only shows a state, with the state's own heading);
//  T-02 no key figure is laid out in the form grid;
//  T-03 on a phone nothing scrolls the page sideways, and every table is cards or opted out (data-no-cards) in a box that scrolls on its own;
//  T-04 with the text 25 % larger, no header, key-figure tile or button cuts its words off.
const only = onlyRoutes();
const pages = registeredPages().filter((p) => !p.onboardingOnly && (!only || only.has(p.route)));
// every internal role: the external portal roles (X-*), the guard, the employee and the subcontractor have shells of their own
const ROLES = Object.keys(TEMPLATE_PERMISSIONS).filter((c) => !/^(X-.*|GUARD|EMP|SUBCO)$/.test(c)).join(',');

// Only the separate work preview provides this route and its data. Use its actual
// sign-in flow and a loopback port per worker, with no dev identity or shared users.
async function withWorkPreview(browser, info, inspect) {
  const { createWorkPreview } = await import('../scripts/work-preview-app.mjs');
  const { app, db } = await createWorkPreview();
  const server = app.listen(0, '127.0.0.1');
  let preview;
  try {
    await once(server, 'listening');
    const baseURL = `http://127.0.0.1:${server.address().port}`;
    preview = await browser.newContext({ baseURL, viewport: info.project.use.viewport, hasTouch: info.project.use.hasTouch });
    const page = await preview.newPage();
    await page.goto('/');
    await page.getByLabel('Username, email or mobile').fill('enga');
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.locator('main')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByLabel('Username, email or mobile')).toBeHidden({ timeout: 30_000 });
    await inspect(page, trackPageRequests(page, { dataOnly: true }));
  } finally {
    await preview?.close();
    await new Promise((resolve) => server.close(resolve));
    db.close();
  }
}

/** What the checks need, read from the page in one go. */
const facts = () => {
  const main = document.querySelector('main');
  const h1s = [...(main?.querySelectorAll('h1') ?? [])];
  const inHeader = (h) => Boolean(h.closest('[data-page-header]'));
  const inState = (h) => Boolean(h.closest('[data-testid="no-permission"], [data-testid="error-state"], [data-testid="empty-state"]'));
  const tables = [...(main?.querySelectorAll('table') ?? [])].filter((t) => t.getClientRects().length && !t.closest('.ch-table'));
  const cut = [...(main?.querySelectorAll('[data-page-header] h1, .kpi-label, .kpi-value, .btn, .ph-actions button') ?? [])].filter((e) => e.getClientRects().length && getComputedStyle(e).overflow !== 'visible' && e.scrollWidth > e.clientWidth + 1).map((e) => `${e.tagName.toLowerCase()}.${String(e.className).split(' ')[0]} "${e.textContent.trim().slice(0, 30)}"`);
  return {
    uiV3: document.documentElement.dataset.uiV3 === 'on',
    // a no-access state shown as an example inside a figure (the design-system pages) is content, not the page's own state
    denied: [...(main?.querySelectorAll('[data-testid="no-permission"]') ?? [])].some((e) => !e.closest('figure')),
    h1: h1s.length,
    headers: main?.querySelectorAll('[data-page-header]').length ?? 0,
    loose: h1s.filter((h) => !inHeader(h) && !inState(h)).length,
    kpiInGrid: main?.querySelectorAll('.form-grid .mdm-panel strong, .form-grid .kpi-tile').length ?? 0,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    tables: tables.map((t) => ({ cards: getComputedStyle(t).display === 'block', noCards: Boolean(t.closest('[data-no-cards]')), boxed: Boolean(t.closest('.table-scroll, .table-wrap, [data-no-cards]')) })),
    cut,
  };
};

test('T-01 T-02 T-03 T-04 every registered page has the page header, no key figure in a form grid, and fits the screen', async ({ browser, request }, info) => {
  test.setTimeout(5_400_000); // every registered page (632 at part 166.2), about 1 to 3 s each
  const company = await isolatedCompany(request, 'UV3', info);
  await configureCompany(request, company);
  const context = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: info.project.use.viewport, hasTouch: info.project.use.hasTouch });
  await context.addInitScript((v) => { localStorage.setItem('erp.dev.identity', JSON.stringify(v)); localStorage.setItem('erp.appearance', JSON.stringify({ theme: 'light', density: 'comfortable', language: 'en' })); }, { user: 'e2e-allroles', roles: ROLES, company: String(company.id) });
  const page = await context.newPage();
  const settled = trackPageRequests(page, { dataOnly: true });
  const phone = info.project.name === 'mobile';
  const problems = [];
  let tablesAsCards = 0; let tablesOptedOut = 0;
  async function checkPage(page, settled, p) {
    await page.goto(p.route);
    if (p.route === '/agentic') await expect(page.locator('.workdesk .records button').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('main')).toBeVisible({ timeout: 30_000 }); // the workspace can take more than 5 s to open on a loaded machine (audit E2E triage); the checks below allow 30 s too
    await expect(page.getByTestId('page-loading')).toHaveCount(0, { timeout: 30_000 });
    await expect(page.locator('main h1'), `Heading for ${p.route}`).toHaveCount(1, { timeout: 30_000 });
    await expect.poll(settled, { timeout: 30_000, message: `Page requests settled for ${p.route}` }).toEqual([]);
    const f = await page.evaluate(facts);
    const at = `${p.route} @${info.project.use.viewport.width}`;
    if (f.denied) problems.push(`${at}: shows the no-access state, so its content was not checked`);
    if (!f.uiV3) problems.push(`${at}: the UI v3 flag is not applied`);
    if (f.h1 !== 1) problems.push(`${at}: ${f.h1} level-1 headings`);
    if (f.loose > 0) problems.push(`${at}: a level-1 heading outside the PageHeader`);
    if (f.headers === 0 && f.h1 > 0 && f.loose > 0) problems.push(`${at}: no PageHeader`);
    if (f.kpiInGrid > 0) problems.push(`${at}: ${f.kpiInGrid} key figure(s) in a form grid`);
    if (phone) {
      if (f.overflow > 0) problems.push(`${at}: scrolls sideways by ${f.overflow}px`);
      for (const t of f.tables) {
        if (t.cards) tablesAsCards++; else if (t.noCards) tablesOptedOut++;
        else if (!t.boxed) problems.push(`${at}: a table that is neither cards nor opted out, outside a scrolling box`);
      }
      // T-04: the text 25 % larger (the browser's text size); headers, tiles and buttons wrap their words instead of cutting them off
      await page.addStyleTag({ content: 'html { font-size: 125% !important; } body, main { font-size: 1.25em; }' });
      const big = await page.evaluate(facts);
      for (const c2 of big.cut) problems.push(`${at} text 125%: cut off ${c2}`);
      if (big.overflow > 0) problems.push(`${at} text 125%: scrolls sideways by ${big.overflow}px`);
    }
  }
  for (const p of pages) {
    if (p.route === '/agentic') {
      await page.goto(p.route);
      await expect(page.getByTestId('no-permission')).toBeVisible({ timeout: 30_000 });
      await withWorkPreview(browser, info, (preview, ready) => checkPage(preview, ready, p));
    } else {
      await checkPage(page, settled, p);
    }
  }
  info.annotations.push({ type: 'tables', description: `${tablesAsCards} tables shown as cards, ${tablesOptedOut} opted out (data-no-cards)` });
  expect(problems).toEqual([]);
});
