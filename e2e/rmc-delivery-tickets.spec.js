import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { api, company, db, fill, noOverflow, open, world } from './hse-helpers.js';
import { evidence } from './output.js';
import { menu } from './shell-helpers.js';

test('P588 delivery ticket register', async ({ browser, request }, info) => {
  test.setTimeout(120000);
  const c = await company(request, 'R588' + info.project.name[0].toUpperCase());
  const s = world(c, 'tk' + info.project.name, [['pl', 'PLANTMGR'], ['qa', 'QCE'], ['op', 'PMSUP']]);
  const org = { company_id: c, org_project_id: s.A, org_site_id: s.site };
  const d = db();
  const plant = fill(d, 'bp_plants', { ...org, code: 'PL-588', doc_no: 'PL-588', name: 'Plant 588', status: 'APPROVED' });
  for (const [grade, qty] of [['M25', 2], ['M30', 12]]) {
    const req = fill(d, 'bp_requisitions', { ...org, doc_no: 'REQ-' + grade, grade, plant_id: plant, qty_milli: qty * 1000, required_at: '2026-12-11T10:00', status: 'APPROVED', prod_status: 'IN_PROGRESS' });
    const no = 'RMT-' + grade;
    fill(d, 'bp_delivery_tickets', { ...org, doc_no: no, ticket_no: no, qr_code: 'ERP:RMC:' + no, grade, qty_milli: qty * 1000, truck_no: 'MH12-' + grade, plant_id: plant, requisition_id: req, departed_at: '2026-12-11T09:30' });
  }
  d.close();
  for (const device of info.project.name === 'desktop' ? ['desktop', 'tablet'] : [info.project.name]) {
    const { page, context } = await open(browser, info, c, 'PLANTMGR', s.u('pl'), '/rmc/delivery-tickets');
    if (device === 'tablet') await page.setViewportSize({ width: 768, height: 1024 });
    const list = page.getByTestId('list-rmc.delivery_tickets');
    await expect(list.getByText('RMT-M25', { exact: true })).toBeVisible();
    await noOverflow(page);
    await page.screenshot({ path: evidence('docs/erp/screenshots/p588/' + device + '.png'), fullPage: true });
    const records = list.locator('a[href*="?id="]:visible');
    await page.goto('/rmc/delivery-tickets?page=99&sort=qty&filter%5Bstate%5D=DISPATCHED');
    await expect(records.first()).toContainText('RMT-M25');
    await expect(list.getByTestId('list-count')).toHaveText('(2)');
    await expect(page).not.toHaveURL(/page=99/);
    const search = list.getByRole('searchbox');
    expect((await search.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await search.fill('absent');
    await expect(list.getByTestId('list-count')).toHaveText('(0)');
    await search.fill('MH12-M25');
    await expect(list.getByTestId('list-count')).toHaveText('(1)');
    if (device === 'mobile') {
      await list.getByTestId('filter-sheet-open').click();
      await expect(list.getByTestId('filter-sheet-close')).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(list.getByTestId('filter-sheet-open')).toBeFocused();
      await expect(records.first()).toContainText('MH12-M25');
    }
    await records.first().click();
    await expect(page.getByTestId('rmc-ticket-object')).toHaveAttribute('data-state', 'DISPATCHED');
    if (device === 'tablet') {
      const endpoint = '**/api/v1/rmc/delivery-tickets/*/print';
      await page.route(endpoint, route => route.abort('internetdisconnected'));
      await page.getByTestId('rmc-print').click();
      await expect(page.getByRole('alert').filter({ hasText: /download/i })).toBeVisible();
      await page.unroute(endpoint);
      const [pdf] = await Promise.all([page.waitForEvent('download'), page.getByTestId('rmc-print').click()]);
      expect((await readFile(await pdf.path())).subarray(0, 5).toString()).toBe('%PDF-');
    }
    await page.goBack();
    await expect(search).toHaveValue('MH12-M25');
    await expect(records.first()).toContainText('RMT-M25');
    if (device === 'desktop') {
      await list.getByTestId('export-menu').locator('summary').click();
      for (const format of ['CSV', 'XLSX', 'PDF']) {
        const [download] = await Promise.all([page.waitForEvent('download'), list.getByRole('button', { name: format, exact: true }).click()]);
        const data = await readFile(await download.path());
        if (format === 'CSV') {
          expect(data.toString()).toContain('Ticket,Project,Grade,Quantity m3,Net m3,Truck,Load,Status');
          expect(data.toString()).toContain('MH12-M25');
          expect(data.toString()).not.toContain('MH12-M30');
        } else expect(data.toString('ascii', 0, format === 'PDF' ? 5 : 2)).toBe(format === 'PDF' ? '%PDF-' : 'PK');
      }
      await list.getByTestId('views-menu').locator('summary').click();
      await list.getByLabel('View name').fill('M25 deliveries');
      await list.getByRole('button', { name: 'Save view' }).click();
      await expect(list.getByTestId('list-notice')).toContainText('M25 deliveries');
      await expect((await menu(page)).locator('a[href="/rmc/delivery-tickets"]')).toHaveCount(1);
    }
    await context.close();
  }
  if (info.project.name === 'desktop') {
    const qa = await open(browser, info, c, 'QCE', s.u('qa'), '/rmc/delivery-tickets');
    await expect(qa.page.getByTestId('list-count')).toHaveText('(2)');
    await expect(qa.page.getByTestId('export-menu')).toHaveCount(0);
    await expect(qa.page.getByTestId('rmc-ticket-new')).toHaveCount(0);
    await expect((await menu(qa.page)).locator('a[href="/rmc/delivery-tickets"]')).toHaveCount(1);
    await qa.page.goto('/rmc/delivery-tickets?new=1');
    await expect(qa.page.getByTestId('no-permission')).toBeVisible();
    await qa.context.close();
    const op = await open(browser, info, c, 'PMSUP', s.u('op'), '/rmc/delivery-tickets');
    await op.page.getByTestId('rmc-ticket-new').click();
    await expect(op.page.getByTestId('rmc-ticket-form')).toBeVisible();
    await op.context.close();
    const denied = await open(browser, info, c, 'GUARD', 'guard', '/rmc/delivery-tickets');
    await expect(denied.page.getByTestId('no-permission')).toBeVisible();
    await expect((await menu(denied.page)).locator('a[href="/rmc/delivery-tickets"]')).toHaveCount(0);
    await denied.context.close();
    await api(request, c, 'SYSADM', 'fixture-admin', 'patch', '/core/feature-flags/ff.rmc.p2002', {
      scope: { level: 'company', companyId: c }, enabled: false, reason: 'Verify delivery ticket availability',
    });
    const off = await open(browser, info, c, 'PMSUP', s.u('op'), '/rmc/delivery-tickets');
    await expect(off.page.getByTestId('flag-off')).toBeVisible();
    await expect((await menu(off.page)).locator('a[href="/rmc/delivery-tickets"]')).toHaveCount(0);
    await off.context.close();
  }
});
