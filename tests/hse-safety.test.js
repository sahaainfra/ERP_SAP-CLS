import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { U, ready, workerOf, attachFile, content } from './hse-helpers.js';
import { simpleInspection } from './qa-helpers.js';
import { hseOf } from '../src/server/modules/hse/index.js';

// Part 19.04: observations (SLA, escalation, verification by another person, penalty approval), inspection schedules (a failed inspection raises an observation), PPE by QR (replacement, return, exit clearance),
// the safety equipment register, and the contractor safety score from live data.
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const plusDay = (n) => new Date(Date.now() + 5.5 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
const partner = (r, name) => Number(r.d.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, partner_status, steward_role, created_by) VALUES (1, ?, ?, ?, 'PRIVATE_LIMITED', 'ACTIVE', 'PROCMGR', 'test')").run(`P${Math.random().toString(36).slice(2, 7)}`, name, name).lastInsertRowid);
const obsBody = (r, o = {}) => ({ projectId: r.A, siteId: r.site, obsType: 'UNSAFE_CONDITION', description: 'Open edge on the third floor slab without a guard rail', severity: 'HIGH', responsibleType: 'OWN_CREW', ...o });
const raise = async (r, who, o) => { const c = await r.call(who, 'POST', '/observations', obsBody(r, o)); assert.equal(c.status, 201, JSON.stringify(c.json)); return c.json.data; };

test('FR-02 BR-01 an observation card: anyone raises; the SLA by severity sets the due time; the action is reported and verified by someone else; an overdue one escalates to the project manager and then the director', async () => {
  const r = await ready(opened); const o = await raise(r, U.se); assert.deepEqual([o.state, o.severity, o.escalationLevel, o.observedBy], ['OPEN', 'HIGH', 0, 'se1']); assert.ok(o.dueAt); const hrs = (Date.parse(`${o.dueAt}:00Z`) - Date.now() - 5.5 * 3600_000) / 3_600_000; assert.ok(hrs > 23 && hrs < 25, 'a high observation is due in 24 hours');
  const pos = await raise(r, U.csup, { obsType: 'POSITIVE', description: 'The crew kept the area clean all week', severity: 'CRITICAL' }); assert.deepEqual([pos.severity, pos.dueAt], ['LOW', null], 'a positive card has no due time');
  assert.equal((await r.call(U.xcli, 'POST', '/observations', obsBody(r))).status, 403); assert.equal((await r.call(U.se, 'POST', '/observations', obsBody(r, { responsibleType: 'SUBCONTRACTOR' }))).status, 400, 'name the party'); assert.equal((await r.call(U.hseoX, 'GET', `/observations/${o.id}`)).status, 404);
  const ph = attachFile(r, 'hse_observations', o.id, 'edge.jpg'); assert.equal((await r.call(U.se, 'POST', `/observations/${o.id}/photos`, { fileId: ph })).json.data.photoCount, 1);
  assert.equal((await r.call(U.hsee, 'POST', `/observations/${o.id}/close`, {})).status, 422, 'no action yet'); const act = await r.call(U.se, 'POST', `/observations/${o.id}/act`, { note: 'Guard rail fitted on all edges' }); assert.equal(act.json.data.state, 'ACTION_DONE'); assert.equal((await r.call(U.se, 'POST', `/observations/${o.id}/close`, {})).status, 403);
  const hsee = await r.call(U.hsee, 'POST', `/observations/${o.id}/close`, { note: 'Checked on site' }); assert.equal(hsee.status, 200, JSON.stringify(hsee.json)); assert.deepEqual([hsee.json.data.state, hsee.json.data.closedBy], ['CLOSED', 'hsee1']); await r.drain(); assert.deepEqual([r.events('hse.observation.raised').length, r.events('hse.observation.closed')[0].onTime], [2, true]);
  const late = await raise(r, U.se, { description: 'Gas cylinders stored without a chain near the stairs' }); const svc = hseOf(r.d).svc; const past = (h) => new Date(Date.now() + 5.5 * 3600_000 - h * 3_600_000).toISOString().slice(0, 16);
  r.d.prepare('UPDATE hse_observations SET due_at = ? WHERE id = ?').run(past(1), late.id); assert.equal(svc.obsSweep(1).escalated, 1); assert.equal((await r.call(U.pm, 'GET', `/observations/${late.id}`)).json.data.escalationLevel, 1); assert.equal(svc.obsSweep(1).escalated, 0, 'once per level');
  r.d.prepare('UPDATE hse_observations SET due_at = ? WHERE id = ?').run(past(30), late.id); assert.equal(svc.obsSweep(1).escalated, 1); assert.equal((await r.call(U.pm, 'GET', `/observations/${late.id}`)).json.data.escalationLevel, 2); await r.drain(); assert.deepEqual(r.events('hse.observation.escalated').map((e) => e.level), [1, 2]);
  assert.equal((await r.call(U.pm, 'GET', `/observations/${late.id}`)).json.data.overdue, true); assert.equal((await r.call(U.hsee, 'GET', '/observations?filter[state]=OPEN')).json.data.length, 2); assert.equal((await r.call(U.hsee, 'POST', `/observations/${late.id}/cancel`, { reason: 'Raised twice by mistake' })).json.data.state, 'CANCELLED');
});

test('FR-04 a penalty on a subcontractor for a violation goes through the HSE engineer and the project manager, and reaches the subcontractor bill (22.05) as an event', async () => {
  const r = await ready(opened); const sub = partner(r, 'Rapid Rebar'); const o = await raise(r, U.se, { obsType: 'UNSAFE_ACT', description: 'Workers on the scaffold without harness', responsibleType: 'SUBCONTRACTOR', responsibleId: sub });
  assert.equal((await r.call(U.hsee, 'POST', `/observations/${o.id}/penalty`, { amount: 5000, reason: 'Repeated violation' })).status, 403, 'the HSE officer proposes'); const own = await raise(r, U.se, { description: 'Oil spill left near the stores entrance' }); assert.equal((await r.call(U.hseo, 'POST', `/observations/${own.id}/penalty`, { amount: 100, reason: 'Our own crew' })).status, 422);
  const s0 = await r.call(U.hseo, 'POST', `/observations/${o.id}/submit`); assert.equal(s0.status, 400); assert.match(JSON.stringify(s0.json), /Propose the penalty/); const pen = await r.call(U.hseo, 'POST', `/observations/${o.id}/penalty`, { amount: 5000, reason: 'Repeated violation after the warning' }); assert.equal(pen.status, 200, JSON.stringify(pen.json)); assert.equal(pen.json.data.penalty.amount, 5000);
  assert.equal((await r.call(U.hseo, 'POST', `/observations/${o.id}/submit`)).status, 202); const wf = r.wf('hse_observations', o.id); assert.equal((await r.act(U.hsee, wf)).status, 200); assert.equal((await r.call(U.pm, 'GET', `/observations/${o.id}`)).json.data.status, 'SUBMITTED'); assert.equal((await r.act(U.pm, wf)).status, 200);
  assert.equal((await r.call(U.pm, 'GET', `/observations/${o.id}`)).json.data.status, 'APPROVED'); await r.drain(); const ev = r.events('hse.penalty.approved'); assert.deepEqual([ev.length, ev[0].partnerId, ev[0].amount], [1, sub, 5000]);
  const pos = await raise(r, U.se, { obsType: 'POSITIVE', description: 'A tidy work area all week', responsibleType: 'SUBCONTRACTOR', responsibleId: sub }); assert.equal((await r.call(U.hseo, 'POST', `/observations/${pos.id}/penalty`, { amount: 100, reason: 'No such thing' })).status, 422);
});

test('FR-01 inspection schedules use the checklists of 18.01: recording a done inspection sets the next date; a failed one raises an observation to correct; the due ones are told', async () => {
  const r = await ready(opened); const qr = { ...r, call: r.qcall }; const pass = await simpleInspection(qr, { pass: true, approve: true }); const tpl = r.d.prepare('SELECT template_id AS t FROM qa_inspections WHERE id = ?').get(pass).t; const fail1 = await simpleInspection(qr, { pass: false, approve: false });
  r.d.prepare('UPDATE qa_inspections SET template_id = ? WHERE id = ?').run(tpl, fail1);
  const body = { code: 'SCAF-1', title: 'Weekly scaffold inspection', registerType: 'SCAFFOLD', projectId: r.A, siteId: r.site, templateId: tpl, frequencyDays: 7, nextDue: plusDay(0) }; assert.equal((await r.call(U.se, 'POST', '/inspection-schedules', body)).status, 403); assert.equal((await r.call(U.hsee, 'POST', '/inspection-schedules', { ...body, templateId: 99999 })).status, 400);
  const s = await r.call(U.hsee, 'POST', '/inspection-schedules', body); assert.equal(s.status, 201, JSON.stringify(s.json)); assert.equal((await r.call(U.hsee, 'POST', '/inspection-schedules', body)).status, 409); assert.equal(hseOf(r.d).svc.schedules.sweep(1).told, 1, 'due today');
  const rec = await r.call(U.hsee, 'POST', `/inspection-schedules/${s.json.data.id}/record`, { inspectionId: pass }); assert.equal(rec.status, 200, JSON.stringify(rec.json)); assert.deepEqual([rec.json.data.lastResult, rec.json.data.nextDue, rec.json.data.observationId], ['PASS', plusDay(7), null]); assert.equal((await r.call(U.hsee, 'POST', `/inspection-schedules/${s.json.data.id}/record`, { inspectionId: 99999 })).status, 400);
  const bad = await r.call(U.hsee, 'POST', `/inspection-schedules/${s.json.data.id}/record`, { inspectionId: fail1 }); assert.equal(bad.status, 200, JSON.stringify(bad.json)); const ob = (await r.call(U.hsee, 'GET', `/observations/${bad.json.data.observationId}`)).json.data; assert.deepEqual([ob.source, ob.severity, ob.obsType], ['INSPECTION', 'HIGH', 'UNSAFE_CONDITION']); await r.drain(); assert.equal(r.events('hse.inspection.recorded').length, 2);
  const register = await r.call(U.se, 'GET', '/inspection-schedules?filter[type]=SCAFFOLD&sort=nextDue');
  assert.equal(register.json.meta.total, 1);
  const [row] = register.json.data;
  assert.deepEqual([row.site, row.type, row.every, row.lastDone, row.nextDue, row.lastResult],
    ['QS1', body.registerType, 7, bad.json.data.lastDoneOn, bad.json.data.nextDue, 'FAIL']);
  assert.equal((await r.call(U.se, 'GET', '/inspection-schedules/options')).status, 403);
  assert.equal((await r.call(U.hseo, 'DELETE', `/inspection-schedules/${s.json.data.id}`)).status, 409, 'used schedules are made inactive');
});

test('FR-03 PPE: the catalogue, issue by QR with acknowledgement, the replacement date, a replacement closes the earlier issue, return with condition, and what a person holds at exit', async () => {
  const r = await ready(opened); const w = workerOf(r, 'Mahesh Gupta'); assert.equal((await r.call(U.hsee, 'POST', '/ppe-items', { code: 'HELMET', name: 'Safety helmet', replaceDays: 365 })).status, 403, 'the HSE officer keeps the catalogue'); const it = (await r.call(U.hseo, 'POST', '/ppe-items', { code: 'HELMET', name: 'Safety helmet', replaceDays: 365 })).json.data; assert.equal((await r.call(U.hseo, 'POST', '/ppe-items', { code: 'helmet', name: 'Dup' })).status, 409);
  const harness = (await r.call(U.hseo, 'POST', '/ppe-items', { code: 'HARNESS', name: 'Full body harness', replaceDays: 180 })).json.data;
  assert.equal((await r.call(U.se, 'POST', '/ppe', { siteId: r.site, ppeItemId: it.id, badge: w.badge })).status, 403); assert.equal((await r.call(U.sk, 'POST', '/ppe', { siteId: r.site, ppeItemId: it.id, badge: 'LAB:nobody' })).status, 400);
  const a = await r.call(U.sk, 'POST', '/ppe', { siteId: r.site, ppeItemId: it.id, badge: w.badge, issueRef: 'MI/55' }); assert.equal(a.status, 201, JSON.stringify(a.json)); assert.deepEqual([a.json.data.via, a.json.data.acknowledged, a.json.data.replaceDue, a.json.data.personCode, a.json.data.issueRef], ['QR', true, plusDay(365), w.code, 'MI/55']);
  await r.call(U.sk, 'POST', '/ppe', { siteId: r.site, ppeItemId: harness.id, personType: 'WORKER', personId: w.id }); const b = await r.call(U.sk, 'POST', '/ppe', { siteId: r.site, ppeItemId: it.id, badge: w.badge }); assert.equal(b.json.data.replacesId, a.json.data.id); assert.equal(r.d.prepare('SELECT issue_status AS s FROM hse_ppe_issues WHERE id = ?').get(a.json.data.id).s, 'REPLACED');
  await r.drain(); assert.deepEqual([r.events('hse.ppe.issued').length, r.events('hse.ppe.issued')[2].replacement], [3, true]);
  const person = (await r.call(U.hsee, 'GET', `/ppe/person?badge=${encodeURIComponent(w.badge)}`)).json.data; assert.deepEqual([person.issued.length, person.clearForExit, person.history.length], [2, false, 3]);
  r.d.prepare('UPDATE hse_ppe_issues SET replace_due = ? WHERE id = ?').run(plusDay(-2), b.json.data.id); assert.equal((await r.call(U.hsee, 'GET', `/ppe/person?badge=${encodeURIComponent(w.badge)}`)).json.data.overdue, 1); assert.equal(hseOf(r.d).svc.ppe.sweep(1).told, 1, 'replacement due');
  assert.equal((await r.call(U.sk, 'POST', `/ppe/${b.json.data.id}/return`, { condition: 'WORN', returnedOn: plusDay(1) })).status, 400); const ret = await r.call(U.sk, 'POST', `/ppe/${b.json.data.id}/return`, { condition: 'WORN' }); assert.deepEqual([ret.json.data.state, ret.json.data.returnCondition], ['RETURNED', 'WORN']); assert.equal((await r.call(U.sk, 'POST', `/ppe/${b.json.data.id}/return`, { condition: 'GOOD' })).status, 422);
  const hid = r.d.prepare("SELECT id FROM hse_ppe_issues WHERE ppe_item_id = ? AND issue_status = 'ISSUED'").get(harness.id).id; await r.call(U.sk, 'POST', `/ppe/${hid}/return`, { condition: 'GOOD' }); assert.equal((await r.call(U.hsee, 'GET', `/ppe/person?personType=WORKER&personId=${w.id}`)).json.data.clearForExit, true);
  assert.equal((await r.call(U.hsee, 'GET', '/ppe?filter[state]=ISSUED')).json.data.length, 0); assert.equal((await r.call(U.xsub, 'GET', '/ppe')).status, 403);
});

test('FR-05 the safety equipment register: tags are unique, expiry is watched and told once per state, an inspection links and a refill sets the new expiry; a failed inspection takes it out of service', async () => {
  const r = await ready(opened); const qr = { ...r, call: r.qcall }; const body = { projectId: r.A, siteId: r.site, equipType: 'FIRE_EXTINGUISHER', tag: 'FE-101', locationText: 'Stairwell B, level 2', capacity: '6 kg ABC', expiryDate: plusDay(20) };
  assert.equal((await r.call(U.se, 'POST', '/equipment', body)).status, 403); const e = await r.call(U.hsee, 'POST', '/equipment', body); assert.equal(e.status, 201, JSON.stringify(e.json)); assert.deepEqual([e.json.data.expiryState, e.json.data.daysLeft], ['DUE', 20]); assert.equal((await r.call(U.hsee, 'POST', '/equipment', { ...body, tag: 'fe-101' })).status, 409);
  const svc = hseOf(r.d).svc; assert.equal(svc.equipment.sweep(1).told, 1); assert.equal(svc.equipment.sweep(1).told, 0, 'told once'); r.d.prepare('UPDATE hse_equipment_register SET expiry_date = ? WHERE id = ?').run(plusDay(-1), e.json.data.id); assert.equal(svc.equipment.sweep(1).told, 1, 'expired is a new state'); assert.equal((await r.call(U.se, 'GET', `/equipment/${e.json.data.id}`)).json.data.expiryState, 'EXPIRED');
  const good = await simpleInspection(qr, { pass: true, approve: false }); const ins = await r.call(U.hsee, 'POST', `/equipment/${e.json.data.id}/inspect`, { inspectionId: good, newExpiry: plusDay(365) }); assert.equal(ins.status, 200, JSON.stringify(ins.json)); assert.deepEqual([ins.json.data.expiryState, ins.json.data.lastInspectionId], ['OK', good]); assert.equal((await r.call(U.hsee, 'POST', `/equipment/${e.json.data.id}/inspect`, { inspectedOn: plusDay(0), newExpiry: plusDay(-3) })).status, 400);
  const bad = await simpleInspection(qr, { pass: false, approve: false }); assert.equal((await r.call(U.hsee, 'POST', `/equipment/${e.json.data.id}/inspect`, { inspectionId: bad })).json.data.status, 'OUT_OF_SERVICE'); assert.equal((await r.call(U.hsee, 'DELETE', `/equipment/${e.json.data.id}`)).status, 409);
  const list = await r.call(U.csup, 'GET', '/equipment?filter[type]=FIRE_EXTINGUISHER');
  assert.equal(list.json.meta.total, 1);
  const [row] = list.json.data;
  assert.deepEqual([row.type, row.site, row.location, row.expiry, row.lastInspected, row.status],
    [body.equipType, 'QS1', body.locationText, ins.json.data.expiryDate, plusDay(0), 'OUT_OF_SERVICE']);
  assert.equal((await r.call(U.csup, 'GET', '/equipment/options')).status, 403);
});

test('FR-04 T-01 the contractor safety score from live data: inductions, PPE past its date, violations and incidents; the weights are parameters; the score is published for the scorecard', async () => {
  const r = await ready(opened); const sub = partner(r, 'Steel Fixers'); const clean = partner(r, 'Tidy Builders'); const mk = (name, p) => { const w = workerOf(r, name); r.d.prepare('UPDATE lab_workers SET contractor_id = ? WHERE id = ?').run(p, w.id); return w; };
  const a = mk('Worker A', sub); const b = mk('Worker B', sub); const c = mk('Worker C', clean); const ic = await content(r); await r.call(U.hsee, 'POST', '/inductions', { contentId: ic.id, siteId: r.site, personType: 'WORKER', personId: a.id, answers: [0, 1] }); await r.call(U.hsee, 'POST', '/inductions', { contentId: ic.id, siteId: r.site, personType: 'WORKER', personId: c.id, answers: [0, 1] });
  const item = (await r.call(U.hseo, 'POST', '/ppe-items', { code: 'VEST', name: 'Hi-vis vest', replaceDays: 100 })).json.data; for (const w of [a, c]) await r.call(U.sk, 'POST', '/ppe', { siteId: r.site, ppeItemId: item.id, personType: 'WORKER', personId: w.id }); r.d.prepare('UPDATE hse_ppe_issues SET replace_due = ? WHERE person_id = ?').run(plusDay(-1), a.id);
  await raise(r, U.se, { obsType: 'UNSAFE_ACT', description: 'No helmet worn on the roof', responsibleType: 'SUBCONTRACTOR', responsibleId: sub }); await raise(r, U.se, { obsType: 'UNSAFE_ACT', description: 'Cutting without a guard fitted', responsibleType: 'SUBCONTRACTOR', responsibleId: sub });
  await r.call(U.se, 'POST', '/incidents', { projectId: r.A, siteId: r.site, incidentType: 'INJURY', occurredAt: new Date(Date.now() + 5.5 * 3600_000 - 3_600_000).toISOString().slice(0, 16), description: 'Worker B cut a finger on a bar end', persons: [{ kind: 'WORKER', id: b.id, name: 'Worker B', role: 'INJURED' }] }).catch(() => null);
  const res = (await r.call(U.pm, 'GET', '/contractor-scores')).json.data; const row = res.rows.find((x) => x.partnerId === sub); const cl = res.rows.find((x) => x.partnerId === clean);
  assert.deepEqual([row.workers, row.inductionPct, row.ppePct, row.violations], [2, 50, 50, 2]); assert.equal(cl.score, 100, 'inducted, PPE in date, no findings'); assert.equal(row.score, Math.round(50 * 0.3 + 50 * 0.2 + 50 - 10 - 15 * row.incidents), 'score = 0.3 x induction + 0.2 x PPE + 50 - 5 x violations - 15 x incidents'); assert.equal(cl.band, 'A');
  // D-900: a finding made at 00:30 on 1 December in India (19:00 UTC on 30 November) counts in December, not in November
  r.d.prepare("UPDATE hse_observations SET created_at = '2026-11-30T19:00:00.000Z' WHERE responsible_id = ?").run(sub);
  const month = async (p) => (await r.call(U.pm, 'GET', `/contractor-scores?period=${p}`)).json.data.rows.find((x) => x.partnerId === sub).violations;
  assert.deepEqual([await month('2026-11'), await month('2026-12')], [0, 2]);
  r.d.prepare('UPDATE hse_observations SET created_at = ? WHERE responsible_id = ?').run(new Date().toISOString(), sub);
  r.setParam('hse.contractor.weight_violation', '10', 'integer'); assert.equal((await r.call(U.pm, 'GET', '/contractor-scores')).json.data.rows.find((x) => x.partnerId === sub).score, row.score - 10);
  assert.equal((await r.call(U.hsee, 'GET', '/contractor-scores?period=2024-02')).json.data.asOf, '2024-02-29');
  assert.equal(res.asOf, plusDay(0));
  assert.equal((await r.api.raw('GET', '/api/v1/hse/contractor-scores/export', U.cm)).status, 403);
  const pub = hseOf(r.d).svc.scores.publish(1); assert.ok(pub.published >= 2); assert.equal(hseOf(r.d).svc.scores.publish(1).published, pub.published, 'idempotent'); assert.equal(r.d.prepare('SELECT COUNT(*) AS n FROM hse_contractor_scores').get().n, pub.published); await r.drain(); assert.ok(r.events('hse.contractor_score.published').length >= 2);
  const csv = await r.api.raw('GET', '/api/v1/hse/contractor-scores/export', { ...U.pm }); assert.equal(csv.status, 200); assert.match(csv.buffer.toString('utf8'), /Steel Fixers/); assert.equal((await r.call(U.sk, 'GET', '/contractor-scores')).status, 403);
});

test('AC-03 the roles and the flag', async () => {
  const r = await ready(opened); for (const [who, path, want] of [[U.se, '/observations', 200], [U.sk, '/ppe', 200], [U.sk, '/observations', 200], [U.pm, '/equipment', 200], [U.dir, '/contractor-scores', 200], [U.aud, '/inspection-schedules', 200], [U.hsee, '/ppe-items', 200], [U.prm, '/observations', 403], [U.xcli, '/ppe', 403], [U.hrm, '/equipment', 403]]) assert.equal((await r.call(who, 'GET', path)).status, want, `${who.roles} ${path}`);
  r.d.prepare("UPDATE core_feature_flags SET enabled = 0 WHERE key = 'ff.hse.p1904'").run(); assert.equal((await r.call(U.hsee, 'GET', '/observations')).status, 404);
});

test('observation exports honor selection, severity and sort across page boundaries', async () => {
  const r = await ready(opened);
  const insert = r.d.prepare(`INSERT INTO hse_observations
    (company_id, doc_no, org_project_id, org_site_id, obs_type, description, severity, responsible_type, observed_by, created_by)
    VALUES (1, ?, ?, ?, 'UNSAFE_CONDITION', 'Walkway inspection', ?, 'OWN_CREW', 'fixture', 'fixture')`);
  const ids = [];
  for (let i = 0; i < 105; i++) {
    ids.push(Number(insert.run('OBS-' + String(i).padStart(3, '0'), r.A, r.site, i === 104 ? 'LOW' : 'HIGH').lastInsertRowid));
  }
  const query = 'filter[severity]=HIGH&sort=docNo&q=Walkway';
  const list = await r.call(U.hsee, 'GET', '/observations?' + query + '&page=2&pageSize=100');
  assert.deepEqual(list.json.data.map(row => row.docNo), ['OBS-100', 'OBS-101', 'OBS-102', 'OBS-103']);
  for (const path of ['/api/v1/hse/observations/export?', '/api/v1/ui/lists/hse.observations/export?format=csv&']) {
    const all = await r.api.raw('GET', path + query, U.hsee);
    assert.equal(all.status, 200);
    assert.equal(Number(all.headers.get('x-export-rows')), 104);
    const rows = all.buffer.toString().split(/\r?\n/).filter(line => line.includes('OBS-'));
    assert.equal(rows.length, 104);
    assert.match(rows.at(-1), /OBS-103/);
    const selected = await r.api.raw('GET', path + query + '&ids=' + ids.slice(-2).join(','), U.hsee);
    assert.equal(Number(selected.headers.get('x-export-rows')), 1);
    assert.match(selected.buffer.toString(), /OBS-103/);
    assert.doesNotMatch(selected.buffer.toString(), /OBS-104/);
    assert.equal((await r.api.raw('GET', path + query, U.csup)).status, 403);
  }
  const audit = r.d.prepare("SELECT new_values FROM core_audit_log WHERE entity = 'report' AND entity_id = 'hse.observations' AND action = 'export' ORDER BY id").all();
  assert.deepEqual(audit.map(entry => JSON.parse(entry.new_values).rows), [104, 1]);
  const legacyAudit = r.d.prepare("SELECT reason FROM core_audit_log WHERE entity = 'hse_observations' AND action = 'export' ORDER BY id").all();
  assert.deepEqual(legacyAudit.map(entry => entry.reason), ['104 row(s)', '1 row(s)']);
  r.d.prepare("UPDATE core_feature_flags SET enabled = 0 WHERE key = 'ff.hse.p1904'").run();
  assert.equal((await r.api.raw('GET', '/api/v1/ui/lists/hse.observations/export?format=xlsx', U.hsee)).status, 404);
});

test('P559 the observation export limit applies across users on one address and a refusal creates no download audit', async () => {
  const r = await ready(opened);
  const record = await raise(r, U.se);
  const path = '/api/v1/hse/observations/export';
  // Stay within the ten per-person exports, then check the shared limit of twenty.
  for (const actor of [U.hsee, U.hsee2]) {
    for (let n = 0; n < 10; n++) {
      const csv = await r.api.raw('GET', path, actor);
      assert.equal(csv.status, 200);
      assert.equal(csv.headers.get('x-export-rows'), '1');
      assert.ok(csv.buffer.toString().includes(record.docNo));
    }
  }
  const limited = await r.api.raw('GET', path, U.hseo);
  assert.equal(limited.status, 429);
  assert.equal(JSON.parse(limited.buffer.toString()).error.code, 'RATE_LIMITED');
  const seconds = Number(limited.headers.get('retry-after'));
  assert.ok(Number.isInteger(seconds) && seconds >= 1 && seconds <= 60);
  assert.equal(limited.headers.get('x-export-rows'), null);
  const audit = r.d.prepare("SELECT count(*) AS n FROM core_audit_log WHERE entity = 'hse_observations' AND action = 'export'").get();
  assert.equal(audit.n, 20);
});

test('PPE issue and inspection schedule creation offer only sites in the engineer’s scope', async () => {
  const { authzOf } = await import('../src/server/platform/authz/index.js');
  const r = await ready(opened);
  const authz = authzOf(r.d);
  authz.seed();
  const user = Number(r.d.prepare("INSERT INTO iam_users (company_id, username, display_name, roles_json) VALUES (1, 'ppe-scope', 'Scoped engineer', '[]')").run().lastInsertRowid);
  const grant = r.d.prepare("INSERT INTO iam_assignments (company_id,user_id,role_id,scope_type,scope_ids_json,status,created_by) SELECT 1,?,id,'PROJECT',?,'ACTIVE','test' FROM iam_roles WHERE code = 'HSEE'");
  grant.run(user, JSON.stringify([r.A]));
  authz.invalidate();
  r.d.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name) VALUES (1, ?, 'OUTSIDE', 'Other project site')").run(r.B);
  const actor = { companyId: 1, user: 'ppe-scope', userId: user, roles: [] };
  const options = hseOf(r.d).svc.ppe.options(actor);
  assert.deepEqual(options.sites.map(site => site.id), [r.site]);
  assert.deepEqual(hseOf(r.d).svc.schedules.options(actor).sites.map(site => site.id), [r.site]);
});

