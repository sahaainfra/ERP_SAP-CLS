import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { qaOf } from '../src/server/modules/qa/index.js';
import { evaluate } from '../src/server/modules/qa/inspect.js';
import { U, Q, ready, activeTemplate, sections, key } from './qa-helpers.js';

// Part 18.01: quality plans, ITPs, checklist templates, inspections (tolerance auto-fail, photo rule, immutability of used versions), approvals, ITP application, offline and isolation.
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const steps = () => [
  { code: 'S1', seq: 1, description: 'Check formwork and cover', pointType: 'HOLD', criteria: 'Cover 40 +5/-0 mm', standardRef: 'IS 456', frequency: 'Every pour', responsibility: 'QCE', records: ['Checklist'] },
  { code: 'S2', seq: 2, description: 'Witness slump', pointType: 'WITNESS', criteria: '75-100 mm', standardRef: 'IS 1199', frequency: 'Each truck', responsibility: 'QCE', records: [] },
];
const answers = (o = {}) => [{ questionCode: 'Q1', answer: 'YES' }, { questionCode: 'Q2', numValue: o.cover ?? 42 }, { questionCode: 'Q3', answer: 'YES', ...(o.photo ? { photoFileIds: [o.photo] } : {}) }, { questionCode: 'Q4', textValue: 'ok' }];

test('T-01 BR-02 pure rules: a numeric value outside its tolerance fails the question and, set to auto-fail, the inspection; a failing critical question fails; one ordinary failure is conditional', () => {
  const t = { sections: sections(), scoring: {} }; const ans = (cover, q1 = 'YES', photos = [1]) => [{ questionCode: 'Q1', answer: q1 }, { questionCode: 'Q2', numValue: Math.round(cover * 1000) }, { questionCode: 'Q3', answer: 'YES', photoFileIds: photos }, { questionCode: 'Q4', textValue: 'x' }];
  assert.equal(evaluate(t, ans(42)).result, 'PASS', '40 +5/-0: 42 is inside'); assert.equal(evaluate(t, ans(45)).result, 'PASS', 'the limit itself is inside'); const out = evaluate(t, ans(45.1)); assert.equal(out.result, 'FAIL', 'outside the tolerance with auto-fail'); assert.equal(out.autoFail, true); assert.equal(out.defects[0].questionCode, 'Q2');
  assert.equal(evaluate(t, ans(39.9)).result, 'FAIL', 'below the target the lower tolerance is zero');
  const cond = evaluate({ sections: [{ code: 'S', title: 'S', questions: [{ code: 'A', text: 'a', type: 'YESNO' }, { code: 'B', text: 'b', type: 'YESNO' }, { code: 'C', text: 'c', type: 'YESNO' }, { code: 'D', text: 'd', type: 'YESNO' }, { code: 'E', text: 'e', type: 'YESNO' }, { code: 'F', text: 'f', type: 'YESNO' }] }], scoring: {} }, ['YES', 'YES', 'YES', 'YES', 'YES', 'NO'].map((a, i) => ({ questionCode: 'ABCDEF'[i], answer: a }))); assert.equal(cond.result, 'CONDITIONAL', 'one of six failing = 83 % is above the 80 % pass mark'); assert.equal(cond.scoreBp, 8333);
  const crit = evaluate({ sections: [{ code: 'S', title: 'S', questions: [{ code: 'A', text: 'a', type: 'YESNO', critical: true }, { code: 'B', text: 'b', type: 'YESNO' }] }], scoring: {} }, [{ questionCode: 'A', answer: 'NO' }, { questionCode: 'B', answer: 'YES' }]); assert.equal(crit.result, 'FAIL');
  const na = evaluate({ sections: [{ code: 'S', title: 'S', questions: [{ code: 'A', text: 'a', type: 'YESNO' }, { code: 'B', text: 'b', type: 'YESNO' }] }], scoring: {} }, [{ questionCode: 'A', answer: 'NA' }, { questionCode: 'B', answer: 'YES' }]); assert.equal(na.result, 'PASS'); assert.equal(na.scoreBp, 10000, 'not applicable questions do not count');
  const miss = evaluate(t, [{ questionCode: 'Q1', answer: 'YES' }, { questionCode: 'Q2', numValue: 42000 }, { questionCode: 'Q3', answer: 'YES' }]); assert.ok(miss.missing.includes('Q3:photo'), 'BR-02 a photo-required question answered without a photo');
});

