// Briefs P759–P761: the probe of the three pages a link opens before anybody is signed in.
// - P759 `/accept-invite` (AcceptInvitePage, part 02.03, W02 / M-IAM) on the sign-in server (AUTH_MODE=iam, port 3101).
// - P760 `/offer-response` (OfferResponsePage, part 07.02, W04 / M-HR) and P761 `/approve-link` (ApproveLinkPage, part 04.03, W02 / M-ENG)
//   on the development-header server (port 3100).
// Run before the change (P759_OUT=audit-reports/p759-p761/baseline) and after it (…/result).
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { DEV, IAM, approvalLink, identify, invitation, lapseInvitation, lapseLink, lapseOffer, linkCompany, offer, offerCompany } from './p759-fixture.js';

const OUT = process.env.P759_OUT ?? 'test-results/p759-probe';
const PW = 'Culvert-Pour-47-Slab';
const settle = (page) => page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
const slow = (ms) => async (r) => { await new Promise((res) => { setTimeout(res, ms); }); await r.continue().catch(() => {}); };
const down = (r) => r.abort('internetdisconnected');
const press = async (page, name) => { await page.getByRole('button', { name }).first().click(); await settle(page); };
const typePasswords = async (page, a, b = a) => { await page.getByLabel('New password').fill(a); await page.getByLabel('Type it again').fill(b); };

