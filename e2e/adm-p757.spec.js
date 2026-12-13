// Parts 02.01 and 03.05 (briefs P757–P758): the shell's entry (`/`, `Shell` in App.jsx) and the sign-in gate (`LoginPage`), on the sign-in
// server (AUTH_MODE=iam, port 3101, scripts/e2e_iam_server.mjs, a fresh database for each run). Its own accounts: gate-<name>-<size>-<d|m>.
import { DatabaseSync } from 'node:sqlite';
import { test, expect } from '@playwright/test';
import { counterAt, totpAt } from '../src/server/platform/identity/totp.js';
import { PASSWORD } from './iam-fixture-password.js';
import { signOut } from './shell-helpers.js';

test.use({ baseURL: 'http://localhost:3101' });

const who = (name, info) => `gate-${name}-${info.project.name}-${info.project.name === 'mobile' ? 'm' : 'd'}`;
const sql = (q, ...a) => { const d = new DatabaseSync('data/e2e-iam.sqlite'); d.exec('PRAGMA busy_timeout = 8000;'); try { d.prepare(q).run(...a); } finally { d.close(); } };
const watch = (page) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|socket\.io|WebSocket|net::ERR/.test(m.text())) errors.push(m.text().slice(0, 200)); });
  return errors;
};
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const tall = async (locator) => { const b = await locator.boundingBox(); expect(b, 'drawn').not.toBeNull(); expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44); };
const focused = (page) => page.evaluate(() => { const a = document.activeElement; return a ? `${a.tagName.toLowerCase()}${a.getAttribute('name') ? `[name=${a.getAttribute('name')}]` : ''}${a.id ? `#${a.id}` : ''}` : null; });
const submitButton = (page) => page.locator('.login-page button[type=submit]');
const failure = async (page) => ((await page.getByTestId('login-error').textContent()) ?? '').replace(/\s*\([0-9a-f-]{36}\)$/, '');
async function signIn(page, username, password = PASSWORD) {
  await page.getByLabel(/^Username, email or mobile/).fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await submitButton(page).click();
}
const signedIn = (page) => expect(page.locator('#sh-nav')).toBeAttached({ timeout: 20_000 });
const pageHeadingFocused = (page) => expect.poll(() => page.evaluate(() => { const a = document.activeElement; return a ? `${a.tagName.toLowerCase()}${a.closest('#main') ? ' in main' : ''} ${(a.textContent ?? '').trim().slice(0, 40)}` : 'none'; }), { timeout: 10_000 }).toMatch(/^h1 in main /);

test('FR-01 FR-02 P758 sign-in gate for the IT administrator: checked fields, one answer for every refusal, busy, the second step, language', async ({ page }, info) => {
  test.setTimeout(120_000);
  const errors = watch(page);
  const logins = [];
  page.on('request', (r) => { if (r.url().includes('/iam/auth/login')) logins.push(r.url()); });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
  await expect(page).toHaveTitle('Sign in - ERP');
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('en');
  expect(await focused(page)).toBe('input[name=username]');
  for (const target of [page.getByRole('button', { name: 'English' }), page.getByRole('button', { name: 'हिन्दी' }), page.getByRole('button', { name: 'Forgot password?' }), page.locator('.login-page label.check'), submitButton(page)]) await tall(target);

  // nothing typed: the field is named, marked and focused, and nothing is sent
  await submitButton(page).click();
  await expect(page.getByTestId('login-error')).toHaveText('Username, email or mobile is needed.');
  await expect(page.getByLabel(/^Username, email or mobile/)).toHaveAttribute('aria-invalid', 'true');
  expect(await focused(page)).toBe('input[name=username]');
  await page.getByLabel(/^Username, email or mobile/).fill(who('it', info));
  await submitButton(page).click();
  await expect(page.getByTestId('login-error')).toHaveText('Password is needed.');
  expect(await focused(page)).toBe('input[name=password]');
  expect(logins).toEqual([]);

  // a wrong password and a disabled account get the same answer, and the answer takes the focus
  await signIn(page, who('staff', info), 'Wrong-Password-1');
  await expect(page.getByTestId('login-error')).toBeVisible({ timeout: 20_000 });
  const known = await failure(page);
  expect(await focused(page)).toBe('p#login-error');
  await signIn(page, who('off', info));
  await expect.poll(() => failure(page), { timeout: 20_000 }).toBe(known);
  expect(known).not.toMatch(/disabled|suspend|inactive|exist|wrong password/i);
  await expect(submitButton(page)).not.toHaveAttribute('aria-disabled', 'true', { timeout: 20_000 });

  // the connection lost: said, and focused
  await page.route('**/api/v1/iam/auth/login', (r) => r.abort('internetdisconnected'));
  await signIn(page, who('it', info));
  await expect(page.getByTestId('login-error')).toContainText('Cannot reach the server. Check your connection and try again.');
  await page.unroute('**/api/v1/iam/auth/login');
  await expect(submitButton(page)).not.toHaveAttribute('aria-disabled', 'true', { timeout: 20_000 });

  // working: the button says so and cannot be pressed twice
  await page.route('**/api/v1/iam/auth/login', async (r) => { await new Promise((res) => { setTimeout(res, 1500); }); await r.continue(); });
  const sent = logins.length;
  await signIn(page, who('it', info));
  await expect(submitButton(page)).toHaveText('Signing in…');
  await expect(submitButton(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(submitButton(page)).toHaveAttribute('aria-busy', 'true');
  await expect(submitButton(page)).toBeFocused(); // the focus stays on the button while it works
  await submitButton(page).click(); // a second press while it works sends nothing more

  // the privileged role sets up its second step: the tab names the step; an empty code is checked; the backup codes, then the page
  await expect(page.getByRole('heading', { level: 1, name: 'Set up your authenticator' })).toBeVisible({ timeout: 20_000 });
  expect(logins.length).toBe(sent + 1);
  await page.unroute('**/api/v1/iam/auth/login');
  await expect(page).toHaveTitle('Set up your authenticator - ERP');
  await submitButton(page).click();
  await expect(page.getByTestId('login-error')).toHaveText('Code is needed.');
  const secret = (await page.getByTestId('totp-secret').textContent()).trim();
  await page.getByLabel('Code', { exact: true }).fill(totpAt(secret, counterAt(Date.now())));
  await submitButton(page).click();
  await expect(page.getByTestId('backup-codes')).toBeVisible({ timeout: 20_000 });
  await expect(page).toHaveTitle('Save your backup codes - ERP');
  await page.getByRole('button', { name: 'I have saved these codes' }).click();
  await signedIn(page);
  await pageHeadingFocused(page);
  await noOverflow(page);
  expect(errors).toEqual([]);
});

test('P758 Hindi: the page and the tab in Hindi, with its language; English again', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'हिन्दी' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'साइन इन करें' })).toBeVisible();
  await expect(page).toHaveTitle('साइन इन करें - ERP');
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('hi');
  await submitButton(page).click();
  await expect(page.getByTestId('login-error')).toHaveText('यूज़रनेम, ईमेल या मोबाइल भरें।');
  await tall(page.getByRole('button', { name: 'पासवर्ड भूल गए?' }));
  await expect(page.getByRole('button', { name: 'English' })).toHaveAttribute('lang', 'en'); // the way back reads in its own language
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page).toHaveTitle('Sign in - ERP');
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('en');
  await noOverflow(page);
  expect(errors).toEqual([]);
});

