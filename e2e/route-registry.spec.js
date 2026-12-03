import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { toCsv } from '../src/client/platform/format.js';
import { isolatedCompany } from './fixtures.js';
import { evidence } from './output.js';
import { menu } from './shell-helpers.js';

const route = '/admin/security/routes';
const endpoint = '/api/v1/core/routes';

test('P004 reconciles filtered rows, page bounds and CSV and restores the list on Back', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P004', info);
  await page.addInitScript((identity) => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), company.identity('SYSADM'));
  await page.goto('/admin/about');
  const link = (await menu(page)).getByRole('link', { name: 'Route Registry', exact: true });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page.getByTestId('route-summary')).toContainText('100%');
  const filters = page.getByRole('button', { name: 'Filters', exact: true });
  const phone = await filters.isVisible();
  if (phone) {
    await filters.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Filters' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(filters).toBeFocused();
    await filters.click();
    await page.screenshot({ path: evidence(`docs/erp/screenshots/p004/${info.project.name}-filters.png`) });
  }
  await page.getByRole('combobox', { name: 'Method', exact: true }).selectOption('GET');
  await page.getByRole('combobox', { name: 'Sort by' }).selectOption('-path');
  if (phone) await page.getByRole('button', { name: 'Done', exact: true }).click();
  await page.getByRole('searchbox').fill('/api/v1');
  const next = page.getByRole('button', { name: 'Next', exact: true });
  await next.click();

  const api = await request.get(endpoint, { headers: company.headers('SYSADM'), params: { page: 2, pageSize: 50, q: '/api/v1', 'filter[method]': 'GET', sort: '-path' } });
  expect(api.ok()).toBeTruthy();
  const { data, meta } = await api.json();
  await expect(page.locator('tbody tr')).toHaveCount(data.length);
  await expect(page.locator('tbody td:nth-child(2)')).toHaveText(data.map((row) => row.path));
  await expect(page.locator('.pager')).toContainText(String(meta.total));
  await expect(page.locator('.pager')).toContainText(`2 of ${meta.totalPages}`);
  await expect(page.getByRole('region', { name: 'Routes', exact: true })).toHaveAttribute('tabindex', '0');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));
  expect((await next.boundingBox()).height).toBeGreaterThanOrEqual(44);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export CSV' }).click()]);
  expect(file.suggestedFilename()).toBe('route-registry.csv');
  const csv = toCsv(['Method', 'Path', 'Module', 'Protection', 'Permission', 'Scope', 'Rate class', 'Public', 'Audited', 'Last test', 'Detail'], data.map((r) => [r.method, r.path, r.module, r.guard, r.permission ?? '', r.scope, r.rateClass, r.public ? 'Yes' : 'No', r.audit ? 'Yes' : 'No', r.lastTestResult ?? '', r.lastTestDetail ?? '']));
  expect(await readFile(await file.path(), 'utf8')).toBe(csv);
  await page.screenshot({ path: evidence(`docs/erp/screenshots/p004/${info.project.name}-filtered.png`) });

  await page.goto('/admin/about');
  await page.goBack();
  await expect(page.locator('tbody td:nth-child(2)')).toHaveText(data.map((row) => row.path));
  await page.goto(`${route}?filter%5Bmethod%5D=GET&q=%2Fapi%2Fv1&page=${meta.totalPages}`);
  await expect(next).toBeDisabled();
  await page.getByRole('searchbox').fill('p004-no-matching-routes');
  await expect(page.getByRole('heading', { name: 'No routes' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
});

test('P004 respects menu authorization and recovers after a failed read', async ({ page, request, browser }, info) => {
  const company = await isolatedCompany(request, 'P004D', info);
  await page.addInitScript((identity) => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), company.identity('PM'));
  await page.goto('/home');
  await expect((await menu(page)).getByRole('link', { name: 'Route Registry', exact: true })).toHaveCount(0);
  await page.goto(route);
  await expect(page.getByTestId('no-permission')).toBeVisible();

  const admin = await browser.newPage({ baseURL: info.project.use.baseURL, viewport: info.project.use.viewport });
  await admin.addInitScript((identity) => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), company.identity('SYSADM'));
  const listRequest = /\/api\/v1\/core\/routes(?:\?|$)/;
  await admin.route(listRequest, (intercepted) => intercepted.fulfill({
    status: 503,
    json: { error: { code: 'UNAVAILABLE', message: 'Route registry temporarily unavailable', correlationId: 'p004-retry' } },
  }));
  await admin.goto(route);
  await expect(admin.getByTestId('correlation-id')).toHaveText('p004-retry');
  await admin.unroute(listRequest);
  await admin.getByRole('button', { name: 'Try again' }).click();
  await expect(admin.getByTestId('route-summary')).toContainText('100%');
  const flag = await request.patch('/api/v1/core/feature-flags/ff.iam.p0207', {
    headers: company.headers('SYSADM'),
    data: { scope: { level: 'company', companyId: company.id }, enabled: false, reason: 'P004 flag-off fixture' },
  });
  expect(flag.status(), await flag.text()).toBe(200);
  await admin.reload();
  await expect(admin.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(admin)).getByRole('link', { name: 'Route Registry', exact: true })).toHaveCount(0);
  await admin.close();
});
