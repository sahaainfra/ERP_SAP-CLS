import { expect, test } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { evidence } from './output.js';
import { menu } from './shell-helpers.js';

const path = '/admin/sod/rules';
test.use({ serviceWorkers: 'block' });

async function open(page, fixture, role, suffix = '') {
  await page.addInitScript(identity => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), fixture.identity(role));
  await page.goto(path + suffix);
}

test('AC-03 P037 preserves the filtered rule list on Back and reload', async ({ page, request }, info) => {
  const fixture = await isolatedCompany(request, 'P037', info);
  await open(page, fixture, 'ITADM');
  await expect(page.getByTestId('rule-SOD-07')).toBeVisible();
  await page.screenshot({ path: evidence('docs/erp/screenshots/p037/rules-' + info.project.name + '.png') });
  const phone = page.viewportSize().width < 768;
  if (phone) await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByRole('combobox', { name: 'Severity', exact: true }).selectOption('WARN');
  if (phone) {
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Filters', exact: true })).toBeFocused();
  }
  const response = await request.get('/api/v1/iam/sod-rules?sort=code&filter[severity]=WARN', { headers: fixture.headers('ITADM') });
  const result = await response.json();
  expect(result.meta.total).toBe(1);
  await expect(page.locator('tr[data-testid^="rule-"]')).toHaveCount(1);
  await expect(page.getByText('1 rules, page 1 of 1')).toBeVisible();
  const rule = page.getByRole('button', { name: 'Open rule ' + result.data[0].code });
  await rule.click();
  await expect(page.getByTestId('rule-detail')).toContainText(result.data[0].code);
  // Hold the real list response until Back closes the reloaded detail.
  const listReady = Promise.withResolvers();
  await page.route('**/iam/sod-rules?**', async route => {
    await listReady.promise;
    await route.continue();
  }, { times: 1 });
  try {
    await page.reload();
    await expect(page.getByTestId('rule-detail')).toContainText(result.data[0].code);
    await page.goBack();
    await expect(page.getByTestId('rule-detail')).toHaveCount(0);
    await expect(rule).toHaveCount(0);
  } finally {
    listReady.resolve();
  }
  await expect(rule).toBeFocused();
  await expect(page.locator('tr[data-testid^="rule-"]')).toHaveCount(1);
  expect((await rule.boundingBox()).height).toBeGreaterThanOrEqual(44);
});

test('AC-03 P037 recovers from list errors and reconciles sort and page bounds', async ({ page, request }, info) => {
  const fixture = await isolatedCompany(request, 'P037L', info);
  const filter = '**/iam/sod-rules?**';
  await page.route(filter, route => route.fulfill({
    status: 503, json: { error: { code: 'UNAVAILABLE', message: 'List unavailable', correlationId: 'p037-retry' } },
  }));
  await open(page, fixture, 'ITADM', '?sort=-code&page=9');
  await expect(page.getByTestId('correlation-id')).toHaveText('p037-retry');
  await page.unroute(filter);
  await page.getByRole('button', { name: 'Try again' }).click();
  const rows = page.locator('tr[data-testid^="rule-"]');
  const result = await (await request.get('/api/v1/iam/sod-rules?sort=-code', { headers: fixture.headers('ITADM') })).json();
  await expect(rows.locator('td:first-child')).toHaveText(result.data.map(row => row.code));
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  await page.goto(path + '?q=nonmatching-rule');
  await expect(page.getByText('No rules match these filters.')).toBeVisible();
  await expect(rows).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('AC-04 P037 menu and direct route honor permission and company flag', async ({ page, request }, info) => {
  const fixture = await isolatedCompany(request, 'P037R', info);
  for (const role of ['ITADM', 'PM']) {
    const tab = await page.context().newPage();
    await open(tab, fixture, role);
    if (role === 'ITADM') await expect(tab.getByTestId('rule-SOD-07')).toBeVisible();
    else await expect(tab.getByTestId('no-permission')).toBeVisible();
    await expect(tab.getByRole('button', { name: 'Propose a rule' })).toHaveCount(0);
    await expect((await menu(tab)).locator('a[href="' + path + '"]')).toHaveCount(role === 'ITADM' ? 1 : 0);
    await tab.close();
  }
  const flag = await request.patch('/api/v1/core/feature-flags/ff.iam.p0205', { headers: fixture.headers(), data: {
    scope: { level: 'company', companyId: fixture.id }, enabled: false, reason: 'Verify rules route flag',
  } });
  expect(flag.ok()).toBeTruthy();
  await open(page, fixture, 'ITADM');
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(0);
});

async function enter(page, company, role, url = path) {
  await page.addInitScript(actor => localStorage.setItem('erp.dev.identity', JSON.stringify(actor)), company.identity(role));
  await page.goto(url);
}

test('AC-03 P037 ITADM retains filtered rules on Back and can retry an unavailable list', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P037', info);
  await enter(page, company, 'ITADM');
  await expect(page.getByText('10 rules, page 1 of 1')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Propose a rule' })).toHaveCount(0);
  await page.screenshot({ path: evidence('docs/erp/screenshots/p037/rules-' + info.project.name + '.png') });
  const search = page.getByRole('searchbox');
  await search.fill('SOD-07');
  const open = page.getByRole('button', { name: 'Open rule SOD-07' });
  await expect(page.getByText('1 rules, page 1 of 1')).toBeVisible();
  await open.click();
  await expect(page.getByTestId('rule-detail')).toContainText('Side A');
  await expect(page.locator('#rule-detail-title')).toBeFocused();
  await page.goBack();
  await expect(search).toHaveValue('SOD-07');
  await expect(page.getByTestId('rule-detail')).toHaveCount(0);
  await expect(open).toBeFocused();
  await page.reload();
  await expect(search).toHaveValue('SOD-07');
  await page.route('**/iam/sod-rules?**', route => route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Unavailable', correlationId: 'p037-retry' } } }));
  await search.fill('missing');
  await expect(page.getByRole('alert')).toContainText('p037-retry');
  await page.unroute('**/iam/sod-rules?**');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'No rules' })).toBeVisible();
  await expect(search).toHaveValue('missing');
});

