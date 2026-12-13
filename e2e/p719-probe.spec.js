// Part 27 (briefs P719–P721): the probe of the role dashboard, the dashboard inventory and the leakage & controls tower.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { open, watch } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { lkWorld } from './lk-fixture.js';

// P719–P721 probe: the three routes at this size, for the roles that hold them and the ones that do not. It records what the role sees (the page, a
// refusal, a missing record or an error), the controls it is offered, whether the menu carries the routes, the sideways scroll, controls under
// 44 px and the axe violations, and takes the screenshot of the first role. A route may run a step first (open a form, submit it empty).
// Run before the change (P719_OUT=audit-reports/p719-p721/baseline) and after it (…/result).
const OUT = process.env.P719_OUT ?? 'test-results/p719-probe';
const settle = (page) => page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
const steps = (...fns) => async (page, w) => { for (const f of fns) await f(page, w); };
// by role and name, so the same step runs on the original page (few test ids) and the changed one
const press = (name, within) => async (page) => { const scope = within ? page.locator(within) : page.locator('main'); const b = scope.getByRole('button', { name }).first(); if (await b.isEnabled()) { await b.click(); } else { await b.click({ force: true, timeout: 3_000 }).catch(() => {}); } await settle(page); };
const fillIn = (css, value) => async (page) => { await page.locator(css).first().fill(String(value)); };
const ROUTES = [
  ['P719', 'role', () => '/bi/role-dashboard', ['PM', 'SE', 'DIR', 'CFO', 'AUD', 'X-CLI', 'SYSADM'], 'bi-role-dashboard', null, true],
  ['P720', 'inventory', () => '/bi/dashboard-inventory', ['DIR', 'AUD', 'SYSADM', 'ITADM', 'CFO', 'PM', 'X-CLI'], 'bi-dashboard-inventory', null, true],
  ['P720', 'inventory-filtered', () => '/bi/dashboard-inventory?status=REVIEW', ['DIR'], 'bi-dashboard-inventory', null],
  ['P720', 'inventory-empty', () => '/bi/dashboard-inventory?module=zz', ['DIR'], 'bi-dashboard-inventory', null],
  ['P720', 'inventory-roles', () => '/bi/dashboard-inventory?view=roles', ['DIR'], 'bi-dashboard-inventory', null],
  ['P720', 'inventory-dashboards', () => '/bi/dashboard-inventory?view=dashboards', ['AUD'], 'bi-dashboard-inventory', null],
  ['P720', 'inventory-rescan', () => '/bi/dashboard-inventory', ['SYSADM'], 'bi-dashboard-inventory', press(/scan/i)],
  ['P721', 'leakage', () => '/bi/leakage', ['CFO', 'PD', 'PCMGR', 'AUD', 'PM', 'DIR', 'X-CLI', 'SYSADM'], 'bi-leakage', null, true],
  ['P721', 'leakage-project', (w) => `/bi/leakage?projectId=${w.hwy}`, ['CFO'], 'bi-leakage', null],
  ['P721', 'leakage-nodata', (w) => `/bi/leakage?projectId=${w.bld}`, ['CFO'], 'bi-leakage', null],
  ['P721', 'findings', () => '/bi/leakage?tab=findings', ['CFO', 'AUD'], 'bi-leakage', null],
  ['P721', 'findings-empty', () => '/bi/leakage?tab=findings&ruleCode=FUEL_ANOMALY', ['CFO'], 'bi-leakage', null],
  ['P721', 'finding', (w) => `/bi/leakage?tab=findings&id=${w.dup}`, ['CFO', 'AUD'], 'bi-leakage', null],
  ['P721', 'finding-missing', () => '/bi/leakage?tab=findings&id=999999', ['CFO'], 'bi-leakage', null],
  ['P721', 'finding-close-empty', (w) => `/bi/leakage?tab=findings&id=${w.other}`, ['CFO'], 'bi-leakage', press(/^Close the finding|^Send to the auditor/, '[data-testid="lk-close"]')],
  ['P721', 'rules', () => '/bi/leakage?tab=rules', ['CFO', 'AUD'], 'bi-leakage', null],
  ['P721', 'rules-propose-empty', () => '/bi/leakage?tab=rules', ['CFO'], 'bi-leakage', steps(press(/Propose a change/), fillIn('[data-testid="lk-rule-form"] input', ''), fillIn('[data-testid="lk-rule-form"] textarea', ''), press(/^Send for approval/, '[data-testid="lk-rule-form"]'))],
];
const HREFS = ['/bi/role-dashboard', '/bi/dashboard-inventory', '/bi/leakage'];
let shared;

test('P719–P721 probe of the three routes', async ({ browser, request }, info) => {
  test.setTimeout(3_000_000);
  shared ??= lkWorld(request, `lp${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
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
      if (kept) { entry.innerError = await root.getByTestId('error-state').count(); entry.empty = await root.getByTestId('empty-state').count(); }
      const scope = kept ? root : page.locator('main');
      entry.text = (await scope.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 400);
      entry.controls = await scope.locator('button:visible, a:visible').evaluateAll((ns) => ns.map((n) => `${n.tagName === 'A' ? 'link' : 'button'}:${(n.getAttribute('aria-label') || n.textContent || '').trim().slice(0, 50)}${n.dataset.testid ? `#${n.dataset.testid}` : ''}${n.disabled ? ' (disabled)' : ''}`));
      entry.small = await scope.locator('button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]), textarea:visible, summary:visible').evaluateAll((ns) => ns.filter((n) => !n.classList.contains('sr-only')).filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && Math.min(b.width, b.height) < 44; }).map((n) => `${n.tagName.toLowerCase()}:${(n.getAttribute('aria-label') || n.textContent || n.getAttribute('name') || '').trim().slice(0, 40)} ${Math.round(n.getBoundingClientRect().width)}x${Math.round(n.getBoundingClientRect().height)}`));
      entry.alerts = await page.locator('[role=alert]:visible').evaluateAll((ns) => ns.map((n) => n.textContent.trim().slice(0, 160)));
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
