import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { isolatedCompany } from './fixtures.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

test.use({ serviceWorkers: 'block' });
const directory = '/admin/users';
const endpoint = '/api/v1/iam/users';
async function enter(page, co, role, path = directory) {
  await page.addInitScript(v => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), co.identity(role, co.code + '-user'));
  await page.goto(path);
}
async function seed(request, co, count) {
  const records = Array.from({ length: count }, (_, index) => {
    const n = String(index).padStart(2, '0');
    return { name: 'Sample ' + n, username: 'dir.' + co.id + '.' + n };
  });
  const csv = ['displayName,username,email', ...records.map(r => [r.name, r.username, r.username + '@example.com'].join(','))].join('\n');
  const res = await request.post(endpoint + '/import?mode=commit', { headers: { ...co.headers(), 'content-type': 'text/csv' }, data: csv });
  expect((await res.json()).data?.created).toBe(count);
  return records;
}

test('AC-03 directory retains filter, page, selection and keyboard focus and exports the full sorted result', async ({ page, request }, info) => {
  const co = await isolatedCompany(request, 'P032', info);
  const records = await seed(request, co, 26);
  await seed(request, await isolatedCompany(request, 'P032X', info), 1);
  await enter(page, co, 'ITADM', '/admin/about');
  await (await menu(page)).getByRole('link', { name: 'Users', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Search users' }).fill('Sample');
  const phone = page.viewportSize().width < 768;
  if (phone) await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByRole('combobox', { name: 'Status', exact: true }).selectOption('INVITED');
  if (phone) {
    await page.getByRole('combobox', { name: 'Sort by' }).selectOption('-displayName');
    await page.screenshot({ path: evidence('docs/erp/screenshots/p032/mobile-sheet.png') });
    await page.getByRole('button', { name: 'Done' }).click();
  } else {
    const heading = page.getByRole('columnheader', { name: 'Name', exact: true });
    await expect(heading).toHaveAttribute('aria-sort', 'ascending');
    await heading.getByRole('button').click();
    await expect(heading).toHaveAttribute('aria-sort', 'descending');
  }
  await expect(page.getByText('26 users, page 1 of 2')).toBeVisible();
  await expect(page.locator('tbody tr').first()).toContainText('Sample 25');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  const row = page.getByTestId('user-row-' + records[0].username);
  await row.getByRole('checkbox').check();
  const link = row.getByRole('link');
  const listUrl = page.url();
  await link.focus();
  await link.press('Enter');
  const detail = page.url();
  await expect(page.getByRole('heading', { name: 'Sample 00', exact: true })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(listUrl);
  await expect(link).toBeFocused();
  await expect(row.getByRole('checkbox')).toBeChecked();
  await page.goForward();
  await expect(page).toHaveURL(detail);
  await page.getByRole('button', { name: /Back to the list/i }).click();
  await expect(link).toBeFocused();
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.screenshot({ path: evidence('docs/erp/screenshots/p032/after-' + info.project.name + '.png'), fullPage: true });
  const csv = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const file = await csv;
  expect(file.suggestedFilename()).toBe('users.csv');
  const lines = ['Name,Username,Type,Department,Roles,Status,Last sign-in', ...records.reverse().map(r => r.name + ',' + r.username + ',INTERNAL,,,Invited,')];
  expect(await readFile(await file.path(), 'utf8')).toBe(lines.join('\r\n') + '\r\n');
  const url = new URL(listUrl);
  url.searchParams.set('page', '99');
  await page.goto(url.href);
  await expect(page).toHaveURL(listUrl);
});

test('AC-04 reads and exports recover; unauthorized and flag-disabled users have no directory entry', async ({ page, context, request }, info) => {
  const co = await isolatedCompany(request, 'P032R', info);
  await seed(request, co, 1);
  await enter(page, co, 'ITADM');
  const button = page.getByRole('button', { name: 'Export CSV' });
  await expect(button).toBeEnabled();
  await page.route('**/iam/users/export', route => route.fulfill({ status: 503, json: { error: { message: 'Export interrupted', correlationId: 'directory-retry' } } }));
  await button.click();
  await expect(page.getByRole('alert')).toContainText('directory-retry');
  await page.unroute('**/iam/users/export');
  const download = page.waitForEvent('download');
  await button.click();
  await download;
  await page.route('**/iam/users?**', route => route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Directory unavailable', correlationId: 'directory-read' } } }));
  await page.getByRole('searchbox').fill('missing');
  await expect(button).toBeDisabled();
  await expect(page.locator('tbody tr')).toHaveCount(0);
  await expect(page.getByRole('alert')).toContainText('directory-read');
  await page.unroute('**/iam/users?**');
  await page.getByRole('button', { name: /Try again/i }).click();
  await expect(page.getByText('Nothing matches those filters.')).toBeVisible();
  const denied = await context.newPage();
  await enter(denied, co, 'PM');
  await expect(denied.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(denied)).getByRole('link', { name: 'Users', exact: true })).toHaveCount(0);
  const flag = await request.patch('/api/v1/core/feature-flags/ff.iam.p0203', { headers: co.headers(), data: { scope: { level: 'company', companyId: co.id }, enabled: false, reason: 'Directory fixture' } });
  expect(flag.ok()).toBe(true);
  const disabled = await context.newPage();
  await enter(disabled, co, 'ITADM');
  await expect(disabled.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(disabled)).getByRole('link', { name: 'Users', exact: true })).toHaveCount(0);
});

test('AC-05 a bulk directory CSV waits for approval and releases the approved columns only once', async ({ page, request }, info) => {
  const co = await isolatedCompany(request, 'DIRAPP', info);
  await seed(request, co, 1001);
  await enter(page, co, 'ITADM');
  const button = page.getByRole('button', { name: 'Export CSV' });
  const downloads = [];
  page.on('download', file => downloads.push(file));
  await button.click();
  await expect(page.getByText(/Export request #/)).toBeVisible();
  const id = Number(new URL(page.url()).searchParams.get('approvalId'));
  expect(id).toBeGreaterThan(0);
  await button.click();
  await expect(page.getByRole('alert')).toContainText(/not approved|submitted/i);
  expect(downloads).toHaveLength(0);
  const decision = await request.post('/api/v1/core/change-requests/' + id + '/act', { headers: co.headers('DIR', 'directory-reviewer'), data: { action: 'approve', comment: 'Directory acceptance' } });
  expect(decision.status(), await decision.text()).toBe(200);
  await page.reload();
  const download = page.waitForEvent('download');
  await button.click();
  const file = await download;
  expect((await readFile(await file.path(), 'utf8')).trimEnd().split('\r\n')).toHaveLength(1002);
  await expect(page).not.toHaveURL(/approvalId=/);
  const used = await request.post(endpoint + '/export', { headers: co.headers('ITADM', co.code + '-user'), data: { approvalId: id, columns: ['displayName', 'username', 'userType', 'departmentName', 'roles', 'status', 'lastLoginAt'], sort: 'displayName' } });
  expect(used.status()).toBe(422);
});
