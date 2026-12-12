// Part 23.01 (briefs P641–P645): the probe of the general ledger routes.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { open, watch } from './hse-helpers.js';
import { glWorld } from './gl-fixture.js';

// P641–P645 probe: each general ledger route at this size, for the roles that hold it and one that does not. It records what the role sees (the
// page, a refusal or an error), the controls it is offered, the sideways scroll, controls under 44 px and the axe violations, and takes the
// screenshot of the acceptance role. Run on the original code (P641_OUT=audit-reports/p641-p645/baseline) and after the change (…/result).
const OUT = process.env.P641_OUT ?? 'test-results/p641-probe';
const ROUTES = [
  ['P641', 'journals', () => '/finance/journals', ['ACCMGR', 'FINEX', 'CFO', 'DIR', 'QS'], 'gl-journals'],
  ['P641', 'journal', (w) => `/finance/journals?id=${w.j1.id}`, ['ACCMGR', 'FINEX', 'DIR'], 'gl-journal'],
  ['P642', 'journal-entry', () => '/finance/journal-entry', ['FINEX', 'ACCMGR', 'CFO'], 'gl-entry'],
  ['P643', 'ledger', (w) => `/finance/ledger?accountId=${w.overheads}&from=2026-04-01&to=2026-09-30`, ['ACCMGR', 'FINEX', 'DIR', 'QS'], 'gl-ledger'],
  ['P644', 'trial-balance', () => '/finance/trial-balance?asOf=2026-09-30', ['ACCMGR', 'FINEX', 'CFO', 'DIR', 'QS'], 'gl-tb'],
  ['P645', 'recurring-journals', () => '/finance/recurring-journals', ['ACCMGR', 'FINEX', 'CFO', 'DIR', 'QS'], 'gl-recurring'],
  ['P645', 'recurring-journal', (w) => `/finance/recurring-journals?id=${w.rc.id}`, ['ACCMGR', 'DIR'], 'gl-rc'],
];
let shared;

test('P641–P645 probe of the five routes', async ({ browser, request }, info) => {
  test.setTimeout(1_800_000);
  shared ??= glWorld(request, `gp${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
  const w = await shared;
  const size = info.project.name;
  mkdirSync(OUT, { recursive: true });
  const report = {};
  for (const [p, name, at, roles, testid] of ROUTES) {
    for (const role of roles) {
      const user = w.s.u(role === 'FINEX' ? 'fin' : role === 'ACCMGR' ? 'acc' : role.toLowerCase());
      const { page, context } = await open(browser, info, w.c, role, user, at(w));
      const errors = watch(page);
      const root = page.getByTestId(testid);
      const state = await Promise.race([
        root.waitFor({ timeout: 20_000 }).then(() => 'page'),
        page.getByTestId('no-permission').waitFor({ timeout: 20_000 }).then(() => 'denied'),
        page.getByTestId('error-state').waitFor({ timeout: 20_000 }).then(() => 'error'),
      ]).catch(() => 'timeout');
      await page.waitForLoadState('networkidle').catch(() => {});
      const entry = { state };
      if (state === 'page') {
        entry.controls = await root.locator('button:visible, a:visible').evaluateAll((ns) => ns.map((n) => `${n.tagName === 'A' ? 'link' : 'button'}:${(n.getAttribute('aria-label') || n.textContent || '').trim().slice(0, 50)}${n.dataset.testid ? `#${n.dataset.testid}` : ''}`));
        entry.small = await root.locator('button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]), textarea:visible, summary:visible').evaluateAll((ns) => ns.filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && Math.min(b.width, b.height) < 44; }).map((n) => `${n.tagName.toLowerCase()}:${(n.getAttribute('aria-label') || n.textContent || n.getAttribute('name') || '').trim().slice(0, 40)} ${Math.round(n.getBoundingClientRect().width)}x${Math.round(n.getBoundingClientRect().height)}`));
        entry.overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        await loadAxe(page);
        entry.axe = await axeScan(root);
        if (role === roles[0]) await page.screenshot({ path: `${OUT}/${size}-${name}.png`, fullPage: true });
      }
      entry.errors = errors;
      report[`${p} ${name} ${role}`] = entry;
      await context.close();
    }
  }
  writeFileSync(`${OUT}/probe-${size}.json`, JSON.stringify(report, null, 1));
  expect(Object.keys(report).length).toBeGreaterThan(0);
});
