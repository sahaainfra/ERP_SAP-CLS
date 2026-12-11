import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { U, ready, readyPlant, items, plantBody, approvedPlant, mixBody, M25 } from './rmc-helpers.js';
import { fill } from './qa-helpers.js';
import { authzOf } from '../src/server/platform/authz/index.js';
import { rmcOf } from '../src/server/modules/rmc/index.js';
import { computeMix, targetMean, fckOf } from '../src/server/modules/rmc/mix.js';

// Part 20.01: the plant master with silos, scales and calibration; reassignment only by approval; mix designs with proportions that must add up to 1 m3 (T-01), trials, approval by quality and versions with effective dates (BR-01).
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const plus = (n) => new Date(Date.now() + 5.5 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);

test('T-01 the proportions of 1 m3 turn into absolute volumes: cement 340 kg at 3.15 is 107.9 litres, the total with air is 1 m3 within the tolerance', () => {
  const m = computeMix([{ component: 'CEMENT', qty: 340 }, { component: 'FLY_ASH', qty: 60 }, { component: 'WATER', qty: 160 }, { component: 'SAND', qty: 700 }, { component: 'AGG_20', qty: 700 }, { component: 'AGG_10', qty: 450 }, { component: 'ADMIXTURE', qty: 4 }], { airPct: 1, tolerancePct: 2 });
  assert.equal(m.lines[0].volumePpm, 107937, '340 / 3.15'); assert.equal(m.binderMilli, 400_000); assert.equal(m.wcMilli, 400, '160 / 400 = 0.40'); assert.ok(m.withinTolerance, `${m.deviationPct}% off`);
  const bad = computeMix([{ component: 'CEMENT', qty: 340 }, { component: 'WATER', qty: 160 }, { component: 'SAND', qty: 400 }, { component: 'AGG_20', qty: 600 }], { airPct: 1, tolerancePct: 2 }); assert.equal(bad.withinTolerance, false, 'a mix that is short of 1 m3'); assert.ok(bad.deviationPct > 20);
  assert.equal(targetMean('M25'), 31.6, 'fck 25 + 1.65 x 4'); assert.equal(targetMean('M40'), 48.25); assert.equal(fckOf('M30'), 30); assert.equal(computeMix([{ component: 'WATER', qty: 100 }]).wcMilli, 0, 'no binder, no ratio');
});

