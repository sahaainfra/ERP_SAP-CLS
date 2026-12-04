import { PASSWORD } from './iam-fixture-password.js';
import { expect, test } from '@playwright/test';
import { counterAt, totpAt } from '../src/server/platform/identity/totp.js';
import { evidence } from './output.js';

test.use({ baseURL: 'http://localhost:3101', serviceWorkers: 'block' });

test('AC-05 P040 independently approves, revokes and rejects signed-in requests', async ({ page, request }, info) => {
  const suffix = info.project.name + '-' + (info.project.name === 'mobile' ? 'm' : 'd');
  const username = 'approval-maker-' + suffix;
  const login = await request.post('/api/v1/iam/auth/login', {
    headers: { 'x-token-delivery': 'body' }, data: { username, password: PASSWORD, deviceId: 'maker-device-' + suffix, deviceName: 'Test' },
  });
  expect(login.ok(), await login.text()).toBeTruthy();
  const headers = { authorization: 'Bearer ' + (await login.json()).data.accessToken };
  const roles = await (await request.get('/api/v1/iam/elevation-roles', { headers })).json();
  const roleId = roles.data.find(role => role.code === 'AUD').id;
  async function ask(reason) {
    const posted = await request.post('/api/v1/iam/elevations', {
      headers: { ...headers, 'idempotency-key': 'p040-' + suffix + '-' + reason.split(' ')[0] },
      data: { roleId, scopeType: 'OWN', scopeIds: [], hours: 2, reason },
    });
    expect(posted.ok(), await posted.text()).toBeTruthy();
    return (await posted.json()).data.id;
  }
  const id = await ask('Investigate quarterly review');
  await page.goto('/admin/elevation-approvals');
  await page.getByLabel('Username, email or mobile').fill('approval-checker-' + suffix);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const secret = (await page.getByTestId('totp-secret').textContent()).trim();
  await page.getByLabel('Code', { exact: true }).fill(totpAt(secret, counterAt(Date.now())));
  await page.getByRole('button', { name: 'Verify', exact: true }).click();
  await page.getByRole('button', { name: 'I have saved these codes' }).click();
  const phone = page.viewportSize().width < 768;
  if (phone) await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Search requests' }).fill(username);
  const query = page.waitForResponse(r => {
    const url = new URL(r.url());
    return url.pathname.endsWith('/iam/elevations') && url.searchParams.get('filter[awaiting]') === 'true'
      && url.searchParams.get('q') === username && url.searchParams.get('sort') === 'createdAt';
  });
  await page.getByRole('combobox', { name: 'Request order' }).selectOption('createdAt');
  const body = await (await query).json();
  expect(body.data.map(row => row.id)).toEqual([id]);
  if (phone) await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByText('1 elevations, page 1 of 1')).toBeVisible();
  const opener = page.getByRole('button', { name: 'Open elevation ' + id, exact: true });
  expect((await opener.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await opener.click();
  await expect(page.getByTestId('elevation-detail')).toContainText('Investigate quarterly review');
  await page.reload();
  await expect(page.getByTestId('elevation-detail').locator('h2')).toBeFocused();
  await page.goBack();
  await expect(opener).toBeFocused();
  await page.screenshot({ path: evidence('docs/erp/screenshots/p040/queue-' + info.project.name + '.png') });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  const dialog = page.getByRole('dialog');
  const endpoint = '**/iam/elevations/' + id + '/decision';
  let release;
  let writes = 0;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route(endpoint, async route => {
    writes++;
    await gate;
    await route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Decision unavailable', correlationId: 'p040-decide' } } });
  });
  await page.getByRole('button', { name: 'Approve elevation ' + id }).click();
  await dialog.locator('textarea').fill('Approved for review');
  await dialog.getByRole('button', { name: 'Approve', exact: true }).click();
  try {
    await expect(dialog.locator('button[type=submit]')).toBeDisabled();
    await dialog.locator('form').evaluate(form => form.requestSubmit());
  } finally {
    release();
  }
  await expect(dialog.getByRole('alert')).toContainText('p040-decide');
  expect(writes).toBe(1);
  await expect(dialog.locator('textarea')).toHaveValue('Approved for review');
  await page.unroute(endpoint);
  await dialog.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(page.getByTestId('approvals-notice')).toContainText('You approved');
  await page.getByRole('tab', { name: 'Waiting for me' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'In force' })).toBeFocused();
  await expect(page.getByTestId('elevation-' + id)).toContainText('Active');
  await page.getByRole('button', { name: 'Revoke elevation ' + id }).click();
  await dialog.locator('textarea').fill('Review complete');
  await dialog.getByRole('button', { name: 'Revoke now' }).click();
  await expect(page.getByTestId('approvals-notice')).toContainText('ended at once');

  const second = await ask('Repeat quarterly review');
  await page.getByRole('tab', { name: 'Waiting for me' }).click();
  await page.getByRole('button', { name: 'Reject elevation ' + second }).click();
  await dialog.getByRole('button', { name: 'Reject', exact: true }).click();
  await expect(dialog.locator('textarea:invalid')).toBeVisible();
  await dialog.locator('textarea').fill('Review already complete');
  await dialog.getByRole('button', { name: 'Reject', exact: true }).click();
  await expect(page.getByTestId('approvals-notice')).toContainText('You rejected');
  await page.getByRole('tab', { name: 'All', exact: true }).click();
  await expect(page.getByTestId('elevation-' + id)).toContainText('Revoked');
  await expect(page.getByTestId('elevation-' + second)).toContainText('Rejected');
  await expect(page.getByRole('button', { name: /^(Approve|Reject|Revoke) elevation/ })).toHaveCount(0);
  if (phone) await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByRole('combobox', { name: 'Status', exact: true }).selectOption('REJECTED');
  if (phone) await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByTestId('elevation-' + id)).toHaveCount(0);
  await expect(page.getByTestId('elevation-' + second)).toContainText('Rejected');
  await expect(page.getByText('1 elevations, page 1 of 1')).toBeVisible();
  const final = await (await request.get('/api/v1/iam/elevations/' + id, { headers })).json();
  expect(final.data).toMatchObject({ status: 'REVOKED', revokeReason: 'Review complete' });
});
