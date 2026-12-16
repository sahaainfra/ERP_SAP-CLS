import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { openDatabase } from '../src/server/platform/db/index.js';
import { identityOf } from '../src/server/platform/identity/index.js';
import { createUserStore } from '../src/server/modules/iam/users.js';
import { counterAt, totpAt } from '../src/server/platform/identity/totp.js';
import { isolatedCompany } from './fixtures.js';
import { menu } from './shell-helpers.js';

test.use({ baseURL: 'http://localhost:3101', serviceWorkers: 'block', trace: 'off' });

async function signIn(page, roles = ['ITADM']) {
  const username = 'security-' + randomUUID().slice(0, 8);
  const password = `Test-9-${randomUUID()}`;
  const db = openDatabase('data/e2e-iam.sqlite');
  try {
    await createUserStore({ db, identity: identityOf(db) }).create({
      username, password, companyId: 1, displayName: 'Security operator', roles,
    });
  } finally { db.close(); }
  const device = { deviceId: username + '-device', deviceName: 'Security test' };
  const post = async (path, data) => {
    const response = await page.request.post('/api/v1/iam/auth/' + path, { data });
    expect(response.ok()).toBeTruthy();
    return (await response.json()).data;
  };
  const login = await post('login', { username, password, ...device });
  if (!login.challengeToken) return password;
  const { challengeToken } = login;
  const { secret } = await post('mfa/enrol/begin', { challengeToken });
  await post('mfa/enrol/confirm', { challengeToken, code: totpAt(secret, counterAt(Date.now())), ...device });
  return password;
}

test('ITADM opens Security & MFA from the menu and directly', async ({ page }, info) => {
  await signIn(page);
  await page.goto('/');
  await (await menu(page)).getByRole('link', { name: 'Security & MFA', exact: true }).click();
  await expect(page).toHaveURL(/\/account\/security$/);
  await page.reload();
  await expect(page.getByTestId('backup-left')).toHaveText('10');
  await expect(page.getByRole('form', { name: 'Change password' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove', exact: true })).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  for (const action of await page.locator('.account-security button').all()) {
    const box = await action.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
  }
  if (process.env.SECURITY_CAPTURE_PREFIX) await page.screenshot({ path: process.env.SECURITY_CAPTURE_PREFIX + '-' + info.project.name + '.png' });
});

test('a signed-in onboarding user can manage their own security', async ({ page }) => {
  await signIn(page, []);
  const profile = page.waitForResponse(res => new URL(res.url()).pathname === '/api/v1/iam/me' && res.ok());
  await page.goto('/account/security');
  expect((await (await profile).json()).data.onboarding).toBe(true);
  await expect(page.getByRole('form', { name: 'Change password' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Set up an authenticator app' })).toBeVisible();
});

test('optional authenticator enrolment, backup rotation and removal', async ({ page }) => {
  await signIn(page, ['PM']);
  await page.goto('/account/security');
  const enrol = page.getByRole('button', { name: 'Set up an authenticator app' });
  await enrol.click();
  const secret = await page.getByTestId('totp-secret').innerText();
  await page.getByLabel('Code from the app').fill(totpAt(secret, counterAt(Date.now())));
  await page.getByRole('button', { name: 'Confirm', exact: true }).click();
  const codes = page.getByTestId('backup-codes').locator('li');
  await expect(codes).toHaveCount(10);
  const first = await codes.first().innerText();
  await page.getByRole('button', { name: 'New backup codes' }).click();
  await expect(codes.first()).not.toHaveText(first);
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(enrol).toBeVisible();
  await expect(codes).toHaveCount(0);
});

test('password validation, interrupted submission and single retry', async ({ page }) => {
  const password = await signIn(page);
  await page.goto('/account/security');
  const form = page.getByRole('form', { name: 'Change password' });
  const save = form.getByRole('button');
  const current = form.getByLabel('Current password');
  const next = form.getByLabel('New password');
  await expect(form.getByRole('alert')).toHaveCount(0);
  await save.click();
  await expect(form.getByRole('alert')).toBeFocused();
  await form.getByRole('link', { name: /Current password/i }).click();
  await expect(current).toBeFocused();
  await current.fill(password);
  await next.fill('Updated-Excavator-39-Pw');
  const path = '**/api/v1/iam/auth/password/change';
  await page.route(path, route => route.abort(), { times: 1 });
  await save.click();
  await expect(form.getByRole('alert')).toBeVisible();
  await expect(next).toHaveValue('Updated-Excavator-39-Pw');
  let requests = 0;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route(path, async route => {
    requests++;
    await gate;
    await route.continue();
  });
  await save.click();
  try {
    await expect(save).toBeDisabled();
    await form.evaluate(el => el.requestSubmit());
  } finally { release(); }
  await expect(page.getByTestId('password-notice')).toContainText('Password changed');
  await expect(current).toHaveValue('');
  await expect(next).toHaveValue('');
  expect(requests).toBe(1);
});

test('phone verification preserves the selected channel and number across retry', async ({ page }) => {
  await signIn(page);
  await page.goto('/account/security');
  const phone = page.locator('input[name=phone]');
  const channel = page.locator('select[name=channel]');
  const send = page.getByRole('button', { name: 'Send a code' });
  await channel.selectOption('whatsapp');
  await phone.fill('123');
  await send.click();
  await expect(phone).toHaveAttribute('aria-invalid', 'true');
  await phone.fill('+919876543210');
  await page.route('**/api/v1/iam/me/mfa/phone/begin', async route => {
    expect(route.request().postDataJSON()).toEqual({ phone: '+919876543210', channel: 'whatsapp' });
    await route.fulfill({ json: { data: { sent: true } } });
  });
  await send.click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(phone).toHaveValue('+919876543210');
  await expect(channel).toHaveValue('whatsapp');
  await send.click();
  await page.locator('input[name=code]').fill('123456');
  await page.route('**/api/v1/iam/me/mfa/phone/confirm', route => route.fulfill({ json: { data: {} } }));
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Phone verified.' })).toBeVisible();
  await expect(phone).toHaveValue('');
});

test.describe('Company flag', () => {
  test.use({ baseURL: 'http://localhost:3100' });
  test('company policy hides the menu entry and gates the direct route', async ({ page }, info) => {
    const company = await isolatedCompany(page.request, 'P030', info);
    const off = await page.request.patch('/api/v1/core/feature-flags/ff.iam.p0201', {
      headers: company.headers(), data: { scope: { level: 'company', companyId: company.id }, enabled: false, reason: 'check security route access' },
    });
    expect(off.ok()).toBeTruthy();
    await page.addInitScript(v => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), company.identity('ITADM'));
    await page.goto('/account/security');
    await expect(page.getByTestId('flag-off')).toBeVisible();
    await expect((await menu(page)).getByRole('link', { name: 'Security & MFA', exact: true })).toHaveCount(0);
  });
});
