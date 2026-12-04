import { expect, test } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { evidence } from './output.js';
import { menu } from './shell-helpers.js';

const path = '/admin/elevation-approvals';
test.use({ serviceWorkers: 'block' });

async function open(page, fixture, role = 'ITADM', suffix = '') {
  await page.addInitScript(identity => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), fixture.identity(role));
  await page.goto(path + suffix);
}

test('AC-04 P040 opens the approvals worklist through the IT administrator shell', async ({ page, request }, info) => {
  const fixture = await isolatedCompany(request, 'P040', info);
  await open(page, fixture);
  await expect(page.getByRole('heading', { name: 'Nothing is waiting for you' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'In force' })).toBeVisible();
  await page.screenshot({ path: evidence('docs/erp/screenshots/p040/' + info.project.name + '.png') });
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(1);
});

test('AC-04 P040 respects the role and feature flag at both entry points', async ({ page, request }, info) => {
  const fixture = await isolatedCompany(request, 'P040F', info);
  await open(page, fixture, 'EMP');
  await expect(page.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(0);
  const flag = await request.patch('/api/v1/core/feature-flags/ff.iam.p0205', { headers: fixture.headers(), data: {
    scope: { level: 'company', companyId: fixture.id }, enabled: false, reason: 'Verify account elevation menu and route',
  } });
  expect(flag.ok()).toBeTruthy();
  const tab = await page.context().newPage();
  await open(tab, fixture);
  await expect(tab.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(tab)).locator('a[href="' + path + '"]')).toHaveCount(0);
});

test('AC-04 P040 retries a failed queue, clamps its page, and restricts review tabs', async ({ page, request }, info) => {
  const fixture = await isolatedCompany(request, 'P040R', info);
  const pathPattern = '**/iam/elevations?**';
  await page.route(pathPattern, route => route.fulfill({ status: 503, json: {
    error: { code: 'UNAVAILABLE', message: 'Queue unavailable', correlationId: 'p040-queue' },
  } }));
  await open(page, fixture, 'PM', '?tab=all&page=9');
  await expect(page.getByTestId('correlation-id')).toHaveText('p040-queue');
  await expect(page.getByRole('tab')).toHaveCount(1);
  await page.unroute(pathPattern);
  const firstPage = page.waitForResponse(r => {
    const url = new URL(r.url());
    return url.pathname.endsWith('/iam/elevations') && url.searchParams.get('filter[awaiting]') === 'true' && url.searchParams.get('page') === '1';
  });
  await page.getByRole('button', { name: 'Try again' }).click();
  expect((await firstPage).ok()).toBeTruthy();
  await expect(page.getByRole('heading', { name: 'Nothing is waiting for you' })).toBeVisible();
  await expect(page).not.toHaveURL(/page=9/);
});

test('AC-05 P040 withholds decision controls for a reviewer’s own pending request', async ({ page, request }, info) => {
  const fixture = await isolatedCompany(request, 'P040S', info);
  await page.route('**/iam/elevations?**', route => route.fulfill({ json: {
    data: [{ id: 41, username: 'reviewer', displayName: 'Reviewer', roleCode: 'AUD', reason: 'Review quarter end',
      status: 'REQUESTED', requestedHours: 2, awaitingMe: true, mine: true }],
    meta: { total: 1, totalPages: 1, page: 1, pageSize: 25 },
  } }));
  await open(page, fixture);
  const row = page.getByTestId('elevation-41');
  await expect(row.getByRole('button', { name: 'Open elevation 41' })).toBeVisible();
  await expect(row.getByRole('button', { name: /^(Approve|Reject) elevation/ })).toHaveCount(0);
});
