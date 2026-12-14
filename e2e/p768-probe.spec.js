// Round P768: the follow-ups to P764–P767 on the partner portal (`/portal`, Portal and its workspaces, W12 / M-PORTAL) and the vendor links
// (`/vendor-quote`, `/vendor-po`, W07 / M-PROC), on the development-header server (port 3100). Each entry is a state those reports left open:
// - a workspace (RFQs, orders) whose session ends, or whose request cannot be made;
// - Back between the portal's sections, and a section asked for before signing in (return to target);
// - an invitation page reloaded after its token left the address bar;
// - the vendor registration form's checks;
// - too many attempts (429) on the portal and on the vendor links.
// Run before the change (P768_OUT=audit-reports/p768/baseline) and after it (…/result), one size at a time (--workers=1).
import { mkdirSync, writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { axeScan, loadAxe } from './cls-page-helpers.js';
import { PASSWORD, activate, code, endSessions, invite, order, portalOn, rfq, roomInStep, vendorCompany } from './p764-fixture.js';

const OUT = process.env.P768_OUT ?? 'test-results/p768-probe';
// a short pause first: a page that already reached network idle answers at once, before a request just started (found at the P768 result run)
const settle = async (page) => { await page.waitForTimeout(400); await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {}); };
const down = (r) => r.abort('internetdisconnected');
const busy429 = (r) => r.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ error: { code: 'RATE_LIMITED', message: 'Too many attempts from this address. Wait a minute and try again.', correlationId: 'probe-429' } }) });
const mask = (s) => s.replace(/#invite=[A-Za-z0-9_-]+/, '#invite=<token>').replace(/PTL-[0-9a-f]{8,}/g, 'PTL-<account>').replace(/(token=|vendor-(?:quote|po)\/)[A-Za-z0-9_-]{16,}/g, '$1<token>');

let people = 0;
const account = async (rq, s) => { people += 1; return activate(rq, await invite(rq, s.h, `Follow-up Person ${people}`)); };
async function signIn(page, acc) {
  await page.locator('input[name=account]').fill(acc.account);
  await page.locator('input[name=password]').fill(PASSWORD);
  await roomInStep();
  await page.locator('input[name=code]').fill(code(acc));
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Sign out' }).waitFor({ timeout: 15_000 }); // signed in: home, or (P768) the section the address names
}
const at = (path) => async () => ({ path });
const signedIn = (path = '/portal') => async (rq, s) => ({ path, acc: await account(rq, s) });
const section = async (page, label) => { await page.getByRole('button', { name: label, exact: true }).click(); await settle(page); };
const register = async (page) => { await page.getByRole('button', { name: 'Register as a vendor' }).click(); await settle(page); };

const ENTRIES = [
  // workspaces
  ['w-rfq-open', signedIn(), async (page, m) => { await signIn(page, m.acc); await section(page, 'RFQs & Quotations'); await page.getByRole('button', { name: /^RFQ\// }).first().click(); await settle(page); }],
  ['w-rfq-ended', signedIn(), async (page, m) => { await signIn(page, m.acc); await section(page, 'RFQs & Quotations'); endSessions(m.acc); await page.getByRole('button', { name: /^RFQ\// }).first().click(); await settle(page); }],
  ['w-orders-ended', signedIn(), async (page, m) => { await signIn(page, m.acc); endSessions(m.acc); await section(page, 'Purchase Orders & ASN'); }],
  ['w-rfq-offline', signedIn(), async (page, m) => { await signIn(page, m.acc); await section(page, 'RFQs & Quotations'); await page.route('**/api/v1/portal/supplier/rfqs/*', down); await page.getByRole('button', { name: /^RFQ\// }).first().click(); await page.waitForTimeout(800); }],
  // Back and return to target
  ['b-back-section', signedIn(), async (page, m) => { await signIn(page, m.acc); await section(page, 'Inbox'); await section(page, 'Documents'); await page.goBack(); await settle(page); }],
  ['b-back-twice', signedIn(), async (page, m) => { await signIn(page, m.acc); await section(page, 'Inbox'); await section(page, 'Documents'); await page.goBack(); await settle(page); await page.goBack(); await settle(page); }],
  ['b-forward', signedIn(), async (page, m) => { await signIn(page, m.acc); await section(page, 'Inbox'); await section(page, 'Documents'); await page.goBack(); await settle(page); await page.goForward(); await settle(page); }],
  ['b-target', signedIn('/portal#messages'), async (page, m) => { await signIn(page, m.acc); await settle(page); }],
  ['b-target-unknown', signedIn('/portal#nowhere'), async (page, m) => { await signIn(page, m.acc); await settle(page); }],
  ['b-signout-back', signedIn(), async (page, m) => { await signIn(page, m.acc); await section(page, 'Inbox'); await page.getByRole('button', { name: 'Sign out' }).click(); await settle(page); await page.goBack(); await settle(page); }],
  ['b-refresh-section', signedIn(), async (page, m) => { await signIn(page, m.acc); await section(page, 'Inbox'); await page.reload(); await settle(page); }],
  // the invitation reloaded
  ['i-reload', async (rq, s) => { people += 1; const inv = await invite(rq, s.h, `Follow-up Invitee ${people}`); return { path: `/portal#invite=${inv.token}`, inv }; }, async (page) => { await page.reload(); await settle(page); }],
  ['i-reload-signin', async (rq, s) => { people += 1; const inv = await invite(rq, s.h, `Follow-up Invitee ${people}`); return { path: `/portal#invite=${inv.token}`, inv }; }, async (page) => { await page.reload(); await settle(page); await page.reload(); await settle(page); }],
  // vendor registration
  ['r-empty', at('/portal'), async (page) => { await register(page); await page.getByRole('button', { name: 'Submit for approval' }).click(); await page.waitForTimeout(500); }],
  ['r-email', at('/portal'), async (page) => { await register(page); await page.locator('input[name=companyCode]').fill('ANY'); await page.locator('input[name=legalName]').fill('Sai Builders Supply'); await page.locator('input[name=contactName]').fill('Ravi'); await page.locator('input[name=email]').fill('ravi-at-example'); await page.locator('textarea[name=address]').fill('Plot 4, MIDC, Pune'); await page.locator('input[name=stateCode]').fill('27'); await page.getByRole('button', { name: 'Submit for approval' }).click(); await page.waitForTimeout(500); }],
  ['r-status-empty', at('/portal'), async (page) => { await register(page); await page.getByRole('button', { name: 'Check status' }).click(); await page.waitForTimeout(500); }],
  ['r-offline', at('/portal'), async (page) => { await register(page); await page.route('**/api/v1/portal/registrations', down); await page.locator('input[name=companyCode]').fill('ANY'); await page.locator('input[name=legalName]').fill('Sai Builders Supply'); await page.locator('input[name=contactName]').fill('Ravi'); await page.locator('input[name=email]').fill('ravi@example.in'); await page.locator('textarea[name=address]').fill('Plot 4, MIDC, Pune'); await page.locator('input[name=stateCode]').fill('27'); await page.getByRole('button', { name: 'Submit for approval' }).click(); await page.waitForTimeout(800); }],
  ['r-unknown-company', at('/portal'), async (page) => { await register(page); await page.locator('input[name=companyCode]').fill('NO-SUCH-COMPANY'); await page.locator('input[name=legalName]').fill('Sai Builders Supply'); await page.locator('input[name=contactName]').fill('Ravi'); await page.locator('input[name=email]').fill('ravi@example.in'); await page.locator('textarea[name=address]').fill('Plot 4, MIDC, Pune'); await page.locator('input[name=stateCode]').fill('27'); await page.getByRole('button', { name: 'Submit for approval' }).click(); await settle(page); }],
  // too many attempts
  ['t-signin-429', signedIn(), async (page, m) => { await page.route('**/api/v1/portal/session', busy429); await page.locator('input[name=account]').fill(m.acc.account); await page.locator('input[name=password]').fill(PASSWORD); await page.locator('input[name=code]').fill(code(m.acc)); await page.getByRole('button', { name: 'Sign in', exact: true }).click(); await page.waitForTimeout(800); }],
  ['t-quote-429', async (rq, s) => { const q = await rfq(rq, s.h); return { path: q.a.path, before: (page) => page.route('**/api/v1/proc/vendor-quote/*', busy429) }; }],
  ['t-quote-submit-429', async (rq, s) => { const q = await rfq(rq, s.h); return { path: q.b.path }; }, async (page) => { await page.route('**/api/v1/proc/vendor-quote/*/submit', busy429); await page.getByTestId('vq-rate').first().fill('380'); await page.getByTestId('vq-submit').click(); await page.waitForTimeout(800); }],
  ['t-order-429', async (rq, s) => { const o = await order(rq, s.h); return { path: o.path, before: (page) => page.route('**/api/v1/proc/vendor-po/*', busy429) }; }],
  ['t-ack-429', async (rq, s) => { const o = await order(rq, s.h); return { path: o.path }; }, async (page) => { await page.route('**/api/v1/proc/vendor-po/*/acknowledge', busy429); await page.getByTestId('vp-ack').click(); await page.waitForTimeout(800); }],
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
    page.on('request', (r) => { if (/\/api\/v1\//.test(r.url())) entry.requests.push(mask(`${r.method()} ${r.url().replace(/^https?:\/\/[^/]+\/api\/v1/, '').replace(/\?.*/, '')}${r.headers().authorization ? ' [bearer]' : ''}${r.headers()['x-erp-user'] ? ' [x-erp-user]' : ''}`)); });
    if (made.before) await made.before(page);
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
    entry.invalid = await page.locator('main [aria-invalid=true]').evaluateAll((ns) => ns.map((n) => `${n.tagName.toLowerCase()}#${n.id} described by ${n.getAttribute('aria-describedby') ?? '-'}`));
    entry.nativeChecks = await page.locator('main form:not([novalidate])').count();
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

test('P768 probe of the portal and vendor-link follow-ups', async ({ browser, request }, info) => {
  test.setTimeout(1_800_000); mkdirSync(OUT, { recursive: true });
  const h = await vendorCompany(request, info, `FU${info.project.name[0].toUpperCase()}`); portalOn(h);
  await rfq(request, h); // an RFQ issued to Ambuja Traders, for the RFQs workspace
  await probe(browser, request, info, ENTRIES, { h });
});