test('FR-01 FR-02 the plant: master data, silos with materials, scales with calibration, approval by the project manager, locked when approved, reassignment only by an approved amendment', async () => {
  const r = await ready(opened); const it = items(r); const b = plantBody(r);
  assert.equal((await r.call(U.se, 'POST', '/plants', b)).status, 403); assert.equal((await r.call(U.plm, 'POST', '/plants', { ...b, projectId: 999999 })).status, 404, 'a project outside the scope'); assert.equal((await r.call(U.plm, 'POST', '/plants', { ...b, siteId: 999999 })).status, 400); assert.equal((await r.call(U.plm, 'POST', '/plants', { ...b, equipmentId: 999999 })).status, 400);
  const c = await r.call(U.plm, 'POST', '/plants', b); assert.equal(c.status, 201, JSON.stringify(c.json)); const p = c.json.data; assert.deepEqual([p.status, p.capacityM3h, p.versionNo], ['DRAFT', 60, 1]); assert.equal((await r.call(U.plm, 'POST', '/plants', { ...b, name: 'Dup' })).status, 409, 'the code is unique');
  const si = await r.call(U.plm, 'POST', `/plants/${p.rootId}/silos`, { code: 'S1', itemId: it.cement, capacity: 100_000, level: 40_000 }); assert.equal(si.status, 201, JSON.stringify(si.json)); assert.equal(si.json.data.silos[0].levelPct, 40); assert.equal((await r.call(U.plm, 'POST', `/plants/${p.rootId}/silos`, { code: 's1', itemId: it.cement, capacity: 1 })).status, 409); assert.equal((await r.call(U.plm, 'POST', `/plants/${p.rootId}/silos`, { code: 'S2', itemId: it.cement, capacity: 10, level: 20 })).status, 400, 'level above capacity'); assert.equal((await r.call(U.plm, 'POST', `/plants/${p.rootId}/silos`, { code: 'S3', itemId: 999999, capacity: 10 })).status, 400);
  const silo = si.json.data.silos[0]; assert.equal((await r.call(U.plm, 'POST', `/silos/${silo.id}/level`, { level: 50_000 })).status, 400, 'a reason is needed'); const lv = await r.call(U.plm, 'POST', `/silos/${silo.id}/level`, { level: 55_000, reason: 'Dip reading after delivery' }); assert.equal(lv.json.data.silos[0].level, 55_000); assert.equal((await r.call(U.plm, 'PATCH', `/silos/${silo.id}`, { itemId: it.sand })).status, 400, 'empty the silo before changing the material');
  const sc = await r.call(U.op, 'POST', `/plants/${p.rootId}/scales`, { code: 'W1', scaleType: 'CEMENT', capacity: 1000, calibratedOn: plus(-300), calibrationDue: plus(-5), certificateRef: 'CAL-1' }); assert.equal(sc.status, 201, JSON.stringify(sc.json)); assert.equal(sc.json.data.scales[0].state, 'OVERDUE'); assert.equal((await r.call(U.op, 'POST', `/plants/${p.rootId}/scales`, { code: 'W2', scaleType: 'WATER', calibratedOn: plus(0), calibrationDue: plus(-1) })).status, 400);
  const up = await r.call(U.op, 'PATCH', `/scales/${sc.json.data.scales[0].id}`, { calibratedOn: plus(0), calibrationDue: plus(180) }); assert.equal(up.json.data.scales[0].state, 'OK'); await r.drain(); assert.equal(r.events('rmc.scale.calibrated').length, 1); assert.equal((await r.call(U.se, 'PATCH', `/scales/${sc.json.data.scales[0].id}`, { capacity: 5 })).status, 403);
  const sub = await r.call(U.plm, 'POST', `/plants/${p.id}/submit`); assert.equal(sub.status, 202, JSON.stringify(sub.json)); const wf = r.wf('bp_plants', p.id);
  assert.equal((await r.call(U.plm, 'PATCH', `/plants/${p.id}`, { name: 'x1' })).status, 409, 'locked while it waits');
  assert.equal((await r.act(U.pm, wf)).status, 200); const ap = (await r.call(U.plm, 'GET', `/plants/${p.id}`)).json.data; assert.deepEqual([ap.status, ap.usable], ['APPROVED', true]); await r.drain(); assert.equal(r.events('rmc.plant.approved').length, 1);
  assert.equal((await r.call(U.plm, 'PATCH', `/plants/${p.id}`, { costCentre: 'CC-X' })).status, 409, 'approved: changed only by amendment'); assert.equal((await r.call(U.se, 'POST', `/plants/${p.id}/amend`, { reason: 'Move the plant to tower B' })).status, 403);
  const am = await r.call(U.plm, 'POST', `/plants/${p.id}/amend`, { reason: 'Move the plant to tower B' }); assert.equal(am.status, 200, JSON.stringify(am.json)); assert.deepEqual([am.json.data.versionNo, am.json.data.status, am.json.data.rootId], [2, 'DRAFT', p.rootId]); assert.equal((await r.call(U.plm, 'POST', `/plants/${p.id}/amend`, { reason: 'Again please' })).status, 409, 'one open amendment');
  assert.equal((await r.call(U.plm, 'PATCH', `/plants/${am.json.data.id}`, { projectId: r.B, siteId: r.site })).status, 400, 'the site belongs to the first project'); const site2 = Number(r.d.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name) VALUES (1, ?, 'QS2', 'Site B')").run(r.B).lastInsertRowid);
  const ch = await r.call(U.plm, 'PATCH', `/plants/${am.json.data.id}`, { projectId: r.B, siteId: site2, costCentre: 'CC-B' }); assert.equal(ch.status, 200, JSON.stringify(ch.json)); assert.equal((await r.call(U.plm, 'GET', `/plants/${p.id}`)).json.data.projectId, r.A, 'the old version stays in force');
  assert.equal((await r.call(U.plm, 'POST', `/plants/${am.json.data.id}/submit`)).status, 202); assert.equal((await r.act(U.pm, r.wf('bp_plants', am.json.data.id))).status, 200); assert.equal((await r.call(U.plm, 'GET', `/plants/${p.id}`)).json.data.status, 'SUPERSEDED'); const cur = (await r.call(U.plm, 'GET', `/plants/${am.json.data.id}`)).json.data; assert.deepEqual([cur.status, cur.projectId, cur.costCentre, cur.silos.length, cur.scales.length], ['APPROVED', r.B, 'CC-B', 1, 1], 'the silos and scales stay with the plant');
  await r.drain(); const ev = r.events('rmc.plant.reassigned'); assert.deepEqual([ev.length, ev[0].projectId, ev[0].costCentre], [1, r.B, 'CC-B']); const lst = (await r.call(U.plm, 'GET', '/plants')).json.data; assert.equal(lst.filter((x) => x.code === p.code).length, 1, 'only the current version is listed');
});

