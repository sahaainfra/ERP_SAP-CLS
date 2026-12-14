// Briefs P764–P766: the pages a vendor or partner opens from outside the application, at desktop, tablet and phone (playwright.ctr.config.js), on the
// development-header server (port 3100):
// - P764 `/vendor-quote?token=…` (VendorQuotePage, W07 / M-PROC): the vendor's own link to an issued RFQ, no sign-in;
// - P765 `/vendor-po?token=…` (VendorPoPage, W07 / M-PROC): the vendor's own link to an approved purchase order, no sign-in;
// - P766 `/portal` (Portal, W12 / M-PORTAL): the partner portal, signed in with a password and an authenticator code; and its internal admin page.
// Each size has its own companies, made by e2e/p764-fixture.js through the real API (the buyer issues, the approvers approve, the procurement manager invites).
// The vendor links are rate-limited per address (30 look-ups a minute): run with --workers=1.
import { test, expect } from '@playwright/test';
import { counterAt, totpAt } from '../src/server/platform/identity/totp.js';
import {
  PASSWORD, activate, code, day, endSessions, invite, lapseInvitation, lapseOrderLink, lapseRfqLink, notice, order, orderStatus, portalOn, revoke, rfq,
  roomInStep, vendorCompany,
} from './p764-fixture.js';

const watch = (page) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|socket\.io|WebSocket|net::ERR/.test(m.text())) errors.push(m.text().slice(0, 200)); });
  return errors;
};
/** The requests the page makes to one part of the API: method, path and body. */
const record = (page, pattern) => {
  const list = [];
  page.on('request', (r) => { if (pattern.test(r.url())) list.push({ method: r.method(), path: new URL(r.url()).pathname, body: r.postData() ? JSON.parse(r.postData()) : null, headers: r.headers() }); });
  return list;
};
const posts = (list, end) => list.filter((r) => r.method === 'POST' && r.path.endsWith(end));
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const tall = async (locator) => { const b = await locator.boundingBox(); expect(b, 'drawn').not.toBeNull(); expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44); };
const focused = (page) => page.evaluate(() => { const a = document.activeElement; return !a || a === document.body ? 'none' : a.getAttribute('data-testid') ?? (a.id || a.tagName.toLowerCase()); });
const slow = (ms) => async (r) => { await new Promise((res) => { setTimeout(res, ms); }); await r.continue().catch(() => {}); };
const down = (r) => r.abort('internetdisconnected');
const onlyPost = (fn) => (r) => (r.request().method() === 'POST' ? fn(r) : r.continue());
const press = async (page, testid) => { await page.getByTestId(testid).first().focus(); await page.keyboard.press('Enter'); };
const L = (info) => info.project.name[0].toUpperCase();
async function fresh(browser, info) {
  const { baseURL, viewport, hasTouch } = info.project.use;
  const context = await browser.newContext({ baseURL, viewport, hasTouch, serviceWorkers: 'block' });
  const page = await context.newPage();
  return { context, page, errors: watch(page) };
}

