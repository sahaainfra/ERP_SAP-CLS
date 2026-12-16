import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { api, company, noOverflow, open, world } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

const routes = ['/hse/carbon', '/hse/consents'];
test('Carbon and consents in the engineer shell', async ({ browser, request }, info) => {
  const c = await company(request, 'CC' + info.project.name[0].toUpperCase());
  const s = world(c, 'carbon', [['he', 'HSEE']]);
  const post = (path, body) => api(request, c, 'HSEE', s.u('he'), 'post', '/hse/esg/' + path, body);
  await post('readings', { projectId: s.A, siteId: s.site, readingDate: '2025-03-18', value: 1250, metric: 'ELECTRICITY' });
  await post('consents', { projectId: s.A, permitType: 'CTE', permitNo: 'CTE-301', authority: 'Pollution Control Board', validFrom: '2025-03-01', validUntil: '2027-03-31' });
  const { page } = await open(browser, info, c, 'HSEE', s.u('he'), routes[0] + '?from=2025-03&to=2025-03&projectId=' + s.A);
  const shot = name => page.screenshot({ path: evidence('docs/erp/screenshots/hse-carbon-consents') + '/' + info.project.name + '-' + name + '.png', fullPage: true });
  await expect(page.getByTestId('hse-carbon-row')).toContainText('1,250');
  await noOverflow(page);
  await shot('carbon');
  await page.goto(routes[1]);
  await expect(page.getByTestId('list-hse.esg_consents')).toContainText('CTE-301');
  await noOverflow(page);
  await shot('consents');
  const nav = await menu(page);
  for (const route of routes) await expect(nav.locator('a[href="' + route + '"]')).toHaveCount(1);
});

test('Carbon periods, scoped downloads and recovery', async ({ browser, request }, info) => {
  const c = await company(request, 'CARBON' + info.project.name[0].toUpperCase());
  const s = world(c, 'report', [['he', 'HSEE']]);
  const outside = world(c, 'outside', []);
  for (const [project, amount, date] of [[s, 1250, '2025-03-12'], [outside, 981, '2025-03-13'], [s, 632, '2025-02-10']]) {
    await api(request, c, 'HSEE', s.u('he'), 'post', '/hse/esg/readings', {
      projectId: project.A, siteId: project.site, readingDate: date, metric: 'ELECTRICITY', value: amount,
    });
  }
  const path = routes[0] + '?from=2025-03&to=2025-03&siteId=' + s.site;
  const { page } = await open(browser, info, c, 'HSEE', s.u('he'), path);
  const row = page.getByTestId('hse-carbon-row');
  await expect(row).toContainText('1,250');
  const from = page.getByTestId('hse-esg-from');
  await from.fill('2025-04');
  await expect(page.getByRole('alert')).toContainText(/end date/i);
  await expect(page.getByTestId('hse-carbon-csv')).toHaveCount(0);
  await from.fill('2025-03');
  const apiReport = '**/api/v1/hse/esg/carbon?*';
  await page.route(apiReport, route => route.abort());
  await page.reload();
  await expect(from).toHaveValue('2025-03');
  await expect(page.getByTestId('error-state')).toBeVisible();
  await page.unroute(apiReport);
  await page.getByTestId('error-state').getByRole('button').click();
  await expect(row).toContainText('1,250');
  const csv = page.getByTestId('hse-carbon-csv');
  const csvPath = '**/api/v1/hse/esg/carbon/export?*';
  await page.route(csvPath, route => route.abort());
  await csv.click();
  await expect(page.getByText('The file could not be downloaded.')).toBeVisible();
  await page.unroute(csvPath);
  for (const [format, endpoint] of [['csv', 'export'], ['pdf', 'pdf']]) {
    const response = page.waitForResponse(res => new URL(res.url()).pathname.endsWith('/carbon/' + endpoint));
    const download = page.waitForEvent('download');
    await page.getByTestId('hse-carbon-' + format).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('carbon.' + format);
    const res = await response;
    expect(res.status()).toBe(200);
    expect(Object.fromEntries(new URL(res.url()).searchParams)).toEqual({ from: '2025-03', to: '2025-03', siteId: String(s.site) });
    const body = await readFile(await file.path(), 'utf8');
    if (format === 'csv') {
      expect(body).toContain('1250');
      expect(body).not.toMatch(/981|632/);
    } else expect(body).toMatch(/^%PDF/);
  }
  await from.fill('2024-03');
  await page.getByTestId('hse-esg-to').fill('2024-03');
  await expect(page.getByTestId('hse-carbon-empty')).toBeVisible();
  await page.reload();
  await expect(from).toHaveValue('2024-03');
});

