// Part 27 (briefs P722–P725): the probe of the variance explainer, the monthly close, daily execution intelligence and the morning report.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { open, watch } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { bxWorld } from './bx-fixture.js';

// P722–P725 probe: the four routes at this size, for the roles that hold them and the ones that do not. It records what the role sees (the page, a
// refusal, a missing record or an error), the controls it is offered, whether the menu carries the routes, the sideways scroll, controls under
// 44 px and the axe violations, and takes the screenshot of the first role. A route may run a step first (press a button, submit a form empty).
// Run before the change (P722_OUT=audit-reports/p722-p725/baseline) and after it (…/result).
const OUT = process.env.P722_OUT ?? 'test-results/p722-probe';
const settle = (page) => page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
const steps = (...fns) => async (page, w) => { for (const f of fns) await f(page, w); };
// by role and name, so the same step runs on the original page (few test ids) and the changed one
const press = (name, within) => async (page) => { const scope = within ? page.locator(within) : page.locator('main'); const b = scope.getByRole('button', { name }).first(); if (await b.isEnabled()) { await b.click(); } else { await b.click({ force: true, timeout: 3_000 }).catch(() => {}); } await settle(page); };
const fillIn = (css, value) => async (page) => { const f = page.locator(css).first(); if (await f.count()) await f.fill(String(value)); };
const uncheckAll = (css) => async (page) => { for (const box of await page.locator(css).all()) if (await box.isEnabled() && await box.isChecked()) await box.uncheck(); };
const next = (n) => { const x = new Date(); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 7); };
const EX = ['PM', 'DIR', 'CFO', 'PD', 'QS', 'AUD', 'X-CLI', 'SYSADM'];
const ROUTES = [
  ['P722', 'explain', () => '/bi/explain', EX, 'bi-explain', null, true],
  ['P722', 'explain-cost', (w) => `/bi/explain?projectId=${w.hwy}`, ['DIR', 'PM'], 'bi-explain', null],
  ['P722', 'explain-margin', (w) => `/bi/explain?projectId=${w.hwy}&kpi=margin`, ['DIR'], 'bi-explain', null],
  ['P722', 'explain-nodata', (w) => `/bi/explain?projectId=${w.bld}`, ['DIR'], 'bi-explain', null],
  ['P722', 'explain-missing', () => '/bi/explain?projectId=999999', ['DIR'], 'bi-explain', null],
  ['P722', 'explain-bad-month', (w) => `/bi/explain?projectId=${w.hwy}&period=2026-13`, ['DIR'], 'bi-explain', null],
  ['P722', 'explain-export', (w) => `/bi/explain?projectId=${w.hwy}`, ['DIR'], 'bi-explain', press(/^Export/)],
  ['P722', 'drill', () => '/bi/explain?tab=drill', ['DIR'], 'bi-explain', null],
  ['P722', 'drill-project', (w) => `/bi/explain?tab=drill&level=project&id=${w.hwy}`, ['DIR'], 'bi-explain', null],
  ['P722', 'drill-missing', () => '/bi/explain?tab=drill&level=txn&id=999999', ['DIR'], 'bi-explain', null],
  ['P723', 'close-board', (w) => `/bi/monthly-close?period=${w.period}`, ['PCMGR', 'PM', 'QS', 'PD', 'DIR', 'CFO', 'AUD', 'X-CLI'], '[data-testid^="bi-monthly-close"]', null, true],
  ['P723', 'close-board-empty', () => '/bi/monthly-close?period=2020-01', ['DIR'], '[data-testid^="bi-monthly-close"]', null],
  ['P723', 'close-bad-month', () => '/bi/monthly-close?period=2026-13', ['PCMGR'], '[data-testid^="bi-monthly-close"]', null],
  ['P723', 'close-future-start', () => `/bi/monthly-close?period=${next(2)}`, ['PCMGR'], '[data-testid^="bi-monthly-close"]', press(/^Start the close/)],
  ['P723', 'close', (w) => `/bi/monthly-close?id=${w.close}`, ['PCMGR', 'DIR'], '[data-testid^="bi-monthly-close"]', null],
  ['P723', 'close-missing', () => '/bi/monthly-close?id=999999', ['PCMGR'], '[data-testid^="bi-monthly-close"]', null],
  ['P723', 'close-reason-empty', (w) => `/bi/monthly-close?id=${w.close}`, ['PCMGR'], '[data-testid^="bi-monthly-close"]', press(/^Cancel the close/)],
  ['P723', 'close-budget', (w) => `/bi/monthly-close?id=${w.close}`, ['PCMGR'], '[data-testid^="bi-monthly-close"]', async (page) => { await page.getByRole('tab', { name: 'Budget Master' }).click(); await settle(page); }],
  ['P724', 'execution', () => '/bi/execution', ['DIR', 'PCMGR', 'PD', 'PM', 'QS', 'CFO', 'AUD', 'X-CLI'], 'bi-execution', null, true],
  ['P724', 'execution-site', (w) => `/bi/execution?projectId=${w.hwy}&siteId=${w.s2}`, ['DIR'], 'bi-execution', null],
  ['P724', 'execution-nodata', (w) => `/bi/execution?date=${w.reportDate}`, ['DIR'], 'bi-execution', null],
  ['P724', 'execution-bad-date', () => '/bi/execution?date=2026-13-45', ['DIR'], 'bi-execution', null],
  ['P724', 'valuation', (w) => `/bi/execution?tab=valuation&projectId=${w.hwy}&date=${w.today}`, ['DIR', 'QS'], 'bi-execution', null],
  ['P724', 'valuation-export', (w) => `/bi/execution?tab=valuation&projectId=${w.hwy}&date=${w.today}`, ['DIR'], 'bi-execution', press(/^Export/)],
  ['P724', 'valuation-nodata', (w) => `/bi/execution?tab=valuation&projectId=${w.bld}&date=${w.today}`, ['DIR'], 'bi-execution', null],
  ['P724', 'valuation-missing', (w) => `/bi/execution?tab=valuation&projectId=999999&date=${w.today}`, ['DIR'], 'bi-execution', null],
  ['P725', 'morning', (w) => `/bi/morning-report?date=${w.reportDate}`, ['DIR', 'CFO', 'PD', 'PM', 'PROCMGR', 'AUD', 'X-CLI', 'SYSADM'], 'bi-morning-report', null, true],
  ['P725', 'morning-export', (w) => `/bi/morning-report?date=${w.reportDate}`, ['DIR'], 'bi-morning-report', press(/^Export/)],
  ['P725', 'morning-future', () => `/bi/morning-report?date=${new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10)}`, ['DIR'], 'bi-morning-report', null],
  ['P725', 'morning-missing', () => '/bi/morning-report?id=999999', ['DIR'], 'bi-morning-report', null],
  ['P725', 'archive', () => '/bi/morning-reports', ['DIR', 'PM'], 'bi-morning-report', null],
  ['P725', 'archive-empty', () => '/bi/morning-reports?from=2020-01-01&to=2020-01-31', ['DIR'], 'bi-morning-report', null],
  ['P725', 'settings', () => '/bi/morning-report?tab=settings', ['DIR', 'PM'], 'bi-morning-report', null],
  ['P725', 'settings-propose-empty', () => '/bi/morning-report?tab=settings', ['DIR'], 'bi-morning-report',
    steps(press(/^Propose a configuration/), fillIn('[data-testid="mr-settings-form"] input[name="scopeRef"], #mr-s-ref', ''), uncheckAll('[data-testid="mr-settings-form"] input[type=checkbox]'), fillIn('[data-testid="mr-settings-form"] textarea', ''), press(/^Submit for approval/, '[data-testid="mr-settings-form"]'))],
];
const HREFS = ['/bi/explain', '/bi/monthly-close', '/bi/execution', '/bi/morning-report'];
let shared;

