// Parts 23.15 and 06.05 (briefs P683–P684): the probe of the JV partner statement and the item category mapping.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { open, watch } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { jvmWorld, userOf } from './jvm-fixture.js';

// P683–P684 probe: the two routes at this size, for the roles that hold them and the ones that do not. It records what the role sees (the page, a refusal
// or an error), the controls it is offered, whether the menu carries the two routes, the sideways scroll, controls under 44 px and the axe violations, and
// takes the screenshot of the first role. A route may pick a project or change a row first. Run before the change
// (P683_OUT=audit-reports/p683-p684/baseline) and after it (…/result).
const OUT = process.env.P683_OUT ?? 'test-results/p683-probe';
const project = (key, until) => async (page, w) => { await page.getByTestId('jv-project').selectOption(String(w[key])); await page.getByTestId(until).waitFor(); };
const transport = (page) => page.getByTestId('cm-row').filter({ hasText: 'TRANSPORT' });
const change = async (page) => { await transport(page).getByTestId('cm-expense').selectOption({ index: 1 }); await page.getByTestId('cm-send').waitFor(); };
const ROUTES = [
  ['P683', 'jv', () => '/finance/jv', ['ACCMGR', 'CFO', 'DIR', 'AUD', 'FINEX', 'SE'], 'jv-page', project('A', 'jv-shares'), true],
  ['P683', 'jv-choose', () => '/finance/jv', ['ACCMGR'], 'jv-page', null],
  ['P683', 'jv-nothing', () => '/finance/jv', ['ACCMGR'], 'jv-page', async (page, w) => { await page.getByTestId('jv-project').selectOption(String(w.B)); await page.waitForLoadState('networkidle'); }],
  ['P684', 'mapping', () => '/finance/category-mapping', ['ACCMGR', 'CFO', 'PM', 'DIR', 'FINEX', 'SE'], 'category-mapping', async (page) => { await page.getByTestId('cm-status').waitFor(); }, true],
  ['P684', 'mapping-change', () => '/finance/category-mapping', ['ACCMGR'], 'category-mapping', change],
  ['P684', 'mapping-error', () => '/finance/category-mapping', ['ACCMGR'], 'category-mapping', async (page) => { await change(page); await page.getByTestId('cm-save').click(); await page.waitForLoadState('networkidle'); }],
];
let shared;

test('P683–P684 probe of the two routes', async ({ browser, request }, info) => {
  test.setTimeout(1_800_000);
  shared ??= jvmWorld(request, `jvm${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
  const w = await shared;
  const size = info.project.name;
  mkdirSync(OUT, { recursive: true });
  const report = {};
  for (const [p, name, at, roles, testid, act, withMenu] of ROUTES) {
    for (const role of roles) {
      const { c, user } = { c: w.c, user: userOf(w, role) };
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
        entry.menu = nav ? { jv: await nav.locator('a[href="/finance/jv"]').count(), mapping: await nav.locator('a[href="/finance/category-mapping"]').count() } : 'no menu';
      }
      entry.errors = errors;
      report[`${p} ${name} ${role}`] = entry;
      await context.close();
    }
  }
  writeFileSync(`${OUT}/probe-${size}.json`, JSON.stringify(report, null, 1));
  expect(Object.keys(report).length).toBeGreaterThan(0);
});
