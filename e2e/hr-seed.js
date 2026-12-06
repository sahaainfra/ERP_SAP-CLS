import { DatabaseSync } from 'node:sqlite';
import { api, company } from './cls-page-helpers.js';

// Synthetic HR data for the CLS checks of P173 (HR Overview), P174 (Workforce Dashboard) and P175 (Programme Gates): a company with HR managers (maker and checker), payroll, a project manager, a site
// engineer, a director, an auditor, an IT administrator (gate reviewer) and an employee; two departments, a project with a site; employees entered by one HR manager and approved by the other.
const NAMES = [['Rakesh', 'Kulkarni'], ['Imran', 'Shaikh'], ['Venkat', 'Rao'], ['Gurpreet', 'Singh'], ['Anil', 'Deshmukh'], ['Joseph', 'Mathew'], ['Suresh', 'Iyer'], ['Mohan', 'Das']];
export async function hrCompany(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase();
  const u = { hr: `${t}-hr`, hr2: `${t}-hr2`, pay: `${t}-pay`, pm: `${t}-pm`, se: `${t}-se`, dir: `${t}-dir`, aud: `${t}-aud`, it: `${t}-it`, emp: `${t}-emp` };
  const db = new DatabaseSync('data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 8000;');
  for (const [name, roles, display] of [[u.hr, ['HRMGR'], 'Hema HR'], [u.hr2, ['HRMGR'], 'Harsh HR'], [u.pay, ['PAY'], 'Pooja Payroll'], [u.pm, ['PM'], 'Pavan Manager'], [u.se, ['SE'], 'Sanjay Engineer'], [u.dir, ['DIR'], 'Dina Director'], [u.aud, ['AUD'], 'Asha Auditor'], [u.it, ['ITADM'], 'Ira IT'], [u.emp, ['EMP'], 'Esha Employee']]) {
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
