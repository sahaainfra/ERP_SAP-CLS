import { expect, test } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { evidence } from './output.js';
import { menu } from './shell-helpers.js';

const path = '/admin/security/policy';
const policyUrl = '/api/v1/iam/admin/policy';
const changeUrl = policyUrl + '/change-requests';
test.use({ serviceWorkers: 'block' });

async function open(page, fixture, role) {
  await page.addInitScript(actor => localStorage.setItem('erp.dev.identity', JSON.stringify(actor)), fixture.identity(role));
  await page.goto(path);
}

test('FR-03 P043 renders the company policy with its effective defaults', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P043', info);
  await open(page, company, 'ITADM');
  const saved = await (await request.get(policyUrl, { headers: company.headers('ITADM') })).json();
  await expect(page.getByRole('heading', { name: 'Authentication Policy' })).toBeVisible();
  await expect(page.locator('[name="password.minLength"]')).toHaveValue(String(saved.data.settings.password.minLength));
  await expect(page.getByText('The default policy has not been changed yet.')).toBeVisible();
  await page.screenshot({ path: evidence('docs/erp/screenshots/p043/' + info.project.name + '.png') });
});

test('FR-03 P043 validates edits, retries a request and applies it only after independent approval', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P043C', info);
  const headers = company.headers('ITADM', 'policy-maker');
  await open(page, company, 'ITADM');
  const requestChange = page.getByRole('button', { name: 'Request change', exact: true });
  await requestChange.click();
  await expect(page.getByTestId('policy-notice')).toHaveText('Nothing has been changed.');
  const firstLock = page.locator('[name="lockout.baseDelayMinutes"]');
  const longest = page.locator('[name="lockout.maxDelayMinutes"]');
  await firstLock.fill('10');
  await longest.fill('5');
  await requestChange.click();
  const summary = page.getByTestId('error-summary');
  await expect(summary).toBeFocused();
  await summary.getByRole('link').click();
  await expect(firstLock).toBeFocused();
  await expect(longest).toHaveValue('5');
  await longest.fill('15');
  const reason = 'Align lock duration with the company policy';
  await requestChange.click();
  const dialog = page.getByRole('dialog');
  const submit = dialog.getByRole('button', { name: 'Request change' });
  const note = dialog.locator('[name="reason"]');
  await note.fill(reason);
  await page.route('**' + changeUrl, route => route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Temporarily unavailable', correlationId: 'p043-retry' } } }));
  await submit.click();
  await expect(dialog.getByRole('alert')).toContainText('p043-retry');
  await expect(note).toHaveValue(reason);
  await page.unroute('**' + changeUrl);
  const writes = [];
  page.on('request', r => { if (r.url().endsWith(changeUrl) && r.method() === 'POST') writes.push(r); });
  const response = page.waitForResponse(r => r.url().endsWith(changeUrl) && r.request().method() === 'POST');
  await dialog.locator('form').evaluate(form => {
    form.requestSubmit();
    form.requestSubmit();
  });
  const posted = await response;
  expect(posted.ok(), await posted.text()).toBeTruthy();
  expect(posted.request().postDataJSON()).toEqual({ changes: { lockout: { baseDelayMinutes: 10, maxDelayMinutes: 15 } }, reason });
  await expect(page.getByTestId('policy-notice')).toContainText('Change requested');
  await expect(requestChange).toBeDisabled();
  expect(writes).toHaveLength(1);
  const read = async () => (await (await request.get(policyUrl, { headers })).json()).data;
  expect((await read()).settings.lockout.baseDelayMinutes).toBe(1);
  const pending = (await (await request.get('/api/v1/core/change-requests?filter[type]=auth_policy_change', { headers })).json()).data.find(r => r.status === 'SUBMITTED');
  expect(pending.chain).toEqual(['SYSADM']);
  const act = await request.post('/api/v1/core/change-requests/' + pending.id + '/act', { headers: company.headers('SYSADM', 'policy-checker'), data: { action: 'approve', comment: 'Reviewed the company settings' } });
  expect(act.ok(), await act.text()).toBeTruthy();
  const applied = await read();
  expect(applied.settings.lockout).toMatchObject({ baseDelayMinutes: 10, maxDelayMinutes: 15 });
  expect(applied.history.some(h => h.action === 'change_approved')).toBeTruthy();
});

test('FR-03 P043 exports saved settings, imports a draft and detects a newer policy', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P043I', info);
  await open(page, company, 'ITADM');
  const file = page.locator('input[type="file"]');
  const min = page.locator('[name="password.minLength"]');
  await min.fill('13');
  const [download, audit] = await Promise.all([
    page.waitForEvent('download'), page.waitForRequest(r => r.url().endsWith('/audit/export-log')),
    page.getByRole('button', { name: 'Export settings' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('authentication-policy.json');
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  const exported = JSON.parse(Buffer.concat(chunks).toString());
  const policy = (await (await request.get(policyUrl, { headers: company.headers('ITADM') })).json()).data;
  expect(exported.settings).toEqual(policy.settings);
  expect(audit.postDataJSON()).toMatchObject({ report: 'authentication-policy.json', sensitive: true });
  const upload = value => file.setInputFiles({ name: 'settings.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(value)) });
  await upload({ settings: { password: { minLength: 'wrong' } } });
  await expect(page.getByTestId('error-summary')).toBeFocused();
  await expect(min).toHaveValue('13');
  await upload({ password: { minLength: 14 } });
  await expect(min).toHaveValue('14');
  await page.getByRole('button', { name: 'Request change', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await page.route('**' + policyUrl, route => route.fulfill({ json: { data: { ...policy, version: policy.version + 1 } } }));
  await dialog.locator('[name="reason"]').fill('Review the imported password policy');
  await dialog.getByRole('button', { name: 'Request change' }).click();
  await expect(dialog.getByRole('alert')).toContainText('saved policy changed');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(min).toHaveValue('14');
  await page.getByRole('button', { name: 'Discard edits' }).click();
  await expect(min).toHaveValue(String(policy.settings.password.minLength));
});

test('AC-04 P043 checks recovery, role permissions and feature flag at both entries', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P043A', info);
  await page.route('**' + policyUrl, route => route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Unavailable', correlationId: 'p043-read' } } }));
  await open(page, company, 'ITADM');
  await expect(page.getByTestId('correlation-id')).toHaveText('p043-read');
  await page.unroute('**' + policyUrl);
  await page.getByRole('button', { name: 'Try again' }).click();
  const action = page.getByRole('button', { name: 'Request change', exact: true });
  await expect(action).toBeEnabled();
  expect((await action.boundingBox()).height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(1);
  for (const role of ['AUD', 'PM']) {
    const tab = await page.context().newPage();
    await open(tab, company, role);
    if (role === 'AUD') {
      await expect(tab.getByRole('button', { name: 'Export settings' })).toBeEnabled();
      await expect(tab.getByRole('button', { name: 'Request change', exact: true })).toBeDisabled();
      await expect(tab.locator('input[type="file"]')).toBeDisabled();
    } else await expect(tab.getByTestId('no-permission')).toBeVisible();
    await expect((await menu(tab)).locator('a[href="' + path + '"]')).toHaveCount(role === 'AUD' ? 1 : 0);
    await tab.close();
  }
  const off = await request.patch('/api/v1/core/feature-flags/ff.iam.p0201', { headers: company.headers(), data: {
    scope: { level: 'company', companyId: company.id }, enabled: false, reason: 'Check authentication policy route visibility',
  } });
  expect(off.ok()).toBeTruthy();
  await page.reload();
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(0);
});
