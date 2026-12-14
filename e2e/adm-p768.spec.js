// Round P768: the follow-ups to P764–P767 on the partner portal (`/portal`, Portal, its workspaces and VendorRegistration, W12 / M-PORTAL) and on the
// vendor links (`/vendor-quote`, `/vendor-po`, W07 / M-PROC), at desktop, tablet and phone (playwright.ctr.config.js). The portal is signed in with a
// password and an authenticator code, the session held in the page only; the vendor links by the token in the address. Each size has its own company
// (e2e/p764-fixture.js). Run with --workers=1.
import { test, expect } from '@playwright/test';
import { counterAt, totpAt } from '../src/server/platform/identity/totp.js';
import { PASSWORD, activate, code, endSessions, invite, lapseInvitation, notice, order, portalOn, rfq, roomInStep, vendorCompany } from './p764-fixture.js';

const TOO_MANY = 'Too many attempts came from your connection. Wait a minute, then try again.';
const UNREACHABLE = 'Could not reach the portal. Check your connection and try again.';
const LOST = 'This page was opened again, so your invitation is no longer on it. To set up your account, open the link in your invitation message again.';
const busy429 = (r) => r.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ error: { code: 'RATE_LIMITED', message: 'Too many attempts from this address. Wait a minute and try again.', correlationId: 'spec-429' } }) });
const down = (r) => r.abort('internetdisconnected');
const watch = (page) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|socket\.io|WebSocket|net::ERR/.test(m.text())) errors.push(m.text().slice(0, 200)); });
  return errors;
};
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const tall = async (locator) => { const b = await locator.boundingBox(); expect(b, 'drawn').not.toBeNull(); expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44); };
const stored = (page) => page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)]);
const path = (page) => { const u = new URL(page.url()); return u.pathname + u.search + u.hash; };
const field = (page, name) => page.locator(`#portal-${name}`);
const reg = (page, name) => page.locator(`#reg-${name}`);
const L = (info) => info.project.name[0].toUpperCase();
const button = (page, name) => page.getByRole('button', { name, exact: true });
async function fresh(browser, info) {
  const { viewport, hasTouch, baseURL } = info.project.use;
  const context = await browser.newContext({ baseURL, viewport, hasTouch, serviceWorkers: 'block' });
  const page = await context.newPage();
  return { context, page, errors: watch(page) };
}
/** Signs in with the current code. A code is taken once: signing the same account in again waits for the authenticator's next step. */
async function signIn(page, acc) {
  await field(page, 'account').fill(acc.account);
  await field(page, 'password').fill(PASSWORD);
  while (acc.used !== undefined && counterAt(Date.now()) <= acc.used) await page.waitForTimeout(1000);
  await roomInStep();
  acc.used = counterAt(Date.now());
  await field(page, 'code').fill(code(acc));
  await button(page, 'Sign in').click();
  await expect(button(page, 'Sign out')).toBeVisible({ timeout: 15_000 }); // signed in: home, or the section the address asked for
}
const signInCard = async (page) => {
  await expect(page.getByRole('heading', { level: 1, name: 'Partner portal' })).toBeVisible();
  await expect(button(page, 'Sign in')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ambuja Traders' })).toHaveCount(0);
  await expect(button(page, 'Sign out')).toHaveCount(0);
};
const inbox = (page) => expect(page.getByRole('heading', { name: 'Site access from Monday' })).toBeVisible();
const documents = (page) => expect(page.getByText('No documents have been shared with this account.')).toBeVisible();

test('FR-01 P768 a workspace whose session ends returns to signing in like the rest of the portal; a request it cannot make is said in the portal\'s words', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const h = await vendorCompany(request, info, `FA${L(info)}`); portalOn(h);
  await rfq(request, h);
  const one = await activate(request, await invite(request, h, 'Follow-up Partner One'));
  const two = await activate(request, await invite(request, h, 'Follow-up Partner Two'));
  const { page, errors, context } = await fresh(browser, info);
  await page.goto('/portal');
  // RFQs: the session ends while the list is open, and the next request finds it gone
  await signIn(page, one);
  await button(page, 'RFQs & Quotations').click();
  await expect(page.getByRole('button', { name: /^RFQ\// }).first()).toBeVisible();
  // a request that cannot be made, and one refused for too many attempts, are said as such; the workspace stays
  await page.route('**/api/v1/portal/supplier/rfqs/*', down);
  await page.getByRole('button', { name: /^RFQ\// }).first().click();
  await expect(page.getByRole('alert').filter({ hasText: UNREACHABLE })).toBeVisible();
  await page.unroute('**/api/v1/portal/supplier/rfqs/*');
  await page.route('**/api/v1/portal/supplier/rfqs/*', busy429);
  await page.getByRole('button', { name: /^RFQ\// }).first().click();
  await expect(page.getByRole('alert').filter({ hasText: TOO_MANY })).toBeVisible();
  await page.unroute('**/api/v1/portal/supplier/rfqs/*');
  endSessions(one);
  await page.getByRole('button', { name: /^RFQ\// }).first().click();
  await expect(page.getByTestId('portal-ended')).toHaveText('Your session has ended. Sign in again to continue.');
  await expect(page.getByRole('heading', { level: 1, name: 'Partner portal' })).toBeFocused();
  await signInCard(page);
  await expect(page.getByText('Sign in to the portal.')).toHaveCount(0); // the server's words, in a workspace that was still drawn, before P768
  expect(path(page)).toBe('/portal');
  // orders: the session is gone before the workspace loads
  await signIn(page, two);
  endSessions(two);
  await button(page, 'Purchase Orders & ASN').click();
  await expect(page.getByTestId('portal-ended')).toBeVisible();
  await signInCard(page);
  expect(path(page)).toBe('/portal');
  await expect(field(page, 'account')).toBeVisible();
  await tall(field(page, 'account'));
  await noOverflow(page);
  expect(errors).toEqual([]);
  await context.close();
});

test('FR-02 P768 each section has its own address: Back and Forward move between the sections, a section asked for before signing in opens once signed in, and nothing is kept in the browser', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const h = await vendorCompany(request, info, `FB${L(info)}`); portalOn(h);
  const acc = await activate(request, await invite(request, h, 'Follow-up Partner Three'));
  await notice(request, h, acc);
  const { page, errors, context } = await fresh(browser, info);
  await page.goto('/portal');
  await signIn(page, acc);
  expect(path(page)).toBe('/portal');
  await button(page, 'Inbox').click();
  await inbox(page);
  expect(path(page)).toBe('/portal#messages');
  await expect(page).toHaveTitle(/^Inbox - .+ - Partner portal$/);
  await button(page, 'Documents').click();
  await documents(page);
  expect(path(page)).toBe('/portal#documents');
  // Back: the section before, its heading focused and its title in the tab; Back again: home; Forward: the section again
  await page.goBack();
  await inbox(page);
  expect(path(page)).toBe('/portal#messages');
  await expect(page).toHaveTitle(/^Inbox - .+ - Partner portal$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await page.goBack();
  await expect(page).toHaveTitle(/^Home - .+ - Partner portal$/);
  expect(path(page)).toBe('/portal');
  await page.goForward();
  await inbox(page);
  expect(path(page)).toBe('/portal#messages');
  // pressing the section already open adds no address
  await button(page, 'Inbox').click();
  await page.goBack();
  expect(path(page)).toBe('/portal');
  await page.goForward();
  expect(await stored(page)).toEqual([]);
  // a refresh asks to sign in again, and signing in returns to the section
  await page.reload();
  await signInCard(page);
  expect(path(page)).toBe('/portal#messages');
  await signIn(page, acc);
  await inbox(page);
  expect(path(page)).toBe('/portal#messages');
  await expect(page).toHaveTitle(/^Inbox - .+ - Partner portal$/);
  // signing out leaves the section's address; Back after it shows nothing of the session
  await page.getByRole('button', { name: 'Sign out' }).click();
  await signInCard(page);
  expect(path(page)).toBe('/portal');
  await page.goBack();
  await signInCard(page);
  // an address that names no section opens home, and the address says home
  await page.goto('about:blank');
  await page.goto('/portal#nowhere');
  await signIn(page, acc);
  await expect(page).toHaveTitle(/^Home - .+ - Partner portal$/);
  expect(path(page)).toBe('/portal');
  // and at the alias
  await page.goto('about:blank');
  await page.goto('/portal/#documents');
  await signIn(page, acc);
  await documents(page);
  expect(path(page)).toBe('/portal/#documents');
  for (const label of ['Home', 'My company', 'Inbox', 'Documents', 'Sign out']) await tall(button(page, label));
  await noOverflow(page);
  expect(errors).toEqual([]);
  await context.close();
});

test('FR-03 P768 an invitation page opened again says to open the invitation link again; the token is not kept, and a used invitation says nothing', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const h = await vendorCompany(request, info, `FC${L(info)}`); portalOn(h);
  const inv = await invite(request, h, 'Follow-up Invitee One');
  const used = await invite(request, h, 'Follow-up Invitee Two');
  const lapsed = await invite(request, h, 'Follow-up Invitee Three'); lapseInvitation(lapsed);
  const { page, errors, context } = await fresh(browser, info);
  await page.goto(`/portal#invite=${inv.token}`);
  await expect(page).toHaveTitle('Activate your invitation - Partner portal');
  expect(path(page)).toBe('/portal');
  await page.reload();
  await signInCard(page);
  await expect(page.getByTestId('portal-invitation-lost')).toHaveText(LOST);
  expect(page.url()).not.toContain(inv.token);
  expect(JSON.stringify(await page.evaluate(() => window.history.state))).not.toContain(inv.token);
  expect(await stored(page)).toEqual([]);
  await page.reload(); // still said on a second reload
  await expect(page.getByTestId('portal-invitation-lost')).toBeVisible();
  // in Hindi
  await page.getByRole('combobox').filter({ has: page.getByRole('option', { name: 'English', exact: true }) }).selectOption('hi');
  await expect(page.getByTestId('portal-invitation-lost')).toHaveText('यह पेज फिर से खोला गया, इसलिए आपका आमंत्रण अब इस पर नहीं है। अपना खाता सेट करने के लिए, अपने आमंत्रण संदेश का लिंक फिर से खोलें।');
  await page.getByRole('combobox').filter({ has: page.getByRole('option', { name: 'English', exact: true }) }).selectOption('en');
  // opening the link again sets the account up as before
  await page.goto('about:blank');
  await page.goto(`/portal#invite=${inv.token}`);
  await expect(page).toHaveTitle('Activate your invitation - Partner portal');
  await expect(page.getByTestId('portal-invitation-lost')).toHaveCount(0);
  // an expired invitation's Back to sign in leaves it: a reload is then a plain sign-in
  await page.goto('about:blank');
  await page.goto(`/portal#invite=${lapsed.token}`);
  await page.getByRole('button', { name: 'Set up account' }).click();
  await expect(page.getByTestId('portal-error')).toContainText('The invitation is unavailable or has expired.');
  await page.getByRole('button', { name: 'Back to sign in' }).click();
  await signInCard(page);
  await page.reload();
  await signInCard(page);
  await expect(page.getByTestId('portal-invitation-lost')).toHaveCount(0);
  // an invitation used to activate the account: a reload is a plain sign-in
  await page.goto('about:blank');
  await page.goto(`/portal#invite=${used.token}`);
  await page.getByRole('button', { name: 'Set up account' }).click();
  const secret = (await page.locator('code').first().textContent()).trim();
  await field(page, 'password').fill(PASSWORD);
  await roomInStep();
  await field(page, 'code').fill(totpAt(secret, counterAt(Date.now()) - 1));
  await page.locator('#portal-terms').check();
  await page.getByRole('button', { name: 'Activate account' }).click();
  await expect(page.getByRole('status')).toContainText('Account activated');
  await page.reload();
  await signInCard(page);
  await expect(page.getByTestId('portal-invitation-lost')).toHaveCount(0);
  await noOverflow(page);
  expect(errors).toEqual([]);
  await context.close();
});

test('FR-04 P768 the vendor registration form is checked on the page: each problem by its field, the first focused, a second press ignored, and failures said in the portal\'s words', async ({ browser }, info) => {
  test.setTimeout(180_000);
  const { page, errors, context } = await fresh(browser, info);
  const sent = [];
  page.on('request', (r) => { if (/\/api\/v1\/portal\/registrations/.test(r.url())) sent.push(r.url()); });
  await page.goto('/portal');
  await page.getByRole('button', { name: 'Register as a vendor' }).click();
  await expect(page).toHaveTitle('Register as a vendor - Partner portal');
  expect(await page.locator('main form:not([novalidate])').count()).toBe(0);
  // empty: six fields named, the first focused, nothing sent
  await button(page, 'Submit for approval').click();
  await expect(reg(page, 'companyCode')).toBeFocused();
  for (const name of ['companyCode', 'legalName', 'contactName', 'email', 'address', 'stateCode']) {
    await expect(reg(page, name)).toHaveAttribute('aria-invalid', 'true');
    await expect(reg(page, name)).toHaveAttribute('aria-describedby', `reg-${name}-error`);
    await expect(page.locator(`#reg-${name}-error`)).toBeVisible();
  }
  await expect(reg(page, 'pan')).not.toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#reg-companyCode-error')).toHaveText('Enter the ERP company code you were given.');
  // one wrong field: only it is named and focused
  await reg(page, 'companyCode').fill('ANY');
  await reg(page, 'legalName').fill('Sai Builders Supply');
  await reg(page, 'contactName').fill('Ravi');
  await reg(page, 'email').fill('ravi-at-example');
  await reg(page, 'address').fill('Plot 4, MIDC, Pune');
  await reg(page, 'stateCode').fill('27');
  await button(page, 'Submit for approval').click();
  await expect(reg(page, 'email')).toBeFocused();
  await expect(page.locator('#reg-email-error')).toHaveText('Enter an email address, such as name@example.com.');
  await expect(page.locator('main [aria-invalid=true]')).toHaveCount(1);
  expect(sent).toEqual([]);
  // the receipt form has its own check
  await button(page, 'Check status').click();
  await expect(reg(page, 'receipt')).toBeFocused();
  await expect(page.locator('#reg-receipt-error')).toHaveText('Enter the access receipt you were given when you registered.');
  expect(sent).toEqual([]);
  await reg(page, 'email').fill('ravi@example.in');
  // too many attempts: one request for two presses, the button busy while it works, then said as such and focused
  await page.route('**/api/v1/portal/registrations', async (r) => { await new Promise((res) => { setTimeout(res, 800); }); await busy429(r); });
  await button(page, 'Submit for approval').click();
  await expect(button(page, 'Submit for approval')).toHaveAttribute('aria-busy', 'true');
  await button(page, 'Submit for approval').click({ force: true }); // aria-disabled: Playwright would otherwise wait for the first press to finish
  await expect(page.getByTestId('registration-error')).toContainText(TOO_MANY);
  await expect(page.getByTestId('registration-error')).toBeFocused();
  expect(sent).toHaveLength(1);
  await page.unroute('**/api/v1/portal/registrations');
  // no connection
  await page.route('**/api/v1/portal/registrations', down);
  await button(page, 'Submit for approval').click();
  await expect(page.getByTestId('registration-error')).toContainText(UNREACHABLE);
  await page.unroute('**/api/v1/portal/registrations');
  // the server's own answer stays the server's
  await reg(page, 'companyCode').fill('NO-SUCH-COMPANY');
  await button(page, 'Submit for approval').click();
  await expect(page.getByTestId('registration-error')).toContainText('Vendor registration is unavailable.');
  await expect(page.getByTestId('registration-error')).toBeFocused();
  // a server answer about a field is said by the field
  await page.route('**/api/v1/portal/registrations', (r) => r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: { code: 'VALIDATION_ERROR', message: 'Check the details.', details: [{ field: 'pan', message: 'Too big: expected string to have <=10 characters' }] } }) }));
  await button(page, 'Submit for approval').click();
  await expect(reg(page, 'pan')).toBeFocused();
  await expect(reg(page, 'pan')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#reg-pan-error')).toHaveText('Too big: expected string to have <=10 characters');
  await page.unroute('**/api/v1/portal/registrations');
  for (const name of ['Submit for approval', 'Check status', 'Back to sign in']) await tall(button(page, name));
  for (const name of ['companyCode', 'email', 'stateCode', 'receipt']) await tall(reg(page, name));
  await noOverflow(page);
  // in Telugu
  await page.getByRole('combobox').filter({ has: page.getByRole('option', { name: 'English', exact: true }) }).selectOption('te');
  await reg(page, 'stateCode').fill('');
  await page.locator('main form').first().locator('button[type=submit]').click();
  await expect(page.locator('#reg-stateCode-error')).toHaveText('2 లేదా 3 అక్షరాల రాష్ట్ర కోడ్‌ను నమోదు చేయండి.');
  expect(errors).toEqual([]);
  await context.close();
});

test('FR-05 P768 too many attempts are said as such on the portal\'s sign-in and on the vendor links, not as a lost connection; Try again recovers', async ({ browser, request }, info) => {
  test.setTimeout(240_000);
  const h = await vendorCompany(request, info, `FE${L(info)}`); portalOn(h);
  const acc = await activate(request, await invite(request, h, 'Follow-up Partner Four'));
  const { page, errors, context } = await fresh(browser, info);
  // the portal's sign-in
  await page.goto('/portal');
  await page.route('**/api/v1/portal/session', busy429);
  await field(page, 'account').fill(acc.account);
  await field(page, 'password').fill(PASSWORD);
  await field(page, 'code').fill(code(acc));
  await button(page, 'Sign in').click();
  await expect(page.getByTestId('portal-error')).toContainText(TOO_MANY);
  await expect(page.getByTestId('portal-error')).not.toContainText('Could not reach');
  await page.unroute('**/api/v1/portal/session');
  // the quotation link: opening, then sending
  const q = await rfq(request, h);
  await page.route('**/api/v1/proc/vendor-quote/*', busy429);
  await page.goto(q.a.path);
  await expect(page.getByTestId('vq-unreachable')).toContainText('Too many attempts came from your connection, so this was not done.');
  await expect(page).toHaveTitle('Too many attempts - ERP');
  await page.unroute('**/api/v1/proc/vendor-quote/*');
  await page.getByTestId('vq-retry').click();
  await expect(page.getByTestId('vq-rate').first()).toBeVisible();
  await page.route('**/api/v1/proc/vendor-quote/*/submit', busy429);
  await page.getByTestId('vq-rate').first().fill('380');
  await page.getByTestId('vq-submit').click();
  await expect(page.getByTestId('vq-form-error')).toContainText('Too many attempts came from your connection, so this was not done.');
  await expect(page.getByTestId('vq-rate').first()).toHaveValue('380'); // the entries are kept
  await page.unroute('**/api/v1/proc/vendor-quote/*/submit');
  // the order link: opening, then acknowledging
  const o = await order(request, h);
  await page.route('**/api/v1/proc/vendor-po/*', busy429);
  await page.goto(o.path);
  await expect(page.getByTestId('vp-unreachable')).toContainText('Too many attempts came from your connection, so this was not done.');
  await expect(page).toHaveTitle('Too many attempts - ERP');
  await tall(page.getByTestId('vp-retry'));
  await page.unroute('**/api/v1/proc/vendor-po/*');
  await page.getByTestId('vp-retry').click();
  await page.route('**/api/v1/proc/vendor-po/*/acknowledge', busy429);
  await page.getByTestId('vp-ack').click();
  await expect(page.getByTestId('vp-error')).toContainText('Too many attempts came from your connection, so this was not done.');
  await page.unroute('**/api/v1/proc/vendor-po/*/acknowledge');
  // a lost connection is still said as one
  await page.route('**/api/v1/proc/vendor-po/*/acknowledge', down);
  await page.getByTestId('vp-ack').click();
  await expect(page.getByTestId('vp-error')).toContainText('Could not reach the server, so nothing was sent.');
  await noOverflow(page);
  expect(errors).toEqual([]);
  await context.close();
});
