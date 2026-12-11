import { readFile } from 'node:fs/promises';
import { axeScan, bigEnough, loadAxe } from './cls-page-helpers.js';
import { test, expect } from '@playwright/test';
import { api, company, db, fill, noOverflow, open, watch, world } from './hse-helpers.js';
import { evidence } from './output.js';

// Part 20.03 in the browser: accounts open a month of plant cost, collect it and enter labour and depreciation; the plant in-charge and the CFO approve a transfer rate; accounts close the month; the dashboard and the cost-per-m3 report show the figures. Desktop and mobile.
const OUT = evidence('docs/erp/screenshots/rmc-costing');
const shot = async (page, name, info) => page.screenshot({ path: `${OUT}/${info.project.name}-${name}.png`, fullPage: true });
const local = (h = 0) => new Date(Date.now() + 5.5 * 3600_000 + h * 3_600_000).toISOString().slice(0, 16);
const now = new Date(Date.now() + 5.5 * 3600_000); const thisMonth = now.toISOString().slice(0, 7); const lastMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
async function decide(request, c, roles, user) { const tasks = (await api(request, c, roles, user, 'get', '/workflow/tasks?mine=assigned')).rows; for (const t of tasks) await api(request, c, roles, user, 'post', `/workflow/tasks/${t.id}/act`, { action: 'approve', comment: 'ok' }); return tasks.length; }
test('Plant costing: collect, enter, transfer rate by approval, close, cost per m3, charges and profit', async ({ browser, request }, info) => {
  test.setTimeout(180_000);
  const t = `c${info.project.name === 'mobile' ? 'm' : 'd'}${Date.now().toString(36).slice(-4)}`; const c = await company(request, t.toUpperCase()); const s = world(c, t, [['pl', 'PLANTMGR'], ['pm', 'PM'], ['qe', 'QCE'], ['qm', 'QCMGR'], ['se', 'SE'], ['cm', 'CM'], ['op', 'PMSUP'], ['ac', 'ACCMGR'], ['cf', 'CFO']]);
  const d = db(); const it = {}; const rates = { cement: 700, flyAsh: 300, sand: 100, agg20: 120, agg10: 120, adm: 6000 }; for (const [k, name] of [['cement', 'Cement OPC 53'], ['flyAsh', 'Fly ash'], ['sand', 'River sand'], ['agg20', '20 mm aggregate'], ['agg10', '10 mm aggregate'], ['adm', 'Superplasticiser']]) it[k] = fill(d, 'mdm_items', { company_id: c, code: `${k.toUpperCase()}-${t}`, name, base_uom: 'KG', item_status: 'ACTIVE', standard_amount: rates[k] }); d.close();
  const plant = await api(request, c, 'PLANTMGR', s.u('pl'), 'post', '/rmc/plants', { code: `BP-${t}`, name: 'Batching plant 1', projectId: s.A, siteId: s.site, capacityM3h: 60, costCentre: 'CC-1', budgetHead: 'RMC', projectIds: [s.A] }); await api(request, c, 'PLANTMGR', s.u('pl'), 'post', `/rmc/plants/${plant.id}/submit`); await decide(request, c, 'PM', s.u('pm'));
  for (const [k, lv] of [['cement', 60000], ['flyAsh', 20000], ['sand', 200000], ['agg20', 200000], ['agg10', 150000], ['adm', 2000]]) await api(request, c, 'PLANTMGR', s.u('pl'), 'post', `/rmc/plants/${plant.rootId}/silos`, { code: `S-${k}`, itemId: it[k], capacity: 1000000, level: lv });
  const props = [['CEMENT', 340, it.cement], ['FLY_ASH', 60, it.flyAsh], ['WATER', 160, null], ['SAND', 700, it.sand], ['AGG_20', 700, it.agg20], ['AGG_10', 450, it.agg10], ['ADMIXTURE', 4, it.adm]].map(([component, qty, itemId]) => ({ component, qty, itemId })); const mix = await api(request, c, 'PLANTMGR', s.u('pl'), 'post', '/rmc/mix-designs', { plantId: plant.rootId, grade: 'M25', slumpMm: 100, proportions: props, trials: [{ date: '2026-10-01', cube28: 36 }], effectiveFrom: '2026-01-01' }); await api(request, c, 'PLANTMGR', s.u('pl'), 'post', `/rmc/mix-designs/${mix.id}/submit`); await decide(request, c, 'QCE', s.u('qe')); await decide(request, c, 'QCMGR', s.u('qm'));
  const rq = await api(request, c, 'SE', s.u('se'), 'post', '/rmc/requisitions', { projectId: s.A, siteId: s.site, grade: 'M25', qty: 10, requiredAt: local(6), pumpRequired: false }); await api(request, c, 'SE', s.u('se'), 'post', `/rmc/requisitions/${rq.id}/submit`); await decide(request, c, 'CM', s.u('cm')); await api(request, c, 'PLANTMGR', s.u('pl'), 'post', `/rmc/requisitions/${rq.id}/schedule`, { plantId: plant.rootId, slotFrom: local(5), slotTo: local(8) });
  const bt = await api(request, c, 'PMSUP', s.u('op'), 'post', '/rmc/batches', { plantId: plant.rootId, mixDesignId: mix.id, requisitionId: rq.id, batchTime: local(-1), qty: 10, weights: [['CEMENT', 340], ['FLY_ASH', 60], ['WATER', 160], ['SAND', 700], ['AGG_20', 700], ['AGG_10', 450], ['ADMIXTURE', 4]].map(([component, kg]) => ({ component, kg: kg * 10 })) });
  const tk = await api(request, c, 'PMSUP', s.u('op'), 'post', '/rmc/delivery-tickets', { requisitionId: rq.id, plantId: plant.rootId, batchId: bt.id, truckNo: 'MH12AB7777', qty: 10 }); await api(request, c, 'SE', s.u('se'), 'post', `/rmc/delivery-tickets/${tk.id}/receive`, { unloadStart: local(0), unloadEnd: local(0), slumpMm: 100 }); await api(request, c, 'PMSUP', s.u('op'), 'post', `/rmc/delivery-tickets/${tk.id}/submit`); await decide(request, c, 'PLANTMGR', s.u('pl'));
  const e = db(); e.prepare('UPDATE bp_batches SET batch_time = replace(batch_time, ?, ?) WHERE company_id = ?').run(thisMonth, lastMonth, c); e.prepare('UPDATE bp_delivery_tickets SET departed_at = replace(departed_at, ?, ?), batched_at = replace(batched_at, ?, ?), arrived_at = replace(arrived_at, ?, ?) WHERE company_id = ?').run(thisMonth, lastMonth, thisMonth, lastMonth, thisMonth, lastMonth, c); e.close();
  const ac = await open(browser, info, c, 'ACCMGR', s.u('ac'), '/rmc/costing'); const p = ac.page; const errors = watch(p);
  await expect(p.getByTestId('rmc-costing')).toBeVisible(); await p.getByTestId('rmc-np-plant').selectOption({ index: 1 }); await p.getByTestId('rmc-np-month').fill(lastMonth); await noOverflow(p); await shot(p, '1-dashboard-empty', info); await p.getByTestId('rmc-np-go').click();
  await expect(p.getByTestId('rmc-period-object')).toBeVisible(); await p.getByTestId('rmc-period-collect').click(); await expect(p.getByTestId('rmc-period-total')).toContainText('48,800');
  await p.getByTestId('rmc-line-cat').selectOption('LABOUR'); await p.getByTestId('rmc-line-amount').fill('20000'); await p.getByTestId('rmc-line-basis').fill('Plant crew wages'); await p.getByTestId('rmc-line-add').click(); await expect(p.getByTestId('rmc-period-total')).toContainText('68,800');
  await p.getByTestId('rmc-line-cat').selectOption('DEPRECIATION'); await p.getByTestId('rmc-line-amount').fill('12000'); await p.getByTestId('rmc-line-basis').fill('Straight line on plant and silos'); await p.getByTestId('rmc-line-add').click(); await expect(p.getByTestId('rmc-period-total')).toContainText('80,800'); await expect(p.getByTestId('rmc-period-blockers')).toHaveCount(0); await noOverflow(p); await shot(p, '2-period-open', info);
  const purl = p.url().replace(/^https?:\/\/[^/]+/, ''); await p.goto('/rmc/transfer-rates?new=1'); await p.getByTestId('rmc-rate-plant').selectOption({ index: 1 }); await p.getByTestId('rmc-rate-grade').selectOption('M25'); await p.getByTestId('rmc-rate-rate').fill('8500'); await p.getByTestId('rmc-rate-from').fill(`${lastMonth}-01`); await p.getByTestId('rmc-rate-save').click(); await expect(p.getByTestId('rmc-rate-object')).toBeVisible(); const rurl = p.url().replace(/^https?:\/\/[^/]+/, ''); await p.getByTestId('rmc-submit').click(); await expect(p.getByTestId('rmc-rate-object')).toHaveAttribute('data-status', 'SUBMITTED');
  const pl = await open(browser, info, c, 'PLANTMGR', s.u('pl'), rurl); await pl.page.getByTestId('rmc-approve').click(); const cf = await open(browser, info, c, 'CFO', s.u('cf'), rurl); await cf.page.getByTestId('rmc-approve').click(); await expect(cf.page.getByTestId('rmc-rate-object')).toHaveAttribute('data-status', 'APPROVED'); await shot(cf.page, '3-rate-approved', info);
  await p.goto(purl); await p.getByTestId('rmc-period-close').click(); await expect(p.getByTestId('rmc-period-object')).toHaveAttribute('data-state', 'CLOSED'); await expect(p.getByTestId('rmc-period-perm3')).toContainText('8,080'); await expect(p.getByTestId('rmc-period-profit')).toContainText('4,200'); await expect(p.getByTestId('rmc-period-charges')).toBeVisible(); await noOverflow(p); await shot(p, '4-period-closed', info);
  await p.goto('/rmc/costing'); await expect(p.getByTestId('rmc-cost-perM3-value')).toContainText('8,080'); await expect(p.getByTestId('rmc-cost-profit-value')).toContainText('4,200'); await expect(p.getByTestId('rmc-cost-trend')).toBeVisible(); await expect(p.getByTestId('rmc-cost-projects')).toBeVisible(); await noOverflow(p); await shot(p, '5-dashboard', info);
  const list = p.getByTestId('list-rmc.cost_periods');
  await p.goto('/rmc/costing?page=99');
  await expect(list.getByTestId('list-count')).toHaveText('(1)');
  await expect(p).not.toHaveURL(/page=99/);
  await expect(list.getByTestId('export-menu')).toHaveCount(0);
  await list.locator('.lr-search').fill('absent-period');
  await expect(list.getByTestId('list-count')).toHaveText('(0)');
  await list.locator('.lr-search').fill(lastMonth);
  await expect(list.getByTestId('list-count')).toHaveText('(1)');
  if (info.project.name === 'mobile') {
    await list.getByTestId('filter-sheet-open').click();
    await expect(list.getByTestId('filter-sheet-close')).toBeFocused();
    await p.keyboard.press('Escape');
    await expect(list.getByTestId('filter-sheet-open')).toBeFocused();
  }
  await expect.poll(() => new URL(p.url()).searchParams.get('q')).toBe(lastMonth);
  await list.locator('a[href*="period="]').filter({ visible: true }).first().click();
  await expect(p.getByTestId('rmc-period-object')).toBeVisible();
  await p.goBack();
  await expect(list.locator('.lr-search')).toHaveValue(lastMonth);
  await p.goto('/rmc/cost-report'); await expect(p.getByTestId('rmc-cr-grade')).toHaveCount(1); await expect(p.getByTestId('rmc-cr-grades')).toContainText('8,500'); await noOverflow(p); await shot(p, '6-cost-report', info); const dl = p.waitForEvent('download'); await p.getByTestId('rmc-cr-export').click(); expect((await dl).suggestedFilename()).toContain('cost-per-m3');
  const manager = pl.page;
  await manager.goto('/rmc/cost-report');
  await expect(manager.getByTestId('rmc-cr-grade')).toHaveCount(1);
  await noOverflow(manager);
  await shot(manager, 'p592-cost-report', info);
  const root = manager.getByTestId('rmc-cost-report');
  const month = manager.getByTestId('rmc-cr-month');
  const csvButton = manager.getByTestId('rmc-cr-export');
  await expect(month).toHaveValue(lastMonth);
  await expect(root.getByTestId('rmc-cr-grade')).toContainText('M25');
  await bigEnough(root);
  await loadAxe(manager);
  expect(await axeScan(root)).toEqual([]);

  await month.fill('10000-01');
  await expect(month).toHaveAttribute('aria-invalid', 'true');
  await expect(csvButton).toBeDisabled();
  await root.getByRole('alert').getByRole('link').click();
  await expect(month).toBeFocused();

  const emptyPeriod = '2001-01';
  const read = `**/api/v1/rmc/cost-report?period=${emptyPeriod}`;
  await manager.route(read, route => route.abort());
  await month.fill(emptyPeriod);
  const retry = root.getByTestId('error-state').getByRole('button');
  await expect(retry).toBeVisible();
  await expect(month).toHaveValue(emptyPeriod);
  await expect(csvButton).toBeDisabled();
  await manager.unroute(read);
  await retry.click();
  await expect(root.locator('.empty-state')).toBeVisible();
  await expect(root.getByTestId('rmc-cr-grade')).toHaveCount(0);

  await month.fill('');
  await expect(month).toHaveValue(lastMonth);
  await expect(root.getByTestId('rmc-cr-grade')).toHaveCount(1);
  const exportUrl = `**/api/v1/rmc/cost-report/export?period=${lastMonth}`;
  let release;
  const hold = new Promise(resolve => { release = resolve; });
  await manager.route(exportUrl, async route => {
    await hold;
    await route.abort();
  });
  const started = manager.waitForRequest(exportUrl);
  await csvButton.click();
  await started;
  try {
    await expect(csvButton).toBeDisabled();
    await expect(csvButton).toHaveAttribute('aria-busy', 'true');
  } finally { release(); }
  await expect(root.getByRole('alert')).toContainText('download');
  await manager.unroute(exportUrl);
  const [file] = await Promise.all([manager.waitForEvent('download'), csvButton.click()]);
  expect(file.suggestedFilename()).toBe('cost-per-m3.csv');
  const csv = await readFile(await file.path(), 'utf8');
  expect(csv).toContain('Plant,Grade,Volume m3,Material per total,Conversion,Total,Cost per m3,Transfer rate,Margin per m3,Revenue');
  expect(csv).toContain(`BP-${t},M25,10,48800,32000,80800,8080,8500,420,85000`);
  await root.getByTestId('rmc-cr-plant').getByRole('link').click();
  await expect(manager.getByTestId('rmc-period-object')).toHaveAttribute('data-state', 'CLOSED');

  const reader = await open(browser, info, c, 'DIR', 'report-director', '/rmc/cost-report');
  await expect(reader.page.getByTestId('rmc-cost-report')).toBeVisible();
  await expect(reader.page.getByTestId('rmc-cr-export')).toHaveCount(0);
  expect(errors, errors.join('\n')).toEqual([]);
});
