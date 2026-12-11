import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { api, company, iso, noOverflow, open, world } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

test.describe.configure({ timeout: 90_000 });

const mess = '/hse/camp-mess';
const posts = '/hse/security-posts';
const plants = '/rmc/plants';
async function fixture(request) {
  const tag = 'reg' + Date.now().toString(36).slice(-6);
  const c = await company(request, tag.toUpperCase());
  const s = world(c, tag, [['he', 'HSEE'], ['ss', 'SECSUP'], ['ws', 'WSUP'], ['qe', 'QCE'], ['pl', 'PLANTMGR']]);
  const site = { projectId: s.A, siteId: s.site };
  const camp = await api(request, c, 'HRMGR', s.u('hr'), 'post', '/hse/camps', { ...site, code: 'CAMP', name: 'River camp' });
  await api(request, c, 'WSUP', s.u('ws'), 'post', '/hse/camp-meals', { campId: camp.id, mealDate: iso(0), meal: 'LUNCH', plannedCount: 8, servedCount: 7 });
  await api(request, c, 'SECMGR', s.u('mgr'), 'post', posts, { ...site, code: 'NORTH', name: 'North gate', requiredGuards: 3 });
  const plant = await api(request, c, 'PLANTMGR', s.u('pl'), 'post', plants, { ...site, code: 'BATCH', name: 'River plant', capacityM3h: 60.5 });
  return { c, s, camp, plant };
}

test('P581 to P583 show the scoped registers', async ({ browser, request }, info) => {
  const { c, s } = await fixture(request);
  for (const [task, path, role, user, label] of [
    ['p581', mess, 'HSEE', 'he', 'River camp'], ['p582', posts, 'SECSUP', 'ss', 'North gate'], ['p583', plants, 'QCE', 'qe', 'River plant'],
  ]) {
    const { page, context } = await open(browser, info, c, role, s.u(user), path);
    await expect(page.locator('main')).toContainText(label);
    await noOverflow(page);
    await page.screenshot({ path: evidence('docs/erp/screenshots/' + task) + '/' + info.project.name + '.png', fullPage: true });
    await expect((await menu(page)).locator('a[href="' + path + '"]')).toHaveCount(1);
    await context.close();
  }
});

test('read and edit roles see the available register actions', async ({ browser, request }, info) => {
  const { c, s } = await fixture(request);
  const he = await open(browser, info, c, 'HSEE', s.u('he'), mess);
  await expect(he.page.getByTestId('hse-mess-table')).toContainText('River camp');
  await expect(he.page.getByTestId('hse-meal-form')).toHaveCount(0);
  await he.page.getByTestId('hse-mess-period').fill('2000-01');
  await expect(he.page).toHaveURL(/period=2000-01/);
  await he.page.reload();
  await expect(he.page.getByTestId('hse-mess-period')).toHaveValue('2000-01');
  await expect(he.page.getByTestId('hse-mess-row')).toHaveCount(0);
  await he.context.close();

  const ss = await open(browser, info, c, 'SECSUP', s.u('ss'), posts);
  await expect(ss.page.locator('main')).toContainText('North gate');
  await expect(ss.page.getByTestId('hse-post-form')).toHaveCount(0);
  await ss.page.getByLabel(/^Actions for /).first().click();
  await ss.page.getByRole('menuitem', { name: /checkpoint/i })
    .or(ss.page.getByRole('button', { name: /checkpoint/i })).click();
  await ss.page.getByTestId('hse-cp-code').fill('N1');
  await ss.page.getByTestId('hse-cp-name').fill('North entry');
  await ss.page.getByTestId('hse-cp-save').click();
  await expect(ss.page.getByTestId('hse-cp-made')).toContainText('CP:');
  await ss.context.close();

  const qe = await open(browser, info, c, 'QCE', s.u('qe'), plants + '?q=River');
  await expect(qe.page.locator('main')).toContainText('River plant');
  await expect(qe.page.getByTestId('rmc-plant-new')).toHaveCount(0);
  await qe.page.goto(plants + '?new=1');
  await expect(qe.page.getByTestId('no-permission')).toBeVisible();
  await qe.context.close();
});

