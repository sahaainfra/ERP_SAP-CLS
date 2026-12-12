// Parts 23.11–23.13 (briefs P671–P675): the probe of their five routes.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { open, watch } from './hse-helpers.js';
import { plWorld, userOf } from './pl-fixture.js';

// P671–P675 probe: the forecast reports, project P&L, profitability, treasury and cash reports routes at this size, for the roles that hold them and one that
// does not. It records what the role sees (the page, a refusal, a missing record or an error), the controls it is offered, the sideways scroll, controls
// under 44 px and the axe violations, and takes the screenshot of the first role. A route may open a tab or choose a project first. Run before the change
// (P671_OUT=audit-reports/p671-p675/baseline) and after it (…/result).
const OUT = process.env.P671_OUT ?? 'test-results/p671-probe';
const tab = (id, panel) => async (page) => { if (!(await page.getByTestId(panel).isVisible())) await page.getByTestId(id).click(); await page.getByTestId(panel).waitFor(); };
const ROUTES = [
  ['P671', 'forecast-reports', () => '/finance/forecast-reports', ['CFO', 'ACCMGR', 'QS', 'PD', 'SE'], 'fr-page'],
  ['P671', 'forecast-trend', () => '/finance/forecast-reports?tab=trend', ['QS'], 'fr-page', async (page, w) => { await tab('fr-tab-trend', 'fr-trend')(page); await page.getByTestId('fr-project').selectOption(String(w.s.A)); await page.locator('[data-testid="fr-trend"] li').first().waitFor(); }],
  ['P672', 'project-pl', () => '/finance/project-pl', ['ACCMGR', 'CFO', 'PM', 'AUD', 'SE'], 'pl-page'],
  ['P672', 'project-pl-tower', (w) => `/finance/project-pl?projectId=${w.s.A}&period=${w.period}`, ['ACCMGR', 'PM'], 'pl-page', async (page) => { await page.getByTestId('pl-revenue').waitFor(); }],
  ['P672', 'project-pl-drill', (w) => `/finance/project-pl?projectId=${w.s.A}&period=${w.period}`, ['ACCMGR'], 'pl-page', async (page) => { await page.getByTestId('pl-lines').getByRole('button').filter({ hasText: /Material|Direct|Cost/ }).first().click(); await page.getByTestId('pl-drill').waitFor(); }],
  ['P672', 'project-pl-tower-b', (w) => `/finance/project-pl?projectId=${w.B}&period=${w.period}`, ['ACCMGR'], 'pl-page', async (page) => { await page.getByTestId('pl-revenue').waitFor(); }],
  ['P672', 'pl-snapshot', (w) => `/finance/project-pl?snapshot=${w.snapshot.id}`, ['ACCMGR', 'CFO'], 'pl-snapshot'],
  ['P672', 'pl-snapshot-missing', () => '/finance/project-pl?snapshot=999999', ['ACCMGR'], 'pl-snapshot'],
  ['P673', 'profitability', () => '/finance/profitability', ['CFO', 'ACCMGR', 'PM', 'AUD', 'SE'], 'pf-page'],
  ['P674', 'treasury', () => '/finance/treasury', ['ACCMGR', 'CFO', 'AUD', 'PM', 'SE'], 'treasury-page'],
  ['P674', 'treasury-facilities', () => '/finance/treasury?tab=facilities', ['ACCMGR', 'CFO'], 'treasury-page', tab('tr-tab-facilities', 'tr-facilities')],
  ['P674', 'treasury-priority', () => '/finance/treasury?tab=priority', ['ACCMGR'], 'treasury-page', tab('tr-tab-priority', 'cf-priorities')],
  ['P674', 'treasury-forecasts', () => '/finance/treasury?tab=forecasts', ['CFO'], 'treasury-page', tab('tr-tab-forecasts', 'cf-list')],
  ['P674', 'cash-forecast', (w) => `/finance/treasury?forecast=${w.cash.id}`, ['ACCMGR', 'CFO'], 'cf-forecast'],
  ['P674', 'cash-forecast-missing', () => '/finance/treasury?forecast=999999', ['ACCMGR'], 'cf-forecast'],
  ['P675', 'cash-reports', () => '/finance/cash-reports', ['CFO', 'ACCMGR', 'PM', 'SE'], 'cash-reports-page'],
  ['P675', 'cash-curve', (w) => `/finance/cash-reports?projectId=${w.s.A}`, ['ACCMGR', 'PM'], 'cash-reports-page', async (page) => { await page.getByTestId('cr-peak').waitFor(); }],
  ['P675', 'cash-variance', () => '/finance/cash-reports?tab=variance', ['CFO'], 'cash-reports-page', async (page) => { if (await page.getByTestId('cr-tab-variance').getAttribute('aria-selected') !== 'true') await page.getByTestId('cr-tab-variance').click(); }],
];
let shared;

test('P671–P675 probe of the five routes', async ({ browser, request }, info) => {
  test.setTimeout(1_800_000);
  shared ??= plWorld(request, `pl${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
  const w = await shared;
  const size = info.project.name;
  mkdirSync(OUT, { recursive: true });
  const report = {};
  for (const [p, name, at, roles, testid, act] of ROUTES) {
    for (const role of roles) {
      const user = userOf(w, role);
      const { page, context } = await open(browser, info, w.c, role, user, at(w));
      const errors = watch(page);
      const root = page.getByTestId(testid);
      const state = await Promise.race([
        root.waitFor({ timeout: 20_000 }).then(() => 'page'),
        page.locator('[data-testid$="-missing"]').first().waitFor({ timeout: 20_000 }).then(() => 'missing'),
        page.getByTestId('no-permission').waitFor({ timeout: 20_000 }).then(() => 'denied'),
        page.getByTestId('error-state').waitFor({ timeout: 20_000 }).then(() => 'error'),
      ]).catch(() => 'timeout');
      await page.waitForLoadState('networkidle').catch(() => {});
      const entry = { state };
      // a refusal inside the page (a tab the role may not read) is recorded too
      if (state === 'page') entry.innerDenied = await root.getByTestId('no-permission').count();
      if (state === 'page' && act) await act(page, w).catch((e) => { entry.actError = String(e.message).slice(0, 200); });
      const scope = state === 'page' ? root : page.locator('main');
      entry.controls = await scope.locator('button:visible, a:visible').evaluateAll((ns) => ns.map((n) => `${n.tagName === 'A' ? 'link' : 'button'}:${(n.getAttribute('aria-label') || n.textContent || '').trim().slice(0, 50)}${n.dataset.testid ? `#${n.dataset.testid}` : ''}`));
      entry.small = await scope.locator('button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]), textarea:visible, summary:visible').evaluateAll((ns) => ns.filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && Math.min(b.width, b.height) < 44; }).map((n) => `${n.tagName.toLowerCase()}:${(n.getAttribute('aria-label') || n.textContent || n.getAttribute('name') || '').trim().slice(0, 40)} ${Math.round(n.getBoundingClientRect().width)}x${Math.round(n.getBoundingClientRect().height)}`));
      entry.overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (state === 'page') { await loadAxe(page); entry.axe = await axeScan(root); }
      if (role === roles[0]) await page.screenshot({ path: `${OUT}/${size}-${name}.png`, fullPage: true });
      entry.url = page.url().replace(/^https?:\/\/[^/]+/, '');
      entry.errors = errors;
      report[`${p} ${name} ${role}`] = entry;
      await context.close();
    }
  }
  writeFileSync(`${OUT}/probe-${size}.json`, JSON.stringify(report, null, 1));
  expect(Object.keys(report).length).toBeGreaterThan(0);
});