test('FR-02 FR-05 the ITP: made by the quality engineer, approved by the quality control manager (not by its maker), a new version supersedes the old, and applying it plans the points of each activity', async () => {
  const r = await ready(opened); const c = await r.call(U.qce, 'POST', '/itps', { code: 'ITP-RCC', title: 'RCC footing', activityType: 'RCC', standardRef: 'IS 456', steps: steps() }); assert.equal(c.status, 201, JSON.stringify(c.json)); const id = c.json.data.id; assert.equal(c.json.data.holdPoints, 1);
  assert.equal((await r.call(U.sk, 'POST', '/itps', { code: 'ITP-X', title: 'Not allowed', activityType: 'RCC', steps: steps() })).status, 403); assert.equal((await r.call(U.qce, 'POST', '/itps', { code: 'ITP-RCC', title: 'again', activityType: 'RCC', steps: steps() })).status, 400, 'the code is used');
  assert.equal((await r.call(U.qce, 'POST', '/itps', { code: 'ITP-D', title: 'dup steps', activityType: 'RCC', steps: [steps()[0], steps()[0]] })).status, 400, 'a step code twice');
  assert.equal((await r.call(U.qce, 'POST', `/itps/${id}/apply`, { projectId: r.A, activityIds: [r.a1] })).status, 422, 'a draft is not applied');
  assert.equal((await r.call(U.qce, 'POST', `/itps/${id}/submit`)).status, 202); const w = r.wf('qa_itps', id); assert.equal((await r.tasksOf(U.qce)).some((t) => t.instance.id === w), false, 'the maker has no task'); assert.equal((await r.call(U.qce, 'PATCH', `/itps/${id}`, { title: 'changed' })).status, 409);
  assert.equal((await r.act(U.qcm, w)).status, 200); const got = (await r.call(U.qcm, 'GET', `/itps/${id}`)).json.data; assert.deepEqual([got.status, got.approvedBy], ['APPROVED', 'qcm1']);
  const ap = await r.call(U.qce, 'POST', `/itps/${id}/apply`, { projectId: r.A, activityIds: [r.a1, r.a2] }); assert.equal(ap.status, 201, JSON.stringify(ap.json)); assert.equal(ap.json.data.created, 4, 'two steps for each of two activities'); const again = await r.call(U.qce, 'POST', `/itps/${id}/apply`, { projectId: r.A, activityIds: [r.a1] }); assert.equal(again.json.data.created, 0, 'applying twice plans nothing twice');
  const pts = (await r.call(U.qce, 'GET', `/planned-points?projectId=${r.A}&activityId=${r.a1}`)).json.data; assert.deepEqual(pts.map((p) => [p.stepCode, p.pointType, p.status]), [['S1', 'HOLD', 'PLANNED'], ['S2', 'WITNESS', 'PLANNED']]);
  assert.equal((await r.call(U.qce, 'POST', `/itps/${id}/apply`, { projectId: r.B, activityIds: [r.a1] })).status, 400, 'an activity of another project'); await r.drain(); assert.equal(r.events('qa.itp.approved').length, 1); assert.equal(r.events('qa.points.planned').length, 1);
  const am = await r.call(U.qce, 'POST', `/itps/${id}/amend`, { reason: 'Add a review step' }); assert.equal(am.status, 200, JSON.stringify(am.json)); assert.deepEqual([am.json.data.versionNo, am.json.data.status], [2, 'DRAFT']); assert.equal((await r.call(U.qce, 'POST', `/itps/${id}/amend`, { reason: 'again please' })).status, 409, 'one version in preparation at a time');
  const v2 = am.json.data.id; const s2 = await r.call(U.qce, 'POST', `/itps/${v2}/submit`); assert.equal(s2.status, 202, JSON.stringify(s2.json)); assert.equal((await r.act(U.qcm, r.wf('qa_itps', v2))).status, 200); assert.equal((await r.call(U.qcm, 'GET', `/itps/${id}`)).json.data.status, 'SUPERSEDED', 'version 1 is superseded by version 2');
  const csv = await r.api.raw('GET', `${Q}/export?kind=itps`, { ...U.qcm }); assert.equal(csv.status, 200); assert.match(csv.buffer.toString('utf8'), /ITP-RCC/); assert.equal((await r.call(U.other, 'GET', `/itps/${id}`)).status, 404, 'another company sees nothing');
});