test('FR-02 P757 authorized staff and a field user: a deep link kept through sign-in, refresh, the landing page, Back after signing out', async ({ page }, info) => {
  test.setTimeout(120_000);
  const errors = watch(page);
  // the address with its filter is kept through the sign-in; the page's heading gets the focus
  await page.goto('/account/sessions?tab=devices');
  await expect(page).toHaveTitle('Sign in - ERP'); // not the name of a page nobody is signed in to yet
  await signIn(page, who('staff', info));
  await signedIn(page);
  await expect(page).toHaveURL(/\/account\/sessions\?tab=devices$/);
  await expect(page.getByRole('heading', { level: 1, name: /Sessions/ })).toBeVisible();
  await pageHeadingFocused(page);

  // a refresh keeps the person and the address
  await page.reload();
  await signedIn(page);
  await expect(page).toHaveURL(/\/account\/sessions\?tab=devices$/);
  await expect(page.locator('.login-page')).toHaveCount(0);

  // a second page opened from the app, then signing out: said as the person's own act; Back does not show the first page again
  await page.evaluate(() => { window.history.pushState(null, '', '/account/profile'); window.dispatchEvent(new PopStateEvent('popstate')); });
  await expect(page).toHaveURL(/\/account\/profile$/);
  await expect(page.getByText('Your active sessions')).toHaveCount(0);
  await signOut(page);
  await expect(page.getByRole('status').filter({ hasText: 'You signed out.' })).toBeVisible();
  await expect(page).toHaveTitle('Sign in - ERP');
  await page.goBack();
  await expect(page).toHaveURL(/\/account\/sessions\?tab=devices$/);
  await expect(page.locator('.login-page')).toBeVisible();
  await expect(page.getByText('Your active sessions')).toHaveCount(0);
  await expect(page.locator('#sh-nav')).toHaveCount(0);

  // a field user lands on the field home from the entry address
  await page.goto('/');
  await signIn(page, who('field', info));
  await signedIn(page);
  await expect(page).toHaveURL(/\/field$/);
  await pageHeadingFocused(page);
  await noOverflow(page);
  expect(errors).toEqual([]);
});

