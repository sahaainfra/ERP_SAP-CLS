import { expect, test } from '@playwright/test';
import { api, company, noOverflow, open, world } from './hse-helpers.js';
import { menu } from './shell-helpers.js';

test('A site supervisor filters the board and recovers both reads', async ({ browser, request }, info) => {
  const path = '/hse/permit-board';
  const c = await company(request, 'B552' + info.project.name[0].toUpperCase());
  const s = world(c, 'board', [['cs', 'CSUP']]);
  const { page } = await open(browser, info, c, 'CSUP', s.u('cs'), path);
  const site = page.getByRole('combobox', { name: 'Site', exact: true });
  await expect(site).toHaveValue('');
  await expect(site.locator('option:checked')).toHaveText('All sites');
  const options = '**/api/v1/hse/permits/board/sites';
  await page.route(options, route => route.abort());
  await page.reload();
  await expect(page.getByTestId('error-state')).toBeVisible();
  await expect(site).toBeDisabled();
  await page.unroute(options);
  await page.getByTestId('error-state').getByRole('button').click();
  await expect(site).toBeEnabled();
  const filtered = '**/api/v1/hse/permits/board?siteId=' + s.site;
  await page.route(filtered, route => route.abort());
  await site.selectOption(String(s.site));
  await expect(page.getByTestId('error-state')).toBeVisible();
  await expect(site).toHaveValue(String(s.site));
  await expect(page.getByTestId('hse-board-totals')).toHaveCount(0);
  await page.unroute(filtered);
  await page.getByTestId('error-state').getByRole('button').click();
  await expect(page.getByTestId('hse-board-empty')).toBeVisible();
  await expect(page.getByTestId('hse-board-totals')).toContainText('0 active');
  await site.focus();
  await expect(site).toBeFocused();
  expect((await site.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await noOverflow(page);
  const link = 'a[href="' + path + '"]';
  await expect((await menu(page)).locator(link)).toHaveCount(1);
  const denied = (await open(browser, info, c, 'PRM', 'restricted', path)).page;
  await expect(denied.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(denied)).locator(link)).toHaveCount(0);
  await api(request, c, 'SYSADM', 'admin', 'patch', '/core/feature-flags/ff.hse.p1902', {
    scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify board rollout',
  });
  await page.goto(path);
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator(link)).toHaveCount(0);
});

test('HSEE sees each board state in order with its record link and warning', async ({ browser, request }, info) => {
  const c = await company(request, 'ST552' + info.project.name[0].toUpperCase());
  const { page } = await open(browser, info, c, 'HSEE', 'board-viewer', '/hse/permit-board');
  const groups = [
    ['active', 'ACTIVE', 'Active'],
    ['onHold', 'ON_HOLD', 'On hold'],
    ['suspended', 'SUSPENDED', 'Suspended'],
    ['expired', 'EXPIRED', 'Expired, not closed'],
    ['waiting', 'PENDING', 'Waiting for a decision'],
  ];
  const board = { totals: { active: 1, onHold: 1, suspended: 1, expired: 1, waiting: 1, expiringSoon: 1 } };
  for (const [index, [group, permitStatus]] of groups.entries()) {
    board[group] = [{
      id: index + 1, docNo: 'PTW/552/' + index, title: 'Inspection of temporary platform', location: 'West elevation',
      type: 'Work at height', permitStatus, riskClass: 'HIGH', validFrom: '2026-09-10T09:00', validTo: '2026-09-10T14:00',
      workerCount: 2, supervisor: 'Shift supervisor', minutesLeft: group === 'active' ? 45 : null,
      suspendedReason: group === 'suspended' ? 'Unsafe reading' : null,
    }];
  }
  await page.route('**/api/v1/hse/permits/board', route => route.fulfill({ json: { data: board } }));
  await page.reload();
  const section = page.getByTestId('hse-permit-board');
  await expect(section.getByRole('heading', { level: 2 })).toHaveText(groups.map(([, , name]) => name + ' (1)'));
  const cards = section.getByTestId('hse-board-card');
  await expect(cards).toHaveCount(5);
  await expect(cards.nth(2)).toContainText('Unsafe reading');
  for (let i = 0; i < groups.length; i++) {
    const card = cards.nth(i);
    await expect(card).toContainText('High risk');
    const link = card.getByRole('link');
    await expect(link).toHaveAttribute('href', '/hse/permits?id=' + (i + 1));
    const box = await link.boundingBox();
    expect(Math.min(box.height, box.width)).toBeGreaterThanOrEqual(44);
  }
  await noOverflow(page);
});
