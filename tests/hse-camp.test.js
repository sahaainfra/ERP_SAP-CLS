import './helpers/mid_month.mjs'; // D-900: never at a month boundary
import { authzOf } from '../src/server/platform/authz/index.js';
import { hseOf } from '../src/server/modules/hse/index.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { U, ready, workerOf, fill } from './hse-helpers.js';
import { simpleInspection } from './qa-helpers.js';

// Part 19.07: camps with rooms and beds, allocation without over-allocation (T-01), occupancy by contractor, meals, the recovery of mess and bed charges through approval, welfare inspections raising observations, assets, the muster list.
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10); const period = today.slice(0, 7);
const partner = (r, name) => Number(r.d.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, partner_status, steward_role, created_by) VALUES (1, ?, ?, ?, 'PRIVATE_LIMITED', 'ACTIVE', 'PROCMGR', 'test')").run(`K${Math.random().toString(36).slice(2, 7)}`, name, name).lastInsertRowid);
const resident = (r, name, contractor) => { const w = workerOf(r, name); r.d.prepare('UPDATE lab_workers SET contractor_id = ? WHERE id = ?').run(contractor, w.id); return w; };
async function camp(r, o = {}) { const c = await r.call(U.hrm, 'POST', '/camps', { projectId: r.A, siteId: r.site, code: `C${Math.random().toString(36).slice(2, 5)}`, name: 'Labour camp 1', amenities: ['Water', 'Toilets'], inCharge: 'hrm1', ...o }); assert.equal(c.status, 201, JSON.stringify(c.json)); return c.json.data; }
const room = async (r, c, o = {}) => { const x = await r.call(U.hrm, 'POST', '/camp-rooms', { campId: c.id, block: 'A', roomNo: '101', beds: 2, ...o }); assert.equal(x.status, 201, JSON.stringify(x.json)); return x.json.data.rooms.find((y) => y.roomNo === (o.roomNo ?? '101') && y.block === (o.block ?? 'A')); };

test('FR-01 FR-02 BR-01 T-01 the camp, its rooms and beds; a worker gets one bed; never beyond the beds of a room; a person has one bed at a time; check-in and check-out free the bed', async () => {
  const r = await ready(opened); const c = await camp(r); assert.equal((await r.call(U.se, 'POST', '/camps', { projectId: r.A, siteId: r.site, code: 'X', name: 'No' })).status, 403); assert.equal((await r.call(U.hrm, 'POST', '/camps', { projectId: r.A, siteId: r.site, code: c.code, name: 'Dup' })).status, 409);
  const rm = await room(r, c, { beds: 2 }); assert.equal((await r.call(U.hrm, 'POST', '/camp-rooms', { campId: c.id, block: 'a', roomNo: '101', beds: 4 })).status, 409); const ag = partner(r, 'Rapid Rebar'); const [w1, w2, w3] = ['Worker One', 'Worker Two', 'Worker Three'].map((n) => resident(r, n, ag));
  const a1 = await r.call(U.wsup, 'POST', '/allocations', { campId: c.id, roomId: rm.id, badge: w1.badge }); assert.equal(a1.status, 201, JSON.stringify(a1.json)); assert.deepEqual([a1.json.data.bedNo, a1.json.data.state, a1.json.data.personCode, a1.json.data.contractor], [1, 'ALLOCATED', w1.code, 'Rapid Rebar']);
  const dup = await r.call(U.wsup, 'POST', '/allocations', { campId: c.id, roomId: rm.id, personType: 'WORKER', personId: w1.id }); assert.equal(dup.status, 409); assert.match(JSON.stringify(dup.json), /has bed/);
  const a2 = await r.call(U.wsup, 'POST', '/allocations', { campId: c.id, roomId: rm.id, personType: 'WORKER', personId: w2.id, bedNo: 2 }); assert.equal(a2.status, 201); const over = await r.call(U.wsup, 'POST', '/allocations', { campId: c.id, roomId: rm.id, personType: 'WORKER', personId: w3.id }); assert.equal(over.status, 409); assert.match(JSON.stringify(over.json), /no over-allocation/);
  assert.equal((await r.call(U.wsup, 'POST', '/allocations', { campId: c.id, roomId: rm.id, personType: 'WORKER', personId: w3.id, bedNo: 3 })).status, 409, 'there is no bed 3 free'); assert.equal((await r.call(U.wsup, 'PATCH', `/camp-rooms/${rm.id}`, { beds: 1 })).status, 403); assert.equal((await r.call(U.hrm, 'PATCH', `/camp-rooms/${rm.id}`, { beds: 1 })).status, 400, 'beds in use');
  assert.equal((await r.call(U.se, 'POST', '/allocations', { campId: c.id, roomId: rm.id, badge: w3.badge })).status, 403); assert.equal((await r.call(U.wsup, 'POST', '/allocations', { campId: c.id, roomId: rm.id, badge: 'LAB:nobody' })).status, 400); assert.equal((await r.call(U.hseoX, 'GET', `/camps/${c.id}`)).status, 404);
  const inn = await r.call(U.wsup, 'POST', `/allocations/${a1.json.data.id}/check-in`); assert.equal(inn.json.data.state, 'CHECKED_IN'); assert.equal((await r.call(U.wsup, 'POST', `/allocations/${a1.json.data.id}/cancel`, { reason: 'Changed my mind' })).status, 422, 'a resident is checked out, not cancelled');
  const out = await r.call(U.wsup, 'POST', `/allocations/${a1.json.data.id}/check-out`); assert.equal(out.json.data.state, 'CHECKED_OUT'); assert.equal((await r.call(U.wsup, 'POST', '/allocations', { campId: c.id, roomId: rm.id, personType: 'WORKER', personId: w3.id })).status, 201, 'the freed bed is given again'); assert.equal((await r.call(U.wsup, 'POST', `/allocations/${a2.json.data.id}/cancel`, { reason: 'Moved to another camp' })).json.data.state, 'CANCELLED');
  const board = (await r.call(U.wsup, 'GET', `/allocations/board?campId=${c.id}`)).json.data; assert.deepEqual(board.rooms[0].beds.map((b) => b.state), ['FREE', 'FREE'].map((_, i) => (i === 0 ? 'ALLOCATED' : 'FREE')), 'bed 1 holds the new resident; bed 2 is free again'); await r.drain(); assert.equal(r.events('hse.camp.allocated').length, 3); assert.equal((await r.call(U.wsup, 'GET', '/allocations?filter[state]=ALLOCATED')).json.data.length, 1);
});

