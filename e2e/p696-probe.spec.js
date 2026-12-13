// Parts 24.05, 24.02 and 25.01 (briefs P696–P700): the probe of payroll posting and payment, full-and-final settlement, my payslips, tax declarations
// and the portal users.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { open, watch } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { SETTLE_ROLES, settleWorld } from './settle-fixture.js';

// P696–P700 probe: the five routes at this size, for the roles that hold them and the ones that do not. It records what the role sees (the page, a refusal,
// a missing record or an error), the controls it is offered, whether the menu carries the five routes, the sideways scroll, controls under 44 px and the
// axe violations, and takes the screenshot of the first role. A route may open a step, a tab or a record first. Run before the change
// (P696_OUT=audit-reports/p696-p700/baseline) and after it (…/result).
const OUT = process.env.P696_OUT ?? 'test-results/p696-probe';
const ALL = SETTLE_ROLES;
const settle = (page) => page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
const click = (id, until) => async (page) => { await page.getByTestId(id).click(); if (until) await page.getByTestId(until).waitFor(); await settle(page); };
const steps = (...fns) => async (page, w) => { for (const f of fns) await f(page, w); };
// the portal users list: the page section holding the List Report (before the change it had no test id of its own)
const PU = '[data-testid="pu-page"], section:has([data-testid="list-title"])';
const ROUTES = [
  ['P696', 'posting', () => '/payroll/posting', ALL, 'pp-page', null, true],
  ['P696', 'posting-wage', () => '/payroll/posting', ['PAY'], 'pp-page', click('pp-tab-wage')],
  ['P696', 'posting-run', (w) => `/payroll/posting?run=${w.oct}`, ['PAY', 'ACCMGR', 'AUD', 'HRMGR'], 'pp-run', null],
  ['P696', 'posting-run-pay', (w) => `/payroll/posting?run=${w.sept}`, ['PAY', 'ACCMGR', 'HRMGR'], 'pp-run', click('pp-step-pay')],
  ['P696', 'posting-run-lines', (w) => `/payroll/posting?run=${w.sept}`, ['ACCMGR'], 'pp-run', async (page, w) => { await page.getByTestId('pp-step-pay').click(); await page.getByTestId(`pp-open-${w.transfer}`).click(); await page.getByTestId(`pp-lines-${w.transfer}`).waitFor(); await settle(page); }],
  ['P696', 'posting-run-prepare-pay', (w) => `/payroll/posting?run=${w.oct}`, ['PAY'], 'pp-run', click('pp-step-pay')],
  ['P696', 'posting-run-payslips', (w) => `/payroll/posting?run=${w.sept}`, ['PAY', 'AUD'], 'pp-run', click('pp-step-payslips')],
  ['P696', 'posting-transfer', (w) => `/payroll/posting?transfer=${w.transfer}`, ['ACCMGR'], 'pp-run', null],
  ['P696', 'posting-run-missing', () => '/payroll/posting?run=999999', ['PAY'], 'pp-run', null],
  ['P696', 'posting-transfer-missing', () => '/payroll/posting?transfer=999999', ['PAY'], 'pp-run', null],
  ['P697', 'fnf', () => '/payroll/fnf', ALL, 'ff-page', null, true],
  ['P697', 'fnf-object', (w) => `/payroll/fnf?id=${w.fnf}`, ['PAY', 'HRMGR', 'AUD'], 'ff-object', null],
  ['P697', 'fnf-adjust', (w) => `/payroll/fnf?id=${w.fnf}`, ['PAY', 'CFO'], 'ff-object', click('ff-tab-adjust')],
  ['P697', 'fnf-adjust-row', (w) => `/payroll/fnf?id=${w.fnf}`, ['PAY'], 'ff-object', steps(click('ff-tab-adjust'), click('ff-add'))],
  ['P697', 'fnf-payment', (w) => `/payroll/fnf?id=${w.fnf}`, ['PAY'], 'ff-object', click('ff-tab-payment')],
  ['P697', 'fnf-related', (w) => `/payroll/fnf?id=${w.fnf}`, ['PAY'], 'ff-object', click('ff-tab-related')],
  ['P697', 'fnf-missing', () => '/payroll/fnf?id=999999', ['PAY'], 'ff-object', null],
  ['P698', 'my-payslips', () => '/payroll/my-payslips', ['EMP', ...ALL.filter((r) => r !== 'EMP')], 'my-slips', null, true],
  ['P699', 'declarations', () => '/payroll/declarations', ['EMP', ...ALL.filter((r) => r !== 'EMP')], 'dc-page', null, true],
  ['P699', 'declarations-old', () => '/payroll/declarations', ['EMP'], 'dc-page', click('dc-regime-OLD')],
  ['P699', 'declarations-bad-fy', () => '/payroll/declarations', ['EMP'], 'dc-page', async (page) => { await page.getByTestId('dc-fy').or(page.getByLabel('Financial year', { exact: true })).fill('20'); await settle(page); }],
  ['P699', 'declarations-verified', () => '/payroll/declarations?fy=2025-26', ['EMP'], 'dc-page', async (page) => { const f = page.getByTestId('dc-fy').or(page.getByLabel('Financial year', { exact: true })); if ((await f.inputValue()) !== '2025-26') await f.fill('2025-26'); await settle(page); }],
  ['P700', 'portal-users', () => '/admin/portal-users', ['SYSADM', ...ALL.filter((r) => r !== 'SYSADM')], PU, null, true],
  ['P700', 'portal-users-manage', () => '/admin/portal-users', ['SYSADM'], PU, async (page, w) => {
    await page.getByText(w.accounts[1], { exact: true }).first().waitFor();
    const more = page.locator(`[aria-label="Actions for ${w.accounts[1]}"]`).filter({ visible: true }).first(); await more.click();
    await page.getByRole('menuitem', { name: 'Manage account' }).or(page.getByRole('button', { name: 'Manage account' })).filter({ visible: true }).first().click(); await settle(page);
  }],
];
const HREFS = ['/payroll/posting', '/payroll/fnf', '/payroll/my-payslips', '/payroll/declarations', '/admin/portal-users'];
let shared;

test('P696–P700 probe of the five routes', async ({ browser, request }, info) => {
  test.setTimeout(3_000_000);
  shared ??= settleWorld(request, `st${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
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
        page.getByTestId('pay-missing').waitFor({ timeout: 20_000 }).then(() => 'missing'),
      ]).catch(() => 'timeout');
      await settle(page);
      const entry = { state };
      if (state === 'page') entry.innerDenied = await root.getByTestId('no-permission').count();
      if (state === 'page' && act) await act(page, w).catch((e) => { entry.actError = String(e.message).slice(0, 200); });
      // an action may replace the page itself (a refusal or an error state in its place): that is recorded and the rest is measured on the main area
      const kept = state === 'page' && (await root.count()) > 0;
      if (state === 'page' && !kept) entry.replaced = (await page.getByTestId('error-state').count()) ? 'error' : (await page.getByTestId('no-permission').count()) ? 'denied' : 'gone';
      if (kept) entry.innerError = await root.getByTestId('error-state').count();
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
        entry.menu = nav ? Object.fromEntries(await Promise.all(HREFS.map(async (h) => [h.slice(h.lastIndexOf('/') + 1), await nav.locator(`a[href="${h}"]`).count()]))) : 'no menu';
      }
      entry.errors = errors;
      report[`${p} ${name} ${role}`] = entry;
      await context.close();
    }
  }
  writeFileSync(`${OUT}/probe-${size}.json`, JSON.stringify(report, null, 1));
  expect(Object.keys(report).length).toBeGreaterThan(0);
});
