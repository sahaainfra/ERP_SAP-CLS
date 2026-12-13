// Parts 26.03 and 26.04 (briefs P709–P712): the probe of the defects liability overview, a period, the complaints and the closeouts.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { open, watch } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { dlpWorld } from './dlp-fixture.js';

// P709–P712 probe: the four routes at this size, for the roles that hold them and the ones that do not. It records what the role sees (the page, a
// refusal, an empty or missing record or an error), the controls it is offered, whether the menu carries the routes, the sideways scroll, controls
// under 44 px and the axe violations, and takes the screenshot of the first role. A route may run a step first (open a form, submit it empty).
// Run before the change (P709_OUT=audit-reports/p709-p712/baseline) and after it (…/result).
const OUT = process.env.P709_OUT ?? 'test-results/p709-probe';
const settle = (page) => page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
const click = (id) => async (page, w) => { await page.getByTestId(typeof id === 'function' ? id(w) : id).click(); await settle(page); };
const steps = (...fns) => async (page, w) => { for (const f of fns) await f(page, w); };
const fill = (id, value) => async (page, w) => { await page.getByTestId(typeof id === 'function' ? id(w) : id).fill(String(value)); };
const pick = (id, value) => async (page, w) => { await page.getByTestId(typeof id === 'function' ? id(w) : id).selectOption(String(typeof value === 'function' ? value(w) : value)); };
const DL = ['PM', 'QCE', 'SE', 'AUD', 'COMMGR', 'X-CLI', 'SYSADM'];
const CL = ['PM', 'COMMGR', 'PD', 'AUD', 'ACCMGR', 'X-CLI', 'SYSADM'];
const podium = (w) => `/close/dlp/period?id=${w.pPodium}`;
const ROUTES = [
  ['P709', 'dlp', () => '/close/dlp', DL, 'close-dlp', null, true],
  ['P709', 'dlp-project', (w) => `/close/dlp?projectId=${w.projectB}`, ['PM'], 'close-dlp', null],
  ['P709', 'dlp-status', () => '/close/dlp?status=COMPLETED', ['PM'], 'close-dlp', null],
  ['P710', 'dlp-period', podium, ['PM', 'QCE', 'SE', 'AUD'], 'close-dlp-period', null],
  ['P710', 'dlp-period-report-empty', podium, ['PM'], 'close-dlp-period', click('dc-add')],
  ['P710', 'dlp-period-report-future', podium, ['PM'], 'close-dlp-period', steps(fill('dc-on', '2999-01-01'), fill('dc-by', 'C'), fill('dc-desc', 'Leak'), click('dc-add'))],
  ['P710', 'dlp-period-assign-no-party', podium, ['QCE'], 'close-dlp-period', steps(click((w) => `dc-assign-${w.c1}`), pick((w) => `dc-type-${w.c1}`, 'SUBCONTRACTOR'), click((w) => `dc-save-${w.c1}`))],
  ['P710', 'dlp-period-rectify-empty', podium, ['SE'], 'close-dlp-period', steps(click((w) => `dc-rectify-${w.c2}`), click((w) => `dc-save-${w.c2}`))],
  ['P710', 'dlp-period-send-back-no-note', podium, ['QCE'], 'close-dlp-period', steps(click((w) => `dc-verify-${w.c3}`), click((w) => `dc-back-${w.c3}`))],
  ['P710', 'dlp-period-claim-empty', podium, ['PM'], 'close-dlp-period', click('wc-add')],
  ['P710', 'dlp-period-claim-expired', podium, ['PM'], 'close-dlp-period', steps(pick('wc-asset', (w) => w.lift), fill('wc-on', '2026-12-01'), fill('wc-desc', 'Lift door sensor fault'), click('wc-add'))],
  ['P710', 'dlp-period-ready', (w) => `/close/dlp/period?id=${w.pB}`, ['PM', 'AUD'], 'close-dlp-period', null],
  ['P710', 'dlp-period-none', () => '/close/dlp/period', ['PM'], 'close-dlp-period', null],
  ['P710', 'dlp-period-missing', () => '/close/dlp/period?id=999999', ['PM'], 'close-dlp-period', null],
  ['P711', 'dlp-complaints', () => '/close/dlp/complaints', ['PM', 'QCE', 'AUD', 'X-CLI', 'SYSADM'], 'close-dlp-complaints', null, true],
  ['P711', 'dlp-complaints-overdue', () => '/close/dlp/complaints?overdue=1', ['PM'], 'close-dlp-complaints', null],
  ['P711', 'dlp-complaints-project', (w) => `/close/dlp/complaints?projectId=${w.projectB}`, ['PM'], 'close-dlp-complaints', null],
  ['P712', 'closures', () => '/close/closures', CL, 'close-closures', null, true],
  ['P712', 'closures-start-empty', () => '/close/closures', ['PM'], 'close-closures', click('cl-start')],
  ['P712', 'closures-start-duplicate', () => '/close/closures', ['PM'], 'close-closures', steps(pick('cl-project', (w) => w.projectA), click('cl-start'))],
];
const HREFS = ['/close/dlp', '/close/dlp/period', '/close/dlp/complaints', '/close/closures'];
let shared;

test('P709–P712 probe of the four routes', async ({ browser, request }, info) => {
  test.setTimeout(3_000_000);
  shared ??= dlpWorld(request, `dl${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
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
        page.getByTestId('dl-missing').waitFor({ timeout: 20_000 }).then(() => 'missing'),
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