// ---- P764: the vendor's quotation ----------------------------------------------------------------------------------------------------------------------------
test('FR-01 P764 a vendor quotes through its link: the page checks the rates and the validity by the field, sends once while busy, takes a part quantity and says the link is used afterwards', async ({ browser, request }, info) => {
  test.setTimeout(180_000);
  const h = await vendorCompany(request, info, `AQ${L(info)}`);
  const q = await rfq(request, h, { qty: 600 });
  const { page, errors, context } = await fresh(browser, info);
  const sent = record(page, /\/api\/v1\/proc\/vendor-quote\//);
  await page.goto(q.a.path);
  await expect(page.getByRole('heading', { level: 1, name: 'Cement for slab 1' })).toBeVisible();
  await expect(page).toHaveTitle('Send your quotation - ERP');
  for (const id of ['vq-rate', 'vq-offeredQty', 'vq-valid', 'vq-submit', 'vq-decline', 'vq-question', 'vq-ask']) await tall(page.getByTestId(id).first());
  await noOverflow(page);
  // no rate: said by the first rate, which takes the focus; nothing is sent
  await press(page, 'vq-submit');
  await expect(page.locator('#vq-f-lines-0-rate-error')).toHaveText('Give a rate for at least one line.');
  await expect(page.getByTestId('vq-rate')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByTestId('vq-rate')).toHaveAttribute('aria-describedby', 'vq-f-lines-0-rate-error');
  await expect.poll(() => focused(page)).toBe('vq-rate');
  // a validity in the past: said by the date
  await page.getByTestId('vq-rate').fill('380');
  await page.getByTestId('vq-valid').fill(day(-3));
  await press(page, 'vq-submit');
  await expect(page.locator('#vq-f-validUntil-error')).toHaveText('The quotation must be valid until today or later.');
  await expect.poll(() => focused(page)).toBe('vq-valid');
  expect(posts(sent, '/submit')).toEqual([]);
  // a part of the quantity, with a slow answer: the button says it works, keeps the focus, and a second press sends nothing more
  await page.getByTestId('vq-valid').fill(day(20));
  await page.getByTestId('vq-offeredQty').fill('450');
  await page.route('**/api/v1/proc/vendor-quote/*/submit', slow(1500));
  await press(page, 'vq-submit');
  await expect(page.getByTestId('vq-submit')).toHaveAttribute('aria-busy', 'true');
  await expect(page.getByTestId('vq-submit')).toHaveText('Sending…');
  await expect.poll(() => focused(page)).toBe('vq-submit');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Thank you' })).toBeFocused();
  await expect(page).toHaveTitle('Quotation sent - ERP');
  await expect(page.getByTestId('vq-done')).toContainText('Your quotation is received');
  const submitted = posts(sent, '/submit');
  expect(submitted).toHaveLength(1);
  expect(submitted[0].body.lines).toEqual([expect.objectContaining({ rfqLineId: q.line, offeredQty: 450, rate: 380 })]);
  expect(submitted[0].body.validUntil).toBe(day(20));
  // the buyer's comparison sees the quotation for the part quantity: 450 bags at ₹380
  const got = await h.IC('get', `/proc/rfqs/${q.id}`);
  expect(got.quotations).toEqual([expect.objectContaining({ vendorId: h.v1, enteredVia: 'PORTAL', versionNo: 1, totalLanded: 450 * 380 })]);
  expect(got.vendors.find((v) => v.vendorId === h.v1)).toEqual(expect.objectContaining({ responseStatus: 'RESPONDED', linkUsed: true }));
  // the same link again: used, with what to do
  await page.reload();
  await expect(page.getByTestId('vq-error')).toContainText('already sent');
  await expect(page.getByText('If you still want to quote, ask the buyer who sent you this request for a new link.')).toBeVisible();
  await expect(page).toHaveTitle('Link cannot be used - ERP');
  await noOverflow(page);
  expect(errors).toEqual([]);
  await context.close();
});

test('FR-02 P764 a link that cannot be used says why, a server that cannot be reached offers Try again, entries survive a lost connection, and questions and declining stay on the page', async ({ browser, request }, info) => {
  test.setTimeout(180_000);
  const h = await vendorCompany(request, info, `AR${L(info)}`);
  const q = await rfq(request, h);
  const { page, errors, context } = await fresh(browser, info);
  const sent = record(page, /\/api\/v1\/proc\/vendor-quote/);
  // a link without its token is never sent
  await page.goto('/vendor-quote');
  await expect(page.getByTestId('vq-error')).toHaveText('This link is not complete. Open it again from the message the buyer sent you, or copy the whole link.');
  await expect(page).toHaveTitle('Link cannot be used - ERP');
  expect(sent).toEqual([]);
  // a wrong token, an expired link
  await page.goto('/vendor-quote?token=zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz');
  await expect(page.getByTestId('vq-error')).toHaveText('This link is not valid.');
  lapseRfqLink(q, q.b);
  await page.goto(q.b.path);
  await expect(page.getByTestId('vq-error')).toHaveText('This link has expired. Ask the buyer to send you a new one.');
  // the server cannot be reached: Try again, which opens the request once it can
  await page.route('**/api/v1/proc/vendor-quote/**', down);
  await page.goto(q.c.path);
  await expect(page.getByTestId('vq-unreachable')).toContainText('The link may still be good');
  await expect(page).toHaveTitle('Could not reach the server - ERP');
  await tall(page.getByTestId('vq-retry'));
  await page.unroute('**/api/v1/proc/vendor-quote/**');
  await page.getByTestId('vq-retry').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Cement for slab 1' })).toBeVisible();
  await expect(page).toHaveTitle('Send your quotation - ERP');
  // the connection drops while sending: said, focused, and the rate is kept
  await page.getByTestId('vq-rate').fill('395');
  await page.route('**/api/v1/proc/vendor-quote/*/submit', down);
  await press(page, 'vq-submit');
  await expect(page.getByTestId('vq-form-error')).toHaveText('Could not reach the server, so nothing was sent. Your entries are kept: check your connection and send again.');
  await expect(page.getByTestId('vq-form-error')).toBeFocused();
  await expect(page.getByTestId('vq-rate')).toHaveValue('395');
  await page.unroute('**/api/v1/proc/vendor-quote/*/submit');
  // a question too short is said by the question; a real one is sent and its receipt takes the focus
  await page.getByTestId('vq-question').fill('abc');
  await press(page, 'vq-ask');
  await expect(page.getByTestId('vq-question-error')).toHaveText('Write a question of at least 5 characters.');
  await expect(page.getByTestId('vq-question')).toHaveAttribute('aria-invalid', 'true');
  await expect.poll(() => focused(page)).toBe('vq-question');
  expect(posts(sent, '/clarify')).toEqual([]);
  await page.getByTestId('vq-question').fill('Is 43 grade acceptable in place of 53?');
  await press(page, 'vq-ask');
  await expect(page.getByTestId('vq-asked')).toBeFocused();
  await expect(page.getByTestId('vq-asked')).toContainText('Your question is sent');
  expect(posts(sent, '/clarify')).toHaveLength(1);
  // declining is asked on the page: keeping the quotation open returns the focus, sending the answer ends the link
  await press(page, 'vq-decline');
  await expect.poll(() => focused(page)).toBe('vq-reason');
  await tall(page.getByTestId('vq-decline-go'));
  await tall(page.getByTestId('vq-decline-cancel'));
  await press(page, 'vq-decline-cancel');
  await expect(page.getByTestId('vq-reason')).toHaveCount(0);
  await expect.poll(() => focused(page)).toBe('vq-decline');
  await press(page, 'vq-decline');
  await page.getByTestId('vq-reason').fill('Out of stock this month');
  await press(page, 'vq-decline-go');
  await expect(page.getByRole('heading', { level: 1, name: 'Thank you' })).toBeFocused();
  await expect(page).toHaveTitle('Answer sent - ERP');
  expect(posts(sent, '/decline').map((r) => r.body)).toEqual([{ reason: 'Out of stock this month' }]);
  expect(posts(sent, '/submit')).toHaveLength(1); // only the one that never reached the server
  await noOverflow(page);
  expect(errors).toEqual([]);
  await context.close();
});

// ---- P765: the vendor's purchase order -----------------------------------------------------------------------------------------------------------------------
test('FR-03 P765 a vendor acknowledges once, sends a part of the order after the page checks the quantities, keeps its entries when the connection drops, and saves its progress', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const h = await vendorCompany(request, info, `AP${L(info)}`);
  const o = await order(request, h, { plan: true });
  const { page, errors, context } = await fresh(browser, info);
  const sent = record(page, /\/api\/v1\/proc\/vendor-po\//);
  await page.goto(o.path);
  await expect(page.getByRole('heading', { level: 1, name: o.docNo })).toBeVisible();
  await expect(page).toHaveTitle(`${o.docNo} - Your purchase order - ERP`);
  await expect(page.getByTestId('vp-not-acked')).toBeVisible();
  for (const id of ['vp-note', 'vp-ack', 'vp-qty', 'vp-vehicle', 'vp-send', 'vp-ms-forecast', 'vp-ms-save']) await tall(page.getByTestId(id).first());
  await noOverflow(page);
  // acknowledge, with a slow answer: busy, one request, the answer takes the focus
  await page.route('**/api/v1/proc/vendor-po/*/acknowledge', slow(1500));
  await press(page, 'vp-ack');
  await expect(page.getByTestId('vp-ack')).toHaveAttribute('aria-busy', 'true');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('vp-done')).toHaveText('Thank you. The order is acknowledged.');
  await expect(page.getByTestId('vp-done')).toBeFocused();
  await expect(page.getByTestId('vp-acked')).toBeVisible();
  expect(posts(sent, '/acknowledge')).toHaveLength(1);
  // the dispatch: nothing entered, then more than is left, each said by the line's quantity, which takes the focus
  const first = `vp-qty-${o.lines[0]}`;
  await press(page, 'vp-send');
  await expect(page.locator(`#${first}-error`)).toHaveText('Enter the quantity sent for at least one line.');
  await expect(page.locator(`#${first}`)).toBeFocused();
  await page.locator(`#${first}`).fill('999');
  await press(page, 'vp-send');
  await expect(page.locator(`#${first}-error`)).toHaveText('At most 100 bag is left to send.');
  await expect(page.locator(`#${first}`)).toHaveAttribute('aria-invalid', 'true');
  expect(posts(sent, '/dispatch')).toEqual([]);
  // the connection drops: said, focused, the quantity kept
  await page.locator(`#${first}`).fill('30');
  await page.getByTestId('vp-vehicle').fill('MH12AB1234');
  await page.route('**/api/v1/proc/vendor-po/*/dispatch', down);
  await press(page, 'vp-send');
  await expect(page.getByTestId('vp-error')).toHaveText('Could not reach the server, so nothing was sent. Your entries are kept: check your connection and send again.');
  await expect(page.getByTestId('vp-error')).toBeFocused();
  await expect(page.locator(`#${first}`)).toHaveValue('30');
  await page.unroute('**/api/v1/proc/vendor-po/*/dispatch');
  await press(page, 'vp-send');
  await expect(page.getByTestId('vp-done')).toContainText('The dispatch is recorded. Thank you. ASN/');
  await expect(page.getByTestId('vp-done')).toBeFocused();
  const dispatched = posts(sent, '/dispatch').at(-1).body;
  expect(dispatched.lines).toEqual([{ poLineId: o.lines[0], qty: 30 }]);
  expect(dispatched.vehicleNo).toBe('MH12AB1234');
  // the buyer sees the dispatch against its order
  expect(JSON.stringify(await h.IC('get', `/proc/purchase-orders/${o.id}`))).toContain('ASN/');
  // progress: a step saved, then one that could not be
  await page.getByTestId('vp-ms-forecast').first().fill(day(6));
  await press(page, 'vp-ms-save');
  await expect(page.getByTestId('vp-ms-done')).toHaveText('Thank you. The buyer is told.');
  await expect(page.getByTestId('vp-ms-done')).toBeFocused();
  await page.route('**/api/v1/proc/vendor-po/**/milestones/**', onlyPost(down));
  await page.getByTestId('vp-ms-forecast').first().fill(day(7));
  await press(page, 'vp-ms-save');
  await expect(page.getByTestId('vp-ms-error')).toHaveText('Could not reach the server, so the step was not saved. Check your connection and save again.');
  await expect(page.getByTestId('vp-ms-error')).toBeFocused();
  await noOverflow(page);
  expect(errors).toEqual([]);
  await context.close();
});

