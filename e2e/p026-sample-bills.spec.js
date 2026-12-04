import { expect, test } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

const path = '/admin/sample-bills';
test.use({ serviceWorkers: 'block' });

async function open(page, company, role = 'SYSADM') {
  await page.addInitScript(v => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), company.identity(role));
  await page.goto(path);
}

test('P026 sample bill inputs, calculation and posting', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P026', info);
  await open(page, company);
  await expect(page.getByText('No sample bills yet', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'New sample bill' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('[name=title]').fill('Sample concrete');
  await dialog.locator('[name=quantity]').fill('2');
  await dialog.locator('[name=unitRate]').fill('100');
  await dialog.locator('[name=gstPercent]').fill('10');
  await dialog.getByRole('button', { name: 'Save' }).click();
  const row = page.locator('tr').filter({ hasText: 'Sample concrete' });
  await expect(row).toContainText('220.00');
  await page.screenshot({ path: evidence('docs/erp/screenshots/p026/list-' + info.project.name + '.png'), fullPage: true });
  await expect(row.locator('[data-label="GST %"]')).toHaveText('10');
  const edit = row.getByRole('button', { name: 'Edit Sample concrete' });
  expect((await edit.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await edit.click();
  await expect(dialog.locator('[name=gstPercent]')).toHaveValue('10');
  await dialog.locator('[name=quantity]').fill('3');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(row).toContainText('330.00');
  await page.route('**/core/calc-traces?**', route => route.fulfill({
    status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Trace temporarily unavailable', correlationId: 'p026-retry' } },
  }));
  await row.getByRole('button', { name: 'Show calculation of Total for Sample concrete' }).click();
  await expect(dialog.getByRole('alert')).toContainText('p026-retry');
  await page.unroute('**/core/calc-traces?**');
  await dialog.getByRole('button', { name: 'Retry' }).click();
  await expect(dialog.getByTestId('trace')).toContainText('tax.gst_split');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await row.getByRole('button', { name: 'Submit Sample concrete' }).click();
  await expect(edit).toHaveCount(0);
  await row.getByRole('button', { name: 'Recalculate Sample concrete' }).click();
  await expect(page.getByText(/the amounts are unchanged/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('P026 menu and direct access use the role and company flag', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P026R', info);
  for (const [role, state] of [['SYSADM', null], ['ITADM', 'no-permission'], ['SYSADM', 'flag-off']]) {
    if (state === 'flag-off') {
      const flag = await request.patch('/api/v1/core/feature-flags/ff.core.p0106', { headers: company.headers(), data: {
        scope: { level: 'company', companyId: company.id }, enabled: false, reason: 'Verify sample bills access',
      } });
      expect(flag.ok()).toBeTruthy();
    }
    const tab = await page.context().newPage();
    await open(tab, company, role);
    if (state) await expect(tab.getByTestId(state)).toBeVisible();
    else await expect(tab.getByRole('heading', { name: 'Sample Bills', exact: true })).toBeVisible();
    await expect((await menu(tab)).locator('a[href="' + path + '"]')).toHaveCount(state ? 0 : 1);
    await tab.close();
  }
});

test('P026 page bounds and the selected page survive a bill inspection', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P026P', info);
  const endpoint = '/api/v1/core/sample-bills';
  for (let index = 1; index <= 11; index++) {
    const res = await request.post(endpoint, { headers: company.headers(), data: {
      title: 'Bill ' + index, quantity: '1', unitRate: '20', gstPercent: '0', supply: 'inter',
    } });
    expect(res.status()).toBe(201);
  }
  await open(page, company);
  const rows = page.locator('tbody tr');
  await expect(rows).toHaveCount(10);
  await expect(page.getByRole('button', { name: 'Previous' })).toBeDisabled();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Bill 1');
  await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();
  const edit = rows.first().getByRole('button', { name: 'Edit Bill 1' });
  await edit.click();
  await expect(page.getByRole('dialog').locator('[name=supply]')).toHaveValue('inter');
  await expect(page.getByRole('dialog').locator('[name=gstPercent]')).toHaveValue('0');
  await page.keyboard.press('Escape');
  await expect(edit).toBeFocused();
  await expect(rows).toHaveCount(1);
  await page.getByRole('button', { name: 'Previous' }).click();
  await expect(rows.first()).toContainText('Bill 11');
});
