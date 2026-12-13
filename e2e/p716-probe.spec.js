// Part 27 (briefs P716–P718): the probe of the control tower, the executive alerts and the scenario builder.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { open, watch } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { biWorld } from './bi-fixture.js';

// P716–P718 probe: the three routes at this size, for the roles that hold them and the ones that do not. It records what the role sees (the page, a
// refusal, a missing record or an error), the controls it is offered, whether the menu carries the routes, the sideways scroll, controls under
// 44 px and the axe violations, and takes the screenshot of the first role. A route may run a step first (open a form, submit it empty).
// Run before the change (P716_OUT=audit-reports/p716-p718/baseline) and after it (…/result).
const OUT = process.env.P716_OUT ?? 'test-results/p716-probe';
const settle = (page) => page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
const steps = (...fns) => async (page, w) => { for (const f of fns) await f(page, w); };
// by role and name, so the same step runs on the original page (few test ids) and the changed one
const press = (name, within) => async (page) => { const scope = within ? page.locator(within) : page.locator('main'); const b = scope.getByRole('button', { name }).first(); if (await b.isEnabled()) { await b.click(); } else { await b.click({ force: true, timeout: 3_000 }).catch(() => {}); } await settle(page); };
const fillIn = (css, value) => async (page) => { await page.locator(css).first().fill(String(value)); };
const ROUTES = [
  ['P716', 'tower', () => '/bi/control-tower', ['DIR', 'CFO', 'PD', 'PCMGR', 'PM', 'X-CLI', 'SYSADM'], 'bi-control-tower', null, true],
  ['P716', 'tower-filtered', () => '/bi/control-tower?sector=BUILDINGS', ['DIR'], 'bi-control-tower', null],
  ['P716', 'tower-matrix', () => '/bi/control-tower?tab=matrix', ['DIR', 'PD'], 'bi-control-tower', null],
  ['P716', 'tower-matrix-empty', () => '/bi/control-tower?tab=matrix&sector=ROADS&rag=GREEN', ['DIR'], 'bi-control-tower', null],
  ['P716', 'tower-drill', (w) => `/bi/control-tower?tab=matrix&projectId=${w.ring}`, ['DIR'], 'bi-control-tower', null],
  ['P716', 'tower-drill-missing', () => '/bi/control-tower?tab=matrix&projectId=999999', ['DIR'], 'bi-control-tower', null],
  ['P716', 'tower-settings', () => '/bi/control-tower?tab=settings', ['DIR', 'PD'], 'bi-control-tower', null],
  ['P716', 'tower-settings-empty', () => '/bi/control-tower?tab=settings', ['DIR'], 'bi-control-tower', steps(press(/Propose a change/), fillIn('[data-testid="ct-settings-form"] input[inputmode="decimal"]', ''), fillIn('[data-testid="ct-settings-form"] textarea', ''), press(/Submit for approval/))],
  ['P717', 'alerts', () => '/bi/exec-alerts', ['DIR', 'CFO', 'PD', 'PCMGR', 'PM', 'X-CLI', 'SYSADM'], 'bi-control-tower', null, true],
  ['P717', 'alerts-resolve-empty', () => '/bi/exec-alerts', ['DIR'], 'bi-control-tower', steps(press(/^Resolve/), press(/^Confirm/))],
  ['P717', 'alerts-resolved', () => '/bi/exec-alerts?status=RESOLVED', ['DIR'], 'bi-control-tower', null],
  ['P717', 'alerts-mine', () => '/bi/exec-alerts?mine=1', ['PM'], 'bi-control-tower', null],
  ['P718', 'scenarios', () => '/bi/scenarios', ['CFO', 'DIR', 'PD', 'PCMGR', 'PM', 'X-CLI', 'SYSADM'], 'bi-scenarios', null, true],
  ['P718', 'scenarios-save-empty', () => '/bi/scenarios', ['CFO'], 'bi-scenarios', press(/^Save scenario|^Save$/)],
  ['P718', 'scenarios-drivers', () => '/bi/scenarios', ['CFO'], 'bi-scenarios', steps(async (page, w) => { await page.locator('main select').nth(0).selectOption(String(w.ring)).catch(() => {}); }, press(/^Next/))],
  ['P718', 'scenarios-saved', () => '/bi/scenarios?tab=saved', ['CFO', 'PD'], 'bi-scenarios', null],
  ['P718', 'scenarios-record', (w) => `/bi/scenarios?tab=saved&id=${w.scnSteel}`, ['CFO'], 'bi-scenarios', null],
  ['P718', 'scenarios-record-missing', () => '/bi/scenarios?tab=saved&id=999999', ['CFO'], 'bi-scenarios', null],
  ['P718', 'scenarios-convert-empty', (w) => `/bi/scenarios?tab=saved&id=${w.scnSteel}`, ['CFO'], 'bi-scenarios', press(/^Create|^Convert|^Send/, '[data-testid="scn-convert"]')],
  ['P718', 'scenarios-compare', (w) => `/bi/scenarios?tab=compare&ids=${w.scnSteel},${w.scnWage}`, ['CFO'], 'bi-scenarios', null],
  ['P718', 'scenarios-compare-none', () => '/bi/scenarios?tab=compare', ['CFO'], 'bi-scenarios', null],
];
const HREFS = ['/bi/control-tower', '/bi/exec-alerts', '/bi/scenarios'];
let shared;

test('P716–P718 probe of the three routes', async ({ browser, request }, info) => {
  test.setTimeout(3_000_000);
  shared ??= biWorld(request, `bp${info.project.name[0]}${Date.now().toString(36).slice(-4)}`, { scenarios: true });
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
