// Parts 24.03 and 24.04 (briefs P691–P695): the probe of the wage run, the wage register, contractor wage verification, the statutory calendar and the
// registers.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { open, watch } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { wageWorld } from './wage-fixture.js';

// P691–P695 probe: the five routes at this size, for the roles that hold them and the ones that do not. It records what the role sees (the page, a refusal
// or an error), the controls it is offered, whether the menu carries the five routes, the sideways scroll, controls under 44 px and the axe violations, and
// takes the screenshot of the first role. A route may open a form or a tab first. Run before the change (P691_OUT=audit-reports/p691-p695/baseline) and
// after it (…/result).
const OUT = process.env.P691_OUT ?? 'test-results/p691-probe';
const ALL = ['PAY', 'SE', 'SACC', 'PM', 'HRMGR', 'SUBCO', 'CFO', 'ACCMGR', 'DIR', 'AUD', 'EMP'];
const settle = (page) => page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
const click = (id, until) => async (page) => { await page.getByTestId(id).click(); if (until) await page.getByTestId(until).waitFor(); await settle(page); };
const ROUTES = [
  ['P691', 'wage-runs', () => '/payroll/wage-runs', ALL, 'wr-page', null, true],
  ['P691', 'wage-runs-new-empty', () => '/payroll/wage-runs', ['PAY'], 'wr-page', async (page) => { await page.getByTestId('wr-create').click({ timeout: 3_000 }).catch(() => {}); await settle(page); }],
  ['P691', 'wage-run', (w) => `/payroll/wage-runs?id=${w.draft}`, ['SE', 'PAY', 'DIR'], 'wr-run', null],
  ['P691', 'wage-run-line', (w) => `/payroll/wage-runs?id=${w.draft}`, ['SE'], 'wr-run', async (page, w) => { await page.getByTestId(`wr-line-${w.w1}`).locator('button').first().click(); await page.getByTestId('wr-edit').waitFor(); }],
  ['P691', 'wage-run-pay', (w) => `/payroll/wage-runs?id=${w.approved}`, ['SACC', 'SE'], 'wr-run', null],
  ['P691', 'wage-run-missing', () => '/payroll/wage-runs?id=999999', ['PAY'], 'wr-run', null],
  ['P692', 'wage-register', () => '/payroll/wage-register', ALL, 'wg-page', null],
  ['P692', 'wage-register-bad-range', () => '/payroll/wage-register', ['PAY'], 'wg-page', async (page) => { await page.getByTestId('wg-from').fill('2099-01-01'); await settle(page); }],
  ['P693', 'contractor-wages', () => '/payroll/contractor-wages', ALL, 'wc-page', null],
  ['P693', 'wage-check', (w) => `/payroll/contractor-wages?id=${w.short}`, ['HRMGR', 'SUBCO'], 'wc-detail', null],
  ['P693', 'wage-check-compiling', (w) => `/payroll/contractor-wages?id=${w.compiling}`, ['SUBCO'], 'wc-detail', null],
  ['P693', 'wage-check-missing', () => '/payroll/contractor-wages?id=999999', ['PAY'], 'wc-detail', null],
  ['P694', 'compliance', () => '/payroll/compliance', ALL, 'st-page', null],
  ['P694', 'compliance-files', () => '/payroll/compliance', ['PAY', 'AUD'], 'st-page', click('st-tab-files')],
  ['P694', 'compliance-bocw', () => '/payroll/compliance', ['PAY'], 'st-page', click('st-tab-bocw')],
  ['P694', 'compliance-rules', () => '/payroll/compliance', ['CFO', 'PAY'], 'st-page', click('st-tab-rules')],
  ['P694', 'compliance-bad-year', () => '/payroll/compliance', ['PAY'], 'st-page', async (page) => { await page.getByTestId('st-fy').fill('20'); await settle(page); }],
  ['P695', 'registers', () => '/payroll/registers', ALL, 'rg-page', null],
  ['P695', 'registers-form16', () => '/payroll/registers', ['HRMGR'], 'rg-page', click('rg-tab2-form16')],
  ['P695', 'registers-bonus', () => '/payroll/registers', ['PAY', 'AUD'], 'rg-page', click('rg-tab2-bonus')],
  ['P695', 'registers-gratuity', () => '/payroll/registers', ['PAY'], 'rg-page', click('rg-tab2-gratuity')],
];
const HREFS = ['/payroll/wage-runs', '/payroll/wage-register', '/payroll/contractor-wages', '/payroll/compliance', '/payroll/registers'];
let shared;

test('P691–P695 probe of the five routes', async ({ browser, request }, info) => {
  test.setTimeout(3_000_000);
  shared ??= wageWorld(request, `wg${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
  const w = await shared;
  const size = info.project.name;
  mkdirSync(OUT, { recursive: true });
  const report = {};
  for (const [p, name, at, roles, testid, act, withMenu] of ROUTES) {
    for (const role of roles) {
      const { page, context } = await open(browser, info, w.c, role, w.u(role), at(w));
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
      entry.small = await scope.locator('button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]), textarea:visible, summary:visible').evaluateAll((ns) => ns.filter((n) => !n.classList.contains('sr-only')).filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && Math.min(b.width, b.height) < 44; }).map((n) => `${n.tagName.toLowerCase()}:${(n.getAttribute('aria-label') || n.textContent || n.getAttribute('name') || '').trim().slice(0, 40)} ${Math.round(n.getBoundingClientRect().width)}x${Math.round(n.getBoundingClientRect().height)}`));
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