test('FR-03 FR-04 BR-01 the mix design: proportions checked on the server, item links, trials against the target mean, approval by quality, only an approved mix inside its dates can be used', async () => {
  const r = await ready(opened); const it = items(r); const plant = await approvedPlant(r); const body = mixBody(r, plant, it);
  const chk = (await r.call(U.plm, 'POST', '/mix-designs/check', { grade: 'M25', proportions: M25(it) })).json.data; assert.deepEqual([chk.wcRatio, chk.binder, chk.withinTolerance, chk.targetMean], [0.4, 400, true, 31.6]);
  const dup = [...M25(it), { component: 'WATER', qty: 5 }]; assert.equal((await r.call(U.plm, 'POST', '/mix-designs', { ...body, proportions: dup })).status, 400, 'a material appears twice'); assert.equal((await r.call(U.se, 'POST', '/mix-designs', body)).status, 403); assert.equal((await r.call(U.plm, 'POST', '/mix-designs', { ...body, plantId: 999999 })).status, 404);
  assert.equal((await r.call(U.plm, 'POST', '/mix-designs', { ...body, proportions: [{ component: 'CEMENT', itemId: 999999, qty: 340 }, ...M25(it).slice(1)] })).status, 400, 'item not in the item master');
  const short = await r.call(U.plm, 'POST', '/mix-designs', { ...body, proportions: M25(it, { SAND: { qty: 400 } }) }); assert.equal(short.status, 201, 'a draft may be incomplete'); const bad = await r.call(U.plm, 'POST', `/mix-designs/${short.json.data.id}/submit`); assert.equal(bad.status, 400); assert.match(JSON.stringify(bad.json), /1 m3 within 2%/);
  const hi = await r.call(U.plm, 'POST', '/mix-designs', { ...body, proportions: M25(it, { WATER: { qty: 260 }, SAND: { qty: 600 } }) }); assert.match(JSON.stringify((await r.call(U.plm, 'POST', `/mix-designs/${hi.json.data.id}/submit`)).json), /water-binder ratio 0.650 is above the limit 0.6/);
  const noItem = await r.call(U.plm, 'POST', '/mix-designs', { ...body, proportions: M25(it, { CEMENT: { itemId: null } }) }); assert.match(JSON.stringify((await r.call(U.plm, 'POST', `/mix-designs/${noItem.json.data.id}/submit`)).json), /Link Cement to an item/);
  const weak = await r.call(U.plm, 'POST', '/mix-designs', { ...body, trials: [{ date: '2026-10-01', cube28: 28 }] }); assert.match(JSON.stringify((await r.call(U.plm, 'POST', `/mix-designs/${weak.json.data.id}/submit`)).json), /below the target mean 31.6/); const none = await r.call(U.plm, 'POST', '/mix-designs', { ...body, trials: [] }); assert.match(JSON.stringify((await r.call(U.plm, 'POST', `/mix-designs/${none.json.data.id}/submit`)).json), /trial mix/);
  const nod = await r.call(U.plm, 'POST', '/mix-designs', { ...body, effectiveFrom: null }); assert.match(JSON.stringify((await r.call(U.plm, 'POST', `/mix-designs/${nod.json.data.id}/submit`)).json), /date the mix design takes effect/);
  const c = await r.call(U.plm, 'POST', '/mix-designs', body); assert.equal(c.status, 201, JSON.stringify(c.json)); const m = c.json.data; assert.deepEqual([m.status, m.versionNo, m.wcRatio, m.usable], ['DRAFT', 1, 0.4, false]); assert.equal(r.d.prepare('SELECT COUNT(*) AS n FROM bp_mix_designs').get().n > 0, true);
  const mx = (await import('../src/server/modules/rmc/index.js')).rmcOf(r.d).svc.mixes; assert.equal(mx.usable(1, m.id).ok, false, 'a draft cannot be produced');
  assert.equal((await r.call(U.plm, 'POST', `/mix-designs/${m.id}/submit`)).status, 202); const wf = r.wf('bp_mix_designs', m.id); assert.equal((await r.call(U.qce, 'POST', `/mix-designs/${m.id}/amend`, { reason: 'Change before approval' })).status, 403);
  assert.equal((await r.act(U.qce, wf)).status, 200); assert.equal((await r.call(U.plm, 'GET', `/mix-designs/${m.id}`)).json.data.status, 'SUBMITTED', 'the quality control manager is next'); assert.equal((await r.act(U.qcm, wf)).status, 200);
  const ap = (await r.call(U.plm, 'GET', `/mix-designs/${m.id}`)).json.data; assert.deepEqual([ap.status, ap.usable], ['APPROVED', true]); assert.equal(mx.usable(1, m.id).ok, true); assert.equal(mx.usable(1, m.id, '2025-01-01').ok, false, 'before its effective date'); assert.equal(mx.forProduction(1, plant.rootId, 'M25').length, 1); assert.equal(mx.forProduction(1, plant.rootId, 'M30').length, 0);
  const th = mx.theoretical(mx.usable(1, m.id).row, 7.5); assert.equal(th.find((x) => x.component === 'CEMENT').kg, 2550, '340 kg x 7.5 m3'); await r.drain(); const ev = r.events('rmc.mix_design.approved'); assert.deepEqual([ev.length, ev[0].grade, ev[0].lines.length], [1, 'M25', 7]);
  assert.equal((await r.call(U.plm, 'PATCH', `/mix-designs/${m.id}`, { slumpMm: 120 })).status, 409, 'approved: locked');
  const am = await r.call(U.plm, 'POST', `/mix-designs/${m.id}/amend`, { reason: 'Less cement, more fly ash' }); assert.equal(am.status, 200); assert.deepEqual([am.json.data.versionNo, am.json.data.code], [2, m.code]); const nv = await r.call(U.plm, 'PATCH', `/mix-designs/${am.json.data.id}`, { proportions: M25(it, { CEMENT: { qty: 320 }, FLY_ASH: { qty: 80 } }), effectiveFrom: plus(10) }); assert.equal(nv.status, 200, JSON.stringify(nv.json));
  assert.equal((await r.call(U.plm, 'POST', `/mix-designs/${am.json.data.id}/submit`)).status, 202); const w2 = r.wf('bp_mix_designs', am.json.data.id); assert.equal((await r.act(U.qce, w2)).status, 200); assert.equal((await r.act(U.qcm, w2)).status, 200);
  assert.equal(mx.usable(1, m.id).ok, true, 'version 1 stays usable until version 2 takes effect'); assert.equal(mx.usable(1, am.json.data.id).ok, false, 'version 2 is not yet in effect'); assert.equal(mx.usable(1, m.id, plus(11)).ok, false, 'after the change over'); assert.equal(mx.usable(1, am.json.data.id, plus(11)).ok, true); assert.equal(mx.forProduction(1, plant.rootId, 'M25', plus(11))[0].version_no, 2);
});