// [name, server, make(request, info, shared) → { path, ... }, steps(page, made, ctx)?, early?] — `early` records the page while it works
const INVITE = [
  ['invite-fresh', IAM, (rq, i) => invitation(rq, i, 'fresh')],
  ['invite-refresh', IAM, (rq, i) => invitation(rq, i, 'refresh'), async (page) => { await page.reload(); await settle(page); }],
  ['invite-empty', IAM, (rq, i) => invitation(rq, i, 'empty'), async (page) => { await press(page, /Set my password/); await page.waitForTimeout(300); }],
  ['invite-mismatch', IAM, (rq, i) => invitation(rq, i, 'mismatch'), async (page) => { await typePasswords(page, PW, `${PW}x`); await press(page, /Set my password/); }],
  ['invite-weak', IAM, (rq, i) => invitation(rq, i, 'weak'), async (page) => { await typePasswords(page, 'password123'); await press(page, /Set my password/); }],
  ['invite-busy', IAM, (rq, i) => invitation(rq, i, 'busy'), async (page) => {
    await page.route('**/api/v1/iam/invitations/*/accept', slow(2500));
    await typePasswords(page, PW); await page.getByRole('button', { name: /Set my password/ }).click(); await page.waitForTimeout(500);
  }, true],
  ['invite-offline', IAM, (rq, i) => invitation(rq, i, 'offline'), async (page) => { await page.route('**/api/v1/iam/invitations/*/accept', down); await typePasswords(page, PW); await press(page, /Set my password/); }],
  ['invite-done', IAM, (rq, i) => invitation(rq, i, 'done'), async (page) => { await typePasswords(page, PW); await press(page, /Set my password/); await page.getByTestId('invite-done').waitFor({ timeout: 15_000 }).catch(() => {}); }],
  ['invite-used', IAM, (rq, i) => invitation(rq, i, 'used'), async (page) => { await typePasswords(page, PW); await press(page, /Set my password/); await page.getByTestId('invite-done').waitFor({ timeout: 15_000 }).catch(() => {}); await page.reload(); await settle(page); }],
  ['invite-back', IAM, (rq, i) => invitation(rq, i, 'back'), async (page) => {
    await typePasswords(page, PW); await press(page, /Set my password/); await page.getByTestId('invite-done').waitFor({ timeout: 15_000 }).catch(() => {});
    await page.getByRole('link', { name: /sign-in|Sign in/ }).click(); await settle(page); await page.goBack(); await settle(page);
  }],
  ['invite-expired', IAM, async (rq, i) => { const x = await invitation(rq, i, 'expired'); lapseInvitation(x.username); return x; }],
  ['invite-bad', IAM, async () => ({ path: `/accept-invite?token=${'Q'.repeat(43)}` })],
  ['invite-missing', IAM, async () => ({ path: '/accept-invite' })],
  ['invite-unreachable', IAM, (rq, i) => invitation(rq, i, 'unreachable'), null, false, (page) => page.route('**/api/v1/iam/invitations/*', down)],
];
const OFFER = [
  ['offer-fresh', DEV, (rq, i, s) => offer(rq, s.hr)],
  ['offer-refresh', DEV, (rq, i, s) => offer(rq, s.hr), async (page) => { await page.reload(); await settle(page); }],
  ['offer-busy', DEV, (rq, i, s) => offer(rq, s.hr), async (page) => { await page.route('**/api/v1/hr/offer-link/*/respond', slow(2500)); await page.getByRole('button', { name: 'Accept the offer' }).click(); await page.waitForTimeout(500); }, true],
  ['offer-accept', DEV, (rq, i, s) => offer(rq, s.hr), async (page) => { await press(page, 'Accept the offer'); }],
  ['offer-decline', DEV, (rq, i, s) => offer(rq, s.hr), async (page) => { await page.getByLabel(/A note/).fill('I have taken another job, thank you.'); await press(page, 'Decline'); }],
  ['offer-declined-reopen', DEV, (rq, i, s) => offer(rq, s.hr), async (page) => { await press(page, 'Decline'); await page.reload(); await settle(page); }],
  ['offer-respond-offline', DEV, (rq, i, s) => offer(rq, s.hr), async (page) => { await page.route('**/api/v1/hr/offer-link/*/respond', down); await press(page, 'Accept the offer'); }],
  ['offer-details-empty', DEV, (rq, i, s) => offer(rq, s.hr), async (page) => { await press(page, 'Accept the offer'); await page.getByTestId('prejoining-form').locator('button[type=submit]').click(); await page.waitForTimeout(300); }],
  ['offer-expired', DEV, async (rq, i, s) => { const x = await offer(rq, s.hr); lapseOffer(x.offer); return x; }],
  ['offer-bad', DEV, async () => ({ path: `/offer-response?token=${'Q'.repeat(32)}` })],
  ['offer-missing', DEV, async () => ({ path: '/offer-response' })],
  ['offer-unreachable', DEV, (rq, i, s) => offer(rq, s.hr), null, false, (page) => page.route('**/api/v1/hr/offer-link/*', down)],
];
const LINK = [
  ['link-fresh', DEV, (rq, i, s) => approvalLink(rq, s.al, 'Formwork plywood', '12000.00')],
  ['link-refresh', DEV, (rq, i, s) => approvalLink(rq, s.al, 'Formwork plywood', '12000.00'), async (page) => { await page.reload(); await settle(page); }],
  ['link-approve', DEV, (rq, i, s) => approvalLink(rq, s.al, 'Binding wire', '8000.00'), async (page) => { await press(page, 'Approve'); }],
  ['link-reject', DEV, (rq, i, s) => approvalLink(rq, s.al, 'Shuttering oil', '6000.00'), async (page) => { await press(page, 'Reject'); }],
  ['link-reject-done', DEV, (rq, i, s) => approvalLink(rq, s.al, 'Shuttering oil', '6000.00'), async (page) => { await press(page, 'Reject'); await page.getByRole('textbox').fill('Ordered last week already'); await press(page, 'Reject now'); }],
  ['link-busy', DEV, (rq, i, s) => approvalLink(rq, s.al, 'Cover blocks', '5000.00'), async (page) => { await page.route('**/api/v1/workflow/links/*/decide', slow(2500)); await page.getByRole('button', { name: 'Approve' }).click(); await page.waitForTimeout(500); }, true],
  ['link-decide-offline', DEV, (rq, i, s) => approvalLink(rq, s.al, 'Cover blocks', '5000.00'), async (page) => { await page.route('**/api/v1/workflow/links/*/decide', down); await press(page, 'Approve'); }],
  ['link-used', DEV, (rq, i, s) => approvalLink(rq, s.al, 'Curing compound', '9000.00'), async (page) => { await press(page, 'Approve'); await page.reload(); await settle(page); }],
  ['link-expired', DEV, async (rq, i, s) => { const x = await approvalLink(rq, s.al, 'Tie rods', '4000.00'); lapseLink(x.token); return x; }],
  ['link-bad', DEV, async () => ({ path: `/approve-link?t=${'Q'.repeat(43)}` })],
  ['link-missing', DEV, async () => ({ path: '/approve-link' })],
  ['link-unreachable', DEV, (rq, i, s) => approvalLink(rq, s.al, 'Tie rods', '4000.00'), null, false, (page) => page.route('**/api/v1/workflow/links/*', down)],
  // above the threshold (₹25,000 for this document type): the approver, signed in as themselves, decides
  ['link-big', DEV, (rq, i, s) => approvalLink(rq, s.al, 'Crane hire', '40000.00'), null, false, (page, made, s) => identify(page.context(), s.al, s.al.u.approver, 'PM')],
  ['link-big-approver', DEV, (rq, i, s) => approvalLink(rq, s.al, 'Crane hire', '40000.00'), async (page) => { await press(page, 'Approve'); }, false, (page, made, s) => identify(page.context(), s.al, s.al.u.approver, 'PM')],
  // the unrelated requester and the maker hold the link but are not the person it was made for
  ['link-big-other', DEV, (rq, i, s) => approvalLink(rq, s.al, 'Crane hire', '40000.00'), async (page) => { await press(page, 'Approve'); }, false, (page, made, s) => identify(page.context(), s.al, s.al.u.other, 'PD')],
  ['link-big-maker', DEV, (rq, i, s) => approvalLink(rq, s.al, 'Crane hire', '40000.00'), async (page) => { await press(page, 'Approve'); }, false, (page, made, s) => identify(page.context(), s.al, s.al.u.maker, 'PD')],
  // nobody signed in on this device (in sign-in mode the confirmation is refused and the refresh fails)
  ['link-big-signedout', DEV, (rq, i, s) => approvalLink(rq, s.al, 'Crane hire', '40000.00'), async (page) => {
    await page.route('**/api/v1/workflow/links/*/confirm', (r) => r.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: { code: 'UNAUTHENTICATED', message: 'Sign in to continue.' } }) }));
    await press(page, 'Approve');
  }],
];
const ENTRIES = [...INVITE, ...OFFER, ...LINK];

