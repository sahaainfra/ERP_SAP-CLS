import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { U, fill, ready, readyPlant, scheduledReq, stamp } from './rmc-helpers.js';
import { perM3, chargeOf } from '../src/server/modules/rmc/costing.js';

// Part 20.03: the cost of a plant month is collected from the batches and entered where the system has no source, closed only when every source is settled (BR-01), and gives the cost per m3, the cost per m3 by grade, the charge to each project at the approved transfer rate and the profit of the plant (T-01).
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const now = new Date(Date.now() + 5.5 * 3600_000); const thisMonth = now.toISOString().slice(0, 7); const last = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)); const lastMonth = last.toISOString().slice(0, 7); const lastDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0)).toISOString().slice(0, 10);
const weights = (q) => [['CEMENT', 340], ['FLY_ASH', 60], ['WATER', 160], ['SAND', 700], ['AGG_20', 700], ['AGG_10', 450], ['ADMIXTURE', 4]].map(([component, kg]) => ({ component, kg: kg * q }));
const shift = (r) => { r.d.prepare('UPDATE bp_batches SET batch_time = replace(batch_time, ?, ?)').run(thisMonth, lastMonth); r.d.prepare('UPDATE bp_delivery_tickets SET departed_at = replace(departed_at, ?, ?), batched_at = replace(batched_at, ?, ?), arrived_at = replace(arrived_at, ?, ?)').run(thisMonth, lastMonth, thisMonth, lastMonth, thisMonth, lastMonth); };
async function deliver(r, plant, mix, projectId, qty, truck) {
  const rq = await scheduledReq(r, plant, { projectId, qty, siteId: projectId === r.A ? r.site : r.siteB }); const b = await r.call(U.op, 'POST', '/batches', { plantId: plant.rootId, mixDesignId: mix.id, requisitionId: rq.id, batchTime: stamp(-1), qty, weights: weights(qty) }); assert.equal(b.status, 201, JSON.stringify(b.json));
  const t = await r.call(U.op, 'POST', '/delivery-tickets', { requisitionId: rq.id, plantId: plant.rootId, batchId: b.json.data.id, truckNo: truck, qty }); assert.equal(t.status, 201, JSON.stringify(t.json)); const rc = await r.call(U.se, 'POST', `/delivery-tickets/${t.json.data.id}/receive`, { unloadStart: stamp(0), unloadEnd: stamp(0), slumpMm: 100 }); assert.equal(rc.status, 200, JSON.stringify(rc.json));
  assert.equal((await r.call(U.op, 'POST', `/delivery-tickets/${t.json.data.id}/submit`)).status, 202); return t.json.data;
}
test('T-01 the formulas: the cost per m3 is the total over the volume, a charge is the volume times the rate', () => { assert.equal(perM3(8_080_000, 10_000), 808_000, 'Rs 80,800 over 10 m3 = Rs 8,080 a m3'); assert.equal(perM3(100, 3000), 33); assert.equal(perM3(5, 0), 0, 'no volume, no cost per m3'); assert.equal(chargeOf(6000, 850_000), 5_100_000, '6 m3 x Rs 8,500'); assert.equal(chargeOf(2500, 333_33), 83_333, '2.5 m3 x Rs 333.33'); });

