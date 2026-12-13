// Parts 29.04–29.06 (briefs P741–P743): the probe of the template packs and bulk entry, the migration cockpit and backup & DR.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { open, watch } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { ayWorld } from './ay-fixture.js';

// P741–P743 probe: the three routes at this size, for the roles that hold them and the ones that do not. It records what the role sees (the page,
// a refusal, a missing record or an error), the controls it is offered, whether the menu carries the routes, the sideways scroll, controls under
// 44 px and the axe violations, and takes the screenshot of the first role. A route may run a step first (press a button, fill a field).
// Run before the change (P741_OUT=audit-reports/p741-p743/baseline) and after it (…/result).
const OUT = process.env.P741_OUT ?? 'test-results/p741-probe';
const settle = (page) => page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
const steps = (...fns) => async (page, w) => { for (const f of fns) await f(page, w); };
// by role and name, so the same step runs on the original page (few test ids) and the changed one
const press = (name, within) => async (page) => { const scope = within ? page.locator(within) : page.locator('main'); const b = scope.getByRole('button', { name }).first(); if (await b.isEnabled()) { await b.click(); } else { await b.click({ force: true, timeout: 3_000 }).catch(() => {}); } await settle(page); };
const summary = (name) => async (page) => { await page.locator('main summary').filter({ hasText: name }).first().click(); };
const pause = (ms) => async (page) => { await page.waitForTimeout(ms); await settle(page); };
const M = '/admin/data-migration';
const ROUTES = [
  ['P741', 'bulk', () => '/admin/bulk', ['ITADM', 'HRMGR', 'SE', 'AUD', 'DIR', 'FINEX', 'X-CLI'], 'bk-page', null, true],
  ['P741', 'bulk-publish-empty', () => '/admin/bulk', ['ITADM'], 'bk-page', steps(summary(/^Publish a new version$/), press(/^Publish version$/))],
  ['P741', 'workspace-pick', () => '/admin/bulk?tab=workspace', ['HRMGR'], 'bk-page', null],
  ['P741', 'workspace', () => '/admin/bulk?tab=workspace&template=ORG_DESIGNATION&pack=masters', ['HRMGR'], 'bk-page', null],
  ['P741', 'workspace-save-empty', () => '/admin/bulk?tab=workspace&template=ORG_DESIGNATION&pack=masters', ['HRMGR'], 'bk-page', press(/^Save draft$/)],
  ['P741', 'workspace-draft', (w) => `/admin/bulk?tab=workspace&batch=${w.draft}&template=ORG_DESIGNATION`, ['HRMGR'], 'bk-page', pause(1500)],
  ['P741', 'workspace-submit-empty', (w) => `/admin/bulk?tab=workspace&batch=${w.draft}&template=ORG_DESIGNATION`, ['HRMGR'], 'bk-page', steps(pause(1500), press(/^Submit for approval$/))],
  ['P741', 'workspace-refused', () => '/admin/bulk?tab=workspace&template=ORG_DESIGNATION&pack=masters', ['SE'], 'bk-page', null],
  ['P741', 'batch-missing', () => '/admin/bulk?tab=workspace&batch=999999', ['HRMGR'], 'bk-page', null],
  ['P741', 'batches', () => '/admin/bulk?tab=batches', ['HRMGR'], 'bk-page', null],
  ['P741', 'batches-approve', () => '/admin/bulk?tab=batches&scope=approve', ['HRMGR#2'], 'bk-page', null],
  ['P741', 'batches-return-empty', () => '/admin/bulk?tab=batches&scope=approve', ['HRMGR#2'], 'bk-page', press(/^Return$/)],
  ['P741', 'batches-all', () => '/admin/bulk?tab=batches&scope=all', ['AUD'], 'bk-page', null],
  ['P741', 'batches-nodata', () => '/admin/bulk?tab=batches&status=IMPORTED', ['HRMGR'], 'bk-page', null],
  ['P742', 'migration', () => M, ['ITADM', 'HRMGR', 'AUD', 'DIR', 'CFO', 'FINEX', 'SE', 'PM', 'X-CLI'], 'mig-page', null, true],
  ['P742', 'migration-object', (w) => `${M}?object=${w.desig}`, ['ITADM', 'AUD'], 'mig-page', null],
  ['P742', 'migration-signoff', (w) => `${M}?object=${w.desig}`, ['HRMGR#2'], 'mig-page', null],
  ['P742', 'migration-return-empty', (w) => `${M}?object=${w.desig}`, ['HRMGR#2'], 'mig-page', press(/^Return$/)],
  ['P742', 'migration-run', (w) => `${M}?object=${w.tb}`, ['FINEX'], 'mig-page', null],
  ['P742', 'migration-run-empty', (w) => `${M}?object=${w.tb}`, ['FINEX'], 'mig-page', press(/^Run trial load$/)],
  ['P742', 'migration-plan-empty', () => M, ['ITADM'], 'mig-page', steps(summary(/^Plan an object$/), press(/^Add to the plan$/))],
  ['P742', 'migration-cutover-empty', () => M, ['ITADM'], 'mig-page', press(/^Plan the cut-over$/)],
  ['P742', 'migration-missing', () => `${M}?object=NOPE-1`, ['ITADM'], 'mig-page', null],
  ['P743', 'backups', () => '/admin/backups', ['ITADM', 'SYSADM', 'DIR', 'CFO', 'AUD', 'HRMGR', 'PM', 'X-CLI'], 'bkp-page', null, true],
  ['P743', 'backups-list', () => '/admin/backups?tab=backups', ['ITADM'], 'bkp-page', null],
  ['P743', 'backups-snapshots', () => '/admin/backups?tab=backups&type=SNAPSHOT', ['ITADM'], 'bkp-page', null],
  ['P743', 'tests', () => '/admin/backups?tab=tests', ['AUD'], 'bkp-page', null],
  ['P743', 'tests-drills', () => '/admin/backups?tab=tests&kind=DRILL', ['AUD'], 'bkp-page', null],
  ['P743', 'restores', () => '/admin/backups?tab=restores', ['ITADM'], 'bkp-page', null],
  ['P743', 'restores-empty', () => '/admin/backups?tab=restores', ['ITADM'], 'bkp-page', press(/^Send for approval$/)],
  ['P743', 'restores-decide', () => '/admin/backups?tab=restores', ['ITADM#2', 'DIR'], 'bkp-page', null],
  ['P743', 'restores-reject-empty', () => '/admin/backups?tab=restores', ['ITADM#2'], 'bkp-page', press(/^Reject$/)],
];
const HREFS = ['/admin/bulk', '/admin/data-migration', '/admin/backups'];
let shared;

