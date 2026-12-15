import { withDashboardFilters } from './dashboard-filters.js';
import { test, expect } from '@playwright/test';
import { api, company, noOverflow, open, world } from './hse-helpers.js';
import { menu } from './shell-helpers.js';

test('ESG dashboard totals, scoped registers, permissions and recovery', async ({ browser, request }, info) => {
  test.setTimeout(120_000);
  const c = await company(request, 'ESG' + info.project.name[0].toUpperCase());
  const s = world(c, 'reported', [['he', 'HSEE'], ['pm', 'PM'], ['cs', 'CSUP']]);
  const other = world(c, 'empty', []);
  const base = { projectId: s.A, siteId: s.site };
  const post = (path, data) => api(request, c, 'HSEE', s.u('he'), 'post', '/hse/esg/' + path, { ...base, ...data });
  for (const [readingDate, value] of [['2025-03-18', 12.345], ['2025-02-18', 5]]) {
    await post('readings', { readingDate, value, metric: 'WATER' });
  }
  await post('waste', { wasteDate: '2025-03-19', category: 'WOOD', qtyKg: 4.567, disposalMethod: 'REUSED' });
  const { page } = await open(browser, info, c, 'HSEE', s.u('he'), '/hse/esg?from=2025-03&to=2025-03');
  const project = page.getByTestId('hse-esg-project');
  await withDashboardFilters(page, () => project.selectOption(String(s.A)));
  const water = page.getByTestId('hse-esg-t-water');
  await expect(water).toContainText('12.345');
  await water.getByRole('link').click();
  const readings = page.getByTestId('list-hse.esg_readings');
  await expect(readings.getByTestId('list-count')).toHaveText('(1)');
  await expect(readings).toContainText('12.345');
  await page.goBack();
  await expect(project).toHaveValue(String(s.A));
  await page.getByTestId('hse-esg-t-waste').getByRole('link').click();
  const waste = page.getByTestId('list-hse.esg_waste');
  await expect(waste.getByTestId('list-count')).toHaveText('(1)');
  await expect(waste).toContainText('4.567');
  const search = waste.getByRole('searchbox');
  await search.fill('unmatched');
  await expect(waste.getByTestId('list-count')).toHaveText('(0)');
  await page.reload();
  await expect(search).toHaveValue('unmatched');
  await noOverflow(page);
  if (info.project.name === 'mobile') {
    await waste.getByTestId('filter-sheet-open').click();
    await expect(waste.getByTestId('filter-sheet-close')).toBeFocused();
    await page.keyboard.press('Escape');
  }

  const requests = '**/api/v1/hse/esg/readings/options';
  await page.route(requests, route => route.abort());
  await page.goto('/hse/esg-entry');
  await expect(page.getByTestId('error-state')).toBeVisible();
  await page.unroute(requests);
  await page.getByTestId('error-state').getByRole('button').click();
  await page.getByTestId('hse-project').selectOption(String(s.A));
  await page.getByTestId('hse-site').selectOption(String(s.site));
  await page.getByTestId('hse-esg-v-WATER').fill('0');
  await page.getByTestId('hse-esg-v-ELECTRICITY').fill('-1');
  await expect(page.getByTestId('hse-esg-save')).toBeDisabled();
  await page.getByTestId('hse-esg-v-ELECTRICITY').fill('');
  await page.getByTestId('hse-esg-save').click();
  await expect(page.getByTestId('hse-esg-note')).toBeVisible();
  await page.getByTestId('hse-esg-pull').click();
  await expect(page.getByTestId('hse-esg-note')).toBeVisible();
  await page.goto('/hse/esg?from=2025-03&to=2025-03');
  await withDashboardFilters(page, () => project.selectOption(String(other.A)));
  await expect(water).toContainText('0 kL');
  await expect(page.getByTestId('hse-esg-t-waste')).toContainText('—');
  await withDashboardFilters(page, () => page.getByTestId('hse-esg-from').fill('2025-04'));
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(water).toHaveCount(0);
  await withDashboardFilters(page, () => page.getByTestId('hse-esg-from').fill('2025-03'));
  await expect(water).toBeVisible();
  const paths = ['/hse/esg', '/hse/esg-entry', '/hse/waste'];
  const nav = await menu(page);
  for (const path of paths) await expect(nav.locator('a[href="' + path + '"]')).toHaveCount(1);
  const pm = (await open(browser, info, c, 'PM', s.u('pm'), '/hse/waste')).page;
  await expect(pm.getByTestId('list-count')).toHaveText('(1)');
  await expect(pm.getByTestId('hse-waste-form')).toHaveCount(0);
  await pm.goto('/hse/esg-entry');
  await expect(pm.getByTestId('no-permission')).toBeVisible();
  const denied = (await open(browser, info, c, 'CSUP', s.u('cs'), '/hse/esg')).page;
  for (const path of paths) {
    await denied.goto(path);
    await expect(denied.getByTestId('no-permission')).toBeVisible();
    await expect((await menu(denied)).locator('a[href="' + path + '"]')).toHaveCount(0);
  }
  await api(request, c, 'SYSADM', 'flag-admin', 'patch', '/core/feature-flags/ff.hse.p1905', {
    scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify ESG rollout',
  });
  for (const path of paths) {
    await page.goto(path);
    await expect(page.getByTestId('flag-off')).toBeVisible();
    await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(0);
  }
});