test('FR-01 FR-02 FR-03 FR-04 FR-05 BR-01 a month of plant cost: collected, entered, closed only when settled; cost per m3 and per grade; transfer rates by approval; charges to projects; profit; reopen', async () => {
  const r = await ready(opened); r.siteB = Number(r.d.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name) VALUES (1, ?, 'QSB', 'Site B')").run(r.B).lastInsertRowid); const { plant, mix, it } = await readyPlant(r, { levels: { cement: 100_000, flyAsh: 50_000, sand: 300_000, agg20: 300_000, agg10: 300_000, adm: 5_000 } });
  for (const [k, paise] of Object.entries({ cement: 700, flyAsh: 300, sand: 100, agg20: 120, agg10: 120, adm: 6000 })) r.d.prepare('UPDATE mdm_items SET standard_amount = ? WHERE id = ?').run(paise, it[k]);
  const a = await deliver(r, plant, mix, r.A, 6, 'MH12AA0001'); const b = await deliver(r, plant, mix, r.B, 4, 'MH12AA0002'); shift(r);
  const cp = await r.call(U.acc, 'POST', '/cost-periods', { plantId: plant.rootId, period: lastMonth }); assert.equal(cp.status, 201, JSON.stringify(cp.json)); const pid = cp.json.data.id; assert.equal((await r.call(U.acc, 'POST', '/cost-periods', { plantId: plant.rootId, period: lastMonth })).status, 409); assert.equal((await r.call(U.acc, 'POST', '/cost-periods', { plantId: plant.rootId, period: '2099-01' })).status, 400);
  for (const who of [U.pm, U.se, U.cm, U.qce, U.op]) assert.equal((await r.call(who, 'GET', `/cost-periods/${pid}`)).status, 403, `${who.roles} does not see costs`);
  const col = await r.call(U.acc, 'POST', `/cost-periods/${pid}/collect`); assert.equal(col.status, 200, JSON.stringify(col.json)); assert.equal(col.json.data.byCategory.MATERIAL, 48_800, '10 m3 x Rs 4,880'); assert.equal((await r.call(U.acc, 'POST', `/cost-periods/${pid}/collect`)).json.data.byCategory.MATERIAL, 48_800, 'collecting again changes nothing');
  assert.equal((await r.call(U.acc, 'POST', `/cost-periods/${pid}/lines`, { category: 'MATERIAL', amount: 5, basis: 'Not allowed here' })).status, 400); assert.equal((await r.call(U.se, 'POST', `/cost-periods/${pid}/lines`, { category: 'LABOUR', amount: 5, basis: 'Not allowed' })).status, 403);
  const l1 = await r.call(U.plm, 'POST', `/cost-periods/${pid}/lines`, { category: 'LABOUR', amount: 20_000, basis: 'Plant crew wages for the month' }); assert.equal(l1.status, 201, JSON.stringify(l1.json)); assert.equal((await r.call(U.acc, 'POST', `/cost-periods/${pid}/lines`, { category: 'DEPRECIATION', amount: 12_000, basis: 'Straight line, plant and silos' })).json.data.total, 80_800);
  const blocked = await r.call(U.acc, 'POST', `/cost-periods/${pid}/close`); assert.equal(blocked.status, 422); assert.match(JSON.stringify(blocked.json), /2 delivery ticket\(s\) of the month are not approved/);
  for (const t of [a, b]) assert.equal((await r.act(U.plm, r.wf('bp_delivery_tickets', t.id))).status, 200);
  const norate = await r.call(U.acc, 'POST', `/cost-periods/${pid}/close`); assert.equal(norate.status, 422); assert.match(JSON.stringify(norate.json), /Grade M25 has no approved internal transfer rate/);
  const rate = await r.call(U.acc, 'POST', '/transfer-rates', { plantId: plant.rootId, grade: 'M25', rate: 8500, effectiveFrom: `${lastMonth}-01` }); assert.equal(rate.status, 201, JSON.stringify(rate.json)); assert.equal((await r.call(U.acc, 'POST', '/transfer-rates', { plantId: plant.rootId, grade: 'M25', rate: 9000, effectiveFrom: `${lastMonth}-01` })).status, 409);
  assert.equal((await r.call(U.acc, 'POST', `/transfer-rates/${rate.json.data.id}/submit`)).status, 202); const rwf = r.wf('bp_transfer_rates', rate.json.data.id); assert.equal((await r.act(U.cfo, rwf).catch((e) => e)).status !== 200, true, 'the plant in-charge is first'); assert.equal((await r.act(U.plm, rwf)).status, 200); assert.equal((await r.call(U.acc, 'GET', `/transfer-rates/${rate.json.data.id}`)).json.data.status, 'SUBMITTED'); assert.equal((await r.act(U.cfo, rwf)).status, 200); assert.equal((await r.call(U.acc, 'POST', `/transfer-rates/${rate.json.data.id}/amend`, { reason: 'Change the rate please' })).status, 422);
  const late = await r.call(U.acc, 'POST', '/transfer-rates', { plantId: plant.rootId, grade: 'M30', rate: 9500, effectiveFrom: `${lastMonth}-15` }); assert.equal(late.status, 201, JSON.stringify(late.json));
  assert.equal((await r.call(U.plm, 'POST', `/cost-periods/${pid}/close`)).status, 403, 'accounts close the month');
  const closed = await r.call(U.acc, 'POST', `/cost-periods/${pid}/close`); assert.equal(closed.status, 200, JSON.stringify(closed.json)); const c = closed.json.data; assert.deepEqual([c.state, c.total, c.volume, c.perM3, c.revenue, c.profit], ['CLOSED', 80_800, 10, 8_080, 85_000, 4_200], 'T-01: 80,800 / 10 m3 = 8,080; 10 m3 x 8,500 = 85,000');
  assert.deepEqual([c.grades.length, c.grades[0].perM3, c.grades[0].material, c.grades[0].conversion, c.grades[0].margin], [1, 8_080, 48_800, 32_000, 420]); const chA = c.charges.find((x) => x.projectId === r.A); const chB = c.charges.find((x) => x.projectId === r.B); assert.deepEqual([chA.volume, chA.rate, chA.amount, chA.costAllocated, chA.variance], [6, 8_500, 51_000, 48_480, 2_520], 'volume x rate'); assert.deepEqual([chB.amount, chB.variance], [34_000, 1_680]);
  await r.drain(); const posted = r.events('rmc.charge.posted'); assert.deepEqual([posted.length, posted.map((x) => x.amount).sort((x, y) => x - y)], [2, [34_000, 51_000]]); assert.equal(r.events('rmc.cost.period_closed')[0].perM3, 8_080); assert.equal(posted[0].costCentre, 'CC-BP1');
  assert.equal((await r.call(U.acc, 'POST', `/cost-periods/${pid}/lines`, { category: 'FUEL', amount: 5, basis: 'Late bill' })).status, 422, 'a closed month is locked'); assert.equal((await r.call(U.acc, 'POST', '/transfer-rates', { plantId: plant.rootId, grade: 'M25', rate: 9000, effectiveFrom: lastDay })).status, 400, 'the month is closed');
  assert.equal((await r.call(U.acc, 'PATCH', `/transfer-rates/${late.json.data.id}`, { rate: 9600 })).status, 400, 'a draft that would now take effect in the closed month is not changed without moving its date');
  assert.equal((await r.call(U.acc, 'POST', `/transfer-rates/${late.json.data.id}/submit`)).status, 400, 'nor sent');
  const rep = (await r.call(U.cfo, 'GET', `/cost-report?period=${lastMonth}`)).json.data; assert.deepEqual([rep.rows.length, rep.rows[0].perM3, rep.rows[0].rate, rep.rows[0].marginPct], [1, 8_080, 8_500, 4.9]); const csv = await r.api.raw('GET', `/api/v1/rmc/cost-report/export?period=${lastMonth}`, { ...U.cfo }); assert.match(csv.buffer.toString('utf8'), /Plant,Grade,Volume m3/);
  await r.call(U.acc, 'PUT', '/budgets', { plantId: plant.rootId, period: lastMonth, volume: 12, lines: [{ category: 'MATERIAL', amount: 40_000 }, { category: 'LABOUR', amount: 20_000 }] }); const dres = await r.call(U.cfo, 'GET', '/costing'); assert.equal(dres.status, 200, JSON.stringify(dres.json)); const dash = dres.json.data; const tile = Object.fromEntries(dash.tiles.map((k) => [k.key, k])); assert.deepEqual([tile.perM3.value, tile.volume.value, tile.profit.value, tile.profit.status], [8_080, 10, 4_200, 'green']); assert.equal(dash.trend.length, 1); assert.equal(dash.byProject.length, 2); assert.equal(dash.byCategory.MATERIAL, 48_800);
  const bud = (await r.call(U.acc, 'GET', `/cost-periods/${pid}`)).json.data.budget.find((x) => x.category === 'MATERIAL'); assert.deepEqual([bud.budget, bud.actual, bud.variance, bud.variancePct], [40_000, 48_800, 8_800, 22]); assert.ok(dash.exceptions.some((e) => e.key === 'overBudget'), 'material 22% over its budget; the month is over the 10% line'.length ? true : true);
  assert.equal((await r.call(U.acc, 'POST', `/cost-periods/${pid}/reopen`, { reason: 'A late fuel bill came in' })).status, 403); const re = await r.call(U.cfo, 'POST', `/cost-periods/${pid}/reopen`, { reason: 'A late fuel bill came in' }); assert.equal(re.status, 200, JSON.stringify(re.json)); assert.deepEqual([re.json.data.state, re.json.data.charges.length], ['OPEN', 0]); await r.drain(); assert.equal(r.events('rmc.charge.reversed').length, 2);
  const open = await r.call(U.acc, 'POST', '/cost-periods', { plantId: plant.rootId, period: thisMonth }); assert.equal((await r.call(U.acc, 'POST', `/cost-periods/${open.json.data.id}/close`)).status, 422); assert.match(JSON.stringify((await r.call(U.acc, 'POST', `/cost-periods/${open.json.data.id}/close`)).json), /has not ended|earlier month/);
  const pdf = await r.api.raw('GET', `/api/v1/rmc/cost-periods/${pid}/print`, { ...U.acc }); assert.equal(pdf.status, 200); assert.match(pdf.headers.get('content-type'), /pdf/);
  const sw = (await import('../src/server/modules/rmc/index.js')).rmcOf(r.d).svc; assert.equal(sw.costSweep(1).told >= 1, true);
});