test('P741–P743 probe of the three routes', async ({ browser, request }, info) => {
  test.setTimeout(3_000_000);
  shared ??= (async () => {
    const w = await ayWorld(request, `yp${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
    return w;
  })();
  const w = await shared;
  const size = info.project.name;
  mkdirSync(OUT, { recursive: true });
  const report = {};
  for (const [p, name, at, roles, testid, act, withMenu] of ROUTES) {
    for (const role of roles) {
      const { page, context } = await open(browser, info, w.c, role.split('#')[0], w.u(role), at(w));
      page.setDefaultTimeout(20_000); const errors = watch(page);
      const root = testid.includes('[') || testid.includes(':') ? page.locator(testid).first() : page.getByTestId(testid);
      const state = await Promise.race([
        root.waitFor({ timeout: 20_000 }).then(() => 'page'),
        page.getByTestId('no-permission').waitFor({ timeout: 20_000 }).then(() => 'denied'),
        page.getByTestId('error-state').waitFor({ timeout: 20_000 }).then(() => 'error'),
        page.locator('[data-testid="ai-missing"], [data-testid="adm-missing"]').first().waitFor({ timeout: 20_000 }).then(() => 'missing'),
      ]).catch(() => 'timeout');
      await settle(page);
      // a page without its own test id (the main region) answers first: a refusal inside it is a refusal
      const entry = { state: state === 'page' && await page.getByTestId('no-permission').count() ? 'denied' : state };
      if (entry.state === 'page') entry.innerDenied = await root.getByTestId('no-permission').count();
      if (entry.state === 'page' && act) await act(page, w).catch((e) => { entry.actError = String(e.message).slice(0, 200); });
      const kept = entry.state === 'page' && (await root.count()) > 0;
      if (entry.state === 'page' && !kept) entry.replaced = (await page.getByTestId('error-state').count()) ? 'error' : (await page.getByTestId('no-permission').count()) ? 'denied' : 'gone';
      if (kept) { entry.innerError = await root.getByTestId('error-state').count(); entry.missing = await root.locator('[data-testid="ai-missing"], [data-testid="adm-missing"]').count(); entry.empty = await root.getByTestId('empty-state').count(); }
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
