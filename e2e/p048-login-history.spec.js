import { test, expect } from '@playwright/test';
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import { isolatedCompany } from './fixtures.js';
import { evidence } from './output.js';
import { menu } from './shell-helpers.js';
import { formatDateTime } from '../src/shared/i18n/format.js';

const path = '/admin/security/login-history';
test.use({ serviceWorkers: 'block' });

async function enter(page, company, role = 'ITADM') {
  await page.addInitScript(actor => localStorage.setItem('erp.dev.identity', JSON.stringify(actor)), company.identity(role));
  await page.goto(path);
}

test('P048 export follows the confirmed event page and retains filters after retry', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P048', info);
  const foreign = await isolatedCompany(request, 'P048X', info);
  const db = new DatabaseSync(process.env.DATABASE_PATH ?? 'data/e2e.sqlite');
  try {
    const insert = db.prepare('INSERT INTO iam_login_events (company_id, username_attempted, result, at, ip, geo_country, device_label, reason) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    for (let i = 0; i < 27; i++) {
      insert.run(i === 26 ? foreign.id : company.id, 'sample-reviewer', 'failure', new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(), '192.0.2.1', 'IN', 'Test device', 'Synthetic, note\ncontinued');
    }
  } finally { db.close(); }
  await enter(page, company);
  const search = page.getByRole('searchbox');
  await search.fill('sample-reviewer');
  await expect(page.getByText('26 events, page 1 of 2')).toBeVisible();
  await page.screenshot({ path: evidence('docs/erp/screenshots/p048/history-' + info.project.name + '.png') });
  let release;
  const hold = new Promise(resolve => { release = resolve; });
  await page.route('**/iam/admin/login-events?**', async route => {
    await hold;
    await route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Temporarily unavailable', correlationId: 'p048-retry' } } });
  });
  const button = page.getByRole('button', { name: 'Export CSV' });
  await page.getByRole('button', { name: 'Next' }).click();
  try { await expect(button).toBeDisabled(); } finally { release(); }
  await expect(page.getByRole('alert')).toContainText('p048-retry');
  await page.unroute('**/iam/admin/login-events?**');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('26 events, page 2 of 2')).toBeVisible();
  await expect(page.getByTestId(/^event-/)).toHaveCount(1);
  const download = page.waitForEvent('download');
  const audit = page.waitForResponse(r => r.url().endsWith('/core/audit/export-log') && r.request().method() === 'POST');
  await button.click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('login-history.csv');
  const when = formatDateTime('2026-01-01T00:00:00.000Z');
  const csvWhen = when.includes(',') ? '"' + when + '"' : when;
  expect(await readFile(await file.path(), 'utf8')).toBe('When (IST),User,Result,Address,Country,Device,Note\r\n' + csvWhen + ',sample-reviewer,Failed,192.0.2.1,IN,Test device,"Synthetic, note\ncontinued"\r\n');
  const logged = await audit;
  expect(logged.ok()).toBeTruthy();
  expect(logged.request().postDataJSON()).toMatchObject({ sensitive: true, rows: 1, filters: { q: 'sample-reviewer', page: '2' } });
  await page.getByRole('main').getByRole('link', { name: 'Authentication policy', exact: true }).click();
  await page.goBack();
  await expect(search).toHaveValue('sample-reviewer');
  await expect(page.getByText('26 events, page 2 of 2')).toBeVisible();
  const phone = page.viewportSize().width < 768;
  if (phone) await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByPlaceholder('Exact username').fill('sample-reviewer');
  await page.getByRole('combobox', { name: 'Result', exact: true }).selectOption('failure');
  await page.getByLabel('From', { exact: true }).fill('2026-01-01');
  await page.getByLabel('To', { exact: true }).fill('2026-01-01');
  if (phone) await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByText('26 events, page 1 of 2')).toBeVisible();
  if (phone) await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByRole('combobox', { name: 'Result', exact: true }).selectOption('success');
  if (phone) await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'No sign-in activity' })).toBeVisible();
});

test('P048 session actions respect role and record state', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P048U', info);
  const created = await request.post('/api/v1/iam/users', { headers: company.headers('HRMGR'), data: {
    displayName: 'History Reviewer', email: 'review' + company.id + '@example.com',
  } });
  expect(created.status()).toBe(201);
  const user = (await created.json()).data;
  const db = new DatabaseSync(process.env.DATABASE_PATH ?? 'data/e2e.sqlite');
  try {
    const insert = db.prepare('INSERT INTO iam_sessions (public_id, company_id, user_id, expires_at) VALUES (?, ?, ?, ?)');
    for (let n = 0; n < 2; n++) insert.run('p048-' + company.id + '-' + n, company.id, user.id, '2099-01-01T00:00:00.000Z');
  } finally { db.close(); }
  const viewer = await page.context().newPage();
  await enter(viewer, company, 'AUD');
  await viewer.getByRole('tab', { name: 'Users' }).click();
  await expect(viewer.getByRole('button', { name: 'Sign out ' + user.username + ' everywhere' })).toBeDisabled();
  await viewer.close();
  await enter(page, company);
  await page.getByRole('tab', { name: 'Users' }).click();
  await page.getByRole('searchbox').fill(user.username);
  const everywhere = page.getByRole('button', { name: 'Sign out ' + user.username + ' everywhere' });
  await everywhere.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/Reason/).fill('Synthetic session review');
  await dialog.getByRole('button', { name: 'Sign out everywhere' }).click();
  await expect(page.getByTestId('users-notice')).toContainText('was signed out everywhere');
  await expect(everywhere).toBeDisabled();
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Users' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('searchbox')).toHaveValue(user.username);
  await page.getByRole('tab', { name: 'Active sessions' }).click();
  await expect(page.getByRole('heading', { name: 'No active sessions' })).toBeVisible();
  await page.getByRole('tab', { name: 'Login history' }).click();
  await expect(page.getByTestId(/^event-/).filter({ hasText: user.username })).toContainText('Forced sign-out');
});

test('P048 menu, flag, deep links and empty filters', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P048G', info);
  await enter(page, company);
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(1);
  await page.goto(path + '?page=99&q=absent');
  await expect(page.getByRole('heading', { name: 'No sign-in activity' })).toBeVisible();
  await expect(page).not.toHaveURL(/page=99/);
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
  const search = page.getByRole('searchbox');
  await search.fill('also absent');
  await expect(search).toBeFocused();
  expect((await search.boundingBox()).height).toBeGreaterThanOrEqual(44);
  const historyTab = page.getByRole('tab', { name: 'Login history' });
  await historyTab.focus();
  await historyTab.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Active sessions' })).toBeFocused();
  await expect(page.getByRole('heading', { name: 'No active sessions' })).toBeVisible();
  await page.goBack();
  await expect(search).toHaveValue('also absent');
  for (const [role, state] of [['PM', 'no-permission'], ['ITADM', 'flag-off']]) {
    if (state === 'flag-off') {
      const res = await request.patch('/api/v1/core/feature-flags/ff.iam.p0201', { headers: company.headers(), data: {
        scope: { level: 'company', companyId: company.id }, enabled: false, reason: 'Verify login history flag',
      } });
      expect(res.ok()).toBeTruthy();
    }
    const tab = await page.context().newPage();
    await enter(tab, company, role);
    await expect(tab.getByTestId(state)).toBeVisible();
    await expect((await menu(tab)).locator('a[href="' + path + '"]')).toHaveCount(0);
    await tab.close();
  }
});
