// Briefs P764–P766: the probe of the three pages a vendor or partner opens from outside the application, on the development-header server (port 3100):
// - P764 `/vendor-quote?token=…` (VendorQuotePage), P765 `/vendor-po?token=…` (VendorPoPage): no sign-in, the link is the proof;
// - P766 `/portal` (Portal): signed in with a password and an authenticator code, held in the page only.
// Run before the change (P764_OUT=audit-reports/p764-p766/baseline) and after it (…/result). The vendor links are rate-limited per address
// (30 look-ups a minute), so run one size at a time (--workers=1).
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import {
  PASSWORD, acknowledge, activate, answered, closeRfq, code, day, endSessions, invite, lapseInvitation, lapseOrderLink, lapseRfqLink, notice, order, orderStatus,
  portalOn, quote, receive, reissue, revoke, rfq, roomInStep, vendorCompany,
} from './p764-fixture.js';

const OUT = process.env.P764_OUT ?? 'test-results/p764-probe';
const settle = (page) => page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
const slow = (ms) => async (r) => { await new Promise((res) => { setTimeout(res, ms); }); await r.continue().catch(() => {}); };
const down = (r) => r.abort('internetdisconnected');
const onlyPost = (fn) => (r) => (r.request().method() === 'POST' ? fn(r) : r.continue());
const press = async (page, testid) => { await page.getByTestId(testid).first().focus(); await page.keyboard.press('Enter'); };
const BAD = 'zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz';

// ---- P764: the vendor's quotation ----------------------------------------------------------------------------------------------------------------------------
/** A link nobody has used yet: three per RFQ. */
async function fresh(rq, s) { if (!s.pool?.length) { const q = await rfq(rq, s.h); s.pool = [[q, q.a], [q, q.b], [q, q.c]]; } const [q, link] = s.pool.shift(); return { q, link, path: link.path }; }
const fillRate = async (page, rate = '380') => { await page.getByTestId('vq-rate').first().fill(rate); await page.getByTestId('vq-gstRate').first().fill('18'); };
const QUOTE = [
  ['q-fresh', fresh],
  ['q-refresh', fresh, async (page) => { await page.reload(); await settle(page); }],
  ['q-missing', async () => ({ path: '/vendor-quote' })],
  ['q-bad', async () => ({ path: `/vendor-quote?token=${BAD}` })],
  ['q-expired', async (rq, s) => { const m = await fresh(rq, s); lapseRfqLink(m.q, m.link); return m; }],
  ['q-closed', async (rq, s) => { const q = await rfq(rq, s.h); await closeRfq(s.h, q); return { q, path: q.a.path }; }],
  ['q-used', async (rq, s) => { const m = await fresh(rq, s); await quote(rq, m.link, m.q.line); return m; }],
  ['q-unreachable', fresh, null, false, (page) => page.route('**/api/v1/proc/vendor-quote/**', down)],
  ['q-submit-empty', fresh, async (page) => { await press(page, 'vq-submit'); await page.waitForTimeout(800); }],
  ['q-submit-invalid', fresh, async (page) => { await fillRate(page); await page.getByTestId('vq-valid').fill(day(-3)); await press(page, 'vq-submit'); await page.waitForTimeout(800); }],
  ['q-submit-busy', fresh, async (page) => { await page.route('**/api/v1/proc/vendor-quote/**', onlyPost(slow(2500))); await fillRate(page); await press(page, 'vq-submit'); await page.waitForTimeout(300); await page.keyboard.press('Enter'); await page.waitForTimeout(300); }, true],
  ['q-submit-done', fresh, async (page) => { await fillRate(page); await page.getByTestId('vq-make').first().fill('Ambuja'); await press(page, 'vq-submit'); await settle(page); }],
  ['q-submit-offline', fresh, async (page) => { await page.route('**/api/v1/proc/vendor-quote/**', onlyPost(down)); await fillRate(page); await press(page, 'vq-submit'); await page.waitForTimeout(800); }],
  ['q-partial', fresh, async (page) => { await page.getByTestId('vq-offeredQty').first().fill('400'); await fillRate(page, '375'); await press(page, 'vq-submit'); await settle(page); }],
  // before the change the reason was asked in the browser's prompt; after it, on the page (either way the same answer is given)
  ['q-decline', fresh, async (page) => { page.once('dialog', (d) => d.accept('Out of stock this month')); await press(page, 'vq-decline'); if (await page.getByTestId('vq-decline-go').isVisible().catch(() => false)) { await page.getByTestId('vq-reason').fill('Out of stock this month'); await press(page, 'vq-decline-go'); } await settle(page); }],
  ['q-decline-cancel', fresh, async (page) => { page.once('dialog', (d) => d.dismiss()); await press(page, 'vq-decline'); if (await page.getByTestId('vq-decline-cancel').isVisible().catch(() => false)) await press(page, 'vq-decline-cancel'); await page.waitForTimeout(500); }],
  ['q-ask-short', fresh, async (page) => { await page.getByTestId('vq-question').fill('ok?'); await press(page, 'vq-ask'); await page.waitForTimeout(800); }],
  ['q-ask', fresh, async (page) => { await page.getByTestId('vq-question').fill('Can we deliver in two lots of 300 bags?'); await press(page, 'vq-ask'); await settle(page); }],
  ['q-ask-offline', fresh, async (page) => { await page.route('**/api/v1/proc/vendor-quote/**', onlyPost(down)); await page.getByTestId('vq-question').fill('Can we deliver in two lots of 300 bags?'); await press(page, 'vq-ask'); await page.waitForTimeout(800); }],
  ['q-clarified', async (rq, s) => { const q = await rfq(rq, s.h, { technicalSpecs: 'OPC 53 grade to IS 269' }); await answered(rq, s.h, q, q.b); return { q, path: q.c.path }; }],
  ['q-revising', async (rq, s) => { const q = await rfq(rq, s.h); await quote(rq, q.a, q.line); const again = await reissue(rq, s.h, q, s.h.v1); return { q, path: again.path }; }],
  ['q-back', fresh, async (page) => { await page.goto(`/vendor-quote?token=${BAD}`); await settle(page); await page.goBack(); await settle(page); }],
];

