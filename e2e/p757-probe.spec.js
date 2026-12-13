// Parts 02.01 and 03.05 (briefs P757–P758): the probe of the shell's entry (`/`, `Shell` in App.jsx) and the sign-in gate (`LoginPage`),
// on the sign-in server (AUTH_MODE=iam, port 3101, scripts/e2e_iam_server.mjs, a fresh database for each run).
import { mkdirSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test, expect } from '@playwright/test';
import { counterAt, totpAt } from '../src/server/platform/identity/totp.js';
import { PASSWORD } from './iam-fixture-password.js';
import { axeScan, loadAxe } from './cls-page-helpers.js';

// P757–P758 probe: each entry at this size, from a fresh browser. It records where the person ends up (the address, the sign-in step or the
// page), the sign-in screen's messages, the controls it offers, controls under 44 px, the focus, the sideways scroll, axe and the console.
// Run before the change (P757_OUT=audit-reports/p757-p758/baseline) and after it (…/result).
test.use({ baseURL: 'http://localhost:3101' });
const OUT = process.env.P757_OUT ?? 'test-results/p757-probe';
const settle = (page) => page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
const iamDb = () => { const d = new DatabaseSync('data/e2e-iam.sqlite'); d.exec('PRAGMA busy_timeout = 8000;'); return d; };
const sql = (q, ...a) => { const d = iamDb(); try { d.prepare(q).run(...a); } finally { d.close(); } };
const who = (name, info) => `entry-${name}-${info.project.name}-${info.project.name === 'mobile' ? 'm' : 'd'}`;
const fill = async (page, user, password = PASSWORD) => {
  await page.getByLabel(/^Username, email or mobile/).fill(user);
  await page.getByLabel(/^Password/).first().fill(password);
  await page.locator('.login-page button[type=submit]').click();
  await answered(page);
};
// a sign-in is answered when its button is ready again, or the sign-in screen has gone (the server takes its time over a failed one)
const answered = async (page) => {
  await page.waitForFunction(() => !document.querySelector('.login-page button[type=submit]:is([disabled], [aria-disabled=true])'), null, { timeout: 20_000 }).catch(() => {});
  await settle(page);
};
const signedIn = (page) => page.getByTestId('signed-in-as').or(page.locator('#sh-nav')).first().waitFor({ state: 'attached', timeout: 20_000 }).catch(() => {});