test('FR-02 FR-06 occupancy by block and contractor, visible to the subcontractor coordinator; the muster list of who is in the camp', async () => {
  const r = await ready(opened); const c = await camp(r); const a = await room(r, c, { block: 'A', roomNo: '1', beds: 4 }); const b = await room(r, c, { block: 'B', roomNo: '1', beds: 2 }); const x = partner(r, 'Alpha Co'); const y = partner(r, 'Beta Co'); const ws = [['A1', x], ['A2', x], ['B1', y]].map(([n, p]) => resident(r, n, p));
  const ids = []; for (const [i, w] of ws.entries()) { const al = await r.call(U.wsup, 'POST', '/allocations', { campId: c.id, roomId: i < 2 ? a.id : b.id, personType: 'WORKER', personId: w.id }); ids.push(al.json.data.id); } await r.call(U.wsup, 'POST', `/allocations/${ids[0]}/check-in`); await r.call(U.wsup, 'POST', `/allocations/${ids[2]}/check-in`);
  const o = (await r.call(U.subco, 'GET', '/camp-occupancy')).json.data; assert.deepEqual([o.totals.beds, o.totals.occupied, o.totals.free, o.camps[0].occupancyPct, o.camps[0].inCamp], [6, 3, 3, 50, 2]); assert.deepEqual(o.camps[0].byContractor.map((z) => [z.name, z.beds]), [['Alpha Co', 2], ['Beta Co', 1]]); assert.deepEqual(o.camps[0].byBlock, [{ block: 'A', occupied: 2 }, { block: 'B', occupied: 1 }]);
  const m = await r.call(U.hsee, 'GET', `/camps/${c.id}/muster`); assert.equal(m.status, 200); assert.deepEqual([m.json.data.count, m.json.data.residents.map((z) => z.name)], [2, ['A1', 'B1']]); const pdf = await r.api.raw('GET', `/api/v1/hse/camps/${c.id}/muster/pdf`, { ...U.hsee }); assert.equal(pdf.status, 200); assert.equal((await r.call(U.se, 'GET', `/camps/${c.id}/muster`)).status, 403);
});

