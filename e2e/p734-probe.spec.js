// Parts 28.03–28.05 (briefs P734–P736): the probe of forecasts and anomalies, extraction review and vision suggestions.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { open, watch } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { adWorld } from './ad-fixture.js';

// P734–P736 probe: the three routes at this size, for the roles that hold them and the ones that do not. It records what the role sees (the page,
// a refusal, a missing record or an error), the controls it is offered, whether the menu carries the routes, the sideways scroll, controls under
// 44 px and the axe violations, and takes the screenshot of the first role. A route may run a step first (press a button, fill a field).
// Run before the change (P734_OUT=audit-reports/p734-p736/baseline) and after it (…/result).
const OUT = process.env.P734_OUT ?? 'test-results/p734-probe';
const settle = (page) => page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
const steps = (...fns) => async (page, w) => { for (const f of fns) await f(page, w); };
// by role and name, so the same step runs on the original page (few test ids) and the changed one
const press = (name, within) => async (page) => { const scope = within ? page.locator(within) : page.locator('main'); const b = scope.getByRole('button', { name }).first(); if (await b.isEnabled()) { await b.click(); } else { await b.click({ force: true, timeout: 3_000 }).catch(() => {}); } await settle(page); };
const MAIN = 'main:not([hidden])';
const ROUTES = [
  ['P734', 'forecasts', (w) => `/ai/forecasts?itemId=${w.item}&region=TS`, ['PROCMGR', 'CFO', 'PCMGR', 'DIR', 'AUD', 'SYSADM', 'PM', 'FINEX', 'X-CLI'], MAIN, null, true],
  ['P734', 'forecasts-pick', () => '/ai/forecasts', ['PROCMGR'], MAIN, null],
  ['P734', 'forecasts-nodata', (w) => `/ai/forecasts?itemId=${w.sand}&region=TS`, ['PROCMGR'], MAIN, null],
  ['P734', 'forecasts-collections', () => '/ai/forecasts?useCase=COLLECTIONS', ['CFO'], MAIN, null],
  ['P734', 'anomalies', () => '/ai/forecasts?tab=anomalies', ['PROCMGR', 'PCMGR', 'AUD', 'DIR'], MAIN, null],
  ['P734', 'anomalies-note-empty', () => '/ai/forecasts?tab=anomalies', ['PROCMGR'], MAIN, steps(press(/^Confirm$/), press(/^Confirm$/, 'form'))],
  ['P734', 'models', () => '/ai/forecasts?tab=models', ['PROCMGR', 'AUD'], MAIN, null],
  ['P734', 'models-new-empty', () => '/ai/forecasts?tab=models', ['PROCMGR'], MAIN, steps(press(/^New model$/), press(/^Save/))],
  ['P734', 'model-detail', (w) => `/ai/forecasts?tab=models&id=${w.model}`, ['PCMGR', 'AUD'], MAIN, null],
  ['P734', 'model-reason-empty', (w) => `/ai/forecasts?tab=models&id=${w.model}`, ['PCMGR'], MAIN, press(/^Retire now$/)],
  ['P734', 'model-missing', () => '/ai/forecasts?tab=models&id=999999', ['PCMGR'], MAIN, null],
  ['P735', 'documents', () => '/ai/documents', ['FINEX', 'DOC', 'COMMGR', 'AUD', 'PM', 'CFO', 'HSEE'], MAIN, null, true],
  ['P735', 'documents-invoice', (w) => `/ai/documents?id=${w.invoice}`, ['FINEX', 'AUD'], MAIN, null],
  ['P735', 'documents-accept-early', (w) => `/ai/documents?id=${w.invoice}`, ['FINEX'], MAIN, press(/^Accept/)],
  ['P735', 'documents-reject-empty', (w) => `/ai/documents?id=${w.letter}`, ['DOC'], MAIN, press(/^Reject/)],
  ['P735', 'documents-missing', () => '/ai/documents?id=999999', ['DOC'], MAIN, null],
  ['P735', 'documents-nodata', () => '/ai/documents?status=ACCEPTED', ['DOC'], MAIN, null],
  ['P736', 'vision', () => '/ai/vision', ['HSEE', 'QCE', 'PM', 'AUD', 'SE', 'FINEX', 'CFO'], MAIN, null, true],
  ['P736', 'vision-detail', (w) => `/ai/vision?id=${w.photo}`, ['HSEE', 'AUD'], MAIN, null],
  ['P736', 'vision-wrong-empty', (w) => `/ai/vision?id=${w.photo}`, ['HSEE'], MAIN, steps(press(/^Not right/), press(/^Mark (as )?wrong/))],
  ['P736', 'vision-missing', () => '/ai/vision?id=999999', ['HSEE'], MAIN, null],
  ['P736', 'vision-nodata', () => '/ai/vision?status=FAILED', ['HSEE'], MAIN, null],
  ['P736', 'vision-performance', () => '/ai/vision?tab=performance', ['AUD'], MAIN, null],
];
const HREFS = ['/ai/forecasts', '/ai/documents', '/ai/vision'];
let shared;

test('P734–P736 probe of the three routes', async ({ browser, request }, info) => {
  test.setTimeout(3_000_000);
  shared ??= (async () => {
    const w = await adWorld(request, `ap${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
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
        page.getByTestId('ai-missing').waitFor({ timeout: 20_000 }).then(() => 'missing'),
      ]).catch(() => 'timeout');
      await settle(page);
      // a page without its own test id (the main region) answers first: a refusal inside it is a refusal
      const entry = { state: state === 'page' && await page.getByTestId('no-permission').count() ? 'denied' : state };
      if (entry.state === 'page') entry.innerDenied = await root.getByTestId('no-permission').count();
      if (entry.state === 'page' && act) await act(page, w).catch((e) => { entry.actError = String(e.message).slice(0, 200); });
      const kept = entry.state === 'page' && (await root.count()) > 0;
      if (entry.state === 'page' && !kept) entry.replaced = (await page.getByTestId('error-state').count()) ? 'error' : (await page.getByTestId('no-permission').count()) ? 'denied' : 'gone';
      if (kept) { entry.innerError = await root.getByTestId('error-state').count(); entry.missing = await root.getByTestId('ai-missing').count(); entry.empty = await root.getByTestId('empty-state').count(); }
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
