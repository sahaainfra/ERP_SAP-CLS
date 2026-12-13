// Part 26.04 (briefs P713–P715): the probe of a closeout record, the lessons learned and the benchmarks.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { open, watch } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { clsWorld } from './cls-fixture.js';

// P713–P715 probe: the four routes at this size, for the roles that hold them and the ones that do not. It records what the role sees (the page, a
// refusal, an empty or missing record or an error), the controls it is offered, whether the menu carries the routes, the sideways scroll, controls
// under 44 px and the axe violations, and takes the screenshot of the first role. A route may run a step first (open a form, submit it empty).
// Run before the change (P713_OUT=audit-reports/p713-p715/baseline) and after it (…/result).
const OUT = process.env.P713_OUT ?? 'test-results/p713-probe';
const settle = (page) => page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
const click = (id) => async (page, w) => { await page.getByTestId(typeof id === 'function' ? id(w) : id).click(); await settle(page); };
const steps = (...fns) => async (page, w) => { for (const f of fns) await f(page, w); };
const fill = (id, value) => async (page, w) => { await page.getByTestId(typeof id === 'function' ? id(w) : id).fill(String(value)); };
const pick = (id, value) => async (page, w) => { await page.getByTestId(typeof id === 'function' ? id(w) : id).selectOption(String(typeof value === 'function' ? value(w) : value)); };
const rec = (w) => `/close/closure?id=${w.closureA}`;
const ROUTES = [
  ['P713', 'closure', rec, ['PM', 'COMMGR', 'PD', 'AUD', 'ACCMGR', 'X-CLI'], 'close-closure', null],
  ['P713', 'closure-record', rec, ['PM'], 'close-closure', click('ci-edit-RETENTION')],
  ['P713', 'closure-record-empty', rec, ['PM'], 'close-closure', steps(click('ci-edit-RETENTION'), click('ci-done-RETENTION'))],
  ['P713', 'closure-final-invalid', rec, ['PM'], 'close-closure', steps(fill('fa-value', '12.345'), fill('fa-on', '2999-01-01'), click('fa-save'))],
  ['P713', 'closure-final-no-copy', rec, ['PM'], 'close-closure', steps(fill('fa-value', '11850000'), fill('fa-on', '2026-11-30'), click('fa-save'))],
  ['P713', 'closure-snapshot', rec, ['PM'], 'close-closure', steps(pick('fa-snap', (w) => w.snapshot), click('fa-save'))],
  ['P713', 'closure-submitted', (w) => `/close/closure?id=${w.closureB}`, ['PM', 'AUD'], 'close-closure', null],
  ['P713', 'closure-none', () => '/close/closure', ['PM'], 'close-closure', null],
  ['P713', 'closure-missing', () => '/close/closure?id=999999', ['PM'], 'close-closure', null],
  ['P714', 'lessons', () => '/close/lessons', ['PM', 'PCMGR', 'AUD', 'CFO', 'X-CLI', 'SYSADM'], 'close-lessons', null, true],
  ['P714', 'lessons-add', () => '/close/lessons', ['PM', 'AUD'], 'close-lessons', async (page) => { const b = page.getByTestId('ll-add'); if (await b.count()) { await b.click(); await settle(page); } }],
  ['P714', 'lessons-add-empty', () => '/close/lessons', ['PM'], 'close-lessons', steps(click('ll-add'), click('ll-save'))],
  ['P714', 'lessons-add-short', () => '/close/lessons', ['PM'], 'close-lessons', steps(click('ll-add'), fill('ll-title', 'Crane'), fill('ll-what', 'Late'), fill('ll-rec', 'Book it'), click('ll-save'))],
  ['P714', 'lessons-search', () => '/close/lessons?q=waterproofing', ['PM'], 'close-lessons', null],
  ['P714', 'lessons-link', (w) => `/close/lessons?id=${w.lessonPlanning}`, ['PCMGR'], 'close-lessons', null],
  ['P715', 'benchmarks', () => '/close/benchmarks', ['PM', 'PD', 'AUD', 'SE', 'X-CLI', 'SYSADM'], 'close-benchmarks', null, true],
  ['P715', 'benchmarks-metric', () => '/close/benchmarks?metricCode=MARGIN_PCT', ['PM'], 'close-benchmarks', null],
];
const HREFS = ['/close/closure', '/close/closures', '/close/lessons', '/close/benchmarks'];
let shared;

test('P713–P715 probe of the three routes', async ({ browser, request }, info) => {
  test.setTimeout(3_000_000);
  shared ??= clsWorld(request, `cl${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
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
        page.getByTestId('cs-missing').waitFor({ timeout: 20_000 }).then(() => 'missing'),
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