test('Consent register pagination, draft recovery, role and flag', async ({ browser, request }, info) => {
  test.setTimeout(100_000);
  const c = await company(request, 'CN' + info.project.name[0].toUpperCase());
  const s = world(c, 'consent', [['he', 'HSEE'], ['se', 'SE'], ['cs', 'CSUP']]);
  for (let n = 1; n <= 26; n++) {
    await api(request, c, 'HSEE', s.u('he'), 'post', '/hse/esg/consents', { projectId: s.A, permitType: 'CTE',
      permitNo: 'ENV-' + String(n).padStart(2, '0'), authority: 'Test Authority', validFrom: '2025-01-01', validUntil: '2027-01-01' });
  }
  const path = routes[1] + '?filter[type]=CTE&sort=number&page=2';
  const { page } = await open(browser, info, c, 'HSEE', s.u('he'), path);
  const list = page.getByTestId('list-hse.esg_consents');
  await expect(list.locator('.pager')).toContainText('2 of 2');
  await expect(list).toContainText('ENV-26');
  await page.goto(routes[0]);
  await page.goBack();
  await expect(list).toContainText('ENV-26');
  await expect(list.getByTestId('list-count')).toHaveText('(26)');
  if (info.project.name === 'mobile') {
    await list.getByTestId('filter-sheet-open').click();
    await expect(list.getByTestId('filter-sheet-close')).toBeFocused();
    await page.keyboard.press('Escape');
  }
  if (info.project.name === 'desktop') {
    await list.getByTestId('views-menu').locator('summary').click();
    await list.getByLabel('View name').fill('Consent renewal');
    await list.getByRole('button', { name: 'Save view' }).click();
    await expect(list.getByTestId('list-notice')).toContainText('Consent renewal');
  }
  const summary = page.getByTestId('hse-consent-form').locator('summary');
  await summary.focus();
  expect((await summary.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press('Enter');
  await page.getByTestId('hse-project').selectOption(String(s.A));
  await page.getByTestId('hse-consent-no').fill('ENV-27');
  await page.getByTestId('hse-consent-authority').fill('Test Authority');
  await page.getByTestId('hse-consent-until').fill('2000-01-01');
  await expect(page.getByTestId('hse-consent-save')).toBeDisabled();
  await page.getByTestId('hse-consent-until').fill('2099-01-01');
  const endpoint = '**/api/v1/hse/esg/consents';
  await page.route(endpoint, async route => {
    if (route.request().method() !== 'POST') return route.continue();
    expect((await route.fetch()).status()).toBe(201);
    await route.abort();
  });
  await page.getByTestId('hse-consent-save').click();
  await expect(page.getByTestId('hse-consent-error')).toBeVisible();
  await expect(page.getByTestId('hse-consent-no')).toHaveValue('ENV-27');
  await page.unroute(endpoint);
  await page.getByTestId('hse-consent-save').click();
  await expect(page.getByTestId('hse-consent-note')).toBeVisible();
  await expect(list.getByTestId('list-count')).toHaveText('(27)');
  const viewer = (await open(browser, info, c, 'SE', s.u('se'), routes[1])).page;
  await expect(viewer.getByTestId('list-count')).toHaveText('(27)');
  await expect(viewer.getByTestId('hse-consent-form')).toHaveCount(0);
  await viewer.goto(routes[0]);
  await expect(viewer.getByTestId('hse-carbon-total')).toBeVisible();
  await expect(viewer.getByTestId('hse-carbon-csv')).toHaveCount(0);
  const denied = (await open(browser, info, c, 'CSUP', s.u('cs'), routes[0])).page;
  for (const path of routes) {
    await denied.goto(path);
    await expect(denied.getByTestId('no-permission')).toBeVisible();
    await expect((await menu(denied)).locator('a[href="' + path + '"]')).toHaveCount(0);
  }
  await api(request, c, 'SYSADM', 'flags', 'patch', '/core/feature-flags/ff.hse.p1905', {
    scope: { level: 'company', companyId: c }, enabled: false, reason: 'Check ESG rollout',
  });
  for (const path of routes) {
    await page.goto(path);
    await expect(page.getByTestId('flag-off')).toBeVisible();
    await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(0);
  }
});
