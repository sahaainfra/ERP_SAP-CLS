// Parts 24.01 and 24.02 (briefs P685–P690): the probe of the payroll set-up, the payroll run and the register.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { open, watch } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { payWorld, userOf } from './pay-fixture.js';

// P685–P690 probe: the six routes at this size, for the roles that hold them and the ones that do not. It records what the role sees (the page, a refusal
// or an error), the controls it is offered, whether the menu carries the six routes, the sideways scroll, controls under 44 px and the axe violations, and
// takes the screenshot of the first role. A route may open a form or a tab first. Run before the change (P685_OUT=audit-reports/p685-p690/baseline) and
// after it (…/result).
const OUT = process.env.P685_OUT ?? 'test-results/p685-probe';
const ALL = ['PAY', 'HRMGR', 'CFO', 'DIR', 'AUD', 'EMP', 'SE'];
const click = (id, until) => async (page) => { await page.getByTestId(id).click(); if (until) await page.getByTestId(until).waitFor(); await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {}); };
const ROUTES = [
  ['P685', 'components', () => '/payroll/components', ALL, 'ps-components-page', null, true],
  ['P685', 'components-new', () => '/payroll/components', ['PAY'], 'ps-components-page', async (page) => { await page.getByTestId('ps-comp-new').click(); await page.getByTestId('ps-comp-save').click(); await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {}); }],
  ['P685', 'structures', () => '/payroll/components', ['PAY', 'AUD'], 'ps-components-page', click('ps-tab-structures', 'ps-structures')],
  ['P686', 'assignments', () => '/payroll/assignments', ALL, 'ps-assignments-page', null],
  ['P686', 'assignments-new', () => '/payroll/assignments', ['PAY'], 'ps-assignments-page', async (page) => { await page.getByTestId('ps-asg-new-btn').click(); await page.getByTestId('ps-asg-reason').fill('Joining'); await page.getByTestId('ps-asg-save').click(); await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {}); }],
  ['P686', 'assignment', (w) => `/payroll/assignments?id=${w.assignments[0]}`, ['PAY', 'DIR'], 'ps-assignment', null],
  ['P686', 'assignment-missing', () => '/payroll/assignments?id=999999', ['PAY'], 'ps-assignment', null],
  ['P687', 'statutory', () => '/payroll/statutory', ALL, 'ps-statutory-page', null],
  ['P687', 'statutory-new', () => '/payroll/statutory', ['PAY'], 'ps-statutory-page', click('ps-param-new')],
  ['P687', 'param', (w) => `/payroll/statutory?id=${w.pt}`, ['CFO', 'PAY'], 'ps-param', null],
  ['P688', 'calendar', () => '/payroll/calendar', ALL, 'ps-calendar-page', null],
  ['P688', 'calendar-bad-year', () => '/payroll/calendar', ['PAY'], 'ps-calendar-page', async (page) => { await page.getByTestId('ps-cal-fy').fill('20'); await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {}); }],
  ['P689', 'runs', () => '/payroll/runs', ALL, 'pr-page', null],
  ['P689', 'run', (w) => `/payroll/runs?id=${w.draft}`, ['PAY', 'DIR'], 'pr-run', null],
  ['P689', 'run-missing', () => '/payroll/runs?id=999999', ['PAY'], 'pr-run', null],
  ['P690', 'register', (w) => `/payroll/register?run=${w.draft}`, ALL, 'rg-page', null],
  ['P690', 'variance', (w) => `/payroll/register?run=${w.draft}`, ['PAY', 'AUD'], 'rg-page', click('rg-tab-variance')],
];
const HREFS = ['/payroll/components', '/payroll/assignments', '/payroll/statutory', '/payroll/calendar', '/payroll/runs', '/payroll/register'];
let shared;

test('P685–P690 probe of the six routes', async ({ browser, request }, info) => {
  test.setTimeout(3_000_000);
  shared ??= payWorld(request, `pay${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
  const w = await shared;
  const size = info.project.name;
  mkdirSync(OUT, { recursive: true });
  const report = {};
  for (const [p, name, at, roles, testid, act, withMenu] of ROUTES) {
    for (const role of roles) {
      const { page, context } = await open(browser, info, w.c, role, userOf(w, role), at(w));
      page.setDefaultTimeout(20_000); const errors = watch(page);
      const root = page.getByTestId(testid);
      const state = await Promise.race([
        root.waitFor({ timeout: 20_000 }).then(() => 'page'),
        page.getByTestId('no-permission').waitFor({ timeout: 20_000 }).then(() => 'denied'),
        page.getByTestId('error-state').waitFor({ timeout: 20_000 }).then(() => 'error'),
        page.getByTestId('pay-missing').waitFor({ timeout: 20_000 }).then(() => 'missing'),
      ]).catch(() => 'timeout');
      await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
      const entry = { state };
      if (state === 'page') entry.innerDenied = await root.getByTestId('no-permission').count();
      if (state === 'page' && act) await act(page, w).catch((e) => { entry.actError = String(e.message).slice(0, 200); });
      // an action may replace the page itself (a refusal or an error state in its place): that is recorded and the rest is measured on the main area
      const kept = state === 'page' && (await root.count()) > 0;
      if (state === 'page' && !kept) entry.replaced = (await page.getByTestId('error-state').count()) ? 'error' : (await page.getByTestId('no-permission').count()) ? 'denied' : 'gone';
      if (kept) entry.innerError = await root.getByTestId('error-state').count();
      const scope = kept ? root : page.locator('main');
      entry.controls = await scope.locator('button:visible, a:visible').evaluateAll((ns) => ns.map((n) => `${n.tagName === 'A' ? 'link' : 'button'}:${(n.getAttribute('aria-label') || n.textContent || '').trim().slice(0, 50)}${n.dataset.testid ? `#${n.dataset.testid}` : ''}${n.disabled ? ' (disabled)' : ''}`));
      entry.small = await scope.locator('button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]), textarea:visible, summary:visible').evaluateAll((ns) => ns.filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && Math.min(b.width, b.height) < 44; }).map((n) => `${n.tagName.toLowerCase()}:${(n.getAttribute('aria-label') || n.textContent || n.getAttribute('name') || '').trim().slice(0, 40)} ${Math.round(n.getBoundingClientRect().width)}x${Math.round(n.getBoundingClientRect().height)}`));
      entry.alerts = await page.locator('[role=alert]:visible').evaluateAll((ns) => ns.map((n) => n.textContent.trim().slice(0, 160)));
      entry.overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      await loadAxe(page); entry.axe = await axeScan(scope).catch((e) => String(e.message).slice(0, 120));
      if (role === roles[0]) await page.screenshot({ path: `${OUT}/${size}-${name}.png`, fullPage: true });
      entry.url = page.url().replace(/^https?:\/\/[^/]+/, '');
      if (withMenu) {
        const nav = await menu(page).catch(() => null);
        entry.menu = nav ? Object.fromEntries(await Promise.all(HREFS.map(async (h) => [h.slice(9), await nav.locator(`a[href="${h}"]`).count()]))) : 'no menu';
      }
      entry.errors = errors;
      report[`${p} ${name} ${role}`] = entry;
      await context.close();
    }
  }
  writeFileSync(`${OUT}/probe-${size}.json`, JSON.stringify(report, null, 1));
  expect(Object.keys(report).length).toBeGreaterThan(0);
});