test('AC-03 consultant approval when the company asks; self-approval blocked; import, export and print; roles, scope and the flag', async () => {
  const r = await ready(opened); const it = items(r); const plant = await approvedPlant(r); r.setParam('rmc.mix.consultant_approval', 'true', 'boolean');
  const c = await r.call(U.plm, 'POST', '/mix-designs', mixBody(r, plant, it)); const id = c.json.data.id; assert.equal((await r.call(U.plm, 'POST', `/mix-designs/${id}/submit`)).status, 202); const wf = r.wf('bp_mix_designs', id);
  assert.equal((await r.act(U.qce, wf)).status, 200); assert.equal((await r.act(U.qcm, wf)).status, 200); assert.equal((await r.call(U.plm, 'GET', `/mix-designs/${id}`)).json.data.status, 'SUBMITTED', 'the consultant is last'); assert.equal((await r.act(U.xcon, wf)).status, 200); assert.equal((await r.call(U.plm, 'GET', `/mix-designs/${id}`)).json.data.status, 'APPROVED');
  const c2 = await r.call(U.qce, 'POST', '/mix-designs', mixBody(r, plant, it)); assert.equal(c2.status, 403, 'the quality engineer approves, he does not prepare'); r.setParam('rmc.mix.consultant_approval', 'false', 'boolean');
  const imp = await r.call(U.plm, 'POST', '/plants/import', { rows: [{ code: 'IMP1', name: 'Imported plant', projectCode: 'QA1', siteCode: 'QS1', capacityM3h: 30, costCentre: 'CC-I' }, { code: 'IMP2', name: 'Bad', projectCode: 'NOPE', siteCode: 'QS1' }] }); assert.deepEqual([imp.json.data.created, imp.json.data.failed], [1, 1]);
  const mi = await r.call(U.plm, 'POST', '/mix-designs/import', { rows: [{ plantCode: plant.code, grade: 'M20', slumpMm: 100, cement: 320, cementItem: r.d.prepare('SELECT code FROM mdm_items WHERE id = ?').get(it.cement).code, water: 176, sand: 720, agg20: 800, agg10: 400 }, { plantCode: 'NOPE', grade: 'M20' }] }); assert.deepEqual([mi.json.data.created, mi.json.data.failed], [1, 1], JSON.stringify(mi.json));
  const csv = await r.api.raw('GET', '/api/v1/rmc/plants/export', { ...U.plm }); assert.equal(csv.status, 200); assert.match(csv.buffer.toString('utf8'), /Plant,Name,Project/); assert.equal((await r.call(U.se, 'GET', '/plants/export')).status, 403);
  const pdf = await r.api.raw('GET', `/api/v1/rmc/mix-designs/${id}/print`, { ...U.qcm }); assert.equal(pdf.status, 200); assert.match(pdf.headers.get('content-type'), /pdf/); assert.equal((await r.api.raw('GET', `/api/v1/rmc/plants/${plant.id}/print`, { ...U.pm })).status, 200);
  const h = (await r.call(U.plm, 'GET', `/mix-designs/${id}/history`)).json.data; assert.ok(h.approvals.length >= 3 && h.audit.length >= 2);
  for (const [who, path, want] of [[U.plm, '/plants', 200], [U.pm, '/plants', 200], [U.se, '/plants', 200], [U.qcm, '/mix-designs', 200], [U.acc, '/plants', 200], [U.cfo, '/plants', 200], [U.acc, '/mix-designs', 403], [U.prm, '/plants', 403], [U.sk, '/plants', 403], [U.xcli, '/plants', 403], [U.hsee, '/mix-designs', 403]]) assert.equal((await r.call(who, 'GET', path)).status, want, `${who.roles} ${path}`);
  assert.equal((await r.call(U.plmX, 'GET', `/plants/${plant.id}`)).status, 404, 'another company sees nothing'); assert.equal((await r.call(U.plmX, 'GET', '/plants')).json.data.length, 0);
  assert.equal((await r.call(U.plm, 'POST', '/plants', plantBody(r, { code: 'SAME', name: 'Same' }), { 'content-type': 'application/json' })).status, 400, 'an idempotency key is required');
  r.d.prepare("UPDATE core_feature_flags SET enabled = 0 WHERE key = 'ff.rmc.p2001'").run(); assert.equal((await r.call(U.plm, 'GET', '/plants')).status, 404);
});

