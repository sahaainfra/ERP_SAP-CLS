import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { todayIST } from '../src/shared/dates.js';
import { U, ready, partnerOf, receiveForInspection } from './qa-helpers.js';

// PACK-31 (ff.qa.pack31): a failed cube result (IS 456) and a rejected material test raise their NCR at once, once; an NCR reworked, repaired or rejected
// needs closure evidence on file; the NCR analysis gives the cost of quality (rectification less back-charges, by type and party). Flag off: as before.
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const TODAY = todayIST(); const plus = (n) => new Date(Date.parse(`${TODAY}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const flagOn = (d) => d.prepare("INSERT OR IGNORE INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.qa.pack31', 1, 'test', 0, 1)").run();
async function approvedIrs(r, n = 3) {
  const out = []; for (let i = 0; i < n; i += 1) { const c = await r.call(U.se, 'POST', '/inspection-requests', { projectId: r.A, activityId: r.a1, pointType: 'HOLD', description: `Pre-pour inspection ${i + 1}`, requestedFor: plus(1), submit: true }); assert.equal(c.status, 201, JSON.stringify(c.json)); await r.call(U.qce, 'POST', `/inspection-requests/${c.json.data.id}/assess`, {}); assert.equal((await r.act(U.qce, r.wf('qa_inspection_requests', c.json.data.id))).status, 200); out.push(c.json.data.id); }
  return out;
}
const allYes = ['REBAR', 'COVER', 'SHUTTERING', 'CLEANING', 'EMBEDMENTS', 'EQUIPMENT', 'CURING'].map((code) => ({ code, result: 'YES' }));
async function clearedCard(r, o = {}) {
  const c = await r.call(U.se, 'POST', '/pour-cards', { projectId: r.A, siteId: r.site, activityId: r.a1, element: 'Footing F1', grade: 'M25', fck: 25, plannedVolume: 12.5, plannedOn: plus(1), ...o }); assert.equal(c.status, 201, JSON.stringify(c.json)); const id = c.json.data.id; const irs = await approvedIrs(r);
  const up = await r.call(U.se, 'PATCH', `/pour-cards/${id}`, { irLinks: [{ kind: 'REINFORCEMENT', irId: irs[0] }, { kind: 'SHUTTERING', irId: irs[1] }, { kind: 'EMBEDMENT', irId: irs[2] }], checks: allYes }); assert.equal(up.status, 200, JSON.stringify(up.json));
  assert.equal((await r.call(U.se, 'POST', `/pour-cards/${id}/submit`)).status, 202); const w = r.wf('qa_pour_cards', id); assert.equal((await r.act(U.qce, w)).status, 200); assert.equal((await r.act(U.cm, w)).status, 200); return id;
}
const cubesOf = async (r, id, castDate = TODAY, o = {}) => { const s = await r.call(U.se, 'POST', `/pour-cards/${id}/samples`, { cubes: 6, castDate, ...o }); assert.equal(s.status, 201, JSON.stringify(s.json)); return s.json.data; };
const result = (r, s, strengths) => r.call(U.qce, 'POST', `/cube-samples/${s.id}/results`, { ageDays: 28, strengths, testedOn: TODAY });
const ncrsFrom = (r) => r.d.prepare("SELECT n.* FROM qa_ncrs n JOIN qa_cube_results c ON c.ncr_id = n.id").all();

test('PACK-31 a failed 28-day cube raises its NCR at once (flag on), linked to the result, once; a pass raises none; with the flag off the NCR stays manual', async () => {
  const r = await ready(opened); const id = await clearedCard(r);
  const off = await result(r, await cubesOf(r, id, plus(-28)), [19, 20, 21]); assert.equal(off.status, 201, JSON.stringify(off.json)); assert.equal(off.json.data.results.find((x) => x.ageDays === 28).acceptance, 'FAIL'); assert.equal(ncrsFrom(r).length, 0, 'flag off: manual');
  flagOn(r.d);
  const pass = await result(r, await cubesOf(r, id, plus(-28)), [29, 30, 31]); assert.equal(pass.status, 201); assert.equal(ncrsFrom(r).length, 0, 'a pass raises nothing');
  const fail = await result(r, await cubesOf(r, id, plus(-28)), [18, 19, 20]); assert.equal(fail.status, 201, JSON.stringify(fail.json));
  const res = fail.json.data.results.find((x) => x.ageDays === 28); const n = ncrsFrom(r); assert.equal(n.length, 1, 'raised at once');
  assert.deepEqual([n[0].status, n[0].ncr_type, n[0].severity, n[0].spec_ref], ['OPEN', 'MATERIAL', 'MAJOR', 'IS 456, M25']); assert.match(n[0].description, /core tests/);
  assert.equal(r.d.prepare('SELECT ncr_id FROM qa_cube_results WHERE id = ?').get(res.id).ncr_id, n[0].id);
  assert.equal((await r.call(U.qce, 'POST', `/cube-results/${res.id}/raise-ncr`, {})).status, 409, 'not twice');
  await r.drain(); assert.ok(r.events('qa.ncr.raised').length >= 1);
});

test('PACK-31 a rejected material test raises one NCR against the supplier with the standard of the test (flag on)', async () => {
  const r = await ready(opened); flagOn(r.d); const stock = await receiveForInspection(r, 100);
  const c = await r.call(U.qcm, 'POST', '/test-catalogue', { code: 'CEM-STR', name: 'Cement compressive strength (28 days)', standard: 'IS 269', parameters: [{ code: 'STR28', name: 'Compressive strength', unit: 'MPa', min: 53, max: null }], freqBasis: 'NONE', freqQty: 0, labType: 'SITE', materialItemId: stock.itemId }); assert.equal(c.status, 201, JSON.stringify(c.json));
  const eq = await r.call(U.qce, 'POST', '/lab-equipment', { code: 'UTM-P31', name: 'Compression machine', projectId: r.A, lastCalibrated: plus(-30), intervalDays: 365 }); assert.equal(eq.status, 201);
  const q = await r.call(U.qce, 'POST', '/test-requests', { grnLineId: stock.lineId, catalogueId: c.json.data.id, sampleRef: 'S-1' }); assert.equal(q.status, 201, JSON.stringify(q.json)); const id = q.json.data.id;
  assert.equal((await r.call(U.qce, 'PATCH', `/test-requests/${id}`, { visualOk: true, documentsOk: true, results: [{ parameter: 'STR28', value: 45, equipmentId: eq.json.data.id }] })).status, 200);
  assert.equal((await r.call(U.qce, 'POST', `/test-requests/${id}/submit`)).status, 202); assert.equal((await r.act(U.qce2, r.wf('qa_test_requests', id))).status, 200);
  const n = r.d.prepare("SELECT * FROM qa_ncrs WHERE origin_kind = 'TEST' AND origin_id = ?").all(String(id)); assert.equal(n.length, 1, 'one NCR for the rejected lot');
  assert.deepEqual([n[0].ncr_type, n[0].responsible_type, n[0].responsible_id, n[0].disposition], ['MATERIAL', 'SUPPLIER', stock.vendorId, 'REJECT']); assert.match(n[0].spec_ref, /IS 269/); assert.match(n[0].description, /failed Cement compressive strength/);
});

test('PACK-31 an NCR reworked needs closure evidence on file before closure (flag on); the analysis gives the cost of quality by type and party', async () => {
  const r = await ready(opened); const sub = partnerOf(r);
  const c = await r.call(U.qce, 'POST', '/ncrs', { projectId: r.A, siteId: r.site, activityId: r.a1, ncrType: 'WORKMANSHIP', severity: 'MINOR', description: 'Plaster cracks on the wall W2', specRef: 'IS 1661', disposition: 'REWORK', raise: true, responsibleType: 'SUBCONTRACTOR', responsibleId: sub }); assert.equal(c.status, 201, JSON.stringify(c.json)); const id = c.json.data.id;
  assert.equal((await r.call(U.qce, 'PATCH', `/ncrs/${id}`, { rectificationCost: 15000, backcharge: 6000 })).status, 200);
  assert.equal((await r.call(U.se, 'POST', `/ncrs/${id}/rectify`, { note: 'Cracks cut and refilled' })).status, 200);
  r.d.prepare('UPDATE qa_ncrs SET reinspection_verified = 1 WHERE id = ?').run(id);
  const before = (await r.call(U.qcm, 'GET', '/ncr-analysis')).json.data; assert.equal(before.costOfQuality, null, 'flag off: no breakdown'); assert.equal(before.rectificationCost, 15000);
  flagOn(r.d);
  const noEv = await r.call(U.qce, 'POST', `/ncrs/${id}/request-closure`, {}); assert.equal(noEv.status, 400); assert.match(JSON.stringify(noEv.json), /closure evidence/);
  r.d.prepare("INSERT INTO core_files (company_id, storage_key, original_name, extension, mime, category, size_bytes, sha256, linked_entity, linked_id, created_by) VALUES (1, 'p31/after.jpg', 'after.jpg', 'jpg', 'image/jpeg', 'image', 10, 'ab', 'qa_ncrs', ?, 'qce1')").run(id);
  const ok = await r.call(U.qce, 'POST', `/ncrs/${id}/request-closure`, { note: 'Refilled, photographed' }); assert.equal(ok.status, 202, JSON.stringify(ok.json));
  const a = (await r.call(U.qcm, 'GET', '/ncr-analysis')).json.data.costOfQuality; assert.deepEqual([a.ncrs, a.rectification, a.backcharge, a.recovered, a.net], [1, 15000, 6000, 0, 9000]);
  assert.deepEqual([a.byType[0].code, a.byType[0].net], ['WORKMANSHIP', 9000]); assert.equal(a.byResponsible[0].backcharge, 6000);
  assert.equal((await r.call(U.se, 'GET', '/ncr-analysis')).json.data.costOfQuality ?? null, null, 'masked for those who may not see costs');
});
