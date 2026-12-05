import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { isolatedCompany } from './fixtures.js';
import { menu } from './shell-helpers.js';

test.use({ serviceWorkers: 'block' });
const drafts = '/api/v1/ui/drafts';

async function seed(request, company, role, user, title, key = '') {
  const endpoint = drafts + '/ui.sample_request' + (key ? '/' + key : '');
  const r = await request.put(endpoint, {
    headers: company.headers(role, user), data: { title, payload: { title }, savedBy: 'manual' },
  });
  expect(r.ok(), await r.text()).toBe(true);
  return (await r.json()).data;
}

async function signIn(page, identity) {
  await page.addInitScript((v) => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), identity);
}

test('the filtered list survives Resume and Back, exports all matches, and corrects the page after discard', async ({ page, request }, info) => {
  test.setTimeout(90000);
  const c = await isolatedCompany(request, 'P063PM', info);
  const role = 'PM';
  const user = 'draft-owner';
  for (let i = 1; i <= 26; i++) {
    await seed(request, c, role, user, 'Steel ' + String(i).padStart(2, '0'), i === 26 ? '' : String(i));
  }
  await seed(request, c, role, user, 'Concrete', '27');
  await signIn(page, c.identity(role, user));
  await page.goto('/home');
  await (await menu(page)).getByRole('link', { name: 'My Drafts', exact: true }).click();
  const main = page.locator('.my-drafts');
  const search = main.getByRole('searchbox', { name: 'Search drafts' });
  await search.fill('Steel');
  const filterButton = main.getByRole('button', { name: 'Filters', exact: true });
  if (await filterButton.isVisible()) await filterButton.click();
  await main.getByRole('combobox', { name: 'Sort', exact: true }).selectOption('title');
  await main.getByRole('combobox', { name: 'Form', exact: true }).selectOption('ui.sample_request');
  if (await main.getByRole('dialog').isVisible()) {
    await page.keyboard.press('Escape');
    await expect(filterButton).toBeFocused();
  }
  await expect(main.locator('tbody tr')).toHaveCount(25);
  await main.getByRole('button', { name: 'Next' }).click();
  await expect(main.locator('tbody tr')).toHaveCount(1);
  await main.getByRole('button', { name: 'Resume' }).click();
  await expect(page).toHaveURL(/sample-requests\?new=1$/);
  await page.goBack();
  await expect(search).toHaveValue('Steel');
  await expect(main.locator('tbody tr')).toHaveCount(1);
  await expect(main.locator('tbody tr')).toContainText('Steel 26');

  const downloadPromise = page.waitForEvent('download');
  const auditPromise = page.waitForResponse((r) => r.url().endsWith('/core/audit/export-log') && r.request().method() === 'POST');
  await main.getByRole('button', { name: 'Export CSV' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('my-drafts.csv');
  const lines = (await readFile(await download.path(), 'utf8')).trimEnd().split('\r\n');
  expect(lines[0]).toBe('Form,Title,Record,Saved at,How,Size (KB)');
  expect(lines.slice(1).map((line) => line.split(',')[1])).toEqual(Array.from({ length: 26 }, (_, i) => 'Steel ' + String(i + 1).padStart(2, '0')));
  const audit = await auditPromise;
  expect(audit.ok()).toBe(true);
  expect(audit.request().postDataJSON()).toMatchObject({ rows: 26, filters: { q: 'Steel', sort: 'title', formCode: 'ui.sample_request' } });

  await main.getByRole('checkbox', { name: 'Select the draft Steel 26', exact: true }).check();
  page.once('dialog', (dialog) => dialog.dismiss());
  await main.getByRole('button', { name: 'Discard 1 selected' }).click();
  await expect(main.locator('tbody tr')).toContainText('Steel 26');
  page.once('dialog', (dialog) => dialog.accept());
  await main.getByRole('button', { name: 'Discard 1 selected' }).click();
  await expect(main.getByTestId('drafts-notice')).toContainText('1 draft(s) discarded');
  await expect(main.locator('tbody tr')).toHaveCount(25);
  await expect(main.getByRole('button', { name: 'Next' })).toBeDisabled();
});

test('field staff see only their own company drafts and can recover from failed reads and exports', async ({ page, request }, info) => {
  const c = await isolatedCompany(request, 'P063SE', info);
  const other = await isolatedCompany(request, 'P063ALT', info);
  await seed(request, c, 'SE', 'field-owner', 'Survey notes');
  await seed(request, c, 'SE', 'other-owner', 'Private pier notes');
  await seed(request, other, 'SE', 'field-owner', 'Other company notes');
  await signIn(page, c.identity('SE', 'field-owner'));
  const endpoint = '**/api/v1/ui/drafts?*';
  await page.route(endpoint, (r) => r.abort());
  await page.goto('/account/drafts');
  const main = page.locator('.my-drafts');
  const retry = main.getByRole('button', { name: /try again/i });
  await expect(retry).toBeVisible();
  await expect(main.getByText('No drafts', { exact: true })).toHaveCount(0);
  await page.unroute(endpoint);
  await retry.click();
  await expect(main.locator('tbody tr')).toHaveCount(1);
  await expect(main.locator('tbody tr')).toContainText('Survey notes');
  await page.route(endpoint, (r) => r.abort());
  await main.getByRole('button', { name: 'Export CSV' }).click();
  await expect(main.getByRole('alert')).toBeVisible();
  await page.unroute(endpoint);
  const downloaded = page.waitForEvent('download');
  await main.getByRole('button', { name: 'Export CSV' }).click();
  const csv = await readFile(await (await downloaded).path(), 'utf8');
  expect(csv).toContain('Survey notes');
  expect(csv).not.toMatch(/Private pier|Other company/);
  await main.getByRole('searchbox').fill('missing');
  await expect(main.getByRole('heading', { name: 'No drafts match' })).toBeVisible();
  await page.getByRole('spinbutton', { name: 'Company', exact: true }).fill(String(other.id));
  await expect(main.getByRole('searchbox')).toHaveValue('');
  await expect(main.locator('tbody tr')).toHaveCount(1);
  await expect(main.locator('tbody tr')).toContainText('Other company notes');
});

test('the company drafts flag gates the menu and direct link', async ({ page, request }, info) => {
  const c = await isolatedCompany(request, 'P063OFF', info);
  const r = await request.patch('/api/v1/core/feature-flags/ff.ui.p0302', {
    headers: c.headers(), data: { scope: { level: 'company', companyId: c.id }, enabled: false, reason: 'Test My Drafts access' },
  });
  expect(r.ok()).toBe(true);
  await signIn(page, c.identity('PM'));
  await page.goto('/account/drafts');
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/account/drafts"]')).toHaveCount(0);
});

test('CSV continues past page fifty and reports progress until the last page arrives', async ({ page, request }, info) => {
  const c = await isolatedCompany(request, 'P063CSV', info);
  const sample = await seed(request, c, 'PM', 'bulk-owner', 'Export sample');
  await signIn(page, c.identity('PM', 'bulk-owner'));
  await page.goto('/account/drafts');
  const button = page.getByRole('button', { name: 'Export CSV' });
  await expect(button).toBeEnabled();
  const pages = [];
  let release;
  const ready = new Promise((resolve) => { release = resolve; });
  await page.route('**/api/v1/ui/drafts?*', async (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get('pageSize') !== '100') return route.continue();
    const number = Number(params.get('page'));
    pages.push(number);
    if (number === 1) await ready;
    const data = Array.from({ length: number === 51 ? 1 : 100 }, (_, i) => ({
      ...sample, title: 'Export row ' + ((number - 1) * 100 + i + 1),
    }));
    await route.fulfill({ json: { data, meta: { total: 5001, totalPages: 51, page: number, pageSize: 100 } } });
  });
  const result = page.waitForEvent('download');
  await button.click();
  try {
    await expect(page.getByRole('button', { name: 'Exporting…' })).toBeDisabled();
  } finally {
    release();
  }
  const text = await readFile(await (await result).path(), 'utf8');
  expect(pages).toEqual(Array.from({ length: 51 }, (_, i) => i + 1));
  expect(text.trimEnd().split('\r\n')).toHaveLength(5002);
  expect(text).toContain('Export row 5001');
});