test('PACK-26 the downtime log of a batching plant: the breakdowns of its machine with the hours it was down, closed and open (ff.rmc.pack26)', async () => {
  const { fill } = await import('./qa-helpers.js');
  const r = await ready(opened); const { plant } = await readyPlant(r); const d = r.d;
  const eq = fill(d, 'plt_equipment', { company_id: 1, asset_code: 'BP-EQ-1', make: 'Schwing', model: 'CP30', equip_state: 'DEPLOYED' });
  d.prepare('UPDATE bp_plants SET equipment_id = ? WHERE id = ?').run(eq, plant.id);
  const b1 = fill(d, 'plt_breakdowns', { company_id: 1, doc_no: 'BD/P26/1', equipment_id: eq, category: 'ELECTRICAL', description: 'Mixer motor tripped', reported_on: '2026-11-20', reported_at: '2026-11-20T09:00:00.000Z', reported_by: 'test', breakdown_status: 'RESOLVED', resolved_on: '2026-11-20', resolution: 'Motor rewound' });
  fill(d, 'plt_job_cards', { company_id: 1, doc_no: 'JC/P26/1', equipment_id: eq, job_type: 'BREAKDOWN', breakdown_id: b1, downtime_hrs: 6000, complaint: 'Motor', requested_by: 'test', status: 'APPROVED', job_status: 'CLOSED' });
  fill(d, 'plt_breakdowns', { company_id: 1, doc_no: 'BD/P26/2', equipment_id: eq, category: 'HYDRAULIC', description: 'Skip hoist cable', reported_on: '2026-11-27', reported_at: new Date(Date.now() - 2 * 3600_000).toISOString(), reported_by: 'test', breakdown_status: 'OPEN' });
  const get = async () => (await r.call(U.plm, 'GET', `/plants/${plant.id}`)).json.data;
  assert.equal((await get()).downtime, undefined, 'flag off: as before');
  d.prepare("INSERT OR IGNORE INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.rmc.pack26', 1, 'test', 0, 1)").run();
  const v = await get(); assert.equal(v.downtime.length, 2);
  const closed = v.downtime.find((x) => x.docNo === 'BD/P26/1'); const open = v.downtime.find((x) => x.docNo === 'BD/P26/2');
  assert.deepEqual([closed.status, closed.hoursDown, closed.jobCard ?? null, closed.resolution], ['RESOLVED', 6, null, 'Motor rewound'], 'the hours from its job card');
  assert.equal(open.status, 'OPEN'); assert.ok(open.hoursDown >= 1.9 && open.hoursDown <= 2.2, `open for about 2 h: ${open.hoursDown}`); assert.ok(v.downtimeHours >= 7.9);
});

