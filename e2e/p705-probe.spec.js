// Parts 26.01 and 26.02 (briefs P705–P708): the probe of the commissioning certificates, the handovers, a handover and the client asset register.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { open, watch } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { hoWorld } from './ho-fixture.js';

// P705–P708 probe: the four routes at this size, for the roles that hold them and the ones that do not. It records what the role sees (the page, a
// refusal, an empty or missing record or an error), the controls it is offered, whether the menu carries the routes, the sideways scroll, controls
// under 44 px and the axe violations, and takes the screenshot of the first role. A route may run a step first (open a form, submit it empty).
// Run before the change (P705_OUT=audit-reports/p705-p708/baseline) and after it (…/result).
const OUT = process.env.P705_OUT ?? 'test-results/p705-probe';
const settle = (page) => page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
const click = (id) => async (page) => { await page.getByTestId(id).click(); await settle(page); };
const steps = (...fns) => async (page, w) => { for (const f of fns) await f(page, w); };
const fill = (id, value) => async (page) => { await page.getByTestId(id).fill(String(value)); };
const pick = (id, value) => async (page, w) => { await page.getByTestId(id).selectOption(String(typeof value === 'function' ? value(w) : value)); };
const CE = ['PM', 'AUD', 'QCE', 'QCMGR', 'PD', 'DOC', 'X-CLI', 'SYSADM'];
const HO = ['PM', 'PD', 'DOC', 'AUD', 'QCE', 'X-CLI', 'SYSADM'];
const signOf = (w) => `ce-sign-${w.certs['FW-01']}`;
const item = (w, cat) => w.itemsA[cat];
const ROUTES = [
  ['P705', 'certificates', () => '/close/certificates', CE, 'close-certificates', null, true],
  ['P705', 'certificates-sign', () => '/close/certificates', ['PM', 'AUD'], 'close-certificates', async (page, w) => { const b = page.getByTestId(signOf(w)); if (await b.count()) { await b.click(); await settle(page); } }],
  ['P705', 'certificates-sign-empty', () => '/close/certificates', ['PM'], 'close-certificates', async (page, w) => { await page.getByTestId(signOf(w)).click(); await page.getByTestId('ce-sign-save').click(); await settle(page); }],
  ['P705', 'certificates-sign-future', () => '/close/certificates', ['PM'], 'close-certificates', async (page, w) => { await page.getByTestId(signOf(w)).click(); await page.getByTestId('ce-signatory').fill('A'); await page.getByTestId('ce-date').fill('2999-01-01'); await page.getByTestId('ce-sign-save').click(); await settle(page); }],
  ['P706', 'handovers', () => '/close/handovers', HO, 'close-handovers', null, true],
  ['P706', 'handovers-add', () => '/close/handovers', ['PM', 'AUD'], 'close-handovers', async (page) => { const b = page.getByTestId('ho-add'); if (await b.count()) { await b.click(); await settle(page); } }],
  ['P706', 'handovers-add-empty', () => '/close/handovers', ['PM'], 'close-handovers', steps(click('ho-add'), click('nh-save'))],
  ['P706', 'handovers-add-duplicate', () => '/close/handovers', ['PM'], 'close-handovers', steps(click('ho-add'), pick('nh-project', (w) => w.projectA), fill('nh-title', 'Second Tower A handover'), click('nh-save'))],
  ['P706', 'handovers-add-area', () => '/close/handovers', ['PM'], 'close-handovers', steps(click('ho-add'), pick('nh-scope', 'AREA'), fill('nh-dlp', '200'), click('nh-save'))],
  ['P707', 'handover', (w) => `/close/handover?id=${w.hoA}`, ['PM', 'AUD', 'DOC', 'QCE'], 'close-handover', null],
  ['P707', 'handover-record', (w) => `/close/handover?id=${w.hoA}`, ['PM'], 'close-handover', async (page, w) => { await page.getByTestId(`hi-edit-${item(w, 'OM_MANUAL')}`).click(); await settle(page); }],
  ['P707', 'handover-record-empty', (w) => `/close/handover?id=${w.hoA}`, ['PM'], 'close-handover', async (page, w) => { await page.getByTestId(`hi-edit-${item(w, 'OM_MANUAL')}`).click(); await page.getByTestId(`hi-done-${item(w, 'OM_MANUAL')}`).click(); await settle(page); }],
  ['P707', 'handover-na-no-note', (w) => `/close/handover?id=${w.hoA}`, ['PM'], 'close-handover', async (page, w) => { await page.getByTestId(`hi-edit-${item(w, 'SPARES')}`).click(); await page.getByTestId(`hi-na-${item(w, 'SPARES')}`).click(); await settle(page); }],
  ['P707', 'handover-asset-duplicate', (w) => `/close/handover?id=${w.hoA}`, ['PM'], 'close-handover', steps(fill('as-tagNo', 'DG-01'), fill('as-description', 'Duplicate generator'), click('as-add'))],
  ['P707', 'handover-approved', (w) => `/close/handover?id=${w.hoB}`, ['PM', 'AUD'], 'close-handover', null],
  ['P707', 'handover-sign-empty', (w) => `/close/handover?id=${w.hoB}`, ['PM'], 'close-handover', click('hd-sign')],
  ['P707', 'handover-issued', (w) => `/close/handover?id=${w.hoArea}`, ['PM'], 'close-handover', null],
  ['P707', 'handover-none', () => '/close/handover', ['PM'], 'close-handover', null],
  ['P707', 'handover-missing', () => '/close/handover?id=999999', ['PM'], 'close-handover', null],
  ['P708', 'client-assets', () => '/close/client-assets', HO, 'close-client-assets', null, true],
  ['P708', 'client-assets-project', (w) => `/close/client-assets?projectId=${w.projectB}`, ['PM'], 'close-client-assets', null],
];
const HREFS = ['/close/certificates', '/close/handovers', '/close/handover', '/close/client-assets'];
let shared;

test('P705–P708 probe of the four routes', async ({ browser, request }, info) => {
  test.setTimeout(3_000_000);
  shared ??= hoWorld(request, `ho${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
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
        page.getByTestId('ho-missing').waitFor({ timeout: 20_000 }).then(() => 'missing'),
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
