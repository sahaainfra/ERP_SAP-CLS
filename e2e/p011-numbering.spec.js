import { test, expect } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { menu, openSecondaryActions } from './shell-helpers.js';

const path = '/admin/numbering';
const menuLink = (nav) => nav.getByRole('link', { name: 'Numbering', exact: true });

async function identify(page, fixture, role) {
  await page.addInitScript((identity) => localStorage.setItem('erp.dev.identity', JSON.stringify(identity)), fixture.identity(role));
}

test('P011 creates a type and series, preserves failed drafts and requests an audited change', async ({ page }, info) => {
  const fx = await isolatedCompany(page.request, 'P011FORM', info);
  // Document types are global, while series and requests belong to a company.
  const typeCode = `FY_NOTE_${fx.id}`;
  await identify(page, fx, 'SYSADM');
  await page.goto('/admin/about');
  await menuLink(await menu(page)).click();
  await expect(page).toHaveURL(/\/admin\/numbering$/);
  await expect(page.getByRole('heading', { name: 'No series yet' })).toBeVisible();
  await openSecondaryActions(page);
  await page.getByRole('button', { name: 'Add document type' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Code', { exact: true }).fill(typeCode);
  await dialog.getByLabel('Name', { exact: true }).fill('Fiscal note');
  await dialog.getByLabel('Module', { exact: true }).fill('fin');
  await dialog.getByLabel(/Reason/).fill('Track fiscal notes');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId(`type-${typeCode}`)).toContainText('standard');

  const add = page.getByRole('button', { name: 'Add number series' });
  await add.click();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(add).toBeFocused();
  await add.click();
  const prefix = dialog.getByLabel(/^Prefix/);
  await prefix.fill('OLD');
  await page.keyboard.press('Escape');
  await dialog.getByRole('button', { name: 'Discard changes' }).click();
  await add.click();
  await expect(prefix).toHaveValue('');
  await dialog.getByLabel('Document type').selectOption(typeCode);
  await dialog.getByLabel('Series name').fill('Fiscal notes');
  await prefix.fill('FN');
  await dialog.getByLabel(/^Format/).fill('{PREFIX}/{SEQ:6}');
  await expect(dialog.getByTestId('number-preview')).toContainText('restarts every financial year');
  await dialog.getByLabel('Restart numbering').selectOption('never');
  await expect(dialog.getByTestId('number-preview')).toContainText('FN/000001');
  await dialog.getByLabel(/Reason/).fill('Track fiscal notes');
  const endpoint = '**/api/v1/core/number-series';
  await page.route(endpoint, (route) => route.abort('connectionreset'));
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(prefix).toHaveValue('FN');
  await page.unroute(endpoint);
  await dialog.getByRole('button', { name: 'Save' }).click();
  const change = page.getByRole('button', { name: 'Request a change to series Fiscal notes' });
  await expect(change).toBeVisible();
  const bounds = await change.boundingBox();
  expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await change.click();
  await expect(prefix).toHaveValue('FN');
  await prefix.fill('NEW');
  await dialog.getByLabel(/Reason/).fill('Propose new prefix');
  await dialog.getByRole('button', { name: 'Send request' }).click();
  await expect(page.getByText('Change request sent for approval.')).toBeVisible();
  await change.click();
  await expect(prefix).toHaveValue('FN');
  await prefix.fill('OTHER');
  await dialog.getByLabel(/Reason/).fill('Propose another prefix');
  await dialog.getByRole('button', { name: 'Send request' }).click();
  await expect(dialog.getByRole('alert')).toContainText('already an open change request');
  await expect(prefix).toHaveValue('OTHER');
});

for (const role of ['ACCMGR', 'PM']) {
  test(`P011 enforces ${role} access`, async ({ page }, info) => {
    const fx = await isolatedCompany(page.request, 'P011ROLE', info);
    await identify(page, fx, role);
    await page.goto(path);
    if (role === 'PM') {
      await expect(page.getByTestId('no-permission')).toBeVisible();
      await expect(menuLink(await menu(page))).toHaveCount(0);
    } else {
      await openSecondaryActions(page);
      await expect(page.getByRole('button', { name: 'Add document type' })).toBeDisabled();
      await expect(page.getByRole('button', { name: 'Add number series' })).toBeDisabled();
      const res = await page.request.patch('/api/v1/core/feature-flags/ff.core.p0103', {
        headers: fx.headers(), data: { scope: { level: 'company', companyId: fx.id }, enabled: false, reason: 'Verify numbering flag' },
      });
      expect(res.ok()).toBeTruthy();
      await page.reload();
      await expect(page.getByTestId('flag-off')).toBeVisible();
      await expect(menuLink(await menu(page))).toHaveCount(0);
    }
  });
}

test('P011 Hindi retention labels retain the accepted API values', async ({ page }, info) => {
  const fx = await isolatedCompany(page.request, 'P011LANG', info);
  await identify(page, fx, 'SYSADM');
  await page.addInitScript(() => localStorage.setItem('erp.appearance', JSON.stringify({ language: 'hi', theme: 'light', density: 'comfortable' })));
  await page.goto(path);
  await openSecondaryActions(page);
  await page.getByRole('button', { name: 'दस्तावेज़ प्रकार जोड़ें' }).click();
  const dialog = page.getByRole('dialog');
  const retention = dialog.getByLabel('प्रतिधारण');
  await expect(retention).toHaveValue('standard');
  await expect(retention.locator('option:checked')).toHaveText('मानक');
  expect(await retention.locator('option').evaluateAll((options) => options.map((o) => o.value)))
    .toEqual(['permanent', 'statutory', 'standard', 'short']);
});
