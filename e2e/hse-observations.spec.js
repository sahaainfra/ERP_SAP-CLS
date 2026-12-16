import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { api, company, hseViewport, noOverflow, open, world } from './hse-helpers.js';
import { menu } from './shell-helpers.js';
import { evidence } from './output.js';

for (const tablet of [false, true]) {
  test('P559 observation register' + (tablet ? ' on tablet' : ''), async ({ browser, request }, info) => {
    test.skip(tablet && info.project.name === 'mobile');
    const { device, companySuffix } = hseViewport(info, tablet);
    const c = await company(request, 'OBS' + companySuffix);
    const s = world(c, device, [['se', 'CSUP'], ['he', 'HSEE']]);
    const path = '/hse/observations';
    const create = description => api(request, c, 'CSUP', s.u('se'), 'post', path, {
      projectId: s.A, siteId: s.site, obsType: 'UNSAFE_CONDITION', severity: 'HIGH', description,
    });
    const record = await create('Walkway barrier needed');
    const other = await create('Gate inspection needed');
    const { page, context } = await open(browser, info, c, 'HSEE', s.u('he'), path);
    if (tablet) await page.setViewportSize({ width: 768, height: 1024 });
    const list = page.getByTestId('list-hse.observations');
    const row = list.locator('a[href="/hse/observations?id=' + record.id + '"]').first();
    await expect(row).toBeVisible();
    const selectRow = list.getByRole('checkbox', { name: 'Select ' + record.docNo, exact: true });
    const target = await selectRow.boundingBox();
    expect(Math.min(target.height, target.width)).toBeGreaterThanOrEqual(44);
    await noOverflow(page);
    await page.screenshot({ path: evidence('docs/erp/screenshots/p559/' + device + '.png'), fullPage: true });
    expect((await page.getByTestId('hse-ob-new').boundingBox()).height).toBeGreaterThanOrEqual(44);
    const search = list.getByRole('searchbox');
    await search.fill('unmatched fixture');
    await expect(list.getByTestId('list-count')).toHaveText('(0)');
    await search.fill('Walkway');
    await expect(list.getByTestId('list-count')).toHaveText('(1)');
    if (device === 'mobile') {
      await list.getByTestId('filter-sheet-open').click();
      await expect(list.getByTestId('filter-sheet-close')).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(list.getByTestId('filter-sheet-open')).toBeFocused();
    }
    await row.click();
    await expect(page.getByTestId('hse-obs-object')).toHaveAttribute('data-state', 'OPEN');
    if (tablet) {
      const printPath = '**/api/v1/hse/observations/*/print';
      await page.route(printPath, route => route.abort('internetdisconnected'));
      await page.getByTestId('hse-print').click();
      await expect(page.getByRole('alert').filter({ hasText: /export|download/i })).toBeVisible();
      await page.unroute(printPath);
      const [pdf] = await Promise.all([page.waitForEvent('download'), page.getByTestId('hse-print').click()]);
      expect((await readFile(await pdf.path())).subarray(0, 5).toString()).toBe('%PDF-');
    }
    await page.goBack();
    await expect(search).toHaveValue('Walkway');
    await expect(row).toBeVisible();
    const csvPath = '**/api/v1/hse/observations/export*';
    await page.route(csvPath, route => route.abort('internetdisconnected'));
    await page.getByTestId('ob-export').click();
    await expect(page.getByRole('alert').filter({ hasText: /export|download/i })).toBeVisible();
    await page.unroute(csvPath);
    const [csv] = await Promise.all([page.waitForEvent('download'), page.getByTestId('ob-export').click()]);
    const data = await readFile(await csv.path(), 'utf8');
    expect(data).toContain(record.docNo);
    expect(data).not.toContain(other.docNo);
    if (device === 'desktop') {
      await list.getByTestId('export-menu').locator('summary').click();
      await expect(list.getByRole('button', { name: 'XLSX', exact: true })).toBeVisible();
      for (const [format, magic] of [['XLSX', 'PK'], ['PDF', '%PDF-']]) {
        const [file] = await Promise.all([page.waitForEvent('download'), list.getByRole('button', { name: format, exact: true }).click()]);
        expect((await readFile(await file.path())).subarray(0, magic.length).toString()).toBe(magic);
      }
      await list.getByTestId('export-menu').locator('summary').click();
      await search.fill('');
      await expect(list.getByTestId('list-count')).toHaveText('(2)');
      await list.getByRole('checkbox', { name: 'Select ' + record.docNo, exact: true }).check();
      const [selected] = await Promise.all([page.waitForEvent('download'), list.getByTestId('export-selected-csv').click()]);
      expect(await readFile(await selected.path(), 'utf8')).toBe(data);
      await list.getByTestId('views-menu').locator('summary').click();
      await list.getByLabel('View name').fill('Walkway observations');
      await list.getByRole('button', { name: 'Save view' }).click();
      await expect(list.getByTestId('list-notice')).toContainText('Walkway observations');
      await expect((await menu(page)).locator('a[href="/hse/observations"]')).toHaveCount(1);
      const supervisor = await open(browser, info, c, 'CSUP', s.u('se'), path);
      await expect(supervisor.page.getByTestId('list-count')).toHaveText('(2)');
      await expect(supervisor.page.getByTestId('export-menu')).toHaveCount(0);
      await expect(supervisor.page.getByTestId('ob-export')).toHaveCount(0);
      await supervisor.context.close();
      const denied = await open(browser, info, c, 'GUARD', 'fixture-guard', path);
      await expect(denied.page.getByTestId('no-permission')).toContainText('hse.observation.view');
      await expect((await menu(denied.page)).locator('a[href="/hse/observations"]')).toHaveCount(0);
      await denied.context.close();
      await api(request, c, 'SYSADM', 'fixture-admin', 'patch', '/core/feature-flags/ff.hse.p1904', {
        scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify observation register availability',
      });
      await page.goto(path);
      await expect(page.getByTestId('flag-off')).toBeVisible();
      await expect((await menu(page)).locator('a[href="/hse/observations"]')).toHaveCount(0);
    }
    await context.close();
  });
}
