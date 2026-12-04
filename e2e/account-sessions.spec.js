import { expect, test } from '@playwright/test';
import { counterAt, totpAt } from '../src/server/platform/identity/totp.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

const origin = 'http://localhost:3101';
const path = '/account/sessions';
test.use({ baseURL: origin, serviceWorkers: 'block' });

async function start(page, username, remember = true) {
  await page.goto(origin + path);
  await page.getByLabel('Username, email or mobile').fill(username);
  await page.getByLabel('Password', { exact: true }).fill('Excavator-Test-9-Pw');
  if (remember) await page.getByLabel(/Remember this device/).check();
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

test('ITADM can open My Sessions and see the MFA restriction on a remembered device', async ({ page }, info) => {
  const users = { desktop: 'scopeit-d', mobile: 'scopeit-m', tablet: 'elevit-d' };
  await start(page, users[info.project.name]);
  const secret = (await page.getByTestId('totp-secret').textContent()).trim();
  await page.getByLabel('Code', { exact: true }).fill(totpAt(secret, counterAt(Date.now())));
  await page.getByRole('button', { name: 'Verify', exact: true }).click();
  await page.getByRole('button', { name: 'I have saved these codes' }).click();
  await expect(page.getByTestId('session-current')).toBeVisible();
  await page.goto('/account/security');
  await (await menu(page)).getByRole('link', { name: 'My Sessions', exact: true }).click();
  await expect(page.getByText('Your account requires a second step. PIN unlock is unavailable.')).toBeVisible();
  const pin = page.getByRole('button', { name: 'Set PIN', exact: true }).first();
  await expect(pin).toBeDisabled();
  expect((await pin.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await expect(page.getByTestId('session-current')).toContainText('This session');
  await expect(page.getByRole('button', { name: 'Sign out all other sessions' })).toBeDisabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.screenshot({ path: evidence('docs/erp/screenshots/p031/after-' + info.project.name + '.png'), fullPage: true });
  // A device remembered before a role change must still follow today's MFA requirement.
  await page.route('**/iam/me/devices', async route => {
    const response = await route.fetch();
    const body = await response.json();
    for (const device of body.data) device.trustedUntil = '2099-01-01T00:00:00Z';
    await route.fulfill({ response, json: body });
  });
  await page.reload();
  await expect(page.getByTestId(/^device-/).first()).toContainText('2099');
  await expect(pin).toBeDisabled();
  await expect(pin).toHaveAttribute('title', /second step/);
});

test('PIN validation, failed save and duplicate submit preserve the draft and save once', async ({ page }, info) => {
  const users = { desktop: 'watch-d', mobile: 'watch-m', tablet: 'spare-d' };
  await start(page, users[info.project.name]);
  const open = page.getByRole('button', { name: 'Set PIN', exact: true });
  await open.click();
  const dialog = page.getByRole('dialog');
  const pin = dialog.getByLabel(/PIN \(4 to 8 digits\)/);
  await expect(pin).toBeFocused();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(open).toBeFocused();
  await open.click();
  const save = dialog.getByRole('button', { name: 'Save PIN' });
  await pin.fill('23');
  await save.click();
  await expect(dialog.getByRole('alert')).toContainText('4 to 8 digits');
  await expect(pin).toBeFocused();
  await pin.fill('1234');
  await save.click();
  await expect(dialog.getByRole('alert')).toContainText('run of digits');
  await expect(pin).toHaveValue('1234');
  await pin.fill('4827');
  const endpoint = '**/iam/me/devices/*/pin';
  let requests = 0;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route(endpoint, async route => {
    requests++;
    await gate;
    await route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Temporary interruption', correlationId: 'p031-retry' } } });
  });
  await save.click();
  try {
    await expect(dialog.getByRole('button', { name: /Saving/ })).toBeDisabled();
    await pin.press('Enter');
  } finally { release(); }
  await expect(dialog.getByRole('alert')).toContainText('p031-retry');
  expect(requests).toBe(1);
  await expect(pin).toHaveValue('4827');
  await page.unroute(endpoint);
  await save.click();
  await expect(page.getByTestId('sessions-notice')).toContainText('PIN saved');
  await page.getByRole('button', { name: 'Change PIN' }).click();
  await expect(pin).toHaveValue('');
});

test('other sessions, forgotten devices and current sign-out use the authenticated account', async ({ page, browser }, info) => {
  const users = { desktop: 'appear-d', mobile: 'appear-m', tablet: 'format-d' };
  const username = users[info.project.name];
  const second = await browser.newPage();
  try {
    await start(page, username);
    await expect(page.getByTestId('session-current')).toBeVisible();
    await start(second, username, false);
    await expect(second.getByTestId('session-current')).toBeVisible();
    await page.reload();
    const other = page.getByTestId('session-other');
    await other.getByRole('button').click();
    await expect(other).toHaveCount(0);
    await expect(page.getByTestId('session-current')).toBeVisible();
    await start(second, username, false);
    await expect(second.getByTestId('session-current')).toBeVisible();
    await page.reload();
    await page.getByRole('button', { name: /Sign out all other sessions/i }).click();
    await expect(page.getByTestId('sessions-notice')).toContainText('1 other session');
    const unremembered = page.getByTestId(/^device-/).filter({ hasText: 'Not remembered' });
    await expect(unremembered.getByRole('button', { name: 'Set PIN' })).toBeDisabled();
    await unremembered.getByRole('button', { name: /Forget/ }).click();
    await expect(unremembered).toHaveCount(0);
    await page.getByTestId('session-current').getByRole('button').click();
    await expect(page.getByRole('heading', { name: /Sign in|Unlock with PIN/ })).toBeVisible();
  } finally { await second.close(); }
});

test('onboarding users can open their own sessions and retry an unavailable list independently', async ({ page }, info) => {
  await start(page, info.project.name === 'mobile' ? 'scoped-m' : 'scoped-d', false);
  await (await menu(page)).getByRole('link', { name: 'My Sessions' }).click();
  await expect(page.getByTestId('session-current')).toBeVisible();
  const devices = '**/iam/me/devices';
  await page.route(devices, route => route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Cannot read devices', correlationId: 'p031-devices' } } }));
  await page.route('**/iam/me/login-events', route => route.fulfill({ json: { data: [] } }));
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('p031-devices');
  await expect(page.getByText('No recent sign-in activity.')).toBeVisible();
  await expect(page.getByTestId('session-current')).toBeVisible();
  await page.unroute(devices);
  await page.route(devices, route => route.fulfill({ json: { data: [] } }));
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('No device is registered yet.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Set PIN' })).toHaveCount(0);
});
