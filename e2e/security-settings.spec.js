import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { evidence } from './output.js';
import { menu } from './shell-helpers.js';

const path = '/admin/security/settings';
const endpoint = '/api/v1/core/security-settings';
const settingsTitle = 'Security Settings';
const thresholdLabel = "Export of people's records needs approval above (records)";

test('P005 preserves drafts, validates import, and recovers a failed approval request', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P005', info);
  const maker = company.identity('ITADM', 'p005-maker');
  await page.addInitScript((identity) => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), maker);
  await page.goto('/admin/about');
  await (await menu(page)).getByRole('link', { name: settingsTitle, exact: true }).click();
  const send = page.getByRole('button', { name: 'Send for approval' });
  const threshold = page.getByLabel(thresholdLabel);
  const reason = page.locator('textarea[name="reason"]');
  const alert = page.locator('#security-settings-errors');
  const read = async () => {
    const response = await request.get(endpoint, { headers: company.headers('ITADM', maker.user) });
    expect(response.ok()).toBeTruthy();
    return (await response.json()).data;
  };
  const start = await read();
  await expect(threshold).toHaveValue(String(start.settings.exports.personalApprovalThreshold));
  const submissions = [];
  page.on('request', (entry) => {
    if (entry.method() === 'POST' && entry.url().endsWith('/security-settings/change-requests')) submissions.push(entry.postDataJSON());
  });

  await reason.fill('Review the export threshold');
  await send.click();
  await expect(alert).toBeFocused();
  await expect(alert).toContainText('Change at least one setting');
  expect(submissions).toHaveLength(0);

  await threshold.fill('0');
  await send.click();
  await expect(threshold).toHaveAttribute('aria-invalid', 'true');
  await expect(threshold).toHaveValue('0');
  await expect(reason).toHaveValue('Review the export threshold');
  expect(submissions).toHaveLength(0);

  await threshold.fill('875');
  const origins = page.getByLabel('Allowed origins, one per line');
  await origins.fill('https://first.example');
  await origins.press('End');
  await origins.press('Enter');
  await expect(origins).toHaveValue('https://first.example\n');
  await origins.pressSequentially('https://second.example');

  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Load from a file' }).click();
  await (await chooser).setFiles({ name: 'incomplete.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await expect(alert).toContainText('Your draft is still here');
  await expect(threshold).toHaveValue('875');

  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export as JSON' }).click()]);
  expect(file.suggestedFilename()).toBe('security-settings.json');
  const exported = JSON.parse(await readFile(await file.path(), 'utf8'));
  expect(exported).toEqual({
    ...start.settings,
    cors: { allowedOrigins: ['https://first.example', 'https://second.example'] },
    exports: { personalApprovalThreshold: 875 },
  });

  await threshold.fill('890');
  await page.locator('input[type="file"]').setInputFiles({ name: file.suggestedFilename(), mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(exported)) });
  await expect(page.getByTestId('settings-notice')).toContainText('Loaded security-settings.json');
  await expect(threshold).toHaveValue('875');

  const requestPath = '**/api/v1/core/security-settings/change-requests';
  await page.route(requestPath, (intercepted) => intercepted.fulfill({
    status: 503,
    json: { error: { code: 'UNAVAILABLE', message: 'Approval service temporarily unavailable', correlationId: 'p005-retry' } },
  }));
  await send.click();
  await expect(alert).toContainText('p005-retry');
  await expect(reason).toHaveValue('Review the export threshold');
  await expect(origins).toHaveValue('https://first.example\nhttps://second.example');
  await page.screenshot({ path: evidence(`docs/erp/screenshots/p005/${info.project.name}-retry.png`) });
  await page.unroute(requestPath);

  expect((await send.boundingBox()).height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await send.click();
  await expect(page.getByTestId('settings-notice')).toContainText('was raised');
  await expect(page.getByTestId('settings-notice')).toBeFocused();
  await expect(page.getByTestId('pending-change')).toBeVisible();
  await expect(send).toBeDisabled();
  await expect(threshold).toHaveValue(String(start.settings.exports.personalApprovalThreshold));
  await expect(reason).toHaveValue('');
  expect(submissions).toEqual(Array(2).fill({ settings: exported, reason: 'Review the export threshold' }));
  const pending = await read();
  expect(pending.settings).toEqual(start.settings);
  expect(pending.pending.status).toBe('SUBMITTED');
  await page.screenshot({ path: evidence(`docs/erp/screenshots/p005/${info.project.name}-pending.png`) });

  // Exercise a longer list without changing the actual approval workflow.
  await page.route('**' + endpoint, async route => {
    const response = await route.fetch();
    const json = await response.json();
    const change = json.data.pending;
    change.chain[change.currentStep - 1] = 'SYSADM|DIR|ITADM';
    await route.fulfill({ response, json });
  });
  await page.reload();
  const notice = page.getByTestId('pending-change');
  await expect(notice).toContainText('SYSADM or DIR or ITADM');
  const approvals = notice.getByRole('link', { name: 'Approvals' });
  await expect(approvals).toHaveAttribute('href', '/admin/approvals');
  await approvals.click();
  await expect(page).toHaveURL(/\/admin\/approvals$/);
});

test('P005 checks console access, direct access, and the feature flag', async ({ page, request, browser }, info) => {
  const company = await isolatedCompany(request, 'P005D', info);
  await page.addInitScript((identity) => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), company.identity('PM'));
  await page.goto(path);
  await expect(page.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(page)).getByRole('link', { name: settingsTitle, exact: true })).toHaveCount(0);

  const admin = await browser.newPage({ baseURL: info.project.use.baseURL, viewport: info.project.use.viewport });
  await admin.addInitScript((identity) => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), company.identity('SYSADM'));
  await admin.goto(path);
  await expect(admin.getByRole('heading', { name: settingsTitle })).toBeVisible();
  await expect(admin.getByLabel(thresholdLabel)).toBeDisabled();
  await expect(admin.getByRole('button', { name: 'Send for approval' })).toHaveCount(0);

  const flag = await request.patch('/api/v1/core/feature-flags/ff.iam.p0207', {
    headers: company.headers('SYSADM'),
    data: { scope: { level: 'company', companyId: company.id }, enabled: false, reason: 'P005 flag-off fixture' },
  });
  expect(flag.status(), await flag.text()).toBe(200);
  await admin.reload();
  await expect(admin.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(admin)).getByRole('link', { name: settingsTitle, exact: true })).toHaveCount(0);
  await admin.close();
});
