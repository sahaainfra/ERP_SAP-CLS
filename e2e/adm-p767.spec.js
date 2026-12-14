// Brief P767: the partner portal's alias `/portal/` (Portal through main.jsx's entry, W12 / M-PORTAL), at desktop, tablet and phone
// (playwright.ctr.config.js). The alias opens the portal as `/portal` does: signed in with a password and an authenticator code, the session held in the
// page only. Each size has its own company (e2e/p764-fixture.js): the procurement manager invites, the system administrator revokes and sends notices.
// Run with --workers=1.
import { test, expect } from '@playwright/test';
import { counterAt, totpAt } from '../src/server/platform/identity/totp.js';
import { PASSWORD, activate, code, endSessions, invite, lapseInvitation, notice, portalOn, revoke, roomInStep, vendorCompany } from './p764-fixture.js';

const watch = (page) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|socket\.io|WebSocket|net::ERR/.test(m.text())) errors.push(m.text().slice(0, 200)); });
  return errors;
};
/** The application's own requests (its session, menu, pages): none may be made from the portal. */
const internal = (page) => {
  const list = [];
  page.on('request', (r) => { if (/\/api\/v1\/(core\/session|ui\/navigation|ui\/page-migration|iam\/auth\/resume)/.test(r.url())) list.push(new URL(r.url()).pathname); });
  return list;
};
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const tall = async (locator) => { const b = await locator.boundingBox(); expect(b, 'drawn').not.toBeNull(); expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44); };
const stored = (page) => page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)]);
const path = (page) => new URL(page.url()).pathname + new URL(page.url()).search + new URL(page.url()).hash;
const field = (page, name) => page.locator(`#portal-${name}`);
const L = (info) => info.project.name[0].toUpperCase();
async function fresh(browser, info, baseURL = info.project.use.baseURL) {
  const { viewport, hasTouch } = info.project.use;
  const context = await browser.newContext({ baseURL, viewport, hasTouch, serviceWorkers: 'block' });
  const page = await context.newPage();
  return { context, page, errors: watch(page), calls: internal(page) };
}
/** Signs in with the current code. A code is taken once: signing the same account in again waits for the authenticator's next step. */
async function signIn(page, acc) {
  await field(page, 'account').fill(acc.account);
  await field(page, 'password').fill(PASSWORD);
  while (acc.used !== undefined && counterAt(Date.now()) <= acc.used) await page.waitForTimeout(1000);
  await roomInStep();
  acc.used = counterAt(Date.now());
  await field(page, 'code').fill(code(acc));
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  // signed in: home, or since P768 the section the address names
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible({ timeout: 15_000 });
}
const signInCard = async (page) => {
  await expect(page.getByRole('heading', { level: 1, name: 'Partner portal' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ambuja Traders' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Sign out' })).toHaveCount(0);
  await expect(page).toHaveTitle('Sign in - Partner portal');
};