test('FR-03 meals are counted per contractor; the mess and bed charges of a month go through the camp in-charge and the project manager and are recovered once; the figures are worked out on the server', async () => {
  const r = await ready(opened); const c = await camp(r); const rm = await room(r, c, { beds: 4 }); const ag = partner(r, 'Alpha Co'); const w = resident(r, 'Worker Alpha', ag); r.setParam('hse.camp.bed_rent_per_day_rupees', '10', 'integer');
  const al = (await r.call(U.wsup, 'POST', '/allocations', { campId: c.id, roomId: rm.id, personType: 'WORKER', personId: w.id, fromDate: `${period}-01` })).json.data; await r.call(U.wsup, 'POST', `/allocations/${al.id}/check-in`); r.d.prepare('UPDATE camp_allocations SET check_in = ? WHERE id = ?').run(`${period}-01T06:00:00Z`, al.id);
  const meal = (o) => r.call(U.wsup, 'POST', '/camp-meals', { campId: c.id, contractorId: ag, mealDate: `${period}-02`, meal: 'LUNCH', plannedCount: 30, servedCount: 28, ...o }); assert.equal((await meal({})).status, 201); const again = await meal({ servedCount: 30 }); assert.equal(again.json.data.updated, true, 'the same meal of the day is corrected, not duplicated'); await meal({ mealDate: `${period}-03` }); assert.equal((await meal({ mealDate: '2099-01-01' })).status, 400); assert.equal((await r.call(U.se, 'POST', '/camp-meals', { campId: c.id, contractorId: ag, mealDate: `${period}-02`, meal: 'DINNER', plannedCount: 1, servedCount: 1 })).status, 403);
  const rep = (await r.call(U.subco, 'GET', `/camp-mess?period=${period}`)).json.data; assert.deepEqual([rep.rows[0].served, rep.rows[0].amount, rep.rows[0].pending], [58, 3480, 3480], '58 meals x Rs 60');
  const rc = await r.call(U.wsup, 'POST', '/camp-recoveries', { campId: c.id, contractorId: ag, period }); assert.equal(rc.status, 201, JSON.stringify(rc.json)); const days = new Date(Number(period.slice(0, 4)), Number(period.slice(5)), 0).getDate(); assert.deepEqual([rc.json.data.mealsServed, rc.json.data.mess, rc.json.data.bedDays, rc.json.data.rent, rc.json.data.total], [58, 3480, days, days * 10, 3480 + days * 10], 'meals x rate plus bed-days x rent, from the records'); assert.equal((await r.call(U.wsup, 'POST', '/camp-recoveries', { campId: c.id, contractorId: ag, period })).status, 409);
  const m4 = await meal({ mealDate: `${period}-04`, servedCount: 2, plannedCount: 2 }); assert.equal(m4.status, 201, JSON.stringify(m4.json)); const sub = await r.call(U.wsup, 'POST', `/camp-recoveries/${rc.json.data.id}/submit`); assert.equal(sub.status, 202, JSON.stringify(sub.json)); const full = (await r.call(U.wsup, 'GET', `/camp-recoveries/${rc.json.data.id}`)).json.data; assert.equal(full.mealsServed, 60, 'recomputed at submit'); assert.equal(full.total, 3600 + days * 10);
  const wf = r.wf('camp_recoveries', rc.json.data.id); assert.equal((await r.tasksOf(U.wsup)).length, 0); assert.equal((await r.act(U.hrm, wf)).status, 200); assert.equal((await r.call(U.pm, 'GET', `/camp-recoveries/${rc.json.data.id}`)).json.data.status, 'SUBMITTED'); assert.equal((await r.act(U.pm, wf)).status, 200);
  assert.equal((await r.call(U.pm, 'GET', `/camp-recoveries/${rc.json.data.id}`)).json.data.status, 'APPROVED'); await r.drain(); const ev = r.events('hse.camp.recovery_approved'); assert.deepEqual([ev.length, ev[0].contractorId, ev[0].amount, ev[0].mealsServed], [1, ag, 3600 + days * 10, 60]); assert.equal((await r.call(U.wsup, 'POST', '/camp-meals', { campId: c.id, contractorId: ag, mealDate: `${period}-02`, meal: 'LUNCH', plannedCount: 1, servedCount: 1 })).status, 409, 'recovered meals are locked');
  const empty = await r.call(U.wsup, 'POST', '/camp-recoveries', { campId: c.id, contractorId: partner(r, 'No Meals Co'), period }); assert.equal(empty.status, 201); assert.equal((await r.call(U.wsup, 'POST', `/camp-recoveries/${empty.json.data.id}/submit`)).status, 400, 'nothing to recover');
  const pdf = await r.api.raw('GET', `/api/v1/hse/camp-recoveries/${rc.json.data.id}/print`, { ...U.pm }); assert.equal(pdf.status, 200); assert.equal((await r.call(U.xsub, 'GET', '/camp-recoveries')).status, 403);
});