test('FR-04 P765 an order link that cannot be used says why; a closed order is still read but takes no dispatch; a server that cannot be reached offers Try again', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const h = await vendorCompany(request, info, `AS${L(info)}`);
  const lapsed = await order(request, h); lapseOrderLink(lapsed);
  const cancelled = await order(request, h); orderStatus(cancelled, 'CANCELLED');
  const closed = await order(request, h); orderStatus(closed, 'CLOSED');
  const { page, errors, context } = await fresh(browser, info);
  const sent = record(page, /\/api\/v1\/proc\/vendor-po/);
  await page.goto('/vendor-po');
  await expect(page.getByTestId('vp-error')).toHaveText('This link is not complete. Open it again from the message the buyer sent you, or copy the whole link.');
  await expect(page).toHaveTitle('Link cannot be used - ERP');
  expect(sent).toEqual([]);
  await page.goto('/vendor-po?token=zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz');
  await expect(page.getByTestId('vp-error')).toHaveText('This link is not valid.');
  await expect(page.getByText('If you still need the order, ask the buyer who sent it for a new link.')).toBeVisible();
  await page.goto(lapsed.path);
  await expect(page.getByTestId('vp-error')).toHaveText('This link has expired. Ask the buyer to send you a new one.');
  await page.goto(cancelled.path);
  await expect(page.getByTestId('vp-error')).toHaveText('This purchase order is no longer open.');
  await page.route('**/api/v1/proc/vendor-po/**', down);
  await page.goto(closed.path);
  await expect(page.getByTestId('vp-unreachable')).toContainText('The link may still be good');
  await expect(page).toHaveTitle('Could not reach the server - ERP');
  await page.unroute('**/api/v1/proc/vendor-po/**');
  await page.getByTestId('vp-retry').click();
  await expect(page.getByTestId('vp-closed')).toHaveText('This order is closed: nothing more is to be sent against it.');
  await expect(page).toHaveTitle(`${closed.docNo} - Your purchase order - ERP`);
  await expect(page.getByTestId('vp-asn')).toHaveCount(0);
  await expect(page.getByTestId('vp-lines')).toBeVisible();
  await noOverflow(page);
  expect(errors).toEqual([]);
  await context.close();
});