// ---- P765: the vendor's purchase order -----------------------------------------------------------------------------------------------------------------------
const po = (opts) => async (rq, s) => order(rq, s.h, opts);
const ORDER = [
  ['p-fresh', po()],
  ['p-refresh', po(), async (page) => { await page.reload(); await settle(page); }],
  ['p-missing', async () => ({ path: '/vendor-po' })],
  ['p-bad', async () => ({ path: `/vendor-po?token=${BAD}` })],
  ['p-expired', async (rq, s) => { const o = await order(rq, s.h); lapseOrderLink(o); return o; }],
  ['p-cancelled', async (rq, s) => { const o = await order(rq, s.h); orderStatus(o, 'CANCELLED'); return o; }],
  ['p-closed', async (rq, s) => { const o = await order(rq, s.h); orderStatus(o, 'CLOSED'); return o; }],
  ['p-unreachable', po(), null, false, (page) => page.route('**/api/v1/proc/vendor-po/**', down)],
  ['p-ack-busy', po(), async (page) => { await page.route('**/api/v1/proc/vendor-po/**', onlyPost(slow(2500))); await press(page, 'vp-ack'); await page.waitForTimeout(300); await page.keyboard.press('Enter'); await page.waitForTimeout(300); }, true],
  ['p-ack', po(), async (page) => { await page.getByTestId('vp-note').fill('Dispatch from our Nashik depot'); await press(page, 'vp-ack'); await settle(page); }],
  ['p-ack-offline', po(), async (page) => { await page.route('**/api/v1/proc/vendor-po/**', onlyPost(down)); await press(page, 'vp-ack'); await page.waitForTimeout(800); }],
  ['p-acked', async (rq, s) => { const o = await order(rq, s.h); await acknowledge(rq, o); return o; }],
  ['p-dispatch-empty', po(), async (page) => { await press(page, 'vp-send'); await page.waitForTimeout(800); }],
  ['p-dispatch-over', po(), async (page) => { await page.getByTestId('vp-qty').first().fill('999'); await press(page, 'vp-send'); await page.waitForTimeout(800); }],
  ['p-dispatch-partial', po(), async (page) => { await page.getByTestId('vp-qty').first().fill('30'); await page.getByTestId('vp-vehicle').fill('MH12AB1234'); await page.getByTestId('vp-arrival').fill(day(3)); await press(page, 'vp-send'); await settle(page); }],
  ['p-dispatch-busy', po(), async (page) => { await page.route('**/api/v1/proc/vendor-po/**', onlyPost(slow(2500))); await page.getByTestId('vp-qty').first().fill('30'); await press(page, 'vp-send'); await page.waitForTimeout(300); await page.keyboard.press('Enter'); await page.waitForTimeout(300); }, true],
  ['p-dispatch-offline', po(), async (page) => { await page.route('**/api/v1/proc/vendor-po/**', onlyPost(down)); await page.getByTestId('vp-qty').first().fill('30'); await press(page, 'vp-send'); await page.waitForTimeout(800); }],
  ['p-received', async (rq, s) => { const o = await order(rq, s.h); await receive(s.h, o, 40); return o; }],
  ['p-milestones', po({ plan: true })],
  ['p-milestone-save', po({ plan: true }), async (page) => { await page.getByTestId('vp-ms-forecast').first().fill(day(6)); await press(page, 'vp-ms-save'); await settle(page); }],
  ['p-milestone-offline', po({ plan: true }), async (page) => { await page.route('**/api/v1/proc/vendor-po/**/milestones/**', onlyPost(down)); await page.getByTestId('vp-ms-forecast').first().fill(day(6)); await press(page, 'vp-ms-save'); await page.waitForTimeout(800); }],
  ['p-back', po(), async (page) => { await page.goto(`/vendor-po?token=${BAD}`); await settle(page); await page.goBack(); await settle(page); }],
];

