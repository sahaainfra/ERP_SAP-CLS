import { DatabaseSync } from 'node:sqlite';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

const path = '/account/exports';
test.use({ serviceWorkers: 'block' });

function seed(company, user, statuses) {
  const db = new DatabaseSync(process.env.DATABASE_PATH ?? 'data/e2e.sqlite');
  try {
    const insert = db.prepare(`INSERT INTO ui_export_jobs
      (company_id,user_ref,list_code,format,status,rows_planned,rows_written,file_name,storage_key,error,created_at,expires_at)
      VALUES (?,?, 'ui.sample_requests','csv',?,3,?,?,?,?,?,?)`);
    return statuses.map(status => Number(insert.run(company, user, status, status === 'DONE' ? 3 : 0,
      status === 'DONE' ? 'requests.csv' : null, status === 'DONE' ? 'p067-' + company + '.csv' : null,
      status === 'FAILED' ? 'Example job failed.' : null, '2026-12-01T12:00:00.000Z',
      status === 'DONE' ? '2099-12-08T12:00:00.000Z' : null).lastInsertRowid));
  } finally { db.close(); }
}

test('FR-06 P067 the field user sees their own background exports in server order', async ({ page, request }, info) => {
  const c = await isolatedCompany(request, 'P067', info);
  const user = 'export-owner';
  const ids = seed(c.id, user, ['EXPIRED', 'FAILED', 'QUEUED', 'RUNNING', 'DONE']);
  seed(c.id, 'other-person', ['DONE']);
  await page.addInitScript(id => localStorage.setItem('erp.dev.identity', JSON.stringify(id)), c.identity('SE', user));
  await page.goto(path);
  await expect(page.getByRole('heading', { name: 'My Exports', level: 1 })).toBeVisible();
  const rows = page.locator('tbody tr');
  await expect(rows).toHaveCount(5);
  expect(await rows.evaluateAll(items => items.map(row => row.dataset.testid))).toEqual(ids.reverse().map(id => 'export-' + id));
  await expect(rows.first().getByRole('button', { name: 'Download' })).toBeVisible();
  await page.screenshot({ path: evidence('docs/erp/screenshots/p067/' + info.project.name + '.png') });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await expect((await menu(page)).locator('a[href="/account/exports"]')).toHaveCount(1);
});

test('FR-06 P067 interrupted downloads recover and the original file is audited once', async ({ page, request, context }, info) => {
  const c = await isolatedCompany(request, 'P67DL', info);
  const user = 'export-account';
  const [id] = seed(c.id, user, ['DONE']);
  const text = '\uFEFFRequest,Unit\r\nA,kg\r\nB,m\r\nC,m';
  const folder = join(process.env.STORAGE_PATH ?? 'data', 'exports');
  await mkdir(folder, { recursive: true });
  const storageFile = join(folder, 'p067-' + c.id + '.csv');
  await writeFile(storageFile, text);
  try {
    await page.addInitScript(identity => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), c.identity('PM', user));
    await page.goto(path);
    const row = page.getByTestId('export-' + id);
    const download = row.getByRole('button', { name: 'Download', exact: true });
    await download.focus();
    await expect(download).toBeFocused();
    expect((await download.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await context.setOffline(true);
    await expect(download).toBeDisabled();
    await expect(page.getByText(/Showing the last loaded exports/)).toBeVisible();
    await context.setOffline(false);
    const endpoint = '**/ui/exports/' + id + '/download';
    await page.route(endpoint, route => route.fulfill({ status: 503, json: { error: { message: 'Temporarily unavailable', correlationId: 'p067-retry' } } }));
    await download.click();
    await expect(row.getByRole('alert')).toContainText('p067-retry');
    await page.unroute(endpoint);
    const waiting = page.waitForEvent('download');
    await download.press('Enter');
    const file = await waiting;
    expect(file.suggestedFilename()).toBe('requests.csv');
    expect(await readFile(await file.path(), 'utf8')).toBe(text);
    await expect(row.getByRole('alert')).toHaveCount(0);
    const db = new DatabaseSync(process.env.DATABASE_PATH ?? 'data/e2e.sqlite', { readOnly: true });
    try {
      expect(db.prepare("SELECT COUNT(*) AS n FROM core_audit_log WHERE entity = 'ui_export_jobs' AND entity_id = ? AND action = 'download'").get(String(id)).n).toBe(1);
    } finally { db.close(); }
  } finally { await rm(storageFile, { force: true }); }
});

test('FR-06 P067 polling follows completion, zero written rows and retention before purge', async ({ page, request }, info) => {
  const c = await isolatedCompany(request, 'P67EXP', info);
  const user = 'export-retention';
  const [id] = seed(c.id, user, ['QUEUED']);
  await page.addInitScript(identity => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), c.identity('PM', user));
  await page.goto(path);
  const row = page.getByTestId('export-' + id);
  await expect(row).toContainText('Waiting');
  const db = new DatabaseSync(process.env.DATABASE_PATH ?? 'data/e2e.sqlite');
  try {
    db.prepare("UPDATE ui_export_jobs SET status='DONE', rows_written=0, expires_at=? WHERE id=?").run(new Date(Date.now() + 9000).toISOString(), id);
    await expect(row.getByRole('button', { name: 'Download' })).toBeVisible({ timeout: 8000 });
    await expect(row.locator('td').nth(2)).toHaveText('0');
    await expect(row).toContainText('Expired', { timeout: 13000 });
    await expect(row.getByRole('button')).toHaveCount(0);
    expect(db.prepare('SELECT status FROM ui_export_jobs WHERE id=?').get(id).status).toBe('DONE');
    expect((await request.get('/api/v1/ui/exports/' + id + '/download', { headers: c.headers('PM', user) })).status()).toBe(422);
  } finally { db.close(); }
});

test('AC-01 P067 enforces the latest 50, owner, company and feature flag', async ({ page, request }, info) => {
  const c = await isolatedCompany(request, 'P67SCOPE', info);
  const other = await isolatedCompany(request, 'P67OTHER', info);
  const user = 'export-owner';
  const ids = seed(c.id, user, Array(51).fill('FAILED'));
  await page.addInitScript(id => {
    if (!localStorage.getItem('erp.dev.identity')) localStorage.setItem('erp.dev.identity', JSON.stringify(id));
  }, c.identity('SE', user));
  await page.goto(path);
  await expect(page.locator('tbody tr')).toHaveCount(50);
  await expect(page.getByTestId('export-' + ids[0])).toHaveCount(0);
  const endpoint = '/api/v1/ui/exports/' + ids[1] + '/download';
  for (const [company, person] of [[c, 'another-user'], [other, user]]) {
    expect((await request.get(endpoint, { headers: company.headers('SE', person) })).status()).toBe(404);
    await page.evaluate(id => localStorage.setItem('erp.dev.identity', JSON.stringify(id)), company.identity('SE', person));
    await page.reload();
    await expect(page.getByRole('heading', { name: 'No background exports' })).toBeVisible();
    await expect(page.locator('tbody tr')).toHaveCount(0);
  }
  const off = await request.patch('/api/v1/core/feature-flags/ff.ui.p0303', { headers: other.headers(),
    data: { scope: { level: 'company', companyId: other.id }, enabled: false, reason: 'Verify personal export availability' } });
  expect(off.ok(), await off.text()).toBeTruthy();
  await page.reload();
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="/account/exports"]')).toHaveCount(0);
});