test('BR-01 FR-03 a checklist template: validated, previewed, approved by the module owner then the quality control manager; an approved version never changes and a used version stays as it was', async () => {
  const r = await ready(opened); const bad = await r.call(U.qce, 'POST', '/templates', { code: 'CT-BAD', name: 'Bad', module: 'QUALITY', sections: [{ code: 'S', title: 'S', questions: [{ code: 'N', text: 'a number', type: 'NUMERIC' }] }] }); assert.equal(bad.status, 400, 'a numeric question needs a target or limits');
  const pv = await r.call(U.qce, 'POST', '/templates/preview', { sections: sections(), answers: [{ questionCode: 'Q1', answer: 'YES' }, { questionCode: 'Q2', numValue: 47 }, { questionCode: 'Q3', answer: 'YES', photoCount: 1 }] }); assert.equal(pv.status, 200, JSON.stringify(pv.json)); assert.equal(pv.json.data.result, 'FAIL', 'the preview applies the same rules'); assert.equal(pv.json.data.failed[0].questionCode, 'Q2');
  const hse = await activeTemplate(r, { module: 'HSE' }); const t = await activeTemplate(r); const v1 = (await r.call(U.qcm, 'GET', `/templates/${t.id}`)).json.data; assert.deepEqual([v1.status, v1.versionNo, v1.questions], ['APPROVED', 1, 4]); assert.equal((await r.call(U.qcm, 'GET', `/templates/${hse.id}`)).json.data.status, 'APPROVED');
  assert.equal((await r.call(U.qcm, 'PATCH', `/templates/${t.id}`, { name: 'Changed' })).status, 409, 'an approved template never changes'); assert.equal((await r.call(U.qce, 'POST', `/templates/${t.id}/submit`)).status, 422, 'an approved one is not sent again');
  const ins = await r.call(U.qce, 'POST', '/inspections', { templateId: t.id, projectId: r.A, siteId: r.site, answers: answers() }); assert.equal(ins.status, 201, JSON.stringify(ins.json)); assert.equal(ins.json.data.templateVersion, 1);
  const am = await r.call(U.qce, 'POST', `/templates/${t.id}/amend`, { reason: 'Add a question about the slump' }); assert.equal(am.status, 200); const v2 = am.json.data.id; const sec2 = sections(); sec2[0].questions.push({ code: 'Q5', text: 'Slump checked', type: 'YESNO' });
  assert.equal((await r.call(U.qce, 'PATCH', `/templates/${v2}`, { sections: sec2 })).status, 200); assert.equal((await r.call(U.qce, 'POST', `/templates/${v2}/submit`)).status, 202); assert.equal((await r.tasksOf(U.dir)).length, 0, 'only the quality control manager has the task'); assert.equal((await r.call(U.qce, 'POST', '/inspections', { templateId: v2, projectId: r.A, answers: [] })).status, 422, 'a template not yet in force is not used');
  const after2 = (await r.call(U.qcm, 'GET', `/inspections/${ins.json.data.id}`)).json.data; assert.equal(after2.sections[0].questions.length, 4, 'the inspection keeps the questions of its own version'); assert.equal((await r.call(U.qce, 'GET', '/templates/active')).json.data.some((x) => x.id === t.id), true);
});

