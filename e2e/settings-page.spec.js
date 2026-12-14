// Part 03.01: appearance and account settings, including the device controls from part 03.06.
import { test, expect } from '@playwright/test';
import { axeScan, bigEnough, loadAxe } from './cls-page-helpers.js';
import { PASSWORD } from './iam-fixture-password.js';
import { isolatedCompany } from './fixtures.js';
import { userMenu } from './shell-helpers.js';

test.use({ trace: 'off', actionTimeout: 12_000, serviceWorkers: 'block' });

test('Settings previews and saves appearance while keeping size and low data on this device', async ({ page, request }, info) => {
  test.setTimeout(90_000);
  const company = await isolatedCompany(request, 'SET06', info);
  await page.addInitScript((identity) => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), company.identity('PM'));
  await page.goto('/home');
  const phone = info.project.name === 'mobile';
  if (phone) {
    await page.getByTestId('bottom-more').click();
    await page.locator('.sh-drawer-foot').getByRole('link', { name: 'Settings' }).click();
    await expect(page.getByTestId('bottom-more')).toHaveAttribute('aria-current', 'page');
  } else {
    await (await userMenu(page)).getByRole('menuitem', { name: 'Settings' }).click();
  }
  const settings = page.getByTestId('settings-page');
  const root = page.locator('html');
  const button = (name) => settings.getByRole('button', { name, exact: true });
  const fits = async () => expect(await root.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await expect(settings.getByRole('link', { name: 'View my profile' })).toBeVisible();
  await expect(button('Comfortable')).toBeVisible();
  await fits();
  const capture = async (name) => {
    if (process.env.UI_SHOTS_TAG) await page.screenshot({ path: `reports/ui-shots/${process.env.UI_SHOTS_TAG}/${info.project.name}/${name}.png`, fullPage: info.project.name !== 'mobile' });
  };
  await capture('settings');
  await bigEnough(settings);
  await loadAxe(page);
  expect(await axeScan(settings)).toEqual([]);
  if (phone) {
    await button('Text size').click();
    const sheet = page.getByRole('dialog', { name: 'Text size' });
    await sheet.getByLabel('Large', { exact: true }).check();
    await expect(root).toHaveAttribute('data-text-size', 'l');
    await capture('text-size');
    await sheet.getByRole('button', { name: 'Done' }).click();
    await expect(sheet).toBeHidden();
    await button('Small').click({ delay: 650 });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByLabel('Large', { exact: true })).toBeChecked();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
  }
  await button('Extra large').click();
  await expect(root).toHaveAttribute('data-text-size', 'xl');
  await button('Dark').click();
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await expect(root).toHaveAttribute('data-text-size', 'xl');
  await button('Compact').click();
  await expect(root).toHaveAttribute('data-density', 'compact');
  const low = settings.getByRole('group', { name: 'Low data mode' });
  await low.getByRole('button', { name: 'On' }).click();
  await expect(root).toHaveAttribute('data-lowbw', '');
  await fits();
  await capture('dark-large');
  await low.getByRole('button', { name: 'Off' }).click();
  await expect(root).not.toHaveAttribute('data-lowbw');
  await button('Normal').click();
  await settings.getByRole('button', { name: /Language/ }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'हिन्दी' })).toBeVisible();
  await capture('languages');
  await page.getByRole('dialog').getByRole('button', { name: 'हिन्दी' }).click();
  await expect(root).toHaveAttribute('lang', 'hi');
  await expect(button('रद्द करें')).toBeVisible();
  await fits();
  await capture('hindi');
  await button('रद्द करें').click();
  await expect(root).toHaveAttribute('lang', 'en');
  await expect(root).toHaveAttribute('data-density', 'comfortable');
  await settings.getByRole('button', { name: /Language/ }).click();
  const telugu = page.getByRole('dialog').getByRole('button', { name: 'తెలుగు' });
  if (await telugu.count()) {
    await telugu.click();
    await expect(root).toHaveAttribute('lang', 'te');
    await expect(button('రద్దు చేయండి')).toBeVisible();
    await fits();
    await capture('telugu');
    await button('రద్దు చేయండి').click();
  } else await page.keyboard.press('Escape');
  await button('High contrast').click();
  await settings.getByRole('button', { name: /Start page/ }).click();
  const picker = page.getByRole('dialog');
  await picker.getByRole('searchbox').fill('My Profile');
  await capture('start-page');
  await picker.getByRole('button', { name: 'My Profile', exact: true }).click();
  await button('Save appearance').click();
  await expect(settings.getByRole('status')).toContainText('Appearance saved');
  await page.reload();
  await expect(root).toHaveAttribute('data-theme', 'high-contrast');
  await expect(settings.getByRole('button', { name: /Start page.*My Profile/ })).toBeVisible();
  await fits();
  await capture('contrast');
  // Simulate a second device updating this account while this form still has the previous version.
  const remote = await request.patch('/api/v1/ui/preferences', { headers: company.headers('PM'), data: { theme: 'dark', version: 1 } });
  expect(remote.ok()).toBeTruthy();
  await button('Light').click();
  await button('Save appearance').click();
  await settings.getByRole('alert').getByRole('button', { name: 'Reload' }).click();
  await expect(button('Dark')).toHaveAttribute('aria-pressed', 'true');
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await expect(button('Save appearance')).toBeDisabled();
  await settings.getByRole('link', { name: 'View my profile' }).click();
  await expect(page).toHaveURL(/\/account\/profile$/);
  await expect(page.getByRole('heading', { name: 'My Profile' })).toBeVisible();
});

