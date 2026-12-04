import { test, expect } from '@playwright/test';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { openDatabase } from '../src/server/platform/db/index.js';
import { identityOf } from '../src/server/platform/identity/index.js';
import { createUserStore } from '../src/server/modules/iam/users.js';
import { counterAt, totpAt } from '../src/server/platform/identity/totp.js';
import { isolatedCompany } from './fixtures.js';
import { menu } from './shell-helpers.js';

test.use({ baseURL: 'http://localhost:3101', serviceWorkers: 'block' });

async function signIn(page) {
  const username = 'profile-' + randomUUID().slice(0, 8);
  const password = `Test-9-${randomUUID()}`;
  const db = openDatabase('data/e2e-iam.sqlite');
  try {
    await createUserStore({ db, identity: identityOf(db) }).create({
      username, password, companyId: 1, displayName: 'Profile operator', roles: ['ITADM'],
    });
  } finally { db.close(); }
  const device = { deviceId: username + '-device', deviceName: 'Profile test' };
  const post = async (path, data) => {
    const response = await page.request.post('/api/v1/iam/auth/' + path, { data });
    expect(response.ok()).toBeTruthy();
    return (await response.json()).data;
  };
  const { challengeToken } = await post('login', { username, password, ...device });
  const { secret } = await post('mfa/enrol/begin', { challengeToken });
  return post('mfa/enrol/confirm', { challengeToken, code: totpAt(secret, counterAt(Date.now())), ...device });
}

test('ITADM opens My Profile from the menu and directly', async ({ page }, info) => {
  await signIn(page);
  await page.goto('/');
  await (await menu(page)).getByRole('link', { name: 'My Profile', exact: true }).click();
  await expect(page).toHaveURL(/\/account\/profile$/);
  await page.reload();
  await expect(page.locator('input[name=displayName]')).toHaveValue('Profile operator');
  await expect(page.getByTestId('picture-photo')).toContainText('No photo yet');
  const save = page.getByRole('form', { name: 'Personal settings' }).getByRole('button', { name: 'Save', exact: true });
  const target = await save.boundingBox();
  expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  if (process.env.PROFILE_CAPTURE_PREFIX) await page.screenshot({ path: process.env.PROFILE_CAPTURE_PREFIX + '-' + info.project.name + '.png' });
});

test('personal settings validate, preserve a draft on conflict and retry only the edited fields', async ({ page }) => {
  const session = await signIn(page);
  await page.goto('/account/profile');
  const form = page.getByRole('form', { name: 'Personal settings' });
  const input = form.getByLabel('Full name *');
  const save = form.getByRole('button', { name: 'Save', exact: true });
  await expect(save).toBeDisabled();
  await input.fill('   ');
  await save.click();
  await expect(form.getByRole('alert')).toBeFocused();
  await form.getByRole('alert').getByRole('link').click();
  await expect(input).toBeFocused();
  await expect(input).toHaveAttribute('aria-invalid', 'true');

  await input.fill('Revised operator');
  const headers = { authorization: 'Bearer ' + session.accessToken };
  const old = await page.request.get('/api/v1/iam/me', { headers });
  const changed = await page.request.patch('/api/v1/iam/me', {
    headers, data: { version: (await old.json()).data.version, language: 'hi' },
  });
  expect(changed.ok()).toBeTruthy();
  await save.click();
  await expect(form.getByRole('alert')).toContainText('another window');
  await expect(input).toHaveValue('Revised operator');
  await form.getByRole('button', { name: /Load latest settings/ }).click();
  await expect(form.getByLabel('Preferred language')).toHaveValue('hi');

  let release;
  const pending = new Promise(resolve => { release = resolve; });
  let patches = 0;
  await page.route('**/api/v1/iam/me', async route => {
    if (route.request().method() !== 'PATCH') return route.continue();
    patches++;
    if (patches === 1) return route.abort();
    expect(Object.keys(route.request().postDataJSON()).sort()).toEqual(['displayName', 'version']);
    await pending;
    return route.continue();
  });
  await save.click();
  await expect(form.getByRole('alert')).toBeVisible();
  await expect(input).toHaveValue('Revised operator');
  await save.click();
  await expect(form.getByRole('button', { name: 'Saving...' })).toBeDisabled();
  release();
  await expect(page.getByTestId('profile-notice')).toHaveText('Your profile was saved.');
  expect(patches).toBe(2);
  await expect(save).toBeDisabled();
  await page.reload();
  await expect(input).toHaveValue('Revised operator');
  await expect(form.getByLabel('Preferred language')).toHaveValue('hi');
});

test('scanned photo and signature updates preserve unsaved text and removal can be retried', async ({ page }) => {
  await signIn(page);
  await page.goto('/account/profile');
  const input = page.locator('input[name=displayName]');
  await input.fill('Unsaved personal name');
  for (const kind of ['photo', 'signature']) {
    const png = await sharp({ create: { width: kind === 'photo' ? 20 : 40, height: 20, channels: 3, background: '#346' } }).png().toBuffer();
    const field = page.getByTestId('picture-' + kind);
    if (kind === 'signature') {
      await page.route('**/api/v1/iam/me', route => route.request().method() === 'PATCH' ? route.abort() : route.continue());
    }
    await field.getByLabel('Choose a ' + kind).setInputFiles({ name: kind + '.png', mimeType: 'image/png', buffer: png });
    if (kind === 'signature') {
      await expect(field.getByRole('alert')).toBeVisible({ timeout: 20_000 });
      await page.unroute('**/api/v1/iam/me');
      await field.getByRole('button', { name: 'Retry attachment' }).click();
    }
    await expect(field.getByRole('img')).toBeVisible({ timeout: 20_000 });
    await expect(input).toHaveValue('Unsaved personal name');
  }
  const photo = page.getByTestId('picture-photo');
  await page.route('**/api/v1/iam/me', route => route.abort(), { times: 1 });
  await photo.getByRole('button', { name: 'Remove the photo' }).click();
  await expect(photo.getByRole('alert')).toBeVisible();
  await expect(photo.getByRole('img')).toBeVisible();
  await photo.getByRole('button', { name: 'Remove the photo' }).click();
  await expect(photo).toContainText('No photo yet.');
  await expect(input).toHaveValue('Unsaved personal name');
  const save = page.getByRole('form', { name: 'Personal settings' }).getByRole('button', { name: 'Save', exact: true });
  await save.click();
  await expect(page.getByTestId('profile-notice')).toHaveText('Your profile was saved.');
});

test.describe('Company flag', () => {
  test.use({ baseURL: 'http://localhost:3100' });
  test('company flag hides My Profile in the menu and at its direct URL', async ({ page }, info) => {
    const company = await isolatedCompany(page.request, 'P029', info);
    const off = await page.request.patch('http://localhost:3100/api/v1/core/feature-flags/ff.iam.p0203', {
      headers: company.headers(), data: { scope: { level: 'company', companyId: company.id }, enabled: false, reason: 'check profile route access' },
    });
    expect(off.ok()).toBeTruthy();
    await page.addInitScript(v => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), company.identity('ITADM'));
    await page.goto('http://localhost:3100/account/profile');
    await expect(page.getByTestId('flag-off')).toBeVisible();
    await expect((await menu(page)).getByRole('link', { name: 'My Profile', exact: true })).toHaveCount(0);
  });
});
