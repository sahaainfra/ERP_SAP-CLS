import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { isolatedCompany } from './fixtures.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

const path = '/admin/legacy-access';
const api = '/api/v1/iam/legacy-comparison';
test.use({ serviceWorkers: 'block' });

async function enter(page, co, role = 'ITADM', url = path) {
  await page.addInitScript(v => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), co.identity(role));
  await page.goto(url);
}
async function person(request, co, n) {
  const username = 'review' + co.id + '.' + String(n).padStart(2, '0');
  const res = await request.post('/api/v1/iam/users', { headers: co.headers('HRMGR'), data: {
    email: username + '@example.com', displayName: 'Reviewer, ' + n,
  } });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()).data;
}

test('AC-04 P036 export follows confirmed page and recovers the current filters', async ({ page, request }, info) => {
  const co = await isolatedCompany(request, 'P036', info);
  for (let n = 0; n < 26; n++) await person(request, co, n);
  await person(request, await isolatedCompany(request, 'P036X', info), 80);
  await enter(page, co);
  await expect(page.getByTestId('legacy-users')).toHaveText('26');
  const rows = page.getByTestId(/^legacy-row-/);
  await expect(rows).toHaveCount(25);
  const search = page.getByRole('searchbox', { name: 'Search users', exact: true });
  const exp = page.getByRole('button', { name: 'Export CSV' });
  await search.scrollIntoViewIfNeeded();
  await page.screenshot({ path: evidence('docs/erp/screenshots/p036/users-' + info.project.name + '.png') });
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  await page.route('**/iam/legacy-comparison?**', async route => {
    await wait;
    await route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Report unavailable', correlationId: 'p036-retry' } } });
  });
  await page.getByRole('button', { name: 'Next' }).click();
  try { await expect(exp).toBeDisabled(); } finally { release(); }
  await expect(page.getByRole('alert')).toContainText('p036-retry');
  await page.unroute('**/iam/legacy-comparison?**');
  const loadSecondPage = async navigate => {
    const [response] = await Promise.all([
      page.waitForResponse(r => {
        const url = new URL(r.url());
        return r.request().method() === 'GET' && url.pathname === api && url.searchParams.get('page') === '2';
      }),
      navigate(),
    ]);
    expect(response.status()).toBe(200);
    await response.finished();
  };
  await loadSecondPage(() => page.getByRole('button', { name: 'Try again' }).click());
  await expect(rows).toHaveCount(1);
  await loadSecondPage(() => page.reload());
  await expect(page.getByText('26 users, page 2 of 2')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();
  const data = await (await request.get(api + '?page=2&pageSize=25', { headers: co.headers('ITADM') })).json();
  const last = data.data[0];
  await expect(rows.first()).toContainText(last.username);
  const download = page.waitForEvent('download');
  const audit = page.waitForResponse(r => r.url().endsWith('/core/audit/export-log') && r.request().method() === 'POST');
  await exp.click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('legacy-access-comparison.csv');
  expect(await readFile(await file.path(), 'utf8')).toBe('User,Name,Roles,Permissions before,Permissions now,Result,Lost,Gained,New only\r\n' +
    last.username + ',"' + last.displayName + '",,0,0,Same,,,\r\n');
  const logged = await audit;
  expect(logged.ok()).toBeTruthy();
  expect(logged.request().postDataJSON()).toMatchObject({ sensitive: true, rows: 1, filters: { page: '2' } });
  const phone = page.viewportSize().width < 768;
  if (phone) await page.locator('.toolbar').filter({ has: search }).getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByRole('combobox', { name: 'Result', exact: true }).selectOption('LOST');
  if (phone) await page.getByRole('button', { name: 'Done' }).click();
  await expect(exp).toBeDisabled();
  await expect(page.getByTestId('legacy-users')).toHaveText('26');
  await expect(rows).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('AC-04 P036 results and page bounds survive navigation', async ({ page, request }, info) => {
  const co = await isolatedCompany(request, 'P036N', info);
  const user = await person(request, co, 7);
  await enter(page, co, 'ITADM', path + '?q=Reviewer&page=99&pageSize=50&filter%5Bresult%5D=SAME');
  const row = page.getByTestId('legacy-row-' + user.username);
  await expect(row).toContainText('Same');
  await expect(page.getByRole('searchbox', { name: 'Search users', exact: true })).toHaveValue('Reviewer');
  await expect(page.getByText('1 users, page 1 of 1')).toBeVisible();
  const search = page.getByRole('searchbox', { name: 'Search users', exact: true });
  expect((await search.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await search.fill('No match');
  await expect(page.getByRole('heading', { name: 'No users' })).toBeVisible();
  await expect(search).toBeFocused();
  await expect(page.getByTestId('legacy-users')).toHaveText('1');
  await (await menu(page)).getByRole('link', { name: 'Roles', exact: true }).click();
  await page.goBack();
  await expect(search).toHaveValue('No match');
  await expect(page.getByRole('heading', { name: 'No users' })).toBeVisible();
  await search.fill('');
  await expect(row).toBeVisible();
});

test('AC-05 P036 permission, empty company, and company flag govern menu and direct entry', async ({ page, request }, info) => {
  const co = await isolatedCompany(request, 'P036G', info);
  for (const [role, state] of [['ITADM', 'allowed'], ['PM', 'no-permission'], ['ITADM', 'flag-off']]) {
    if (state === 'flag-off') {
      const res = await request.patch('/api/v1/core/feature-flags/ff.iam.p0204', { headers: co.headers(), data: {
        scope: { level: 'company', companyId: co.id }, enabled: false, reason: 'Verify comparison access',
      } });
      expect(res.ok()).toBeTruthy();
    }
    const tab = await page.context().newPage();
    await enter(tab, co, role);
    if (state === 'allowed') {
      await expect(tab.getByRole('heading', { name: 'No users' })).toBeVisible();
      await expect(tab.getByTestId('legacy-users')).toHaveText('0');
      await expect(tab.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
    } else await expect(tab.getByTestId(state)).toBeVisible();
    await expect((await menu(tab)).locator('a[href="' + path + '"]')).toHaveCount(state === 'allowed' ? 1 : 0);
    await tab.close();
  }
});
