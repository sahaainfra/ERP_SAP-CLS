import { test, expect } from '@playwright/test';
import { api, company, db, fill, noOverflow, open, world } from './hse-helpers.js';
import { evidence } from './output.js';
import { menu } from './shell-helpers.js';

const path = '/hse/camp-inspections';
async function fixture(request, info, prefix) {
  const c = await company(request, prefix + info.project.name[0].toUpperCase());
  const s = world(c, prefix + info.project.name, [['hr', 'HRMGR'], ['he', 'HSEE'], ['ws', 'WSUP'], ['gd', 'GUARD']]);
  const camp = await api(request, c, 'HRMGR', s.u('hr'), 'post', '/hse/camps',
    { projectId: s.A, siteId: s.site, code: 'NORTH', name: 'North camp' });
  return { c, s, camp };
}

test('HSE engineer sees the latest welfare result and register', async ({ browser, request }, info) => {
  const { c, s, camp } = await fixture(request, info, 'WI');
  await api(request, c, 'HSEE', s.u('he'), 'post', '/hse/camp-inspections',
    { campId: camp.id, area: 'WATER', result: 'PASS', findings: 'Water supply inspected' });
  const { page } = await open(browser, info, c, 'HSEE', s.u('he'), path);
  await expect(page.getByTestId('hse-ci-row')).toContainText('1/9');
  await expect(page.getByTestId('list-count')).toHaveText('(1)');
  await noOverflow(page);
  await page.screenshot({ path: evidence('docs/erp/screenshots/hse-camp-inspections') + '/' + info.project.name + '.png', fullPage: true });
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(1);
});

test('Retry a failed inspection response once and respect route permissions', async ({ browser, request }, info) => {
  test.setTimeout(120_000);
  const { c, s, camp } = await fixture(request, info, 'WR');
  const { page } = await open(browser, info, c, 'HSEE', s.u('he'), path);
  const compliance = '**/api/v1/hse/camp-inspections/compliance';
  await page.route(compliance, route => route.abort());
  await page.reload();
  const error = page.getByTestId('error-state');
  await expect(error).toBeVisible();
  await page.unroute(compliance);
  await error.getByRole('button').click();
  const field = id => page.getByTestId('hse-ci-' + id);
  await expect(page.getByTestId('list-count')).toHaveText('(0)');
  await field('camp').selectOption(String(camp.id));
  await field('result').selectOption('FAIL');
  await field('findings').fill('Drinking water pump failed');
  expect((await field('save').boundingBox()).height).toBeGreaterThanOrEqual(44);
  const endpoint = '**/api/v1/hse/camp-inspections';
  await page.route(endpoint, async route => {
    if (route.request().method() !== 'POST') return route.continue();
    expect((await route.fetch()).status()).toBe(201);
    await route.abort();
  });
  await field('save').click();
  await expect(page.getByTestId('hse-error')).toBeVisible();
  await expect(field('findings')).toHaveValue('Drinking water pump failed');
  await page.unroute(endpoint);
  await field('save').click();
  await expect(page.getByTestId('hse-note')).toBeVisible();
  await expect(page.getByTestId('list-count')).toHaveText('(1)');
  const inspections = await api(request, c, 'HSEE', s.u('he'), 'get', '/hse/camp-inspections');
  expect(inspections).toHaveLength(1);
  expect(inspections[0].observationId).toBeTruthy();
  const viewer = (await open(browser, info, c, 'WSUP', s.u('ws'), path)).page;
  await expect(viewer.getByTestId('list-count')).toHaveText('(1)');
  await expect(viewer.getByTestId('hse-ci-form')).toHaveCount(0);
  const denied = (await open(browser, info, c, 'GUARD', s.u('gd'), path)).page;
  await expect(denied.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(denied)).locator('a[href="' + path + '"]')).toHaveCount(0);
  await api(request, c, 'SYSADM', 'flags', 'patch', '/core/feature-flags/ff.hse.p1907', { scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify welfare rollout' });
  await page.goto(path);
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(0);
});

test('Register restores search, result filter, sort and page after Back', async ({ browser, request }, info) => {
  const { c, s, camp } = await fixture(request, info, 'WL');
  const d = db();
  try {
    for (let n = 1; n <= 27; n++) {
      fill(d, 'camp_inspections', { company_id: c, camp_id: camp.id, area: 'WATER', inspected_on: '2025-01-' + String(n).padStart(2, '0'),
        result: n === 27 ? 'FAIL' : 'PASS', inspected_by: 'Inspector ' + n, findings: 'Water check' });
    }
  } finally { d.close(); }
  const { page } = await open(browser, info, c, 'HSEE', s.u('he'), path + '?q=Water&filter[result]=PASS&sort=date&page=2');
  const list = page.getByTestId('list-hse.camp_inspections');
  await expect(list.getByTestId('list-count')).toHaveText('(26)');
  await expect(list.locator('.pager')).toContainText('2 of 2');
  await page.goto('/hse/camp');
  await page.goBack();
  await expect(list.locator('.pager')).toContainText('2 of 2');
  await expect(list.getByTestId('export-menu')).toHaveCount(0);
  if (info.project.name === 'desktop') {
    await list.getByTestId('views-menu').locator('summary').click();
    await list.getByLabel('View name').fill('Passing water checks');
    await list.getByRole('button', { name: 'Save view' }).click();
    await expect(list.getByTestId('list-notice')).toContainText('Passing water checks');
  }
  if (info.project.name === 'mobile') {
    await list.getByTestId('filter-sheet-open').click();
    await expect(list.getByTestId('filter-sheet-close')).toBeFocused();
    await page.keyboard.press('Escape');
  }
  await noOverflow(page);
});
