import { expect, test } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { evidence } from './output.js';
import { menu } from './shell-helpers.js';

const path = '/account/elevation';
test.use({ serviceWorkers: 'block' });

async function open(page, fixture, role = 'ITADM', suffix = '') {
  await page.addInitScript(identity => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), fixture.identity(role));
  await page.goto(path + suffix);
}

test('AC-04 P039 opens the account report through the IT administrator shell', async ({ page, request }, info) => {
  const fixture = await isolatedCompany(request, 'P039', info);
  await open(page, fixture);
  await expect(page.getByRole('heading', { name: 'No requests' })).toBeVisible();
  await expect(page.locator('select[name=roleId] option').nth(1)).toBeAttached();
  await page.screenshot({ path: evidence('docs/erp/screenshots/p039/' + info.project.name + '.png') });
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(1);
});

test('AC-03 P039 recovers the roles and list independently and preserves the reason', async ({ page, request }, info) => {
  const fixture = await isolatedCompany(request, 'P039R', info);
  const roles = '**/iam/elevation-roles';
  const list = '**/iam/elevations?**';
  const fail = route => route.fulfill({ status: 503, json: { error: { message: 'Temporarily unavailable', code: 'UNAVAILABLE', correlationId: 'request-retry' } } });
  await page.route(roles, fail);
  await page.route(list, fail);
  await open(page, fixture, 'ITADM', '?page=9');
  const form = page.getByRole('form');
  await form.locator('textarea').fill('Review the close period');
  await expect(form.getByRole('button', { name: 'Send the request' })).toBeDisabled();
  await expect(form.getByTestId('correlation-id')).toHaveText('request-retry');
  await page.unroute(roles);
  await form.getByRole('button', { name: 'Try again' }).click();
  await expect(form.locator('select[name=roleId] option').nth(1)).toBeAttached();
  await expect(page.getByTestId('correlation-id')).toHaveText('request-retry');
  await page.unroute(list);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'No requests' })).toBeVisible();
  await expect(page).not.toHaveURL(/page=9/);
  await expect(form.locator('textarea')).toHaveValue('Review the close period');
});

test('AC-04 P039 respects the role and feature flag at both entry points', async ({ page, request }, info) => {
  const fixture = await isolatedCompany(request, 'P039F', info);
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
