import { test, expect } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { menu } from './shell-helpers.js';

const path = '/admin/parameters';
const endpoint = '**/api/v1/core/parameters';
const key = 'core.calendar.week_off_days';
const link = (nav) => nav.getByRole('link', { name: 'Parameters', exact: true });

async function open(page, info, role, route = path) {
  const company = await isolatedCompany(page.request, 'P012', info);
  await page.addInitScript((v) => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), company.identity(role));
  await page.goto(route);
  return company;
}

test('P012 company history, scoped drafts, validation, retry and date conflict', async ({ page }, info) => {
  const company = await open(page, info, 'SYSADM', '/admin/about');
  await link(await menu(page)).click();
  await expect(page).toHaveURL(/\/admin\/parameters$/);
  await page.getByRole('button', { name: 'Show history of ' + key }).click();
  await expect(page.getByText(/No value has been set/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hide history of ' + key })).toHaveAttribute('aria-expanded', 'true');

  const edit = page.getByRole('button', { name: 'Set a value for ' + key });
  const dialog = page.getByRole('dialog');
  const scope = dialog.locator('[name=scopeType]');
  const id = dialog.locator('[name=scopeId]');
  const value = dialog.getByLabel('Value', { exact: true });
  const reason = dialog.getByLabel(/Reason/);
  const save = dialog.getByRole('button', { name: 'Save' });
  await edit.click();
  await expect(scope).toBeFocused();
  await expect(scope).toHaveValue('company');
  await expect(scope.locator('[value=system]')).toHaveJSProperty('disabled', true);
  await expect(id).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(edit).toBeFocused();
  await edit.click();
  await scope.selectOption('site');
  await expect(id).toHaveJSProperty('required', true);
  await id.fill('17');
  await scope.selectOption('company');
  await expect(id).toHaveCount(0);
  await value.fill('[invalid');
  await reason.fill('New weekly rest days');
  await save.click();
  await expect(value).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.getByRole('alert')).toBeVisible();
  await value.fill('[0,6]');
  await page.route(endpoint, (route) => route.abort('connectionreset'));
  await save.click();
  await expect(value).not.toHaveAttribute('aria-invalid', 'true');
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(reason).toHaveValue('New weekly rest days');
  await expect(value).toHaveValue('[0,6]');
  await page.unroute(endpoint);
  const sent = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/core/parameters'));
  await save.click();
  expect((await sent).postDataJSON()).toMatchObject({ key, scopeType: 'company', scopeId: company.id, value: '[0,6]' });
  await expect(dialog).toBeHidden();
  await expect(page.locator('#parameter-history')).toContainText('New weekly rest days');
  await edit.click();
  await value.fill('[0]');
  await reason.fill('Repeat effective date');
  await save.click();
  await expect(dialog.getByRole('alert')).toContainText('already has a value');
  await expect(value).toHaveValue('[0]');
  const box = await save.boundingBox();
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

for (const role of ['ITADM', 'ACCMGR', 'PM']) {
  test(`P012 applies ${role} permissions`, async ({ page }, info) => {
    const company = await open(page, info, role);
    if (role === 'PM') {
      await expect(page.getByTestId('no-permission')).toBeVisible();
      await expect(link(await menu(page))).toHaveCount(0);
      return;
    }
    await expect(page.getByTestId('param-' + key)).toBeVisible();
    const edit = page.getByRole('button', { name: 'Set a value for ' + key });
    if (role === 'ITADM') {
      await edit.click();
      const scope = page.getByRole('dialog').locator('[name=scopeType]');
      await expect(scope).toHaveValue('system');
      await expect(scope.locator('[value=site]')).toHaveJSProperty('disabled', true);
      await expect(scope.locator('[value=company]')).toHaveJSProperty('disabled', true);
      return;
    }
    await expect(edit).toHaveCount(0);
    const flag = await page.request.patch('/api/v1/core/feature-flags/ff.core.p0103', {
      headers: company.headers(), data: { scope: { level: 'company', companyId: company.id }, enabled: false, reason: 'Verify parameter visibility' },
    });
    expect(flag.ok()).toBeTruthy();
    await page.reload();
    await expect(page.getByTestId('flag-off')).toBeVisible();
    await expect(link(await menu(page))).toHaveCount(0);
  });
}

test('P012 uses registered integer bounds, allowed values and localized boolean values', async ({ page }, info) => {
  await page.addInitScript(() => localStorage.setItem('erp.appearance', JSON.stringify({ language: 'hi', theme: 'light', density: 'comfortable' })));
  await open(page, info, 'SYSADM');
  const dialog = page.getByRole('dialog');
  const value = dialog.locator('[name=value]');
  await page.getByRole('button', { name: 'Set a value for core.ui.default_page_size' }).click();
  await value.fill('201');
  expect(await value.evaluate((el) => el.validity.rangeOverflow)).toBe(true);
  await dialog.locator('button[type=button]').last().click();
  await page.getByRole('searchbox').fill('ui.locale.number_style');
  await page.getByRole('button', { name: 'Set a value for ui.locale.number_style' }).click();
  await expect(value).toHaveValue('indian');
  await value.selectOption('international');
  await dialog.locator('button[type=button]').last().click();
  await page.getByRole('searchbox').fill('col.reactions.enabled');
  await page.getByRole('button', { name: 'Set a value for col.reactions.enabled' }).click();
  await expect(value.locator('option:checked')).toHaveText('सत्य');
  await expect(value).toHaveValue('true');
  await dialog.locator('[name=reason]').fill('Enable company reactions');
  const sent = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/core/parameters'));
  await dialog.locator('button[type=submit]').click();
  expect((await sent).postDataJSON().value).toBe(true);
  await expect(dialog).toBeHidden();
});
