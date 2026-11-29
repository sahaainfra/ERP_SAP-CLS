import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import '../src/server/modules/registry.js';
import { summariseIfc } from '../src/server/platform/files/ifc.js';
import { runtimeOf } from '../src/server/platform/runtime/index.js';
import { setupCompany, startApi } from './helpers.js';

// PACK-33 (11.01, 04.10): a superseded drawing revision cannot be issued (on a transmittal at creation, and at sending when it was superseded meanwhile);
// a BIM model (IFC) is stored in the document register and summarised from its text with ff.engg.pack33 (no 3D viewer is claimed).
// Built on the fixtures of the 11.01 tests (drawing register, revisions, transmittals and distribution).
// T-01 a superseding IFC revision restricts the old revision (its file is closed to site teams, the site view shows only the current IFC) and notifies every holder of a controlled copy; T-02 the response codes of a transmittal update the drawing.
// Also: the register fields and links, the IFC approval chain (document control, design coordinator, project manager; the sender never signs), the other status codes issue at once, the schedule and overdue report, the use check that work authorisation reads,
// incoming transmittals, the amendments, roles, the flag and the isolation between companies.
const E = '/api/v1/engg';
const W = '/api/v1/workflow';
const C = '/api/v1/core';
const json = { 'content-type': 'application/json' };
let seq = 0;
const key = () => ({ ...json, 'idempotency-key': `eg-${Date.now().toString(36)}-${(seq += 1)}-${Math.random().toString(36).slice(2, 8)}` });
const as = (roles, user, company = '1') => ({ roles, user, company });
const doc1 = as('DOC', 'edoc1'); const doc2 = as('DOC', 'edoc2'); const des = as('DESIGN', 'edes1'); const pm = as('PM', 'epm1');
const opened = []; const dirs = [];
after(async () => { for (const a of opened) await a.close(); for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const plus = (n) => new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

async function setup() {
  const storage = mkdtempSync(join(tmpdir(), 'erp-engg-')); dirs.push(storage);
  const api = await startApi({}, { storagePath: storage });
  opened.push(api);
  await setupCompany(api);
  for (const [n, r] of [['edoc1', ['DOC']], ['edoc2', ['DOC']], ['edes1', ['DESIGN']], ['epm1', ['PM']], ['epm2', ['PM']], ['ese1', ['SE']], ['ese2', ['SE']], ['ecm1', ['CM']], ['ebd1', ['BD']], ['eemp1', ['EMP']]]) api.db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(n, n, JSON.stringify(r), `${n}@example.com`);
  const mk = (code, name) => { const id = Number(api.db.prepare('INSERT INTO org_projects (company_id, code, name, type) VALUES (1, ?, ?, ?)').run(code, name, 'BUILDING').lastInsertRowid); api.db.prepare("INSERT INTO proj_projects (company_id, project_id, pm_user, created_by) VALUES (1, ?, 'epm1', 'test')").run(id); return id; };
  const a = mk('EGA', 'Alpha towers'); const b = mk('EGB', 'Beta bridge');
  const call = (who, method, path, body, k = key()) => api.call(method, `${E}${path}`, { ...who, headers: k, body });
  const act = async (who, instanceId, action = 'approve') => {
    const task = (await api.call('GET', `${W}/tasks?mine=assigned`, who)).json.data.rows.find((x) => x.instance.id === instanceId); assert.ok(task, `${who.user} has the task of instance ${instanceId}`);
    const r = await api.call('POST', `${W}/tasks/${task.id}/act`, { ...who, headers: key(), body: { action, comment: 'checked' } }); assert.equal(r.status, 200, JSON.stringify(r.json)); return r;
  };
  const hasTask = async (who, instanceId) => (await api.call('GET', `${W}/tasks?mine=assigned`, who)).json.data.rows.some((x) => x.instance.id === instanceId);
  const jobs = runtimeOf(api.db).jobs;
  const attach = async (who, revisionId, bytes = PNG, name = 'plan.png') => {
    const fd = new FormData(); fd.append('entity', 'engg_drawing_revision'); fd.append('entityId', String(revisionId)); fd.append('file', new Blob([bytes]), name);
    const r = await api.raw('POST', `${C}/files`, { ...who, body: fd }); assert.equal(r.status, 201, JSON.stringify(r.json)); await jobs.drain(); return r.json.data;
  };
  return { api, call, act, hasTask, attach, a, b };
}
const body = (t, over = {}) => ({ projectId: t.a, drawingNo: 'EGA-STR-001', title: 'Pier 4 reinforcement layout', discipline: 'STRUCTURAL', packageName: 'Substructure', scale: '1:50', sheetSize: 'A1', originatorType: 'CONSULTANT', originator: 'Mehta Associates', plannedReceipt: plus(-3), links: [{ type: 'ACTIVITY', ref: 'A1010 Pier 4 reinforcement' }],
  revision: { label: 'A', statusCode: 'IFC', issuePurpose: 'Issued for construction', changeNote: 'First issue', receivedOn: plus(-1) }, ...over });
/** The full path of an IFC revision: attach the file, send, document control (another one), design, project manager. */
async function issueIfc(t, rev, sender = doc1) {
  await t.attach(sender, rev.id);
  const s = await t.call(sender, 'POST', `/revisions/${rev.id}/submit`); assert.equal(s.status, 202, JSON.stringify(s.json)); assert.equal(s.json.data.status, 'SUBMITTED');
  const wf = s.json.data.workflowInstanceId;
  await t.act(doc2.user === sender.user ? doc1 : doc2, wf); await t.act(des, wf); await t.act(pm, wf);
  return (await t.call(sender, 'GET', `/revisions/${rev.id}`)).json.data;
}
const makeIfc = async (t, over = {}) => { const d = await t.call(doc1, 'POST', '/drawings', body(t, over)); assert.equal(d.status, 201, JSON.stringify(d.json)); return { drawing: d.json.data, rev: await issueIfc(t, d.json.data.revisions[0]) }; };

const IFC = `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');
FILE_NAME('Tower-A.ifc','2026-11-20T10:15:00',('Priya Rao'),('Mehta Associates'),'IfcOpenShell 0.7','Revit 2025','');
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCPROJECT('0YvctVUKr0kugbFTf53O9L',$,'Tower A',$,$,$,$,$,$);
#10=IFCBUILDINGSTOREY('1',$,'Level 1',$,$,$,$,$,.ELEMENT.,0.);
#11=IFCBUILDINGSTOREY('2',$,'Level 2',$,$,$,$,$,.ELEMENT.,3500.);
#20=IFCWALL('3',$,'W1',$,$,$,$,$,$);
#21=IFCWALL('4',$,'W2',$,$,$,$,$,$);
#22=IFCWALL('5',$,'W3',$,$,$,$,$,$);
#30=IFCSLAB('6',$,'S1',$,$,$,$,$,$);
#40=IFCCOLUMN('7',$,'C1',$,$,$,$,$);
ENDSEC;
END-ISO-10303-21;
`;

test('PACK-33 IFC summary from the text: schema, application, author and the entities by type; a file that is not ISO 10303-21 is not a model', () => {
  const s = summariseIfc(IFC);
  assert.deepEqual([s.valid, s.schema, s.name, s.timestamp, s.authors, s.organisations, s.application, s.entities], [true, 'IFC4', 'Tower-A.ifc', '2026-11-20T10:15:00', ['Priya Rao'], ['Mehta Associates'], 'Revit 2025', 8]);
  assert.deepEqual(s.byType[0], { type: 'IFCWALL', count: 3 }); assert.deepEqual(s.keyElements.map((k) => [k.type, k.count]), [['IFCBUILDINGSTOREY', 2], ['IFCWALL', 3], ['IFCSLAB', 1], ['IFCCOLUMN', 1]]);
  assert.equal(summariseIfc('%PDF-1.7 not a model').valid, false);
});

test('PACK-33 a superseded revision cannot be issued: refused on a new transmittal, and at sending when it was superseded after the draft', async () => {
  const t = await setup();
  const { drawing, rev: a } = await makeIfc(t);
  const tx = (revisionId) => ({ projectId: t.a, direction: 'OUT', party: 'Site team, Alpha towers', purpose: 'FOR_CONSTRUCTION', coverNote: 'For construction', items: [{ drawingId: drawing.id, revisionId, copies: 2 }] });
  const draft = await t.call(doc1, 'POST', '/transmittals', tx(a.id)); assert.equal(draft.status, 201, JSON.stringify(draft.json));
  const am = await t.call(doc1, 'POST', `/drawings/${drawing.id}/amend`, { label: 'B', statusCode: 'IFC', changeNote: 'Added starter bars' }); assert.equal(am.status, 201, JSON.stringify(am.json));
  await t.attach(doc1, am.json.data.id, Buffer.concat([PNG, Buffer.from('b')]), 'plan-b.png'); const b = await issueIfc(t, { id: am.json.data.id }); assert.equal(b.status, 'ISSUED');
  assert.equal((await t.call(doc1, 'GET', `/revisions/${a.id}`)).json.data.status, 'SUPERSEDED');
  const fresh = await t.call(doc1, 'POST', '/transmittals', tx(a.id)); assert.equal(fresh.status, 400, 'a superseded revision is not put on a transmittal'); assert.match(JSON.stringify(fresh.json), /SUPERSEDED, DO NOT USE: send the current one/);
  const send = await t.call(doc1, 'POST', `/transmittals/${draft.json.data.id}/submit`); assert.equal(send.status, 400, 'the draft is checked again when it is sent'); assert.match(JSON.stringify(send.json), /SUPERSEDED, DO NOT USE/);
  const ok = await t.call(doc1, 'POST', '/transmittals', tx(b.id)); assert.equal(ok.status, 201, 'the current revision goes');
});

test('PACK-33 a BIM model (IFC) is stored in the document register and summarised (flag on); not a model 422; flag off 404; another company 404', async () => {
  const t = await setup(); const D = '/api/v1/doc'; const dc = (who, method, path, body) => t.api.call(method, `${D}${path}`, { ...who, headers: key(), body });
  const c = await dc(doc1, 'POST', '/documents', { title: 'Tower A coordination model', docType: 'DRAWING', projectId: t.a, discipline: 'Architectural' }); assert.equal(c.status, 201, JSON.stringify(c.json)); const vId = c.json.data.draftVersionId; assert.ok(vId);
  const upload = async (bytes, name) => { const fd = new FormData(); fd.append('entity', 'doc_version'); fd.append('entityId', String(vId)); fd.append('file', new Blob([bytes]), name); const r = await t.api.raw('POST', `${C}/files`, { ...doc1, body: fd }); assert.equal(r.status, 201, JSON.stringify(r.json)); await runtimeOf(t.api.db).jobs.drain(); return r.json.data; };
  const f = await upload(Buffer.from(IFC, 'latin1'), 'Tower-A.ifc'); assert.equal(t.api.db.prepare('SELECT extension, category FROM core_files WHERE id = ?').get(f.id).category, 'drawing', 'an IFC file is stored as a drawing');
  assert.equal((await dc(doc1, 'GET', `/versions/${vId}/model`)).status, 404, 'flag off');
  t.api.db.prepare("INSERT OR IGNORE INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.engg.pack33', 1, 'test', 0, 1)").run();
  const m = await dc(doc1, 'GET', `/versions/${vId}/model`); assert.equal(m.status, 200, JSON.stringify(m.json));
  assert.deepEqual([m.json.data.schema, m.json.data.application, m.json.data.entities, m.json.data.viewer, m.json.data.truncated], ['IFC4', 'Revit 2025', 8, 'NOT_BUILT', false]); assert.deepEqual(m.json.data.keyElements[1], { type: 'IFCWALL', count: 3 });
  assert.equal((await dc(as('DOC', 'edocx', '2'), 'GET', `/versions/${vId}/model`)).status, 404, 'another company');
  assert.equal(t.api.db.prepare("SELECT COUNT(*) AS n FROM core_audit_log WHERE action = 'model_summary'").get().n, 1);
  const c2 = await dc(doc1, 'POST', '/documents', { title: 'Plan', docType: 'DRAWING', projectId: t.a, discipline: 'Structural' }); const fd = new FormData(); fd.append('entity', 'doc_version'); fd.append('entityId', String(c2.json.data.draftVersionId)); fd.append('file', new Blob([PNG]), 'plan.png'); assert.equal((await t.api.raw('POST', `${C}/files`, { ...doc1, body: fd })).status, 201); await runtimeOf(t.api.db).jobs.drain();
  assert.equal((await dc(doc1, 'GET', `/versions/${c2.json.data.draftVersionId}/model`)).status, 422, 'not a model');
});
