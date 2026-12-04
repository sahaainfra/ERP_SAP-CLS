import { expect, test } from '@playwright/test';
import { counterAt, totpAt } from '../src/server/platform/identity/totp.js';
import { evidence } from './output.js';

// The sign-in fixture supplies a separate ITADM account for each viewport.
test.use({ baseURL: 'http://localhost:3101', serviceWorkers: 'block' });

test('AC-05 P039 requests, filters, inspects and cancels the signed-in person’s own access', async ({ page }, info) => {
  const username = `elevation-request-${info.project.name}-${info.project.name === 'mobile' ? 'm' : 'd'}`;
  await page.goto('/');
  await page.getByLabel('Username, email or mobile').fill(username);
  await page.getByLabel('Password', { exact: true }).fill('Excavator-Test-9-Pw');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const secret = (await page.getByTestId('totp-secret').textContent()).trim();
  await page.getByLabel('Code', { exact: true }).fill(totpAt(secret, counterAt(Date.now())));
  await page.getByRole('button', { name: 'Verify', exact: true }).click();
  await page.getByRole('button', { name: 'I have saved these codes' }).click();
  await expect(page.getByLabel('Username, email or mobile')).toHaveCount(0);
  await page.goto('/account/elevation');
  const form = page.getByRole('form');
  await form.locator('[name=roleId]').selectOption({ label: 'AUD - Internal Auditor' });
  await form.locator('[name=scopeType]').selectOption('OWN');
  const reason = 'Review the quarterly close';
  await form.locator('[name=reason]').fill(reason);
  const response = page.waitForResponse(r => r.url().endsWith('/iam/elevations') && r.request().method() === 'POST');
  await form.getByRole('button', { name: 'Send the request' }).click();
  const posted = await response;
  expect(posted.ok(), await posted.text()).toBeTruthy();
  expect(posted.request().postDataJSON()).toMatchObject({ hours: 4, reason, scopeType: 'OWN', scopeIds: [] });
  const id = (await posted.json()).data.id;
  await expect(form.locator('[name=scopeType]')).toHaveValue('COMPANY');
  const phone = page.viewportSize().width < 768;
  if (phone) await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByLabel('Search requests').fill('quarterly');
  await page.getByRole('combobox', { name: 'Status', exact: true }).selectOption('REQUESTED');
  const refreshed = page.waitForResponse(r => {
    const url = new URL(r.url());
    return url.pathname.endsWith('/iam/elevations') && url.searchParams.get('sort') === 'createdAt'
      && url.searchParams.get('filter[mine]') === 'true' && url.searchParams.get('filter[status]') === 'REQUESTED' && url.searchParams.get('q') === 'quarterly';
  });
  await page.getByRole('combobox', { name: 'Request order' }).selectOption('createdAt');
  const result = await (await refreshed).json();
  expect(result.data.map(row => row.id)).toEqual([id]);
  expect(result.meta.total).toBe(1);
  if (phone) await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByText('1 requests, page 1 of 1')).toBeVisible();
  const opener = page.getByRole('button', { name: 'Open request ' + id });
  expect((await opener.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await opener.click();
  const detail = page.getByTestId('elevation-detail');
  await expect(detail).toContainText(reason);
  await expect(detail.locator('h2')).toBeFocused();
  await page.screenshot({ path: evidence('docs/erp/screenshots/p039/detail-' + info.project.name + '.png') });
  await page.reload();
  await expect(detail).toContainText(reason);
  await page.goBack();
  await expect(detail).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(page).toHaveURL(/q=quarterly/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Cancel request ' + id }).click();
  await expect(page.getByTestId('elevation-notice')).toContainText('cancelled');
  await expect(page.getByText('No requests match these filters.')).toBeVisible();
  await page.goto('/account/elevation?status=CANCELLED');
  const row = page.getByTestId('elevation-' + id);
  await expect(row).toContainText('Cancelled');
  await expect(row.getByRole('button', { name: /Cancel request/ })).toHaveCount(0);
});
