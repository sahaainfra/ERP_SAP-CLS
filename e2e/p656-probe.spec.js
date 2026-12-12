// Parts 23.05–23.06 (briefs P656–P660): the probe of the receivables, collection, bank reconciliation, imprest and cash position routes.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { open, watch } from './hse-helpers.js';
import { arWorld, userOf } from './ar-fixture.js';

// P656–P660 probe: each receivables, collections, bank reconciliation, imprest and cash position route at this size, for the roles that hold it and
// one that does not. It records what the role sees (the page, a refusal or an error), the controls it is offered, the sideways scroll, controls under
// 44 px and the axe violations, and takes the screenshot of the acceptance role. A route may open a step or tab first. Run on the original code
// (P656_OUT=audit-reports/p656-p660/baseline) and after the change (…/result).
const OUT = process.env.P656_OUT ?? 'test-results/p656-probe';
const ROUTES = [
  ['P656', 'receivables', () => '/finance/receivables', ['ACCMGR', 'CFO', 'FINEX', 'DIR', 'PM', 'QS'], 'ar-receivables'],
  ['P656', 'receipts', () => '/finance/receivables?tab=receipts', ['ACCMGR'], 'ar-receivables'],
  ['P656', 'receivable', (w) => `/finance/receivables?id=${w.inv[1]}`, ['FINEX', 'ACCMGR', 'CFO'], 'ar-invoice'],
  ['P656', 'receipt', (w) => `/finance/receivables?receipt=${w.receipt.id}`, ['FINEX', 'ACCMGR'], 'ar-receipt'],
  ['P656', 'receipt-new', (w) => `/finance/receivables?new=receipt&partnerId=${w.client}`, ['FINEX', 'CFO'], 'ar-receipt-form'],
  ['P656', 'income-new', () => '/finance/receivables?new=income', ['FINEX', 'CFO'], 'ar-income-form'],
  ['P656', 'receivables-ageing', () => '/finance/receivables?tab=ageing', ['ACCMGR'], 'ar-receivables'],
  ['P657', 'collections', () => '/finance/collections', ['ACCMGR', 'CFO', 'FINEX', 'PM', 'QS'], 'ar-collections'],
  ['P657', 'collections-statement', () => '/finance/collections?tab=statement', ['ACCMGR'], 'ar-collections'],
  ['P657', 'collections-tds', () => '/finance/collections?tab=tds', ['ACCMGR', 'PM'], 'ar-collections'],
  ['P658', 'bank-reconciliation', () => '/finance/bank-reconciliation', ['FINEX', 'ACCMGR', 'CFO', 'QS'], 'cb-recon'],
  ['P658', 'bank-match', () => '/finance/bank-reconciliation', ['ACCMGR'], 'cb-recon', async (page) => { await page.getByTestId('cb-step-match').click(); await page.getByTestId('cb-match').waitFor(); }],
  ['P658', 'bank-brs', () => '/finance/bank-reconciliation', ['ACCMGR'], 'cb-recon', async (page) => { await page.getByTestId('cb-step-brs').click(); await page.getByTestId('cb-brs').waitFor(); }],
  ['P659', 'imprest', () => '/finance/imprest', ['SACC', 'ACCMGR', 'CFO', 'FINEX', 'QS'], 'cb-imprest'],
  ['P659', 'imprest-vouchers', () => '/finance/imprest', ['SACC'], 'cb-imprest', async (page) => { await page.getByTestId('cb-tab-vouchers').click(); await page.getByTestId('cb-vouchers').waitFor(); }],
  ['P659', 'imprest-voucher', (w) => `/finance/imprest?voucher=${w.voucher.id}`, ['SACC', 'ACCMGR'], 'cb-voucher'],
  ['P659', 'imprest-count', () => '/finance/imprest', ['ACCMGR'], 'cb-imprest', async (page) => { await page.getByTestId('cb-tab-count').click(); await page.getByTestId('cb-count').waitFor(); }],
  ['P660', 'cash-position', () => '/finance/cash-position', ['ACCMGR', 'CFO', 'FINEX', 'QS'], 'cb-position'],
  ['P660', 'contra', (w) => `/finance/cash-position?contra=${w.contra.id}`, ['ACCMGR'], 'cb-contra'],
  ['P660', 'contra-new', () => '/finance/cash-position', ['FINEX'], 'cb-position', async (page) => { await page.getByTestId('cb-position').getByRole('button', { name: /new contra|contra entry/i }).first().click(); await page.getByRole('heading', { name: /contra/i }).last().waitFor(); }],
];
let shared;

test('P656–P660 probe of the five routes', async ({ browser, request }, info) => {
  test.setTimeout(1_800_000);
  shared ??= arWorld(request, `ar${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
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
        page.getByTestId('no-permission').waitFor({ timeout: 20_000 }).then(() => 'denied'),
        page.getByTestId('error-state').waitFor({ timeout: 20_000 }).then(() => 'error'),
      ]).catch(() => 'timeout');
      await page.waitForLoadState('networkidle').catch(() => {});
      const entry = { state };
      if (state === 'page' && act) await act(page).catch((e) => { entry.actError = String(e.message).slice(0, 200); });
      if (state === 'page') {
        entry.controls = await root.locator('button:visible, a:visible').evaluateAll((ns) => ns.map((n) => `${n.tagName === 'A' ? 'link' : 'button'}:${(n.getAttribute('aria-label') || n.textContent || '').trim().slice(0, 50)}${n.dataset.testid ? `#${n.dataset.testid}` : ''}`));
        entry.small = await root.locator('button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]), textarea:visible, summary:visible').evaluateAll((ns) => ns.filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && Math.min(b.width, b.height) < 44; }).map((n) => `${n.tagName.toLowerCase()}:${(n.getAttribute('aria-label') || n.textContent || n.getAttribute('name') || '').trim().slice(0, 40)} ${Math.round(n.getBoundingClientRect().width)}x${Math.round(n.getBoundingClientRect().height)}`));
        entry.overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        await loadAxe(page);
        entry.axe = await axeScan(root);
        if (role === roles[0]) await page.screenshot({ path: `${OUT}/${size}-${name}.png`, fullPage: true });
      }
      entry.errors = errors;
      report[`${p} ${name} ${role}`] = entry;
      await context.close();
    }
  }
  writeFileSync(`${OUT}/probe-${size}.json`, JSON.stringify(report, null, 1));
  expect(Object.keys(report).length).toBeGreaterThan(0);
});
