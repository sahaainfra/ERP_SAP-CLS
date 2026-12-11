import { test, expect } from '@playwright/test';
import { api, company, noOverflow, open, world } from './hse-helpers.js';
import { evidence } from './output.js';
import { menu } from './shell-helpers.js';

const path = '/hse/camp-setup';
test('Camp register in the HSE engineer shell', async ({ browser, request }, info) => {
  const c = await company(request, 'CR' + info.project.name[0].toUpperCase());
  const s = world(c, 'camp-' + info.project.name, [['he', 'HSEE'], ['hr', 'HRMGR']]);
  await api(request, c, 'HRMGR', s.u('hr'), 'post', '/hse/camps', { projectId: s.A, siteId: s.site, code: 'NORTH', name: 'North Camp' });
  const { page } = await open(browser, info, c, 'HSEE', s.u('he'), path);
  await expect(page.getByTestId('list-count')).toHaveText('(1)');
  await expect(page.getByTestId('list-hse.camps')).toContainText('North Camp');
  await noOverflow(page);
  await page.screenshot({ path: evidence('docs/erp/screenshots/hse-camp-setup') + '/' + info.project.name + '.png', fullPage: true });
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(1);
});

test('Filtered camp list restores its page and respects access', async ({ browser, request }, info) => {
  test.setTimeout(120_000);
  const c = await company(request, 'CL' + info.project.name[0].toUpperCase());
  const s = world(c, 'list-' + info.project.name, [['he', 'HSEE'], ['hr', 'HRMGR'], ['gd', 'GUARD']]);
  const { page } = await open(browser, info, c, 'HSEE', s.u('he'), path);
  const list = page.getByTestId('list-hse.camps');
  await expect(list.getByTestId('list-count')).toHaveText('(0)');
  for (let n = 1; n <= 26; n++) {
    await api(request, c, 'HRMGR', s.u('hr'), 'post', '/hse/camps', { projectId: s.A, siteId: s.site, code: 'C-' + String(n).padStart(2, '0'), name: 'Fixture camp ' + n });
  }
  const site = s.T + '-S1';
  await page.goto(path + '?filter[site]=' + site + '&sort=code&page=2');
  await expect(list.locator('.pager')).toContainText('2 of 2');
  await expect(list.getByTestId('list-count')).toHaveText('(26)');
  await expect(list.getByRole('link', { name: /C-26/ })).toBeVisible();
  await expect(page.getByTestId('hse-camp-new')).toHaveCount(0);
  await expect(list.getByTestId('export-menu')).toHaveCount(0);
  await list.getByRole('link', { name: /C-26/ }).click();
  await expect(page.getByTestId('hse-camp-setup')).toContainText('Fixture camp 26');
  await expect(page.getByTestId('hse-room-form')).toHaveCount(0);
  await expect(page.getByTestId('hse-asset-form')).toHaveCount(0);
  await page.goBack();
  await expect(list.locator('.pager')).toContainText('2 of 2');
  if (info.project.name === 'mobile') {
    await expect(list.getByTestId('list-card')).toContainText(site);
    await list.getByTestId('filter-sheet-open').click();
    await expect(list.getByTestId('filter-sheet-close')).toBeFocused();
    await page.keyboard.press('Escape');
  }
  if (info.project.name === 'desktop') {
    await list.getByTestId('views-menu').locator('summary').click();
    await list.getByLabel('View name').fill('Site camps');
    await list.getByRole('button', { name: 'Save view' }).click();
    await expect(list.getByTestId('list-notice')).toContainText('Site camps');
  }
  await page.goto(path + '?new=1');
  await expect(page.getByTestId('no-permission')).toBeVisible();
  const denied = (await open(browser, info, c, 'GUARD', s.u('gd'), path)).page;
  await expect(denied.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(denied)).locator('a[href="' + path + '"]')).toHaveCount(0);
  await api(request, c, 'SYSADM', 'flags', 'patch', '/core/feature-flags/ff.hse.p1907', { scope: { level: 'company', companyId: c }, enabled: false, reason: 'Check camp setup rollout' });
  await page.goto(path);
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(0);
});

test('Camp, room and asset saves recover after a lost response', async ({ browser, request }, info) => {
  test.setTimeout(120_000);
  const c = await company(request, 'CW' + info.project.name[0].toUpperCase());
  const s = world(c, 'write-' + info.project.name, [['hr', 'HRMGR'], ['ws', 'WSUP']]);
  const { page } = await open(browser, info, c, 'HRMGR', s.u('hr'), path);
  const options = '**/api/v1/hse/camps/options';
  await page.route(options, route => route.abort());
  await page.getByTestId('hse-camp-new').click();
  await expect(page.getByTestId('error-state')).toBeVisible();
  await page.unroute(options);
  await page.getByTestId('error-state').getByRole('button').click();
  const save = page.getByTestId('hse-camp-save');
  await expect(save).toBeDisabled();
  await page.getByTestId('hse-project').selectOption(String(s.A));
  await page.getByTestId('hse-site').selectOption(String(s.site));
  await page.getByTestId('hse-camp-code').fill('WEST');
  await page.getByTestId('hse-camp-name').fill('West camp');
  const retrySave = async (endpoint, button, status) => {
    const routePattern = '**/api/v1/hse/' + endpoint;
    await page.route(routePattern, async route => {
      if (route.request().method() === 'GET') return route.continue();
      expect((await route.fetch()).status()).toBe(status);
      await route.abort();
    });
    await button.click();
    await expect(page.getByTestId('hse-error')).toBeVisible();
    await page.unroute(routePattern);
    await button.click();
    await expect(page.getByTestId('hse-error')).toHaveCount(0);
  };
  await retrySave('camps', save, 201);
  await expect(page.getByTestId('hse-camp-setup')).toBeVisible();
  const detail = page.url();
  await page.getByTestId('hse-room-no').fill('101');
  await retrySave('camp-rooms', page.getByTestId('hse-room-save'), 201);
  const room = page.getByTestId('hse-room-row');
  await expect(room).toHaveCount(1);
  await retrySave('camp-rooms/*', room.getByRole('button', { name: 'Take out of use' }), 200);
  await expect(room).toContainText('MAINTENANCE');
  await room.getByRole('button', { name: 'Put back in use' }).click();
  await expect(room).toContainText('ACTIVE');
  await page.getByTestId('hse-asset-name').fill('Steel cots');
  await retrySave('camp-assets', page.getByTestId('hse-asset-save'), 201);
  await expect(page.getByTestId('hse-asset-table').locator('tbody tr')).toHaveCount(1);
  const assets = '**/api/v1/hse/camps/*/assets';
  await page.route(assets, route => route.abort());
  await page.reload();
  await expect(page.getByTestId('error-state')).toBeVisible();
  await expect(page.getByText('No assets recorded yet.')).toHaveCount(0);
  await page.unroute(assets);
  await page.getByTestId('error-state').getByRole('button').click();
  await expect(page.getByTestId('hse-asset-table')).toContainText('Steel cots');
  const supervisor = (await open(browser, info, c, 'WSUP', s.u('ws'), detail)).page;
  await expect(supervisor.getByTestId('hse-asset-form')).toBeVisible();
  await expect(supervisor.getByTestId('hse-room-form')).toHaveCount(0);
  await noOverflow(page);
});