test.describe('Signed-in account', () => {
  test.use({ baseURL: 'http://localhost:3101' });

  test('a direct link to Settings shows the current account and signs it out', async ({ page }, info) => {
    const suffix = info.project.name === 'mobile' ? 'm' : 'd';
    const username = `entry-staff-${info.project.name}-${suffix}`;
    await page.goto('/account/settings');
    await page.getByLabel('Username, email or mobile').fill(username);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    const settings = page.getByTestId('settings-page');
    await expect(settings.getByRole('link', { name: 'Password and security' })).toBeVisible();
    await expect(settings.getByRole('link', { name: /My devices and sessions/ })).toBeVisible();
    await expect(settings.getByRole('button', { name: 'Comfortable' })).toBeVisible();
    if (process.env.UI_SHOTS_TAG) await page.screenshot({ path: `reports/ui-shots/${process.env.UI_SHOTS_TAG}/${info.project.name}/account.png`, fullPage: info.project.name !== 'mobile' });
    if (info.project.name === 'mobile' && process.env.UI_SHOTS_TAG) {
      await settings.getByRole('button', { name: 'Sign out' }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: `reports/ui-shots/${process.env.UI_SHOTS_TAG}/mobile/security.png` });
    }
    await settings.getByRole('link', { name: 'View my profile' }).click();
    await expect(page.getByTestId('appearance')).toBeVisible();
    await page.goBack();
    await settings.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByLabel('Username, email or mobile')).toBeVisible();
  });
});

test('device notifications use the existing subscription, test alert and unsubscribe actions', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'PUSH06', info);
  // Keep all notification traffic local. Chromium in CI has no real push service.
  await page.addInitScript((identity) => {
    localStorage.setItem('erp.dev.identity', JSON.stringify(identity));
    let subscription = null;
    const registration = { pushManager: {
      getSubscription: async () => subscription,
      subscribe: async () => {
        subscription = {
          endpoint: 'https://push.example.invalid/settings',
          toJSON() { return { endpoint: this.endpoint, keys: {} }; },
          unsubscribe: async () => { subscription = null; return true; },
        };
        return subscription;
      },
    } };
    Object.defineProperty(Notification, 'permission', { get: () => 'granted' });
    Notification.requestPermission = async () => 'granted';
    Object.defineProperty(navigator.serviceWorker, 'ready', { value: Promise.resolve(registration) });
    navigator.serviceWorker.getRegistration = async () => registration;
  }, company.identity('PM'));
  const calls = [];
  await page.route('**/ui/device-settings', (route) => route.fulfill({ json: { data: { push: { available: true, publicKey: 'AA' } } } }));
  await page.route(/\/ui\/push(-subscriptions|\/test)(\?|$)/, (route) => {
    const req = route.request();
    calls.push(req.method() + ' ' + new URL(req.url()).pathname);
    return route.fulfill({ json: { data: {} } });
  });
  await page.goto('/account/settings');
  const settings = page.getByTestId('settings-page');
  const toggle = settings.getByRole('switch', { name: 'Notifications' });
  const send = settings.getByRole('button', { name: 'Send test alert' });
  await expect(send).toBeDisabled();
  await toggle.click();
  await expect(toggle).toBeChecked();
  await send.click();
  await expect(toggle).toBeEnabled();
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect(send).toBeDisabled();
  expect(calls).toEqual(['POST /api/v1/ui/push-subscriptions', 'POST /api/v1/ui/push/test', 'DELETE /api/v1/ui/push-subscriptions']);
});
