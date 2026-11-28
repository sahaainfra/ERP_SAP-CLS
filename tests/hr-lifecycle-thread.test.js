import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import '../src/server/modules/registry.js';
import { setupCompany, startApi } from './helpers.js';

// PACK-28 (D-886): one person through the whole employee lifecycle in one world: requisition -> candidate -> interview -> offer -> acceptance by link ->
// pre-joining -> joining (the employee record, nothing typed again) -> deployment on project P1 -> transfer to project P2 (both project managers and HR)
// -> resignation -> clearances -> full and final. The steps are tested one by one in recruitment, deployments and exit; this proves they join up.
const H = '/api/v1/hr';
const W = '/api/v1/workflow';
const json = { 'content-type': 'application/json' };
const key = () => ({ ...json, 'idempotency-key': `lt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}` });
const as = (roles, user, company = '1') => ({ roles, user, company });
const hr1 = as('HRMGR', 'hr1'); const hr2 = as('HRMGR', 'hr2'); const dir = as('DIR', 'dir1'); const pm1 = as('PM', 'pm1'); const pm2 = as('PM', 'pm2'); const cm1 = as('CM', 'cm1'); const cm2 = as('CM', 'cm2');
const pay = as('PAY', 'pay1');
const day = (n) => new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
const opened = [];
after(async () => { for (const a of opened) await a.close(); });
const profile = () => ({
  firstName: 'Ravi', lastName: 'Teja', gender: 'MALE', dob: '1992-08-11', bloodGroup: 'O+', maritalStatus: 'SINGLE', permanentAddress: { line: '4-12 Gandhi Nagar', city: 'Vijayawada', stateCode: 'AP', pin: '520003' }, currentAddress: null,
  contacts: [{ type: 'EMERGENCY', name: 'Lakshmi Teja', relation: 'Mother', phone: '9876500033' }, { type: 'NOMINEE', name: 'Lakshmi Teja', relation: 'Mother', sharePct: '100' }],
  education: [{ qualification: 'B.Tech Civil', institute: 'JNTU Kakinada', year: 2014 }], experience: [{ employer: 'Example Builders', jobTitle: 'Junior Engineer', fromDate: '2014-07-01', toDate: '2020-06-30' }],
  statutory: { pan: 'ABCPT1234K', aadhaar: '234567890123', uan: '100200300401', pfApplicable: true, esiApplicable: false, ptState: 'AP' }, bank: { accountNo: '223456789012', ifsc: 'SBIN0001234', accountName: 'Ravi Teja' },
});

