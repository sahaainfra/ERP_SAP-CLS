// Parts 23.02–23.03 (briefs P646–P650): the probe of the posting engine and AP bill routes.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { open, watch } from './hse-helpers.js';
import { peWorld, userOf } from './pe-fixture.js';

// P646–P650 probe: each posting engine and AP bills route at this size, for the roles that hold it and one that does not. It records what the role sees
// (the page, a refusal or an error), the controls it is offered, the sideways scroll, controls under 44 px and the axe violations, and takes the
// screenshot of the acceptance role. Run on the original code (P646_OUT=audit-reports/p646-p650/baseline) and after the change (…/result).
const OUT = process.env.P646_OUT ?? 'test-results/p646-probe';
const ROUTES = [
  ['P646', 'posting-rules', () => '/finance/posting-rules', ['ACCMGR', 'CFO', 'FINEX', 'AUD', 'QS'], 'pe-rules'],
  ['P646', 'posting-rule', (w) => `/finance/posting-rules?id=${w.grnRule.id}`, ['ACCMGR', 'CFO'], 'pe-rule'],
  ['P647', 'failed-postings', () => '/finance/failed-postings', ['ACCMGR', 'CFO', 'FINEX', 'QS'], 'pe-failed'],
  ['P647', 'failed-posting', (w) => `/finance/failed-postings?id=${w.failed[0].id}`, ['ACCMGR', 'CFO'], 'pe-posting'],
  ['P648', 'posting-replay', () => '/finance/posting-replay', ['ACCMGR', 'CFO', 'ITADM', 'FINEX'], 'pe-replay'],
  ['P648', 'replay-run', (w) => `/finance/posting-replay?id=${w.run2.id}`, ['ACCMGR', 'CFO'], 'pe-run'],
  ['P649', 'reconciliation', () => '/finance/reconciliation?asOf=2026-05-31', ['ACCMGR', 'CFO', 'FINEX', 'QS'], 'pe-recon'],
  ['P650', 'ap-bills', () => '/finance/ap-bills', ['ACCMGR', 'CFO', 'FINEX', 'DIR', 'QS'], 'ap-bills'],
  ['P650', 'ap-bill', (w) => `/finance/ap-bills?id=${w.b1.id}`, ['ACCMGR', 'FINEX', 'DIR'], 'ap-bill'],
  ['P650', 'ap-bill-new', () => '/finance/ap-bills?new=1', ['FINEX', 'CFO'], 'ap-direct-form'],
];
let shared;

test('P646–P650 probe of the five routes', async ({ browser, request }, info) => {
  test.setTimeout(1_800_000);
  shared ??= peWorld(request, `pe${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
  const w = await shared;
  const size = info.project.name;
  mkdirSync(OUT, { recursive: true });
  const report = {};
  for (const [p, name, at, roles, testid] of ROUTES) {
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
