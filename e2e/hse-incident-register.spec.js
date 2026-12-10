import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { api, company, db, noOverflow, open, world } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

const path = '/hse/incidents';
test('Incident register filters, records and downloads follow the viewer', async ({ browser, request }, info) => {
  test.setTimeout(100_000);
  const c = await company(request, 'R556' + info.project.name[0].toUpperCase());
  const s = world(c, 'incident-' + info.project.name, [['he', 'HSEE'], ['cs', 'CSUP']]);
  const records = [];
  for (const description of ['Platform inspection near miss', 'Walkway inspection near miss']) {
    records.push(await api(request, c, 'CSUP', s.u('cs'), 'post', path, {
      projectId: s.A, siteId: s.site, incidentType: 'NEAR_MISS', description, occurredAt: '2026-05-20T09:00',
    }));
  }
  const { page } = await open(browser, info, c, 'HSEE', s.u('he'), path);
  const list = page.getByTestId('list-hse.incidents');
  await expect(list.getByTestId('list-count')).toHaveText('(2)');
  await expect(list.getByRole('link', { name: new RegExp(records[0].docNo) }).first()).toBeVisible();
  await noOverflow(page);
  await page.screenshot({ path: evidence('docs/erp/screenshots/p556/' + info.project.name + '.png'), fullPage: true });
  const search = list.getByRole('searchbox');
  await search.fill('missing fixture');
  await expect(list.getByTestId('list-count')).toHaveText('(0)');
  await search.fill('Platform inspection');
  await expect(list.getByTestId('list-count')).toHaveText('(1)');
  if (info.project.name === 'mobile') {
    await list.getByTestId('filter-sheet-open').click();
    await expect(list.getByTestId('filter-sheet-close')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(list.getByTestId('filter-sheet-open')).toBeFocused();
  }
  const csvButton = page.getByTestId('hse-incident-export');
  expect((await csvButton.boundingBox()).height).toBeGreaterThanOrEqual(44);
  const csvRoute = '**/api/v1/hse/incidents/export?*';
  await page.route(csvRoute, route => route.abort('internetdisconnected'));
  await csvButton.click();
  await expect(page.getByRole('alert').filter({ hasText: /export|download/i })).toBeVisible();
  await page.unroute(csvRoute);
  const [csv] = await Promise.all([page.waitForEvent('download'), csvButton.click()]);
  expect(csv.suggestedFilename()).toBe('incidents.csv');
  const content = await readFile(await csv.path(), 'utf8');
  expect(content).toContain(records[0].docNo);
  expect(content).not.toContain(records[1].docNo);
  const exports = list.getByTestId('export-menu');
  await exports.locator('summary').click();
  await noOverflow(page);
  for (const [format, signature] of [['XLSX', 'PK'], ['PDF', '%PDF-']]) {
    const [file] = await Promise.all([page.waitForEvent('download'), exports.getByRole('button', { name: format, exact: true }).click()]);
    expect((await readFile(await file.path())).subarray(0, signature.length).toString()).toBe(signature);
  }
  await exports.locator('summary').click();
  const row = list.locator('a[href="' + path + '?id=' + records[0].id + '"]').first();
  await row.click();
  await expect(page.getByTestId('hse-incident-object')).toHaveAttribute('data-status', 'DRAFT');
  const [print] = await Promise.all([page.waitForEvent('download'), page.getByTestId('hse-print').click()]);
  expect((await readFile(await print.path())).subarray(0, 5).toString()).toBe('%PDF-');
  await page.goBack();
  await expect(search).toHaveValue('Platform inspection');
  await expect(row).toBeVisible();
  if (info.project.name === 'desktop') {
    await list.getByTestId('views-menu').locator('summary').click();
    await list.getByLabel('View name').fill('Platform inspections');
    await list.getByRole('button', { name: 'Save view' }).click();
    await expect(list.getByTestId('list-notice')).toContainText('Platform inspections');
  }
  const navLink = 'a[href="' + path + '"]';
  await expect((await menu(page)).locator(navLink)).toHaveCount(1);
  const supervisor = (await open(browser, info, c, 'CSUP', s.u('cs'), path)).page;
  await expect(supervisor.getByTestId('list-count')).toHaveText('(2)');
  await expect(supervisor.getByTestId('hse-incident-new')).toBeVisible();
  await expect(supervisor.getByTestId('export-menu')).toHaveCount(0);
  await expect(supervisor.getByTestId('hse-incident-export')).toHaveCount(0);
  const denied = (await open(browser, info, c, 'STOREMGR', 'restricted', path)).page;
  await expect(denied.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(denied)).locator(navLink)).toHaveCount(0);
  await api(request, c, 'SYSADM', 'admin', 'patch', '/core/feature-flags/ff.hse.p1903', {
    scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify register rollout',
  });
  await page.goto(path);
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator(navLink)).toHaveCount(0);
});

test('A selected incident stays inside the filtered export', async ({ browser, request }, info) => {
  const c = await company(request, 'S556' + info.project.name[0].toUpperCase());
  const s = world(c, 'paged-' + info.project.name, [['he', 'HSEE']]);
  const database = db();
  try {
    const put = database.prepare(`INSERT INTO hse_incidents
      (company_id, org_project_id, org_site_id, doc_no, description, incident_type, classification, severity, occurred_at, reported_by)
      VALUES (?, ?, ?, ?, 'Walkway repair', 'INJURY', 'FIRST_AID', 'LOW', '2026-05-20T09:00', 'reporter')`);
    for (let i = 1; i <= 27; i++) put.run(c, s.A, s.site, 'INC-' + String(i).padStart(2, '0'));
  } finally {
    database.close();
  }
  const query = '?q=Walkway&sort=docNo&page=2&filter[status]=DRAFT';
  const { page } = await open(browser, info, c, 'HSEE', s.u('he'), path + query);
  const list = page.getByTestId('list-hse.incidents');
  await expect(list.getByTestId('list-count')).toHaveText('(27)');
  await expect(list.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  await expect(list.getByRole('link', { name: /INC-26/ })).toBeVisible();
  await expect(list.getByRole('link', { name: /INC-25/ })).toHaveCount(0);
  await list.getByRole('checkbox', { name: 'Select INC-27', exact: true }).check();
  const [csv] = await Promise.all([page.waitForEvent('download'), list.getByTestId('export-selected-csv').click()]);
  const data = await readFile(await csv.path(), 'utf8');
  expect(data.trim().split(/\r?\n/)).toHaveLength(2);
  expect(data).toContain('INC-27');
  await list.getByRole('link', { name: /INC-26/ }).click();
  await expect(page.getByTestId('hse-incident-object')).toBeVisible();
  await page.goBack();
  await expect(list.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  await expect(list.getByRole('link', { name: /INC-26/ })).toBeVisible();
  await expect(list.getByRole('searchbox')).toHaveValue('Walkway');
  const restored = new URL(page.url()).searchParams;
  expect([restored.get('page'), restored.get('sort'), restored.get('filter[status]')]).toEqual(['2', 'docNo', 'DRAFT']);
});
