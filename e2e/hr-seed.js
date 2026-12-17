import { DatabaseSync } from 'node:sqlite';
import { api, company, seedApi } from './cls-page-helpers.js';
import { verhoeffValid } from '../src/shared/forms/indian-ids.js';

// Synthetic HR data for the CLS checks of P173-P175 and P176-P185 (gates, the employee master and recruitment): a company with HR managers (maker and checker), payroll, a project manager, a site
// engineer, a director, an auditor, an IT administrator (gate reviewer), an employee and a construction manager (hiring manager); two departments, a project with a site; employees entered by one HR manager and approved by the other.
const NAMES = [['Rakesh', 'Kulkarni'], ['Imran', 'Shaikh'], ['Venkat', 'Rao'], ['Gurpreet', 'Singh'], ['Anil', 'Deshmukh'], ['Joseph', 'Mathew'], ['Suresh', 'Iyer'], ['Mohan', 'Das']];
export async function hrCompany(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase();
  const u = { hr: `${t}-hr`, hr2: `${t}-hr2`, pay: `${t}-pay`, pm: `${t}-pm`, se: `${t}-se`, dir: `${t}-dir`, aud: `${t}-aud`, it: `${t}-it`, emp: `${t}-emp`, cm: `${t}-cm` };
  const db = new DatabaseSync('data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 8000;');
  for (const [name, roles, display] of [[u.hr, ['HRMGR'], 'Hema HR'], [u.hr2, ['HRMGR'], 'Harsh HR'], [u.pay, ['PAY'], 'Pooja Payroll'], [u.pm, ['PM'], 'Pavan Manager'], [u.se, ['SE'], 'Sanjay Engineer'], [u.dir, ['DIR'], 'Dina Director'], [u.aud, ['AUD'], 'Asha Auditor'], [u.it, ['ITADM'], 'Ira IT'], [u.emp, ['EMP'], 'Esha Employee'], [u.cm, ['CM'], 'Chetan Construction']]) {
    db.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, name, display, JSON.stringify(roles), `${name}@example.com`);
  }
  const one = (sql, ...a) => Number(db.prepare(sql).run(...a).lastInsertRowid);
  const dept = { eng: one("INSERT INTO org_departments (company_id, code, name, created_by, source_type) VALUES (?, 'ENG', 'Engineering', 'e2e', 'e2e')", c), acc: one("INSERT INTO org_departments (company_id, code, name, created_by, source_type) VALUES (?, 'ACC', 'Accounts', 'e2e', 'e2e')", c) };
  const desig = one("INSERT INTO org_designations (company_id, code, name, grade, level, created_by, source_type) VALUES (?, 'SE', 'Site Engineer', 'G3', 3, 'e2e', 'e2e')", c);
  const project = one("INSERT INTO org_projects (company_id, code, name, type, status, created_by, source_type) VALUES (?, 'P1', 'Ring Road', 'ROAD', 'ACTIVE', 'e2e', 'e2e')", c);
  const site = one("INSERT INTO org_sites (company_id, org_project_id, code, name, created_by, source_type) VALUES (?, ?, 'S1', 'Ring Road Site 1', 'e2e', 'e2e')", c, project);
  db.close();
  const act = async (roles, user, instanceId) => {
    const task = (await api(request, c, roles, user, 'get', '/workflow/tasks?mine=assigned')).rows.find((x) => x.instance.id === instanceId);
    await api(request, c, roles, user, 'post', `/workflow/tasks/${task.id}/act`, { action: 'approve', comment: 'checked the documents and the details' });
  };
  let n = 0;
  /** An employee body; each one gets its own PAN, Aadhaar, mobile, e-mail and account so none looks like another. */
  const body = (over = {}) => {
    n += 1;
    const k = String(1000 + n);
    const [firstName, lastName] = NAMES[(n - 1) % NAMES.length];
    return {
      firstName, lastName, gender: 'MALE', dob: `19${80 + (n % 19)}-05-${String(1 + (n % 27)).padStart(2, '0')}`, mobile: `98765${k}1`, email: `rakesh.${k}@example.com`, permanentAddress: { line: '12 Shivaji Nagar', city: 'Pune', stateCode: 'MH', pin: '411005' }, departmentId: dept.eng, designationId: desig,
      employmentType: 'PERMANENT', doj: '2026-04-01', locationType: 'HO', salaryPaymentMode: 'BANK_TRANSFER', languages: ['English'], skills: [], contacts: [{ type: 'EMERGENCY', name: 'Sunita', relation: 'Spouse', phone: `98764${k}2` }], education: [], experience: [],
      statutory: { pan: `ABCPK${k}F`, aadhaar: `12345678${k}`, pfApplicable: true, esiApplicable: false, ptState: 'MH' }, bank: { accountNo: `1234567${k}`, ifsc: 'SBIN0001234', accountName: `${firstName} ${lastName}` }, ...over,
    };
  };
  /** Entered and sent by one HR manager, approved by the other: an active employee. */
  const active = async (over = {}) => {
    const r = await api(request, c, 'HRMGR', u.hr, 'post', '/hr/employees', { ...body(over), submit: true });
    await act('HRMGR', u.hr2, r.workflow.id);
    return r;
  };
  /** Sent for approval only. */
  const pending = (over = {}) => api(request, c, 'HRMGR', u.hr, 'post', '/hr/employees', { ...body(over), submit: true });
  return { c, u, dept, desig, project, site, active, pending, act };
}

const dayIST = (n) => new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
/** Recruitment of P180-P185: a headcount plan, a requisition raised by the construction manager and approved by the project manager and the second HR manager, a draft requisition, and candidates
 * in Applied, Screened and Selected, the last with an offer sent for approval. Returns the ids. */
