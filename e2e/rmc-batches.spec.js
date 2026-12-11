import { expect, test } from '@playwright/test';
import { api, company, db, fill, noOverflow, open, world } from './hse-helpers.js';
import { evidence } from './output.js';
import { menu } from './shell-helpers.js';

test('P587 batch records in the role shell', async ({ browser, request }, info) => {
  test.setTimeout(90_000);
  const devices = info.project.name === 'desktop' ? ['desktop', 'tablet'] : ['mobile'];
  const c = await company(request, 'R587' + info.project.name[0].toUpperCase());
  const s = world(c, 'b' + info.project.name, [['op', 'PMSUP'], ['qa', 'QCE']]);
  const d = db();
  const org = { company_id: c, org_project_id: s.A, org_site_id: s.site };
  const plant = fill(d, 'bp_plants', { ...org, code: 'BP-587', doc_no: 'PL-587', name: 'Plant 587', status: 'APPROVED' });
  d.prepare('UPDATE bp_plants SET root_id=id WHERE id=?').run(plant);
  const mix = fill(d, 'bp_mix_designs', { ...org, plant_id: plant, code: 'MX-587', doc_no: 'MX-587', grade: 'M25', version_no: 2, status: 'APPROVED' });
  for (const qty of [12, 2]) {
    fill(d, 'bp_batches', { ...org, plant_id: plant, mix_design_id: mix, doc_no: 'BAT-' + qty, grade: 'M25', batch_time: '2026-12-11T09:00', qty_milli: qty * 1000, max_variance_bp: 250, variance_flag: 1 });
  }
  d.close();
  for (const device of devices) {
    const { page, context } = await open(browser, info, c, 'PMSUP', s.u('op'), '/rmc/batches');
    if (device === 'tablet') await page.setViewportSize({ width: 768, height: 1024 });
    await expect(page.getByText('BAT-12', { exact: true }).first()).toBeVisible();
    await noOverflow(page);
    await page.screenshot({ path: evidence('docs/erp/screenshots/p587/' + device + '.png'), fullPage: true });
    const list = page.getByTestId('list-rmc.batches');
    await expect(page.getByTestId('rmc-batch-new')).toBeVisible();
    await expect(list.getByTestId('export-menu')).toHaveCount(0);
    await page.goto('/rmc/batches?sort=qty&page=99&filter%5Bgrade%5D=M25');
    await expect(list.getByTestId('list-count')).toHaveText('(2)');
    const records = list.locator('a[href*="?id="]:visible');
    await expect(records.first()).toContainText('BAT-2');
    await expect(page).not.toHaveURL(/page=99/);
    if (device === 'desktop') {
      await expect(list.getByText('MX-587 v2', { exact: true }).first()).toBeVisible();
      await expect(list.getByText('250', { exact: true }).first()).toBeVisible();
    }
    const search = list.getByRole('searchbox');
    expect((await search.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await search.fill('missing');
    await expect(list.getByTestId('list-count')).toHaveText('(0)');
    await search.fill('BAT-12');
    await expect(list.getByTestId('list-count')).toHaveText('(1)');
    if (device === 'mobile') {
      await list.getByTestId('filter-sheet-open').click();
      await expect(list.getByTestId('filter-sheet-close')).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(list.getByTestId('filter-sheet-open')).toBeFocused();
    }
    await records.first().click();
    await expect(page.getByTestId('rmc-batch-object')).toContainText('MX-587 v2');
    await page.goBack();
    await expect(search).toHaveValue('BAT-12');
    await expect(records.first()).toContainText('BAT-12');
    if (device === 'desktop') {
      await list.getByTestId('views-menu').locator('summary').click();
      await list.getByLabel('View name').fill('Batch 12');
      await list.getByRole('button', { name: 'Save view' }).click();
      await expect(list.getByTestId('list-notice')).toContainText('Batch 12');
      const options = '**/api/v1/rmc/batches/options';
      await page.route(options, route => route.abort('internetdisconnected'));
      await page.getByTestId('rmc-batch-new').click();
      const error = page.getByTestId('error-state');
      await expect(error).toBeVisible();
      await page.unroute(options);
      await error.getByRole('button').click();
      await expect(page.getByTestId('rmc-batch-form')).toBeVisible();
      await expect((await menu(page)).locator('a[href="/rmc/batches"]')).toHaveCount(1);
    }
    await context.close();
  }
  if (info.project.name === 'desktop') {
    const qa = await open(browser, info, c, 'QCE', s.u('qa'), '/rmc/batches');
    await expect(qa.page.getByTestId('list-count')).toHaveText('(2)');
    await expect((await menu(qa.page)).locator('a[href="/rmc/batches"]')).toHaveCount(1);
    await expect(qa.page.getByTestId('rmc-batch-new')).toHaveCount(0);
    await qa.page.goto('/rmc/batches?new=1');
    await expect(qa.page.getByTestId('no-permission')).toBeVisible();
    await qa.context.close();
    const denied = await open(browser, info, c, 'GUARD', 'guard', '/rmc/batches');
    await expect(denied.page.getByTestId('no-permission')).toBeVisible();
    await expect((await menu(denied.page)).locator('a[href="/rmc/batches"]')).toHaveCount(0);
    await denied.context.close();
    await api(request, c, 'SYSADM', 'fixture-admin', 'patch', '/core/feature-flags/ff.rmc.p2002', {
      scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify batch register availability',
    });
    const off = await open(browser, info, c, 'PMSUP', s.u('op'), '/rmc/batches');
    await expect(off.page.getByTestId('flag-off')).toBeVisible();
    await expect((await menu(off.page)).locator('a[href="/rmc/batches"]')).toHaveCount(0);
    await off.context.close();
  }
});
