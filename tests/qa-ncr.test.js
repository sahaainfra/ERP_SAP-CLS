import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { todayIST } from '../src/shared/dates.js';
import { U, ready, partnerOf, simpleInspection } from './qa-helpers.js';

// Part 18.04: NCRs and CAPA: raising, root cause, actions with tasks, rectification, re-inspection, the closure chain by severity, the concession chain, back-charges, repeats and analysis.
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const TODAY = todayIST(); const plus = (n) => new Date(Date.parse(`${TODAY}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const ncr = (r, o = {}) => r.call(U.qce, 'POST', '/ncrs', { projectId: r.A, siteId: r.site, activityId: r.a1, ncrType: 'WORKMANSHIP', severity: 'MAJOR', description: 'Honeycombing on the footing F1', specRef: 'IS 456', disposition: 'REWORK', raise: true, ...o });

test('T-01 BR-01 FR-01..FR-04 an NCR cannot close with an open action or without a verified re-inspection; the closure chain follows severity; the back-charge is held for the bill', async () => {
  const r = await ready(opened); const sub = partnerOf(r); const c = await ncr(r, { responsibleType: 'SUBCONTRACTOR', responsibleId: sub }); assert.equal(c.status, 201, JSON.stringify(c.json)); const id = c.json.data.id; assert.deepEqual([c.json.data.status, c.json.data.severity, c.json.data.responsible], ['OPEN', 'MAJOR', 'Sub Builders']);
  assert.equal((await r.call(U.se, 'POST', '/ncrs', { projectId: r.A, severity: 'MINOR', description: 'Not mine to raise' })).status, 403); assert.equal((await ncr(r, { responsibleType: 'SUBCONTRACTOR' })).status, 400, 'a party is named'); await r.drain(); assert.equal(r.events('qa.ncr.raised').length, 1);
  const upd = await r.call(U.qce, 'PATCH', `/ncrs/${id}`, { rectificationCost: 12000.5, backcharge: 8000, rootCause: { method: '5WHY', whys: ['Vibrator was not used', 'No supervisor at the pour'], text: 'Pour without supervision' } }); assert.equal(upd.status, 200, JSON.stringify(upd.json)); assert.deepEqual([upd.json.data.rectificationCost, upd.json.data.backcharge], [12000.5, 8000]);
  assert.equal((await r.call(U.se, 'GET', `/ncrs/${id}`)).json.data.rectificationCost, null, 'costs are masked for those who may not see them'); assert.equal((await r.call(U.se, 'PATCH', `/ncrs/${id}`, { backcharge: 1 })).status, 403);
  const cp = await r.call(U.qce, 'POST', `/ncrs/${id}/capa`, { type: 'CORRECTIVE', description: 'Chip out and repair the honeycomb with polymer mortar', ownerUser: 'se1', dueDate: plus(5) }); assert.equal(cp.status, 201, JSON.stringify(cp.json)); const capa = cp.json.data.capa[0]; assert.ok(capa.taskId, 'the action is a task (04.08)'); assert.equal(r.d.prepare('SELECT source_type FROM tsk_tasks WHERE id = ?').get(capa.taskId).source_type, 'qa_capa_actions');
  const early = await r.call(U.qce, 'POST', `/ncrs/${id}/request-closure`, {}); assert.equal(early.status, 400); assert.match(JSON.stringify(early.json), /action\(s\) are still open/); assert.match(JSON.stringify(early.json), /rectification/);
  assert.equal((await r.call(U.sk, 'POST', `/ncrs/${id}/rectify`, { note: 'done' })).status, 403); const rec = await r.call(U.se, 'POST', `/ncrs/${id}/rectify`, { note: 'Repaired with polymer mortar and cured' }); assert.equal(rec.status, 200, JSON.stringify(rec.json)); assert.equal(rec.json.data.status, 'RECTIFIED');
  assert.equal((await r.call(U.se, 'POST', `/ncrs/${id}/capa/${capa.id}/complete`, { note: 'Repair done' })).status, 200, 'the owner completes the action');
  const no = await r.call(U.qce, 'POST', `/ncrs/${id}/request-closure`, {}); assert.equal(no.status, 400); assert.match(JSON.stringify(no.json), /verified re-inspection/);
  const bad = await simpleInspection(r, { pass: false }); assert.equal((await r.call(U.qce, 'POST', `/ncrs/${id}/reinspection`, { inspectionId: bad })).status, 400, 'a failed inspection does not verify'); const good = await simpleInspection(r); assert.equal((await r.call(U.qce, 'POST', `/ncrs/${id}/reinspection`, { inspectionId: good })).json.data.reinspection.verified, true);
  const cl = await r.call(U.qce, 'POST', `/ncrs/${id}/request-closure`, { note: 'Repaired and re-inspected' }); assert.equal(cl.status, 202, JSON.stringify(cl.json)); assert.equal(cl.json.data.status, 'CLOSURE_REVIEW'); const w = cl.json.data.workflowInstanceId ?? r.d.prepare('SELECT workflow_instance_id AS w FROM qa_ncrs WHERE id = ?').get(id).w;
  assert.equal((await r.tasksOf(U.qce)).some((t) => t.instance.id === w), false, 'the requester does not approve'); assert.equal((await r.act(U.qce2, w)).status, 200); assert.equal((await r.call(U.pm, 'GET', `/ncrs/${id}`)).json.data.status, 'CLOSURE_REVIEW', 'a major also needs the quality control manager'); assert.equal((await r.act(U.qcm, w)).status, 200);
  const done = (await r.call(U.qcm, 'GET', `/ncrs/${id}`)).json.data; assert.deepEqual([done.status, done.backchargeStatus], ['CLOSED', 'PENDING']); await r.drain(); assert.equal(r.events('qa.ncr.closed').length, 1); const bc = r.events('qa.ncr.backcharge_raised'); assert.deepEqual([bc.length, bc[0].partnerId, bc[0].amount], [1, sub, 8000]);
  const list = (await r.call(U.qcm, 'GET', `/ncrs/backcharges?partnerId=${sub}`)).json.data; assert.deepEqual([list.length, list[0].amount, list[0].docNo], [1, 8000, done.docNo]); assert.equal((await r.call(U.se, 'GET', '/ncrs/backcharges')).status, 403); assert.equal((await r.call(U.qcm, 'POST', `/ncrs/${id}/backcharge-posted`, { ref: 'RA-BILL-3' })).json.data.backchargeStatus, 'POSTED'); assert.equal((await r.call(U.qcm, 'GET', '/ncrs/backcharges')).json.data.length, 0);
});

test('BR-01 FR-01 use as is needs a concession (quality control manager, then the consultant); a refusal sends the NCR back to rework; a critical NCR also needs the project director to close', async () => {
  const r = await ready(opened); const id = (await ncr(r, { disposition: null, severity: 'CRITICAL', rootCause: { text: 'Wrong grade of concrete delivered' } })).json.data.id;
  assert.equal((await r.call(U.qce, 'POST', `/ncrs/${id}/rectify`, { note: 'cannot' })).status, 403, 'rectify is for the responsible party'); const early = await r.call(U.qce, 'POST', `/ncrs/${id}/request-closure`, {}); assert.equal(early.status, 400, 'a disposition is decided first');
  const rq = await r.call(U.qce, 'POST', `/ncrs/${id}/request-concession`, { reason: 'Cubes reached 94% at 28 days; structural engineer certifies the member' }); assert.equal(rq.status, 202, JSON.stringify(rq.json)); const w = r.d.prepare('SELECT workflow_instance_id AS w FROM qa_ncrs WHERE id = ?').get(id).w;
  assert.equal((await r.call(U.qce, 'POST', `/ncrs/${id}/request-closure`, {})).status, 422, 'not while the concession is under review'); assert.equal((await r.act(U.qcm, w)).status, 200); assert.equal((await r.call(U.qce, 'GET', `/ncrs/${id}`)).json.data.concessionStatus, 'REQUESTED', 'then the consultant'); assert.equal((await r.act(U.xcon, w, 'reject')).status, 200);
  const back = (await r.call(U.qce, 'GET', `/ncrs/${id}`)).json.data; assert.deepEqual([back.status, back.concessionStatus, back.disposition], ['OPEN', 'REJECTED', 'REWORK']);
  const rq2 = await r.call(U.qce, 'POST', `/ncrs/${id}/request-concession`, { reason: 'Second request with the consultant remarks addressed in the test report' }); assert.equal(rq2.status, 202); const w2 = r.d.prepare('SELECT workflow_instance_id AS w FROM qa_ncrs WHERE id = ?').get(id).w; assert.equal((await r.act(U.qcm, w2)).status, 200); assert.equal((await r.act(U.xcon, w2)).status, 200);
  const ok = (await r.call(U.qce, 'GET', `/ncrs/${id}`)).json.data; assert.deepEqual([ok.status, ok.concessionStatus, ok.disposition], ['OPEN', 'APPROVED', 'USE_AS_IS']); await r.drain(); assert.equal(r.events('qa.ncr.concession_approved').length, 1);
  assert.equal((await r.call(U.se, 'POST', `/ncrs/${id}/rectify`, { note: 'Rectified the area' })).status, 422, 'a use-as-is NCR is not rectified');
  const cl = await r.call(U.qce, 'POST', `/ncrs/${id}/request-closure`, {}); assert.equal(cl.status, 202, JSON.stringify(cl.json)); const w3 = r.d.prepare('SELECT workflow_instance_id AS w FROM qa_ncrs WHERE id = ?').get(id).w; assert.equal((await r.act(U.qce2, w3)).status, 200); assert.equal((await r.act(U.qcm, w3)).status, 200); assert.equal((await r.call(U.qce, 'GET', `/ncrs/${id}`)).json.data.status, 'CLOSURE_REVIEW', 'a critical also needs the project director'); assert.equal((await r.act(U.pd, w3)).status, 200); assert.equal((await r.call(U.qce, 'GET', `/ncrs/${id}`)).json.data.status, 'CLOSED');
});

test('FR-05 FR-01 repeats of a type against a party are flagged; analysis by type, party and age; an NCR starts from a failed inspection; a review is withdrawn; cancel and isolation', async () => {
  const r = await ready(opened); const sub = partnerOf(r); const mk = (o = {}) => ncr(r, { responsibleType: 'SUBCONTRACTOR', responsibleId: sub, ...o });
  const a = (await mk()).json.data; assert.equal(a.repeat, false); const b = (await mk()).json.data; assert.deepEqual([b.repeat, b.repeatCount], [true, 2], 'the second of the same type against the same party in 90 days'); const other = (await mk({ ncrType: 'SAFETY' })).json.data; assert.equal(other.repeat, false);
  const an = (await r.call(U.qcm, 'GET', '/ncr-analysis')).json.data; assert.deepEqual([an.total, an.open, an.byType.find((x) => x.code === 'WORKMANSHIP').count, an.byResponsible[0].count], [3, 3, 2, 3]); assert.equal(an.repeats.length, 1); assert.equal(an.ageing[0].count, 3); assert.equal((await r.call(U.se, 'GET', '/ncr-analysis')).json.data.rectificationCost, null);
  const bad = await simpleInspection(r, { pass: false }); const pre = await r.call(U.qce, 'GET', `/ncrs/prefill?originKind=INSPECTION&originId=${bad}`); assert.equal(pre.status, 200, JSON.stringify(pre.json)); assert.deepEqual([pre.json.data.projectId, pre.json.data.activityId, pre.json.data.severity], [r.A, r.a1, 'MAJOR']); assert.match(pre.json.data.description, /Surface is sound/);
  const fromIns = await ncr(r, { originKind: 'INSPECTION', originId: bad, description: pre.json.data.description, disposition: null }); assert.equal(fromIns.status, 201); assert.equal(fromIns.json.data.origin.docNo.startsWith('INS'), true);
  const id = a.id; await r.call(U.qce, 'PATCH', `/ncrs/${id}`, { rootCause: { text: 'Poor supervision' } }); await r.call(U.se, 'POST', `/ncrs/${id}/rectify`, { note: 'Repaired the area' }); await r.call(U.qce, 'POST', `/ncrs/${id}/reinspection`, { inspectionId: await simpleInspection(r) }); assert.equal((await r.call(U.qce, 'POST', `/ncrs/${id}/request-closure`, {})).status, 202);
  assert.equal((await r.call(U.qce2, 'POST', `/ncrs/${id}/withdraw`, { reason: 'Not mine to withdraw' })).status, 403); assert.equal((await r.call(U.qce, 'POST', `/ncrs/${id}/withdraw`, { reason: 'Asked too early by mistake' })).status, 200); assert.equal((await r.call(U.qce, 'GET', `/ncrs/${id}`)).json.data.status, 'RECTIFIED', 'back where it was');
  assert.equal((await r.call(U.qce, 'POST', `/ncrs/${id}/cancel`, { reason: 'Raised twice by mistake' })).status, 422, 'a rectified NCR is closed, not cancelled'); assert.equal((await r.call(U.qce, 'POST', `/ncrs/${other.id}/cancel`, { reason: 'Raised twice by mistake' })).status, 200);
  const pdf = await r.api.raw('GET', `/api/v1/qa/ncrs/${id}/print`, { ...U.qcm }); assert.equal(pdf.status, 200); const csv = await r.api.raw('GET', '/api/v1/qa/ncrs/export', { ...U.qcm }); assert.equal(csv.status, 200); assert.match(csv.buffer.toString('utf8'), /NCR/); assert.equal((await r.call(U.other, 'GET', `/ncrs/${id}`)).status, 404, 'another company sees nothing');
  const { qaOf } = await import('../src/server/modules/qa/index.js'); r.d.prepare("INSERT INTO qa_capa_actions (company_id, ncr_id, capa_type, description, owner_user, due_date, created_by) VALUES (1, ?, 'PREVENTIVE', 'Train the crew', 'se1', ?, 'test')").run(b.id, plus(-2)); assert.equal(qaOf(r.d).ncv.sweep(1).told, 1, 'an overdue action is told'); const dto = (await r.call(U.qcm, 'GET', `/ncrs/${b.id}`)).json.data; assert.equal(dto.capa[0].overdue, true);
});

test('NCR register pages, selected records and CSV share the scoped list', async () => {
  const r = await ready(opened);
  const insert = r.d.prepare("INSERT INTO qa_ncrs (company_id, doc_no, org_project_id, severity, description) VALUES (1, ?, ?, 'MINOR', ?)");
  let selected;
  for (let i = 1; i <= 103; i++) selected = insert.run('NCR-CHECK-' + i, r.A, 'Surface test').lastInsertRowid;
  insert.run('NCR-OTHER', r.A, 'Other issue');
  const page = await r.call(U.qce, 'GET', '/ncrs?q=Surface&sort=docNo&page=5&pageSize=25');
  assert.equal(page.json.meta.total, 103);
  assert.equal(page.json.meta.totalPages, 5);
  assert.equal(page.json.data.length, 3);
  async function download(query) {
    const res = await r.api.raw('GET', '/api/v1/qa/ncrs/export?' + query, U.qce);
    assert.equal(res.status, 200);
    const rows = res.buffer.toString('utf8').trim().split(/\r?\n/).slice(1);
    assert.equal(Number(res.headers.get('x-export-rows')), rows.length);
    return rows;
  }
  const rows = await download('format=csv&q=Surface&sort=docNo&page=5&pageSize=25');
  assert.equal(new Set(rows).size, 103);
  assert.deepEqual(rows.slice(100).map(line => line.split(',')[0]), page.json.data.map(record => record.docNo));
  assert.ok(rows.every(line => line.startsWith('NCR-CHECK-')));
  const chosen = await download('q=Surface&ids=' + selected);
  assert.equal(chosen.length, 1);
  assert.match(chosen[0], /^NCR-CHECK-103,/);
  assert.deepEqual(await download('q=Other&ids=' + selected), []);
});

test('NCR analysis includes the entire raised date and only records in the requested scope', async () => {
  const r = await ready(opened);
  const insert = r.d.prepare("INSERT INTO qa_ncrs (company_id, doc_no, org_project_id, severity, description, status, created_at) VALUES (1, ?, ?, 'CRITICAL', 'Synthetic defect', ?, ?)");
  insert.run('EARLY', r.A, 'OPEN', '2026-04-01T00:00:00.000Z');
  insert.run('LATE', r.A, 'RECTIFIED', '2026-04-01T23:59:59.999Z');
  insert.run('NEXT', r.A, 'OPEN', '2026-04-02T00:00:00.000Z');
  insert.run('VOID', r.A, 'CANCELLED', '2026-04-01T12:00:00.000Z');
  insert.run('SECOND', r.B, 'OPEN', '2026-04-01T12:00:00.000Z');
  const path = '/ncr-analysis?from=2026-04-01&to=2026-04-01&projectId=' + r.A;
  const report = (await r.call(U.qcm, 'GET', path)).json.data;
  assert.deepEqual([report.total, report.open, report.closed, report.criticalOpen], [2, 2, 0, 2]);
  assert.equal(report.bySeverity[0].count, 2);
  assert.equal((await r.call(U.se, 'GET', path)).json.data.rectificationCost, null);
  assert.equal((await r.call(U.other, 'GET', path)).json.data.total, 0);
});