test('plant CSV includes the full filtered register with fractional capacities', async () => {
  const r = await ready(opened);
  const body = plantBody(r);
  for (let i = 0; i < 102; i++) {
    const code = 'REG' + String(i).padStart(3, '0');
    const result = await r.call(U.plm, 'POST', '/plants', { ...body, code, name: 'Plant ' + i, capacityM3h: 60.125 });
    assert.equal(result.status, 201);
  }
  const csv = async query => (await r.api.raw('GET', '/api/v1/rmc/plants/export?' + query, { ...U.plm })).buffer.toString('utf8').trim();
  const all = (await csv('q=REG')).split(/\r?\n/);
  assert.equal(all.length, 103);
  assert.match(all[1], /60\.125/);
  const one = (await csv('q=REG101')).split(/\r?\n/);
  assert.equal(one.length, 2);
  assert.match(one[1], /REG101/);
  const page = await r.call(U.plm, 'GET', '/plants?q=REG&filter[capacity]=60.125&sort=code&pageSize=100&page=2');
  assert.equal(page.json.meta.total, 102);
  const ids = page.json.data.map(row => row.id);
  assert.deepEqual(page.json.data.map(row => row.capacity), [60.125, 60.125]);
  for (const path of ['/api/v1/rmc/plants/export?', '/api/v1/ui/lists/rmc.plants/export?format=csv&']) {
    const out = await r.api.raw('GET', path + 'q=REG101&ids=' + ids.join(','), U.plm);
    assert.equal(out.headers.get('x-export-rows'), '1');
    assert.match(out.buffer.toString(), /REG101/);
    assert.doesNotMatch(out.buffer.toString(), /REG100/);
    assert.equal((await r.api.raw('GET', path + 'q=REG', U.se)).status, 403);
  }

  const authz = authzOf(r.d);
  authz.seed();
  const userId = fill(r.d, 'iam_users', { company_id: 1, username: 'plant-review', display_name: 'Reviewer', roles_json: '[]' });
  const grant = r.d.prepare("INSERT INTO iam_assignments (company_id,user_id,role_id,scope_type,scope_ids_json,status,created_by) SELECT 1,?,id,?,?,'ACTIVE','test' FROM iam_roles WHERE code=?");
  grant.run(userId, 'COMPANY', '[]', 'QCE');
  grant.run(userId, 'PROJECT', JSON.stringify([r.B]), 'PLANTMGR');
  authz.invalidate();
  const actor = { companyId: 1, userId, user: 'plant-review', roles: [] };
  const plants = rmcOf(r.d).svc.plants;
  assert.equal(plants.list(actor, { q: 'REG' }).meta.total, 102);
  assert.equal(plants.exportCsv(actor).rows, 0);
  const siteB = fill(r.d, 'org_sites', { company_id: 1, org_project_id: r.B, code: 'SITE-B', name: 'Site B' });
  r.d.prepare('UPDATE bp_plants SET org_project_id=?, org_site_id=? WHERE id=?').run(r.B, siteB, ids[1]);
  assert.equal(plants.exportCsv(actor).rows, 1);
  assert.match(plants.exportCsv(actor).buffer.toString(), /REG101/);
});
