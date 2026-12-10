import { expect, test } from '@playwright/test';
import { api, company, db, noOverflow, open, world } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

const path = '/hse/permit-types';

test('HSEE reads permit types in the role shell', async ({ browser, request }, info) => {
  test.setTimeout(90_000);
  const c = await company(request, 'T554' + info.project.name[0].toUpperCase());
  const s = world(c, 'types-' + info.project.name, [['he', 'HSEE'], ['ho', 'HSEO'], ['cs', 'CSUP']]);
  const create = data => api(request, c, 'HSEO', s.u('ho'), 'post', path, data);
  const lift = await create({ code: 'LIFT', name: 'Crane lift', riskClass: 'HIGH', maxHours: 6, requiresIsolation: true });
  await create({ code: 'ROOF', name: 'Roof repair', riskClass: 'NORMAL', maxHours: 12 });
  const { page } = await open(browser, info, c, 'HSEE', s.u('he'), path);
  const list = page.getByTestId('list-hse.permit_types');
  await expect(list.getByTestId('list-count')).toHaveText('(2)');
  await expect(list.getByText(lift.code, { exact: true }).first()).toBeVisible();
  await noOverflow(page);
  await page.screenshot({ path: evidence('docs/erp/screenshots/p554/' + info.project.name + '.png'), fullPage: true });
  await expect(page.getByTestId('hse-pt-form')).toHaveCount(0);
  await expect(list.getByTestId('export-menu')).toHaveCount(0);
  const search = list.getByRole('searchbox');
  await search.fill('No such type');
  await expect(list.getByTestId('list-count')).toHaveText('(0)');
  await search.fill('Crane');
  await expect(list.getByTestId('list-count')).toHaveText('(1)');
  if (info.project.name === 'mobile') {
    await list.getByTestId('filter-sheet-open').click();
    await expect(list.getByTestId('filter-sheet-close')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(list.getByTestId('filter-sheet-open')).toBeFocused();
  }
  const row = list.locator('a[href="' + path + '?id=' + lift.id + '"]').first();
  expect((await row.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await row.click();
  const detail = page.getByTestId('hse-permit-type-detail');
  await expect(detail.getByRole('heading', { name: 'Crane lift' })).toBeVisible();
  await expect(detail).toContainText('High risk');
  await expect(detail).toContainText('Needs isolationYes');
  await page.goBack();
  await expect(search).toHaveValue('Crane');
  await expect(row).toBeVisible();
  const database = db();
  try {
    const put = database.prepare("INSERT INTO hse_permit_types (company_id, code, name, risk_class, max_hours) VALUES (?, ?, 'Fixture repair', 'NORMAL', 8)");
    for (let n = 1; n <= 27; n++) put.run(c, 'FIX' + String(n).padStart(2, '0'));
  } finally { database.close(); }
  await page.goto(path + '?q=Fixture&filter[risk]=NORMAL&sort=code&page=2');
  await expect(list.getByTestId('list-count')).toHaveText('(27)');
  await expect(list.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  await list.getByRole('link', { name: /FIX27/ }).click();
  await expect(detail).toContainText('FIX27');
  await page.goBack();
  await expect(search).toHaveValue('Fixture');
  await expect(list.getByRole('link', { name: /FIX26/ })).toBeVisible();
  expect(new URL(page.url()).searchParams.get('page')).toBe('2');
  if (info.project.name === 'desktop') {
    await list.getByTestId('views-menu').locator('summary').click();
    await list.getByLabel('View name').fill('Repair types');
    await list.getByRole('button', { name: 'Save view' }).click();
    await expect(list.getByTestId('list-notice')).toContainText('Repair types');
  }
  const navLink = 'a[href="' + path + '"]';
  await expect((await menu(page)).locator(navLink)).toHaveCount(1);
  const denied = (await open(browser, info, c, 'CSUP', s.u('cs'), path + '?id=' + lift.id)).page;
  await expect(denied.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(denied)).locator(navLink)).toHaveCount(0);
  await api(request, c, 'SYSADM', 'admin', 'patch', '/core/feature-flags/ff.hse.p1902', {
    scope: { level: 'company', companyId: c }, enabled: false, reason: 'Check permit type rollout',
  });
  await page.goto(path);
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator(navLink)).toHaveCount(0);
});

test('HSEO retains permit type requirements and safely retries creation', async ({ browser, request }, info) => {
  const c = await company(request, 'C554' + info.project.name[0].toUpperCase());
  const { page } = await open(browser, info, c, 'HSEO', 'officer-' + info.project.name, path);
  const options = '**/api/v1/hse/permit-types/options';
  await page.route(options, route => route.abort());
  await page.reload();
  const form = page.getByTestId('hse-pt-form');
  await form.locator('summary').click();
  const save = form.getByTestId('hse-pt-save');
  await expect(save).toBeDisabled();
  await form.getByTestId('hse-pt-code').fill('CABLE');
  await form.getByTestId('hse-pt-name').fill('Cable testing');
  await expect(save).toBeDisabled();
  await expect(form.getByTestId('error-state')).toBeVisible();
  await page.unroute(options);
  await form.getByTestId('error-state').getByRole('button').click();
  await expect(save).toBeEnabled();
  await form.getByTestId('hse-pt-gas').check();
  await save.click();
  await expect(form.getByRole('alert')).toContainText('gas');
  await form.getByLabel('O2', { exact: true }).check();
  const endpoint = '**/api/v1/hse/permit-types';
  const keys = [];
  await page.route(endpoint, async route => {
    if (route.request().method() !== 'POST') return route.continue();
    keys.push(route.request().headers()['idempotency-key']);
    if (keys.length === 1) {
      const response = await route.fetch();
      expect(response.status()).toBe(201);
      await route.abort();
    } else await route.continue();
  });
  await save.click();
  await expect(form.getByRole('alert')).toBeVisible();
  await expect(form.getByTestId('hse-pt-name')).toHaveValue('Cable testing');
  await expect(form.getByLabel('O2', { exact: true })).toBeChecked();
  await save.click();
  await expect(form.getByTestId('hse-pt-note')).toBeVisible();
  await expect(save).toBeDisabled();
  expect(keys).toHaveLength(2);
  expect(keys[1]).toBe(keys[0]);
  const result = await api(request, c, 'HSEO', 'officer-' + info.project.name, 'get', path + '?q=CABLE');
  expect(result).toHaveLength(1);
  expect(result[0].gases).toEqual(['O2']);
  await noOverflow(page);
});
