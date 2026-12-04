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

test('P037 preserves the filtered rule list on Back and reload', async ({ page, request }, info) => {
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
  await page.reload();
  await expect(page.getByTestId('rule-detail')).toContainText(result.data[0].code);
  await page.goBack();
  await expect(page.getByTestId('rule-detail')).toHaveCount(0);
  await expect(rule).toBeFocused();
  await expect(page.locator('tr[data-testid^="rule-"]')).toHaveCount(1);
  expect((await rule.boundingBox()).height).toBeGreaterThanOrEqual(44);
});

test('P037 recovers from list errors and reconciles sort and page bounds', async ({ page, request }, info) => {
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
  await expect(page.getByText('Nothing matches those filters.')).toBeVisible();
  await expect(rows).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('P037 menu and direct route honor permission and company flag', async ({ page, request }, info) => {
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
