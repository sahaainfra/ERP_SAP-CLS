// Parts 23.09–23.11 (briefs P666–P670): the probe of their five routes.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { open, watch } from './hse-helpers.js';
import { faWorld, userOf } from './fa-fixture.js';

// P666–P670 probe: each asset register, asset accounting, revenue recognition, project accounts and forecast workbench route at this size, for the roles
// that hold it and one that does not. It records what the role sees (the page, a refusal, a missing record or an error), the controls it is offered, the
// sideways scroll, controls under 44 px and the axe violations, and takes the screenshot of the first role. A route may open a tab or a form first. Run on
// the original code (P666_OUT=audit-reports/p666-p670/baseline) and after the change (…/result).
const OUT = process.env.P666_OUT ?? 'test-results/p666-probe';
const ROUTES = [
  ['P666', 'assets', () => '/finance/assets', ['ACCMGR', 'CFO', 'FINEX', 'AUD', 'PM', 'SE'], 'fa-register'],
  ['P666', 'asset', (w) => `/finance/assets?id=${w.excavator.id}`, ['ACCMGR', 'CFO', 'PM'], 'fa-asset'],
  ['P666', 'asset-waiting', (w) => `/finance/assets?id=${w.mixer.id}`, ['CFO', 'FINEX'], 'fa-asset'],
  ['P666', 'asset-missing', () => '/finance/assets?id=999999', ['ACCMGR'], 'fa-asset'],
  ['P666', 'asset-verification', () => '/finance/assets?tab=verify', ['ACCMGR', 'PM'], 'fa-register', async (page) => { if (!(await page.getByTestId('fa-verifications').isVisible())) await page.getByTestId('fa-reg-verify').click(); await page.getByTestId('fa-verifications').waitFor(); }],
  ['P667', 'asset-accounting', () => '/finance/asset-accounting', ['ACCMGR', 'CFO', 'FINEX', 'SE'], 'fa-accounting'],
  ['P667', 'asset-capitalise-bill', () => '/finance/asset-accounting?step=capitalise', ['ACCMGR'], 'fa-accounting', async (page, w) => { await page.getByTestId('fa-src').selectOption(`AP_BILL:${w.bills[2]}`); await page.getByTestId('fa-class').waitFor(); }],
  ['P667', 'asset-depreciation', () => '/finance/asset-accounting?step=depreciation', ['ACCMGR', 'CFO'], 'fa-accounting'],
  ['P667', 'asset-schedule-iii', () => '/finance/asset-accounting?step=sch3', ['ACCMGR'], 'fa-accounting'],
  ['P667', 'asset-tax-blocks', () => '/finance/asset-accounting?step=tax', ['ACCMGR'], 'fa-accounting'],
  ['P668', 'revenue-recognition', () => '/finance/revenue-recognition', ['PCMGR', 'ACCMGR', 'CFO', 'PM', 'SE'], 'rr-page'],
  ['P668', 'revenue-recognition-records', () => '/finance/revenue-recognition?tab=list', ['PCMGR', 'AUD'], 'rr-page', async (page) => { if (!(await page.getByTestId('rr-list').isVisible())) await page.getByTestId('rr-tab-list').click(); await page.getByTestId('rr-list').waitFor(); }],
  ['P668', 'revenue-recognition-record', (w) => `/finance/revenue-recognition?id=${w.recognition.id}`, ['ACCMGR', 'CFO', 'PCMGR'], 'rr-record'],
  ['P668', 'revenue-recognition-missing', () => '/finance/revenue-recognition?id=999999', ['ACCMGR'], 'rr-record'],
  ['P669', 'project-accounts', () => '/finance/project-accounts', ['ACCMGR', 'CFO', 'PM', 'AUD', 'SE'], 'pa-page'],
  ['P669', 'project-trial-balance', () => '/finance/project-accounts', ['ACCMGR'], 'pa-page', async (page, w) => { await page.getByTestId('pa-tb-project').selectOption(String(w.s.A)); await page.getByTestId('pa-revenue').waitFor(); }],
  ['P669', 'project-wip', () => '/finance/project-accounts?tab=wip', ['ACCMGR'], 'pa-page'],
  ['P669', 'project-overheads', () => '/finance/project-accounts?tab=oh', ['ACCMGR'], 'pa-page'],
  ['P670', 'cost-forecasts', () => '/finance/cost-forecasts', ['QS', 'PCMGR', 'ACCMGR', 'CFO', 'SE'], 'fc-page'],
  ['P670', 'cost-forecast', (w) => `/finance/cost-forecasts?id=${w.forecast.id}`, ['QS', 'CFO', 'ACCMGR'], 'fc-forecast'],
  ['P670', 'cost-forecast-missing', () => '/finance/cost-forecasts?id=999999', ['QS'], 'fc-forecast'],
];
let shared;

test('P666–P670 probe of the five routes', async ({ browser, request }, info) => {
  test.setTimeout(1_800_000);
  shared ??= faWorld(request, `fa${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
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
