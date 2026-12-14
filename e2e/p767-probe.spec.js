// Brief P767: the probe of the partner portal's alias `/portal/` (Portal, through main.jsx's entry, W12 / M-PORTAL), on the development-header server (port 3100).
// Everything P766 checked at `/portal` is opened here at `/portal/`: fresh, refresh, Back, the invitation, signing in, the sections, the session's end. The addresses
// next to the alias (`/portal/documents`, `/portal//`, `/PORTAL/` …) are opened too, to see what each shows and that none shows the portal's or the application's content.
// Run before the change (P767_OUT=audit-reports/p767/baseline) and after it (…/result), one size at a time (--workers=1).
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { counterAt, totpAt } from '../src/server/platform/identity/totp.js';
import { PASSWORD, activate, code, endSessions, invite, lapseInvitation, notice, portalOn, revoke, roomInStep, vendorCompany } from './p764-fixture.js';

const OUT = process.env.P767_OUT ?? 'test-results/p767-probe';
const HOME = '/portal/';
const settle = (page) => page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
const down = (r) => r.abort('internetdisconnected');
const mask = (s) => s.replace(/#invite=[A-Za-z0-9_-]+/, '#invite=<token>').replace(/PTL-[0-9a-f]{8,}/g, 'PTL-<account>');

let people = 0;
const account = async (rq, s) => { people += 1; return activate(rq, await invite(rq, s.h, `Alias Person ${people}`)); };
const invited = async (rq, s) => { people += 1; return invite(rq, s.h, `Alias Invitee ${people}`); };
async function signIn(page, acc) {
  await page.locator('#portal-account, input[name=account]').first().fill(acc.account);
  await page.locator('#portal-password, input[name=password]').first().fill(PASSWORD);
  await roomInStep();
  await page.locator('#portal-code, input[name=code]').first().fill(code(acc));
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('heading', { name: 'Ambuja Traders' }).waitFor({ timeout: 15_000 });
}
const at = (path) => async () => ({ path });
const signedIn = (more) => async (rq, s) => { const acc = await account(rq, s); if (more) await more(rq, s, acc); return { path: HOME, acc }; };
const inSection = async (page, label) => { await page.getByRole('button', { name: label, exact: true }).click(); await settle(page); };

// the same addresses on the sign-in server (port 3101), where nobody has a development identity: what a partner meets in production
const SIGNIN = 'http://localhost:3101';
const ON_SIGNIN = [
  ['m-alias', at(`${SIGNIN}/portal/`)],
  ['m-documents', at(`${SIGNIN}/portal/documents`)],
  ['m-double', at(`${SIGNIN}/portal//`)],
];

const ENTRIES = [
  // before signing in
  ['a-fresh', at(HOME)],
  ['a-plain', at('/portal')],
  ['a-query', at('/portal/?from=email')],
  ['a-hash', at('/portal/#documents')],
  ['a-empty', at(HOME), async (page) => { await page.getByRole('button', { name: 'Sign in', exact: true }).click(); await page.waitForTimeout(500); }],
  ['a-unreachable', signedIn(), async (page, m) => { await page.route('**/api/v1/portal/session', down); await page.locator('input[name=account]').fill(m.acc.account); await page.locator('input[name=password]').fill(PASSWORD); await page.locator('input[name=code]').fill(code(m.acc)); await page.getByRole('button', { name: 'Sign in', exact: true }).click(); await page.waitForTimeout(800); }],
  ['a-register', at(HOME), async (page) => { await page.getByRole('button', { name: 'Register as a vendor' }).click(); await settle(page); }],
  ['a-invite', async (rq, s) => { const inv = await invited(rq, s); return { path: `${HOME}#invite=${inv.token}`, inv }; }],
  ['a-invite-done', async (rq, s) => { const inv = await invited(rq, s); return { path: `${HOME}#invite=${inv.token}`, inv }; }, async (page) => {
    await page.getByRole('button', { name: 'Set up account' }).click(); const secret = (await page.locator('code').first().textContent()).trim();
    await page.locator('input[name=password]').fill(PASSWORD); await roomInStep(); await page.locator('input[name=code]').fill(totpAt(secret, counterAt(Date.now()) - 1));
    await page.locator('input[name=terms]').check(); await page.getByRole('button', { name: 'Activate account' }).click(); await settle(page);
  }],
  ['a-invite-expired', async (rq, s) => { const inv = await invited(rq, s); lapseInvitation(inv); return { path: `${HOME}#invite=${inv.token}`, inv }; }, async (page) => { await page.getByRole('button', { name: 'Set up account' }).click(); await settle(page); }],
  ['a-invite-reload', async (rq, s) => { const inv = await invited(rq, s); return { path: `${HOME}#invite=${inv.token}`, inv }; }, async (page) => { await page.reload(); await settle(page); }],
  // signed in at the alias
  ['s-home', signedIn(), async (page, m) => { await signIn(page, m.acc); }],
  ['s-refresh', signedIn(), async (page, m) => { await signIn(page, m.acc); await page.reload(); await settle(page); }],
  ['s-inbox', signedIn((rq, s, acc) => notice(rq, s.h, acc)), async (page, m) => { await signIn(page, m.acc); await inSection(page, 'Inbox'); }],
  ['s-inbox-empty', signedIn(), async (page, m) => { await signIn(page, m.acc); await inSection(page, 'Inbox'); }],
  ['s-documents-empty', signedIn(), async (page, m) => { await signIn(page, m.acc); await inSection(page, 'Documents'); }],
  ['s-request', signedIn(), async (page, m) => { await signIn(page, m.acc); await inSection(page, 'My company'); await page.locator('input[name=subject]').fill('New billing address'); await page.locator('textarea[name=body]').fill('Our billing address moves to Hadapsar, Pune from 1 January.'); await page.getByRole('button', { name: 'Send request' }).click(); await settle(page); }],
  ['s-section-offline', signedIn(), async (page, m) => { await signIn(page, m.acc); await page.route('**/api/v1/portal/documents', down); await page.getByRole('button', { name: 'Documents', exact: true }).click(); await page.waitForTimeout(800); }],
  ['s-session-ended', signedIn(), async (page, m) => { await signIn(page, m.acc); endSessions(m.acc); await page.getByRole('button', { name: 'Inbox', exact: true }).click(); await settle(page); }],
  ['s-revoked', signedIn(), async (page, m, rq, s) => { await signIn(page, m.acc); await revoke(rq, s.h, m.acc); await page.getByRole('button', { name: 'Documents', exact: true }).click(); await settle(page); }],
  ['s-signout', signedIn(), async (page, m) => { await signIn(page, m.acc); await page.getByRole('button', { name: 'Sign out' }).click(); await settle(page); }],
  ['s-back', signedIn(), async (page, m) => { await signIn(page, m.acc); await inSection(page, 'Inbox'); await page.goBack(); await settle(page); }],
  ['s-return', signedIn(), async (page, m) => { await signIn(page, m.acc); await page.goto('/vendor-quote?token=zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz'); await settle(page); await page.goBack(); await settle(page); }],
  // the addresses next to the alias: none is a page of the portal
  ['n-documents', at('/portal/documents')],
  ['n-messages', at('/portal/messages')],
  ['n-requests', at('/portal/profile/requests')],
  ['n-invitation', at('/portal/invitation')],
  ['n-double', at('/portal//')],
  ['n-index', at('/portal/index.html')],
  ['n-upper', at('/PORTAL/')],
  ['n-invite-deep', async (rq, s) => { const inv = await invited(rq, s); return { path: `/portal/documents#invite=${inv.token}`, inv }; }],
];

async function probe(browser, request, info, entries, shared, part = '') {
  const size = info.project.name;
  const report = {};
  for (const [name, make, steps] of entries) {
    const entry = { errors: [], requests: [] };
    const made = await make(request, shared).catch((e) => { entry.makeError = String(e.message).slice(0, 300); return null; });
    if (!made) { report[name] = entry; continue; }
    const context = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: info.project.use.viewport, hasTouch: info.project.use.hasTouch, serviceWorkers: 'block' });
    const page = await context.newPage(); page.setDefaultTimeout(20_000);
    page.on('pageerror', (e) => entry.errors.push(String(e.message)));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|socket\.io|WebSocket|net::ERR/.test(m.text())) entry.errors.push(m.text().slice(0, 200)); });
    page.on('request', (r) => { if (/\/api\/v1\//.test(r.url())) entry.requests.push(`${r.method()} ${r.url().replace(/^https?:\/\/[^/]+\/api\/v1/, '').replace(/\?.*/, '')}${r.headers().authorization ? ' [bearer]' : ''}${r.headers()['x-erp-user'] ? ' [x-erp-user]' : ''}`); });
    await page.goto(made.path); await settle(page);
    await page.getByRole('heading').first().waitFor({ timeout: 15_000 }).catch(() => {});
    await page.waitForTimeout(300);
    entry.landed = mask(page.url().replace(/^https?:\/\/[^/]+/, ''));
    if (steps) await steps(page, made, request, shared).catch((e) => { entry.actError = String(e.message).split('\n')[0].slice(0, 200); });
    await settle(page); await page.waitForTimeout(300);
    entry.url = mask(page.url().replace(/^https?:\/\/[^/]+/, ''));
    entry.title = await page.title();
    entry.heading = (await page.getByRole('heading', { level: 1 }).first().innerText().catch(() => '')).trim().slice(0, 80);
    entry.headings = await page.locator(':is(h1, h2, h3)').evaluateAll((ns) => ns.map((n) => `${n.tagName.toLowerCase()} ${n.textContent.trim().slice(0, 50)}`));
    entry.text = mask((await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 600));
    entry.portal = await page.locator('main.portal-shell').count();
    entry.controls = await page.locator(':is(button, a, input, select, textarea):visible').evaluateAll((ns) => ns.map((n) => `${n.tagName.toLowerCase()}:${(n.getAttribute('aria-label') || n.textContent || n.getAttribute('name') || n.getAttribute('type') || '').trim().slice(0, 40)}`));
    entry.small = await page.locator('main :is(button, a, select, input, textarea, summary):visible').evaluateAll((ns) => ns.filter((n) => !n.classList.contains('sr-only')).filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && Math.min(b.width, b.height) < 44; }).map((n) => `${n.tagName.toLowerCase()}:${(n.getAttribute('aria-label') || n.textContent || n.getAttribute('name') || n.getAttribute('type') || '').trim().slice(0, 30)} ${Math.round(n.getBoundingClientRect().width)}x${Math.round(n.getBoundingClientRect().height)}`));
    entry.alerts = await page.locator('[role=alert]:visible').evaluateAll((ns) => ns.map((n) => n.textContent.trim().slice(0, 240)));
    entry.statusText = await page.locator('[role=status]:visible').evaluateAll((ns) => ns.map((n) => n.textContent.trim().slice(0, 240)));
    entry.bubble = await page.locator('main :is(input, textarea, select)').evaluateAll((ns) => ns.filter((n) => n.validationMessage).length);
    entry.focused = await page.evaluate(() => { const a = document.activeElement; return a && a !== document.body ? `${a.tagName.toLowerCase()}${a.id ? `#${a.id}` : ''} ${(a.textContent || a.getAttribute('aria-label') || a.getAttribute('name') || '').trim().slice(0, 30)}`.trim() : null; });
    entry.stored = await page.evaluate(() => { try { return [...Object.keys(localStorage), ...Object.keys(sessionStorage).map((k) => `session:${k}`)]; } catch { return ['(no storage: not a page of the site)']; } });
    entry.overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await loadAxe(page); entry.axe = await axeScan(page.locator('body')).catch((e) => String(e.message).slice(0, 120));
    await page.screenshot({ path: `${OUT}/${size}-${name}.png`, fullPage: true });
    report[name] = entry;
    await context.close();
  }
  writeFileSync(`${OUT}/probe-${size}${part}.json`, JSON.stringify(report, null, 1));
  expect(Object.keys(report).length).toBe(entries.length);
}

test('P767 probe of the partner portal at its alias /portal/', async ({ browser, request }, info) => {
  test.setTimeout(1_800_000); mkdirSync(OUT, { recursive: true });
  const h = await vendorCompany(request, info, `PA${info.project.name[0].toUpperCase()}`); portalOn(h);
  await probe(browser, request, info, ENTRIES, { h });
});

test('P767 probe of the addresses under /portal/ on the sign-in server', async ({ browser, request }, info) => {
  test.setTimeout(300_000); mkdirSync(OUT, { recursive: true });
  await probe(browser, request, info, ON_SIGNIN, {}, '-signin');
});
