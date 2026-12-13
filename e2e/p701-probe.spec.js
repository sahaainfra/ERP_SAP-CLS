// Parts 25.01 and 26.01 (briefs P701–P704): the probe of the portal invitation form, the commissioning register, a commissioning system and the
// test pack report.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { open, watch } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { tncWorld } from './tnc-fixture.js';

// P701–P704 probe: the four routes at this size, for the roles that hold them and the ones that do not. It records what the role sees (the page, a
// refusal, an empty or missing record or an error), the controls it is offered, whether the menu carries the routes, the sideways scroll, controls
// under 44 px and the axe violations, and takes the screenshot of the first role. A route may run a step first (open a form, submit it empty,
// filter). Run before the change (P701_OUT=audit-reports/p701-p704/baseline) and after it (…/result).
const OUT = process.env.P701_OUT ?? 'test-results/p701-probe';
const settle = (page) => page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
const click = (id, until) => async (page) => { await page.getByTestId(id).click(); if (until) await page.getByTestId(until).waitFor(); await settle(page); };
const steps = (...fns) => async (page, w) => { for (const f of fns) await f(page, w); };
const typeIn = (sel, value) => async (page) => { await page.locator(sel).first().fill(String(value)); };
const submit = (sel) => async (page) => { await page.locator(sel).first().click(); await settle(page); };
// the invitation form: before the change it had no test id of its own
const INV = '[data-testid="pi-page"], section:has(form.portal-form)';
const INVITE = ['PROCMGR', 'COMMGR', 'PM', 'SYSADM', 'X-SUP', 'QCE'];
const VIEW = ['QCE', 'QCMGR', 'PM', 'AUD', 'CM', 'SCOPED', 'X-CLI', 'SYSADM'];
const ROUTES = [
  ['P701', 'invite', () => '/admin/portal-invite', INVITE, INV, null, true],
  ['P701', 'invite-empty', () => '/admin/portal-invite', ['PROCMGR'], INV, submit('[data-testid="pi-save"], form.portal-form button.btn-primary')],
  ['P701', 'invite-duplicate', () => '/admin/portal-invite', ['PROCMGR'], INV, async (page, w) => { await typeIn('[data-testid="pi-partner"], input[name="partnerId"]', w.partner)(page); await typeIn('[data-testid="pi-contact"], input[name="contactId"]', w.contacts[1])(page); await submit('[data-testid="pi-save"], form.portal-form button.btn-primary')(page); }],
  ['P701', 'invite-stakeholder', () => '/admin/portal-invite', ['PM'], INV, async (page) => { await page.locator('[data-testid="pi-source"], form.portal-form select').first().selectOption('stakeholder'); await settle(page); }],
  ['P701', 'invite-valid', () => '/admin/portal-invite', ['PROCMGR'], INV, async (page, w) => { await typeIn('[data-testid="pi-partner"], input[name="partnerId"]', w.partner)(page); await typeIn('[data-testid="pi-contact"], input[name="contactId"]', w.contacts[0])(page); await submit('[data-testid="pi-save"], form.portal-form button.btn-primary')(page); }],
  ['P702', 'commissioning', () => '/close/commissioning', VIEW, 'close-commissioning', null, true],
  ['P702', 'commissioning-project', (w) => `/close/commissioning?projectId=${w.projectB}`, ['PM'], 'close-commissioning', null],
  ['P702', 'commissioning-add', () => '/close/commissioning', ['QCE', 'AUD'], 'close-commissioning', async (page) => { const add = page.getByTestId('cm-add'); if (await add.count()) { await add.click(); await settle(page); } }],
  ['P702', 'commissioning-add-empty', () => '/close/commissioning', ['QCE'], 'close-commissioning', steps(click('cm-add'), async (page) => { await page.getByTestId('ns-code').fill('bad code!'); await page.getByTestId('ns-name').fill('X'); }, submit('[data-testid="ns-save"]'))],
  ['P702', 'commissioning-add-duplicate', () => '/close/commissioning', ['QCE'], 'close-commissioning', steps(click('cm-add'), async (page, w) => { await page.getByTestId('ns-project').selectOption(String(w.projectA)); await page.getByTestId('ns-code').fill('FW-01'); await page.getByTestId('ns-name').fill('Fire water again'); }, submit('[data-testid="ns-save"]'))],
  ['P703', 'system', (w) => `/close/commissioning/system?id=${w.hv}`, ['QCE', 'PM', 'AUD', 'SCOPED'], 'close-system', null],
  ['P703', 'system-fail-no-note', (w) => `/close/commissioning/system?id=${w.hv}`, ['QCE'], 'close-system', async (page, w) => { await page.getByTestId(`sheet-fail-${w.openSheet}`).click(); await settle(page); }],
  ['P703', 'system-pack-bad', (w) => `/close/commissioning/system?id=${w.hv}`, ['QCE'], 'close-system', async (page, w) => { await page.getByTestId(`pack-witness-${w.packFunc}`).fill('R'); await page.getByTestId(`pack-pass-${w.packFunc}`).click(); await settle(page); }],
  ['P703', 'system-ready', (w) => `/close/commissioning/system?id=${w.fw}`, ['QCE'], 'close-system', null],
  ['P703', 'system-none', () => '/close/commissioning/system', ['QCE'], 'close-system', null],
  ['P703', 'system-missing', () => '/close/commissioning/system?id=999999', ['QCE'], 'close-system', null],
  ['P704', 'test-packs', () => '/close/test-packs', VIEW, 'close-test-packs', null, true],
  ['P704', 'test-packs-project', (w) => `/close/test-packs?projectId=${w.projectA}`, ['PM'], 'close-test-packs', null],
  ['P704', 'test-packs-empty', (w) => `/close/test-packs?projectId=${w.projectB}&status=FAILED`, ['PM'], 'close-test-packs', null],
  ['P704', 'test-packs-day', () => '/close/test-packs?from=2026-12-01&to=2026-12-01', ['PM'], 'close-test-packs', null],
  ['P704', 'test-packs-bad-dates', () => '/close/test-packs?from=2026-12-02&to=2026-12-01', ['PM'], 'close-test-packs', null],
];
const HREFS = ['/admin/portal-invite', '/close/commissioning', '/close/commissioning/system', '/close/test-packs'];
let shared;

test('P701–P704 probe of the four routes', async ({ browser, request }, info) => {
  test.setTimeout(3_000_000);
  shared ??= tncWorld(request, `tn${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
  const w = await shared;
  const size = info.project.name;
  mkdirSync(OUT, { recursive: true });
  const report = {};
  for (const [p, name, at, roles, testid, act, withMenu] of ROUTES) {
    for (const role of roles) {
      const { page, context } = await open(browser, info, w.c, w.rolesOf(role), w.u(role), at(w));
      page.setDefaultTimeout(20_000); const errors = watch(page);
      const root = testid.includes('[') ? page.locator(testid).first() : page.getByTestId(testid);
      const state = await Promise.race([
        root.waitFor({ timeout: 20_000 }).then(() => 'page'),
        page.getByTestId('no-permission').waitFor({ timeout: 20_000 }).then(() => 'denied'),
        page.getByTestId('error-state').waitFor({ timeout: 20_000 }).then(() => 'error'),
        page.getByTestId('pay-missing').or(page.getByTestId('tnc-missing')).waitFor({ timeout: 20_000 }).then(() => 'missing'),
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