export async function hrRecruit(request, h, { candidates = true } = {}) {
  const { c, u } = h;
  await api(request, c, 'HRMGR', u.hr, 'put', '/hr/plans', { departmentId: h.dept.eng, designationId: h.desig, approvedPositions: 5, validFrom: '2026-04-01', reason: 'Approved headcount of the year' });
  const reqBody = (over = {}) => ({ departmentId: h.dept.eng, designationId: h.desig, positions: 2, reason: 'NEW', employmentType: 'PERMANENT', locationType: 'HO', ctcMin: '600000', ctcMax: '900000', requiredBy: dayIST(30), justification: 'A new package of work needs two more site engineers', ...over });
  const r = await api(request, c, 'CM', u.cm, 'post', '/hr/requisitions', { ...reqBody(), submit: true });
  const req = await api(request, c, 'CM', u.cm, 'get', `/hr/requisitions/${r.id}`);
  await h.act('PM', u.pm, req.instanceId);
  await h.act('HRMGR', u.hr2, req.instanceId);
  const draft = await api(request, c, 'CM', u.cm, 'post', '/hr/requisitions', { ...reqBody({ positions: 1, justification: 'A replacement planner for the second shift' }), submit: false });
  const out = { req: r.id, draft: draft.id, cand: {} };
  if (!candidates) return out;
  const cand = async (fullName, mobile, stages = []) => {
    const x = await api(request, c, 'HRMGR', u.hr, 'post', '/hr/candidates', { fullName, mobile, source: 'REFERRAL', requisitionId: r.id, expectedCtc: '850000', currentCtc: '700000', noticeDays: 30 });
    for (const stage of stages) {
      if (stage === 'SELECTED') {
        const iv = await api(request, c, 'HRMGR', u.hr, 'post', `/hr/candidates/${x.id}/interviews`, { scheduledAt: `${dayIST(2)}T10:30`, panel: [u.cm] });
        await api(request, c, 'CM', u.cm, 'post', `/hr/interviews/${iv.id}/feedback`, { scores: { technical: 4, communication: 4 }, recommendation: 'PASS' });
      }
      const cur = await api(request, c, 'HRMGR', u.hr, 'get', `/hr/candidates/${x.id}`); await api(request, c, 'HRMGR', u.hr, 'post', `/hr/candidates/${x.id}/stage`, { stage, version: cur.rowVersion });
    }
    return x.id;
  };
  out.cand.applied = await cand('Vikram Joshi', '9876511101');
  out.cand.screened = await cand('Prakash Nair', '9876511102', ['SCREENED']);
  out.cand.selected = await cand('Ramesh Patil', '9876511103', ['SCREENED', 'INTERVIEW', 'SELECTED']);
  const offer = await api(request, c, 'HRMGR', u.hr, 'post', '/hr/offers', { candidateId: out.cand.selected, designationId: h.desig, ctcAnnual: '800000', dojProposed: dayIST(20), submit: true });
  out.offer = offer.id;
  return out;
}

/** The joining checklist of P187: the offer of hrRecruit is approved, sent and accepted, the pre-joining details and the checks are entered by HR, the candidate joins and the employee is approved,
 * which gives out the onboarding tasks. Returns the candidate and the employee. */
export async function hrJoin(request, h, rec) {
  const { c, u } = h;
  const offer = await api(request, c, 'HRMGR', u.hr, 'get', `/hr/offers/${rec.offer}`);
  await h.act('HRMGR', u.hr2, offer.instanceId);
  await api(request, c, 'HRMGR', u.hr, 'post', `/hr/offers/${rec.offer}/send`, {});
  await api(request, c, 'HRMGR', u.hr, 'post', `/hr/offers/${rec.offer}/accept`, { note: 'Accepted on the phone with HR' });
  const id = rec.cand.selected;
  await api(request, c, 'HRMGR', u.hr, 'put', `/hr/candidates/${id}/prejoining`, { firstName: 'Ramesh', lastName: 'Patil', gender: 'MALE', dob: '1990-03-11', contacts: [{ type: 'EMERGENCY', name: 'Sunita Patil', relation: 'Spouse', phone: '9876511199' }], statutory: { pan: 'ABCPP4321K', aadhaar: '123456780001' }, bank: { accountNo: '120045678901', ifsc: 'SBIN0001234', accountName: 'Ramesh Patil' } });
  await api(request, c, 'HRMGR', u.hr, 'put', `/hr/candidates/${id}/checks`, { bgvStatus: 'CLEAR', medicalStatus: 'FIT' });
  await api(request, c, 'HRMGR', u.hr, 'post', `/hr/candidates/${id}/join`, {});
  const cand = await api(request, c, 'HRMGR', u.hr, 'get', `/hr/candidates/${id}`);
  const emp = await api(request, c, 'HRMGR', u.hr, 'get', `/hr/employees/${cand.employeeId}`);
  await h.act('HRMGR', u.hr2, emp.instanceId);
  return { candidate: id, employee: cand.employeeId };
}

/** Deployment and attendance of P188-P200: a second project (River Bridge, with its own project manager) and site, the plan of the first site, three employees deployed there and approved by
 * the project manager, a fourth sent and waiting, a crew with a supervisor and a member, a transfer of the supervisor to the bridge waiting for approval, a day and a night shift, and a policy draft. */
export async function hrDeploy(request, h) {
  const { c, u } = h;
  u.pm2 = `${u.pm}2`;
  const db = new DatabaseSync('data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 8000;');
  const one = (sql, ...a) => Number(db.prepare(sql).run(...a).lastInsertRowid);
  db.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, u.pm2, 'Prerna Manager', '["PM"]', `${u.pm2}@example.com`);
  const user = (name) => db.prepare('SELECT id FROM iam_users WHERE username = ?').get(name).id;
  const p2 = one("INSERT INTO org_projects (company_id, code, name, type, status, created_by, source_type) VALUES (?, 'P2', 'River Bridge', 'BRIDGE', 'ACTIVE', 'e2e', 'e2e')", c);
  const s2 = one("INSERT INTO org_sites (company_id, org_project_id, code, name, status, created_by, source_type) VALUES (?, ?, 'B1', 'Bridge Pier Yard', 'ACTIVE', 'e2e', 'e2e')", c, p2);
  db.prepare("UPDATE org_sites SET status = 'ACTIVE' WHERE id = ?").run(h.site); // the board and the roster show active sites
  for (const [p, name] of [[h.project, u.pm], [p2, u.pm2]]) db.prepare("INSERT INTO org_assignments (company_id, entity_type, entity_id, role, user_id, effective_from, applied, created_by, source_type) VALUES (?, 'PROJECT', ?, 'PROJECT_MANAGER', ?, '2026-01-01', 1, 'e2e', 'e2e')").run(c, p, user(name));
  db.close();
  const hr = (method, path, data) => api(request, c, 'HRMGR', u.hr, method, path, data);
  await hr('put', '/hr/site-plans', { siteId: h.site, designationId: h.desig, planned: 4, validFrom: '2026-01-01' });
  const people = [];
  for (let i = 0; i < 4; i += 1) people.push((await h.active({ locationType: 'SITE', projectId: h.project, siteId: h.site })).id);
  const deps = [];
  for (const [i, p] of people.entries()) {
    const d = await hr('post', '/hr/deployments', { personId: p, projectId: h.project, siteId: h.site, siteRole: i === 0 ? 'Foreman' : 'Site engineer', fromDate: dayIST(-3), isPrimary: true, submit: true });
    if (i < 3) await h.act('PM', u.pm, d.workflowInstanceId);
    deps.push(d.id);
  }
  const crew = await hr('post', '/hr/crews', { siteId: h.site, code: 'FIT-1', name: 'Fitters A', trade: 'Fitter', supervisorId: people[0] });
  await hr('post', `/hr/crews/${crew.id}/members`, { personType: 'EMPLOYEE', personId: people[1], fromDate: dayIST(-1) });
  const crew2 = await hr('post', '/hr/crews', { siteId: h.site, code: 'FIT-2', name: 'Fitters B', trade: 'Fitter' });
  const trf = await hr('post', '/hr/transfers', { employeeId: people[0], toProjectId: p2, toSiteId: s2, siteRole: 'Bridge foreman', relieveDate: dayIST(5), joinDate: dayIST(7), reason: 'The bridge needs a foreman for the pier work', travelRequired: true, submit: true });
  const gen = await hr('post', '/hr/att/shifts', { code: 'GEN', name: 'General day', startTime: '09:00', endTime: '18:00', breakMinutes: 60, graceMinutes: 10, halfDayHours: 4, fullDayHours: 8, otAfterHours: 9 });
  const night = await hr('post', '/hr/att/shifts', { code: 'NIGHT', name: 'Night', startTime: '21:00', endTime: '06:00', breakMinutes: 30, graceMinutes: 10, halfDayHours: 4, fullDayHours: 8 });
  const policy = await hr('post', '/hr/att/policies', { code: 'STD', name: 'Standard attendance', effectiveFrom: dayIST(1), rules: {}, submit: false });
  return { p2, s2, people, deps, crew: crew.id, crew2: crew2.id, transfer: trf.id, shifts: { gen: gen.id, night: night.id }, policy: policy.id };
}