test('FR-04 BR-02 AC-01 an inspection: photo-required questions need a photograph, the server decides the result, a failed one tells the manager, the approver is the owner of the module and not the inspector', async () => {
  const r = await ready(opened); const t = await activeTemplate(r); const mk = (o = {}) => r.call(U.qce, 'POST', '/inspections', { templateId: t.id, projectId: r.A, siteId: r.site, locationId: null, activityId: r.a1, subject: 'Footing F1', lat: 26.9124, lng: 75.7873, answers: answers(o), ...o.body });
  const c = await mk(); assert.equal(c.status, 201, JSON.stringify(c.json)); const d = c.json.data; assert.deepEqual([d.result, d.status, d.can.submit], [null, 'DRAFT', true], 'the photograph is still missing, so no result yet'); assert.equal(d.lat, 26.9124);
  const no = await r.call(U.qce, 'POST', `/inspections/${d.id}/submit`); assert.equal(no.status, 400, 'BR-02 cannot be sent without the photograph'); assert.ok(JSON.stringify(no.json).includes('photograph'));
  const file = (name) => Number(r.d.prepare("INSERT INTO core_files (company_id, storage_key, original_name, extension, mime, category, size_bytes, sha256, scan_status, linked_entity, linked_id, version_no, retention_class, created_by, source_type) VALUES (1, ?, ?, 'jpg', 'image/jpeg', 'image', 10, ?, 'CLEAN', 'qa_inspections', ?, 1, 'standard', 'qce1', 'test')").run(`k${name}${Date.now()}`, name, `h${name}${Date.now()}`, d.id).lastInsertRowid);
  const ph = await r.call(U.qce, 'POST', `/inspections/${d.id}/photos`, { questionCode: 'Q3', fileId: file('Q3.jpg') }); assert.equal(ph.status, 200, JSON.stringify(ph.json)); assert.equal(ph.json.data.result, 'PASS');
  assert.equal((await r.call(U.qce, 'POST', `/inspections/${d.id}/photos`, { questionCode: 'Q3', fileId: 999999 })).status, 422, 'a file not attached to this record');
  assert.equal((await r.call(U.qce, 'POST', `/inspections/${d.id}/submit`)).status, 400, 'the inspector signs before sending'); assert.equal((await r.call(U.qce, 'POST', `/inspections/${d.id}/signatures`, { role: 'INSPECTOR', name: 'QC Engineer' })).status, 200);
  const sub = await r.call(U.qce, 'POST', `/inspections/${d.id}/submit`); assert.equal(sub.status, 202, JSON.stringify(sub.json)); const w = r.wf('qa_inspections', d.id); assert.equal((await r.tasksOf(U.qce)).some((x) => x.instance.id === w), false); assert.equal((await r.act(U.qcm, w)).status, 200);
  await r.drain(); assert.equal(r.events('qa.inspection.approved').length, 1); const fin = (await r.call(U.pm, 'GET', `/inspections/${d.id}`)).json.data; assert.deepEqual([fin.status, fin.resultLabel, fin.scorePct], ['APPROVED', 'Pass', 100]);
  // a failing one: cover 48 mm is out of tolerance and auto-fails
  const f = (await mk({ cover: 48, photo: null })).json.data; assert.equal(f.status, 'DRAFT'); await r.call(U.qce, 'POST', `/inspections/${f.id}/photos`, { questionCode: 'Q3', fileId: Number(r.d.prepare("INSERT INTO core_files (company_id, storage_key, original_name, extension, mime, category, size_bytes, sha256, scan_status, linked_entity, linked_id, version_no, retention_class, created_by, source_type) VALUES (1, ?, 'Q3.jpg', 'jpg', 'image/jpeg', 'image', 10, ?, 'CLEAN', 'qa_inspections', ?, 1, 'standard', 'qce1', 'test')").run(`kf${Date.now()}`, `hf${Date.now()}`, f.id).lastInsertRowid) });
  const fv = (await r.call(U.qce, 'GET', `/inspections/${f.id}`)).json.data; assert.equal(fv.result, 'FAIL'); assert.equal(fv.defects[0].questionCode, 'Q2'); assert.equal(fv.defects[0].value, 48); await r.call(U.qce, 'POST', `/inspections/${f.id}/signatures`, { role: 'INSPECTOR', name: 'QC Engineer' }); assert.equal((await r.call(U.qce, 'POST', `/inspections/${f.id}/submit`)).status, 202);
  await r.drain(); assert.equal(r.events('qa.inspection.failed').length, 1); assert.equal(r.events('qa.inspection.failed')[0].defects.length, 1); assert.equal((await r.call(U.qce, 'POST', `/inspections/${f.id}/amend`, { reason: 'Wrong cover reading' })).status, 422, 'not approved yet');
  assert.equal((await r.call(U.sk, 'GET', `/inspections/${f.id}`)).status, 200, 'the storekeeper may read inspections'); assert.equal((await r.call(U.sk, 'POST', `/inspections/${f.id}/cancel`, { reason: 'not mine to cancel' })).status, 403);
  const pdf = await r.api.raw('GET', `/api/v1/qa/inspections/${d.id}/print`, { ...U.qcm }); assert.equal(pdf.status, 200); assert.match(String(pdf.headers.get?.('content-type') ?? pdf.headers['content-type']), /pdf/); const list = (await r.call(U.qcm, 'GET', '/inspections?filter[result]=FAIL')).json; assert.equal(list.data.length, 1);
});