// [name, path, steps]: each step gets (page, info) and may record into `entry.notes`
const ENTRIES = [
  ['fresh', '/', []],
  ['empty', '/', [async (page) => { await page.locator('.login-page button[type=submit]').click(); await page.waitForTimeout(300); }]],
  ['wrong', '/', [async (page, info) => fill(page, who('staff', info), 'Wrong-Password-1')]],
  ['disabled', '/', [async (page, info) => fill(page, who('off', info))]],
  ['offline', '/', [async (page, info) => { await page.route('**/api/v1/iam/auth/login', (r) => r.abort('internetdisconnected')); await fill(page, who('staff', info)); }]],
  ['forgot', '/', [async (page) => { await page.getByRole('button', { name: /Forgot/ }).click(); await settle(page); }]],
  ['busy', '/', [async (page, info) => {
    await page.route('**/api/v1/iam/auth/login', async (r) => { await new Promise((res) => { setTimeout(res, 1500); }); await r.continue(); });
    await page.getByLabel(/^Username, email or mobile/).fill(who('staff', info)); await page.getByLabel(/^Password/).first().fill(PASSWORD);
    await page.getByRole('button', { name: /^Sign in$/ }).click(); await page.waitForTimeout(400);
  }], 'busy'],
  ['staff', '/', [async (page, info) => { await fill(page, who('staff', info)); await signedIn(page); }]],
  ['staff-refresh', '/', [async (page, info) => { await fill(page, who('staff', info)); await signedIn(page); await page.reload(); await settle(page); await signedIn(page); }]],
  ['field', '/', [async (page, info) => { await fill(page, who('field', info)); await signedIn(page); }]],
  ['new', '/', [async (page, info) => { await fill(page, who('new', info)); await signedIn(page); }]],
  ['deeplink', '/account/sessions?tab=devices', [async (page, info) => { await fill(page, who('deep', info)); await signedIn(page); }]],
  ['it', '/', [async (page, info) => { await fill(page, who('it', info)); }]],
  ['it-done', '/', [async (page, info) => {
    await fill(page, who('it', info));
    const secret = (await page.getByTestId('totp-secret').textContent({ timeout: 10_000 }).catch(() => '')).trim();
    if (!secret) return;
    await page.getByLabel(/^Code/).first().fill(totpAt(secret, counterAt(Date.now())));
    await page.getByRole('button', { name: /^Verify$/ }).click(); await settle(page);
    await page.getByRole('button', { name: /saved these codes/i }).click(); await settle(page); await signedIn(page);
  }]],
  ['revoked', '/site/dprs', [async (page, info) => {
    await fill(page, who('revoke', info)); await signedIn(page);
    sql("UPDATE iam_users SET roles_json = '[]' WHERE username = ?", who('revoke', info));
    await page.reload(); await settle(page); await signedIn(page);
  }]],
  ['disabled-mid', '/', [async (page, info) => {
    await fill(page, who('mid', info)); await signedIn(page);
    sql("UPDATE iam_users SET status = 'DISABLED' WHERE username = ?", who('mid', info));
    await page.reload(); await settle(page);
  }]],
  ['expired', '/account/profile', [async (page, info) => {
    await fill(page, who('exp', info)); await signedIn(page);
    // the session ends on the server (an administrator's forced sign-out, or its time ran out): every call is 401 and the refresh fails
    await page.route('**/api/v1/**', (r) => (r.request().url().includes('/iam/auth/') && !r.request().url().includes('/auth/refresh') ? r.continue() : r.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: { code: 'UNAUTHENTICATED', message: 'Sign in again.' } }) })));
    await page.evaluate(() => { window.history.pushState(null, '', '/account/sessions'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await page.waitForTimeout(1500); await settle(page);
  }]],
  ['unreachable', '/', [async (page, info) => {
    await fill(page, who('down', info)); await signedIn(page);
    await page.route('**/api/v1/core/session', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'The service is unavailable.' } }) }));
    await page.reload(); await page.getByRole('alert').first().waitFor({ timeout: 20_000 }).catch(() => {}); await settle(page);
  }], false, { serviceWorkers: 'block' }],
  // signed in, a second page opened, then signed out from the account menu: Back must not show the page again
  ['back', '/', [async (page, info) => {
    await fill(page, who('staff', info)); await signedIn(page);
    await page.evaluate(() => { window.history.pushState(null, '', '/account/sessions'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await page.getByRole('heading', { level: 1, name: /Sessions/ }).waitFor({ timeout: 15_000 }).catch(() => {});
    await page.getByRole('button', { name: /^Account menu for/ }).click(); await page.getByRole('menuitem', { name: 'Sign out' }).click();
    await page.locator('.login-page').waitFor({ timeout: 15_000 }).catch(() => {});
    await page.goBack().catch(() => {}); await settle(page);
  }]],
  ['hindi', '/', [async (page) => { await page.getByRole('button', { name: 'हिन्दी' }).click(); }]],
];

test('P757–P758 probe of the shell entry and the sign-in gate', async ({ browser }, info) => {
  test.setTimeout(1_200_000);
  const size = info.project.name;
  mkdirSync(OUT, { recursive: true });
  const report = {};
  for (const [name, path, steps, early, options = {}] of ENTRIES) {
    const context = await browser.newContext({ baseURL: 'http://localhost:3101', viewport: info.project.use.viewport, hasTouch: info.project.use.hasTouch, ...options });
    const page = await context.newPage(); page.setDefaultTimeout(20_000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e.message)));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|socket\.io|WebSocket|net::ERR/.test(m.text())) errors.push(m.text().slice(0, 200)); });
    const entry = { errors };
    await page.goto(path); await settle(page);
    await page.getByRole('heading').first().waitFor({ timeout: 15_000 }).catch(() => {});
    for (const step of steps) await step(page, info).catch((e) => { entry.actError = String(e.message).slice(0, 200); });
    if (!early) await settle(page);
    // a signed-in page is read once its heading is drawn and has settled (the focus is moved to it once it is there)
    if (!early && await page.locator('#sh-nav').count()) { await page.locator('#main h1').first().waitFor({ timeout: 15_000 }).catch(() => {}); await page.waitForTimeout(1000); }
    entry.url = page.url().replace(/^https?:\/\/[^/]+/, '');
    entry.signIn = await page.locator('.login-page').count() > 0;
    entry.signedIn = await page.getByTestId('signed-in-as').count() > 0 || await page.locator('#sh-nav').count() > 0;
    entry.heading = (await page.getByRole('heading', { level: 1 }).first().innerText().catch(() => '')).trim().slice(0, 80);
    entry.text = (await page.locator('main').first().innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 500);
    entry.denied = await page.getByTestId('no-permission').count();
    entry.controls = await page.locator('main button:visible, main a:visible, main input:visible, main select:visible').evaluateAll((ns) => ns.map((n) => `${n.tagName.toLowerCase()}:${(n.getAttribute('aria-label') || n.textContent || n.getAttribute('name') || n.getAttribute('type') || '').trim().slice(0, 40)}${n.disabled ? ' (disabled)' : ''}`));
    entry.small = await page.locator('main :is(button, a, select, input, textarea, summary, label.check):visible').evaluateAll((ns) => ns.filter((n) => !n.classList.contains('sr-only') && !(n.tagName === 'INPUT' && ['checkbox', 'radio'].includes(n.type) && n.closest('label'))).filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && Math.min(b.width, b.height) < 44; }).map((n) => `${n.tagName.toLowerCase()}:${(n.getAttribute('aria-label') || n.textContent || n.getAttribute('name') || '').trim().slice(0, 30)} ${Math.round(n.getBoundingClientRect().width)}x${Math.round(n.getBoundingClientRect().height)}`));
    entry.alerts = await page.locator('[role=alert]:visible').evaluateAll((ns) => ns.map((n) => n.textContent.trim().slice(0, 200)));
    entry.status = await page.locator('[role=status]:visible').evaluateAll((ns) => ns.map((n) => (n.getAttribute('aria-label') || n.textContent).trim().slice(0, 200)));
    entry.focused = await page.evaluate(() => { const a = document.activeElement; return a && a !== document.body ? `${a.tagName.toLowerCase()}${a.getAttribute('name') ? `[name=${a.getAttribute('name')}]` : ''}${a.id ? `#${a.id}` : ''}${a.dataset?.testid ? `@${a.dataset.testid}` : ''}` : null; });
    entry.overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    entry.title = await page.title();
    await loadAxe(page); entry.axe = await axeScan(page.locator('body')).catch((e) => String(e.message).slice(0, 120));
    await page.screenshot({ path: `${OUT}/${size}-${name}.png`, fullPage: true });
    report[name] = entry;
    await context.close();
  }
  writeFileSync(`${OUT}/probe-${size}.json`, JSON.stringify(report, null, 1));
  expect(Object.keys(report).length).toBe(ENTRIES.length);
});