// ---- P766: the partner portal --------------------------------------------------------------------------------------------------------------------------------
let people = 0;
const account = async (rq, s) => { people += 1; return activate(rq, await invite(rq, s.h, `Partner Person ${people}`)); };
/** Signs in on the page with the account's password and the authenticator's current code. */
async function signIn(page, acc) {
  await page.getByLabel('Portal account reference').fill(acc.account);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await roomInStep();
  await page.getByLabel('Authenticator code').fill(code(acc));
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('heading', { name: 'Ambuja Traders' }).waitFor({ timeout: 15_000 });
}
const signedIn = (more) => async (rq, s) => { const acc = await account(rq, s); if (more) await more(rq, s, acc); return { path: '/portal', acc }; };
const inSection = (label) => async (page) => { await page.getByRole('button', { name: label, exact: true }).click(); await settle(page); };
const PORTAL = [
  ['pt-fresh', async () => ({ path: '/portal' })],
  ['pt-empty', async () => ({ path: '/portal' }), async (page) => { await page.getByRole('button', { name: 'Sign in', exact: true }).click(); await page.waitForTimeout(500); }],
  ['pt-bad', signedIn(), async (page, m) => { await page.getByLabel('Portal account reference').fill(m.acc.account); await page.getByLabel('Password', { exact: true }).fill('not the password at all'); await page.getByLabel('Authenticator code').fill('123456'); await page.getByRole('button', { name: 'Sign in', exact: true }).click(); await settle(page); }],
  ['pt-unreachable', signedIn(), async (page, m) => { await page.route('**/api/v1/portal/session', down); await page.getByLabel('Portal account reference').fill(m.acc.account); await page.getByLabel('Password', { exact: true }).fill(PASSWORD); await page.getByLabel('Authenticator code').fill(code(m.acc)); await page.getByRole('button', { name: 'Sign in', exact: true }).click(); await page.waitForTimeout(800); }],
  ['pt-busy', signedIn(), async (page, m) => { await page.route('**/api/v1/portal/session', slow(2500)); await page.getByLabel('Portal account reference').fill(m.acc.account); await page.getByLabel('Password', { exact: true }).fill(PASSWORD); await roomInStep(); await page.getByLabel('Authenticator code').fill(code(m.acc)); await page.getByLabel('Authenticator code').press('Enter'); await page.waitForTimeout(300); await page.keyboard.press('Enter'); await page.waitForTimeout(300); }, true],
  ['pt-register', async () => ({ path: '/portal' }), async (page) => { await page.getByRole('button', { name: 'Register as a vendor' }).click(); await settle(page); }],
  ['inv-fresh', async (rq, s) => { const inv = await invite(rq, s.h, `Invitee ${++people}`); return { path: `/portal#invite=${inv.token}`, inv }; }],
  ['inv-prepared', async (rq, s) => { const inv = await invite(rq, s.h, `Invitee ${++people}`); return { path: `/portal#invite=${inv.token}`, inv }; }, async (page) => { await page.getByRole('button', { name: 'Set up account' }).click(); await settle(page); }],
  ['inv-bad', async () => ({ path: `/portal#invite=${BAD}` }), async (page) => { await page.getByRole('button', { name: 'Set up account' }).click(); await settle(page); }],
  ['inv-expired', async (rq, s) => { const inv = await invite(rq, s.h, `Invitee ${++people}`); lapseInvitation(inv); return { path: `/portal#invite=${inv.token}`, inv }; }, async (page) => { await page.getByRole('button', { name: 'Set up account' }).click(); await settle(page); }],
  ['inv-weak', async (rq, s) => { const inv = await invite(rq, s.h, `Invitee ${++people}`); return { path: `/portal#invite=${inv.token}`, inv }; }, async (page) => {
    await page.getByRole('button', { name: 'Set up account' }).click(); await page.getByLabel('New password').fill('password12'); await page.getByLabel('Authenticator code').fill('123456'); await page.getByRole('checkbox').last().check(); await page.getByRole('button', { name: 'Activate account' }).click(); await settle(page);
  }],
  ['inv-done', async (rq, s) => { const inv = await invite(rq, s.h, `Invitee ${++people}`); return { path: `/portal#invite=${inv.token}`, inv }; }, async (page) => {
    const { counterAt, totpAt } = await import('../src/server/platform/identity/totp.js');
    await page.getByRole('button', { name: 'Set up account' }).click(); const secret = (await page.locator('code').first().textContent()).trim();
    await page.getByLabel('New password').fill(PASSWORD); await roomInStep(); await page.getByLabel('Authenticator code').fill(totpAt(secret, counterAt(Date.now()))); await page.getByRole('checkbox').last().check(); await page.getByRole('button', { name: 'Activate account' }).click(); await settle(page);
  }],
  ['in-home', signedIn(), async (page, m) => { await signIn(page, m.acc); }],
  ['in-refresh', signedIn(), async (page, m) => { await signIn(page, m.acc); await page.reload(); await settle(page); }],
  ['in-profile', signedIn(), async (page, m) => { await signIn(page, m.acc); await inSection('My company')(page); }],
  ['in-profile-sent', signedIn(), async (page, m) => { await signIn(page, m.acc); await inSection('My company')(page); await page.getByLabel('Subject').fill('New billing address'); await page.getByLabel('Requested changes').fill('Our billing address moves to Hadapsar, Pune from 1 January.'); await page.getByRole('button', { name: 'Send request' }).click(); await settle(page); }],
  ['in-profile-empty', signedIn(), async (page, m) => { await signIn(page, m.acc); await inSection('My company')(page); await page.getByRole('button', { name: 'Send request' }).click(); await page.waitForTimeout(500); }],
  ['in-profile-offline', signedIn(), async (page, m) => { await signIn(page, m.acc); await inSection('My company')(page); await page.route('**/api/v1/portal/profile/requests', down); await page.getByLabel('Subject').fill('New billing address'); await page.getByLabel('Requested changes').fill('Our billing address moves to Hadapsar, Pune from 1 January.'); await page.getByRole('button', { name: 'Send request' }).click(); await page.waitForTimeout(800); }],
  ['in-inbox', signedIn((rq, s, acc) => notice(rq, s.h, acc)), async (page, m) => { await signIn(page, m.acc); await inSection('Inbox')(page); }],
  ['in-inbox-read', signedIn((rq, s, acc) => notice(rq, s.h, acc)), async (page, m) => { await signIn(page, m.acc); await inSection('Inbox')(page); await page.getByRole('button', { name: 'Mark read' }).first().click(); await settle(page); }],
  ['in-documents', signedIn(), async (page, m) => { await signIn(page, m.acc); await inSection('Documents')(page); }],
  ['in-section-offline', signedIn(), async (page, m) => { await signIn(page, m.acc); await page.route('**/api/v1/portal/messages', down); await page.getByRole('button', { name: 'Inbox', exact: true }).click(); await page.waitForTimeout(800); }],
  ['in-session-ended', signedIn(), async (page, m) => { await signIn(page, m.acc); endSessions(m.acc); await page.getByRole('button', { name: 'Documents', exact: true }).click(); await settle(page); }],
  ['in-revoked', signedIn(), async (page, m, rq, s) => { await signIn(page, m.acc); await revoke(rq, s.h, m.acc); await page.getByRole('button', { name: 'Inbox', exact: true }).click(); await settle(page); }],
  ['in-signout', signedIn(), async (page, m) => { await signIn(page, m.acc); await page.getByRole('button', { name: 'Sign out' }).click(); await settle(page); }],
  ['in-rfqs', signedIn(async (rq, s) => { await rfq(rq, s.h); }), async (page, m) => { await signIn(page, m.acc); await inSection('RFQs & Quotations')(page); }],
  ['in-orders', signedIn(async (rq, s) => { await order(rq, s.h); }), async (page, m) => { await signIn(page, m.acc); await inSection('Purchase Orders & ASN')(page); }],
  ['in-back', signedIn(), async (page, m) => { await signIn(page, m.acc); await inSection('Inbox')(page); await page.goBack(); await settle(page); }],
];