test('FR-04 the same engine serves other modules: an HSE checklist goes to the HSE officer; the plant checklist to the plant manager', async () => {
  const r = await ready(opened); const t = await activeTemplate(r, { module: 'HSE', sections: [{ code: 'S', title: 'Scaffold', questions: [{ code: 'H1', text: 'Tags green', type: 'YESNO' }] }] });
  const c = (await r.call(U.hsee, 'POST', '/inspections', { templateId: t.id, projectId: r.A, answers: [{ questionCode: 'H1', answer: 'YES' }] })).json.data; assert.equal(c.module, 'HSE'); await r.call(U.hsee, 'POST', `/inspections/${c.id}/signatures`, { role: 'INSPECTOR', name: 'HSE Engineer' }); assert.equal((await r.call(U.hsee, 'POST', `/inspections/${c.id}/submit`)).status, 202); const w = r.wf('qa_inspections', c.id);
  assert.equal((await r.tasksOf(U.qcm)).some((x) => x.instance.id === w), false, 'not a quality matter'); assert.equal((await r.act(U.hseo, w)).status, 200); assert.equal((await r.call(U.hsee, 'GET', `/inspections/${c.id}`)).json.data.status, 'APPROVED');
});

test('04.15 offline: the phone sends the inspection as one command, a repeat is the same inspection, photographs named by question join the answers', async () => {
  const r = await ready(opened); const t = await activeTemplate(r); const svc = qaOf(r.d).svc; const actor = { user: 'qce1', userId: r.d.prepare("SELECT id FROM iam_users WHERE username = 'qce1'").get().id, companyId: 1, roles: ['QCE'] };
  const a = svc.inspections.offline.create(actor, { templateId: t.id, projectId: r.A, answers: answers() }, { commandId: 'cmd-1' }); const b = svc.inspections.offline.create(actor, { templateId: t.id, projectId: r.A, answers: answers() }, { commandId: 'cmd-1' }); assert.equal(a.entityId, b.entityId, 'one command, one inspection');
  r.d.prepare("INSERT INTO core_files (company_id, storage_key, original_name, extension, mime, category, size_bytes, sha256, scan_status, linked_entity, linked_id, version_no, retention_class, created_by, source_type) VALUES (1, 'kof', 'Q3__img001.jpg', 'jpg', 'image/jpeg', 'image', 10, 'hof', 'CLEAN', 'qa_inspections', ?, 1, 'standard', 'qce1', 'off')").run(a.entityId);
  const v = (await r.call(U.qce, 'GET', `/inspections/${a.entityId}`)).json.data; assert.equal(v.answers.find((x) => x.questionCode === 'Q3').photoFileIds.length, 1, 'the photograph joined its question'); assert.equal(v.sourceType ?? 'off_command', 'off_command');
  await r.call(U.qce, 'POST', `/inspections/${a.entityId}/signatures`, { role: 'INSPECTOR', name: 'QC Engineer' }); assert.equal((await r.call(U.qce, 'POST', `/inspections/${a.entityId}/submit`)).status, 202, 'it is sent once the photograph has arrived');
  const k = key(); const p = { templateId: t.id, projectId: r.A, clientRef: 'dev-77', answers: answers() }; const one = await r.call(U.qce, 'POST', '/inspections', p, k); const two = await r.call(U.qce, 'POST', '/inspections', p, k); assert.equal(one.json.data.id, two.json.data.id, 'idempotent replay');
});

