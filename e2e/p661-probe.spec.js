// Parts 23.07–23.08 (briefs P661–P665): the probe of their five routes.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { open, watch } from './hse-helpers.js';
import { gstWorld, userOf } from './gst-fixture.js';

// P661–P665 probe: each e-invoice, e-way bill, GST settings, GSTR-2B reconciliation and returns route at this size, for the roles that hold it and one that
// does not. It records what the role sees (the page, a refusal, a missing record or an error), the controls it is offered, the sideways scroll, controls under
// 44 px and the axe violations, and takes the screenshot of the first role. A route may open a tab or a form first. Run on the original code
// (P661_OUT=audit-reports/p661-p665/baseline) and after the change (…/result).
const OUT = process.env.P661_OUT ?? 'test-results/p661-probe';
const ROUTES = [
  ['P661', 'e-invoices', () => '/finance/e-invoices', ['ACCMGR', 'CFO', 'FINEX', 'AUD', 'STOREMGR', 'QS'], 'gst-register'],
  ['P661', 'e-invoices-due', () => '/finance/e-invoices?tab=due', ['ACCMGR', 'FINEX'], 'gst-register'],
  ['P661', 'e-invoice', (w) => `/finance/e-invoices?id=${w.einv.id}`, ['ACCMGR', 'FINEX', 'CFO'], 'gst-einvoice'],
  ['P661', 'e-invoice-failed', (w) => `/finance/e-invoices?id=${w.failed.id}`, ['FINEX'], 'gst-einvoice'],
  ['P661', 'e-invoice-missing', () => '/finance/e-invoices?id=999999', ['ACCMGR'], 'gst-einvoice'],
  ['P662', 'e-way-bills', () => '/finance/e-way-bills', ['ACCMGR', 'CFO', 'STOREMGR', 'FINEX', 'QS'], 'gst-register'],
  ['P662', 'e-way-bill', (w) => `/finance/e-way-bills?ewb=${w.ewb.id}`, ['STOREMGR', 'ACCMGR'], 'gst-ewb'],
  ['P662', 'e-way-bill-new', () => '/finance/e-way-bills?new=1', ['ACCMGR', 'STOREMGR', 'CFO'], 'gst-register'],
  ['P663', 'gst-settings', () => '/finance/gst-settings', ['ACCMGR', 'CFO', 'FINEX', 'AUD', 'QS'], 'gst-settings'],
  ['P663', 'gst-settings-new', () => '/finance/gst-settings', ['ACCMGR'], 'gst-settings', async (page) => { await page.getByTestId('gst-set-new').click(); await page.getByTestId('gst-set-form').waitFor(); }],
  ['P663', 'gst-settings-version', (w) => `/finance/gst-settings?id=${w.settings[1].id}`, ['CFO', 'ACCMGR'], 'gst-set-version'],
  ['P664', 'gst-reconciliation', () => '/finance/gst-reconciliation', ['ACCMGR', 'CFO', 'FINEX', 'AUD', 'QS'], 'gst-recon'],
  ['P664', 'gst-reconciliation-missing-2b', () => '/finance/gst-reconciliation', ['ACCMGR'], 'gst-recon', async (page) => { await page.getByTestId('rec-cat-MISSING_IN_2B').click(); await page.getByTestId('rec-missing2b').first().waitFor(); }],
  ['P664', 'itc-reviews', () => '/finance/gst-reconciliation?tab=itc', ['ACCMGR', 'FINEX'], 'gst-recon'],
  ['P664', 'itc-review', (w) => `/finance/gst-reconciliation?tab=itc&review=${w.review.id}`, ['CFO', 'ACCMGR'], 'gst-recon'],
  ['P665', 'gst-returns', () => '/finance/gst-returns', ['ACCMGR', 'CFO', 'FINEX', 'AUD', 'QS'], 'gst-returns'],
  ['P665', 'gst-returns-tds', () => '/finance/gst-returns?tab=tds', ['ACCMGR', 'FINEX'], 'gst-returns'],
  ['P665', 'gst-returns-calendar', () => '/finance/gst-returns?tab=calendar', ['ACCMGR'], 'gst-returns'],
];
let shared;

test('P661–P665 probe of the five routes', async ({ browser, request }, info) => {
  test.setTimeout(1_800_000);
  shared ??= gstWorld(request, `gs${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
  const w = await shared;
  const size = info.project.name;
  mkdirSync(OUT, { recursive: true });
  const report = {};
  for (const [p, name, at, roles, testid, act] of ROUTES) {
    for (const role of roles) {
      const user = userOf(w, role);
      const { page, context } = await open(browser, info, w.c, role, user, at(w));
      const errors = watch(page);
      const root = page.getByTestId(testid);
      const state = await Promise.race([
        root.waitFor({ timeout: 20_000 }).then(() => 'page'),
        page.getByTestId('gst-missing').waitFor({ timeout: 20_000 }).then(() => 'missing'),
        page.getByTestId('no-permission').waitFor({ timeout: 20_000 }).then(() => 'denied'),
        page.getByTestId('error-state').waitFor({ timeout: 20_000 }).then(() => 'error'),
      ]).catch(() => 'timeout');
      await page.waitForLoadState('networkidle').catch(() => {});
      const entry = { state };
      // a refusal inside the page (a tab the role may not read) is recorded too
      if (state === 'page') entry.innerDenied = await root.getByTestId('no-permission').count();
      if (state === 'page' && act) await act(page).catch((e) => { entry.actError = String(e.message).slice(0, 200); });
      const scope = state === 'page' ? root : page.locator('main');
      entry.controls = await scope.locator('button:visible, a:visible').evaluateAll((ns) => ns.map((n) => `${n.tagName === 'A' ? 'link' : 'button'}:${(n.getAttribute('aria-label') || n.textContent || '').trim().slice(0, 50)}${n.dataset.testid ? `#${n.dataset.testid}` : ''}`));
      entry.small = await scope.locator('button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]), textarea:visible, summary:visible').evaluateAll((ns) => ns.filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && Math.min(b.width, b.height) < 44; }).map((n) => `${n.tagName.toLowerCase()}:${(n.getAttribute('aria-label') || n.textContent || n.getAttribute('name') || '').trim().slice(0, 40)} ${Math.round(n.getBoundingClientRect().width)}x${Math.round(n.getBoundingClientRect().height)}`));
      entry.overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (state === 'page') { await loadAxe(page); entry.axe = await axeScan(root); }
      if (role === roles[0]) await page.screenshot({ path: `${OUT}/${size}-${name}.png`, fullPage: true });
      entry.url = page.url().replace(/^https?:\/\/[^/]+/, '');
      entry.errors = errors;
      report[`${p} ${name} ${role}`] = entry;
      await context.close();
    }
  }
  writeFileSync(`${OUT}/probe-${size}.json`, JSON.stringify(report, null, 1));
  expect(Object.keys(report).length).toBeGreaterThan(0);
});