test('FR-04 P757 recovery: a session that ended returns to its page, an unreachable server, roles taken away', async ({ browser }, info) => {
  test.setTimeout(150_000);
  // the service worker's kept copy of the session would answer for the server: this person has none
  const context = await browser.newContext({ baseURL: 'http://localhost:3101', viewport: info.project.use.viewport, hasTouch: info.project.use.hasTouch, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = watch(page);

  // the session ends on the server while a page is open (an administrator's forced sign-out): the sign-in says so, and signing in goes back to that page
  await page.goto('/account/profile');
  await signIn(page, who('exp', info));
  await signedIn(page);
  sql("UPDATE iam_sessions SET revoked_at = ?, revoked_reason = 'admin', revoked_by = 'e2e' WHERE revoked_at IS NULL AND user_id = (SELECT id FROM iam_users WHERE username = ?)", new Date().toISOString(), who('exp', info));
  await page.evaluate(() => { window.history.pushState(null, '', '/account/sessions'); window.dispatchEvent(new PopStateEvent('popstate')); });
  await expect(page.getByRole('status').filter({ hasText: 'You were signed out. Sign in again to go back to the page you were on.' })).toBeVisible({ timeout: 20_000 });
  await expect(page).toHaveTitle('Sign in - ERP');
  await signIn(page, who('exp', info));
  await signedIn(page);
  await expect(page).toHaveURL(/\/account\/sessions$/);
  await expect(page.getByRole('heading', { level: 1, name: /Sessions/ })).toBeVisible();

  // the server cannot be reached: one task, focused, with Try again and Sign out; nothing of the pages behind it
  const down = (r) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'The service is unavailable.' } }) });
  await page.route('**/api/v1/core/session', down);
  await page.reload();
  await expect(page.getByTestId('shell-unreachable')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('heading', { level: 1, name: 'Could not reach the server' })).toBeFocused();
  await expect(page).toHaveTitle('Could not reach the server - ERP');
  await expect(page.getByTestId('shell-unreachable')).toContainText('The server did not answer, so no page can open.');
  await expect(page.locator('#sh-nav')).toHaveCount(0);
  await tall(page.getByRole('button', { name: 'Try again' }));
  await tall(page.getByRole('button', { name: 'Sign out' }));
  await noOverflow(page);
  await page.unroute('**/api/v1/core/session', down);
  await page.getByRole('button', { name: 'Try again' }).click();
  await signedIn(page);
  await expect(page).toHaveURL(/\/account\/sessions$/);
  await page.getByRole('button', { name: /^Account menu for/ }).or(page.getByTestId('user-menu')).first().waitFor();
  await signOut(page);
  await expect(page.getByRole('status').filter({ hasText: 'You signed out.' })).toBeVisible();

  // the roles are taken away between visits: the person reaches only the welcome page, never the page they asked for
  await page.goto('/site/dprs');
  await signIn(page, who('revoke', info));
  await signedIn(page);
  await expect(page).toHaveURL(/\/site\/dprs/);
  sql("UPDATE iam_users SET roles_json = '[]' WHERE username = ?", who('revoke', info));
  await page.reload();
  await signedIn(page);
  await expect(page).toHaveURL(/\/welcome$/);
  await expect(page.locator('#sh-nav').getByRole('link', { name: /DPR|Daily progress/i })).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText(/Daily progress reports?\b.*\bNew/i);
  expect(errors).toEqual([]);
  await context.close();
});
