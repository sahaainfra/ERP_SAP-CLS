import { test, expect } from '@playwright/test';
import { api, company, db, fill, noOverflow, open, watch, world } from './hse-helpers.js';
import { evidence } from './output.js';

// Part 20.02 in the browser: the site engineer raises a requisition and the construction manager approves it; the plant in-charge schedules it on the board; the operator records a batch and dispatches a truck; the site engineer receives it on the phone screen; the plant in-charge approves the ticket; the consumption report shows the weights. Desktop and mobile.
const OUT = evidence('docs/erp/screenshots/rmc-production');
const shot = async (page, name, info) => page.screenshot({ path: `${OUT}/${info.project.name}-${name}.png`, fullPage: true });
const local = (h = 0) => new Date(Date.now() + 5.5 * 3600_000 + h * 3_600_000).toISOString().slice(0, 16);
async function decide(request, c, roles, user) { const tasks = (await api(request, c, roles, user, 'get', '/workflow/tasks?mine=assigned')).rows; for (const t of tasks) await api(request, c, roles, user, 'post', `/workflow/tasks/${t.id}/act`, { action: 'approve', comment: 'ok' }); return tasks.length; }
test('Production and dispatch: requisition, schedule board, batch, ticket, receipt at site, approval, consumption', async ({ browser, request }, info) => {
  test.setTimeout(180_000);
  const t = `r${info.project.name === 'mobile' ? 'm' : 'd'}${Date.now().toString(36).slice(-4)}`; const c = await company(request, t.toUpperCase()); const s = world(c, t, [['pl', 'PLANTMGR'], ['pm', 'PM'], ['qe', 'QCE'], ['qm', 'QCMGR'], ['se', 'SE'], ['cm', 'CM'], ['op', 'PMSUP']]);
  const d = db(); const it = {}; for (const [k, name] of [['cement', 'Cement OPC 53'], ['flyAsh', 'Fly ash'], ['sand', 'River sand'], ['agg20', '20 mm aggregate'], ['agg10', '10 mm aggregate'], ['adm', 'Superplasticiser']]) it[k] = fill(d, 'mdm_items', { company_id: c, code: `${k.toUpperCase()}-${t}`, name, base_uom: 'KG', item_status: 'ACTIVE' }); d.close();
  const plant = await api(request, c, 'PLANTMGR', s.u('pl'), 'post', '/rmc/plants', { code: `BP-${t}`, name: 'Batching plant 1', projectId: s.A, siteId: s.site, capacityM3h: 60, costCentre: 'CC-1', projectIds: [s.A] }); await api(request, c, 'PLANTMGR', s.u('pl'), 'post', `/rmc/plants/${plant.id}/submit`); await decide(request, c, 'PM', s.u('pm'));
  for (const [k, lv] of [['cement', 60000], ['flyAsh', 20000], ['sand', 200000], ['agg20', 200000], ['agg10', 150000], ['adm', 2000]]) await api(request, c, 'PLANTMGR', s.u('pl'), 'post', `/rmc/plants/${plant.rootId}/silos`, { code: `S-${k}`, itemId: it[k], capacity: 1000000, level: lv });
  const props = [['CEMENT', 340, it.cement], ['FLY_ASH', 60, it.flyAsh], ['WATER', 160, null], ['SAND', 700, it.sand], ['AGG_20', 700, it.agg20], ['AGG_10', 450, it.agg10], ['ADMIXTURE', 4, it.adm]].map(([component, qty, itemId]) => ({ component, qty, itemId })); const mix = await api(request, c, 'PLANTMGR', s.u('pl'), 'post', '/rmc/mix-designs', { plantId: plant.rootId, grade: 'M25', slumpMm: 100, proportions: props, trials: [{ date: '2026-10-01', cube28: 36 }], effectiveFrom: '2026-01-01' }); await api(request, c, 'PLANTMGR', s.u('pl'), 'post', `/rmc/mix-designs/${mix.id}/submit`); await decide(request, c, 'QCE', s.u('qe')); await decide(request, c, 'QCMGR', s.u('qm'));
  const se = await open(browser, info, c, 'SE', s.u('se'), '/rmc/requisitions?new=1'); const p = se.page; const errors = watch(p);
  await expect(p.getByTestId('rmc-req-form')).toBeVisible(); await p.getByTestId('rmc-project').selectOption(String(s.A)); await p.getByTestId('rmc-site').selectOption(String(s.site)); await p.getByTestId('rmc-req-grade').selectOption('M25'); await p.getByTestId('rmc-req-qty').fill('10'); await p.getByTestId('rmc-req-at').fill(local(6)); await p.getByTestId('rmc-req-location').fill('Podium slab, grid A-D'); await noOverflow(p); await shot(p, '1-new-requisition', info); await p.getByTestId('rmc-req-save').click();
  await expect(p.getByTestId('rmc-req-object')).toBeVisible(); const rurl = p.url().replace(/^https?:\/\/[^/]+/, ''); await p.getByTestId('rmc-submit').click(); await expect(p.getByTestId('rmc-req-object')).toHaveAttribute('data-status', 'SUBMITTED');
  const cm = await open(browser, info, c, 'CM', s.u('cm'), rurl); await cm.page.getByTestId('rmc-approve').click(); await expect(cm.page.getByTestId('rmc-req-object')).toHaveAttribute('data-status', 'APPROVED');
  const pl = await open(browser, info, c, 'PLANTMGR', s.u('pl'), '/rmc/production'); await expect(pl.page.getByTestId('rmc-board')).toBeVisible(); await pl.page.getByTestId('rmc-board-date').fill(local(6).slice(0, 10)); await expect(pl.page.getByTestId('rmc-board-pending').getByTestId('rmc-board-card')).toHaveCount(1); await noOverflow(pl.page); await shot(pl.page, '2-board', info);
  await pl.page.goto(rurl); await expect(pl.page.getByTestId('rmc-schedule')).toBeVisible(); await pl.page.getByTestId('rmc-sch-plant').selectOption({ index: 1 }); await pl.page.getByTestId('rmc-sch-from').fill(local(5)); await pl.page.getByTestId('rmc-sch-to').fill(local(8)); const scheduleUrl = '**/api/v1/rmc/requisitions/*/schedule';
  const scheduleKeys = [];
  pl.page.on('request', req => { if (req.url().endsWith('/schedule')) scheduleKeys.push(req.headers()['idempotency-key']); });
  await pl.page.route(scheduleUrl, async route => {
    expect((await route.fetch()).ok()).toBe(true);
    await route.abort('internetdisconnected');
  });
  await pl.page.getByTestId('rmc-sch-go').click();
  await expect(pl.page.getByTestId('rmc-sch-go')).toHaveText(/try again/i);
  await expect(pl.page.getByTestId('rmc-sch-from')).toBeDisabled();
  await pl.page.unroute(scheduleUrl);
  await pl.page.getByTestId('rmc-sch-go').click(); await expect(pl.page.getByTestId('rmc-req-prod')).toHaveText('Scheduled');
  expect(scheduleKeys).toHaveLength(2);
  expect(scheduleKeys[0]).toBeTruthy();
  expect(scheduleKeys[1]).toBe(scheduleKeys[0]);
  const op = await open(browser, info, c, 'PMSUP', s.u('op'), '/rmc/batches?new=1'); const o = op.page; await expect(o.getByTestId('rmc-batch-form')).toBeVisible(); await o.getByTestId('rmc-batch-plant').selectOption({ index: 1 }); await o.getByTestId('rmc-batch-mix').selectOption({ index: 1 }); await o.getByTestId('rmc-batch-req').selectOption({ index: 1 }); await o.getByTestId('rmc-batch-time').fill(local(-1)); await o.getByTestId('rmc-batch-qty').fill('8'); await expect(o.getByTestId('rmc-batch-weights')).toBeVisible(); await o.getByTestId('rmc-batch-fill').click(); await o.getByTestId('rmc-batch-w-CEMENT').fill('2790'); await noOverflow(o); await shot(o, '3-new-batch', info); await o.getByTestId('rmc-batch-save').click();
  await expect(o.getByTestId('rmc-batch-object')).toBeVisible(); await expect(o.getByTestId('rmc-batch-object')).toHaveAttribute('data-flagged', 'true'); await shot(o, '4-batch-flagged', info);
  await o.goto('/rmc/delivery-tickets?new=1'); await o.getByTestId('rmc-tk-req').selectOption({ index: 1 }); await o.getByTestId('rmc-tk-batch').selectOption({ index: 1 }); await o.getByTestId('rmc-tk-truck').fill('MH12AB1234'); await o.getByTestId('rmc-tk-driver').fill('Ravi'); await o.getByTestId('rmc-tk-qty').fill('6'); await o.getByTestId('rmc-tk-save').click(); await expect(o.getByTestId('rmc-ticket-object')).toHaveAttribute('data-state', 'DISPATCHED'); const code = (await o.getByTestId('rmc-tk-qr').textContent()).trim(); const turl = o.url().replace(/^https?:\/\/[^/]+/, '');
  const rc = await open(browser, info, c, 'SE', s.u('se'), '/rmc/receipt'); const r = rc.page; await expect(r.getByTestId('rmc-rc-wait-row')).toHaveCount(1); await noOverflow(r); await shot(r, '5-receipt-list', info); await r.getByTestId('rmc-rc-code').fill(code); await r.getByTestId('rmc-rc-find').click(); await expect(r.getByTestId('rmc-receipt-form')).toBeVisible();
  await r.getByTestId('rmc-rc-slump').fill('105'); await r.getByTestId('rmc-rc-returned').fill('0.5'); await r.getByTestId('rmc-rc-reason').fill('Pump blocked'); await noOverflow(r); await shot(r, '6-receipt-form', info); await r.getByTestId('rmc-rc-save').click(); await expect(r.getByTestId('rmc-receipt-done')).toContainText('5.5');
  await o.goto(turl); await expect(o.getByTestId('rmc-tk-net')).toHaveText('5.5'); await o.getByTestId('rmc-submit').click(); await expect(o.getByTestId('rmc-ticket-object')).toHaveAttribute('data-status', 'SUBMITTED');
  const pa = await open(browser, info, c, 'PLANTMGR', s.u('pl'), turl); await pa.page.getByTestId('rmc-approve').click(); await expect(pa.page.getByTestId('rmc-ticket-object')).toHaveAttribute('data-status', 'APPROVED'); await shot(pa.page, '7-ticket-approved', info);
  await pa.page.goto('/rmc/consumption'); await expect(pa.page.getByTestId('rmc-consumption')).toBeVisible();
  const cement = pa.page.getByTestId('rmc-co-row').filter({ has: pa.page.getByRole('cell', { name: /^(Material )?Cement$/ }) });
  await expect(cement).toHaveAttribute('data-flagged', 'true');
  // The approved mix calls for 340 kg/m³ across 8 m³. The operator recorded 2790 kg.
  await expect(cement.getByRole('cell').nth(1)).toHaveText('2720');
  await expect(cement.getByRole('cell').nth(2)).toHaveText('2790');
  await expect(cement.getByRole('cell').nth(3)).toHaveText('70');
  await expect(pa.page.getByTestId('rmc-co-flagged')).toBeVisible(); await expect(pa.page.getByTestId('rmc-co-returns')).toContainText('0.5'); await noOverflow(pa.page); await shot(pa.page, '8-consumption', info);
  expect(errors, errors.join('\n')).toEqual([]);
});
