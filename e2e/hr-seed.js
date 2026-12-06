import { DatabaseSync } from 'node:sqlite';
import { api, company } from './cls-page-helpers.js';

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
