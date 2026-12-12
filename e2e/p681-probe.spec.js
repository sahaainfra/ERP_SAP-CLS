// Part 23.15 (briefs P681–P682): the probe of the inter-company reconciliation and the consolidated statements.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { api, open, watch } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { icrWorld, userOf } from './icr-fixture.js';

// P681–P682 probe: the two routes at this size, for the roles that hold them and the ones that do not. It records what the role sees (the page, a refusal,
// a missing year or an error), the controls it is offered, whether the menu carries the two routes, the sideways scroll, controls under 44 px and the axe
// violations, and takes the screenshot of the first role. A route may open a tab or change the month first, and a route of the subsidiary is opened as its
// accounts manager. Run before the change (P681_OUT=audit-reports/p681-p682/baseline) and after it (…/result).
const OUT = process.env.P681_OUT ?? 'test-results/p681-probe';
const tab = (id, panel) => async (page) => { if (!(await page.getByTestId(panel).isVisible())) await page.getByTestId(id).click(); await page.getByTestId(panel).waitFor(); };
const month = (value, until) => async (page) => { await page.getByTestId('con-period').fill(value); await page.getByTestId(until).waitFor(); };
const subsidiary = (w) => ({ c: w.sub, user: w.sacc });
const thisMonth = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 7);
const ROUTES = [
  ['P681', 'reconciliation', () => '/finance/ic-reconciliation', ['ACCMGR', 'CFO', 'DIR', 'AUD', 'FINEX', 'SE'], 'icr-page', async (page) => { await page.getByTestId('icr-pairs').waitFor(); }, null, true],
  ['P681', 'reconciliation-subsidiary', () => '/finance/ic-reconciliation', ['ACCMGR'], 'icr-page', async (page) => { await page.getByTestId('icr-pairs').waitFor(); }, subsidiary],
  ['P682', 'consolidation', (w) => `/finance/consolidation?period=${w.last}`, ['CFO', 'ACCMGR', 'DIR', 'AUD', 'FINEX', 'SE'], 'con-page', async (page) => { await page.getByTestId('con-assets').waitFor(); }, null, true],
  ['P682', 'consolidation-pl', (w) => `/finance/consolidation?period=${w.last}`, ['ACCMGR'], 'con-page', tab('con-tab-PL', 'con-PL')],
  ['P682', 'consolidation-el', (w) => `/finance/consolidation?period=${w.last}`, ['CFO'], 'con-page', tab('con-tab-EL', 'con-EL')],
  ['P682', 'consolidation-this-month', () => '/finance/consolidation', ['CFO'], 'con-page', month(thisMonth(), 'con-check')],
  ['P682', 'consolidation-no-year', () => '/finance/consolidation', ['ACCMGR'], 'con-page', async (page) => { await page.getByTestId('con-period').fill('2019-06'); await page.waitForLoadState('networkidle'); }],
];
let shared;

test('P681–P682 probe of the two routes', async ({ browser, request }, info) => {
  test.setTimeout(1_800_000);
  shared ??= (async () => {
    const w = await icrWorld(request, `icr${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
    // one draft run of last month, so the runs list is there
    await api(request, w.c, 'ACCMGR', userOf(w, 'ACCMGR'), 'post', '/fin/consolidations', { period: w.last, basis: 'YTD' });
    return w;
  })();
  const w = await shared;
  const size = info.project.name;
  mkdirSync(OUT, { recursive: true });
  const report = {};
  for (const [p, name, at, roles, testid, act, who, withMenu] of ROUTES) {
    for (const role of roles) {
      const { c, user } = who ? who(w) : { c: w.c, user: userOf(w, role) };
      const { page, context } = await open(browser, info, c, role, user, at(w));
      const errors = watch(page);
      const root = page.getByTestId(testid);
      const state = await Promise.race([
        root.waitFor({ timeout: 20_000 }).then(() => 'page'),
        page.getByTestId('no-permission').waitFor({ timeout: 20_000 }).then(() => 'denied'),
        page.getByTestId('error-state').waitFor({ timeout: 20_000 }).then(() => 'error'),
      ]).catch(() => 'timeout');
      await page.waitForLoadState('networkidle').catch(() => {});
      const entry = { state };
      if (state === 'page') entry.innerDenied = await root.getByTestId('no-permission').count();
      if (state === 'page' && act) await act(page, w).catch((e) => { entry.actError = String(e.message).slice(0, 200); });
      if (state === 'page') entry.innerError = await root.getByTestId('error-state').count();
      const scope = state === 'page' ? root : page.locator('main');
      entry.controls = await scope.locator('button:visible, a:visible').evaluateAll((ns) => ns.map((n) => `${n.tagName === 'A' ? 'link' : 'button'}:${(n.getAttribute('aria-label') || n.textContent || '').trim().slice(0, 50)}${n.dataset.testid ? `#${n.dataset.testid}` : ''}`));
      entry.small = await scope.locator('button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]), textarea:visible, summary:visible').evaluateAll((ns) => ns.filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && Math.min(b.width, b.height) < 44; }).map((n) => `${n.tagName.toLowerCase()}:${(n.getAttribute('aria-label') || n.textContent || n.getAttribute('name') || '').trim().slice(0, 40)} ${Math.round(n.getBoundingClientRect().width)}x${Math.round(n.getBoundingClientRect().height)}`));
      entry.overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (state === 'page') { await loadAxe(page); entry.axe = await axeScan(root); }
      if (role === roles[0]) await page.screenshot({ path: `${OUT}/${size}-${name}.png`, fullPage: true });
      entry.url = page.url().replace(/^https?:\/\/[^/]+/, '');
      // the menu: does it offer the two routes to this role?
      if (withMenu) {
        const nav = await menu(page).catch(() => null);
        entry.menu = nav ? { reconciliation: await nav.locator('a[href="/finance/ic-reconciliation"]').count(), consolidation: await nav.locator('a[href="/finance/consolidation"]').count() } : 'no menu';
      }
      entry.errors = errors;
      report[`${p} ${name} ${role}`] = entry;
      await context.close();
    }
  }
  writeFileSync(`${OUT}/probe-${size}.json`, JSON.stringify(report, null, 1));
  expect(Object.keys(report).length).toBeGreaterThan(0);
});
