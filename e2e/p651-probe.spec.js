// Parts 23.03–23.04 (briefs P651–P655): the probe of the debit note, payables, payment proposal, payment and bank account routes.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { open, watch } from './hse-helpers.js';
import { pmWorld, userOf } from './pm-fixture.js';

// P651–P655 probe: each debit note, payables, payment and bank account route at this size, for the roles that hold it and one that does not. It
// records what the role sees (the page, a refusal or an error), the controls it is offered, the sideways scroll, controls under 44 px and the axe
// violations, and takes the screenshot of the acceptance role. A route may open a panel first (the bank account form). Run on the original code
// (P651_OUT=audit-reports/p651-p655/baseline) and after the change (…/result).
const OUT = process.env.P651_OUT ?? 'test-results/p651-probe';
const ROUTES = [
  ['P651', 'debit-notes', () => '/finance/debit-notes', ['ACCMGR', 'CFO', 'FINEX', 'DIR', 'QS'], 'ap-notes'],
  ['P651', 'debit-note', (w) => `/finance/debit-notes?id=${w.dn1.id}`, ['ACCMGR', 'FINEX'], 'ap-note'],
  ['P651', 'debit-note-new', () => '/finance/debit-notes?new=1', ['FINEX', 'CFO'], 'ap-note-form'],
  ['P652', 'payables-ledger', (w) => `/finance/payables?tab=ledger&partnerId=${w.deccan}`, ['ACCMGR', 'CFO', 'FINEX', 'DIR', 'QS'], 'ap-payables'],
  ['P652', 'payables-ageing', () => '/finance/payables?tab=ageing', ['ACCMGR'], 'ap-payables'],
  ['P652', 'payables-msme', () => '/finance/payables?tab=msme', ['ACCMGR'], 'ap-payables'],
  ['P652', 'payables-tds', () => '/finance/payables?tab=tds', ['ACCMGR'], 'ap-payables'],
  ['P653', 'payment-proposals', () => '/finance/payment-proposals', ['ACCMGR', 'CFO', 'FINEX', 'DIR', 'QS'], 'pm-proposals'],
  ['P653', 'payment-run', (w) => `/finance/payment-proposals?id=${w.p1.id}`, ['CFO', 'ACCMGR', 'FINEX'], 'pm-run'],
  ['P653', 'payment-proposal-draft', (w) => `/finance/payment-proposals?id=${w.p2.id}`, ['FINEX'], 'pm-run'],
  ['P653', 'payment-proposal-new', () => '/finance/payment-proposals?new=1', ['FINEX', 'CFO'], 'pm-form'],
  ['P654', 'payments', () => '/finance/payments', ['ACCMGR', 'CFO', 'FINEX', 'DIR', 'QS'], 'pm-payments'],
  ['P654', 'payment', (w) => `/finance/payments?id=${w.pay1.id}`, ['FINEX', 'CFO'], 'pm-payment-page'],
  ['P654', 'cheque-register', () => '/finance/payments?tab=cheques', ['ACCMGR'], 'pm-payments'],
  ['P655', 'bank-accounts', () => '/finance/bank-accounts', ['CFO', 'ACCMGR', 'FINEX', 'QS'], 'pm-banks'],
  ['P655', 'bank-account-form', () => '/finance/bank-accounts', ['CFO'], 'pm-banks', async (page) => { await page.getByTestId('pm-banks').getByRole('button', { name: /new bank account/i }).click(); await page.getByTestId('pm-bank-form').waitFor(); }],
];
let shared;

test('P651–P655 probe of the five routes', async ({ browser, request }, info) => {
  test.setTimeout(1_800_000);
  shared ??= pmWorld(request, `pm${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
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
