import { test, expect } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';

test.use({ serviceWorkers: 'block' });

async function signIn(page, identity) {
  await page.addInitScript((value) => {
    localStorage.setItem('erp.dev.identity', JSON.stringify(value));
  }, identity);
}

test('Home recovers from a failed launchpad read without reporting zero counts', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P058', info);
  await signIn(page, company.identity('PM'));
  const endpoint = '**/api/v1/ui/launchpad';
  await page.route(endpoint, (route) => route.abort());
  await page.goto('/home');
  const retry = page.locator('.launchpad').getByRole('button', { name: /retry|try again/i });
  await expect(retry).toBeVisible();
  await expect(page.getByTestId('pending-drafts')).toHaveCount(0);
  await page.unroute(endpoint);
  await retry.click();
  await expect(page.getByTestId('pending-drafts')).toHaveAttribute('data-count', '0');
  await expect(page.getByTestId('no-favourites')).toBeVisible();
  await page.getByTestId('pending-drafts').getByRole('link').click();
  await expect(page).toHaveURL(/\/account\/drafts$/);
});

test('an unchanged group raises no request and a failed edit retains the draft', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P059', info);
  await signIn(page, company.identity());
  await page.goto('/admin/navigation');
  await page.locator('tr.row-group').first().getByRole('button', { name: /^Change / }).click();
  const dialog = page.getByRole('dialog');
  const reason = dialog.locator('[name=reason]');
  const label = dialog.locator('[name=label]');
  await reason.fill('Clarify this group label');
  const bodies = [];
  await page.route('**/api/v1/ui/navigation/changes', (route) => {
    bodies.push(route.request().postDataJSON());
    return route.fulfill({ status: 409, json: { error: { code: 'CONFLICT', message: 'Registry entry changed' } } });
  });
  await dialog.getByRole('button', { name: 'Request change' }).click();
  await expect(dialog).toContainText('Nothing is different');
  expect(bodies).toHaveLength(0);
  await label.fill('Updated group');
  await dialog.locator('form').evaluate((form) => {
    form.requestSubmit();
    form.requestSubmit();
  });
  await expect.poll(() => bodies.length).toBe(1);
  await expect(dialog).toContainText('Registry entry changed');
  expect(bodies[0].changes).toEqual({ label: 'Updated group' });
  await expect(reason).toHaveValue('Clarify this group label');
  await expect(label).toHaveValue('Updated group');
});

test('field staff can open Home and cannot open Navigation Registry', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P058SE', info);
  await signIn(page, company.identity('SE'));
  await page.goto('/home');
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
  await expect(page.locator('#sh-nav a[href="/admin/navigation"]')).toHaveCount(0);
  await page.goto('/admin/navigation');
  await expect(page.getByTestId('no-permission')).toBeVisible();
  const response = await request.get('/api/v1/ui/navigation/registry', { headers: company.headers('SE') });
  expect(response.status()).toBe(403);
});

test('the company shell flag gates both direct links', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P059FLAG', info);
  const response = await request.patch('/api/v1/core/feature-flags/ff.ui.p0305', {
    headers: company.headers(),
    data: { scope: { level: 'company', companyId: company.id }, enabled: false, reason: 'Verify shell route access' },
  });
  expect(response.ok()).toBe(true);
  await signIn(page, company.identity());
  for (const path of ['/home', '/admin/navigation']) {
    await page.goto(path);
    await expect(page.locator('main')).toContainText('ff.ui.p0305 is OFF');
  }
});