test('Waste pagination, saved view, manifest validation and retry after a lost response', async ({ browser, request }, info) => {
  test.setTimeout(100_000);
  const c = await company(request, 'WG' + info.project.name[0].toUpperCase());
  const s = world(c, 'waste', [['he', 'HSEE']]);
  for (let n = 1; n <= 26; n++) {
    await api(request, c, 'HSEE', s.u('he'), 'post', '/hse/esg/waste', { projectId: s.A, siteId: s.site,
      wasteDate: '2025-03-07', category: 'WOOD', disposalMethod: 'REUSED', qtyKg: n });
  }
  const path = '/hse/waste?filter[category]=WOOD&sort=qty&page=2';
  const { page } = await open(browser, info, c, 'HSEE', s.u('he'), path);
  const list = page.getByTestId('list-hse.esg_waste');
  await expect(list.getByTestId('list-count')).toHaveText('(26)');
  await expect(list.locator('.pager').getByRole('button', { name: 'Next' })).toBeDisabled();
  await page.goto('/hse/esg');
  await page.goBack();
  await expect(list.locator('.pager')).toContainText('2 of 2');
  await expect(list.getByTestId('export-menu')).toHaveCount(0);
  if (info.project.name === 'desktop') {
    await list.getByTestId('views-menu').locator('summary').click();
    await list.getByLabel('View name').fill('Timber review');
    await list.getByRole('button', { name: 'Save view' }).click();
    await expect(list.getByTestId('list-notice')).toContainText('Timber review');
  }
  const summary = page.getByTestId('hse-waste-form').locator('summary');
  await summary.focus();
  await expect(summary).toBeFocused();
  expect((await summary.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press('Enter');
  await page.getByTestId('hse-project').selectOption(String(s.A));
  await page.getByTestId('hse-site').selectOption(String(s.site));
  await page.getByTestId('hse-waste-category').selectOption('HAZARDOUS');
  await page.getByTestId('hse-waste-qty').fill('5.125');
  await page.getByTestId('hse-waste-save').click();
  await expect(page.getByTestId('hse-waste-error')).toContainText(/manifest/i);
  await page.getByTestId('hse-waste-category').selectOption('WOOD');
  const endpoint = '**/api/v1/hse/esg/waste';
  await page.route(endpoint, async route => {
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    await route.abort();
  });
  await page.getByTestId('hse-waste-save').click();
  await expect(page.getByTestId('hse-waste-error')).toBeVisible();
  await page.unroute(endpoint);
  await page.getByTestId('hse-waste-save').click();
  await expect(page.getByTestId('hse-waste-note')).toBeVisible();
  await expect(list.getByTestId('list-count')).toHaveText('(27)');
});