test('Inspection exports preserve search, sort and selection across all pages', async () => {
  const r = await ready(opened);
  const template = await activeTemplate(r);
  const insert = r.d.prepare("INSERT INTO qa_inspections (company_id, doc_no, template_id, module, org_project_id, subject, inspected_by, inspected_at) VALUES (1, ?, ?, 'QUALITY', ?, ?, 'inspector', '2026-03-12T09:00:00Z')");
  let selected;
  for (let i = 0; i < 103; i++) selected = insert.run('INSP-' + i, template.id, r.A, 'Surface check').lastInsertRowid;
  insert.run('OTHER-1', template.id, r.A, 'Other check');
  const query = 'q=Surface&sort=docNo&pageSize=25&page=5';
  const list = await r.call(U.qce, 'GET', '/inspections?' + query);
  assert.equal(list.json.meta.total, 103);
  assert.equal(list.json.meta.totalPages, 5);
  const csv = await r.api.raw('GET', '/api/v1/qa/export?kind=inspections&' + query, U.qce);
  assert.equal(csv.status, 200);
  const rows = csv.buffer.toString('utf8').trim().split(/\r?\n/).slice(1);
  assert.equal(new Set(rows).size, 103);
  assert.deepEqual(rows.slice(100).map(line => line.split(',')[0]), list.json.data.map(row => row.docNo));
  assert.ok(rows.every(line => line.startsWith('INSP-')));
  const endpoint = '/api/v1/ui/lists/qa.inspections/export?format=csv&';
  const all = await r.api.raw('GET', endpoint + query, U.qce);
  assert.equal(all.status, 200, all.buffer.toString().slice(0, 250));
  assert.equal(all.headers.get('x-export-rows'), '103');
  const chosen = await r.api.raw('GET', endpoint + 'q=Surface&ids=' + selected, U.qce);
  assert.equal(chosen.headers.get('x-export-rows'), '1');
  assert.match(chosen.buffer.toString(), /INSP-102/);
  for (const [format, signature] of [['xlsx', 'PK'], ['pdf', '%PDF-']]) {
    const res = await r.api.raw('GET', '/api/v1/ui/lists/qa.inspections/export?format=' + format + '&ids=' + selected, U.qce);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-export-rows'), '1');
    assert.equal(res.buffer.subarray(0, signature.length).toString(), signature);
  }
});
