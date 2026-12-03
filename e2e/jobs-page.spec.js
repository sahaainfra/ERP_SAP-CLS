import { test, expect } from '@playwright/test';
import { DatabaseSync } from 'node:sqlite';
import { isolatedCompany } from './fixtures.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';
import { readFile } from 'node:fs/promises';

test.use({ serviceWorkers: 'block' });
const path = '/admin/operations/jobs';
const endpoint = '/api/v1/core/jobs';

function seed(company, count) {
  const db = new DatabaseSync(process.env.DATABASE_PATH ?? 'data/e2e.sqlite');
  try {
    db.exec('PRAGMA busy_timeout=8000');
    const insert = db.prepare(`INSERT INTO core_jobs(job_id, type, status, run_after, created_by, company_id, log_json, error)
      VALUES(?, 'core.event_replay', ?, '2099-01-01', 'fixture', ?, '["Checked record"]', ?)`);
    const ids = [];
    for (let i = 0; i < count; i++) {
      ids.push(Number(insert.run('p020-' + company.id + '-' + i, 'FAILED', company.id, 'Retry, later\nCheck log').lastInsertRowid));
    }
    const queued = Number(insert.run('p020-wait-' + company.id, 'QUEUED', company.id, null).lastInsertRowid);
    return { ids, queued };
  } finally { db.close(); }
}

async function enter(page, company, role, url = path) {
  await page.addInitScript(identity => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), company.identity(role));
  await page.goto(url);
}

test('SYSADM opens Jobs from the menu, filters, pages, inspects the log and exports the displayed page', async ({ page, request }, info) => {
  const co = await isolatedCompany(request, 'P020', info);
  const { ids } = seed(co, 26);
  seed(await isolatedCompany(request, 'P020X', info), 1);
  await enter(page, co, 'SYSADM', '/admin/about');
  await (await menu(page)).getByRole('link', { name: 'Jobs', exact: true }).click();
  const phone = page.viewportSize().width < 768;
  const filters = page.getByRole('button', { name: 'Filters', exact: true });
  if (phone) await filters.click();
  await page.getByTestId('job-status').selectOption('FAILED');
  await page.getByRole('combobox', { name: /Sort by/ }).selectOption('id');
  if (phone) {
    await page.screenshot({ path: evidence('docs/erp/screenshots/p020/mobile-sheet.png') });
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(filters).toBeFocused();
  }
  await expect(page.getByText('26 jobs, page 1 of 2')).toBeVisible();
  const list = await (await request.get(endpoint + '?filter[status]=FAILED&sort=id', { headers: co.headers() })).json();
  await expect(page.locator('tbody tr')).toHaveCount(25);
  expect(await page.locator('tbody tr').evaluateAll(rows => rows.map(row => row.dataset.testid))).toEqual(list.data.map(job => 'job-' + job.id));
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  const last = ids.at(-1);
  const row = page.getByTestId('job-' + last);
  await expect(row).toBeVisible();
  await expect(row.getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  const listUrl = page.url();
  const summary = row.locator('summary');
  await summary.focus();
  await summary.press('Enter');
  await expect(row.locator('pre')).toHaveText('Checked record');
  await page.goBack();
  await expect(page).toHaveURL(listUrl);
  await expect(summary).toBeFocused();
  await expect(row.locator('pre')).toBeHidden();
  await page.goForward();
  await expect(row.locator('pre')).toBeVisible();
  await page.goBack();
  expect((await summary.boundingBox()).height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.screenshot({ path: evidence('docs/erp/screenshots/p020/after-' + info.project.name + '.png') });
  const waitDownload = page.waitForEvent('download');
  const audit = page.waitForRequest(req => req.url().endsWith('/core/audit/export-log') && req.method() === 'POST');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const file = await waitDownload;
  expect(file.suggestedFilename()).toBe('background-jobs.csv');
  expect(await readFile(await file.path(), 'utf8')).toBe('ID,Type,Status,Progress %,Attempts,Started (IST),Duration,Started by,Error\r\n' + last + ',core.event_replay,Failed,0,0/3,,\'-,fixture,"Retry, later\nCheck log"\r\n');
  expect((await audit).postDataJSON()).toMatchObject({ rows: 1, filters: Object.fromEntries(new URL(listUrl).searchParams) });
  const overshoot = new URL(listUrl);
  overshoot.searchParams.set('page', '99');
  await page.goto(overshoot.href);
  await expect(page).toHaveURL(listUrl);
  await expect(row).toBeVisible();
});

test('ITADM cancels a queued job and retries it with a reason', async ({ page, request }, info) => {
  const co = await isolatedCompany(request, 'P020A', info);
  const { queued } = seed(co, 0);
  await enter(page, co, 'ITADM');
  const row = page.getByTestId('job-' + queued);
  for (const action of ['Cancel', 'Retry']) {
    await row.getByRole('button', { name: action + ' job ' + queued }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel(/Reason/).fill('Verified job operation');
    const response = page.waitForResponse(r => r.url().endsWith('/jobs/' + queued + '/' + action.toLowerCase()));
    await dialog.getByRole('button', { name: action + ' job', exact: true }).click();
    const result = await response;
    expect(result.ok()).toBe(true);
    await expect(dialog).toBeHidden();
    if (action === 'Cancel') await expect(row).toContainText('Cancelled');
    else await expect(page.getByRole('status').filter({ hasText: 'queued again' })).toContainText('job ' + (await result.json()).data.id);
  }
  const db = new DatabaseSync(process.env.DATABASE_PATH ?? 'data/e2e.sqlite', { readOnly: true });
  try {
    const audit = db.prepare("SELECT action, reason FROM core_audit_log WHERE entity='core_jobs' AND entity_id=? ORDER BY id").all(String(queued));
    expect(audit).toEqual([
      { action: 'cancel', reason: 'Verified job operation' },
      { action: 'retry', reason: 'Verified job operation' },
    ]);
  } finally { db.close(); }
});

test('read failures recover and empty, denied and disabled companies see the correct state', async ({ page, request, context }, info) => {
  const co = await isolatedCompany(request, 'P020E', info);
  seed(co, 1);
  await enter(page, co, 'SYSADM');
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeEnabled();
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route('**/core/jobs?**', async route => {
    await gate;
    return route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Temporary failure', correlationId: 'p020-retry' } } });
  });
  const phone = page.viewportSize().width < 768;
  if (phone) await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByTestId('job-status').selectOption('RUNNING');
  if (phone) await page.getByRole('button', { name: 'Done' }).click();
  try {
    await expect(page.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
    await expect(page.locator('tbody tr')).toHaveCount(0);
  } finally { release(); }
  await expect(page.getByRole('alert')).toContainText('p020-retry');
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
  await page.unroute('**/core/jobs?**');
  await page.getByRole('button', { name: /retry|try again/i }).click();
  await expect(page.getByRole('heading', { name: 'No jobs' })).toBeVisible();
  const denied = await context.newPage();
  await enter(denied, co, 'PM');
  await expect(denied.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(denied)).getByRole('link', { name: 'Jobs', exact: true })).toHaveCount(0);
  const flag = await request.patch('/api/v1/core/feature-flags/ff.core.p0104', { headers: co.headers(), data: { scope: { level: 'company', companyId: co.id }, enabled: false, reason: 'Fixture flag check' } });
  expect(flag.ok()).toBe(true);
  const disabled = await context.newPage();
  await enter(disabled, co, 'SYSADM');
  await expect(disabled.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(disabled)).getByRole('link', { name: 'Jobs', exact: true })).toHaveCount(0);
});
