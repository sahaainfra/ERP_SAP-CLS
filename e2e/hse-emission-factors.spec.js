import { test, expect } from '@playwright/test';
import { api, company, noOverflow, open, world } from './hse-helpers.js';
import { evidence } from './output.js';
import { menu } from './shell-helpers.js';

const path = '/hse/emission-factors';
const factor = { metric: 'ELECTRICITY', scope: 2, factor: 0.823, unit: 'kgCO2e/kWh', source: 'Synthetic grid inventory', effectiveFrom: '2025-01-01' };

test('Engineer factor register and navigation', async ({ browser, request }, info) => {
  const c = await company(request, 'EF' + info.project.name[0].toUpperCase());
  const s = world(c, 'factor', [['he', 'HSEE']]);
  await api(request, c, 'HSEE', s.u('he'), 'post', '/hse/esg/factors', factor);
  const { page } = await open(browser, info, c, 'HSEE', s.u('he'), path);
  await expect(page.getByTestId('list-count')).toHaveText('(1)');
  const list = page.getByTestId('list-hse.esg_factors');
  await expect(list).toContainText('0.823');
  if (info.project.name !== 'mobile') await expect(list).toContainText('01-Jan-2025');
  await noOverflow(page);
  await page.screenshot({ path: evidence('docs/erp/screenshots/hse-emission-factors') + '/' + info.project.name + '.png', fullPage: true });
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(1);
});

test('Factor versions, retry and independent approval', async ({ browser, request }, info) => {
  test.setTimeout(120_000);
  const c = await company(request, 'FV' + info.project.name[0].toUpperCase());
  const s = world(c, 'versions', [['he', 'HSEE'], ['ho', 'HSEO'], ['se', 'SE'], ['cs', 'CSUP']]);
  const { page } = await open(browser, info, c, 'HSEE', s.u('he'), path);
  const list = page.getByTestId('list-hse.esg_factors');
  await expect(list.getByTestId('list-count')).toHaveText('(0)');
  const summary = page.getByTestId('hse-factor-form').locator('summary');
  await summary.focus();
  await expect(summary).toBeFocused();
  expect((await summary.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press('Enter');
  await page.getByTestId('hse-factor-value').fill('-1');
  await page.getByTestId('hse-factor-unit').fill(factor.unit);
  await page.getByTestId('hse-factor-source').fill(factor.source);
  const save = page.getByTestId('hse-factor-save');
  await expect(save).toBeDisabled();
  await page.getByTestId('hse-factor-value').fill('0.823');
  const endpoint = '**/api/v1/hse/esg/factors';
  await page.route(endpoint, async route => {
    if (route.request().method() !== 'POST') return route.continue();
    expect((await route.fetch()).status()).toBe(201);
    await route.abort();
  });
  await save.click();
  await expect(page.getByTestId('hse-factor-error')).toBeVisible();
  await expect(page.getByTestId('hse-factor-value')).toHaveValue('0.823');
  await page.unroute(endpoint);
  await save.click();
  await expect(page.getByTestId('hse-factor-note')).toBeVisible();
  await expect(list.getByTestId('list-count')).toHaveText('(1)');
  await expect(list.getByRole('button', { name: /Actions for/ })).toHaveCount(0);

  const approval = (await open(browser, info, c, 'HSEO', s.u('ho'), path + '?filter[factor]=0.823&filter[version]=1')).page;
  const officerList = approval.getByTestId('list-hse.esg_factors');
  const action = async label => {
    await officerList.getByLabel('Actions for ELECTRICITY').first().click();
    await officerList.getByText(label, { exact: true }).filter({ visible: true }).last().click();
  };
  await expect(officerList.getByTestId('list-count')).toHaveText('(1)');
  await expect(officerList).toContainText('0.823');
  const activation = '**/api/v1/hse/esg/factors/*/activate';
  await approval.route(activation, async route => {
    expect((await route.fetch()).status()).toBe(200);
    await route.abort();
  });
  await action('Activate');
  await expect(approval.getByTestId('hse-factor-error')).toBeVisible();
  await approval.unroute(activation);
  await action('Activate');
  await expect(approval.getByTestId('hse-factor-note')).toContainText('active');
  await expect(officerList.locator('[data-tone]').filter({ hasText: /^active$/i }).first()).toContainText(/active/i);
  await action('Retire');
  await expect(approval.getByTestId('hse-factor-note')).toContainText('retired');
  const rows = await api(request, c, 'HSEO', s.u('ho'), 'get', '/hse/esg/factors?filter[version]=1');
  expect(rows[0].status).toBe('RETIRED');
  expect(rows[0].versionNo).toBe(1);
  expect(rows[0].version).toBe(3);
  await api(request, c, 'HSEO', s.u('ho'), 'post', '/hse/esg/factors', { ...factor, metric: 'STEEL' });
  await approval.goto(path + '?filter[metric]=STEEL');
  await expect(officerList.getByTestId('list-count')).toHaveText('(1)');
  await expect(officerList.getByLabel('Actions for STEEL').filter({ visible: true })).toHaveCount(0);
  const viewer = (await open(browser, info, c, 'SE', s.u('se'), path)).page;
  await expect(viewer.getByTestId('list-count')).toHaveText('(2)');
  await expect(viewer.getByTestId('hse-factor-form')).toHaveCount(0);
  await expect(viewer.getByLabel(/Actions for/)).toHaveCount(0);
  const denied = (await open(browser, info, c, 'CSUP', s.u('cs'), path)).page;
  await expect(denied.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(denied)).locator('a[href="' + path + '"]')).toHaveCount(0);
  await api(request, c, 'SYSADM', 'flags', 'patch', '/core/feature-flags/ff.hse.p1905', {
    scope: { level: 'company', companyId: c }, enabled: false, reason: 'Check emission factors rollout',
  });
  await page.goto(path);
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(0);
});

test('Factor register preserves its sorted page and saved view', async ({ browser, request }, info) => {
  const c = await company(request, 'FP' + info.project.name[0].toUpperCase());
  const s = world(c, 'pages', [['he', 'HSEE']]);
  for (let n = 1; n <= 26; n++) await api(request, c, 'HSEE', s.u('he'), 'post', '/hse/esg/factors', { ...factor, factor: n / 1000 });
  const { page } = await open(browser, info, c, 'HSEE', s.u('he'), path + '?filter[metric]=ELECTRICITY&sort=version&page=2');
  const list = page.getByTestId('list-hse.esg_factors');
  await expect(list.locator('.pager')).toContainText('2 of 2');
  await expect(list).toContainText('0.026');
  await page.goto('/hse/carbon');
  await page.goBack();
  await expect(list.locator('.pager')).toContainText('2 of 2');
  await expect(list.getByTestId('list-count')).toHaveText('(26)');
  await expect(list.getByTestId('export-menu')).toHaveCount(0);
  if (info.project.name === 'desktop') {
    await list.getByTestId('views-menu').locator('summary').click();
    await list.getByLabel('View name').fill('Electricity versions');
    await list.getByRole('button', { name: 'Save view' }).click();
    await expect(list.getByTestId('list-notice')).toContainText('Electricity versions');
  }
  if (info.project.name === 'mobile') {
    await list.getByTestId('filter-sheet-open').click();
    await expect(list.getByTestId('filter-sheet-close')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(list.getByTestId('list-card')).toContainText(/Version:\s*26/);
  }
  await noOverflow(page);
});
