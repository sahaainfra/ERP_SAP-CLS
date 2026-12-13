// Parts 30.07–30.09 (briefs P753–P755): the probe of the accessibility validation, the operations runbooks and the documentation library.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { open, watch } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { bdWorld } from './bd-fixture.js';

// P753–P755 probe: the three routes at this size, for the roles that hold them and the ones that do not. It records what the role sees (the
// page, a refusal, a missing record or an error), the controls it is offered, whether the menu carries the routes, the sideways scroll,
// controls under 44 px and the axe violations, and takes the screenshot of the first role. A route may run a step first (press a button,
// fill a field). A role ending in @e opens the
// company with no data. Run before the change (P753_OUT=audit-reports/p753-p755/baseline) and after it (…/result).
const OUT = process.env.P753_OUT ?? 'test-results/p753-probe';
const settle = (page) => page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
// by role and name, so the same step runs on the original page (few test ids) and the changed one
const press = (name, within) => async (page) => { const scope = within ? page.locator(within).first() : page.locator('main'); const b = scope.getByRole('button', { name }).first(); if (await b.isEnabled()) { await b.click(); } else { await b.click({ force: true, timeout: 3_000 }).catch(() => {}); } await settle(page); };
const enter = (label, value) => async (page) => { const f = page.locator('main').getByRole('searchbox', { name: label }).first(); await f.fill(value); await f.press('Enter'); await settle(page); };
const A = '/admin/accessibility-validation'; const O = '/admin/operations-runbooks'; const D = '/help/documentation';
const ALL = ['ITADM', 'SYSADM', 'AUD', 'PD', 'DIR', 'CFO', 'HRMGR', 'PM', 'SE', 'X-CLI'];
const click = (css) => async (page) => { await page.locator(css).first().click(); await settle(page); };
const ROUTES = [
  ['P753', 'a11y', () => A, ALL, 'tst-a11y', null, true],
  ['P753', 'a11y-search', () => `${A}?q=dprs`, ['ITADM'], 'tst-a11y', null],
  ['P753', 'a11y-short', () => A, ['ITADM'], 'tst-a11y', enter(/^Search/, 'd')],
  ['P753', 'a11y-filter', () => `${A}?kind=SCREEN_READER&width=1920`, ['AUD'], 'tst-a11y', null],
  ['P753', 'a11y-panel', (w) => `${A}?result=${w.blocker.id}`, ['ITADM'], 'tst-a11y', null],
  ['P753', 'a11y-panel-fixed', (w) => `${A}?result=${w.consoleIssue.id}`, ['AUD'], 'tst-a11y', null],
  ['P753', 'a11y-missing', () => `${A}?result=99999999`, ['ITADM'], 'tst-a11y', null],
  ['P753', 'a11y-record', () => A, ['ITADM'], 'tst-a11y', press(/^Record a session/i)],
  ['P753', 'a11y-empty', () => A, ['ITADM@e', 'AUD@e'], 'tst-a11y', null],
  ['P754', 'ops', () => O, ALL, 'tst-ops', null, true],
  ['P754', 'ops-filter', () => `${O}?environment=production&status=FAILED`, ['ITADM'], 'tst-ops', null],
  ['P754', 'ops-runbooks', () => `${O}?tab=runbooks`, ['SYSADM', 'ITADM'], 'tst-ops', null],
  ['P754', 'ops-runbook-open', () => `${O}?tab=runbooks`, ['AUD'], 'tst-ops', click('[data-testid=op-runbook] button')],
  ['P754', 'ops-oncall', () => `${O}?tab=oncall`, ['ITADM', 'AUD'], 'tst-ops', null],
  ['P754', 'ops-empty', () => O, ['ITADM@e', 'AUD@e'], 'tst-ops', null],
  ['P755', 'docs', () => D, ALL, 'tst-docs', null, true],
  ['P755', 'docs-short', () => D, ['ITADM'], 'tst-docs', enter(/^Search manuals/, 'x')],
  ['P755', 'docs-filter', () => `${D}?kind=GUIDE&status=APPROVED`, ['ITADM'], 'tst-docs', null],
  ['P755', 'docs-owner', () => `${D}?status=SUBMITTED`, ['HRMGR'], 'tst-docs', null],
  ['P755', 'docs-reject', () => `${D}?status=SUBMITTED`, ['HRMGR'], 'tst-docs', async (page) => { await page.locator('main input[type=checkbox]').first().check().catch(() => {}); await press(/^Reject/i)(page); }],
  ['P755', 'docs-drift', () => `${D}?tab=drift`, ['AUD'], 'tst-docs', null],
  ['P755', 'docs-empty', () => D, ['ITADM@e', 'SE@e'], 'tst-docs', null],
];
const HREFS = [A, O, D];
let shared;

test('P753–P755 probe of the three routes', async ({ browser, request }, info) => {
  test.setTimeout(3_000_000);
  shared ??= bdWorld(request, `dq${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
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
