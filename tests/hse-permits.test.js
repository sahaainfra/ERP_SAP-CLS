import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { U, ready, fill, workerOf } from './hse-helpers.js';
import { simpleInspection } from './qa-helpers.js';
import { hseOf } from '../src/server/modules/hse/index.js';
import { waCheckHooks } from '../src/server/modules/site/service.js';

// Part 19.02: permit types, the request and issue flow (the HSE engineer, the construction manager for a high-risk type), the checks (certifications, gas tests, isolation, checklist, conflicts),
// validity, extension, suspension, closure with handback, expiry, and the work authorisation check.
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const local = (hours = 0) => new Date(Date.now() + 5.5 * 3600_000 + hours * 3_600_000).toISOString().slice(0, 16);
const plusDay = (n) => new Date(Date.now() + 5.5 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
async function world(r) {
  const loc = fill(r.d, 'proj_locations', { company_id: 1, project_id: r.A, code: 'ROOF', name: 'Terrace roof', loc_type: 'ZONE', loc_status: 'ACTIVE' }); const w1 = workerOf(r, 'Arun Welder'); const w2 = workerOf(r, 'Bala Rigger');
  fill(r.d, 'trn_cert_types', { company_id: 1, code: 'WAH', name: 'Work at height' }); fill(r.d, 'trn_cert_types', { company_id: 1, code: 'WELD', name: 'Welding' });
  const cert = (w, type, until) => fill(r.d, 'trn_certifications', { company_id: 1, person_type: 'WORKER', person_id: w.id, cert_type: type, valid_from: '2026-01-01', valid_until: until, cert_status: 'ACTIVE' });
  return { loc, w1, w2, cert };
}
const typeBody = (o = {}) => ({ code: `T${Math.random().toString(36).slice(2, 6)}`, name: 'Work at height', riskClass: 'NORMAL', requiredCerts: ['WAH'], maxHours: 12, ...o });
const mkType = async (r, o = {}) => { const c = await r.call(U.hseo, 'POST', '/permit-types', typeBody(o)); assert.equal(c.status, 201, JSON.stringify(c.json)); return c.json.data; };
const permitBody = (r, w, t, o = {}) => ({ projectId: r.A, siteId: r.site, typeId: t.id, locationId: w.loc, title: 'Fix the parapet on the terrace', supervisor: 'Foreman Raju', validFrom: local(-0.5), validTo: local(6), workers: [{ kind: 'WORKER', id: w.w1.id }], ...o });
const mkPermit = async (r, w, t, o = {}) => { const c = await r.call(U.se, 'POST', '/permits', permitBody(r, w, t, o)); assert.equal(c.status, 201, JSON.stringify(c.json)); return c.json.data; };
const issue = async (r, p, high = false) => { const s = await r.call(U.se, 'POST', `/permits/${p.id}/submit`); assert.equal(s.status, 202, JSON.stringify(s.json)); const wf = r.wf('hse_permits', p.id); assert.equal((await r.act(U.hsee, wf)).status, 200); if (high) assert.equal((await r.act(U.cm, wf)).status, 200); return (await r.call(U.pm, 'GET', `/permits/${p.id}`)).json.data; };

test('FR-01 the permit types: certifications must exist, a gas test names its gases, the code is unique; only the HSE officer keeps the types', async () => {
  const r = await ready(opened); await world(r);
  assert.equal((await r.call(U.hsee, 'POST', '/permit-types', typeBody())).status, 403); const bad = await r.call(U.hseo, 'POST', '/permit-types', typeBody({ requiredCerts: ['NOSUCH'] })); assert.equal(bad.status, 400); assert.match(JSON.stringify(bad.json), /not a certification type/);
  assert.equal((await r.call(U.hseo, 'POST', '/permit-types', typeBody({ requiresGasTest: true, gases: [] }))).status, 400, 'name the gases'); const t = await mkType(r, { code: 'WAH-1' }); assert.equal((await r.call(U.hseo, 'POST', '/permit-types', typeBody({ code: 'wah-1' }))).status, 409);
  assert.equal((await r.call(U.hseo, 'PATCH', `/permit-types/${t.id}`, { maxHours: 8, riskClass: 'HIGH' })).json.data.riskClass, 'HIGH'); assert.equal((await r.call(U.hsee, 'GET', '/permit-types')).json.data.length, 1); assert.equal((await r.call(U.se, 'GET', '/permit-types')).status, 403);
  assert.equal((await r.call(U.hseo, 'POST', '/permit-types', typeBody({ code: 'X', checklistTemplateId: 99999 }))).status, 400);
});

test('FR-02 BR-01 request, issue and activate: the worker must hold the certification; a normal permit is issued by the HSE engineer; the maker cannot issue; the permit is active until it ends', async () => {
  const r = await ready(opened); const w = await world(r); const t = await mkType(r); const nowork = await r.call(U.se, 'POST', '/permits', permitBody(r, w, t, { workers: [] })); assert.equal(nowork.status, 201); const s0 = await r.call(U.se, 'POST', `/permits/${nowork.json.data.id}/submit`); assert.equal(s0.status, 400); assert.match(JSON.stringify(s0.json), /List the workers/);
  const p = await mkPermit(r, w, t); const miss = await r.call(U.se, 'POST', `/permits/${p.id}/submit`); assert.equal(miss.status, 400); assert.match(JSON.stringify(miss.json), /Arun Welder.*has no WAH certification/); assert.equal((await r.call(U.se, 'GET', `/permits/${p.id}`)).json.data.workers[0].problems.length, 1, 'the form shows who lacks what');
  w.cert(w.w1, 'WAH', plusDay(-2)); const old = await r.call(U.se, 'POST', `/permits/${p.id}/submit`); assert.equal(old.status, 400); assert.match(JSON.stringify(old.json), /certification expired on/);
  r.d.prepare("UPDATE trn_certifications SET valid_until = ? WHERE person_id = ?").run(plusDay(300), w.w1.id); const chk = (await r.call(U.se, 'GET', `/permits/${p.id}/check`)).json.data; assert.deepEqual([chk.ready, chk.problems.length], [true, 0]);
  assert.equal((await r.call(U.xsub, 'POST', '/permits', permitBody(r, w, t))).status, 403); assert.equal((await r.call(U.hseoX, 'GET', `/permits/${p.id}`)).status, 404);
  const sub = await r.call(U.se, 'POST', `/permits/${p.id}/submit`); assert.equal(sub.status, 202, JSON.stringify(sub.json)); assert.equal((await r.call(U.se, 'PATCH', `/permits/${p.id}`, { title: 'Changed' })).status, 409); assert.equal((await r.tasksOf(U.se)).length, 0, 'the maker has no task');
  const pend = (await r.call(U.hsee, 'GET', '/permits/pending')).json.data; assert.deepEqual(pend.map((x) => x.id), [p.id]); assert.equal((await r.call(U.cm, 'GET', '/permits/pending')).json.data.length, 0, 'a normal permit does not reach the construction manager');
  const wf = r.wf('hse_permits', p.id); assert.equal((await r.act(U.hsee, wf)).status, 200); const done = (await r.call(U.pm, 'GET', `/permits/${p.id}`)).json.data; assert.deepEqual([done.status, done.permitStatus, done.minutesLeft > 300, done.can.edit], ['APPROVED', 'ACTIVE', true, false]);
  await r.drain(); assert.deepEqual([r.events('hse.permit.requested').length, r.events('hse.permit.activated').length], [1, 1]); const pdf = await r.api.raw('GET', `/api/v1/hse/permits/${p.id}/print`, { ...U.pm }); assert.equal(pdf.status, 200); assert.equal(pdf.buffer.subarray(0, 4).toString(), '%PDF');
  assert.equal((await r.call(U.hsee, 'GET', '/permits?filter[permitStatus]=ACTIVE')).json.data.length, 1); const csv = await r.api.raw('GET', '/api/v1/hse/permits/export', { ...U.hsee }); assert.equal(csv.status, 200); assert.match(csv.buffer.toString('utf8'), /PTW/);
  assert.equal((await r.call(U.se, 'GET', '/permits/pending')).status, 403);
});

test('FR-02 a high-risk permit is also authorised by the construction manager; window longer than a shift or already over is refused', async () => {
  const r = await ready(opened); const w = await world(r); w.cert(w.w1, 'WAH', plusDay(300)); const t = await mkType(r, { riskClass: 'HIGH', maxHours: 8 });
  const long = await r.call(U.se, 'POST', '/permits', permitBody(r, w, t, { validTo: local(12) })); assert.equal((await r.call(U.se, 'POST', `/permits/${long.json.data.id}/submit`)).status, 400, 'longer than the shift'); const past = await r.call(U.se, 'POST', '/permits', permitBody(r, w, t, { validFrom: local(-5), validTo: local(-1) })); const ps = await r.call(U.se, 'POST', `/permits/${past.json.data.id}/submit`); assert.equal(ps.status, 400); assert.match(JSON.stringify(ps.json), /already ended/);
  const p = await mkPermit(r, w, t, { validTo: local(7) }); await r.call(U.se, 'POST', `/permits/${p.id}/submit`); const wf = r.wf('hse_permits', p.id); assert.equal((await r.act(U.hsee, wf)).status, 200); const mid = (await r.call(U.pm, 'GET', `/permits/${p.id}`)).json.data; assert.deepEqual([mid.status, mid.permitStatus], ['SUBMITTED', 'PENDING']); assert.equal((await r.call(U.cm, 'GET', '/permits/pending')).json.data.length, 1);
  assert.equal((await r.act(U.cm, wf)).status, 200); assert.equal((await r.call(U.pm, 'GET', `/permits/${p.id}`)).json.data.permitStatus, 'ACTIVE'); const rej = await mkPermit(r, w, t, { title: 'Second job' }); await r.call(U.se, 'POST', `/permits/${rej.id}/submit`); assert.equal((await r.act(U.hsee, r.wf('hse_permits', rej.id), 'reject')).status, 200); const rr = (await r.call(U.pm, 'GET', `/permits/${rej.id}`)).json.data; assert.deepEqual([rr.status, rr.permitStatus], ['REJECTED', 'CLOSED']);
});

test('FR-01 gas tests and isolation: readings are judged on the server; a permit that needs them is not sent without a safe, recent test and an isolation; a bad reading on an active permit suspends it; resume needs a fresh test', async () => {
  const r = await ready(opened); const w = await world(r); w.cert(w.w1, 'WELD', plusDay(300)); const t = await mkType(r, { code: 'CONF', name: 'Confined space', requiredCerts: ['WELD'], requiresGasTest: true, gases: ['O2', 'LEL'], requiresIsolation: true, riskClass: 'HIGH' });
  const p = await mkPermit(r, w, t); const s = await r.call(U.se, 'POST', `/permits/${p.id}/submit`); assert.equal(s.status, 400); const msgs = JSON.stringify(s.json); assert.match(msgs, /O2 gas test is needed/); assert.match(msgs, /LEL gas test is needed/); assert.match(msgs, /Record the isolation/);
  const bad = await r.call(U.se, 'POST', `/permits/${p.id}/gas-tests`, { gas: 'O2', reading: 17.2 }); assert.equal(bad.status, 201); assert.equal(bad.json.data.gasTests[0].result, 'FAIL'); assert.match(JSON.stringify((await r.call(U.se, 'POST', `/permits/${p.id}/submit`)).json), /last O2 reading \(17.2 %\) is not safe/);
  assert.equal((await r.call(U.se, 'POST', `/permits/${p.id}/gas-tests`, { gas: 'O2', reading: 20.9 })).json.data.gasTests[1].result, 'PASS'); await r.call(U.se, 'POST', `/permits/${p.id}/gas-tests`, { gas: 'LEL', reading: 3 }); assert.equal((await r.call(U.pm, 'POST', `/permits/${p.id}/gas-tests`, { gas: 'LEL', reading: 1 })).status, 403);
  assert.match(JSON.stringify((await r.call(U.se, 'POST', `/permits/${p.id}/submit`)).json), /Record the isolation/); const iso = await r.call(U.se, 'POST', `/permits/${p.id}/isolations`, { point: 'Pump P-2 feed', method: 'LOTO', tag: 'LOTO-17' }); assert.equal(iso.status, 201);
  assert.equal((await r.call(U.se, 'POST', `/permits/${p.id}/submit`)).status, 202); const wf = r.wf('hse_permits', p.id); await r.act(U.hsee, wf); await r.act(U.cm, wf); assert.equal((await r.call(U.pm, 'GET', `/permits/${p.id}`)).json.data.permitStatus, 'ACTIVE');
  const bad2 = await r.call(U.hsee, 'POST', `/permits/${p.id}/gas-tests`, { gas: 'LEL', reading: 14 }); assert.equal(bad2.status, 201); const sus = (await r.call(U.pm, 'GET', `/permits/${p.id}`)).json.data; assert.deepEqual([sus.permitStatus, sus.suspendedReason], ['SUSPENDED', 'LEL reading 14 % LEL is outside the safe limit']); await r.drain(); assert.equal(r.events('hse.permit.suspended').length, 1);
  assert.equal((await r.call(U.hsee, 'POST', `/permits/${p.id}/resume`, {})).status, 403, 'a high-risk permit is resumed by the construction manager'); const unsafe = await r.call(U.cm, 'POST', `/permits/${p.id}/resume`, {}); assert.equal(unsafe.status, 400); assert.match(JSON.stringify(unsafe.json), /not safe/);
  await r.call(U.hsee, 'POST', `/permits/${p.id}/gas-tests`, { gas: 'LEL', reading: 2 }); const res = await r.call(U.cm, 'POST', `/permits/${p.id}/resume`, { note: 'Ventilated' }); assert.equal(res.status, 200, JSON.stringify(res.json)); assert.equal(res.json.data.permitStatus, 'ACTIVE');
  r.d.prepare("UPDATE hse_permits SET gas_tests_json = ? WHERE id = ?").run(JSON.stringify(JSON.parse(r.d.prepare('SELECT gas_tests_json FROM hse_permits WHERE id = ?').get(p.id).gas_tests_json).map((g) => ({ ...g, at: new Date(Date.now() - 3 * 3_600_000).toISOString() }))), p.id);; const sus2 = await r.call(U.cm, 'POST', `/permits/${p.id}/suspend`, { reason: 'Heavy rain' }); assert.equal(sus2.status, 200, JSON.stringify(sus2.json)); assert.match(JSON.stringify((await r.call(U.cm, 'POST', `/permits/${p.id}/resume`, {})).json), /older than 60 minutes/);
});

test('FR-01 the safety checklist of the type (18.01) must have been done and passed', async () => {
  const r = await ready(opened); const w = await world(r); w.cert(w.w1, 'WAH', plusDay(300)); const qr = { ...r, call: r.qcall }; const good = await simpleInspection(qr, { pass: true, approve: true }); const failed = await simpleInspection(qr, { pass: false, approve: false }); const tpl = r.d.prepare('SELECT template_id AS t FROM qa_inspections WHERE id = ?').get(good).t;
  const t = await mkType(r, { code: 'CHK', checklistTemplateId: tpl }); const p = await mkPermit(r, w, t); assert.match(JSON.stringify((await r.call(U.se, 'POST', `/permits/${p.id}/submit`)).json), /Complete the safety checklist/);
  await r.call(U.se, 'PATCH', `/permits/${p.id}`, { checklistInspectionId: failed }); assert.match(JSON.stringify((await r.call(U.se, 'POST', `/permits/${p.id}/submit`)).json), /(did not pass|Complete the safety checklist)/);
  await r.call(U.se, 'PATCH', `/permits/${p.id}`, { checklistInspectionId: good }); assert.equal((await r.call(U.se, 'POST', `/permits/${p.id}/submit`)).status, 202); assert.equal((await r.call(U.se, 'PATCH', `/permits/${p.id}`, { checklistInspectionId: 99999 })).status, 409);
});

test('FR-04 two permits that exclude each other cannot share a place and time; a conflict found at approval puts the permit on hold until it clears', async () => {
  const r = await ready(opened); const w = await world(r); w.cert(w.w1, 'WAH', plusDay(300)); const hot = await mkType(r, { code: 'HOT', name: 'Hot work', conflicts: ['CONF', 'HOT'] }); const conf = await mkType(r, { code: 'CONF', name: 'Confined space', conflicts: ['HOT'] });
  const a = await mkPermit(r, w, hot, { title: 'Weld the bracket' }); const q = (await r.call(U.se, 'GET', `/permits/conflicts?siteId=${r.site}&locationId=${w.loc}&typeId=${conf.id}&validFrom=${encodeURIComponent(local(0))}&validTo=${encodeURIComponent(local(4))}`)).json.data; assert.equal(q.length, 0);
  await issue(r, a); const q2 = (await r.call(U.se, 'GET', `/permits/conflicts?siteId=${r.site}&locationId=${w.loc}&typeId=${conf.id}&validFrom=${encodeURIComponent(local(0))}&validTo=${encodeURIComponent(local(4))}`)).json.data; assert.deepEqual(q2.map((x) => x.type), ['HOT']);
  const b = await mkPermit(r, w, conf, { title: 'Clean the tank' }); const sb = await r.call(U.se, 'POST', `/permits/${b.id}/submit`); assert.equal(sb.status, 400); assert.match(JSON.stringify(sb.json), /Conflicts with permit PTW.*HOT/);
  const other = fill(r.d, 'proj_locations', { company_id: 1, project_id: r.A, code: 'GF', name: 'Ground floor', loc_type: 'ZONE', loc_status: 'ACTIVE' }); assert.equal((await r.call(U.se, 'PATCH', `/permits/${b.id}`, { locationId: other })).status, 200); assert.equal((await r.call(U.se, 'POST', `/permits/${b.id}/submit`)).status, 202, 'another place is fine');
  const c = await mkPermit(r, w, conf, { title: 'Inspect the sump', validFrom: local(7), validTo: local(10) }); assert.equal((await r.call(U.se, 'POST', `/permits/${c.id}/submit`)).status, 202, 'another time is fine');
  const d = await mkPermit(r, w, conf, { title: 'Clean the pit' }); await r.call(U.se, 'PATCH', `/permits/${d.id}`, { locationId: other }); r.d.prepare("UPDATE hse_permits SET location_id = ? WHERE id = ?").run(other, d.id); await r.call(U.se, 'POST', `/permits/${d.id}/submit`);
  r.d.prepare("UPDATE hse_permits SET location_id = ?, permit_status = 'ACTIVE', status = 'APPROVED', valid_from = ?, valid_to = ? WHERE id = ?").run(other, local(-1), local(5), b.id); const wf = r.wf('hse_permits', d.id); r.d.prepare("UPDATE hse_permits SET location_id = ? WHERE id = ?").run(w.loc, d.id);
  const sys = r.d.prepare('SELECT id FROM hse_permits WHERE id = ?').get(a.id); assert.ok(sys); r.d.prepare("UPDATE hse_permits SET type_id = ? WHERE id = ?").run(hot.id, b.id); r.d.prepare("UPDATE hse_permits SET location_id = ? WHERE id = ?").run(w.loc, b.id);
  assert.equal((await r.act(U.hsee, wf)).status, 200); const held = (await r.call(U.pm, 'GET', `/permits/${d.id}`)).json.data; assert.equal(held.permitStatus, 'ON_HOLD'); assert.match(held.holdReason, /Conflicts with/);
  assert.equal((await r.call(U.hsee, 'POST', `/permits/${d.id}/activate`)).status, 400, 'still in conflict'); r.d.prepare("UPDATE hse_permits SET permit_status = 'CLOSED' WHERE id IN (?, ?)").run(a.id, b.id); const act = await r.call(U.hsee, 'POST', `/permits/${d.id}/activate`); assert.equal(act.status, 200, JSON.stringify(act.json)); assert.equal(act.json.data.permitStatus, 'ACTIVE');
});

test('FR-03 extension, suspension, expiry and closure with the site handback; an incident suspends every active permit of the site', async () => {
  const r = await ready(opened); const w = await world(r); w.cert(w.w1, 'WAH', plusDay(300)); const t = await mkType(r, { maxHours: 8 }); const iso = await mkType(r, { code: 'ISO', name: 'Electrical isolation', requiredCerts: ['WAH'], requiresIsolation: true });
  const p = await issue(r, await mkPermit(r, w, t, { validTo: local(2) })); const ext = await r.call(U.hsee, 'POST', `/permits/${p.id}/extend`, { validTo: local(11), reason: 'Work needs another shift' }); assert.equal(ext.status, 400, 'by at most the shift'); const e1 = await r.call(U.hsee, 'POST', `/permits/${p.id}/extend`, { validTo: local(8), reason: 'Work needs more time' }); assert.equal(e1.status, 200, JSON.stringify(e1.json)); assert.deepEqual([e1.json.data.extensionCount, e1.json.data.validTo], [1, local(8)]);
  assert.equal((await r.call(U.se, 'POST', `/permits/${p.id}/extend`, { validTo: local(12), reason: 'More time please' })).status, 403); assert.equal((await r.call(U.hsee, 'POST', `/permits/${p.id}/extend`, { validTo: local(7), reason: 'Earlier than before' })).status, 400); assert.equal((await r.call(U.hsee, 'POST', `/permits/${p.id}/extend`, { validTo: local(15), reason: 'Second extension' })).status, 200); assert.equal((await r.call(U.hsee, 'POST', `/permits/${p.id}/extend`, { validTo: local(22), reason: 'Third extension' })).status, 422, 'two extensions at most');
  const sus = await r.call(U.cm, 'POST', `/permits/${p.id}/suspend`, { reason: 'Wind speed above the limit' }); assert.equal(sus.json.data.permitStatus, 'SUSPENDED'); assert.equal((await r.call(U.hsee, 'POST', `/permits/${p.id}/suspend`, { reason: 'Again please' })).status, 422); assert.equal((await r.call(U.se, 'POST', `/permits/${p.id}/suspend`, { reason: 'Not mine to do' })).status, 403);
  const rs = await r.call(U.hsee, 'POST', `/permits/${p.id}/resume`, {}); assert.equal(rs.status, 200, JSON.stringify(rs.json));
  const i = await mkPermit(r, w, iso, { title: 'Isolate the distribution board' }); await r.call(U.se, 'POST', `/permits/${i.id}/isolations`, { point: 'DB-3 incomer', method: 'LOTO', tag: 'LOTO-3' }); const act = await issue(r, i); assert.equal(act.permitStatus, 'ACTIVE');
  const noClear = await r.call(U.se, 'POST', `/permits/${i.id}/close`, { siteClear: true, workComplete: true }); assert.equal(noClear.status, 400); assert.match(JSON.stringify(noClear.json), /Remove the isolation first: LOTO-3/); assert.equal((await r.call(U.se, 'POST', `/permits/${i.id}/close`, { siteClear: false, workComplete: true })).status, 400);
  assert.equal((await r.call(U.se, 'POST', `/permits/${i.id}/isolations/remove`, { index: 0 })).json.data.isolations[0].removedBy, 'se1'); const closed = await r.call(U.se, 'POST', `/permits/${i.id}/close`, { siteClear: true, workComplete: true, note: 'Area clear and locked' }); assert.equal(closed.status, 200, JSON.stringify(closed.json)); assert.deepEqual([closed.json.data.permitStatus, closed.json.data.handback.siteClear], ['CLOSED', true]);
  const svc = hseOf(r.d).svc; const sw = svc.permits.suspendFor(1, { siteId: r.site, reason: 'Serious incident INC-1' }); assert.equal(sw.suspended, 1, 'the first permit is active again'); assert.equal((await r.call(U.pm, 'GET', `/permits/${p.id}`)).json.data.permitStatus, 'SUSPENDED');
  r.d.prepare("UPDATE hse_permits SET permit_status = 'ACTIVE', valid_to = ? WHERE id = ?").run(local(-1), p.id); const ex = svc.permits.sweep(1); assert.equal(ex.expired, 1); const ep = (await r.call(U.pm, 'GET', `/permits/${p.id}`)).json.data; assert.equal(ep.permitStatus, 'EXPIRED'); await r.drain(); assert.equal(r.events('hse.permit.expired').length, 1); assert.equal(svc.permits.sweep(1).expired, 0, 'once');
  const cl = await r.call(U.se, 'POST', `/permits/${p.id}/close`, { siteClear: true, workComplete: true }); assert.equal(cl.status, 200, 'an expired permit is still closed with the handback'); assert.equal((await r.call(U.se, 'POST', `/permits/${p.id}/close`, { siteClear: true, workComplete: true })).status, 422);
});

test('FR-05 BR-01 a work authorisation that needs a permit needs an active one: an expired, suspended or closed permit no longer counts; a bare reference is accepted unless the company asks for the register', async () => {
  const r = await ready(opened); const w = await world(r); w.cert(w.w1, 'WAH', plusDay(300)); const t = await mkType(r); const wa = { id: 7001, company_id: 1, org_project_id: r.A, permit_required: 1, permit_ref: 'PTW-HAND-1' };
  const run = (x = wa) => waCheckHooks.map((h) => h(r.d, x)).filter((c) => c && c.code === 'PERMIT_TO_WORK'); assert.deepEqual(run(), [], 'a hand-typed reference is accepted as before'); assert.deepEqual(run({ ...wa, permit_required: 0 }), []); r.setParam('hse.permit.require_register_for_wa', 'true', 'boolean'); assert.equal(run()[0].result, 'FAIL'); assert.match(run()[0].message, /permit register/);
  const p = await issue(r, await mkPermit(r, w, t, { waId: null })); r.d.prepare('UPDATE hse_permits SET wa_id = NULL WHERE id = ?').run(p.id); assert.equal(run({ ...wa, permit_ref: p.docNo })[0].result, 'PASS'); assert.match(run({ ...wa, permit_ref: p.docNo })[0].message, /active until/);
  await r.call(U.cm, 'POST', `/permits/${p.id}/suspend`, { reason: 'Unsafe scaffolding' }); const f = run({ ...wa, permit_ref: p.docNo })[0]; assert.equal(f.result, 'FAIL'); assert.match(f.message, /suspended/);
  await r.call(U.hsee, 'POST', `/permits/${p.id}/resume`, {}); assert.equal(run({ ...wa, permit_ref: p.docNo })[0].result, 'PASS'); r.d.prepare('UPDATE hse_permits SET valid_to = ? WHERE id = ?').run(local(-1), p.id); assert.equal(run({ ...wa, permit_ref: p.docNo })[0].result, 'FAIL', 'an expired permit closes the eligibility even before the sweep'); assert.match(run({ ...wa, permit_ref: p.docNo })[0].message, /ended at/);
  r.d.prepare('UPDATE hse_permits SET wa_id = 7001, valid_to = ? WHERE id = ?').run(local(5), p.id); assert.equal(run({ ...wa, permit_ref: null })[0].result, 'PASS', 'a permit named on the authorisation counts'); r.d.prepare("UPDATE hse_permits SET permit_status = 'CLOSED' WHERE id = ?").run(p.id); assert.match(run({ ...wa, permit_ref: null })[0].message, /closed/);
});

test('AC-03 FR-02 amendment replaces the permit when approved; the board shows the permits of the site; the roles and the flag', async () => {
  const r = await ready(opened); const w = await world(r); w.cert(w.w1, 'WAH', plusDay(300)); w.cert(w.w2, 'WAH', plusDay(300)); const t = await mkType(r); const p = await issue(r, await mkPermit(r, w, t));
  const a = await r.call(U.hsee, 'POST', `/permits/${p.id}/amend`, { reason: 'Add a second rigger' }); assert.equal(a.status, 200, JSON.stringify(a.json)); assert.equal(a.json.data.amendedFrom, p.id); assert.equal((await r.call(U.hsee, 'POST', `/permits/${p.id}/amend`, { reason: 'And again please' })).status, 409);
  await r.call(U.hsee, 'PATCH', `/permits/${a.json.data.id}`, { workers: [{ kind: 'WORKER', id: w.w1.id }, { kind: 'WORKER', id: w.w2.id }] }); assert.equal((await r.call(U.hsee, 'POST', `/permits/${a.json.data.id}/submit`)).status, 202); assert.equal((await r.act(U.hsee2, r.wf('hse_permits', a.json.data.id))).status, 200);
  assert.deepEqual([(await r.call(U.pm, 'GET', `/permits/${p.id}`)).json.data.permitStatus, (await r.call(U.pm, 'GET', `/permits/${p.id}`)).json.data.status, (await r.call(U.pm, 'GET', `/permits/${a.json.data.id}`)).json.data.permitStatus], ['CLOSED', 'SUPERSEDED', 'ACTIVE']);
  const b = (await r.call(U.secsup, 'GET', `/permits/board?siteId=${r.site}`)); assert.equal(b.status, 200); assert.deepEqual([b.json.data.totals.active, b.json.data.active[0].workerCount], [1, 2]); const pending = await mkPermit(r, w, t, { title: 'Next job' }); await r.call(U.se, 'POST', `/permits/${pending.id}/submit`); assert.equal((await r.call(U.pm, 'GET', `/permits/board?siteId=${r.site}`)).json.data.totals.waiting, 1);
  for (const [who, path, want] of [[U.hsee, '/permits', 200], [U.cm, '/permits', 200], [U.pm, '/permits', 200], [U.dir, '/permits', 200], [U.aud, '/permits', 200], [U.secsup, '/permits', 200], [U.csup, '/permits', 200], [U.prm, '/permits', 403], [U.xcli, '/permits', 403], [U.hrm, '/permit-types', 403]]) assert.equal((await r.call(who, 'GET', path)).status, want, `${who.roles} ${path}`);
  assert.equal((await r.call(U.secsup, 'POST', '/permits', permitBody(r, w, t))).status, 403); r.d.prepare("UPDATE core_feature_flags SET enabled = 0 WHERE key = 'ff.hse.p1902'").run(); assert.equal((await r.call(U.hsee, 'GET', '/permits')).status, 404); assert.equal((await r.call(U.hsee, 'GET', '/plans')).status, 200, 'the other HSE parts are not affected');
});

test('P549, P550 and P552 use the assigned project for report choices, permit lookups and board sites', async () => {
  const { authzOf } = await import('../src/server/platform/authz/index.js');
  const r = await ready(opened);
  const authz = authzOf(r.d);
  authz.seed();
  const id = fill(r.d, 'iam_users', { company_id: 1, username: 'forms-supervisor', display_name: 'Supervisor', roles_json: '[]' });
  r.d.prepare("INSERT INTO iam_assignments (company_id,user_id,role_id,scope_type,scope_ids_json,status,created_by) SELECT 1,?,id,'PROJECT',?,'ACTIVE','fixture' FROM iam_roles WHERE code='CSUP'").run(id, JSON.stringify([r.B]));
  authz.invalidate();
  const actor = { companyId: 1, userId: id, user: 'forms-supervisor', roles: [] };
  const svc = hseOf(r.d).svc;
  const visibleSite = fill(r.d, 'org_sites', { company_id: 1, org_project_id: r.B, code: 'B552', name: 'Assigned site' });
  const boardSiteIds = svc.permits.boardSites(actor).map(site => site.id);
  assert.ok(boardSiteIds.includes(visibleSite));
  assert.ok(!boardSiteIds.includes(r.site), 'board options exclude the other project');
  assert.equal((await r.call(U.prm, 'GET', '/permits/board/sites')).status, 403);
  const report = svc.compliance(actor, {});
  assert.deepEqual(report.projects.map(p => p.id), [r.B]);
  assert.ok(report.sites.every(s => s.projectId === r.B));
  assert.deepEqual(svc.compliance(actor, { projectId: r.A }).sites, []);
  const options = svc.permits.options(actor, { projectId: r.B });
  assert.deepEqual(options.projects.map(p => p.id), [r.B]);
  assert.ok(options.sites.every(s => s.projectId === r.B));
  assert.throws(() => svc.permits.options(actor, { projectId: r.A }), /project does not exist/);
  assert.throws(() => svc.exportCompliance(actor), /hse.induction.export/);
  const grant = r.d.prepare("INSERT INTO iam_assignments (company_id,user_id,role_id,scope_type,scope_ids_json,status,created_by) SELECT 1,?,id,?,?,'ACTIVE','fixture' FROM iam_roles WHERE code=?");
  grant.run(id, 'COMPANY', '[]', 'HSEE');
  grant.run(id, 'PROJECT', JSON.stringify([r.B]), 'HSEO');
  authz.invalidate();
  const exporter = { companyId: 1, userId: id, user: 'forms-supervisor', roles: [] };
  const secondSite = fill(r.d, 'org_sites', { company_id: 1, org_project_id: r.B, code: 'EX549', name: 'Exportable site' });
  assert.ok(svc.compliance(exporter).sites.some(row => row.siteId === r.site));
  const csv = svc.exportCompliance(exporter).buffer.toString();
  assert.match(csv, /EX549/);
  assert.ok(!csv.includes(svc.compliance(exporter).sites.find(row => row.siteId === r.site).site + ','));
  assert.ok(svc.compliance(exporter).sites.some(row => row.siteId === secondSite));
});

test('P553 register pages and exports agree on filters, selection and permit scope', async () => {
  const r = await ready(opened);
  const type = await mkType(r, { code: 'REG', requiredCerts: [] });
  const insert = r.d.prepare(`INSERT INTO hse_permits
    (company_id, org_project_id, org_site_id, doc_no, type_id, risk_class, title, supervisor, valid_from, valid_to)
    VALUES (1, ?, ?, ?, ?, ?, 'Platform inspection', 'Shift supervisor', '2026-12-10T09:00', '2026-12-10T15:00')`);
  const ids = [];
  for (let i = 0; i < 105; i++) {
    ids.push(Number(insert.run(r.A, r.site, 'PT-' + String(i).padStart(3, '0'), type.id, i === 104 ? 'HIGH' : 'NORMAL').lastInsertRowid));
  }
  const query = 'q=Platform&filter[risk]=NORMAL&sort=docNo';
  const page = await r.call(U.hsee, 'GET', '/permits?' + query + '&pageSize=25&page=5');
  assert.equal(page.json.meta.total, 104);
  assert.equal(page.json.meta.totalPages, 5);
  assert.deepEqual(page.json.data.map(row => row.docNo), ['PT-100', 'PT-101', 'PT-102', 'PT-103']);
  assert.equal(page.json.data[0].risk, 'NORMAL');
  assert.equal(page.json.data[0].site, 'QS1');
  for (const endpoint of ['/api/v1/hse/permits/export?', '/api/v1/ui/lists/hse.permits/export?format=csv&']) {
    const full = await r.api.raw('GET', endpoint + query, U.hsee);
    assert.equal(full.status, 200, full.buffer.toString());
    assert.equal(Number(full.headers.get('x-export-rows')), 104);
    const lines = full.buffer.toString().split(/\r?\n/).filter(line => line.includes('PT-'));
    assert.equal(lines.length, 104);
    assert.match(lines.at(-1), /PT-103/);
    const selected = await r.api.raw('GET', endpoint + query + '&ids=' + ids.slice(-2).join(','), U.hsee);
    assert.equal(Number(selected.headers.get('x-export-rows')), 1);
    assert.match(selected.buffer.toString(), /PT-103/);
    assert.doesNotMatch(selected.buffer.toString(), /PT-104/);
    assert.equal((await r.api.raw('GET', endpoint + query, U.csup)).status, 403);
  }

  const { authzOf } = await import('../src/server/platform/authz/index.js');
  const authz = authzOf(r.d);
  authz.seed();
  const user = fill(r.d, 'iam_users', { company_id: 1, username: 'permit-review', display_name: 'Reviewer', roles_json: '[]' });
  const grant = r.d.prepare("INSERT INTO iam_assignments (company_id,user_id,role_id,scope_type,scope_ids_json,status,created_by) SELECT 1,?,id,?,?,'ACTIVE','test' FROM iam_roles WHERE code=?");
  grant.run(user, 'COMPANY', '[]', 'CSUP');
  grant.run(user, 'PROJECT', JSON.stringify([r.B]), 'HSEE');
  authz.invalidate();
  const actor = { companyId: 1, userId: user, user: 'permit-review', roles: [] };
  const siteB = fill(r.d, 'org_sites', { company_id: 1, org_project_id: r.B, code: 'B553', name: 'Accessible site' });
  insert.run(r.B, siteB, 'PT-EXPORT', type.id, 'NORMAL');
  const svc = hseOf(r.d).svc;
  assert.equal(svc.permits.list(actor, {}).meta.total, 106);
  const scoped = svc.exportPermits(actor);
  assert.equal(scoped.rows, 1);
  assert.match(scoped.buffer.toString(), /PT-EXPORT/);
});
