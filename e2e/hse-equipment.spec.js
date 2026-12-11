import { expect, test } from '@playwright/test';
import { api, company, db, noOverflow, open, world } from './hse-helpers.js';
import { evidence } from './output.js';
import { menu } from './shell-helpers.js';

const path = '/hse/equipment';
test('Safety equipment register preserves the filtered view', async ({ browser, request }, info) => {
  const c = await company(request, 'E562' + info.project.name[0].toUpperCase());
  const s = world(c, 'equipment-' + info.project.name, [['he', 'HSEE'], ['cs', 'CSUP']]);
  const body = { projectId: s.A, siteId: s.site, equipType: 'FIRE_EXTINGUISHER', tag: 'FE-001', locationText: 'North gate', capacity: '6 kg', expiryDate: '2030-01-01' };
  const item = await api(request, c, 'HSEE', s.u('he'), 'post', path, body);
  await api(request, c, 'HSEE', s.u('he'), 'post', path, { ...body, tag: 'FE-002', locationText: 'Workshop' });
  const { page } = await open(browser, info, c, 'CSUP', s.u('cs'), path);
  const list = page.getByTestId('list-hse.equipment');
  await expect(list.getByTestId('list-count')).toHaveText('(2)');
  await expect(list.getByText(item.tag, { exact: true }).first()).toBeVisible();
  await noOverflow(page);
  await page.screenshot({ path: evidence('docs/erp/screenshots/p562/' + info.project.name + '.png'), fullPage: true });
  await expect(page.getByTestId('hse-eq-form')).toHaveCount(0);
  await expect(list.getByTestId('export-menu')).toHaveCount(0);
  const optionsRequests = [];
  page.on('request', req => {
    if (new URL(req.url()).pathname.endsWith('/equipment/options')) optionsRequests.push(req.url());
  });
  await page.reload();
  await expect(list.getByTestId('list-count')).toHaveText('(2)');
  const search = list.getByRole('searchbox');
  await search.fill('missing fixture');
  await expect(list.getByTestId('list-count')).toHaveText('(0)');
  await search.fill('North gate');
  await expect(list.getByTestId('list-count')).toHaveText('(1)');
  const typeCell = list.getByRole('cell', { name: 'Fire extinguisher', exact: true });
  const equipmentCard = list.getByRole('link', { name: /FE-001 Type: Fire extinguisher/ });
  await expect(typeCell.or(equipmentCard)).toBeVisible();
  if (info.project.name === 'mobile') {
    await list.getByTestId('filter-sheet-open').click();
    await expect(list.getByTestId('filter-sheet-close')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(list.getByTestId('filter-sheet-open')).toBeFocused();
  }
  const link = list.getByRole('link', { name: /FE-001/ });
  expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await link.click();
  const detail = page.getByTestId('hse-equipment-detail');
  await expect(detail.getByRole('heading', { name: 'FE-001' })).toBeVisible();
  await expect(detail).toContainText('6 kg');
  await expect(detail).toContainText('North gate');
  await page.goBack();
  await expect(search).toHaveValue('North gate');

  const database = db();
  try {
    const put = database.prepare("INSERT INTO hse_equipment_register (company_id, org_project_id, org_site_id, tag, equip_type, location_text, last_inspected_on) VALUES (?, ?, ?, ?, 'FIRST_AID_BOX', 'Supply depot', '2026-01-05')");
    for (let n = 1; n <= 27; n++) put.run(c, s.A, s.site, 'BOX-' + String(n).padStart(2, '0'));
  } finally { database.close(); }
  await page.goto(path + '?q=depot&filter[type]=FIRST_AID_BOX&sort=tag&page=2');
  await expect(list.getByTestId('list-count')).toHaveText('(27)');
  await expect(list.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  await list.getByRole('link', { name: /BOX-27/ }).click();
  await expect(detail).toContainText('Supply depot');
  await page.goBack();
  await expect(list.getByRole('link', { name: /BOX-26/ })).toBeVisible();
  const params = new URL(page.url()).searchParams;
  expect(['q', 'filter[type]', 'sort', 'page'].map(key => params.get(key))).toEqual(['depot', 'FIRST_AID_BOX', 'tag', '2']);
  if (info.project.name === 'desktop') {
    await list.getByTestId('views-menu').locator('summary').click();
    await list.getByLabel('View name').fill('Depot equipment');
    await list.getByRole('button', { name: 'Save view' }).click();
    await expect(list.getByTestId('list-notice')).toContainText('Depot equipment');
  }
  const href = 'a[href="' + path + '"]';
  await expect((await menu(page)).locator(href)).toHaveCount(1);
  expect(optionsRequests).toEqual([]);
  const denied = (await open(browser, info, c, 'HRM', 'hr-' + info.project.name, path + '?id=' + item.id)).page;
  await expect(denied.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(denied)).locator(href)).toHaveCount(0);
  await api(request, c, 'SYSADM', 'admin', 'patch', '/core/feature-flags/ff.hse.p1904', {
    scope: { level: 'company', companyId: c }, enabled: false, reason: 'Check equipment rollout',
  });
  await page.goto(path);
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator(href)).toHaveCount(0);
});

test('HSEE can retry equipment registration after a lost response', async ({ browser, request }, info) => {
  const c = await company(request, 'C562' + info.project.name[0].toUpperCase());
  const s = world(c, 'register-' + info.project.name, [['he', 'HSEE']]);
  const { page } = await open(browser, info, c, 'HSEE', s.u('he'), path);
  await expect(page.getByTestId('list-count')).toHaveText('(0)');
  const form = page.getByTestId('hse-eq-form');
  await form.locator('summary').click();
  const save = form.getByTestId('hse-eq-save');
  await expect(save).toBeDisabled();
  await form.getByTestId('hse-eq-tag').fill('FE-100');
  const options = '**/api/v1/hse/equipment/options?*';
  await page.route(options, route => route.abort());
  await form.getByTestId('hse-project').selectOption(String(s.A));
  await expect(form.getByTestId('error-state')).toBeVisible();
  await expect(save).toBeDisabled();
  await page.unroute(options);
  await form.getByTestId('error-state').getByRole('button').click();
  await form.getByTestId('hse-site').selectOption(String(s.site));
  const keys = [];
  await page.route('**/api/v1/hse/equipment', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    keys.push(route.request().headers()['idempotency-key']);
    if (keys.length > 1) return route.continue();
    expect((await route.fetch()).status()).toBe(201);
    await route.abort();
  });
  await save.click();
  await expect(form.getByTestId('hse-eq-error')).toBeVisible();
  await expect(form.getByTestId('hse-eq-tag')).toHaveValue('FE-100');
  await save.click();
  await expect(form.getByTestId('hse-eq-note')).toBeVisible();
  await expect(save).toBeDisabled();
  expect(keys).toHaveLength(2);
  expect(keys[1]).toBe(keys[0]);
  await expect(page.getByTestId('list-count')).toHaveText('(1)');
});
