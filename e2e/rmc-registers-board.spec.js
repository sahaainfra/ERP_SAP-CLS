import { readFile } from 'node:fs/promises';
import { menu } from './shell-helpers.js';
import { expect, test } from '@playwright/test';
import { api, company, db, fill, noOverflow, open, world } from './hse-helpers.js';
import { evidence } from './output.js';

for (const tablet of [false, true]) {
  test('P584–P586 scoped RMC routes' + (tablet ? ' on tablet' : ''), async ({ browser, request }, info) => {
    test.setTimeout(120_000);
    test.skip(tablet && info.project.name === 'mobile');
    const device = tablet ? 'tablet' : info.project.name;
    const c = await company(request, 'R584' + info.project.name[0].toUpperCase() + (tablet ? 'W' : 'N'));
    const s = world(c, device, [['pl', 'PLANTMGR'], ['qa', 'QCE']]);
    const d = db();
    const org = { company_id: c, org_project_id: s.A, org_site_id: s.site };
    const plant = fill(d, 'bp_plants', { ...org, code: 'BP-584', doc_no: 'PL-584', name: 'Fixture plant', status: 'APPROVED', capacity_m3h: 60 });
    d.prepare('UPDATE bp_plants SET root_id=id WHERE id=?').run(plant);
    for (const grade of ['M25', 'M30']) {
      fill(d, 'bp_mix_designs', { ...org, plant_id: plant, code: 'MX-' + grade, doc_no: 'MX-' + grade, grade, version_no: 2, effective_from: '2026-01-01', status: 'APPROVED', wc_ratio_milli: 400, slump_mm: 100 });
      fill(d, 'bp_requisitions', { ...org, doc_no: 'RQ-' + grade, grade, qty_milli: 10000, required_at: '2026-12-11T10:00', prod_status: 'PENDING', status: 'APPROVED' });
    }
    d.close();
    const { page, context } = await open(browser, info, c, 'PLANTMGR', s.u('pl'), '/rmc/mix-designs');
    if (tablet) await page.setViewportSize({ width: 768, height: 1024 });
    for (const [route, name, content] of [['mix-designs', 'mix', 'MX-M25'], ['requisitions', 'req', 'RQ-M25'], ['production', 'board', 'RQ-M25']]) {
      await page.goto('/rmc/' + route);
      await expect(page.getByText(content, { exact: true }).first()).toBeVisible();
      await noOverflow(page);
      await page.screenshot({ path: evidence('docs/erp/screenshots/p584-p586/' + device + '-' + name + '.png'), fullPage: true });
      if (name === 'board') {
        const date = page.getByTestId('rmc-board-date');
        expect((await date.boundingBox()).height).toBeGreaterThanOrEqual(44);
        await date.fill('');
        await expect(page.getByRole('status').filter({ hasText: 'Choose a date' })).toBeVisible();
        const endpoint = '**/api/v1/rmc/production/board?date=2027-01-05';
        await page.route(endpoint, route => route.abort('internetdisconnected'));
        await date.fill('2027-01-05');
        await expect(page.getByTestId('error-state')).toBeVisible();
        await expect(date).toHaveValue('2027-01-05');
        await page.unroute(endpoint);
        await page.getByTestId('error-state').getByRole('button').click();
        await page.getByText(content, { exact: true }).first().click();
        await expect(page.getByTestId('rmc-req-object')).toBeVisible();
        await expect(page.getByTestId('rmc-sch-go')).toBeDisabled();
        await page.goBack();
        await expect(date).toHaveValue('2027-01-05');
        continue;
      }
      const list = page.getByTestId('list-rmc.' + (name === 'mix' ? 'mix_designs' : 'requisitions'));
      const search = list.getByRole('searchbox');
      expect((await search.boundingBox()).height).toBeGreaterThanOrEqual(44);
      await search.fill('unmatched fixture');
      await expect(list.getByTestId('list-count')).toHaveText('(0)');
      await search.fill('M25');
      await expect(list.getByTestId('list-count')).toHaveText('(1)');
      if (device === 'mobile') {
        await list.getByTestId('filter-sheet-open').click();
        await expect(list.getByTestId('filter-sheet-close')).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(list.getByTestId('filter-sheet-open')).toBeFocused();
      }
      await list.locator('a[href*="?id="]').first().click();
      await expect(page.getByTestId(name === 'mix' ? 'rmc-mix-object' : 'rmc-req-object')).toBeVisible();
      if (device === 'tablet') {
        const print = '**/api/v1/rmc/' + route + '/*/print';
        await page.route(print, intercepted => intercepted.abort('internetdisconnected'));
        await page.getByTestId('rmc-print').click();
        await expect(page.getByRole('alert').filter({ hasText: /download/i })).toBeVisible();
        await page.unroute(print);
        const [pdf] = await Promise.all([page.waitForEvent('download'), page.getByTestId('rmc-print').click()]);
        expect((await readFile(await pdf.path())).subarray(0, 5).toString()).toBe('%PDF-');
      }
      await page.goBack();
      await expect(search).toHaveValue('M25');
      if (device === 'desktop') {
        await list.getByTestId('export-menu').locator('summary').click();
        for (const [format, magic] of [['CSV', content], ['PDF', '%PDF-'], ['XLSX', 'PK']]) {
          const [file] = await Promise.all([page.waitForEvent('download'), list.getByRole('button', { name: format, exact: true }).click()]);
          const data = await readFile(await file.path());
          if (format === 'CSV') {
            expect(data.toString()).toContain(magic);
            expect(data.toString()).not.toContain('M30');
          } else expect(data.subarray(0, magic.length).toString()).toBe(magic);
        }
        await list.getByTestId('export-menu').locator('summary').click();
        await list.getByTestId('views-menu').locator('summary').click();
        await list.getByLabel('View name').fill('M25 only');
        await list.getByRole('button', { name: 'Save view' }).click();
        await expect(list.getByTestId('list-notice')).toContainText('M25 only');
      }
    }
    if (device === 'desktop') {
      const routes = ['mix-designs', 'requisitions', 'production'];
      const qa = await open(browser, info, c, 'QCE', s.u('qa'), '/rmc/production');
      for (const route of routes) {
        await qa.page.goto('/rmc/' + route);
        await expect(qa.page.getByRole('heading', { level: 1 }).first()).toBeVisible();
        await expect((await menu(qa.page)).locator('a[href="/rmc/' + route + '"]')).toHaveCount(1);
        if (route !== 'production') {
          await expect(qa.page.getByTestId('export-menu')).toHaveCount(0);
          await qa.page.goto('/rmc/' + route + '?new=1');
          await expect(qa.page.getByTestId('no-permission')).toBeVisible();
        }
      }
      await qa.context.close();
      const denied = await open(browser, info, c, 'GUARD', 'rmc-guard', '/rmc/production');
      for (const route of routes) {
        await denied.page.goto('/rmc/' + route);
        await expect(denied.page.getByTestId('no-permission')).toBeVisible();
        await expect((await menu(denied.page)).locator('a[href="/rmc/' + route + '"]')).toHaveCount(0);
      }
      await denied.context.close();
      for (const flag of ['p2002','p2001']) {
        await api(request, c, 'SYSADM', 'fixture-admin', 'patch', '/core/feature-flags/ff.rmc.' + flag, {
          scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify RMC route availability',
        });
        for (const route of flag === 'p2002' ? routes.slice(1) : routes.slice(0, 1)) {
          await page.goto('/rmc/' + route);
          await expect(page.getByTestId('flag-off')).toBeVisible();
          await expect((await menu(page)).locator('a[href="/rmc/' + route + '"]')).toHaveCount(0);
        }
      }
    }
    await context.close();
  });
}