test('FR-04 FR-05 welfare inspections: a failed one raises an observation to correct; compliance by camp; the assets; the roles and the flag', async () => {
  const r = await ready(opened); const qr = { ...r, call: r.qcall }; const c = await camp(r); const good = await simpleInspection(qr, { pass: true, approve: false }); const bad = await simpleInspection(qr, { pass: false, approve: false });
  assert.equal((await r.call(U.se, 'POST', '/camp-inspections', { campId: c.id, area: 'WATER', result: 'PASS' })).status, 403); assert.equal((await r.call(U.hsee, 'POST', '/camp-inspections', { campId: c.id, area: 'WATER' })).status, 400, 'a result or a checklist inspection');
  const ok = await r.call(U.hsee, 'POST', '/camp-inspections', { campId: c.id, area: 'WATER', inspectionId: good }); assert.equal(ok.status, 201, JSON.stringify(ok.json)); assert.deepEqual([ok.json.data.result, ok.json.data.observationId], ['PASS', null]);
  const fail = await r.call(U.hsee, 'POST', '/camp-inspections', { campId: c.id, area: 'TOILETS', inspectionId: bad, findings: 'Two toilets without water' }); assert.equal(fail.status, 201, JSON.stringify(fail.json)); assert.ok(fail.json.data.observationId); const ob = (await r.call(U.hsee, 'GET', `/observations/${fail.json.data.observationId}`)).json.data; assert.deepEqual([ob.severity, ob.obsType], ['HIGH', 'UNSAFE_CONDITION']); assert.match(ob.description, /Labour camp 1, Toilets/);
  const comp = (await r.call(U.pm, 'GET', '/camp-inspections/compliance')).json.data.camps[0]; assert.deepEqual([comp.areasInspected, comp.passing, comp.failing, comp.compliancePct], [2, 1, 1, 50]); await r.drain(); assert.equal(r.events('hse.camp.inspected').length, 2);
  const as = await r.call(U.hrm, 'POST', '/camp-assets', { campId: c.id, assetName: 'Steel cots', category: 'FURNITURE', qty: 40 }); assert.equal(as.status, 201); assert.equal((await r.call(U.hrm, 'PATCH', `/camp-assets/${as.json.data[0].id}`, { qty: 38, condition: 'FAIR' })).json.data[0].qty, 38); assert.equal((await r.call(U.hsee, 'POST', '/camp-assets', { campId: c.id, assetName: 'Fans', qty: 5 })).status, 403);
  for (const [who, path, want] of [[U.hrm, '/camps', 200], [U.wsup, '/allocations', 200], [U.subco, '/camp-occupancy', 200], [U.pm, '/camp-recoveries', 200], [U.aud, '/camp-mess', 200], [U.hsee, '/camp-inspections', 200], [U.prm, '/camps', 403], [U.xcli, '/camp-occupancy', 403], [U.sk, '/allocations', 403]]) assert.equal((await r.call(who, 'GET', path)).status, want, `${who.roles} ${path}`);
  r.d.prepare("UPDATE core_feature_flags SET enabled = 0 WHERE key = 'ff.hse.p1907'").run(); assert.equal((await r.call(U.hrm, 'GET', '/camps')).status, 404);
});