// ---- P766: the partner portal --------------------------------------------------------------------------------------------------------------------------------
const field = (page, name) => page.locator(`#portal-${name}`);
async function signIn(page, acc) {
  await field(page, 'account').fill(acc.account);
  await field(page, 'password').fill(PASSWORD);
  await roomInStep();
  await field(page, 'code').fill(code(acc));
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ambuja Traders' })).toBeVisible({ timeout: 15_000 });
}

test('FR-05 P766 a partner signs in after the page checks the form, works in the portal with the focus kept, sends a change request once with one key, and is told when the session ends', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const h = await vendorCompany(request, info, `AT${L(info)}`); portalOn(h);
  const acc = await activate(request, await invite(request, h, 'Portal Partner One'));
  await notice(request, h, acc);
  const { page, errors, context } = await fresh(browser, info);
  const sent = record(page, /\/api\/v1\/portal\//);
  await page.goto('/portal');
  await expect(page).toHaveTitle('Sign in - Partner portal');
  for (const name of ['account', 'password', 'code']) await tall(field(page, name));
  await tall(page.getByRole('button', { name: 'Sign in', exact: true }));
  await noOverflow(page);
  // nothing entered: each field says what it needs, the first takes the focus, nothing is sent
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.locator('#portal-account-error')).toHaveText('Enter your portal account reference.');
  await expect(page.locator('#portal-password-error')).toHaveText('Enter your password.');
  await expect(page.locator('#portal-code-error')).toHaveText('Enter the 6-digit code from your authenticator app.');
  await expect(field(page, 'account')).toHaveAttribute('aria-invalid', 'true');
  await expect.poll(() => focused(page)).toBe('portal-account');
  expect(posts(sent, '/portal/session')).toEqual([]);
  // wrong password: the server's words, focused; the server cannot be reached: the portal's words
  await field(page, 'account').fill(acc.account);
  await field(page, 'password').fill('not the password at all');
  await field(page, 'code').fill('123456');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByTestId('portal-error')).toContainText('Check the account, password and authenticator code.');
  await expect(page.getByTestId('portal-error')).toBeFocused();
  await page.route('**/api/v1/portal/session', down);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByTestId('portal-error')).toContainText('Could not reach the portal. Check your connection and try again.');
  await page.unroute('**/api/v1/portal/session');
  // signing in, slowly: busy, one request; the company's heading takes the focus
  await page.route('**/api/v1/portal/session', slow(1500));
  await field(page, 'password').fill(PASSWORD);
  await roomInStep();
  await field(page, 'code').fill(code(acc));
  const before = posts(sent, '/portal/session').length;
  await field(page, 'code').press('Enter');
  await expect(page.getByRole('button', { name: 'Signing in…' })).toHaveAttribute('aria-busy', 'true');
  await field(page, 'code').press('Enter');
  await expect(page.getByRole('heading', { name: 'Ambuja Traders' })).toBeVisible({ timeout: 15_000 });
  expect(posts(sent, '/portal/session').length - before).toBe(1);
  await page.unroute('**/api/v1/portal/session');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(page).toHaveTitle(/^Home - .+ - Partner portal$/);
  // the inbox: marking a message read keeps the focus on the message
  await page.getByRole('button', { name: 'Inbox', exact: true }).click();
  await expect(page).toHaveTitle(/^Inbox - .+ - Partner portal$/);
  await page.getByRole('button', { name: 'Mark read' }).first().click();
  await expect(page.getByRole('heading', { name: 'Site access from Monday' })).toBeFocused();
  // a change request: checked on the page, then lost on the way, then sent again with the same key and recorded once
  await page.getByRole('button', { name: 'My company', exact: true }).click();
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect(page.locator('#portal-subject-error')).toHaveText('Write a subject of at least 3 characters.');
  await expect(page.locator('#portal-body-error')).toHaveText('Describe the change in at least 5 characters.');
  await expect.poll(() => focused(page)).toBe('portal-subject');
  await field(page, 'subject').fill('New billing address');
  await field(page, 'body').fill('Our billing address moves to Hadapsar, Pune from 1 January.');
  await page.route('**/api/v1/portal/profile/requests', down);
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByTestId('portal-error')).toContainText('Could not reach the portal.');
  await expect(field(page, 'subject')).toHaveValue('New billing address');
  await page.unroute('**/api/v1/portal/profile/requests');
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByRole('status')).toContainText('Request received');
  await expect(page.getByRole('status')).toBeFocused();
  const keys = posts(sent, '/portal/profile/requests').map((r) => r.headers['idempotency-key']);
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
  // the session ends on the server: back to signing in, saying why, with nothing left to sign out of
  endSessions(acc);
  await page.getByRole('button', { name: 'Documents', exact: true }).click();
  await expect(page.getByTestId('portal-ended')).toHaveText('Your session has ended. Sign in again to continue.');
  await expect(page.getByRole('heading', { level: 1, name: 'Partner portal' })).toBeFocused();
  await expect(page).toHaveTitle('Sign in - Partner portal');
  await expect(page.getByRole('button', { name: 'Sign out' })).toHaveCount(0);
  await noOverflow(page);
  expect(errors).toEqual([]);
  await context.close();
});

