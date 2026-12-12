// Parts 23.14–23.15 (briefs P676–P680): the probe of their five routes.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { open, watch } from './hse-helpers.js';
import { clWorld, userOf } from './cl-fixture.js';

// P676–P680 probe: the period close, financial statements, finance dashboard, year-end and inter-company routes at this size, for the roles that hold them
// and one that does not. It records what the role sees (the page, a refusal, a missing record or an error), the controls it is offered, the sideways scroll,
// controls under 44 px and the axe violations, and takes the screenshot of the first role. A route may open a tab or a form first, and a route of the
// subsidiary is opened as its accounts manager. Run before the change (P676_OUT=audit-reports/p676-p680/baseline) and after it (…/result).
const OUT = process.env.P676_OUT ?? 'test-results/p676-probe';
const tab = (id, panel) => async (page) => { if (!(await page.getByTestId(panel).isVisible())) await page.getByTestId(id).click(); await page.getByTestId(panel).waitFor(); };
const subsidiary = (w) => ({ c: w.sub, user: w.sacc });
const ROUTES = [
  ['P676', 'close', () => '/finance/close', ['ACCMGR', 'CFO', 'FINEX', 'AUD', 'SE'], 'pc-page'],
  ['P676', 'close-in-progress', (w) => `/finance/close?id=${w.open.id}`, ['ACCMGR', 'FINEX', 'CFO'], 'pc-close'],
  ['P676', 'close-task-form', (w) => `/finance/close?id=${w.open.id}`, ['ACCMGR'], 'pc-close', async (page) => { await page.getByTestId('pc-done-STORES').click(); await page.getByTestId('pc-save-STORES').waitFor(); }],
  ['P676', 'close-closed', (w) => `/finance/close?id=${w.closed.id}`, ['ACCMGR', 'CFO'], 'pc-close'],
  ['P676', 'close-reopen', (w) => `/finance/close?reopen=${w.reopen.id}`, ['CFO', 'ACCMGR'], 'pc-reopen'],
  ['P676', 'close-missing', () => '/finance/close?id=999999', ['ACCMGR'], 'pc-close'],
  ['P677', 'statements', (w) => `/finance/statements?period=${w.last}`, ['ACCMGR', 'CFO', 'DIR', 'AUD', 'FINEX'], 'st-page', async (page) => { await page.getByTestId('st-assets').waitFor(); }],
  ['P677', 'statements-pl', (w) => `/finance/statements?period=${w.last}`, ['ACCMGR'], 'st-page', tab('st-tab-PL', 'st-PL')],
  ['P677', 'statements-cf', (w) => `/finance/statements?period=${w.last}`, ['ACCMGR'], 'st-page', tab('st-tab-CF', 'st-CF')],
  ['P677', 'statements-tb', (w) => `/finance/statements?period=${w.last}`, ['ACCMGR'], 'st-page', tab('st-tab-TB', 'st-TB')],
  ['P678', 'dashboard', () => '/finance/dashboard', ['CFO', 'ACCMGR', 'DIR', 'AUD', 'FINEX'], 'db-page', async (page) => { await page.getByTestId('db-revenue').waitFor(); }],
  ['P679', 'year-end', () => '/finance/year-end', ['CFO', 'ACCMGR', 'FINEX', 'AUD', 'SE'], 'ye-page', async (page) => { await page.getByTestId('ye-steps').waitFor(); }],
  ['P679', 'year-end-previous', () => '/finance/year-end', ['ACCMGR', 'CFO'], 'ye-page', async (page, w) => { await page.getByTestId('ye-fy').selectOption(String(w.fy0.id)); await page.getByTestId('ye-steps').filter({ hasText: '12 of 12' }).waitFor(); }],
  ['P680', 'inter-company', () => '/finance/inter-company', ['ACCMGR', 'CFO', 'DIR', 'AUD', 'FINEX', 'SE'], 'ic-page', async (page) => { await page.getByTestId('ic-list').waitFor(); }],
  ['P680', 'inter-company-new', () => '/finance/inter-company', ['ACCMGR'], 'ic-page', async (page) => { await page.getByTestId('ic-new-btn').click(); await page.getByTestId('ic-new').waitFor(); }],
  ['P680', 'inter-company-relationships', () => '/finance/inter-company', ['CFO'], 'ic-page', tab('ic-tab-rels', 'ic-rels')],
  ['P680', 'inter-company-incoming', () => '/finance/inter-company', ['ACCMGR'], 'ic-page', async (page) => { await page.getByTestId('ic-side-in').click(); await page.getByTestId('ic-list').waitFor(); }, subsidiary],
  ['P680', 'ic-draft', (w) => `/finance/inter-company?id=${w.draft.id}`, ['ACCMGR', 'AUD'], 'ic-txn'],
  ['P680', 'ic-posted', (w) => `/finance/inter-company?id=${w.posted.id}`, ['ACCMGR', 'CFO'], 'ic-txn'],
  ['P680', 'ic-to-accept', (w) => `/finance/inter-company?id=${w.waiting.id}`, ['ACCMGR'], 'ic-txn', async (page) => { await page.getByTestId('ic-accept').waitFor(); }, subsidiary],
  ['P680', 'ic-missing', () => '/finance/inter-company?id=999999', ['ACCMGR'], 'ic-txn'],
];
let shared;

test('P676–P680 probe of the five routes', async ({ browser, request }, info) => {
  test.setTimeout(1_800_000);
  shared ??= clWorld(request, `cl${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
  const w = await shared;
  const size = info.project.name;
  mkdirSync(OUT, { recursive: true });
  const report = {};
  for (const [p, name, at, roles, testid, act, who] of ROUTES) {
    for (const role of roles) {
      const { c, user } = who ? who(w) : { c: w.c, user: userOf(w, role) };
      const { page, context } = await open(browser, info, c, role, user, at(w));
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
      // a refusal inside the page (a part the role may not read) is recorded too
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
