// Parts 27–28 (briefs P731–P733): the probe of report subscriptions, report usage and AI features.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { open, watch } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { bsWorld } from './bs-fixture.js';

// P731–P733 probe: the three routes at this size, for the roles that hold them and the ones that do not. It records what the role sees (the page,
// a refusal, a missing record or an error), the controls it is offered, whether the menu carries the routes, the sideways scroll, controls under
// 44 px and the axe violations, and takes the screenshot of the first role. A route may run a step first (press a button, fill a field).
// Run before the change (P731_OUT=audit-reports/p731-p733/baseline) and after it (…/result).
const OUT = process.env.P731_OUT ?? 'test-results/p731-probe';
const settle = (page) => page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
const steps = (...fns) => async (page, w) => { for (const f of fns) await f(page, w); };
// by role and name, so the same step runs on the original page (few test ids) and the changed one
const press = (name, within) => async (page) => { const scope = within ? page.locator(within) : page.locator('main'); const b = scope.getByRole('button', { name }).first(); if (await b.isEnabled()) { await b.click(); } else { await b.click({ force: true, timeout: 3_000 }).catch(() => {}); } await settle(page); };
const choose = (name, value) => async (page) => { await page.getByRole('combobox', { name, exact: true }).first().selectOption(String(value)); await settle(page); };
const label = (name, value) => async (page) => { await page.getByLabel(name, { exact: typeof name === 'string' }).first().fill(String(value)); };
const MAIN = 'main:not([hidden])';
const ROUTES = [
  ['P731', 'subscriptions', () => '/bi/subscriptions', ['PD', 'PCMGR', 'DIR', 'PM', 'AUD', 'SE', 'X-CLI', 'SYSADM'], MAIN, null, true],
  ['P731', 'subscriptions-empty', () => '/bi/subscriptions', ['PD'], MAIN, press(/^Create subscription$/)],
  ['P731', 'subscriptions-duplicate', () => '/bi/subscriptions', ['PD'], MAIN, steps(label(/^Subscription name/, 'Weekly setup report'), press(/^Create subscription$/))],
  ['P731', 'subscriptions-edit', () => '/bi/subscriptions', ['PD'], MAIN, press(/^Edit/)],
  ['P731', 'subscriptions-remove', () => '/bi/subscriptions', ['PD'], MAIN, press(/^Remove/)],
  ['P732', 'usage', () => '/bi/usage', ['AUD', 'DIR', 'PD', 'SYSADM', 'PM'], MAIN, null, true],
  ['P732', 'usage-90', () => '/bi/usage', ['AUD'], MAIN, choose(/^Period/, '90')],
  ['P733', 'features', () => '/ai/features', ['SYSADM', 'ITADM', 'DIR', 'AUD', 'PM', 'CFO', 'X-CLI'], MAIN, null, true],
  ['P733', 'features-detail', (w) => `/ai/features?id=${w.feature}`, ['SYSADM', 'AUD'], MAIN, null],
  ['P733', 'features-kill-empty', () => '/ai/features', ['DIR'], MAIN, press(/^Stop all AI$/)],
  ['P733', 'features-usage', () => '/ai/features?tab=usage', ['AUD', 'DIR'], MAIN, null],
  ['P733', 'features-usage-90', () => '/ai/features?tab=usage&days=90', ['AUD'], MAIN, null],
  ['P733', 'features-log', () => '/ai/features?tab=log', ['AUD', 'SYSADM'], MAIN, null],
  ['P733', 'features-provider-empty', () => '/ai/features?tab=providers', ['SYSADM'], MAIN, press(/^Add$/)],
];
const HREFS = ['/bi/subscriptions', '/bi/usage', '/ai/features'];
let shared;

test('P731–P733 probe of the three routes', async ({ browser, request }, info) => {
  test.setTimeout(3_000_000);
  shared ??= (async () => {
    const w = await bsWorld(request, `sp${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
    return w;
  })();
  const w = await shared;
  const size = info.project.name;
  mkdirSync(OUT, { recursive: true });
  const report = {};
  for (const [p, name, at, roles, testid, act, withMenu] of ROUTES) {
    for (const role of roles) {
      const { page, context } = await open(browser, info, w.c, role, w.u(role), at(w));
      page.setDefaultTimeout(20_000); const errors = watch(page);
      const root = testid.includes('[') || testid.includes(':') ? page.locator(testid).first() : page.getByTestId(testid);
      const state = await Promise.race([
        root.waitFor({ timeout: 20_000 }).then(() => 'page'),
        page.getByTestId('no-permission').waitFor({ timeout: 20_000 }).then(() => 'denied'),
        page.getByTestId('error-state').waitFor({ timeout: 20_000 }).then(() => 'error'),
        page.getByTestId('bi-missing').waitFor({ timeout: 20_000 }).then(() => 'missing'),
      ]).catch(() => 'timeout');
      await settle(page);
      // a page without its own test id (the main region) answers first: a refusal inside it is a refusal
      const entry = { state: state === 'page' && await page.getByTestId('no-permission').count() ? 'denied' : state };
      if (entry.state === 'page') entry.innerDenied = await root.getByTestId('no-permission').count();
      if (entry.state === 'page' && act) await act(page, w).catch((e) => { entry.actError = String(e.message).slice(0, 200); });
      const kept = entry.state === 'page' && (await root.count()) > 0;
      if (entry.state === 'page' && !kept) entry.replaced = (await page.getByTestId('error-state').count()) ? 'error' : (await page.getByTestId('no-permission').count()) ? 'denied' : 'gone';
      if (kept) { entry.innerError = await root.getByTestId('error-state').count(); entry.missing = await root.getByTestId('bi-missing').count(); entry.empty = await root.getByTestId('empty-state').count(); }
      const scope = kept ? root : page.locator('main');
      entry.text = (await scope.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 500);
      entry.controls = await scope.locator('button:visible, a:visible').evaluateAll((ns) => ns.map((n) => `${n.tagName === 'A' ? 'link' : 'button'}:${(n.getAttribute('aria-label') || n.textContent || '').trim().slice(0, 50)}${n.dataset.testid ? `#${n.dataset.testid}` : ''}${n.disabled ? ' (disabled)' : ''}`));
      entry.small = await scope.locator('button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]), textarea:visible, summary:visible').evaluateAll((ns) => ns.filter((n) => !n.classList.contains('sr-only')).filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && Math.min(b.width, b.height) < 44; }).map((n) => `${n.tagName.toLowerCase()}:${(n.getAttribute('aria-label') || n.textContent || n.getAttribute('name') || '').trim().slice(0, 40)} ${Math.round(n.getBoundingClientRect().width)}x${Math.round(n.getBoundingClientRect().height)}`));
      entry.alerts = await page.locator('[role=alert]:visible').evaluateAll((ns) => ns.map((n) => n.textContent.trim().slice(0, 160)));
      entry.status = await page.locator('[role=status]:visible').evaluateAll((ns) => ns.map((n) => n.textContent.trim().slice(0, 160)));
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
