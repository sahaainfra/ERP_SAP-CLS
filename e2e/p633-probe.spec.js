import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { api, open, watch } from './hse-helpers.js';
import { ledgerWorld } from './ctr-fixture.js';

// P633–P640 probe: each route at this size, for the roles that hold it and one that does not. It records what the role sees (the page,
// a refusal or an error), the controls it is offered, the sideways scroll, controls under 44 px and the axe violations, and takes the
// screenshot of the acceptance role. Run on the original code (P633_OUT=audit-reports/p633-p640/baseline) and after the change (…/result).
const OUT = process.env.P633_OUT ?? 'test-results/p633-probe';
const ROUTES = [
  ['P633', 'control-tower', () => '/bill/control-tower?view=detail', ['QS', 'COMMGR', 'PM', 'CFO', 'AUD', 'SE'], 'bill-tower'],
  ['P634', 'qs-dashboard', () => '/bill/qs-dashboard?view=detail', ['QS', 'COMMGR', 'PM', 'DIR', 'CFO'], 'bill-qs-dashboard'],
  ['P635', 'retention', () => '/bill/retention', ['QS', 'PM', 'CFO', 'DIR', 'SE'], 'bill-retention'],
  ['P636', 'advances', () => '/bill/advances', ['QS', 'PM', 'ACCMGR', 'DIR', 'SE'], 'bill-advances'],
  ['P637', 'releases', () => '/bill/releases', ['QS', 'PM', 'CFO', 'DIR', 'SE'], 'bill-releases'],
  ['P638', 'chart-of-accounts', () => '/finance/chart-of-accounts', ['ACCMGR', 'CFO', 'QS', 'SE'], 'chart-of-accounts'],
  ['P639', 'account', (w) => `/finance/accounts/account?id=${w.account}`, ['ACCMGR', 'CFO', 'SE'], 'account-page'],
  ['P640', 'cost-codes', () => '/finance/cost-codes', ['ACCMGR', 'PCMGR', 'CFO', 'SE'], 'cost-codes'],
];
let shared;

test('P633–P640 probe of the eight routes', async ({ browser, request }, info) => {
  test.setTimeout(1_800_000);
  shared ??= ledgerWorld(request, `pr${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
  const w = await shared;
  const chart = await api(request, w.c, 'ACCMGR', w.s.u('acc'), 'get', '/fin/accounts');
  w.account = chart.accounts.find((a) => !a.isControl)?.id ?? chart.accounts[0].id;
  const size = info.project.name;
  mkdirSync(OUT, { recursive: true });
  const report = {};
  for (const [p, name, at, roles, testid] of ROUTES) {
    for (const role of roles) {
      const { page, context } = await open(browser, info, w.c, role, `probe-${role.toLowerCase()}`, at(w));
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
        entry.small = await root.locator('button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]), textarea:visible').evaluateAll((ns) => ns.filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && Math.min(b.width, b.height) < 44; }).map((n) => `${n.tagName.toLowerCase()}:${(n.getAttribute('aria-label') || n.textContent || n.getAttribute('name') || '').trim().slice(0, 40)} ${Math.round(n.getBoundingClientRect().width)}x${Math.round(n.getBoundingClientRect().height)}`));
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
