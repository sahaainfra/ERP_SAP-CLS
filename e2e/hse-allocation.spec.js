import { test, expect } from '@playwright/test';
import { api, company, db, fill, noOverflow, open, worker, world } from './hse-helpers.js';
import { evidence } from './output.js';
import { menu } from './shell-helpers.js';

const path = '/hse/camp-allocation';
async function fixture(request, info, prefix) {
  const c = await company(request, prefix + info.project.name[0].toUpperCase());
  const s = world(c, prefix + info.project.name, [['hr', 'HRMGR'], ['ws', 'WSUP'], ['he', 'HSEE'], ['gd', 'GUARD']]);
  const make = (endpoint, body) => api(request, c, 'HRMGR', s.u('hr'), 'post', '/hse/' + endpoint, body);
  const camp = await make('camps', { projectId: s.A, siteId: s.site, code: 'NORTH', name: 'North camp' });
  const setup = await make('camp-rooms', { campId: camp.id, block: 'A', roomNo: '101', beds: 2 });
  return { c, s, camp, room: setup.rooms[0], make };
}
test('Supervisor opens the two-bed camp board', async ({ browser, request }, info) => {
  const { c, s, camp } = await fixture(request, info, 'BA');
  const { page } = await open(browser, info, c, 'WSUP', s.u('ws'), path);
  await page.getByTestId('hse-al-camp').selectOption(String(camp.id));
  await expect(page.getByTestId('hse-al-bed')).toHaveCount(2);
  await expect(page.getByTestId('list-count')).toHaveText('(0)');
  await noOverflow(page);
  await page.screenshot({ path: evidence('docs/erp/screenshots/hse-allocation') + '/' + info.project.name + '.png', fullPage: true });
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(1);
});

test('Recover bed assignment and movements and enforce read-only access', async ({ browser, request }, info) => {
  test.setTimeout(120_000);
  const { c, s, camp, make } = await fixture(request, info, 'BW');
  const person = worker(c, 'Fixture Resident', 'BED-' + info.project.name);
  const { page } = await open(browser, info, c, 'WSUP', s.u('ws'), path);
  const field = id => page.getByTestId('hse-al-' + id);
  const boardUrl = '**/api/v1/hse/allocations/board?*';
  await page.route(boardUrl, route => route.abort());
  await field('camp').selectOption(String(camp.id));
  await expect(page.getByTestId('error-state')).toBeVisible();
  await page.unroute(boardUrl);
  await page.getByTestId('error-state').getByRole('button').click();
  const free = field('free').first();
  expect((await free.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await free.focus();
  await page.keyboard.press('Enter');
  await expect(field('badge')).toBeFocused();
  await field('badge').fill('invalid badge');
  await field('give').click();
  await expect(page.getByTestId('hse-error')).toContainText('No worker');
  await field('badge').fill(person.badge);
  async function lostThenRetry(endpoint, button, status) {
    const pattern = '**/api/v1/hse/' + endpoint;
    const lose = async route => {
      if (route.request().method() !== 'POST') return route.continue();
      expect((await route.fetch()).status()).toBe(status);
      await route.abort();
    };
    await page.route(pattern, lose);
    const failed = page.waitForEvent('requestfailed', req => req.method() === 'POST');
    await button.click();
    await failed;
    await expect(page.getByTestId('hse-error')).toBeVisible();
    await page.unroute(pattern, lose);
    await button.click();
    await expect(page.getByTestId('hse-note')).toBeVisible();
  }
  await lostThenRetry('allocations', field('give'), 201);
  await expect(page.getByTestId('list-count')).toHaveText('(1)');
  await expect(page.getByTestId('list-hse.allocations')).toContainText('Fixture Resident');
  const viewer = (await open(browser, info, c, 'HSEE', s.u('he'), path + '?campId=' + camp.id)).page;
  await expect(viewer.getByTestId('hse-al-board')).toContainText('Fixture Resident');
  await expect(viewer.getByTestId('hse-al-free')).toHaveCount(0);
  await expect(viewer.getByTestId('hse-al-checkin')).toHaveCount(0);
  await lostThenRetry('allocations/*/check-in', field('checkin'), 200);
  await lostThenRetry('allocations/*/check-out', field('checkout'), 200);
  await expect(field('free')).toHaveCount(2);
  await free.click();
  await field('badge').fill(person.badge);
  await field('give').click();
  const cancel = field('board').getByRole('button', { name: 'Cancel' });
  page.once('dialog', dialog => dialog.accept('Worker moved to another camp'));
  await cancel.click();
  await expect(field('free')).toHaveCount(2);
  const history = await api(request, c, 'WSUP', s.u('ws'), 'get', '/hse/allocations');
  expect(history.map(row => row.state).sort()).toEqual(['CANCELLED', 'CHECKED_OUT']);
  const empty = await make('camps', { projectId: s.A, siteId: s.site, code: 'EMPTY', name: 'Empty camp' });
  await page.reload();
  await field('camp').selectOption(String(empty.id));
  await expect(field('board')).toContainText('This camp has no rooms.');
  const denied = (await open(browser, info, c, 'GUARD', s.u('gd'), path)).page;
  await expect(denied.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(denied)).locator('a[href="' + path + '"]')).toHaveCount(0);
  await api(request, c, 'SYSADM', 'flags', 'patch', '/core/feature-flags/ff.hse.p1907', { scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify bed allocation rollout' });
  await page.goto(path);
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(0);
});

test('Resident register restores its sorted page, filters and board selection', async ({ browser, request }, info) => {
  const { c, s, camp, room } = await fixture(request, info, 'BL');
  const database = db();
  try {
    for (let n = 1; n <= 26; n++) {
      fill(database, 'camp_allocations', { company_id: c, doc_no: 'BED-' + String(n).padStart(2, '0'), camp_id: camp.id,
        room_id: room.id, bed_no: 1, person_type: 'WORKER', person_id: n, person_code: 'W' + n,
        person_name: 'Resident ' + n, from_date: '2025-01-01', alloc_status: 'CHECKED_OUT' });
    }
  } finally { database.close(); }
  const { page } = await open(browser, info, c, 'WSUP', s.u('ws'), path + '?filter[state]=CHECKED_OUT&sort=docNo&page=2&campId=' + camp.id);
  const list = page.getByTestId('list-hse.allocations');
  await expect(list.getByTestId('list-count')).toHaveText('(26)');
  await expect(list.locator('.pager')).toContainText('2 of 2');
  await expect(list).toContainText('Resident 26');
  await page.goto('/hse/camp');
  await page.goBack();
  await expect(list).toContainText('BED-26');
  await expect(page.getByTestId('hse-al-camp')).toHaveValue(String(camp.id));
  await expect(list.getByTestId('export-menu')).toHaveCount(0);
  if (info.project.name === 'desktop') {
    await list.getByTestId('views-menu').locator('summary').click();
    await list.getByLabel('View name').fill('Previous residents');
    await list.getByRole('button', { name: 'Save view' }).click();
    await expect(list.getByTestId('list-notice')).toContainText('Previous residents');
  }
  if (info.project.name === 'mobile') {
    await list.getByTestId('filter-sheet-open').click();
    await expect(list.getByTestId('filter-sheet-close')).toBeFocused();
    await page.keyboard.press('Escape');
  }
  await noOverflow(page);
});