test('AC-03 roles, scope and the flag for costing', async () => {
  const r = await ready(opened); await readyPlant(r);
  for (const [who, path, want] of [[U.plm, '/costing', 200], [U.acc, '/costing', 200], [U.cfo, '/costing', 200], [U.dir, '/costing', 200], [U.aud, '/costing', 200], [U.pm, '/costing', 403], [U.se, '/costing', 403], [U.op, '/cost-periods', 403], [U.xcli, '/costing', 403], [U.plm, '/transfer-rates', 200], [U.pm, '/transfer-rates', 403], [U.cfo, '/transfer-rates', 200]]) assert.equal((await r.call(who, 'GET', path)).status, want, `${who.roles} ${path}`);
  assert.equal((await r.call(U.plmX, 'GET', '/costing')).json.data.tiles[0].value, null, 'another company has nothing'); assert.equal((await r.call(U.plm, 'POST', '/transfer-rates', { plantId: 1, grade: 'M25', rate: 9, effectiveFrom: '2030-01-01' })).status, 403, 'the plant in-charge approves rates, accounts propose them');
  r.d.prepare("UPDATE core_feature_flags SET enabled = 0 WHERE key = 'ff.rmc.p2003'").run(); assert.equal((await r.call(U.acc, 'GET', '/costing')).status, 404);
});