test('Occupancy export and muster intersect view access with the action grant at each camp', async () => {
  const r = await ready(opened);
  const a = await camp(r, { code: 'A577', name: 'First camp' });
  const siteB = fill(r.d, 'org_sites', { company_id: 1, org_project_id: r.B, code: 'B577', name: 'Second site' });
  const b = await camp(r, { code: 'B577', name: 'Second camp', projectId: r.B, siteId: siteB });
  const authz = authzOf(r.d);
  authz.seed();
  const user = fill(r.d, 'iam_users', { company_id: 1, username: 'camp-review', display_name: 'Camp reviewer', roles_json: '[]' });
  const grant = r.d.prepare("INSERT INTO iam_assignments (company_id,user_id,role_id,scope_type,scope_ids_json,status,created_by) SELECT 1,?,id,?,?,'ACTIVE','test' FROM iam_roles WHERE code=?");
  grant.run(user, 'COMPANY', '[]', 'PD');
  grant.run(user, 'PROJECT', JSON.stringify([r.B]), 'WSUP');
  authz.invalidate();
  const actor = { companyId: 1, userId: user, user: 'camp-review', roles: [] };
  const svc = hseOf(r.d).svc;
  const live = svc.occupancy(actor);
  assert.ok(Number.isFinite(Date.parse(live.asOf)));
  assert.deepEqual(live.camps.map(c => [c.name, c.canMuster]), [['First camp', false], ['Second camp', true]]);
  assert.throws(() => svc.muster(actor, a.id), /permission/);
  assert.equal(svc.muster(actor, b.id).count, 0);
  const csv = svc.exportOccupancy(actor).buffer.toString();
  assert.match(csv, /Second camp/);
  assert.doesNotMatch(csv, /First camp/);
  assert.equal(svc.exportOccupancy(actor, { campId: a.id }).buffer.toString().trim().split(/\r?\n/).length, 1);
});

test('P578 camp setup scopes site choices, list values and asset editing', async () => {
  const r = await ready(opened);
  const first = await camp(r, { code: 'NORTH' });
  const siteB = fill(r.d, 'org_sites', { company_id: 1, org_project_id: r.B, code: 'SOUTH-SITE', name: 'South site' });
  const second = await camp(r, { code: 'SOUTH', projectId: r.B, siteId: siteB });
  const authz = authzOf(r.d);
  authz.seed();
  const user = fill(r.d, 'iam_users', { company_id: 1, username: 'setup-scope', display_name: 'Camp lead', roles_json: '[]' });
  const grant = r.d.prepare("INSERT INTO iam_assignments (company_id,user_id,role_id,scope_type,scope_ids_json,status,created_by) SELECT 1,?,id,?,?,'ACTIVE','test' FROM iam_roles WHERE code=?");
  grant.run(user, 'COMPANY', '[]', 'PD');
  grant.run(user, 'PROJECT', JSON.stringify([r.A]), 'HRMGR');
  authz.invalidate();
  const actor = { companyId: 1, userId: user, user: 'setup-scope', roles: [] };
  const svc = hseOf(r.d).svc.camps;
  assert.deepEqual(svc.options(actor).sites.map(site => site.id), [r.site]);
  assert.equal(svc.get(actor, first.id).can.editAssets, true);
  assert.equal(svc.get(actor, second.id).can.editAssets, false);
  const filtered = await r.call(U.hrm, 'GET', '/camps?filter[site]=SOUTH-SITE');
  assert.deepEqual(filtered.json.data.map(row => [row.code, row.site]), [['SOUTH', 'SOUTH-SITE']]);
});

test('P579 scopes allocation rows and actions to the camp project', async () => {
  const r = await ready(opened);
  const a = await camp(r, { code: 'NORTH' });
  const outside = fill(r.d, 'org_sites', { company_id: 1, org_project_id: r.B, code: 'SOUTH', name: 'South site' });
  const b = await camp(r, { code: 'SOUTH', projectId: r.B, siteId: outside });
  const allocations = hseOf(r.d).svc.allocations;
  const ids = [];
  for (const c of [a, b]) {
    const space = await room(r, c);
    const w = workerOf(r, 'Resident ' + c.code);
    const result = await r.call(U.hrm, 'POST', '/allocations', { campId: c.id, roomId: space.id, bedNo: 1, badge: w.badge });
    assert.equal(result.status, 201);
    ids.push(result.json.data.id);
  }
  const authz = authzOf(r.d);
  authz.seed();
  const user = fill(r.d, 'iam_users', { company_id: 1, username: 'bed-lead', display_name: 'Supervisor', roles_json: '[]' });
  const grant = r.d.prepare("INSERT INTO iam_assignments (company_id,user_id,role_id,scope_type,scope_ids_json,status,created_by) SELECT 1,?,id,?,?,'ACTIVE','test' FROM iam_roles WHERE code=?");
  grant.run(user, 'PROJECT', JSON.stringify([r.A]), 'WSUP');
  grant.run(user, 'COMPANY', '[]', 'SECSUP');
  authz.invalidate();
  const actor = { companyId: 1, userId: user, user: 'bed-lead', roles: [] };
  const list = allocations.list(actor, {});
  assert.equal(list.meta.total, 1);
  assert.deepEqual(list.data.map(row => [row.id, row.camp, row.person, row.bed, row.from]), [[ids[0], a.name, 'Resident NORTH', 1, today]]);
  assert.throws(() => allocations.board(actor, { campId: b.id }), /permission/);
  assert.throws(() => allocations.checkIn(actor, ids[1]), /permission/);
  assert.throws(() => allocations.cancel(actor, ids[1], { reason: 'Cancelled' }), /permission/);
  grant.run(user, 'COMPANY', '[]', 'PD');
  authz.invalidate();
  const reader = { companyId: 1, userId: user, user: 'bed-lead', roles: [] };
  assert.equal(allocations.list(reader, {}).meta.total, 2);
  assert.deepEqual(allocations.board(reader, { campId: b.id }).can, { create: false, edit: false, cancel: false });
  assert.throws(() => allocations.checkIn(reader, ids[1]), /permission/);
  assert.throws(() => allocations.cancel(reader, ids[1], { reason: 'Cancelled' }), /permission/);
  assert.equal(allocations.checkIn(reader, ids[0]).state, 'CHECKED_IN');
});

