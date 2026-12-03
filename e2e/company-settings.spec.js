import { expect, test } from '@playwright/test';
import { isolatedCompany } from './fixtures.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

test.use({ serviceWorkers: 'block' });
const path = '/admin/company-settings';
const api = '/api/v1/core/company-settings';

async function enter(page, company, role, url = path) {
  await page.addInitScript((v) => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), company.identity(role));
  await page.goto(url);
}

test('company defaults, GST field errors and recovery from a failed save', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P009', info);
  await enter(page, company, 'SYSADM', '/admin/about');
  await (await menu(page)).getByRole('link', { name: 'Company Settings', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(path + '$'));
  const save = page.getByRole('button', { name: 'Save settings' });
  const reason = page.getByLabel('Reason for this change');
  await expect(page.getByLabel('Currency')).toHaveValue('INR');
  await expect(page.getByLabel('Financial year starts in')).toHaveValue('4');
  await reason.fill('Update registered name');
  await expect(save).toBeDisabled();
  await page.getByLabel('Legal name').fill('Fixture Infrastructure');
  const add = page.getByRole('button', { name: 'Add GSTIN' });
  await add.click();
  await add.click();
  const registration = page.locator('[name="gstins.1.gstin"]');
  await registration.fill('INVALID');
  await save.click();
  const alert = page.getByRole('alert').filter({ hasText: 'Please correct' });
  await expect(alert).toBeFocused();
  await alert.getByRole('button', { name: 'GSTIN 2', exact: true }).click();
  await expect(registration).toBeFocused();
  await expect(registration).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('[name="gstins.0.gstin"]')).not.toHaveAttribute('aria-invalid', 'true');
  await page.getByRole('button', { name: 'Remove', exact: true }).last().click();
  let puts = 0;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route('**' + api, async (route) => {
    if (route.request().method() !== 'PUT') return route.continue();
    puts++;
    await gate;
    return route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Save temporarily unavailable', correlationId: 'p009-retry' } } });
  });
  await save.click();
  try {
    await expect(page.getByRole('button', { name: 'Saving...' })).toBeDisabled();
    await expect(reason).toBeDisabled();
  } finally {
    release();
  }
  await expect(page.getByRole('alert')).toContainText('p009-retry');
  await expect(reason).toHaveValue('Update registered name');
  expect(puts).toBeGreaterThan(0);
  await page.unroute('**' + api);
  await save.click();
  await expect(page.getByRole('status')).toContainText('Saved.');
  await expect(save).toBeDisabled();
  await expect(reason).toHaveValue('');
  const saved = (await (await request.get(api, { headers: company.headers() })).json()).data;
  expect(saved).toMatchObject({ legalName: 'Fixture Infrastructure', gstins: [], version: 1, fyStartMonth: 4 });
  expect((await save.boundingBox()).height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: evidence('docs/erp/screenshots/p009/' + info.project.name + '-saved.png') });
});

test('version conflict retains the draft until explicit reload and preserves the company logo', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P009C', info);
  const write = async (body) => {
    const response = await request.put(api, { headers: company.headers(), data: body });
    expect(response.ok(), await response.text()).toBe(true);
    return (await response.json()).data;
  };
  const initial = await write({ legalName: 'Initial fixture', logoFileId: 'fixture-logo', reason: 'Initial settings' });
  await enter(page, company, 'SYSADM');
  const legal = page.getByLabel('Legal name');
  const reason = page.getByLabel('Reason for this change');
  const save = page.getByRole('button', { name: 'Save settings' });
  await expect(legal).toHaveValue('Initial fixture');
  await legal.fill('Local draft');
  await reason.fill('Local update');
  await write({ ...initial, legalName: 'Concurrent update', reason: 'Other editor update' });
  await save.click();
  await expect(page.getByRole('alert')).toContainText('changed by someone else');
  await expect(legal).toHaveValue('Local draft');
  await expect(reason).toHaveValue('Local update');
  await expect(save).toBeDisabled();
  await page.screenshot({ path: evidence('docs/erp/screenshots/p009/' + info.project.name + '-conflict.png') });
  await page.getByRole('button', { name: 'Discard draft and load saved settings' }).click();
  await expect(legal).toHaveValue('Concurrent update');
  await expect(reason).toHaveValue('');
  await page.getByLabel('Trade name').fill('New trade name');
  await reason.fill('Update trade name only');
  await save.click();
  await expect(page.getByRole('status')).toContainText('Saved.');
  const saved = (await (await request.get(api, { headers: company.headers() })).json()).data;
  expect(saved).toMatchObject({ legalName: 'Concurrent update', tradeName: 'New trade name', logoFileId: 'fixture-logo', version: 3 });
});

test('company settings enforces direct and menu access and the company flag', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P009R', info);
  await enter(page, company, 'PM');
  await expect(page.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(page)).getByRole('link', { name: 'Company Settings', exact: true })).toHaveCount(0);
  const flag = await request.patch('/api/v1/core/feature-flags/ff.core.p0103', {
    headers: company.headers(), data: { enabled: false, scope: { level: 'company', companyId: company.id }, reason: 'Test company flag' },
  });
  expect(flag.ok(), await flag.text()).toBe(true);
  const admin = await page.context().newPage();
  await enter(admin, company, 'SYSADM');
  await expect(admin.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(admin)).getByRole('link', { name: 'Company Settings', exact: true })).toHaveCount(0);
});

test('a completed write still shows the saved record when the follow-up read fails', async ({ page, request }, info) => {
  const company = await isolatedCompany(request, 'P009F', info);
  await enter(page, company, 'SYSADM');
  const legal = page.getByLabel('Legal name');
  const reason = page.getByLabel('Reason for this change');
  await legal.fill('Committed fixture');
  await reason.fill('Create initial company record');
  await page.route('**' + api, (route) => route.request().method() === 'GET'
    ? route.fulfill({ status: 503, json: { error: { code: 'UNAVAILABLE', message: 'Read temporarily unavailable', correlationId: 'p009-read' } } })
    : route.continue());
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByText('Saved. The change is in the audit trail.')).toBeVisible();
  await expect(legal).toHaveValue('Committed fixture');
  await expect(reason).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Save settings' })).toBeDisabled();
  expect((await (await request.get(api, { headers: company.headers() })).json()).data.version).toBe(1);
});