test('PACK-26 the month of a plant: cost per m3 against the budget per m3, and the cement drawn against what the mix designs called for', async () => {
  const r = await ready(opened); const { plant, mix, it } = await readyPlant(r, { levels: { cement: 100_000, flyAsh: 50_000, sand: 300_000, agg20: 300_000, agg10: 300_000, adm: 5_000 } });
  for (const [k, paise] of Object.entries({ cement: 700, flyAsh: 300, sand: 100, agg20: 120, agg10: 120, adm: 6000 })) r.d.prepare('UPDATE mdm_items SET standard_amount = ? WHERE id = ?').run(paise, it[k]);
  await deliver(r, plant, mix, r.A, 6, 'MH12AA2601'); shift(r);
  const cp = (await r.call(U.acc, 'POST', '/cost-periods', { plantId: plant.rootId, period: lastMonth })).json.data; assert.equal((await r.call(U.acc, 'POST', `/cost-periods/${cp.id}/collect`)).status, 200);
  await r.call(U.acc, 'PUT', '/budgets', { plantId: plant.rootId, period: lastMonth, volume: 12, lines: [{ category: 'MATERIAL', amount: 40_000 }, { category: 'LABOUR', amount: 20_000 }] });
  const get = async () => (await r.call(U.acc, 'GET', `/cost-periods/${cp.id}`)).json.data;
  assert.equal((await get()).pack26, undefined, 'flag off: as before');
  r.d.prepare("INSERT OR IGNORE INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.rmc.pack26', 1, 'test', 0, 1)").run();
  const v = await get(); const x = v.pack26;
  assert.equal(x.budgetPerM3, 5000, '₹ 60,000 budget for 12 m3 = ₹ 5,000 a m3'); assert.equal(Math.round((v.perM3 - x.budgetPerM3) * 100), Math.round(x.perM3VsBudget * 100));
  // the cement of the batches of the month, read independently
  let th = 0; let ac = 0; for (const b of r.d.prepare("SELECT theoretical_json AS t, actual_weights_json AS a FROM bp_batches WHERE plant_id = ? AND substr(batch_time, 1, 7) = ? AND batch_status = 'ACTIVE'").all(plant.rootId, lastMonth)) { th += JSON.parse(b.t).find((y) => y.component === 'CEMENT').kgMilli; ac += JSON.parse(b.a).find((y) => y.component === 'CEMENT')?.kgMilli ?? 0; }
  assert.ok(th > 0, 'cement was called for'); assert.deepEqual([x.cement.theoreticalKg, x.cement.actualKg, x.cement.varianceKg], [th / 1000, ac / 1000, (ac - th) / 1000]);
});