test('register access follows company rollout and the active role', async ({ browser, request }, info) => {
  const { c, s } = await fixture(request);
  for (const [path, flag, role, user] of [
    [mess, 'ff.hse.p1907', 'HSEE', 'he'],
    [posts, 'ff.hse.p1906', 'SECSUP', 'ss'],
    [plants, 'ff.rmc.p2001', 'QCE', 'qe'],
  ]) {
    const deniedRole = path === posts ? 'QCE' : 'GUARD';
    const denied = await open(browser, info, c, deniedRole, s.u('denied'), path);
    await expect(denied.page.getByTestId('no-permission')).toBeVisible();
    await expect((await menu(denied.page)).locator('a[href="' + path + '"]')).toHaveCount(0);
    await denied.context.close();
    await api(request, c, 'SYSADM', 'flags', 'patch', '/core/feature-flags/' + flag, {
      scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify register rollout',
    });
    const off = await open(browser, info, c, role, s.u(user), path);
    await expect(off.page.getByTestId('flag-off')).toBeVisible();
    await expect((await menu(off.page)).locator('a[href="' + path + '"]')).toHaveCount(0);
    await off.context.close();
  }
});

test('plant outputs follow the filter and Back restores the list', async ({ browser, request }, info) => {
  const { c, s, plant } = await fixture(request);
  const { page, context } = await open(browser, info, c, 'PLANTMGR', s.u('pl'), plants + '?q=River');
  const list = page.getByTestId('list-rmc.plants');
  await expect(list.getByTestId('list-count')).toHaveText('(1)');
  const exportMenu = list.getByTestId('export-menu');
  await exportMenu.locator('summary').click();
  for (const format of ['CSV', 'XLSX', 'PDF']) {
    const download = page.waitForEvent('download');
    await exportMenu.getByRole('button', { name: format, exact: true }).click();
    const file = await download;
    const bytes = await readFile(await file.path());
    if (format === 'CSV') expect(bytes.toString('utf8')).toContain('River plant');
    else expect(bytes.subarray(0, format === 'PDF' ? 5 : 2).toString()).toBe(format === 'PDF' ? '%PDF-' : 'PK');
    await expect(list.getByTestId('list-notice')).toContainText('1 rows');
  }
  await exportMenu.locator('summary').click();
  await list.locator('a[href*="id=' + plant.id + '"]').first().click();
  await expect(page).toHaveURL(/id=/);
  const pdf = page.waitForEvent('download');
  await page.getByTestId('rmc-print').click();
  expect((await pdf).suggestedFilename()).toMatch(/\.pdf$/i);
  await page.goBack();
  await expect(page).toHaveURL(/q=River/);
  await expect(list.getByTestId('list-count')).toHaveText('(1)');
  if (info.project.name === 'mobile') {
    await list.getByTestId('filter-sheet-open').click();
    await expect(list.getByTestId('filter-sheet-close')).toBeFocused();
    await page.keyboard.press('Escape');
  }
  if (info.project.name === 'desktop') {
    await list.getByTestId('views-menu').locator('summary').click();
    await list.getByLabel('View name').fill('River plants');
    await list.getByRole('button', { name: 'Save view' }).click();
    await expect(list.getByTestId('list-notice')).toContainText('River plants');
  }
  await noOverflow(page);
  await context.close();
});

test('meal entry survives a lost acknowledgement', async ({ browser, request }, info) => {
  const { c, s, camp } = await fixture(request);
  const { page, context } = await open(browser, info, c, 'WSUP', s.u('ws'), mess);
  await page.getByTestId('hse-meal-camp').selectOption(String(camp.id));
  await page.getByTestId('hse-meal-kind').selectOption('DINNER');
  await page.getByTestId('hse-meal-planned').fill('12');
  await page.getByTestId('hse-meal-served').fill('11');
  const endpoint = '**/api/v1/hse/camp-meals';
  let key;
  await page.route(endpoint, async route => {
    key = route.request().headers()['idempotency-key'];
    expect((await route.fetch()).ok()).toBeTruthy();
    await route.abort();
  });
  const save = page.getByTestId('hse-meal-save');
  expect((await save.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await save.click();
  await expect(page.getByTestId('hse-error')).toBeVisible();
  await page.unroute(endpoint);
  const retry = page.waitForRequest(req => req.url().endsWith('/camp-meals') && req.method() === 'POST');
  await save.click();
  expect((await retry).headers()['idempotency-key']).toBe(key);
  await expect(page.getByTestId('hse-note')).toBeVisible();
  await expect(page.getByTestId('hse-mess-row')).toContainText('18');
  await context.close();
});
