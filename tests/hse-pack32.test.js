import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { attachFile, U, ready, fill, workerOf } from './hse-helpers.js';
import { hseOf } from '../src/server/modules/hse/index.js';

// PACK-32 (ff.hse.pack32): permits warn before they end and their expiry tells the site to stop work; the phone incident report keeps the location
// of the phone and a voice note. Built on the 19.02 and 19.03 fixtures.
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
const flagOn = (d) => d.prepare("INSERT OR IGNORE INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.hse.pack32', 1, 'test', 0, 1)").run();
const ntf = (d, like) => d.prepare("SELECT COUNT(*) AS n FROM ntf_notifications WHERE template_code = 'hse.permit.alert' AND data_json LIKE ?").get(`%${like}%`).n;

// PACK-32 (ff.hse.pack32): work stops when the permit ends: a warning before the end (once), and the expiry says STOP WORK with its own event.
test('PACK-32 a permit warns before it ends and its expiry tells the site to stop work (flag on); as before with the flag off', async () => {
  const r = await ready(opened); const w = await world(r); w.cert(w.w1, 'WAH', plusDay(300)); const t = await mkType(r, { maxHours: 8 }); const svc = hseOf(r.d).svc;
  const p = await issue(r, await mkPermit(r, w, t, { validTo: local(6) })); assert.equal(p.permitStatus, 'ACTIVE');
  r.d.prepare('UPDATE hse_permits SET valid_to = ? WHERE id = ?').run(local(0.25), p.id);
  assert.equal(svc.permits.sweep(1).warned, 0, 'flag off: no warning'); flagOn(r.d);
  const s1 = svc.permits.sweep(1); assert.deepEqual([s1.warned, s1.expired], [1, 0], 'ends within 30 minutes: warned'); await r.drain(); assert.ok(ntf(r.d, 'must stop') >= 1);
  r.d.prepare('UPDATE hse_permits SET valid_to = ? WHERE id = ?').run(local(-0.1), p.id); const s2 = svc.permits.sweep(1); assert.equal(s2.expired, 1);
  assert.equal((await r.call(U.pm, 'GET', `/permits/${p.id}`)).json.data.permitStatus, 'EXPIRED'); await r.drain(); assert.equal(r.events('hse.permit.stop_work').length, 1); assert.ok(ntf(r.d, 'STOP WORK') >= 1);
  assert.equal(svc.permits.sweep(1).expired, 0, 'once');
});

// PACK-32 (ff.hse.pack32): the phone report carries where the phone was and a voice note; refused with the flag off; an audio file only; 404 for another company.
test('PACK-32 an incident reported on the phone keeps its location and its voice note', async () => {
  const r = await ready(opened); const occurredAt = local(-1);
  const body = { projectId: r.A, siteId: r.site, incidentType: 'NEAR_MISS', occurredAt, description: 'A sheet fell from the scaffold near the hoist', geo: { lat: 17.385044, lng: 78.486671, accuracyM: 12 } };
  const off = await r.call(U.csup, 'POST', '/incidents', body); assert.equal(off.status, 400, 'flag off: no location'); flagOn(r.d);
  assert.equal((await r.call(U.csup, 'POST', '/incidents', { ...body, geo: { lat: 95, lng: 78 } })).status, 400, 'a latitude is within 90');
  const c = await r.call(U.csup, 'POST', '/incidents', body); assert.equal(c.status, 201, JSON.stringify(c.json)); const id = c.json.data.id;
  const got = (await r.call(U.hsee, 'GET', `/incidents/${id}`)).json.data; assert.deepEqual(got.capture, { lat: 17.385044, lng: 78.486671, accuracyM: 12, voiceFileId: null });
  const jpg = attachFile(r, 'hse_incidents', id, 'scene.jpg'); assert.equal((await r.call(U.csup, 'POST', `/incidents/${id}/voice`, { fileId: jpg })).status, 400, 'a photo is not a voice note');
  r.d.prepare("INSERT INTO core_files (company_id, storage_key, original_name, extension, mime, category, size_bytes, sha256, linked_entity, linked_id, created_by) VALUES (1, 'p32/note.webm', 'note.webm', 'webm', 'audio/webm', 'document', 100, 'cd', 'hse_incidents', ?, 'csup1')").run(id);
  const audio = Number(r.d.prepare("SELECT id FROM core_files WHERE storage_key = 'p32/note.webm'").get().id);
  assert.equal((await r.call(U.xcli, 'POST', `/incidents/${id}/voice`, { fileId: audio })).status, 403);
  const v = await r.call(U.csup, 'POST', `/incidents/${id}/voice`, { fileId: audio }); assert.equal(v.status, 200, JSON.stringify(v.json)); assert.equal(v.json.data.capture.voiceFileId, audio);
  assert.equal(r.d.prepare("SELECT COUNT(*) AS n FROM core_audit_log WHERE entity = 'hse_incidents' AND entity_id = ? AND action = 'voice_note'").get(String(id)).n, 1);
});