test('FR-01 P767 the alias opens the portal as /portal does: signed in there, the address stays, a refresh or a return with Back asks to sign in again and nothing is kept in the browser', async ({ browser, request }, info) => {
  test.setTimeout(180_000);
  const h = await vendorCompany(request, info, `AA${L(info)}`); portalOn(h);
  const acc = await activate(request, await invite(request, h, 'Alias Partner One'));
  await notice(request, h, acc);
  const { page, errors, calls, context } = await fresh(browser, info);
  await page.goto('/portal/');
  await signInCard(page);
  expect(path(page)).toBe('/portal/');
  await expect(page.getByTestId('portal-strayed')).toHaveCount(0); // the alias is the portal's own address
  for (const name of ['account', 'password', 'code']) await tall(field(page, name));
  await tall(page.getByRole('button', { name: 'Sign in', exact: true }));
  await tall(page.getByRole('button', { name: 'Register as a vendor' }));
  await noOverflow(page);
  // a query the sender added stays; the portal ignores it
  await page.goto('/portal/?from=email');
  await signInCard(page);
  expect(path(page)).toBe('/portal/?from=email');
  // signed in at the alias: the company's heading focused, the sections, the address unchanged
  await page.goto('/portal/');
  await signIn(page, acc);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(page).toHaveTitle(/^Home - .+ - Partner portal$/);
  await page.getByRole('button', { name: 'Inbox', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Site access from Monday' })).toBeVisible();
  await page.getByRole('button', { name: 'Documents', exact: true }).click();
  await expect(page.getByText('No documents have been shared with this account.')).toBeVisible();
  for (const label of ['Home', 'My company', 'Inbox', 'Documents', 'Sign out']) await tall(page.getByRole('button', { name: label, exact: true }));
  await noOverflow(page);
  expect(path(page)).toBe('/portal/#documents'); // P768: each section has its own address at the alias too
  expect(await stored(page)).toEqual([]); // the session's token lives in the page only
  // a refresh: signed out, nothing of the session shown; the section stays in the address for when the person signs in (P768)
  await page.reload();
  await signInCard(page);
  expect(path(page)).toBe('/portal/#documents');
  // signed in again, away to another page and Back: the alias again, asking to sign in
  await signIn(page, acc);
  await expect(page.getByText('No documents have been shared with this account.')).toBeVisible();
  await page.goto('/vendor-quote?token=zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz');
  await expect(page.getByTestId('vq-error')).toBeVisible();
  await page.goBack();
  await signInCard(page);
  expect(path(page)).toBe('/portal/#documents');
  expect(calls).toEqual([]);
  expect(errors).toEqual([]);
  await context.close();
});

test('FR-02 P767 an invitation opened at the alias, or at any address under /portal/, is set up at /portal/ with its token out of the address bar; an expired one says what to do', async ({ browser, request }, info) => {
  test.setTimeout(180_000);
  const h = await vendorCompany(request, info, `AB${L(info)}`); portalOn(h);
  const inv = await invite(request, h, 'Alias Partner Two');
  const deep = await invite(request, h, 'Alias Partner Three');
  const lapsed = await invite(request, h, 'Alias Partner Four'); lapseInvitation(lapsed);
  const { page, errors, calls, context } = await fresh(browser, info);
  await page.goto(`/portal/#invite=${inv.token}`);
  await expect(page).toHaveTitle('Activate your invitation - Partner portal');
  expect(path(page)).toBe('/portal/');
  await page.getByRole('button', { name: 'Set up account' }).click();
  await expect(field(page, 'password')).toBeFocused();
  const secret = (await page.locator('code').first().textContent()).trim();
  await field(page, 'password').fill(PASSWORD);
  await roomInStep();
  await field(page, 'code').fill(totpAt(secret, counterAt(Date.now()) - 1));
  await page.locator('#portal-terms').check();
  await page.getByRole('button', { name: 'Activate account' }).click();
  await expect(page.getByRole('status')).toContainText('Account activated');
  await expect(field(page, 'account')).toHaveValue(inv.account);
  expect(path(page)).toBe('/portal/');
  // the invitation under another address: the same card at /portal/, not the application
  await page.goto('about:blank');
  await page.goto(`/portal/documents#invite=${deep.token}`);
  await expect(page).toHaveTitle('Activate your invitation - Partner portal');
  expect(path(page)).toBe('/portal/');
  await expect(page.getByTestId('portal-strayed')).toHaveCount(0);
  await page.getByRole('button', { name: 'Set up account' }).click();
  await expect(field(page, 'password')).toBeFocused();
  // an expired invitation: the server's words, what to do, and the way back to signing in, at the alias
  await page.goto('about:blank');
  await page.goto(`/portal/#invite=${lapsed.token}`);
  await page.getByRole('button', { name: 'Set up account' }).click();
  await expect(page.getByTestId('portal-error')).toContainText('The invitation is unavailable or has expired.');
  await expect(page.getByText('Ask the person who invited you to send a new invitation.')).toBeVisible();
  await page.getByRole('button', { name: 'Back to sign in' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Partner portal' })).toBeFocused();
  await signInCard(page);
  expect(path(page)).toBe('/portal/');
  await noOverflow(page);
  expect(calls).toEqual([]);
  expect(errors).toEqual([]);
  await context.close();
});

test('FR-03 P767 an address under /portal/ that is not the portal opens the portal at /portal/, says so, and never the application or its identity', async ({ browser, request }, info) => {
  test.setTimeout(180_000);
  const h = await vendorCompany(request, info, `AC${L(info)}`); portalOn(h);
  const acc = await activate(request, await invite(request, h, 'Alias Partner Five'));
  for (const [base, label] of [[info.project.use.baseURL, 'development headers'], ['http://localhost:3101', 'sign-in']]) {
    const { page, errors, calls, context } = await fresh(browser, info, base);
    for (const address of ['/portal/documents', '/portal/messages', '/portal/profile/requests', '/portal/invitation', '/portal//', '/portal/index.html', '/portal/documents/1/content']) {
      await page.goto(address);
      await signInCard(page);
      expect(path(page), `${label} ${address}`).toBe('/portal/');
      await expect(page.getByTestId('portal-strayed')).toHaveText('The address you opened is not a page of the portal. Sign in to continue.');
    }
    await noOverflow(page);
    expect(await stored(page)).toEqual([]); // no development identity, no application settings
    expect(calls, label).toEqual([]); // the application's session, menu and sign-in were never asked for
    expect(errors).toEqual([]);
    await context.close();
  }
  // the note goes once the person signs in, and after signing out does not come back
  const { page, errors, context } = await fresh(browser, info);
  await page.goto('/portal/documents');
  await expect(page.getByTestId('portal-strayed')).toBeVisible();
  await signIn(page, acc);
  expect(path(page)).toBe('/portal/');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await signInCard(page);
  await expect(page.getByTestId('portal-strayed')).toHaveCount(0);
  // and in Hindi
  await page.goto('/portal/messages');
  await page.getByRole('combobox').filter({ has: page.getByRole('option', { name: 'English', exact: true }) }).selectOption('hi');
  await expect(page.getByTestId('portal-strayed')).toHaveText('आपने जो पता खोला वह पोर्टल का पेज नहीं है। जारी रखने के लिए साइन इन करें।');
  expect(errors).toEqual([]);
  await context.close();
});

test('FR-04 P767 at the alias a session that ends or is revoked returns to signing in there; the internal admin page stays the application\'s', async ({ browser, request }, info) => {
  test.setTimeout(180_000);
  const h = await vendorCompany(request, info, `AD${L(info)}`); portalOn(h);
  const ended = await activate(request, await invite(request, h, 'Alias Partner Six'));
  const revoked = await activate(request, await invite(request, h, 'Alias Partner Seven'));
  const { page, errors, context } = await fresh(browser, info);
  await page.goto('/portal/');
  await signIn(page, ended);
  endSessions(ended);
  await page.getByRole('button', { name: 'Inbox', exact: true }).click();
  await expect(page.getByTestId('portal-ended')).toHaveText('Your session has ended. Sign in again to continue.');
  await expect(page.getByRole('heading', { level: 1, name: 'Partner portal' })).toBeFocused();
  await signInCard(page);
  expect(path(page)).toBe('/portal/');
  await signIn(page, revoked);
  await revoke(request, h, revoked);
  await page.getByRole('button', { name: 'Documents', exact: true }).click();
  await expect(page.getByTestId('portal-ended')).toBeVisible();
  await signInCard(page);
  expect(path(page)).toBe('/portal/');
  expect(errors).toEqual([]);
  await context.close();
  // the portal administrator's page is the application's, signed in there; it lists both accounts, the revoked one as such
  const admin = await fresh(browser, info);
  await admin.page.addInitScript((company) => { localStorage.setItem('erp.dev.identity', JSON.stringify({ user: 'portal-admin', roles: 'SYSADM', company })); }, String(h.c));
  await admin.page.goto('/admin/portal-users');
  await expect(admin.page.getByRole('heading', { name: 'Portal users' })).toBeVisible();
  await expect(admin.page.getByText(ended.account, { exact: true })).toBeVisible();
  await expect(admin.page.getByText(revoked.account, { exact: true })).toBeVisible();
  await expect(admin.page.locator('main.portal-shell')).toHaveCount(0);
  await noOverflow(admin.page);
  expect(admin.errors).toEqual([]);
  await admin.context.close();
});
