// Parts 28.02 and 29.01–29.03 (briefs P737–P740): the probe of the assistant, the control center, the connectors and the API platform.
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { open, watch } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { axWorld } from './ax-fixture.js';

// P737–P740 probe: the four routes at this size, for the roles that hold them and the ones that do not. It records what the role sees (the page,
// a refusal, a missing record or an error), the controls it is offered, whether the menu carries the routes, the sideways scroll, controls under
// 44 px and the axe violations, and takes the screenshot of the first role. A route may run a step first (press a button, fill a field).
// Run before the change (P737_OUT=audit-reports/p737-p740/baseline) and after it (…/result).
const OUT = process.env.P737_OUT ?? 'test-results/p737-probe';
const settle = (page) => page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
const steps = (...fns) => async (page, w) => { for (const f of fns) await f(page, w); };
// by role and name, so the same step runs on the original page (few test ids) and the changed one
const press = (name, within) => async (page) => { const scope = within ? page.locator(within) : page.locator('main'); const b = scope.getByRole('button', { name }).first(); if (await b.isEnabled()) { await b.click(); } else { await b.click({ force: true, timeout: 3_000 }).catch(() => {}); } await settle(page); };
const tab = (name) => async (page) => { await page.locator('main').getByRole('tab', { name }).first().click(); await settle(page); };
const type = (label, value) => async (page) => { await page.locator('main').getByLabel(label).first().fill(value); };
const ROUTES = [
  ['P737', 'assistant', () => '/ai/assistant', ['DIR', 'SE', 'PM', 'AUD', 'X-CLI'], 'ai-assistant-page', null, true],
  ['P737', 'assistant-ask', (w) => `/ai/assistant?projectId=${w.project}`, ['DIR'], 'ai-assistant-page', steps(type(/Your question/, 'What is the status of the projects?'), press(/^Ask$/, 'form'))],
  ['P737', 'assistant-ask-empty', () => '/ai/assistant', ['DIR'], 'ai-assistant-page', press(/^Ask$/, 'form')],
  ['P737', 'assistant-copilots', () => '/ai/assistant', ['DIR'], 'ai-assistant-page', tab(/^Copilots$/)],
  ['P737', 'assistant-draft-empty', () => '/ai/assistant', ['SE'], 'ai-assistant-page', steps(tab(/^Draft$/), press(/^Write the draft$/))],
  ['P737', 'assistant-draft', (w) => `/ai/assistant?projectId=${w.project}`, ['SE'], 'ai-assistant-page', steps(tab(/^Draft$/), type(/Brief/, 'Ask the consultant to approve the revised shop drawing by Friday.'), press(/^Write the draft$/))],
  ['P738', 'control', () => '/admin/control', ['ITADM', 'SYSADM', 'DIR', 'CFO', 'AUD', 'PM', 'FINEX'], 'adm-page', null, true],
  ['P738', 'control-approvals', () => '/admin/control?tab=approvals', ['ITADM', 'AUD'], 'adm-page', null],
  ['P738', 'control-return-empty', () => '/admin/control?tab=approvals', ['ITADM'], 'adm-page', press(/^Return$/)],
  ['P738', 'control-approvals-nodata', () => '/admin/control?tab=approvals&status=RETURNED', ['ITADM'], 'adm-page', null],
  ['P738', 'control-change', () => '/admin/control?tab=change', ['SYSADM'], 'adm-page', null],
  ['P738', 'control-change-empty', () => '/admin/control?tab=change', ['SYSADM'], 'adm-page', press(/^Send for approval$/)],
  ['P738', 'control-emergency', () => '/admin/control?tab=emergency', ['ITADM', 'AUD'], 'adm-page', null],
  ['P738', 'control-emergency-empty', () => '/admin/control?tab=emergency', ['ITADM'], 'adm-page', press(/^Make the company read-only$/)],
  ['P738', 'control-snapshots', () => '/admin/control?tab=snapshots', ['SYSADM'], 'adm-page', null],
  ['P738', 'control-onboarding', () => '/admin/control?tab=onboarding', ['SYSADM'], 'adm-page', null],
  ['P738', 'control-pages', () => '/admin/control?tab=pages', ['AUD'], 'adm-page', null],
  ['P739', 'connectors', () => '/admin/connectors', ['ITADM', 'ACCMGR', 'CFO', 'HRMGR', 'AUD', 'FINEX', 'PLANTMGR', 'SYSADM', 'PM'], 'con-page', null, true],
  ['P739', 'connectors-penny-empty', () => '/admin/connectors', ['ACCMGR'], 'con-page', null],
  ['P739', 'mappings', () => '/admin/connectors?tab=mappings', ['ACCMGR', 'ITADM', 'AUD'], 'con-page', null],
  ['P739', 'mapping-reject-empty', () => '/admin/connectors?tab=mappings', ['ACCMGR'], 'con-page', press(/^Reject$/)],
  ['P739', 'mapping-propose-empty', () => '/admin/connectors?tab=mappings', ['ITADM'], 'con-page', press(/^Send for approval$/)],
  ['P739', 'runs', () => '/admin/connectors?tab=runs', ['ITADM', 'AUD'], 'con-page', null],
  ['P739', 'runs-failed', () => '/admin/connectors?tab=runs&status=FAILED', ['ITADM'], 'con-page', null],
  ['P739', 'runs-nodata', () => '/admin/connectors?tab=runs&status=RUNNING', ['ITADM'], 'con-page', null],
  ['P739', 'runs-export', () => '/admin/connectors?tab=runs', ['AUD'], 'con-page', press(/^Export CSV$/)],
  ['P740', 'api', () => '/admin/api', ['ITADM', 'SYSADM', 'DIR', 'AUD', 'CFO', 'PM'], 'dev-page', null, true],
  ['P740', 'api-create-empty', () => '/admin/api', ['ITADM'], 'dev-page', press(/^Create client$/)],
  ['P740', 'api-rotate-empty', () => '/admin/api', ['ITADM'], 'dev-page', press(/^Rotate secret$/)],
  ['P740', 'api-reject-empty', () => '/admin/api', ['DIR'], 'dev-page', press(/^Reject$/)],
  ['P740', 'webhooks', () => '/admin/api?tab=webhooks', ['ITADM', 'AUD'], 'dev-page', null],
  ['P740', 'webhooks-new-empty', () => '/admin/api?tab=webhooks', ['ITADM'], 'dev-page', press(/^Subscribe$/)],
  ['P740', 'webhooks-dead', () => '/admin/api?tab=webhooks&status=DEAD', ['ITADM'], 'dev-page', null],
  ['P740', 'webhooks-export', () => '/admin/api?tab=webhooks', ['AUD'], 'dev-page', press(/^Export CSV$/)],
  ['P740', 'portal', () => '/admin/api?tab=portal', ['AUD'], 'dev-page', null],
  ['P740', 'portal-try-empty', () => '/admin/api?tab=portal', ['ITADM'], 'dev-page', press(/^Send$/, '[data-testid="dev-try"]')],
  ['P740', 'usage', () => '/admin/api?tab=usage', ['AUD'], 'dev-page', null],
];
const HREFS = ['/ai/assistant', '/admin/control', '/admin/connectors', '/admin/api'];
let shared;

test('P737–P740 probe of the four routes', async ({ browser, request }, info) => {
  test.setTimeout(3_000_000);
  shared ??= (async () => {
    const w = await axWorld(request, `xp${info.project.name[0]}${Date.now().toString(36).slice(-4)}`);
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
