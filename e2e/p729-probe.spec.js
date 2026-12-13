// Part 27 (briefs P729–P730): the probe of the governed reports and the report builder.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { open, watch } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { bgWorld } from './bg-fixture.js';

// P729–P730 probe: the two routes at this size, for the roles that hold them and the ones that do not. It records what the role sees (the page,
// a refusal, a missing record or an error), the controls it is offered, whether the menu carries the routes, the sideways scroll, controls under
// 44 px and the axe violations, and takes the screenshot of the first role. A route may run a step first (press a button, fill a field).
// Run before the change (P729_OUT=audit-reports/p729-p730/baseline) and after it (…/result).
const OUT = process.env.P729_OUT ?? 'test-results/p729-probe';
const settle = (page) => page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
const steps = (...fns) => async (page, w) => { for (const f of fns) await f(page, w); };
// by role and name, so the same step runs on the original page (few test ids) and the changed one
const press = (name, within) => async (page) => { const scope = within ? page.locator(within) : page.locator('main'); const b = scope.getByRole('button', { name }).first(); if (await b.isEnabled()) { await b.click(); } else { await b.click({ force: true, timeout: 3_000 }).catch(() => {}); } await settle(page); };
const choose = (name, value) => async (page) => { await page.getByRole('combobox', { name, exact: true }).first().selectOption(String(value)); await settle(page); };
const label = (name, value) => async (page) => { await page.getByLabel(name, { exact: typeof name === 'string' }).first().fill(String(value)); };
const tick = (name) => async (page) => { await page.getByRole('checkbox', { name, exact: typeof name === 'string' }).first().check(); };
const MAIN = 'main:not([hidden])';
const runGov = steps(tick('Project'), tick(/^Gross/), press(/^Run$/));
const ROUTES = [
  ['P729', 'governed', () => '/bi/governed', ['PM', 'QS', 'PCMGR', 'CFO', 'QCE', 'AUD', 'SE', 'X-CLI', 'SYSADM'], MAIN, null, true],
  ['P729', 'governed-run', () => '/bi/governed', ['PM'], MAIN, runGov],
  ['P729', 'governed-run-nomeasure', () => '/bi/governed', ['PM'], MAIN, steps(tick('Project'), press(/^Run$/))],
  ['P729', 'governed-asof', () => '/bi/governed', ['PM'], MAIN, steps(async (page, w) => label(/^As of month/, w.month)(page), runGov)],
  ['P729', 'governed-asof-missing', () => '/bi/governed', ['PM'], MAIN, steps(label(/^As of month/, '2020-01'), runGov)],
  ['P729', 'governed-save-empty', () => '/bi/governed', ['PM'], MAIN, steps(runGov, press(/^Save report$/))],
  ['P729', 'governed-cert-empty', () => '/bi/governed', ['PCMGR'], MAIN, press(/^Request certification/)],
  ['P729', 'governed-schedule', () => '/bi/governed', ['PM'], MAIN, press(/^Schedule$/)],
  ['P729', 'governed-deeplink', (w) => `/bi/governed?report=${w.govReport.id}`, ['QS'], MAIN, null],
  ['P730', 'builder', () => '/bi/builder', ['PD', 'PM', 'DIR', 'PCMGR', 'CFO', 'AUD', 'SE', 'X-CLI', 'QS'], MAIN, null, true],
  ['P730', 'builder-save-empty', () => '/bi/builder', ['PD'], MAIN, press(/^Save report$/)],
  ['P730', 'builder-preview', () => '/bi/builder', ['PD'], MAIN, press(/^Preview$/)],
  ['P730', 'builder-preview-empty', () => '/bi/builder', ['PD'], MAIN, steps(choose('Lifecycle state', 'CLOSED'), press(/^Preview$/))],
  ['P730', 'builder-duplicate', () => '/bi/builder', ['PD'], MAIN, steps(label('Report name', 'Projects in setup'), press(/^Save report$/))],
  ['P730', 'builder-share-noroles', () => '/bi/builder', ['PD'], MAIN, steps(label('Report name', 'Shared setup'), choose('Visibility', 'shared'), press(/^Save report$/))],
  ['P730', 'builder-export', () => '/bi/builder', ['PD'], MAIN, steps(press(/^Preview$/), press(/^Export rows$/))],
  ['P730', 'builder-open', () => '/bi/builder', ['PD'], MAIN, press(/^Projects in setup$/)],
];
const HREFS = ['/bi/governed', '/bi/builder'];
let shared;

test('P729–P730 probe of the two routes', async ({ browser, request }, info) => {
  test.setTimeout(3_000_000);
  shared ??= (async () => {
    const w = await bgWorld(request, `gp${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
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
