import { test, expect } from '@playwright/test';
import { DatabaseSync } from 'node:sqlite';
import { isolatedCompany } from './fixtures.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

test.use({ serviceWorkers: 'block' });
const path = '/admin/assignments';

async function person(request, company, n = 0) {
  const suffix = String(n).padStart(2, '0');
  const res = await request.post('/api/v1/iam/users', { headers: company.headers('HRMGR'), data: {
    displayName: 'Assignment Reviewer ' + suffix, email: 'reviewer.' + company.id + '.' + suffix + '@example.com',
  } });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()).data;
}

async function seed(request, company) {
  const people = [];
  for (let n = 0; n < 26; n++) people.push(await person(request, company, n));
  const db = new DatabaseSync(process.env.DATABASE_PATH ?? 'data/e2e.sqlite');
  try {
    db.exec('PRAGMA busy_timeout=8000');
    const role = db.prepare("SELECT id FROM iam_roles WHERE code='PM' AND company_id IS NULL").get();
    const insert = db.prepare(`INSERT INTO iam_assignments (company_id,user_id,role_id,scope_type,scope_ids_json,status,reason,created_by)
      VALUES (?,?,?,?,'[]',?,'Synthetic scope history','fixture')`);
    for (const user of people) insert.run(company.id, user.id, role.id, 'OWN', 'ACTIVE');
    insert.run(company.id, people[0].id, role.id, 'COMPANY', 'ENDED');
    return people[0];
  } finally { db.close(); }
}

async function enter(page, co, role, url = path) {
  await page.addInitScript(v => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), co.identity(role));
  await page.goto(url);
}

test('AC-04 P034 read-only assignments reconcile with server filters and preserve navigation', async ({ page, request }, info) => {
  const co = await isolatedCompany(request, 'P034', info);
  await seed(request, co);
  const lookups = [];
  page.on('request', r => {
    if (/\/api\/v1\/iam\/(users\?|roles\?|org\/tree)/.test(r.url())) lookups.push(r.url());
  });
  await enter(page, co, 'ITADM');
  const rows = page.locator('tbody tr');
  await expect(rows).toHaveCount(25);
  await expect(page.getByText('26 assignments, page 1 of 2')).toBeVisible();
  await page.screenshot({ path: evidence('docs/erp/screenshots/p034/list-' + info.project.name + '.png'), fullPage: true });
  expect(lookups).toEqual([]);
  await expect(page.getByRole('button', { name: 'Assign a role' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(rows).toHaveCount(1);
  await page.reload();
  await expect(page.getByText('26 assignments, page 2 of 2')).toBeVisible();
  const phone = page.viewportSize().width < 768;
  if (phone) await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByRole('combobox', { name: 'Status', exact: true }).selectOption('ENDED');
  await page.getByRole('combobox', { name: 'Scope', exact: true }).selectOption('COMPANY');
  if (phone) await page.getByRole('button', { name: 'Done' }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Ended');
  const filtered = await request.get('/api/v1/iam/assignments?filter[status]=ENDED&filter[scopeType]=COMPANY', { headers: co.headers('ITADM') });
  const result = await filtered.json();
  expect(result.meta.total).toBe(1);
  await expect(rows.first()).toHaveAttribute('data-testid', 'assignment-' + result.data[0].id);
  await page.getByRole('searchbox').fill('outside');
  await expect(page.getByRole('heading', { name: 'No assignments' })).toBeVisible();
  await page.getByRole('searchbox').fill('reviewer');
  await expect(rows).toHaveCount(1);
  await (await menu(page)).getByRole('link', { name: 'Roles', exact: true }).click();
  await page.goBack();
  await expect(page.getByRole('searchbox')).toHaveValue('reviewer');
  await expect(rows).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('AC-06 P034 manager deep link, request retry and immediate end keep the selected company and page', async ({ page, request }, info) => {
  const co = await isolatedCompany(request, 'P034M', info);
  const user = await seed(request, co);
  // Exercise a linked person outside the initial option page, using the real detail endpoint.
  await page.route('**/api/v1/iam/users?**', async route => {
    const response = await route.fetch();
    const list = await response.json();
    await route.fulfill({ response, json: { ...list, data: list.data.filter(u => u.id !== user.id) } });
  });
  await enter(page, co, 'SYSADM', path + '?page=2&userId=' + user.id);
  const form = page.getByRole('form', { name: 'Assign a role' });
  await expect(form.locator('[name=userId]')).toHaveValue(String(user.id));
  await form.locator('[name=roleId]').selectOption({ label: 'PM - Project Manager' });
  await form.locator('[name=reason]').fill('Temporary coverage request');
  await page.route('**/api/v1/iam/assignments', route => route.fulfill({ status: 503, json: {
    error: { code: 'UNAVAILABLE', message: 'Request temporarily unavailable', correlationId: 'p034-try' },
  } }));
  await form.getByRole('button', { name: 'Raise the request' }).click();
  await expect(form.getByRole('alert')).toContainText('p034-try');
  await expect(form.locator('[name=reason]')).toHaveValue('Temporary coverage request');
  await page.unroute('**/api/v1/iam/assignments');
  const posted = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/iam/assignments'));
  await form.getByRole('button', { name: 'Raise the request' }).click();
  const response = await posted;
  expect(response.ok(), await response.text()).toBeTruthy();
  expect(response.request().postDataJSON()).toMatchObject({ userId: user.id, scopeType: 'COMPANY', scopeIds: [], effectiveFrom: null, effectiveTo: null, reason: 'Temporary coverage request' });
  await expect(page.getByTestId('assign-notice')).toContainText('needs ITADM then DIR');
  const end = page.locator('tbody tr').getByRole('button', { name: /^End the assignment/ });
  expect((await end.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await end.click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('textarea').fill('Coverage has ended');
  await dialog.getByRole('button', { name: 'End the assignment', exact: true }).click();
  await expect(page.getByTestId('assign-notice')).toContainText('has ended');
  await expect(page.getByText('25 assignments, page 1 of 1')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();
});

test('AC-05 P034 menu and direct access follow permission and company flag', async ({ page, request }, info) => {
  const co = await isolatedCompany(request, 'P034G', info);
  for (const [role, state] of [['ITADM', 'allowed'], ['PM', 'no-permission'], ['ITADM', 'flag-off']]) {
    if (state === 'flag-off') {
      const flag = await request.patch('/api/v1/core/feature-flags/ff.iam.p0204', { headers: co.headers(), data: {
        scope: { level: 'company', companyId: co.id }, enabled: false, reason: 'Verify assignments route',
      } });
      expect(flag.ok()).toBeTruthy();
    }
    const tab = await page.context().newPage();
    await enter(tab, co, role);
    if (state === 'allowed') await expect(tab.getByRole('heading', { name: 'No assignments' })).toBeVisible();
    else await expect(tab.getByTestId(state)).toBeVisible();
    await expect((await menu(tab)).locator('a[href="' + path + '"]')).toHaveCount(state === 'allowed' ? 1 : 0);
    await tab.close();
  }
});