test('FR-06 P766 an invitation is set up after the page checks it, an expired one says what to do, a revoked account is signed out, and the internal admin page lists the account', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const h = await vendorCompany(request, info, `AU${L(info)}`); portalOn(h);
  const inv = await invite(request, h, 'Portal Partner Two');
  const lapsed = await invite(request, h, 'Portal Partner Three'); lapseInvitation(lapsed);
  const { page, errors, context } = await fresh(browser, info);
  await page.goto(`/portal#invite=${inv.token}`);
  await expect(page).toHaveTitle('Activate your invitation - Partner portal');
  expect(page.url()).not.toContain('invite='); // the token leaves the address bar
  await page.getByRole('button', { name: 'Set up account' }).click();
  await expect.poll(() => focused(page)).toBe('portal-password');
  // nothing entered: each need said by its field
  await page.getByRole('button', { name: 'Activate account' }).click();
  await expect(page.locator('#portal-password-error')).toHaveText('Choose a password of at least 10 characters.');
  await expect(page.locator('#portal-code-error')).toHaveText('Enter the 6-digit code from your authenticator app.');
  await expect(page.locator('#portal-terms-error')).toHaveText('Agree to the terms to continue.');
  await expect.poll(() => focused(page)).toBe('portal-password');
  for (const name of ['password', 'code']) await tall(field(page, name));
  await noOverflow(page);
  const secret = (await page.locator('code').first().textContent()).trim();
  await field(page, 'password').fill(PASSWORD);
  await roomInStep();
  await field(page, 'code').fill(totpAt(secret, counterAt(Date.now()) - 1));
  await page.locator('#portal-terms').check();
  await page.getByRole('button', { name: 'Activate account' }).click();
  await expect(page.getByRole('status')).toContainText('Account activated');
  await expect(page.getByRole('status')).toBeFocused();
  await expect(page).toHaveTitle('Sign in - Partner portal');
  await expect(field(page, 'account')).toHaveValue(inv.account);
  // signed in, then revoked by the administrator: the next request returns to signing in
  await signIn(page, { ...inv, secret });
  await revoke(request, h, inv);
  await page.getByRole('button', { name: 'Inbox', exact: true }).click();
  await expect(page.getByTestId('portal-ended')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign out' })).toHaveCount(0);
  // an expired invitation: the server's words, what to do, and the way back to signing in
  await page.goto('about:blank'); // a change of the hash alone would not load the portal again
  await page.goto(`/portal#invite=${lapsed.token}`);
  await page.getByRole('button', { name: 'Set up account' }).click();
  await expect(page.getByTestId('portal-error')).toContainText('The invitation is unavailable or has expired.');
  await expect(page.getByText('Ask the person who invited you to send a new invitation.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Set up account' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Partner portal' })).toBeFocused();
  await expect(page).toHaveTitle('Sign in - Partner portal');
  expect(errors).toEqual([]);
  await context.close();
  // the internal admin page (signed-in application, not the portal) lists both accounts
  const admin = await fresh(browser, info);
  await admin.page.addInitScript((company) => { localStorage.setItem('erp.dev.identity', JSON.stringify({ user: 'portal-admin', roles: 'SYSADM', company })); }, String(h.c));
  await admin.page.goto('/admin/portal-users');
  await expect(admin.page.getByRole('heading', { name: 'Portal users' })).toBeVisible();
  await expect(admin.page.getByText(inv.account, { exact: true })).toBeVisible();
  await expect(admin.page.getByText(lapsed.account, { exact: true })).toBeVisible();
  await noOverflow(admin.page);
  expect(admin.errors).toEqual([]);
  await admin.context.close();
});