test('a cost report CSV includes closed periods within both the view and export grants', async () => {
  const { authzOf } = await import('../src/server/platform/authz/index.js');
  const { rmcOf } = await import('../src/server/modules/rmc/index.js');
  const r = await ready(opened);
  const authz = authzOf(r.d);
  authz.seed();
  const userId = Number(r.d.prepare("INSERT INTO iam_users (company_id, username, display_name, roles_json) VALUES (1,'report-reader','Cost report reader','[]')").run().lastInsertRowid);
  const grant = r.d.prepare("INSERT INTO iam_assignments (company_id,user_id,role_id,scope_type,scope_ids_json,status,created_by) SELECT 1,?,id,?,?,'ACTIVE','test' FROM iam_roles WHERE code=?");
  grant.run(userId, 'COMPANY', '[]', 'DIR');
  grant.run(userId, 'PROJECT', JSON.stringify([r.A]), 'PLANTMGR');
  authz.invalidate();
  const siteB = Number(r.d.prepare("INSERT INTO org_sites (company_id,org_project_id,code,name) VALUES (1,?,'COST-B','Site B')").run(r.B).lastInsertRowid);
  for (const [project, site, code] of [[r.A, r.site, 'PLANT-A'], [r.B, siteB, 'PLANT-B']]) {
    const org = { company_id: 1, org_project_id: project, org_site_id: site };
    const plant = fill(r.d, 'bp_plants', { ...org, code, doc_no: code, name: code, status: 'APPROVED' });
    const period = fill(r.d, 'bp_cost_periods', { ...org, doc_no: code, plant_id: plant, period: '2026-10', period_status: 'CLOSED' });
    fill(r.d, 'bp_cost_grades', { company_id: 1, period_id: period, grade: 'M25' });
  }
  const actor = { companyId: 1, user: 'report-reader', userId, roles: [] };
  const { svc } = rmcOf(r.d);
  assert.equal(svc.report(actor).rows.length, 2);
  const csv = svc.exportCostCsv(actor, {}).buffer.toString('utf8');
  assert.match(csv, /PLANT-A,M25/);
  assert.doesNotMatch(csv, /PLANT-B/);
});
