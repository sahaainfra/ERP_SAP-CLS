import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { api, company, db, noOverflow, open, worker, world } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

const path = '/hse/contractor-scores';
test('Monthly contractor scores and the CSV agree', async ({ browser, request }, info) => {
  const c = await company(request, 'C564' + info.project.name[0].toUpperCase());
  const s = world(c, 'scores-' + info.project.name, [['he', 'HSEE'], ['cs', 'CSUP'], ['cm', 'CM']]);
  const a = worker(c, 'Fixture worker A', 'STEEL');
  worker(c, 'Fixture worker B', 'CIVIL');
  const d = db();
  try {
    const partner = d.prepare('SELECT contractor_id FROM lab_workers WHERE id = ?').get(a.id).contractor_id;
    d.prepare("INSERT INTO hse_observations (company_id, doc_no, org_project_id, org_site_id, obs_type, severity, description, responsible_type, responsible_id, observed_by, created_at) VALUES (?, 'OBS-564', ?, ?, 'UNSAFE_ACT', 'HIGH', 'Synthetic finding', 'SUBCONTRACTOR', ?, 'fixture', '2026-11-15T08:00:00Z')").run(c, s.A, s.site, partner);
  } finally { d.close(); }
  const { page } = await open(browser, info, c, 'HSEE', s.u('he'), path);
  const month = page.getByTestId('hse-cs-period');
  await month.fill('2026-11');
  const table = page.getByTestId('hse-cs-table');
  await expect(table.getByRole('row').filter({ hasText: 'Contractor STEEL' })).toContainText('65');
  await noOverflow(page);
  await page.screenshot({ path: evidence('docs/erp/screenshots/p564/' + info.project.name + '.png'), fullPage: true });
  const cards = page.getByTestId('hse-cs-cards');
  const steel = cards.getByRole('meter', { name: /Contractor STEEL/ });
  await expect(steel).toHaveAttribute('value', '65');
  await expect(cards.getByRole('meter', { name: /Contractor CIVIL/ })).toHaveAttribute('value', '70');
  await expect(page.getByText('Induction and PPE validity as of 30 Nov 2026')).toBeVisible();
  await expect(table.getByTestId('hse-cs-row').first().getByRole('cell')).toHaveText(
    ['Contractor STEEL', '1', '0%', '100%', '1', '0', '₹ 0', '65 (C)']);
  const download = page.getByTestId('hse-cs-export');
  expect((await download.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await download.focus();
  await expect(download).toBeFocused();
  const exportPath = '**/api/v1/hse/contractor-scores/export?period=2026-11';
  await page.route(exportPath, route => route.abort());
  await download.click();
  await expect(page.getByRole('alert')).toContainText(/export|download/i);
  await page.unroute(exportPath);
  const [file] = await Promise.all([page.waitForEvent('download'), download.click()]);
  expect(file.suggestedFilename()).toBe('contractor-safety-2026-11.csv');
  const csv = await readFile(await file.path(), 'utf8');
  expect(csv.trimEnd().split(/\r?\n/)).toEqual([
    '\uFEFFContractor,Workers,Induction %,PPE %,Violations,Incidents,Penalties,Score,Band',
    'Contractor STEEL,1,0,100,1,0,0,65,C', 'Contractor CIVIL,1,0,100,0,0,0,70,B',
  ]);
  const october = '**/api/v1/hse/contractor-scores?period=2026-10';
  await page.route(october, route => route.fulfill({ status: 400, json: { error: { message: 'Temporary fixture error' } } }));
  await month.fill('2026-10');
  await expect(page.getByTestId('error-state')).toBeVisible();
  await expect(month).toHaveValue('2026-10');
  await expect(download).toHaveCount(0);
  await page.unroute(october);
  await page.getByTestId('error-state').getByRole('button').click();
  await expect(steel).toHaveAttribute('value', '70');
  await expect(table.getByRole('row').filter({ hasText: 'Contractor STEEL' }).getByRole('cell')).toHaveText(
    ['Contractor STEEL', '1', '0%', '100%', '0', '0', '₹ 0', '70 (B)']);
  await noOverflow(page);
  const href = 'a[href="' + path + '"]';
  await expect((await menu(page)).locator(href)).toHaveCount(1);
  const viewer = (await open(browser, info, c, 'CM', s.u('cm'), path)).page;
  await expect(viewer.getByTestId('hse-cs-row')).toHaveCount(2);
  await expect(viewer.getByTestId('hse-cs-export')).toHaveCount(0);
  const denied = (await open(browser, info, c, 'CSUP', s.u('cs'), path)).page;
  await expect(denied.getByTestId('no-permission')).toBeVisible();
  await expect((await menu(denied)).locator(href)).toHaveCount(0);
  await api(request, c, 'SYSADM', 'admin', 'patch', '/core/feature-flags/ff.hse.p1904', {
    scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify scorecard rollout',
  });
  await page.goto(path);
  await expect(page.getByTestId('flag-off')).toBeVisible();
  await expect((await menu(page)).locator(href)).toHaveCount(0);
});

test('No contractors and a measured zero score are distinct', async ({ browser, request }, info) => {
  const c = await company(request, 'N564' + info.project.name[0].toUpperCase());
  const { page } = await open(browser, info, c, 'HSEE', 'empty-' + info.project.name, path);
  await expect(page.getByTestId('hse-cs-empty')).toBeVisible();
  await expect(page.getByRole('meter')).toHaveCount(0);
  await expect(page.getByTestId('hse-cs-table')).toHaveCount(0);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('hse-cs-export').click()]);
  expect((await readFile(await file.path(), 'utf8')).trim().split(/\r?\n/)).toHaveLength(1);
  const s = world(c, 'zero-' + info.project.name, [['he', 'HSEE']]);
  const w = worker(c, 'Fixture worker', 'ZERO');
  const d = db();
  try {
    const partner = d.prepare('SELECT contractor_id FROM lab_workers WHERE id = ?').get(w.id).contractor_id;
    const insert = d.prepare(`INSERT INTO hse_observations
      (company_id, doc_no, org_project_id, org_site_id, obs_type, severity, description, responsible_type, responsible_id, observed_by, created_at)
      VALUES (?, ?, ?, ?, 'UNSAFE_ACT', 'HIGH', 'Synthetic finding', 'SUBCONTRACTOR', ?, 'fixture', '2026-11-15T08:00:00Z')`);
    for (let n = 1; n <= 14; n++) insert.run(c, 'ZERO-' + n, s.A, s.site, partner);
  } finally { d.close(); }
  await page.getByTestId('hse-cs-period').fill('2026-11');
  await expect(page.getByRole('meter')).toHaveAttribute('value', '0');
  await expect(page.getByTestId('hse-cs-row').getByRole('cell').last()).toHaveText('0 (D)');
  await expect(page.getByTestId('hse-cs-empty')).toHaveCount(0);
});