test('P759–P761 probe of the pages a link opens', async ({ browser, request }, info) => {
  test.setTimeout(1_800_000);
  const size = info.project.name;
  mkdirSync(OUT, { recursive: true });
  const shared = { hr: await offerCompany(request, info), al: await linkCompany(request, info) };
  const report = {};
  for (const [name, server, make, steps, early, before] of ENTRIES) {
    const entry = { errors: [], requests: [] };
    const made = await make(request, info, shared).catch((e) => { entry.makeError = String(e.message).slice(0, 300); return null; });
    if (!made) { report[name] = entry; continue; }
    const context = await browser.newContext({ baseURL: server, viewport: info.project.use.viewport, hasTouch: info.project.use.hasTouch, serviceWorkers: 'block' });
    const page = await context.newPage(); page.setDefaultTimeout(20_000);
    page.on('pageerror', (e) => entry.errors.push(String(e.message)));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|socket\.io|WebSocket|net::ERR/.test(m.text())) entry.errors.push(m.text().slice(0, 200)); });
    page.on('request', (r) => { if (/\/api\/v1\/(iam\/invitations|hr\/offer-link|workflow\/links)/.test(r.url())) entry.requests.push(`${r.method()} ${r.url().replace(/^https?:\/\/[^/]+\/api\/v1/, '').replace(/[A-Za-z0-9_-]{20,}/g, '<token>')}`); });
    if (before) await before(page, made, shared);
    await page.goto(made.path); await settle(page);
    await page.getByRole('heading').first().waitFor({ timeout: 15_000 }).catch(() => {});
    await page.waitForTimeout(300);
    if (steps) await steps(page, made, shared).catch((e) => { entry.actError = String(e.message).slice(0, 200); });
    if (!early) { await settle(page); await page.waitForTimeout(300); }
    entry.url = page.url().replace(/^https?:\/\/[^/]+/, '').replace(/[A-Za-z0-9_-]{20,}/g, '<token>');
    entry.title = await page.title();
    entry.lang = await page.evaluate(() => document.documentElement.lang);
    entry.heading = (await page.getByRole('heading', { level: 1 }).first().innerText().catch(() => '')).trim().slice(0, 80);
    entry.headings = await page.locator('main :is(h1, h2, h3)').evaluateAll((ns) => ns.map((n) => `${n.tagName.toLowerCase()} ${n.textContent.trim().slice(0, 50)}`));
    entry.text = (await page.locator('main').first().innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 600);
    entry.controls = await page.locator('main :is(button, a, input, select, textarea):visible').evaluateAll((ns) => ns.map((n) => `${n.tagName.toLowerCase()}:${(n.getAttribute('aria-label') || n.textContent || n.getAttribute('name') || n.getAttribute('type') || '').trim().slice(0, 40)}${n.disabled ? ' (disabled)' : ''}${n.getAttribute('aria-disabled') === 'true' ? ' (aria-disabled)' : ''}`));
    entry.small = await page.locator('main :is(button, a, select, input, textarea, summary):visible').evaluateAll((ns) => ns.filter((n) => !n.classList.contains('sr-only') && !(n.tagName === 'INPUT' && ['checkbox', 'radio'].includes(n.type) && n.closest('label'))).filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && Math.min(b.width, b.height) < 44; }).map((n) => `${n.tagName.toLowerCase()}:${(n.getAttribute('aria-label') || n.textContent || n.getAttribute('name') || '').trim().slice(0, 30)} ${Math.round(n.getBoundingClientRect().width)}x${Math.round(n.getBoundingClientRect().height)}`));
    entry.alerts = await page.locator('[role=alert]:visible').evaluateAll((ns) => ns.map((n) => n.textContent.trim().slice(0, 240)));
    entry.status = await page.locator('[role=status]:visible').evaluateAll((ns) => ns.map((n) => (n.getAttribute('aria-label') || n.textContent).trim().slice(0, 240)));
    entry.invalid = await page.locator('main [aria-invalid=true]').evaluateAll((ns) => ns.map((n) => `${n.tagName.toLowerCase()}[name=${n.getAttribute('name') ?? ''}] described by ${n.getAttribute('aria-describedby') ?? '-'}`));
    entry.focused = await page.evaluate(() => { const a = document.activeElement; return a && a !== document.body ? `${a.tagName.toLowerCase()}${a.getAttribute('name') ? `[name=${a.getAttribute('name')}]` : ''}${a.id ? `#${a.id}` : ''}${a.dataset?.testid ? `@${a.dataset.testid}` : ''} ${(a.textContent ?? '').trim().slice(0, 30)}`.trim() : null; });
    entry.overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    entry.mainId = await page.locator('main#main').count();
    await loadAxe(page); entry.axe = await axeScan(page.locator('body')).catch((e) => String(e.message).slice(0, 120));
    await page.screenshot({ path: `${OUT}/${size}-${name}.png`, fullPage: true });
    report[name] = entry;
    await context.close();
  }
  writeFileSync(`${OUT}/probe-${size}.json`, JSON.stringify(report, null, 1));
  expect(Object.keys(report).length).toBe(ENTRIES.length);
});
