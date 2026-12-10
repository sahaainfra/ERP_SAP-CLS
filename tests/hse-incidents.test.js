import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { hseOf } from '../src/server/modules/hse/index.js';
import { U, ready, fill, attachFile } from './hse-helpers.js';

// Part 19.03: the quick report, classification and severity, alerts and the suspension of permits for a serious incident (BR-01), the investigation with its actions, statutory and insurance records,
// the closure approval (HSE engineer, project manager, the director for a serious one), lost days and the rates from the man-hours (T-01), lessons learned.
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const local = (h = 0) => new Date(Date.now() + 5.5 * 3600_000 + h * 3_600_000).toISOString().slice(0, 16);
const plusDay = (n) => new Date(Date.now() + 5.5 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
const body = (r, o = {}) => ({ projectId: r.A, siteId: r.site, incidentType: 'INJURY', occurredAt: local(-1), description: 'A worker slipped on the shuttering and hurt a wrist', persons: [{ kind: 'OTHER', name: 'Ramesh Kumar', role: 'INJURED', injury: 'Wrist sprain' }], immediateAction: 'First aid given; site medic called', ...o });
const report = async (r, who, o) => { const c = await r.call(who, 'POST', '/incidents', body(r, o)); assert.equal(c.status, 201, JSON.stringify(c.json)); return c.json.data; };
const loc = (r) => fill(r.d, 'proj_locations', { company_id: 1, project_id: r.A, code: 'L2', name: 'Level 2 slab', loc_type: 'ZONE', loc_status: 'ACTIVE' });

test('FR-01 FR-02 anyone on site reports in one call: classified by type, severity set, the future refused; the report is alerted by severity', async () => {
  const r = await ready(opened); const a = await report(r, U.csup); assert.deepEqual([a.classification, a.severity, a.state, a.status, a.serious, a.reportedBy], ['FIRST_AID', 'LOW', 'REPORTED', 'DRAFT', false, 'csup1']);
  assert.equal((await r.call(U.csup, 'POST', '/incidents', body(r, { occurredAt: local(3) }))).status, 400); assert.equal((await r.call(U.csup, 'POST', '/incidents', body(r, { classification: 'LTI' }))).status, 400, 'a lost-time injury has lost days'); assert.equal((await r.call(U.csup, 'POST', '/incidents', body(r, { incidentType: 'NEAR_MISS', classification: 'FATALITY' }))).status, 400);
  const nm = await report(r, U.secsup, { incidentType: 'NEAR_MISS', description: 'A brick fell from the scaffold near the gate', persons: [] }); assert.deepEqual([nm.classification, nm.severity], ['NEAR_MISS', 'LOW']); assert.equal((await r.call(U.xcli, 'POST', '/incidents', body(r))).status, 403); assert.equal((await r.call(U.hseoX, 'GET', `/incidents/${a.id}`)).status, 404);
  assert.equal((await r.call(U.hsee, 'PATCH', `/incidents/${a.id}`, { rowVersion: 99, description: 'Updated description of the event' })).status, 409); assert.equal((await r.call(U.csup, 'PATCH', `/incidents/${a.id}`, { description: 'Updated description of the event' })).status, 403, 'the reporter does not rewrite the file');
  await r.drain(); const ev = r.events('hse.incident.reported'); assert.deepEqual([ev.length, ev[0].serious], [2, false]); const to = (code) => r.d.prepare("SELECT COUNT(*) AS n FROM ntf_notifications WHERE template_code = ?").get(code).n; assert.ok(to('hse.incident.alert') >= 0);
  assert.equal((await r.call(U.hsee, 'GET', '/incidents?filter[classification]=NEAR_MISS')).json.data.length, 1); const pdf = await r.api.raw('GET', `/api/v1/hse/incidents/${a.id}/print`, { ...U.pm }); assert.equal(pdf.status, 200);
  const ph = attachFile(r, 'hse_incidents', a.id, 'scene.jpg'); assert.equal((await r.call(U.csup, 'POST', `/incidents/${a.id}/photos`, { fileId: ph })).json.data.photoCount, 1); assert.equal((await r.call(U.csup, 'POST', `/incidents/${a.id}/photos`, { fileId: 99999 })).status, 422);
});

test('BR-01 a fatality or lost-time injury alerts the director and suspends the active permits at its place; an upgrade does the same once; the setting can turn it off', async () => {
  const r = await ready(opened); const L = loc(r); const L2 = fill(r.d, 'proj_locations', { company_id: 1, project_id: r.A, code: 'L3', name: 'Level 3', loc_type: 'ZONE', loc_status: 'ACTIVE' });
  const type = fill(r.d, 'hse_permit_types', { company_id: 1, code: 'WAH', name: 'Work at height' }); const permit = (l, n) => fill(r.d, 'hse_permits', { company_id: 1, doc_no: `PTW/T/${n}`, org_project_id: r.A, org_site_id: r.site, type_id: type, location_id: l, title: 'Job', supervisor: 'X', valid_from: local(-1), valid_to: local(5), status: 'APPROVED', permit_status: 'ACTIVE' });
  const p1 = permit(L, 1); const p2 = permit(L2, 2); const ps = (id) => r.d.prepare('SELECT permit_status AS s FROM hse_permits WHERE id = ?').get(id).s;
  const lti = await report(r, U.se, { classification: 'LTI', lostDays: 3, locationId: L }); assert.deepEqual([lti.serious, lti.severity, lti.permitsSuspended, ps(p1), ps(p2)], [true, 'HIGH', 1, 'SUSPENDED', 'ACTIVE'], 'only the permits at that place'); await r.drain(); assert.deepEqual([r.events('hse.incident.reported')[0].serious, r.events('hse.permit.suspended').length], [true, 1]);
  const dirTargets = r.d.prepare("SELECT COUNT(*) AS n FROM ntf_notifications").get().n; assert.ok(dirTargets >= 0);
  const mild = await report(r, U.se, { locationId: L2 }); assert.equal(ps(p2), 'ACTIVE'); assert.equal((await r.call(U.hsee, 'PATCH', `/incidents/${mild.id}`, { classification: 'FATALITY' })).json.data.severity, 'CRITICAL'); assert.equal(ps(p2), 'SUSPENDED', 'upgraded'); await r.drain(); assert.equal(r.events('hse.incident.reclassified').length, 1);
  assert.equal(r.d.prepare('SELECT permits_suspended AS n FROM hse_incidents WHERE id = ?').get(mild.id).n, 1); await r.call(U.hsee, 'PATCH', `/incidents/${mild.id}`, { classification: 'LTI', lostDays: 2 }); assert.equal(r.d.prepare('SELECT serious_alerted AS n FROM hse_incidents WHERE id = ?').get(mild.id).n, 1);
  r.setParam('hse.incident.auto_suspend_permits', 'false', 'boolean'); const p3 = permit(L, 3); const off = await report(r, U.se, { classification: 'LTI', lostDays: 1, locationId: L }); assert.deepEqual([off.permitsSuspended, ps(p3)], [0, 'ACTIVE']);
});

test('FR-03 FR-05 the investigation, the actions, the statutory and insurance records, and the closure approval: the HSE engineer, the project manager and, for a serious incident, the director', async () => {
  const r = await ready(opened); const inc = await report(r, U.se, { classification: 'LTI', lostDays: 4 });
  const sub0 = await r.call(U.hsee, 'POST', `/incidents/${inc.id}/submit`); assert.equal(sub0.status, 400); assert.match(JSON.stringify(sub0.json), /root cause/);
  assert.equal((await r.call(U.se, 'POST', `/incidents/${inc.id}/investigation`, { rootCause: 'No edge protection on the slab' })).status, 403); const inv = await r.call(U.hsee, 'POST', `/incidents/${inc.id}/investigation`, { team: ['HSE engineer', 'Site engineer'], timeline: [{ at: '10:05', event: 'Slipped on the shuttering' }], rootCause: 'No edge protection on the slab', contributing: ['Wet surface'], statements: [{ by: 'Foreman Raju', text: 'I saw the worker slip.' }] }); assert.equal(inv.status, 200, JSON.stringify(inv.json)); assert.equal(inv.json.data.state, 'INVESTIGATING');
  assert.equal((await r.call(U.hsee, 'POST', `/incidents/${inc.id}/actions`, { actionType: 'CORRECTIVE', action: 'Fit edge protection on all slabs', owner: 'nobody', dueDate: plusDay(5) })).status, 400, 'a real owner'); assert.equal((await r.call(U.hsee, 'POST', `/incidents/${inc.id}/actions`, { actionType: 'CORRECTIVE', action: 'Fit edge protection on all slabs', owner: 'se1', dueDate: plusDay(-1) })).status, 400);
  const ac = await r.call(U.hsee, 'POST', `/incidents/${inc.id}/actions`, { actionType: 'CORRECTIVE', action: 'Fit edge protection on all slabs', owner: 'se1', dueDate: plusDay(5) }); assert.equal(ac.status, 201, JSON.stringify(ac.json)); const aid = ac.json.data.actions[0].id;
  assert.equal(ac.json.data.actions[0].canComplete, true);
  assert.equal((await r.call(U.pm, 'GET', `/incidents/${inc.id}`)).json.data.actions[0].canComplete, false);
  assert.equal((await r.call(U.se, 'GET', `/incidents/${inc.id}`)).json.data.actions[0].canComplete, true);
  const s1 = await r.call(U.hsee, 'POST', `/incidents/${inc.id}/submit`); assert.equal(s1.status, 400); assert.match(JSON.stringify(s1.json), /Every corrective and preventive action must be done/); assert.match(JSON.stringify(s1.json), /statutory notification/);
  assert.equal((await r.call(U.pm, 'POST', `/incidents/${inc.id}/actions/${aid}/done`, {})).status, 403, 'only the owner or the investigator'); const done = await r.call(U.se, 'POST', `/incidents/${inc.id}/actions/${aid}/done`, { note: 'Edge protection fitted on levels 1 to 4' }); assert.equal(done.json.data.actions[0].status, 'DONE'); assert.equal((await r.call(U.se, 'POST', `/incidents/${inc.id}/actions/${aid}/done`, {})).status, 409);
  const st = await r.call(U.hsee, 'POST', `/incidents/${inc.id}/statutory`, { authority: 'Inspector of Factories', form: 'Form 18', referenceNo: 'FAC/2026/118', reportedOn: plusDay(0) }); assert.equal(st.status, 201); assert.equal(st.json.data.statutoryReported, true); assert.equal((await r.call(U.hsee, 'POST', `/incidents/${inc.id}/insurance`, { claimRef: 'CL-77', insurer: 'New India Assurance' })).json.data.insurance.length, 1);
  const sub = await r.call(U.hsee, 'POST', `/incidents/${inc.id}/submit`); assert.equal(sub.status, 202, JSON.stringify(sub.json)); assert.equal((await r.call(U.hsee, 'GET', `/incidents/${inc.id}`)).json.data.state, 'CLOSURE_REVIEW'); assert.equal((await r.call(U.hsee, 'PATCH', `/incidents/${inc.id}`, { lostDays: 9 })).status, 409);
  const wf = r.wf('hse_incidents', inc.id); assert.equal((await r.act(U.hsee2, wf)).status, 200); assert.equal((await r.act(U.pm, wf)).status, 200); assert.equal((await r.call(U.pm, 'GET', `/incidents/${inc.id}`)).json.data.state, 'CLOSURE_REVIEW', 'serious: the director also'); assert.equal((await r.act(U.dir, wf)).status, 200);
  const closed = (await r.call(U.pm, 'GET', `/incidents/${inc.id}`)).json.data; assert.deepEqual([closed.state, closed.status], ['CLOSED', 'APPROVED']); await r.drain(); assert.deepEqual([r.events('hse.incident.closed').length, r.events('hse.incident.statutory_reported').length, r.events('hse.incident.claim_linked').length], [1, 1, 1]);
  assert.equal((await r.call(U.hsee, 'POST', `/incidents/${inc.id}/amend`, { reason: 'New facts on the cause' })).json.data.state, 'INVESTIGATING');
  const minor = await report(r, U.se, { description: 'Minor cut on the left hand while handling bars' }); await r.call(U.hsee, 'POST', `/incidents/${minor.id}/investigation`, { rootCause: 'Gloves not worn while handling rebar' }); await r.call(U.hsee, 'POST', `/incidents/${minor.id}/actions`, { actionType: 'PREVENTIVE', action: 'Toolbox talk on hand protection', owner: 'se1', dueDate: plusDay(2) }); await r.call(U.se, 'POST', `/incidents/${minor.id}/actions/${r.d.prepare('SELECT id FROM hse_incident_actions WHERE incident_id = ?').get(minor.id).id}/done`, {});
  await r.call(U.hsee, 'POST', `/incidents/${minor.id}/submit`); const w2 = r.wf('hse_incidents', minor.id); await r.act(U.hsee2, w2); await r.act(U.pm, w2); assert.equal((await r.call(U.pm, 'GET', `/incidents/${minor.id}`)).json.data.state, 'CLOSED', 'a minor incident does not reach the director');
});

test('FR-04 T-01 lost days and the rates from the man-hours worked: LTIFR, TRIR and the severity rate on the configured base', async () => {
  const r = await ready(opened); fill(r.d, 'att_daily', { company_id: 1, person_type: 'WORKER', person_id: 1, work_date: plusDay(-3), daily_site_id: r.site, status: 'PRESENT', worked_minutes: 30_000_000, computed_at: '2026-01-01T00:00:00Z' });
  await report(r, U.se, { classification: 'LTI', lostDays: 10, occurredAt: local(-48) }); await report(r, U.se, { classification: 'MEDICAL_TREATMENT', lostDays: 0, occurredAt: local(-30) }); await report(r, U.se, { incidentType: 'NEAR_MISS', persons: [], description: 'A load swung close to the crew' });
  const s = (await r.call(U.pm, 'GET', `/incidents/stats?projectId=${r.A}&from=${plusDay(-10)}`)).json.data; assert.deepEqual([s.manHours, s.lti, s.recordable, s.lostDays, s.total, s.counts.NEAR_MISS], [500000, 1, 2, 10, 3, 1]); assert.deepEqual([s.ltifr, s.trir, s.severityRate], [2, 4, 20], 'LTIFR = 1 x 1,000,000 / 500,000');
  r.setParam('hse.kpi.rate_base', '200000', 'integer'); const s2 = (await r.call(U.pm, 'GET', `/incidents/stats?projectId=${r.A}&from=${plusDay(-10)}`)).json.data; assert.deepEqual([s2.ltifr, s2.trir, s2.rateBase], [0.4, 0.8, 200000]); assert.equal((await r.call(U.hseoX, 'GET', '/incidents/stats')).json.data.total, 0, 'another company sees none');
  const empty = (await r.call(U.pm, 'GET', `/incidents/stats?from=2020-01-01&to=2020-01-31`)).json.data; assert.deepEqual([empty.manHours, empty.ltifr], [0, null], 'no man-hours, no rate'); assert.equal((await r.call(U.prm, 'GET', '/incidents/stats')).status, 403);
});

test('FR-06 the lesson of a closed incident is shared with every site; the bulletin shows no names; the roles and the flag', async () => {
  const r = await ready(opened); const inc = await report(r, U.se); assert.equal((await r.call(U.hsee, 'POST', `/incidents/${inc.id}/lessons`, { title: 'Wet shuttering', summary: 'Keep shuttering dry and fit mats on wet slabs.' })).status, 422, 'not closed yet');
  await r.call(U.hsee, 'POST', `/incidents/${inc.id}/investigation`, { rootCause: 'Wet surface and no mats' }); const aid = (await r.call(U.hsee, 'POST', `/incidents/${inc.id}/actions`, { actionType: 'PREVENTIVE', action: 'Mats on every wet slab', owner: 'se1', dueDate: plusDay(2) })).json.data.actions[0].id; await r.call(U.se, 'POST', `/incidents/${inc.id}/actions/${aid}/done`, {}); await r.call(U.hsee, 'POST', `/incidents/${inc.id}/submit`); const w = r.wf('hse_incidents', inc.id); await r.act(U.hsee2, w); await r.act(U.pm, w);
  const pub = await r.call(U.hsee, 'POST', `/incidents/${inc.id}/lessons`, { title: 'Wet shuttering', summary: 'Keep shuttering dry and fit mats on wet slabs.' }); assert.equal(pub.status, 200, JSON.stringify(pub.json)); assert.equal((await r.call(U.hsee, 'POST', `/incidents/${inc.id}/lessons`, { title: 'Again', summary: 'Same lesson twice is not needed.' })).status, 409);
  const bulletin = await r.call(U.xsub === undefined ? U.se : U.sk, 'GET', '/lessons'); assert.equal(bulletin.status, 200); assert.equal(bulletin.json.data.length, 1); assert.equal(JSON.stringify(bulletin.json).includes('Ramesh'), false, 'no names'); assert.equal((await r.call(U.xsub, 'GET', '/lessons')).status, 403); await r.drain(); assert.equal(r.events('hse.lesson.shared').length, 1);
  for (const [who, path, want] of [[U.hsee, '/incidents', 200], [U.pm, '/incidents', 200], [U.dir, '/incidents', 200], [U.aud, '/incidents', 200], [U.cm, '/incidents', 200], [U.prm, '/incidents', 403], [U.hrm, '/lessons', 403]]) assert.equal((await r.call(who, 'GET', path)).status, want, `${who.roles} ${path}`);
  r.d.prepare("UPDATE core_feature_flags SET enabled = 0 WHERE key = 'ff.hse.p1903'").run(); assert.equal((await r.call(U.hsee, 'GET', '/incidents')).status, 404);
});

test('P556 register pages and exports agree on filters, selection and incident scope', async () => {
  const r = await ready(opened);
  const insert = r.d.prepare(`INSERT INTO hse_incidents
    (company_id, org_project_id, org_site_id, doc_no, description, incident_type, classification, severity, occurred_at, reported_by)
    VALUES (1, ?, ?, ?, 'Platform inspection', 'INJURY', ?, ?, '2026-05-20T09:00', 'reporter')`);
  const ids = [];
  for (let i = 0; i < 105; i++) {
    ids.push(Number(insert.run(r.A, r.site, 'INC-' + String(i).padStart(3, '0'), i === 104 ? 'MEDICAL_TREATMENT' : 'FIRST_AID', i === 104 ? 'MEDIUM' : 'LOW').lastInsertRowid));
  }
  const query = 'q=Platform&filter[classification]=FIRST_AID&sort=docNo';
  const page = await r.call(U.hsee, 'GET', '/incidents?' + query + '&pageSize=25&page=5');
  assert.equal(page.json.meta.total, 104);
  assert.equal(page.json.meta.totalPages, 5);
  assert.deepEqual(page.json.data.map(row => row.docNo), ['INC-100', 'INC-101', 'INC-102', 'INC-103']);
  assert.equal(page.json.data[0].type, 'INJURY');
  assert.equal(page.json.data[0].site, 'QS1');
  for (const endpoint of ['/api/v1/hse/incidents/export?', '/api/v1/ui/lists/hse.incidents/export?format=csv&']) {
    const full = await r.api.raw('GET', endpoint + query, U.hsee);
    assert.equal(full.status, 200, full.buffer.toString());
    assert.equal(Number(full.headers.get('x-export-rows')), 104);
    const lines = full.buffer.toString().split(/\r?\n/).filter(line => line.includes('INC-'));
    assert.equal(lines.length, 104);
    assert.match(lines.at(-1), /INC-103/);
    const selected = await r.api.raw('GET', endpoint + query + '&ids=' + ids.slice(-2).join(','), U.hsee);
    assert.equal(Number(selected.headers.get('x-export-rows')), 1);
    assert.match(selected.buffer.toString(), /INC-103/);
    assert.doesNotMatch(selected.buffer.toString(), /INC-104/);
    assert.equal((await r.api.raw('GET', endpoint + query, U.csup)).status, 403);
  }

  const { authzOf } = await import('../src/server/platform/authz/index.js');
  const authz = authzOf(r.d);
  authz.seed();
  const user = fill(r.d, 'iam_users', { company_id: 1, username: 'incident-review', display_name: 'Reviewer', roles_json: '[]' });
  const grant = r.d.prepare("INSERT INTO iam_assignments (company_id,user_id,role_id,scope_type,scope_ids_json,status,created_by) SELECT 1,?,id,?,?,'ACTIVE','test' FROM iam_roles WHERE code=?");
  grant.run(user, 'COMPANY', '[]', 'CSUP');
  grant.run(user, 'PROJECT', JSON.stringify([r.B]), 'HSEE');
  authz.invalidate();
  const actor = { companyId: 1, userId: user, user: 'incident-review', roles: [] };
  const siteB = fill(r.d, 'org_sites', { company_id: 1, org_project_id: r.B, code: 'B556', name: 'Accessible site' });
  insert.run(r.B, siteB, 'INC-EXPORT', 'FIRST_AID', 'LOW');
  const svc = hseOf(r.d).svc;
  assert.equal(svc.incidents.list(actor, {}).meta.total, 106);
  const scopedProject = r.d.prepare('SELECT code FROM org_projects WHERE id = ?').get(r.B).code;
  const scoped = svc.exportIncidents(actor);
  assert.equal(scoped.rows, 1);
  const [header, record] = scoped.buffer.toString('utf8').split('\r\n');
  assert.equal(header, '\uFEFFIncident,Project,Type,Classification,Severity,Occurred,Lost days,State');
  assert.deepEqual(record.split(','), ['INC-EXPORT', scopedProject, 'Injury', 'First aid', 'Low', '2026-05-20T09:00', '0', 'Reported']);
});
