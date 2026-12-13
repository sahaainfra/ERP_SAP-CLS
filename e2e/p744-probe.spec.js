// Parts 29.07–29.08 (briefs P744–P746): the probe of retention & archival, help & support and the support desk.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { open, watch } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { azWorld } from './az-fixture.js';

// P744–P746 probe: the three routes at this size, for the roles that hold them and the ones that do not. It records what the role sees (the
// page, a refusal, a missing record or an error), the controls it is offered, whether the menu carries the routes, the sideways scroll,
// controls under 44 px and the axe violations, and takes the screenshot of the first role. A route may run a step first (press a button,
// fill a field). Run before the change (P744_OUT=audit-reports/p744-p746/baseline) and after it (…/result).
const OUT = process.env.P744_OUT ?? 'test-results/p744-probe';
const settle = (page) => page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
const steps = (...fns) => async (page, w) => { for (const f of fns) await f(page, w); };
// by role and name, so the same step runs on the original page (few test ids) and the changed one
const press = (name, within) => async (page) => { const scope = within ? page.locator(within).first() : page.locator('main'); const b = scope.getByRole('button', { name }).first(); if (await b.isEnabled()) { await b.click(); } else { await b.click({ force: true, timeout: 3_000 }).catch(() => {}); } await settle(page); };
const type = (label, value) => async (page) => { await page.locator('main').getByLabel(label).first().fill(value); };
const enter = (label, value) => async (page) => { const f = page.locator('main').getByLabel(label).first(); await f.fill(value); await f.press('Enter'); await settle(page); };
const summary = (name) => async (page) => { await page.locator('main summary').filter({ hasText: name }).first().click(); };
const A = '/admin/archive'; const S = '/admin/support';
const ROUTES = [
  ['P744', 'archive', () => A, ['SYSADM', 'ITADM', 'AUD', 'DIR', 'CFO', 'HRMGR', 'SE', 'X-CLI'], 'arc-page', null, true],
  ['P744', 'policy-empty', () => A, ['SYSADM'], 'arc-page', press(/^Save policy$/, '[data-class="fin.journal"]')],
  ['P744', 'jobs', () => `${A}?tab=jobs`, ['SYSADM'], 'arc-page', null],
  ['P744', 'jobs-preview', () => `${A}?tab=jobs`, ['SYSADM'], 'arc-page', press(/^Preview/)],
  ['P744', 'jobs-send-empty', () => `${A}?tab=jobs`, ['SYSADM'], 'arc-page', steps(press(/^Preview/), press(/^Send for approval$/))],
  ['P744', 'jobs-approve', () => `${A}?tab=jobs`, ['AUD'], 'arc-page', null],
  ['P744', 'jobs-reject-empty', () => `${A}?tab=jobs`, ['AUD'], 'arc-page', press(/^Reject$/)],
  ['P744', 'holds', () => `${A}?tab=holds`, ['AUD'], 'arc-page', null],
  ['P744', 'holds-empty', () => `${A}?tab=holds`, ['AUD'], 'arc-page', press(/^Place (a legal )?hold$/, 'main form')],
  ['P744', 'holds-release-empty', () => `${A}?tab=holds`, ['AUD'], 'arc-page', press(/^Release$/)],
  ['P744', 'records', () => `${A}?tab=records`, ['ITADM'], 'arc-page', null],
  ['P744', 'records-none', () => `${A}?tab=records&q=NOPE`, ['ITADM'], 'arc-page', null],
  ['P744', 'record', (w) => `${A}?tab=records&record=${w.records[0].id}`, ['ITADM', 'AUD'], 'arc-page', null],
  ['P744', 'record-missing', () => `${A}?tab=records&record=99999999`, ['ITADM'], 'arc-page', null],
  ['P744', 'disposal', () => `${A}?tab=disposal`, ['AUD'], 'arc-page', null],
  ['P744', 'disposal-propose-empty', () => `${A}?tab=disposal`, ['AUD'], 'arc-page', press(/^Propose disposal$/)],
  ['P744', 'disposal-erase-empty', () => `${A}?tab=disposal`, ['AUD'], 'arc-page', press(/^Check and send$/)],
  ['P744', 'disposal-decide', () => `${A}?tab=disposal`, ['DIR'], 'arc-page', null],
  ['P744', 'disposal-reject-empty', () => `${A}?tab=disposal`, ['DIR'], 'arc-page', press(/^Reject$/)],
  ['P745', 'help', () => '/help', ['SE', 'HRMGR', 'ITADM', 'PM', 'FINEX', 'AUD', 'X-CLI'], 'hd-page', null, true],
  ['P745', 'raise-next-empty', () => '/help', ['SE'], 'hd-page', press(/^Next$/)],
  ['P745', 'raise-step2-empty', () => '/help', ['SE'], 'hd-page', steps(type('In one line', 'Approvals card is empty'), press(/^Next$/), press(/^Next$/))],
  ['P745', 'raise-from-page', () => '/help?from=%2Fsite%2Fdprs%2F12&title=Daily%20progress', ['SE'], 'hd-page', null],
  ['P745', 'mine', () => '/help?tab=mine', ['SE'], 'hd-page', null],
  ['P745', 'mine-ticket', (w) => `/help?tab=mine&ticket=${w.t1.id}`, ['SE'], 'hd-page', null],
  ['P745', 'mine-reply-empty', (w) => `/help?tab=mine&ticket=${w.t1.id}`, ['SE'], 'hd-page', press(/^Send$/, '[data-testid="hd-ticket"]')],
  ['P745', 'mine-rate', (w) => `/help?tab=mine&ticket=${w.t3.id}`, ['SE'], 'hd-page', null],
  ['P745', 'mine-rate-empty', (w) => `/help?tab=mine&ticket=${w.t3.id}`, ['SE'], 'hd-page', press(/^Send rating$/)],
  ['P745', 'ticket-missing', () => '/help?tab=mine&ticket=99999999', ['SE'], 'hd-page', null],
  ['P745', 'kb', () => '/help?tab=kb', ['SE'], 'hd-page', null],
  ['P745', 'kb-none', () => '/help?tab=kb', ['SE'], 'hd-page', enter('Search the knowledge base', 'zzzzqq')],
  ['P745', 'article', (w) => `/help?tab=kb&article=${w.article}`, ['SE'], 'hd-page', null],
  ['P745', 'article-missing', () => '/help?tab=kb&article=99999999', ['SE'], 'hd-page', null],
  ['P745', 'guide', () => '/help?tab=guide&role=SE&task=dpr', ['SE'], 'hd-page', null],
  ['P745', 'releases', () => '/help?tab=releases', ['SE'], 'hd-page', null],
  ['P746', 'support', () => S, ['ITADM', 'SYSADM', 'AUD', 'DIR', 'SE', 'HRMGR', 'X-CLI'], 'sd-page', null, true],
  ['P746', 'queue-breached', () => `${S}?breached=1`, ['ITADM'], 'sd-page', null],
  ['P746', 'queue-assigned', () => `${S}?scope=assigned`, ['ITADM#2'], 'sd-page', null],
  ['P746', 'queue-ticket', (w) => `${S}?ticket=${w.t1.id}`, ['ITADM'], 'sd-page', null],
  ['P746', 'queue-resolve-empty', (w) => `${S}?ticket=${w.t1.id}`, ['ITADM'], 'sd-page', press(/^Resolve$/, '[data-testid="hd-ticket"]')],
  ['P746', 'queue-correction-empty', (w) => `${S}?ticket=${w.t1.id}`, ['ITADM'], 'sd-page', steps(summary(/^Request a data correction$/), press(/^Send for approval$/))],
  ['P746', 'queue-missing', () => `${S}?ticket=99999999`, ['ITADM'], 'sd-page', null],
  ['P746', 'corrections', () => `${S}?tab=corrections`, ['ITADM'], 'sd-page', null],
  ['P746', 'articles', () => `${S}?tab=articles`, ['ITADM'], 'sd-page', null],
  ['P746', 'articles-save-empty', () => `${S}?tab=articles`, ['ITADM'], 'sd-page', press(/^Save( article)?$/)],
  ['P746', 'dashboard', () => `${S}?tab=dashboard`, ['ITADM', 'SYSADM'], 'sd-page', null],
];
const HREFS = ['/admin/archive', '/help', '/admin/support'];
let shared;