test('PACK-28 D-886 one person from requisition to full and final: joined, deployed, transferred across projects, resigned, cleared and settled', async () => {
  const api = await startApi(); opened.push(api); await setupCompany(api); const d = api.db;
  const user = {}; for (const [n, r] of [['hr1', ['HRMGR']], ['hr2', ['HRMGR']], ['dir1', ['DIR']], ['pm1', ['PM']], ['pm2', ['PM']], ['cm1', ['CM']], ['cm2', ['CM']], ['it1', ['ITADM']], ['sk1', ['SK']], ['acc1', ['ACCMGR']], ['pay1', ['PAY']], ['hseo1', ['HSEO']]]) user[n] = Number(d.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(n, n, JSON.stringify(r), `${n}@example.com`).lastInsertRowid);
  const org = (sql, ...a) => Number(d.prepare(sql).run(...a).lastInsertRowid);
  const dept = org("INSERT INTO org_departments (company_id, code, name, created_by, source_type) VALUES (1, 'ENG', 'Engineering', 't', 'test')");
  const des = org("INSERT INTO org_designations (company_id, code, name, grade, level, created_by, source_type) VALUES (1, 'SE', 'Site Engineer', 'G3', 3, 't', 'test')");
  const p1 = org("INSERT INTO org_projects (company_id, code, name, type, status, created_by, source_type) VALUES (1, 'P1', 'Ring Road', 'ROAD', 'ACTIVE', 't', 'test')");
  const p2 = org("INSERT INTO org_projects (company_id, code, name, type, status, created_by, source_type) VALUES (1, 'P2', 'River Bridge', 'BRIDGE', 'ACTIVE', 't', 'test')");
  const s1 = org("INSERT INTO org_sites (company_id, org_project_id, code, name, status, created_by, source_type) VALUES (1, ?, 'S1', 'Ring Road North', 'ACTIVE', 't', 'test')", p1);
  const s2 = org("INSERT INTO org_sites (company_id, org_project_id, code, name, status, created_by, source_type) VALUES (1, ?, 'S2', 'Bridge Pier Yard', 'ACTIVE', 't', 'test')", p2);
  for (const [p, u] of [[p1, 'pm1'], [p2, 'pm2']]) d.prepare("INSERT INTO org_assignments (company_id, entity_type, entity_id, role, user_id, effective_from, applied, created_by, source_type) VALUES (1, 'PROJECT', ?, 'PROJECT_MANAGER', ?, '2026-01-01', 1, 't', 'test')").run(p, user[u]);
  const call = (who, method, path, body) => api.call(method, `${H}${path}`, { ...who, headers: key(), body });
  const ok = (r, s = 200) => { assert.equal(r.status, s, JSON.stringify(r.json)); return r.json.data; };
  const act = async (who, instanceId) => {
    const task = (await api.call('GET', `${W}/tasks?mine=assigned`, who)).json.data.rows.find((x) => x.instance.id === instanceId); assert.ok(task, `${who.user} has the task of instance ${instanceId}`);
    ok(await api.call('POST', `${W}/tasks/${task.id}/act`, { ...who, headers: key(), body: { action: 'approve', comment: 'checked it' } }));
  };

  // 1. requisition within the plan, the candidate, the interview, the offer, the acceptance by link, pre-joining, the checks, joining
  ok(await call(hr1, 'PUT', '/plans', { departmentId: dept, designationId: des, approvedPositions: 3, validFrom: '2026-04-01', reason: 'Approved headcount of the year' }));
  const rq = ok(await call(cm1, 'POST', '/requisitions', { departmentId: dept, designationId: des, projectId: null, positions: 1, reason: 'NEW', employmentType: 'PERMANENT', locationType: 'HO', ctcMin: '600000', ctcMax: '900000', requiredBy: day(30), justification: 'A site engineer for the ring road package', submit: true }), 201);
  await act(pm1, rq.instanceId); await act(hr2, rq.instanceId); if (rq.band === 'BEYOND_PLAN') await act(dir, rq.instanceId);
  const cand = ok(await call(hr1, 'POST', '/candidates', { fullName: 'Ravi Teja', mobile: '9876500031', email: 'ravi@example.com', source: 'PORTAL', currentCtc: '650000', expectedCtc: '800000', noticeDays: 30, requisitionId: rq.id }), 201);
  let c = ok(await call(hr1, 'POST', `/candidates/${cand.id}/stage`, { stage: 'SCREENED', version: cand.rowVersion }));
  const iv = ok(await call(hr1, 'POST', `/candidates/${cand.id}/interviews`, { scheduledAt: `${day(1)}T10:30`, mode: 'IN_PERSON', panel: ['cm1', 'cm2'] }), 201);
  for (const who of [cm1, cm2]) ok(await call(who, 'POST', `/interviews/${iv.id}/feedback`, { scores: { technical: 4, communication: 4 }, recommendation: 'PASS' }));
  c = ok(await call(hr1, 'GET', `/candidates/${cand.id}`)); ok(await call(hr1, 'POST', `/candidates/${cand.id}/stage`, { stage: 'SELECTED', version: c.rowVersion }));
  const doj = day(0);
  const offer = ok(await call(hr1, 'POST', '/offers', { candidateId: cand.id, designationId: des, ctcAnnual: '800000', dojProposed: doj, employmentType: 'PERMANENT', validDays: 7, submit: true }), 201);
  await act(hr2, offer.instanceId);
  const link = ok(await call(hr1, 'POST', `/offers/${offer.id}/send`, {})).link; const tok = new URL(link).searchParams.get('token');
  ok(await api.call('POST', `${H}/offer-link/${tok}/respond`, { user: null, headers: json, body: { action: 'ACCEPT', comment: 'Glad to join' } }));
  ok(await api.call('PUT', `${H}/offer-link/${tok}/prejoining`, { user: null, headers: json, body: profile() }));
  ok(await call(hr1, 'PUT', `/candidates/${cand.id}/checks`, { bgvStatus: 'CLEAR', medicalStatus: 'FIT' }));
  const joined = ok(await call(hr1, 'POST', `/candidates/${cand.id}/join`, {}), 201); const empId = joined.employee.id;
  let emp = ok(await call(hr1, 'GET', `/employees/${empId}`)); await act(hr2, emp.instanceId);
  emp = ok(await call(hr1, 'GET', `/employees/${empId}`)); assert.deepEqual([emp.status, emp.name, emp.doj, emp.statutory.pan, emp.designation], ['APPROVED', 'Ravi Teja', doj, 'ABCPT1234K', 'Site Engineer'], 'the record comes from the candidate, nothing typed again');
  ok(await call(hr1, 'POST', `/employees/${empId}/user`, { invite: false }), 201); const login = d.prepare('SELECT u.username FROM hr_employees e JOIN iam_users u ON u.id = e.user_id WHERE e.id = ?').get(empId).username; const me = as('EMP', login);

  // 2. deployed on P1 (its project manager approves), then transferred to P2: the current manager, the receiving manager and HR
  for (const s of [s1, s2]) ok(await call(hr1, 'PUT', '/site-plans', { siteId: s, designationId: des, planned: 3, validFrom: '2026-01-01' }));
  const dep = ok(await call(hr1, 'POST', '/deployments', { personId: empId, projectId: p1, siteId: s1, siteRole: 'Quality engineer', fromDate: doj, toDate: null, isPrimary: true, submit: true }), 201);
  await act(pm1, dep.workflowInstanceId);
  assert.equal(ok(await call(hr1, 'GET', `/deployments/${dep.id}`)).status, 'APPROVED');
  const tr = ok(await call(hr1, 'POST', '/transfers', { employeeId: empId, toProjectId: p2, toSiteId: s2, siteRole: 'Bridge QA', relieveDate: day(1), joinDate: day(2), reason: 'The bridge needs a quality engineer' }), 201);
  const ts = ok(await call(hr1, 'POST', `/transfers/${tr.id}/submit`, {}), 202); await act(pm1, ts.workflowInstanceId); await act(pm2, ts.workflowInstanceId); await act(hr2, ts.workflowInstanceId);
  const got = ok(await call(hr1, 'GET', `/transfers/${tr.id}`)); assert.equal(got.status, 'APPROVED');
  assert.equal(ok(await call(hr1, 'GET', `/deployments/${dep.id}`)).toDate, day(1), 'the P1 posting ends on the relieving date');
  const nd = ok(await call(hr1, 'GET', `/deployments/${got.deployments[0].id}`)); assert.deepEqual([nd.projectId, nd.siteId, nd.fromDate, nd.status], [p2, s2, day(2), 'APPROVED']);
  assert.deepEqual(ok(await call(hr1, 'GET', `/employees/${empId}/deployments`)).map((x) => x.site), ['Bridge Pier Yard', 'Ring Road North'], 'the history, newest first');

  // 3. the person resigns; HR accepts; every department clears; the full and final waits for the last working day and the clearances, then is released
  const sep = ok(await api.call('POST', `${H}/separations`, { ...me, headers: key(), body: { type: 'RESIGNATION', reasonCode: 'RELOCATION', reason: 'Moving back home', submittedOn: day(0), requestedLwd: day(3), earlyMode: 'WAIVER', submit: true } }), 201);
  const approvers = [hr2, pm2, pm1, dir, hr1]; // whoever the chain asks (the person has no line manager on record), each acting once
  const acted = new Set(); const chain = [];
  for (let i = 0; i < 4; i += 1) {
    const cur = ok(await call(hr1, 'GET', `/separations/${sep.id}`)); if (cur.status !== 'SUBMITTED') break;
    let who = null; for (const w of approvers.filter((x) => !acted.has(x))) if ((await api.call('GET', `${W}/tasks?mine=assigned`, w)).json.data.rows.some((x) => x.instance.id === cur.workflowInstanceId)) { who = w; break; }
    assert.ok(who, `someone has the separation task: ${JSON.stringify(cur)}`); await act(who, cur.workflowInstanceId); acted.add(who); chain.push(who.user);
  }
  assert.deepEqual(chain, ['hr2', 'hr1'], 'with no line manager on record, two different HR managers decide');
  let s = ok(await call(hr1, 'GET', `/separations/${sep.id}`)); assert.equal(s.status, 'APPROVED'); assert.equal(s.lastWorkingDay, day(3));
  const early = ok(await call(pay, 'GET', `/separations/${sep.id}/fnf`)); assert.equal(early.canRelease, false); assert.ok(early.blockers.some((b) => /last working day/.test(b)), JSON.stringify(early.blockers));
  ok(await call(hr1, 'POST', `/separations/${sep.id}/interview`, { rating: 4, reasonCode: 'RELOCATION', wouldRejoin: true }));
  const waived = [];
  for (const cl of s.clearances) {
    const who = { IT: as('ITADM', 'it1'), STORES: as('SK', 'sk1'), ACCOUNTS: as('ACCMGR', 'acc1'), ADMIN: hr1, PROJECT: pm2, HR: hr1 }[cl.department];
    const r = await call(who, 'PUT', `/clearances/${cl.id}`, { items: cl.items.map((i) => ({ code: i.code, status: 'CLEARED', note: 'done' })), version: cl.rowVersion });
    if (r.status !== 200) { waived.push(`${cl.department}:${r.status}:${r.json?.error?.message}`); ok(await call(hr1, 'POST', `/clearances/${cl.id}/waive`, { reason: `Cleared outside the system: ${cl.department}` })); }
  }
  assert.deepEqual(waived, ['IT:400:Some items cannot be cleared yet.'], 'IT clears the access only once it is revoked on the last working day: HR waives it here, every other department clears');
  d.prepare('UPDATE hr_separations SET last_working_day = ?, submitted_on = ? WHERE id = ?').run(day(-1), day(-4), sep.id); // the days pass: the last working day is behind us (the clock of the test cannot move)
  const fnf = ok(await call(pay, 'GET', `/separations/${sep.id}/fnf`));
  assert.equal(fnf.canRelease, true, JSON.stringify(fnf.blockers)); assert.equal(fnf.doj, doj, 'the F&F counts service from the joining date of the offer'); assert.equal(fnf.employeeId, empId); assert.equal(fnf.gratuity.eligible, false, 'days of service, not five years');
  ok(await call(pay, 'POST', `/separations/${sep.id}/fnf/release`, {}));
  s = ok(await call(hr1, 'GET', `/separations/${sep.id}`)); assert.equal(s.status, 'SETTLED');
  const ev = d.prepare("SELECT DISTINCT event_type FROM core_outbox WHERE event_type LIKE 'hr.%'").all().map((x) => x.event_type);
  for (const e of ['hr.offer.accepted', 'hr.candidate.joined', 'hr.employee.activated', 'hr.fnf.released']) assert.ok(ev.includes(e), `${e} in ${JSON.stringify(ev)}`);
});