/** Attendance of P201-P210: a company with HR managers (maker and checker), a site supervisor, a site engineer, a project manager, an auditor, payroll and two employees; a fenced site (200 m round the
 * gate), the two employees and the supervisor deployed there, a crew of three workers led by the supervisor, a day shift, an approved policy given to the whole company (Sunday off) and a draft of the next
 * one; last month's punches (a missing out punch on the 4th for Asha), today's punches (Asha inside the fence, Bhanu 700 m outside: an anomaly to review) and Asha's regularisation of the 4th, sent. */
export const ATT_LAT = 18.5204;
export const ATT_LNG = 73.8567;
export async function attSeed(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase();
  const u = Object.fromEntries(['hr', 'hr2', 'ws', 'se', 'pm', 'aud', 'pay', 'emp', 'emp2'].map((k) => [k, `${t}-${k}`]));
  const db = new DatabaseSync('data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 8000;');
  const users = {};
  for (const [k, roles, display] of [['hr', 'HRMGR', 'Hema HR'], ['hr2', 'HRMGR', 'Harsh HR'], ['ws', 'WSUP', 'Sunil Supervisor'], ['se', 'SE', 'Sanjay Engineer'], ['pm', 'PM', 'Pavan Manager'], ['aud', 'AUD', 'Asha Auditor'], ['pay', 'PAY', 'Pooja Payroll'], ['emp', 'EMP', 'Asha Kulkarni'], ['emp2', 'EMP', 'Bhanu Rao']]) {
    users[k] = Number(db.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, u[k], display, JSON.stringify([roles]), `${u[k]}@example.com`).lastInsertRowid);
  }
  const one = (q, ...a) => Number(db.prepare(q).run(...a).lastInsertRowid);
  const dept = one("INSERT INTO org_departments (company_id, code, name, created_by, source_type) VALUES (?, 'ENG', 'Engineering', 'e2e', 'e2e')", c);
  const des = one("INSERT INTO org_designations (company_id, code, name, grade, level, created_by, source_type) VALUES (?, 'SE', 'Site Engineer', 'G3', 3, 'e2e', 'e2e')", c);
  const p1 = one("INSERT INTO org_projects (company_id, code, name, type, status, created_by, source_type) VALUES (?, 'P1', 'Ring Road', 'ROAD', 'ACTIVE', 'e2e', 'e2e')", c);
  const s1 = one("INSERT INTO org_sites (company_id, org_project_id, code, name, status, latitude, longitude, geofence_type, geofence_radius_m, created_by, source_type) VALUES (?, ?, 'N1', 'Ring Road North', 'ACTIVE', ?, ?, 'CIRCLE', 200, 'e2e', 'e2e')", c, p1, ATT_LAT, ATT_LNG);
  db.prepare("INSERT INTO org_assignments (company_id, entity_type, entity_id, role, user_id, effective_from, applied, created_by, source_type) VALUES (?, 'PROJECT', ?, 'PROJECT_MANAGER', ?, '2026-01-01', 1, 'e2e', 'e2e')").run(c, p1, users.pm);
  let n = 0;
  const emp = (name, ecode, userId = null) => { n += 1; return one("INSERT INTO hr_employees (company_id, emp_code, first_name, full_name, name_key, gender, dob, mobile, department_id, designation_id, employment_type, doj, location_type, employment_status, record_status, user_id, grade, created_by, source_type) VALUES (?, ?, ?, ?, ?, 'MALE', '1990-01-01', ?, ?, ?, 'PERMANENT', '2026-01-01', 'SITE', 'ACTIVE', 'APPROVED', ?, 'G3', 'e2e', 'e2e')", c, ecode, name.split(' ')[0], name, `${t}${n}`, `93${String(c).padStart(4, '0')}${String(n).padStart(4, '0')}`, dept, des, userId); };
  const dep = (e) => one("INSERT INTO hr_deployments (company_id, doc_no, doc_date, person_type, person_id, dep_project_id, dep_site_id, from_date, is_primary, status, project_id, site_id, created_by, source_type) VALUES (?, ?, '2026-01-01', 'EMPLOYEE', ?, ?, ?, '2026-01-01', 1, 'APPROVED', ?, ?, 'e2e', 'e2e')", c, `DEP-${t}-${e}`, e, p1, s1, p1, s1);
  const T = t.toUpperCase();
  const people = { asha: emp('Asha Kulkarni', `${T}A`, users.emp), bhanu: emp('Bhanu Rao', `${T}B`, users.emp2), sup: emp('Sunil Patil', `${T}S`, users.ws) };
  for (const e of Object.values(people)) dep(e);
  const crew = one("INSERT INTO hr_crews (company_id, crew_site_id, code, name, trade, supervisor_id, project_id, site_id, created_by, source_type) VALUES (?, ?, 'C1', 'Crew One', 'Fitter', ?, ?, ?, 'e2e', 'e2e')", c, s1, people.sup, p1, s1);
  const workers = ['Chetan Iyer', 'Deepak Nair', 'Eshwar Rao'].map((nm, i) => { const w = emp(nm, `${T}K${i}`); dep(w); one("INSERT INTO hr_crew_members (company_id, crew_id, person_type, person_id, from_date, project_id, site_id, created_by, source_type) VALUES (?, ?, 'EMPLOYEE', ?, '2026-01-01', ?, ?, 'e2e', 'e2e')", c, crew, w, p1, s1); return w; });
  const shift = one("INSERT INTO att_shifts (company_id, code, name, start_minute, end_minute, break_minutes, grace_minutes, half_day_minutes, full_day_minutes, ot_after_minutes, status, created_by, source_type) VALUES (?, 'GEN', 'General', 540, 1080, 60, 15, 240, 480, 480, 'ACTIVE', 'e2e', 'e2e')", c);
  const rules = { late: { enabled: true, countPerHalfDay: 3 }, earlyGoing: { enabled: true, graceMinutes: 10, countPerHalfDay: 3 }, missingPunch: { mode: 'REGULARISE' }, compOff: { enabled: false, minMinutes: 240, expiryDays: 60 }, ot: { enabled: true, multiplier: 2, holidayMultiplier: null, maxPerDayMinutes: 120, maxPerWeekMinutes: 600, eligibleGrades: [], eligibleCategories: [] } };
  const policy = one("INSERT INTO att_policies (company_id, code, name, version_no, effective_from, rules_json, band, status, created_by, source_type) VALUES (?, 'PO', 'Site attendance', 1, '2026-01-01', ?, 'STANDARD', 'APPROVED', 'e2e', 'e2e')", c, JSON.stringify(rules));
  const assignment = one("INSERT INTO att_policy_assignments (company_id, scope_type, scope_id, policy_code, shift_id, weekly_off_json, effective_from, created_by, source_type) VALUES (?, 'COMPANY', 0, 'PO', ?, ?, '2026-01-01', 'e2e', 'e2e')", c, shift, JSON.stringify({ type: 'FIXED', days: [0] }));
  // last month's punches, at India time: Monday to Friday of the first week, Asha without an out punch on the 4th
  const iso = (date, hhmm) => new Date(Date.parse(`${date}T${hhmm}:00Z`) - 19_800_000).toISOString();
  const month = dayIST(-31).slice(0, 7);
  const days = ['02', '03', '04', '05', '06'].map((d) => `${month}-${d}`);
  let k = 0;
  const punch = (e, date, type, hhmm) => { k += 1; one("INSERT INTO att_punches (company_id, person_type, person_id, punch_site_id, punch_type, work_date, device_time, server_time, effective_time, method, recorded_by, client_uuid, result, project_id, site_id, created_by, source_type) VALUES (?, 'EMPLOYEE', ?, ?, ?, ?, ?, ?, ?, 'MOBILE', 'e2e', ?, 'ACCEPTED', ?, ?, 'e2e', 'e2e')", c, e, s1, type, date, iso(date, hhmm), iso(date, hhmm), iso(date, hhmm), `${String(c).padStart(8, '0')}-${String(e).padStart(4, '0')}-4000-8000-${String(k).padStart(12, '0')}`, p1, s1); };
  for (const d of days) for (const e of [people.asha, people.bhanu, people.sup]) { punch(e, d, 'IN', '09:05'); if (!(e === people.asha && d === days[2])) punch(e, d, 'OUT', '18:10'); }
  db.close();
  await seedApi(request, c, 'HRMGR', u.hr, 'post', '/att/recompute', { siteId: s1, from: `${month}-01`, to: days[4] });
  // today: Asha inside the fence, Bhanu 700 m north of it (refused, an outside-fence anomaly)
  const now = new Date().toISOString();
  const today = {
    asha: await seedApi(request, c, 'EMP', u.emp, 'post', '/att/punches', { siteId: s1, punchType: 'IN', deviceTime: now, lat: ATT_LAT, lng: ATT_LNG, accuracyM: 12, deviceId: `${t}-phone-a` }),
    bhanu: await seedApi(request, c, 'EMP', u.emp2, 'post', '/att/punches', { siteId: s1, punchType: 'IN', deviceTime: now, lat: ATT_LAT + 700 / 111_000, lng: ATT_LNG, accuracyM: 15, deviceId: `${t}-phone-b` }),
  };
  const reg = await seedApi(request, c, 'EMP', u.emp, 'post', '/hr/regularisations', { employeeId: people.asha, workDate: days[2], requestedOut: `${days[2]}T18:00`, reason: 'Forgot to punch out at the gate', submit: true });
  const draft = await seedApi(request, c, 'HRMGR', u.hr, 'post', '/hr/att/policies', { code: 'PO2', name: 'Site attendance (winter)', effectiveFrom: dayIST(10), rules: {}, submit: false });
  return { c, u, users, dept, des, p1, s1, people, crew, workers, shift, policy, assignment, month, days, today, reg: reg.id, draft: draft.id, code: (x) => `${T}${x}` };
}

