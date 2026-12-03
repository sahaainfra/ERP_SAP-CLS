import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { isolatedCompany } from './fixtures.js';
import { menu } from './shell-helpers.js';

test.use({ serviceWorkers: 'block' });

async function admin(page, info) {
  const fixture = await isolatedCompany(page.request, 'P016', info);
  await page.addInitScript(v => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), fixture.identity());
  return fixture;
}

test('P016 restores the filtered page, reconciles bounds, exports its exact records and audits its scope', async ({ page }, info) => {
  const fixture = await admin(page, info);
  const prefix = 'fixture.' + fixture.id + '.';
  for (let i = 1; i <= 27; i++) {
    const res = await page.request.post('/api/v1/core/connectors', { headers: fixture.headers('ITADM'), data: {
      code: prefix + String(i).padStart(2, '0'), name: i === 27 ? 'Excluded' : 'Office, mail ' + i,
      type: 'email', provider: 'sandbox', config: { fromAddress: 'fixture@example.com' }, reason: 'exercise the filtered list',
    } });
    expect(res.status()).toBe(201);
  }
  await page.goto('/admin/integrations?q=Office&type=email&status=PENDING&page=9');
  const code = prefix + '26';
  await expect(page.locator('.pager')).toContainText('26 connectors, page 2 of 2');
  await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();
  await expect(page.getByTestId(/^connector-/)).toHaveCount(1);
  await page.getByRole('link', { name: code, exact: true }).click();
  await expect(page.getByRole('heading', { name: code })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/page=2/);
  await expect(page.getByTestId('connector-' + code)).toBeVisible();
  const csv = page.getByRole('button', { name: 'Export CSV' });
  const [file, audit] = await Promise.all([
    page.waitForEvent('download'),
    page.waitForResponse(r => r.url().endsWith('/core/audit/export-log') && r.request().method() === 'POST'),
    csv.click(),
  ]);
  expect(audit.ok()).toBeTruthy();
  expect(audit.request().postDataJSON()).toMatchObject({ report: 'connectors.csv', rows: 1, sensitive: true, filters: { q: 'Office', type: 'email', status: 'PENDING', page: '2' } });
  expect(file.suggestedFilename()).toBe('connectors.csv');
  expect(await readFile(await file.path(), 'utf8')).toBe('Code,Name,Type,Provider,Environment,Status,Health,Last tested (IST)\r\n' + code + ',"Office, mail 26",email,sandbox,development,PENDING,not tested,\r\n');

  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route('**/api/v1/core/connectors?*', async route => {
    await pending;
    await route.continue();
  });
  const filters = page.getByRole('button', { name: 'Filters', exact: true });
  if (await filters.count()) {
    expect((await filters.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await filters.press('Enter');
  }
  await expect(page.getByRole('combobox', { name: 'Type', exact: true })).toHaveValue('email');
  await expect(page.getByRole('combobox', { name: 'Status', exact: true })).toHaveValue('PENDING');
  await page.getByRole('searchbox').fill('unmatched');
  if (await filters.count()) {
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(filters).toBeFocused();
  }
  await expect(csv).toBeDisabled();
  await expect(page.getByTestId(/^connector-/)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'No connectors match' })).toHaveCount(0);
  release();
  await expect(page.getByRole('heading', { name: 'No connectors match' })).toBeVisible();
  await expect(page).not.toHaveURL(/page=/);
});

test('P016 SYSADM menu opens the list, failed reads recover, and disabling the flag guards the route', async ({ page }, info) => {
  const fixture = await admin(page, info);
  let offline = true;
  await page.route('**/api/v1/core/connectors?*', route => offline ? route.abort() : route.continue());
  await page.goto('/admin/about');
  await (await menu(page)).getByRole('link', { name: 'Connectors', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/integrations$/);
  const retry = page.getByRole('button', { name: /retry|try again/i });
  await expect(retry).toBeVisible();
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
  offline = false;
  await retry.click();
  await expect(page.getByRole('heading', { name: 'No connectors' })).toBeVisible();
  const disabled = await page.request.patch('/api/v1/core/feature-flags/ff.core.p0108', {
    headers: fixture.headers(), data: { scope: { level: 'company', companyId: fixture.id }, enabled: false, reason: 'verify company connector visibility' },
  });
  expect(disabled.ok()).toBeTruthy();
  await page.reload();
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).getByRole('link', { name: 'Connectors', exact: true })).toHaveCount(0);
});
