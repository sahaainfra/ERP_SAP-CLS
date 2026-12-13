// Parts 30.05–30.06 (briefs P751–P752): the probe of the security findings and the performance test results.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { open, watch } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { bcWorld } from './bc-fixture.js';

// P751–P752 probe: the two routes at this size, for the roles that hold them and the ones that do not. It records what the role sees (the
// page, a refusal, a missing record or an error), the controls it is offered, whether the menu carries the routes, the sideways scroll,
// controls under 44 px and the axe violations, and takes the screenshot of the first role. A route may run a step first (press a button,
// fill a field). A role ending in @e opens the
// company with no data. Run before the change (P751_OUT=audit-reports/p751-p752/baseline) and after it (…/result).
const OUT = process.env.P751_OUT ?? 'test-results/p751-probe';
const settle = (page) => page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
// by role and name, so the same step runs on the original page (few test ids) and the changed one
const press = (name, within) => async (page) => { const scope = within ? page.locator(within).first() : page.locator('main'); const b = scope.getByRole('button', { name }).first(); if (await b.isEnabled()) { await b.click(); } else { await b.click({ force: true, timeout: 3_000 }).catch(() => {}); } await settle(page); };
// eslint-disable-next-line no-unused-vars
const enter = (label, value) => async (page) => { const f = page.locator('main').getByLabel(label).first(); await f.fill(value); await f.press('Enter'); await settle(page); };
const S = '/admin/security-findings'; const P = '/admin/performance-tests';
const ALL = ['ITADM', 'SYSADM', 'AUD', 'DIR', 'CFO', 'HRMGR', 'PM', 'SE', 'X-CLI'];
const ROUTES = [
  ['P751', 'findings', () => S, ALL, 'tst-security', null, true],
  ['P751', 'blocking', () => `${S}?status=BLOCKING`, ['AUD'], 'tst-security', null],
  ['P751', 'closed', () => `${S}?status=CLOSED`, ['ITADM'], 'tst-security', null],
  ['P751', 'search', () => `${S}?q=cache`, ['ITADM'], 'tst-security', null],
  ['P751', 'record-open', () => S, ['AUD'], 'tst-security', press(/^Record a finding|Record/i)],
  ['P751', 'panel-fix', (w) => `${S}?finding=${w.critical.id}`, ['ITADM'], 'tst-security', null],
  ['P751', 'panel-retest', (w) => `${S}?finding=${w.high.id}`, ['AUD'], 'tst-security', null],
  ['P751', 'panel-decide', (w) => `${S}?finding=${w.medium.id}`, ['DIR'], 'tst-security', null],
  ['P751', 'panel-missing', () => `${S}?finding=99999999`, ['ITADM'], 'tst-security', null],
  ['P751', 'review-open', () => S, ['ITADM'], 'tst-security', press(/^Review/i, '[data-testid=sx-control-table]')],
  ['P751', 'empty', () => S, ['ITADM@e', 'AUD@e'], 'tst-security', null],
  ['P752', 'perf', () => P, ALL, 'tst-perf', null, true],
  ['P752', 'perf-fail', (w) => `${P}?run=${w.fail.id}`, ['ITADM'], 'tst-perf', null],
  ['P752', 'perf-soak', (w) => `${P}?run=${w.soak.id}`, ['AUD'], 'tst-perf', null],
  ['P752', 'perf-filter', () => `${P}?profile=SOAK&result=FAIL`, ['ITADM'], 'tst-perf', null],
  ['P752', 'perf-missing', () => `${P}?run=99999999`, ['ITADM'], 'tst-perf', null],
  ['P752', 'empty', () => P, ['ITADM@e', 'AUD@e'], 'tst-perf', null],
];
const HREFS = [S, P];
let shared;

test('P751–P752 probe of the two routes', async ({ browser, request }, info) => {
  test.setTimeout(3_000_000);
  shared ??= bcWorld(request, `dp${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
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