test('P580 scopes welfare history, compliance and recording by camp project', async () => {
  const r = await ready(opened);
  const north = await camp(r, { code: 'NORTH' });
  const site = fill(r.d, 'org_sites', { company_id: 1, org_project_id: r.B, code: 'SOUTH', name: 'South site' });
  const south = await camp(r, { code: 'SOUTH', projectId: r.B, siteId: site });
  for (const c of [north, south]) {
    assert.equal((await r.call(U.hsee, 'POST', '/camp-inspections', { campId: c.id, area: 'WATER', result: 'PASS' })).status, 201);
  }
  const authz = authzOf(r.d);
  authz.seed();
  const userId = fill(r.d, 'iam_users', { company_id: 1, username: 'welfare', display_name: 'Engineer', roles_json: '[]' });
  const grant = r.d.prepare("INSERT INTO iam_assignments (company_id,user_id,role_id,scope_type,scope_ids_json,status,created_by) SELECT 1,?,id,?,?,'ACTIVE','test' FROM iam_roles WHERE code=?");
  grant.run(userId, 'PROJECT', JSON.stringify([r.A]), 'HSEE');
  authz.invalidate();
  const identity = () => ({ companyId: 1, userId, user: 'welfare', roles: [] });
  const inspections = hseOf(r.d).svc.campInspections;
  const list = inspections.list(identity(), {});
  assert.equal(list.meta.total, 1);
  assert.deepEqual(list.data.map(i => i.campId), [north.id]);
  assert.deepEqual(inspections.compliance(identity()).camps.map(c => c.campId), [north.id]);
  grant.run(userId, 'COMPANY', '[]', 'WSUP');
  authz.invalidate();
  assert.equal(inspections.list(identity(), {}).meta.total, 2);
  const choices = inspections.compliance(identity()).camps.filter(c => c.canRecord);
  assert.deepEqual(choices.map(c => c.campId), [north.id]);
  assert.throws(() => inspections.record(identity(), { campId: south.id, area: 'WATER', result: 'PASS' }), /permission/);
});

test('monthly mess report includes every meal and reconciles recovered paise', async () => {
  const r = await ready(opened);
  const c = await camp(r);
  const insert = r.d.prepare(`INSERT INTO camp_meals (company_id, camp_id, contractor_id, meal_date,
    meal, planned_count, served_count, rate_paise, entered_by, created_by, recovered)
    VALUES (1, ?, ?, ?, ?, 2, 1, 125, 'test', 'test', ?)`);
  for (let crew = 0; crew < 6; crew++) {
    const contractor = partner(r, 'Crew ' + crew);
    for (let day = 1; day <= 28; day++) {
      for (const meal of ['BREAKFAST', 'LUNCH', 'DINNER']) {
        insert.run(c.id, contractor, period + '-' + String(day).padStart(2, '0'), meal, Number(crew === 0));
      }
    }
  }
  const { rows, totals } = (await r.call(U.hrm, 'GET', '/camp-mess?period=' + period)).json.data;
  assert.equal(rows.length, 6);
  assert.deepEqual(totals, { planned: 1008, served: 504, amount: 630, pending: 525 });
});