/** The next day from `n` days ahead (India time) that is not a Sunday (the weekly off of the seeded policy). */
export const workday = (n) => { for (let k = n; ; k += 1) { const d = dayIST(k); if (new Date(`${d}T00:00:00Z`).getUTCDay() !== 0) return d; } };
/** Leave and the attendance approvals of P211-P220: the attendance company above, with Asha and Bhanu reporting to the supervisor (Sunil) and working at the site, joined a year before last; the
 * accrual run for last year and this year; Bhanu's casual leave next week waiting for the supervisor; Asha's draft and her casual leave the week after, sent; Asha's overtime claim of last month, sent
 * (with her regularisation of the 4th, the supervisor has two attendance approvals). */
export async function lvSeed(request, code) {
  const g = await attSeed(request, code);
  const { c, u, people } = g;
  const year = Number(dayIST(0).slice(0, 4));
  const db = new DatabaseSync('data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 8000;');
  for (const e of [people.asha, people.bhanu]) db.prepare("UPDATE hr_employees SET manager_id = ?, site_id = ?, project_id = ?, doj = ? WHERE id = ?").run(people.sup, g.s1, g.p1, `${year - 2}-01-01`, e);
  db.prepare('UPDATE hr_employees SET site_id = ?, project_id = ? WHERE id = ?').run(g.s1, g.p1, people.sup);
  db.close();
  const hr = (method, path, data) => api(request, c, 'HRMGR', u.hr, method, path, data);
  await hr('post', '/hr/leave/accrual/run', { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` });
  await hr('post', '/hr/leave/accrual/run', { from: `${year}-01-01`, to: `${year}-12-31` });
  const types = await hr('get', '/hr/leave/types');
  const cl = types.find((x) => x.code === 'CL');
  // My Leave opens on the current accrual year. In December use earlier
  // weeks so both pending applications and the draft stay in that year.
  let offset = 7;
  while (workday(offset + 14).slice(0, 4) !== String(year)) offset -= 7;
  const next = workday(offset);
  const later = workday(offset + 7);
  const later2 = workday(offset + 14);
  const bhanuLeave = await api(request, c, 'EMP', u.emp2, 'post', '/hr/applications', { employeeId: people.bhanu, leaveTypeId: cl.id, fromDate: next, toDate: next, halfDay: 'NONE', reason: 'Visiting the bank', submit: true });
  const ashaDraft = await api(request, c, 'EMP', u.emp, 'post', '/hr/applications', { employeeId: people.asha, leaveTypeId: cl.id, fromDate: later2, toDate: later2, halfDay: 'NONE', reason: 'Family function', submit: false });
  const ashaLeave = await api(request, c, 'EMP', u.emp, 'post', '/hr/applications', { employeeId: people.asha, leaveTypeId: cl.id, fromDate: later, toDate: later, halfDay: 'NONE', reason: 'School admission of my son', submit: true });
  const ot = await api(request, c, 'EMP', u.emp, 'post', '/hr/overtime-requests', { employeeId: people.asha, workDate: g.days[0], otType: 'POST', minutes: 90, reason: 'Concrete pour ran late', submit: true });
  return { ...g, year, types, cl: cl.id, next, later, later2, bhanuLeave: bhanuLeave.id, ashaDraft: ashaDraft.id, ashaLeave: ashaLeave.id, ot: ot.id };
}

/** Contract labour and self-service of P221-P230: the leave company above with a subcontractor coordinator, a safety engineer and a commercial manager; two labour contractors in the partner master
 * (Shiv Labour Supply with a licence for 25 workers valid 200 days, Ganga Manpower with one ending in 8 days); three workers registered by the coordinator and approved by the supervisor and the HR manager
 * (two of Shiv, one of Ganga; the first cleared for work), a fourth sent and waiting for the supervisor, a fifth a draft; the minimum wage of Bihar for skilled work (420 a day) approved; and Asha's request
 * to change her mobile number, waiting for HR. */
export async function labSeed(request, code) {
  const g = await lvSeed(request, code);
  const { c, u } = g;
  const t = code.toLowerCase();
  Object.assign(u, { sub: `${t}-sub`, hse: `${t}-hse`, com: `${t}-com` });
  const db = new DatabaseSync('data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 8000;');
  for (const [k, roles, display] of [['sub', 'SUBCO', 'Suresh Coordinator'], ['hse', 'HSEE', 'Harish Safety'], ['com', 'COMMGR', 'Kavita Commercial']]) db.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, u[k], display, JSON.stringify([roles]), `${u[k]}@example.com`);
  const one = (q, ...a) => Number(db.prepare(q).run(...a).lastInsertRowid);
  const partner = (pc, name) => { const k = one("INSERT INTO mdm_partners (company_id, code, legal_name, name_key, constitution, partner_status, steward_role, created_by, source_type) VALUES (?, ?, ?, ?, 'PROPRIETORSHIP', 'ACTIVE', 'COMMGR', 'e2e', 'e2e')", c, pc, name, name.toLowerCase()); one("INSERT INTO mdm_partner_roles (company_id, partner_id, partner_role, created_by, source_type) VALUES (?, ?, 'LABOUR_CONTRACTOR', 'e2e', 'e2e')", c, k); return k; };
  const k1 = partner('LC1', 'Shiv Labour Supply');
  const k2 = partner('LC2', 'Ganga Manpower');
  db.close();
  const hr = (method, path, data) => api(request, c, 'HRMGR', u.hr, method, path, data);
  await hr('put', `/hr/labour/contractors/${k1}/compliance`, { clraLicenceNo: 'CLRA/2026/77', licenceValidUntil: dayIST(200), maxWorkers: 25, pfCode: 'MHPUN0012345', version: 0 });
  await hr('put', `/hr/labour/contractors/${k2}/compliance`, { clraLicenceNo: 'CLRA/2026/91', licenceValidUntil: dayIST(8), maxWorkers: 10, version: 0 });
  const act = async (roles, user, instanceId) => {
    const task = (await api(request, c, roles, user, 'get', '/workflow/tasks?mine=assigned')).rows.find((x) => x.instance.id === instanceId);
    await api(request, c, roles, user, 'post', `/workflow/tasks/${task.id}/act`, { action: 'approve', comment: 'checked the ID and the details' });
  };
  const year = Number(dayIST(0).slice(0, 4));
  let n = 0;
  /** A synthetic ID number that passes the checksum (12 digits, not starting with 0 or 1). */
  const aadhaar = (k) => { const base = `4${String(c).padStart(5, '0').slice(-5)}${String(k).padStart(5, '0')}`; for (let d = 0; d < 10; d += 1) if (verhoeffValid(`${base}${d}`)) return `${base}${d}`; return null; };
  const worker = async (name, contractorId, over = {}, submit = true) => {
    n += 1;
    return api(request, c, 'SUBCO', u.sub, 'post', '/hr/workers', { name, aadhaar: aadhaar(n), dob: `${year - 25 - n}-03-1${n}`, gender: 'MALE', mobile: `98000${String(c).padStart(3, '0').slice(-3)}${String(n).padStart(2, '0')}`, homeState: 'Bihar', tradeCode: 'MASON', skillCategory: 'SKILLED', contractorId, ...over, submit });
  };
  const approved = async (name, contractorId, over) => {
    const w = await worker(name, contractorId, over);
    const full = await hr('get', `/hr/workers/${w.id}`);
    await act('WSUP', u.ws, full.workflowInstanceId);
    await act('HRMGR', u.hr, full.workflowInstanceId);
    return w.id;
  };
  const workers = {
    ramesh: await approved('Ramesh Yadav', k1),
    sita: await approved('Sita Devi', k1, { gender: 'FEMALE', tradeCode: 'HELPER', skillCategory: 'UNSKILLED' }),
    mukesh: await approved('Mukesh Kumar', k2, { tradeCode: 'CARPENTER', homeState: 'Uttar Pradesh' }),
  };
  workers.waiting = (await worker('Arjun Paswan', k1, { tradeCode: 'HELPER', skillCategory: 'UNSKILLED' })).id;
  workers.draft = (await worker('Bablu Mandal', k2, {}, false)).id;
  await hr('put', `/hr/workers/${workers.ramesh}/clearance`, { inductionStatus: 'CLEARED', inductionDate: dayIST(-2), medicalStatus: 'FIT', medicalValidUntil: dayIST(180) });
  const min = await hr('post', '/hr/labour/wage-rates', { kind: 'MINIMUM', skillCategory: 'SKILLED', stateCode: 'Bihar', payBasis: 'DAILY', rate: 420, minWageRef: 'Notification 12/2026', effectiveFrom: `${year}-01-01`, submit: true });
  await act('HRMGR', u.hr2, (await hr('get', `/hr/labour/wage-rates/${min.id}`)).workflowInstanceId);
  const profile = await api(request, c, 'EMP', u.emp, 'post', '/hr/employees/me/changes', { type: 'PROFILE', changes: { mobile: '9812345670' }, reason: 'I changed my phone number' });
  return { ...g, k1, k2, workers, ids: { ramesh: aadhaar(1) }, minWage: min.id, profile: profile?.id ?? null };
}

/** Letters, team, training and performance of P231-P240: the leave company above (Asha and Bhanu report to the supervisor Sunil) with a safety engineer; letters: Asha's employment certificate
 * sent and approved by the HR manager (waiting to be issued), her salary certificate a draft, Bhanu's no-objection certificate waiting; training: the certificate type WAHT (12 months), the mandatory
 * course WAH that gives it (pass mark 60) and an external course, the skills Shuttering and Welding; a session of WAH open in two days with Asha and Bhanu nominated, a draft session in four days;
 * Asha's WAHT verified, Bhanu's expired crane licence; the supervisor's level 3 for Asha in Shuttering; performance: the KPI Tasks on time (made by one HR manager, activated by the other), an open
 * cycle, two tasks of Asha last month (one on time, one late) and the KPIs computed. */
export async function trnSeed(request, code) {
  const g = await lvSeed(request, code);
  const { c, u, people } = g;
  const t = code.toLowerCase();
  u.hse = `${t}-hse`;
  const db = new DatabaseSync('data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 8000;');
  db.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, u.hse, 'Harish Safety', JSON.stringify(['HSEE']), `${u.hse}@example.com`);
  const prev = (() => { const d = new Date(Date.now() + 19_800_000); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); })();
  const task = (no, due, done) => {
    const id = Number(db.prepare("INSERT INTO tsk_tasks (company_id, task_no, title, status, due_date, completed_at, assigner, created_by, source_type) VALUES (?, ?, ?, 'DONE', ?, ?, 'e2e', 'e2e', 'e2e')").run(c, `${t}-${no}`, `Task ${no}`, due, done).lastInsertRowid);
    db.prepare("INSERT INTO tsk_assignees (company_id, task_id, user_ref, role, created_by, source_type) VALUES (?, ?, ?, 'ASSIGNEE', 'e2e', 'e2e')").run(c, id, u.emp);
  };
  task('A', `${prev}-05`, `${prev}-04T10:00:00Z`); task('B', `${prev}-12`, `${prev}-14T10:00:00Z`);
  db.close();
  const hr = (method, path, data) => api(request, c, 'HRMGR', u.hr, method, path, data);
  const act = async (roles, user, instanceId) => {
    const tk = (await api(request, c, roles, user, 'get', '/workflow/tasks?mine=assigned')).rows.find((x) => x.instance.id === instanceId);
    await api(request, c, roles, user, 'post', `/workflow/tasks/${tk.id}/act`, { action: 'approve', comment: 'checked the request' });
  };
  // letters
  const letter = (user, b) => api(request, c, 'EMP', user, 'post', '/hr/ess/letters', b);
  const ashaLetter = await letter(u.emp, { letterType: 'EMPLOYMENT', purpose: 'Home loan application', addressedTo: 'The Manager, State Bank of India', submit: true });
  await act('HRMGR', u.hr, ashaLetter.workflowInstanceId);
  const ashaDraftLetter = await letter(u.emp, { letterType: 'SALARY', purpose: 'Rental agreement for a flat', submit: false });
  const bhanuLetter = await letter(u.emp2, { letterType: 'NOC', purpose: 'Passport application', submit: true });
  // training set-up
  await hr('put', '/hr/training/cert-types', { code: 'WAHT', name: 'Working at height ticket', validityMonths: 12, alertDays: 30, requiredFor: {}, mandatory: true });
  await hr('put', '/hr/training/cert-types', { code: 'OPLIC', name: 'Crane operator licence', validityMonths: 24, alertDays: 30, requiredFor: {}, mandatory: true });
  await hr('put', '/hr/training/courses', { code: 'WAH', title: 'Working at height', titleHi: null, category: 'SAFETY', mode: 'INTERNAL', mandatoryFor: { all: true }, validityMonths: 12, passScore: 60, certTypeCode: 'WAHT' });
  await hr('put', '/hr/training/courses', { code: 'FA', title: 'First aid (external)', titleHi: null, category: 'SAFETY', mode: 'EXTERNAL', mandatoryFor: {}, validityMonths: 24, passScore: null, certTypeCode: null });
  await hr('put', '/hr/training/skill-defs', { code: 'SHUTTER', name: 'Shuttering', trade: 'Carpentry' });
  await hr('put', '/hr/training/skill-defs', { code: 'WELD', name: 'Welding', trade: 'Fabrication' });
  const courses = await hr('get', '/hr/training/courses');
  const wah = courses.find((x) => x.code === 'WAH');
  const day = workday(2); const later = workday(4);
  const session = await hr('post', '/hr/sessions', { courseId: wah.id, startAt: `${day}T10:00`, endAt: `${day}T13:00`, trainer: 'Ravi Trainer', venue: 'Site hall', capacity: 10, cost: 0, projectId: null, siteId: null, submit: true });
  await hr('post', `/hr/sessions/${session.id}/nominations`, { people: [{ personType: 'EMPLOYEE', personId: people.asha }, { personType: 'EMPLOYEE', personId: people.bhanu }] });
  const draftSession = await hr('post', '/hr/sessions', { courseId: wah.id, startAt: `${later}T14:00`, endAt: `${later}T16:00`, trainer: 'Ravi Trainer', venue: 'Store yard', capacity: 6, cost: 0, projectId: null, siteId: null, submit: false });
  const ashaCert = await api(request, c, 'HSEE', u.hse, 'post', '/hr/training/certs', { personType: 'EMPLOYEE', personId: people.asha, certType: 'WAHT', number: 'WAH-101', issuer: 'Site safety cell', validFrom: dayIST(-30), validUntil: dayIST(335), fileId: null });
  await hr('post', `/hr/training/certs/${ashaCert.id}/verify`, {});
  const bhanuCert = await hr('post', '/hr/training/certs', { personType: 'EMPLOYEE', personId: people.bhanu, certType: 'OPLIC', number: 'LIC-77', issuer: 'RTO', validFrom: '2020-01-01', validUntil: '2024-01-01', fileId: null });
  await api(request, c, 'WSUP', u.ws, 'post', '/hr/training/skills/assess', { personType: 'EMPLOYEE', personId: people.asha, skillCode: 'SHUTTER', level: 3 });
  // performance
  const nextYear = Number(dayIST(0).slice(0, 4)) + 1;
  const kpi = await hr('put', '/hr/performance/kpis', { code: 'TASKS', name: 'Tasks on time', nameHi: null, formulaRef: 'TASK_ONTIME_PCT', direction: 'HIGHER', target: 80, weight: 60, appliesTo: { all: true }, effectiveFrom: `${prev}-01`, effectiveTo: null });
  await api(request, c, 'HRMGR', u.hr2, 'post', `/hr/performance/kpis/${kpi.id}/activate`, {});
  const cycle = await hr('put', '/hr/performance/cycles', { code: 'FY', name: 'Appraisal cycle', kind: 'ANNUAL', startDate: `${prev}-01`, endDate: `${nextYear}-03-31`, selfDue: null, seniorFromLevel: 5 });
  await hr('post', `/hr/performance/cycles/${cycle.id}/open`, {});
  await hr('post', '/hr/performance/compute', { month: prev });
  return { ...g, prev, day, later, letters: { asha: ashaLetter.id, ashaNo: ashaLetter.docNo, draft: ashaDraftLetter.id, bhanu: bhanuLetter.id }, wah: wah.id, session: session.id, sessionNo: session.docNo, draftSession: draftSession.id, draftNo: draftSession.docNo, certs: { asha: ashaCert.id, bhanu: bhanuCert.id }, kpi: kpi.id, cycle: cycle.id };
}

/** Performance and expenses of P241-P250: the training company above with goals, reviews, feedback, claims, advances and travel. Goals: Asha's "Finish the north wall formwork" (40%) sent to the
 * supervisor and her draft "Safety walk every week" (20%); the reviews of the cycle made by HR, Asha's self-review sent (waiting for the supervisor), Bhanu's at the self-review; the supervisor's
 * recognition of Asha; expenses: Asha's claim for a site visit (a lodging bill of 480 and food of 350) sent, her draft claim (local conveyance 180), her salary advance of 12 000 in four instalments sent,
 * and her train trip to Nagpur in five days sent, with a draft trip of Bhanu. */
export async function perfSeed(request, code) {
  const g = await trnSeed(request, code);
  const { c, u, people } = g;
  const hr = (method, path, data) => api(request, c, 'HRMGR', u.hr, method, path, data);
  const asha = (method, path, data) => api(request, c, 'EMP', u.emp, method, path, data);
  const goalSent = await asha('post', '/hr/performance/goals', { cycleId: g.cycle, title: 'Finish the north wall formwork', measure: 'Wall poured', target: 'By the end of the quarter', weight: 40 });
  await asha('post', `/hr/performance/goals/${goalSent.id}/propose`, {});
  const goalDraft = await asha('post', '/hr/performance/goals', { cycleId: g.cycle, title: 'Safety walk every week', measure: 'Walks recorded', target: '12 walks', weight: 20 });
  const launched = await hr('post', '/hr/reviews/launch', { cycleId: g.cycle });
  const list = await hr('get', '/hr/reviews?page=1&pageSize=100');
  const reviewOf = (name) => list.find((r) => r.employee === name) ?? null;
  const ashaReview = reviewOf('Asha Kulkarni'); const bhanuReview = reviewOf('Bhanu Rao');
  await asha('post', `/hr/reviews/${ashaReview.id}/self`, { rating: 4, comments: 'Finished the formwork of two blocks ahead of time' });
  await api(request, c, 'WSUP', u.ws, 'post', '/hr/performance/feedback', { employeeId: people.asha, kind: 'RECOGNITION', body: 'Kept the pour on time in the rain', shared: true, meetingDate: null });
  const line = (category, date, description, amount, more = {}) => ({ category, date, description, amount, gst: 0, vendorName: null, vendorGstin: null, invoiceNo: null, fileId: null, costCodeId: null, projectId: null, km: null, days: null, justification: null, ...more });
  const claimSent = await asha('post', '/hr/claims', { periodFrom: dayIST(-6), periodTo: dayIST(-4), purpose: 'Site visit to the batching plant', cityTier: 'T2', travelRequestId: null, advanceId: null, lines: [line('LODGING', dayIST(-5), 'Hotel near the plant', 480, { vendorName: 'Hotel Sai', invoiceNo: 'HS-41' }), line('FOOD', dayIST(-5), 'Meals', 350)], submit: true });
  const claimDraft = await asha('post', '/hr/claims', { periodFrom: dayIST(-2), periodTo: dayIST(-2), purpose: 'Auto to the site office', cityTier: 'T2', travelRequestId: null, advanceId: null, lines: [line('LOCAL_CONVEYANCE', dayIST(-2), 'Auto fare', 180)], submit: false });
  const advance = await asha('post', '/hr/advances', { type: 'SALARY', amount: 12000, purpose: 'School fees of my son', instalments: 4, travelRequestId: null, submit: true });
  const trip = await asha('post', '/hr/travel-requests', { purpose: 'Vendor inspection of the steel yard', fromPlace: 'Pune', toPlace: 'Nagpur', startDate: dayIST(5), endDate: dayIST(7), mode: 'TRAIN', estCost: 6500, advance: 3000, projectId: g.p1, submit: true });
  const bhanuTrip = await api(request, c, 'EMP', u.emp2, 'post', '/hr/travel-requests', { purpose: 'Training at the head office', fromPlace: 'Pune', toPlace: 'Mumbai', startDate: dayIST(10), endDate: dayIST(11), mode: 'BUS', estCost: 1200, advance: 0, projectId: null, submit: false });
  return { ...g, goals: { sent: goalSent.id, draft: goalDraft.id }, reviews: { made: launched.made, asha: ashaReview.id, ashaNo: ashaReview.docNo, bhanu: bhanuReview?.id ?? null }, claims: { sent: claimSent.id, sentNo: claimSent.docNo, draft: claimDraft.id }, advance: advance.id, advanceNo: advance.docNo, trips: { asha: trip.id, ashaNo: trip.docNo, bhanu: bhanuTrip.id } };
}

/** Approvals, analysis, policies, exit and grievances of P251-P260: the performance company above with an accounts manager, a CFO and IT. Expenses: Bhanu's claim (food 600) approved through
 * its chain (lunch 400 and dinner 200 on the project; waiting to be passed for payment, counted in the analysis); Asha's claim, advance and trip waiting for the supervisor; an active lodging policy for G3 (limit 3 000, made by accounts,
 * activated by the CFO) and a draft per diem. Exit: Bhanu's resignation submitted a month ago, accepted by the supervisor and HR (approved, with the clearances of each department). Grievances:
 * Asha's grievance about wages sent, and her draft. */
export async function exitSeed(request, code) {
  const g = await perfSeed(request, code);
  const { c, u } = g;
  const t = code.toLowerCase();
  Object.assign(u, { acc: `${t}-acc`, cfo: `${t}-cfo`, it: `${t}-it` });
  const db = new DatabaseSync('data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 8000;');
  for (const [k, role, name] of [['acc', 'ACCMGR', 'Anil Accounts'], ['cfo', 'CFO', 'Chitra CFO'], ['it', 'ITADM', 'Irfan IT']]) db.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, u[k], name, JSON.stringify([role]), `${u[k]}@example.com`);
  db.close();
  /** Approves every step of a workflow instance whose task waits for one of the given people. */
  const through = async (instanceId, people) => {
    for (let step = 0; step < 6; step += 1) {
      let acted = false;
      for (const [roles, user] of people) {
        const tk = (await api(request, c, roles, user, 'get', '/workflow/tasks?mine=assigned')).rows.find((x) => x.instance.id === instanceId);
        if (tk) { await api(request, c, roles, user, 'post', `/workflow/tasks/${tk.id}/act`, { action: 'approve', comment: 'checked it' }); acted = true; break; }
      }
      if (!acted) return;
    }
  };
  const chain = [['WSUP', u.ws], ['HRMGR', u.hr], ['ACCMGR', u.acc], ['CFO', u.cfo]];
  // policies: lodging for G3 active, a per diem draft
  const lodging = await api(request, c, 'ACCMGR', u.acc, 'put', '/hr/expenses/policies', { grade: 'G3', category: 'LODGING', cityTier: '*', limit: 3000, receiptAbove: 500, effectiveFrom: '2026-01-01' });
  await api(request, c, 'CFO', u.cfo, 'post', `/hr/expenses/policies/${lodging.id}/activate`, {});
  const perDiem = await api(request, c, 'ACCMGR', u.acc, 'put', '/hr/expenses/policies', { grade: 'G3', category: 'PER_DIEM', cityTier: '*', perDiem: 450, effectiveFrom: '2026-01-01' });
  // Bhanu's claim through its chain
  const food = (description, amount) => ({ category: 'FOOD', date: dayIST(-9), description, amount, gst: 0, vendorName: null, vendorGstin: null, invoiceNo: null, fileId: null, costCodeId: null, projectId: g.p1, km: null, days: null, justification: null });
  const bhanuClaim = await api(request, c, 'EMP', u.emp2, 'post', '/hr/claims', { periodFrom: dayIST(-9), periodTo: dayIST(-9), purpose: 'Meals at the client meeting', cityTier: 'T2', travelRequestId: null, advanceId: null, lines: [food('Lunch', 400), food('Dinner', 200)], submit: true });
  await through((await api(request, c, 'EMP', u.emp2, 'get', `/hr/claims/${bhanuClaim.id}`)).workflowInstanceId, chain);
  // Bhanu's resignation, accepted
  const sep = await api(request, c, 'EMP', u.emp2, 'post', '/hr/separations', { type: 'RESIGNATION', reasonCode: 'PERSONAL', reason: 'Moving back to my home town', submittedOn: dayIST(-30), requestedLwd: null, earlyMode: 'NONE', submit: true });
  await through((await api(request, c, 'EMP', u.emp2, 'get', `/hr/separations/${sep.id}`)).workflowInstanceId, chain);
  // grievances
  const grv = await api(request, c, 'EMP', u.emp, 'post', '/hr/grievances', { category: 'WAGES', subject: 'Overtime of last month not paid', description: 'The overtime of the pour on the 2nd was approved but is missing from the payslip.', anonymous: false, complainantType: 'EMPLOYEE', submit: true });
  const grvDraft = await api(request, c, 'EMP', u.emp, 'post', '/hr/grievances', { category: 'ACCOMMODATION', subject: 'Fan in the site office', description: 'The fan in the site office has not worked for a week.', anonymous: false, complainantType: 'EMPLOYEE', submit: false });
  return { ...g, policies: { lodging: lodging.id, perDiem: perDiem.id }, bhanuClaim: bhanuClaim.id, bhanuClaimNo: bhanuClaim.docNo, sep: sep.id, sepNo: sep.docNo, grv: grv.id, grvNo: grv.docNo, grvDraft: grvDraft.id };
}

/** Disciplinary cases of P261-P262: the attendance company above; HR opened a case about Asha (a show-cause issued, to answer within three days) and one about Bhanu (open). */
export async function dscSeed(request, code) {
  const g = await attSeed(request, code);
  const { c, u, people } = g;
  const open = (employeeId, category, severity, incident) => seedApi(request, c, 'HRMGR', u.hr, 'post', '/hr/disciplinary', { employeeId, incidentDate: dayIST(-4), category, severity, incident });
  const asha = await open(people.asha, 'SAFETY_BREACH', 'MAJOR', 'Allowed work at height without harnesses on block C.');
  await seedApi(request, c, 'HRMGR', u.hr, 'post', `/hr/disciplinary/${asha.id}/step`, { stage: 'SHOW_CAUSE', text: 'Explain why the permit to work was not followed.', dueDate: dayIST(3), version: asha.rowVersion });
  const bhanu = await open(people.bhanu, 'ATTENDANCE', 'MINOR', 'Absent without leave on three days of the last fortnight.');
  return { ...g, cases: { asha: asha.id, ashaNo: asha.docNo, bhanu: bhanu.id, bhanuNo: bhanu.docNo } };
}
