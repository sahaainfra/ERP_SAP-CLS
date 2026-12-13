// Part 30.10 (brief P756): the probe of Go-Live Readiness.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { open, watch } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { beWorld } from './be-fixture.js';

// P756 probe: the route and its tabs at this size, for the roles that hold them and the ones that do not. It records what the role sees (the
// page, a refusal, a missing record or an error), the controls it is offered, whether the menu carries the route, the sideways scroll,
// controls under 44 px and the axe violations, and takes the screenshot of the first role. A route may run a step first (press a button,
// fill a field). A role ending in @e opens the
// company with no data. Run before the change (P756_OUT=audit-reports/p756/baseline) and after it (…/result).
const OUT = process.env.P756_OUT ?? 'test-results/p756-probe';
const settle = (page) => page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
// by role and name, so the same step runs on the original page (few test ids) and the changed one
const press = (name, within) => async (page) => { const scope = within ? page.locator(within).first() : page.locator('main'); const b = scope.getByRole('button', { name }).first(); if (await b.isEnabled()) { await b.click(); } else { await b.click({ force: true, timeout: 3_000 }).catch(() => {}); } await settle(page); };
const G = '/admin/go-live';
const ALL = ['PCMGR', 'ITADM', 'AUD', 'CFO', 'DIR', 'PM', 'SE', 'X-CLI'];
const click = (css) => async (page) => { await page.locator(css).first().click(); await settle(page); };
const openCol = async (page) => { const tabs = page.getByTestId('gl-columns'); if (await tabs.count()) { await tabs.getByRole('tab').first().click(); await settle(page); } };
const both = (...steps) => async (page) => { for (const s of steps) await s(page); };
const ROUTES = [
  ['P756', 'golive', () => G, ALL, 'tst-golive', null, true],
  ['P756', 'golive-waive', () => G, ['PCMGR'], 'tst-golive', both(openCol, click('[data-testid="gl-move-COMMUNICATION"] summary'), press(/^To Waived/, '[data-testid="gl-move-COMMUNICATION"]'))],
  ['P756', 'golive-met', () => G, ['PCMGR'], 'tst-golive', both(openCol, click('[data-testid="gl-move-COMMUNICATION"] summary'), press(/^To Met/, '[data-testid="gl-move-COMMUNICATION"]'))],
  ['P756', 'golive-uat', () => `${G}?tab=uat`, ['ITADM', 'AUD', 'PM'], 'tst-golive', null],
  ['P756', 'golive-uat-filter', () => `${G}?tab=uat&module=site&status=BLOCKED`, ['ITADM'], 'tst-golive', null],
  ['P756', 'golive-defect', () => `${G}?tab=uat&module=site&status=NOT_RUN`, ['AUD'], 'tst-golive', both(press(/^Failed/), press(/^Record the failure/))],
  ['P756', 'golive-cutover', () => `${G}?tab=cutover`, ['PCMGR', 'ITADM', 'AUD'], 'tst-golive', null],
  ['P756', 'golive-step', () => `${G}?tab=cutover`, ['PCMGR'], 'tst-golive', press(/^Failed$/)],
  ['P756', 'golive-decision', () => `${G}?tab=decision`, ['CFO', 'PCMGR', 'AUD'], 'tst-golive', null],
  ['P756', 'golive-hypercare', () => `${G}?tab=hypercare`, ['ITADM'], 'tst-golive', null],
  ['P756', 'golive-empty', () => G, ['PCMGR@e', 'AUD@e'], 'tst-golive', null],
  ['P756', 'golive-empty-uat', () => `${G}?tab=uat`, ['PCMGR@e', 'AUD@e'], 'tst-golive', null],
  ['P756', 'golive-empty-cutover', () => `${G}?tab=cutover`, ['PCMGR@e', 'AUD@e'], 'tst-golive', null],
  ['P756', 'golive-return', () => `${G}?tab=decision`, ['CFO'], 'tst-golive', press(/^Return/)],
];
const HREFS = [G];
let shared;

test('P756 probe of the go-live route', async ({ browser, request }, info) => {
  test.setTimeout(3_000_000);
  shared ??= beWorld(request, `gq${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
  const w = await shared;
  const size = info.project.name;
  mkdirSync(OUT, { recursive: true });
  const report = {};
  for (const [p, name, at, roles, testid, act, withMenu] of ROUTES) {
    for (const role of roles) {
      const [r, e] = role.split('@'); const { page, context } = await open(browser, info, e ? w.empty : w.c, r, `${w.u(r)}${e ? '-e' : ''}`, at(w));
      page.setDefaultTimeout(20_000); const errors = watch(page);
      const root = page.getByTestId(testid);
      const state = await Promise.race([
        root.waitFor({ timeout: 20_000 }).then(() => 'page'),
        page.getByTestId('no-permission').waitFor({ timeout: 20_000 }).then(() => 'denied'),
        page.getByTestId('error-state').waitFor({ timeout: 20_000 }).then(() => 'error'),
      ]).catch(() => 'timeout');
      await settle(page);
      const entry = { state: state === 'page' && await page.getByTestId('no-permission').count() ? 'denied' : state };
      if (entry.state === 'page') entry.innerDenied = await root.getByTestId('no-permission').count();
      if (entry.state === 'page' && act) await act(page, w).catch((e) => { entry.actError = String(e.message).slice(0, 200); });
      const kept = entry.state === 'page' && (await root.count()) > 0;
      if (kept) { entry.innerError = await root.getByTestId('error-state').count(); entry.missing = await root.locator('[data-testid="ai-missing"], [data-testid="tst-missing"]').count(); entry.empty = await root.getByTestId('empty-state').count(); }
      const scope = kept ? root : page.locator('main');
      entry.text = (await scope.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 600);
      entry.controls = await scope.locator('button:visible, a:visible').evaluateAll((ns) => ns.map((n) => `${n.tagName === 'A' ? 'link' : 'button'}:${(n.getAttribute('aria-label') || n.textContent || '').trim().slice(0, 50)}${n.dataset.testid ? `#${n.dataset.testid}` : ''}${n.disabled ? ' (disabled)' : ''}`));
      entry.small = await scope.locator('button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]), textarea:visible, summary:visible').evaluateAll((ns) => ns.filter((n) => !n.classList.contains('sr-only')).filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && Math.min(b.width, b.height) < 44; }).map((n) => `${n.tagName.toLowerCase()}:${(n.getAttribute('aria-label') || n.textContent || n.getAttribute('name') || '').trim().slice(0, 40)} ${Math.round(n.getBoundingClientRect().width)}x${Math.round(n.getBoundingClientRect().height)}`));
      entry.alerts = await page.locator('[role=alert]:visible').evaluateAll((ns) => ns.map((n) => n.textContent.trim().slice(0, 160)));
      entry.status = await page.locator('[role=status]:visible').evaluateAll((ns) => ns.map((n) => n.textContent.trim().slice(0, 160)));
      entry.focused = await page.evaluate(() => { const a = document.activeElement; return a && a !== document.body ? `${a.tagName.toLowerCase()}${a.dataset?.testid ? `#${a.dataset.testid}` : ''}` : null; });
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