test('P744–P746 probe of the three routes', async ({ browser, request }, info) => {
  test.setTimeout(3_000_000);
  shared ??= azWorld(request, `zp${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
  const w = await shared;
  const size = info.project.name;
  mkdirSync(OUT, { recursive: true });
  const report = {};
  for (const [p, name, at, roles, testid, act, withMenu] of ROUTES) {
    for (const role of roles) {
      const { page, context } = await open(browser, info, w.c, role.split('#')[0], w.u(role), at(w));
      page.setDefaultTimeout(20_000); const errors = watch(page);
      const root = page.getByTestId(testid);
      const state = await Promise.race([
        root.waitFor({ timeout: 20_000 }).then(() => 'page'),
        page.getByTestId('no-permission').waitFor({ timeout: 20_000 }).then(() => 'denied'),
        page.getByTestId('error-state').waitFor({ timeout: 20_000 }).then(() => 'error'),
      ]).catch(() => 'timeout');
      await settle(page);
      const entry = { state: state === 'page' && await page.getByTestId('no-permission').count() ? 'denied' : state };
      if (entry.state === 'page') entry.innerDenied = await root.getByTestId('no-permission').count();
      if (entry.state === 'page' && act) await act(page, w).catch((e) => { entry.actError = String(e.message).slice(0, 200); });
      const kept = entry.state === 'page' && (await root.count()) > 0;
      if (kept) { entry.innerError = await root.getByTestId('error-state').count(); entry.missing = await root.locator('[data-testid="ai-missing"], [data-testid="adm-missing"]').count(); entry.empty = await root.getByTestId('empty-state').count(); }
      const scope = kept ? root : page.locator('main');
      entry.text = (await scope.innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 600);
      entry.controls = await scope.locator('button:visible, a:visible').evaluateAll((ns) => ns.map((n) => `${n.tagName === 'A' ? 'link' : 'button'}:${(n.getAttribute('aria-label') || n.textContent || '').trim().slice(0, 50)}${n.dataset.testid ? `#${n.dataset.testid}` : ''}${n.disabled ? ' (disabled)' : ''}`));
      entry.small = await scope.locator('button:visible, a:visible, select:visible, input:visible:not([type=checkbox]):not([type=radio]), textarea:visible, summary:visible').evaluateAll((ns) => ns.filter((n) => !n.classList.contains('sr-only')).filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && Math.min(b.width, b.height) < 44; }).map((n) => `${n.tagName.toLowerCase()}:${(n.getAttribute('aria-label') || n.textContent || n.getAttribute('name') || '').trim().slice(0, 40)} ${Math.round(n.getBoundingClientRect().width)}x${Math.round(n.getBoundingClientRect().height)}`));
      entry.alerts = await page.locator('[role=alert]:visible').evaluateAll((ns) => ns.map((n) => n.textContent.trim().slice(0, 160)));
      entry.status = await page.locator('[role=status]:visible').evaluateAll((ns) => ns.map((n) => n.textContent.trim().slice(0, 160)));
      entry.focused = await page.evaluate(() => { const a = document.activeElement; return a && a !== document.body ? `${a.tagName.toLowerCase()}${a.dataset?.testid ? `#${a.dataset.testid}` : ''}` : null; });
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