test('PPE register preserves worker identity, site and return state across sorted pages', async () => {
  const r = await ready(opened);
  const worker = workerOf(r, 'Fixture Worker', 'P561');
  const item = await r.call(U.hseo, 'POST', '/ppe-items', { code: 'P561', name: 'Helmet', replaceDays: 365 });
  const insert = r.d.prepare(`INSERT INTO hse_ppe_issues
    (company_id, doc_no, org_project_id, org_site_id, ppe_item_id, person_type, person_id, person_code, person_name, issue_date, issued_by)
    VALUES (1, ?, ?, ?, ?, 'WORKER', ?, 'P561', 'Fixture Worker', '2026-01-01', 'fixture')`);
  for (let i = 1; i <= 26; i++) {
    insert.run('P561-' + String(i).padStart(2, '0'), r.A, r.site, item.json.data.id, worker.id);
  }
  const query = '/ppe?q=P561&filter[state]=ISSUED&sort=docNo&pageSize=25&page=2';
  const page = await r.call(U.hsee, 'GET', query);
  assert.equal(page.json.meta.total, 26);
  assert.equal(page.json.meta.totalPages, 2);
  assert.equal(page.json.data.length, 1);
  const row = page.json.data[0];
  assert.deepEqual([row.docNo, row.person, row.code, row.site, row.item], ['P561-26', row.personName, row.personCode, 'QS1', 'Helmet']);
  const key = { 'idempotency-key': 'p561-confirm-return' };
  for (let i = 0; i < 2; i++) {
    const result = await r.call(U.hsee, 'POST', '/ppe/' + row.id + '/return', { condition: 'GOOD' }, key);
    assert.equal(result.status, 200);
    assert.equal(result.json.data.state, 'RETURNED');
  }
  assert.equal(r.d.prepare("SELECT COUNT(*) AS n FROM core_audit_log WHERE entity='hse_ppe_issues' AND entity_id=? AND action='return'").get(String(row.id)).n, 1);
  const remaining = await r.call(U.hsee, 'GET', query);
  assert.equal(remaining.json.meta.total, 25);
  assert.equal(remaining.json.meta.totalPages, 1);
  assert.equal((await r.call(U.hseoX, 'GET', '/ppe?q=P561')).json.data.length, 0);
});
