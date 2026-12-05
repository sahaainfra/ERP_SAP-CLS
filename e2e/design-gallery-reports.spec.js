import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { menu } from './shell-helpers.js';

test.use({ serviceWorkers: 'block' });
const designPath = '/admin/design-system';
const formsPath = designPath + '/forms';

async function signIn(page, company, role) {
  await page.addInitScript((v) => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), company.identity(role));
}

test('filtered contrast rows reconcile with the source and the JSON export stays complete', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P061', info);
  await signIn(page, company, 'SYSADM');
  const endpoint = '**/api/v1/ui/style-guide';
  const response = await request.get('/api/v1/ui/style-guide', { headers: company.headers() });
  expect(response.ok()).toBe(true);
  const { tokens, contrast } = (await response.json()).data;
  await page.route(endpoint, (r) => r.abort());
  await page.goto(designPath);
  const main = page.getByRole('main');
  const retry = main.getByRole('button', { name: /try again/i });
  await expect(retry).toBeVisible();
  await expect(page.getByTestId('contrast-summary')).toHaveCount(0);
  await page.unroute(endpoint);
  await retry.click();
  await expect(main).toContainText('This page requires ui.styleguide.view.');
  await main.getByLabel('Contrast theme').selectOption('dark');
  const expected = contrast.rows.filter((r) => r.theme === 'dark');
  await expect(page.getByTestId('contrast-table').locator('tbody tr')).toHaveCount(expected.length);
  await expect(main.getByRole('status').filter({ hasText: 'contrast pairs' })).toHaveText(`${expected.length} of ${contrast.rows.length} contrast pairs`);
  await main.getByLabel('Only pairs that fail').check();
  await expect(main.getByRole('status').filter({ hasText: 'contrast pairs' })).toHaveText(`${expected.filter((r) => !r.aa).length} of ${contrast.rows.length} contrast pairs`);
  const downloadPromise = page.waitForEvent('download');
  const auditPromise = page.waitForResponse((r) => r.url().endsWith('/core/audit/export-log') && r.request().method() === 'POST');
  await main.getByRole('button', { name: 'Export the tokens' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('design-tokens.json');
  expect(JSON.parse(await readFile(await download.path(), 'utf8'))).toEqual(tokens);
  const audit = await auditPromise;
  expect(audit.ok()).toBe(true);
  expect(audit.request().postDataJSON()).toMatchObject({ report: 'design-tokens.json', sensitive: true });
});

test('form examples retain edits across search and registry retry', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P062', info);
  await signIn(page, company, 'SYSADM');
  const endpoint = '**/api/v1/ui/form-registry';
  await page.route(endpoint, (r) => r.abort());
  await page.goto(formsPath);
  const search = page.getByRole('searchbox', { name: 'Find a component' });
  await page.locator('#g-0-default').fill('Synthetic editable title');
  await search.fill('absent-field');
  await expect(page.getByRole('status').filter({ hasText: '0 of 21 components' })).toBeVisible();
  await page.getByRole('button', { name: 'Show all' }).click();
  await expect(search).toBeFocused();
  await expect(page.locator('#g-0-default')).toHaveValue('Synthetic editable title');
  const retry = page.getByRole('main').getByRole('button', { name: /try again/i });
  await expect(retry).toBeVisible();
  await page.unroute(endpoint);
  const recovered = page.waitForResponse((r) => r.url().endsWith('/ui/form-registry') && r.ok());
  await retry.click();
  const registry = (await (await recovered).json()).data;
  const tables = page.locator('.gallery-registry table');
  for (const [i, entries] of [registry.forms, registry.lookups, registry.duplicateChecks, registry.createFrom].entries()) {
    await expect(tables.nth(i).locator('caption')).toContainText(`(${entries.length})`);
    await expect(tables.nth(i).locator('tbody tr')).toHaveCount(entries.length);
  }
  await expect(page.locator('#g-0-default')).toHaveValue('Synthetic editable title');
});

test('field access follows the registry on direct links and in the menu', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P061SE', info);
  await signIn(page, company, 'SE');
  for (const path of [designPath, formsPath]) {
    await page.goto(path);
    await expect(page.getByTestId('no-permission')).toBeVisible();
    await expect((await menu(page)).locator(`a[href="${path}"]`)).toHaveCount(0);
  }
});

test('the gallery flags apply independently to each company', async ({ page, request }, info) => {
  const off = await isolatedCompany(request, 'P061OFF', info);
  const on = await isolatedCompany(request, 'P061ON', info);
  for (const flag of ['ff.ui.p0301', 'ff.ui.p0302']) {
    const response = await request.patch('/api/v1/core/feature-flags/' + flag, {
      headers: off.headers(),
      data: { scope: { level: 'company', companyId: off.id }, enabled: false, reason: 'Verify gallery availability' },
    });
    expect(response.ok()).toBe(true);
  }
  await signIn(page, off, 'SYSADM');
  for (const path of [designPath, formsPath]) {
    await page.goto(path);
    await expect(page.getByTestId('flag-off')).toBeVisible();
  }
  await page.evaluate((v) => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), on.identity('SYSADM'));
  // The dev header is initialized on each document load. A new tab represents the other company.
  const other = await page.context().newPage();
  await other.goto('/home');
  for (const [name, path] of [['Design System', designPath], ['Form Components', formsPath]]) {
    await (await menu(other)).getByRole('link', { name, exact: true }).click();
    await expect(other).toHaveURL(new RegExp(path + '$'));
    await expect(other.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
  }
});

test('an empty form registry reports zero while the date and line examples remain usable', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P062ZERO', info);
  await signIn(page, company, 'SYSADM');
  await page.route('**/api/v1/ui/form-registry', (r) => r.fulfill({
    json: { data: { forms: [], lookups: [], duplicateChecks: [], createFrom: [] } },
  }));
  await page.goto(formsPath);
  const registry = page.locator('.gallery-registry');
  await expect(registry.locator('caption').filter({ hasText: '(0)' })).toHaveCount(4);
  await expect(registry.locator('tbody tr')).toHaveCount(0);
  const date = page.locator('#g-5-default');
  for (const [input, formatted] of [['31-12-2026', '31-Dec-2026'], ['01-01-2027', '01-Jan-2027']]) {
    await date.fill(input);
    await date.press('Enter');
    await expect(date).toHaveValue(formatted);
  }
  await expect(page.getByTestId('total-amount')).toHaveText('1,45,000.00');
});
