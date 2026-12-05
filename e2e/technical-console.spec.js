import { test, expect } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { menu } from './shell-helpers.js';

test.use({ serviceWorkers: 'block' });

async function signIn(page, identity) {
  await page.addInitScript((v) => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), identity);
}

test('the console counts exactly the authorized destinations and retries build information independently', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P060IT', info);
  await signIn(page, company.identity('ITADM'));
  const navigation = await request.get('/api/v1/ui/navigation', { headers: company.headers('ITADM') });
  expect(navigation.ok()).toBe(true);
  const group = (await navigation.json()).data.groups.find((item) => item.placement === 'console');
  const routes = group.pages.filter((p) => p.route !== '/admin/console').map((p) => p.route);
  const about = '**/api/v1/core/about';
  await page.route(about, (route) => route.abort());
  if (info.project.name === 'desktop') {
    await page.goto('/home');
    await (await menu(page)).getByRole('link', { name: 'Technical Console', exact: true }).click();
  } else {
    await page.goto('/admin/console');
  }
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: `Console pages (${routes.length})`, exact: true })).toBeVisible();
  const links = main.locator('.lp-tiles a');
  expect(await links.evaluateAll((anchors) => anchors.map((a) => a.getAttribute('href')))).toEqual(routes);
  const retry = main.getByRole('button', { name: /retry|try again/i });
  await expect(retry).toBeVisible();
  await page.unroute(about);
  await page.route(about, (route) => route.fulfill({ json: { data: {
    version: '2.3.1', buildId: 'fixture-14', environment: 'test', builtAt: '2026-12-01T23:59:00Z',
  } } }));
  await retry.click();
  await expect(main.getByTestId('console-version')).toHaveText('2.3.1');
  await expect(main.locator('time')).toHaveAttribute('datetime', '2026-12-01T23:59:00Z');
  await links.first().focus();
  await expect(links.first()).toBeFocused();
  expect((await links.first().boundingBox()).height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press('Enter');
  await expect.poll(() => new URL(page.url()).pathname).toBe(routes[0]);
});

test('a successful empty console group shows zero destinations', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P060ZERO', info);
  await signIn(page, company.identity());
  await page.route('**/api/v1/ui/navigation', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const group = body.data.groups.find((item) => item.placement === 'console');
    group.pages = group.pages.filter((p) => p.route === '/admin/console');
    await route.fulfill({ response, json: body });
  });
  await page.goto('/admin/console');
  await expect(page.getByRole('heading', { name: 'Console pages (0)' })).toBeVisible();
  await expect(page.getByTestId('empty-state')).toContainText('No console pages are available for your role.');
  await expect(page.getByTestId('console-version')).toBeVisible();
});

test('field staff have neither a console menu link nor direct access', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P060SE', info);
  await signIn(page, company.identity('SE'));
  await page.goto('/admin/console');
  await expect(page.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/admin/console"]')).toHaveCount(0);
  await expect(page.getByTestId('console-version')).toHaveCount(0);
});

test('turning the shell flag off for a company gates the console', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P060FLAG', info);
  const response = await request.patch('/api/v1/core/feature-flags/ff.ui.p0305', {
    headers: company.headers(),
    data: { scope: { level: 'company', companyId: company.id }, enabled: false, reason: 'Verify console flag fallback' },
  });
  expect(response.ok()).toBe(true);
  await signIn(page, company.identity());
  await page.goto('/admin/console');
  await expect(page.locator('main')).toContainText('ff.ui.p0305 is OFF');
  await expect(page.getByTestId('console-version')).toHaveCount(0);
});