test('AC-04 P037 menu, direct links, rule bounds and permission gates', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P037G', info);
  const response = await request.get('/api/v1/iam/sod-rules?filter[severity]=WARN', { headers: company.headers('ITADM') });
  const { data, meta } = await response.json();
  expect(meta.total).toBe(1);
  const rule = data[0];
  const other = await isolatedCompany(request, 'P037X', info);
  const foreignDetail = await request.get('/api/v1/iam/sod-rules/' + rule.id, { headers: other.headers('ITADM') });
  expect(foreignDetail.status()).toBe(404);
  await enter(page, company, 'ITADM', path + '?page=99&filter%5Bseverity%5D=WARN&ruleId=' + rule.id);
  await expect(page.getByTestId('rule-detail')).toContainText(rule.name);
  await expect(page.getByText('1 rules, page 1 of 1')).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByTestId('rule-detail')).toHaveCount(0);
  await expect(page.getByTestId('rule-' + rule.code)).toBeVisible();
  expect((await page.getByRole('searchbox').boundingBox()).height).toBeGreaterThanOrEqual(44);
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(1);
  for (const [role, state] of [['PM', 'no-permission'], ['ITADM', 'flag-off']]) {
    if (state === 'flag-off') {
      const result = await request.patch('/api/v1/core/feature-flags/ff.iam.p0205', { headers: company.headers(), data: {
        scope: { level: 'company', companyId: company.id }, enabled: false, reason: 'Verify SoD rules access',
      } });
      expect(result.ok()).toBeTruthy();
    }
    const tab = await page.context().newPage();
    await enter(tab, company, role);
    await expect(tab.getByTestId(state)).toBeVisible();
    await expect((await menu(tab)).locator('a[href="' + path + '"]')).toHaveCount(0);
    await tab.close();
  }
});

test('AC-05 P037 rule simulation and switch-off request retain their business effects', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P037M', info);
  const person = await request.post('/api/v1/iam/users', { headers: company.headers('HRMGR'), data: {
    displayName: 'Rules Reviewer', email: 'rules' + company.id + '@example.com',
  } });
  expect(person.status()).toBe(201);
  const user = (await person.json()).data;
  await enter(page, company, 'SYSADM');
  await page.getByRole('combobox', { name: 'Person to test' }).selectOption(String(user.id));
  await expect(page.getByText('No conflicts.', { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Role to try' }).selectOption({ label: 'PM - Project Manager' });
  await expect(page.getByTestId('test-verdict')).toHaveText('Allowed');
  await page.getByRole('button', { name: 'Open rule SOD-07' }).click();
  await page.getByRole('button', { name: 'Switch off', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('[name=reason]').fill('Auditor review of the synthetic rule');
  await dialog.getByRole('button', { name: 'Send for approval' }).click();
  await expect(page.getByTestId('rule-notice')).toContainText('stays on until it is approved');
  await expect(page.getByTestId('rule-SOD-07').locator('[data-label="State"]')).toHaveText('On');
});