test('P722–P725 probe of the four routes', async ({ browser, request }, info) => {
  test.setTimeout(3_000_000);
  shared ??= (async () => {
    const w = await bxWorld(request, `bp${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
    w.close = (await w.as('PCMGR', 'post', '/bi/monthly-closes', { projectId: w.hwy, period: w.period })).id;
    return w;
  })();
  const w = await shared;
  const size = info.project.name;
  mkdirSync(OUT, { recursive: true });
  const report = {};
  for (const [p, name, at, roles, testid, act, withMenu] of ROUTES) {
    for (const role of roles) {
      const { page, context } = await open(browser, info, w.c, role, w.u(role), at(w));
      page.setDefaultTimeout(20_000); const errors = watch(page);
      const root = testid.includes('[') ? page.locator(testid).first() : page.getByTestId(testid);
      const state = await Promise.race([
        root.waitFor({ timeout: 20_000 }).then(() => 'page'),
        page.getByTestId('no-permission').waitFor({ timeout: 20_000 }).then(() => 'denied'),
        page.getByTestId('error-state').waitFor({ timeout: 20_000 }).then(() => 'error'),
        page.getByTestId('bi-missing').waitFor({ timeout: 20_000 }).then(() => 'missing'),
      ]).catch(() => 'timeout');
      await settle(page);
      const entry = { state };
      if (state === 'page') entry.innerDenied = await root.getByTestId('no-permission').count();
      if (state === 'page' && act) await act(page, w).catch((e) => { entry.actError = String(e.message).slice(0, 200); });
      const kept = state === 'page' && (await root.count()) > 0;
      if (state === 'page' && !kept) entry.replaced = (await page.getByTestId('error-state').count()) ? 'error' : (await page.getByTestId('no-permission').count()) ? 'denied' : 'gone';
      if (kept) { entry.innerError = await root.getByTestId('error-state').count(); entry.missing = await root.getByTestId('bi-missing').count(); entry.empty = await root.getByTestId('empty-state').count(); }
      const scope = kept ? root : page.locator('main');
      entry.text = (await scope.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 500);
      entry.controls = await scope.locator('button:visible, a:visible').evaluateAll((ns) => ns.map((n) => `${n.tagName === 'A' ? 'link' : 'button'}:${(n.getAttribute('aria-label') || n.textContent || '').trim().slice(0, 50)}${n.dataset.testid ? `#${n.dataset.testid}` : ''}${n.disabled ? ' (disabled)' : ''}`));
      entry.small = await scope.locator('button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]), textarea:visible, summary:visible').evaluateAll((ns) => ns.filter((n) => !n.classList.contains('sr-only')).filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && Math.min(b.width, b.height) < 44; }).map((n) => `${n.tagName.toLowerCase()}:${(n.getAttribute('aria-label') || n.textContent || n.getAttribute('name') || '').trim().slice(0, 40)} ${Math.round(n.getBoundingClientRect().width)}x${Math.round(n.getBoundingClientRect().height)}`));
      entry.alerts = await page.locator('[role=alert]:visible').evaluateAll((ns) => ns.map((n) => n.textContent.trim().slice(0, 160)));
      entry.status = await page.locator('[role=status]:visible').evaluateAll((ns) => ns.map((n) => n.textContent.trim().slice(0, 160)));
      entry.overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      await loadAxe(page); entry.axe = await axeScan(scope).catch((e) => String(e.message).slice(0, 120));
      if (role === roles[0]) await page.screenshot({ path: `${OUT}/${size}-${name}.png`, fullPage: true });
      entry.url = page.url().replace(/^https?:\/\/[^/]+/, '');
      if (withMenu) {
        const nav = await menu(page).catch(() => null);
        entry.menu = nav ? Object.fromEntries(await Promise.all(HREFS.map(async (h) => [h.slice(1), await nav.locator(`a[href="${h}"]`).count()]))) : 'no menu';
      }
      entry.errors = errors;
      report[`${p} ${name} ${role}`] = entry;
      await context.close();
    }
  }
  writeFileSync(`${OUT}/probe-${size}.json`, JSON.stringify(report, null, 1));
  expect(Object.keys(report).length).toBeGreaterThan(0);
});