async function probe(browser, request, info, part, entries, shared, mask) {
  const size = info.project.name;
  const report = {};
  for (const [name, make, steps, early, before] of entries) {
    const entry = { errors: [], requests: [] };
    const made = await make(request, shared).catch((e) => { entry.makeError = String(e.message).slice(0, 300); return null; });
    if (!made) { report[name] = entry; continue; }
    const context = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: info.project.use.viewport, hasTouch: info.project.use.hasTouch, serviceWorkers: 'block' });
    const page = await context.newPage(); page.setDefaultTimeout(20_000);
    page.on('pageerror', (e) => entry.errors.push(String(e.message)));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|socket\.io|WebSocket|net::ERR/.test(m.text())) entry.errors.push(m.text().slice(0, 200)); });
    page.on('request', (r) => { if (/\/api\/v1\//.test(r.url())) entry.requests.push(`${r.method()} ${mask(r.url().replace(/^https?:\/\/[^/]+\/api\/v1/, ''))}${r.headers().authorization ? ' [bearer]' : ''}${r.headers()['x-erp-user'] ? ' [x-erp-user]' : ''}`); });
    if (before) await before(page, made, shared);
    await page.goto(made.path); await settle(page);
    await page.getByRole('heading').first().waitFor({ timeout: 15_000 }).catch(() => {});
    await page.waitForTimeout(300);
    if (steps) await steps(page, made, request, shared).catch((e) => { entry.actError = String(e.message).split('\n')[0].slice(0, 200); });
    if (!early) { await settle(page); await page.waitForTimeout(300); }
    entry.url = mask(page.url().replace(/^https?:\/\/[^/]+/, ''));
    entry.title = await page.title();
    entry.heading = (await page.getByRole('heading', { level: 1 }).first().innerText().catch(() => '')).trim().slice(0, 80);
    entry.headings = await page.locator('main :is(h1, h2, h3)').evaluateAll((ns) => ns.map((n) => `${n.tagName.toLowerCase()} ${n.textContent.trim().slice(0, 50)}`));
    entry.text = (await page.locator('main').first().innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 700);
    entry.controls = await page.locator('main :is(button, a, input, select, textarea):visible').evaluateAll((ns) => ns.map((n) => `${n.tagName.toLowerCase()}:${(n.getAttribute('aria-label') || n.textContent || n.getAttribute('name') || n.getAttribute('type') || '').trim().slice(0, 40)}${n.disabled ? ' (disabled)' : ''}${n.getAttribute('aria-disabled') === 'true' ? ' (aria-disabled)' : ''}${n.getAttribute('aria-busy') === 'true' ? ' (busy)' : ''}`));
    entry.small = await page.locator('main :is(button, a, select, input, textarea, summary):visible').evaluateAll((ns) => ns.filter((n) => !n.classList.contains('sr-only')).filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && Math.min(b.width, b.height) < 44; }).map((n) => `${n.tagName.toLowerCase()}:${(n.getAttribute('aria-label') || n.textContent || n.getAttribute('name') || n.getAttribute('type') || '').trim().slice(0, 30)} ${Math.round(n.getBoundingClientRect().width)}x${Math.round(n.getBoundingClientRect().height)}`));
    entry.unlabelled = await page.locator('main :is(input, select, textarea):visible').evaluateAll((ns) => ns.filter((n) => !n.labels?.length && !n.getAttribute('aria-label') && !n.getAttribute('aria-labelledby')).map((n) => `${n.tagName.toLowerCase()}:${n.getAttribute('type') ?? ''}${n.dataset?.testid ? `@${n.dataset.testid}` : ''}`));
    entry.alerts = await page.locator('[role=alert]:visible').evaluateAll((ns) => ns.map((n) => n.textContent.trim().slice(0, 240)));
    entry.statusText = await page.locator('[role=status]:visible').evaluateAll((ns) => ns.map((n) => (n.getAttribute('aria-label') || n.textContent).trim().slice(0, 240)));
    entry.invalid = await page.locator('main [aria-invalid=true]').evaluateAll((ns) => ns.map((n) => `${n.tagName.toLowerCase()} described by ${n.getAttribute('aria-describedby') ?? '-'}`));
    entry.bubble = await page.locator('main :is(input, textarea, select)').evaluateAll((ns) => ns.filter((n) => n.validationMessage).length);
    entry.focused = await page.evaluate(() => { const a = document.activeElement; return a && a !== document.body ? `${a.tagName.toLowerCase()}${a.id ? `#${a.id}` : ''}${a.dataset?.testid ? `@${a.dataset.testid}` : ''} ${(a.textContent || a.getAttribute('aria-label') || a.getAttribute('name') || '').trim().slice(0, 30)}`.trim() : null; });
    entry.overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await loadAxe(page); entry.axe = await axeScan(page.locator('body')).catch((e) => String(e.message).slice(0, 120));
    await page.screenshot({ path: `${OUT}/${size}-${name}.png`, fullPage: true });
    report[name] = entry;
    await context.close();
  }
  writeFileSync(`${OUT}/probe-${size}-${part}.json`, JSON.stringify(report, null, 1));
  expect(Object.keys(report).length).toBe(entries.length);
}
const maskToken = (s) => s.replace(/(token=|vendor-(?:quote|po)\/)[A-Za-z0-9_-]{16,}/g, '$1<token>').replace(/#invite=[A-Za-z0-9_-]+/, '#invite=<token>');

test('P764 probe of the vendor quotation link', async ({ browser, request }, info) => {
  test.setTimeout(1_200_000); mkdirSync(OUT, { recursive: true });
  await probe(browser, request, info, 'quote', QUOTE, { h: await vendorCompany(request, info, `VQ${info.project.name[0].toUpperCase()}`) }, maskToken);
});
test('P765 probe of the vendor purchase order link', async ({ browser, request }, info) => {
  test.setTimeout(1_200_000); mkdirSync(OUT, { recursive: true });
  await probe(browser, request, info, 'order', ORDER, { h: await vendorCompany(request, info, `VP${info.project.name[0].toUpperCase()}`) }, maskToken);
});
test('P766 probe of the partner portal', async ({ browser, request }, info) => {
  test.setTimeout(1_800_000); mkdirSync(OUT, { recursive: true });
  const h = await vendorCompany(request, info, `PT${info.project.name[0].toUpperCase()}`); portalOn(h);
  await probe(browser, request, info, 'portal', PORTAL, { h }, maskToken);
});
