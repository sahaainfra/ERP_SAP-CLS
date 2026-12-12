// Parts 24.03 and 24.04 (briefs P691–P695): the synthetic world of labour wages, contractor wage verification and statutory compliance.
import { expect } from '@playwright/test';
import { H, api, company, db, fill, iso } from './hse-helpers.js';
import { lastMonth } from './fa-fixture.js';

// The synthetic world of P691–P695, one company with a Telangana project and its site:
//  - minimum wages for skilled and unskilled work in Telangana and the departmental gang's contract rate for masons;
//  - the departmental gang (two workers: a mason and a helper) punching Monday to Wednesday of the last three weeks; the week three weeks back is
//    computed, sent by the site engineer, approved by the site accountant, the project manager and the HR manager, and the mason paid in cash;
//    the week two weeks back is computed and in draft; last week has no run yet (the page's default);
//  - the contractor Shree Labour (two workers) who attended three days last month: its wage sheet leaves one worker out and pays the other short,
//    sent for verification by the subcontractor coordinator (blocking variances); the contractor Ganga Labour (one worker) whose sheet matches its
//    attendance, sent for verification (nothing blocking); the departmental gang's wage check of last month, being compiled;
//  - Ravi Kumar and Sita Devi with PF, ESI and Telangana PT, and last month's payroll approved and locked (the statutory calendar's source);
//    the ECR of last month prepared and its file generated.
// The users, workers, punches, rates and the locked payroll are rows put in the database; the rest goes through the API.
export const WAGE_ROLES = ['PAY', 'SE', 'SACC', 'PM', 'HRMGR', 'SUBCO', 'CFO', 'ACCMGR', 'DIR', 'AUD', 'EMP'];
const monday = (weeksBack) => { const d = new Date(`${iso(0)}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) - 7 * weeksBack); return d.toISOString().slice(0, 10); };
const plus = (date, n) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/** @returns {Promise<any>} */
export async function wageWorld(request, tag) {
  const T = tag.toUpperCase(); const low = tag.toLowerCase(); const c = await company(request, T); const u = (r) => `${low}-${r.toLowerCase()}`;
  const as = (role, method, path, body) => api(request, c, role, u(role), method, path, body);
  const last = lastMonth(); const weeks = [monday(3), monday(2), monday(1)]; const ids = { weeks };
  const d = db();
  try {
    for (const r of WAGE_ROLES) fill(d, 'iam_users', { company_id: c, username: u(r), display_name: u(r), roles_json: JSON.stringify([r]), email: `${u(r)}@example.com`, status: 'ACTIVE', is_active: 1 });
    const br = fill(d, 'org_branches', { company_id: c, code: `${T}B`, name: 'Telangana', state_code: 'TS', kind: 'BRANCH', status: 'ACTIVE' });
    ids.project = fill(d, 'org_projects', { company_id: c, code: `${T}P`, name: `${T} Tower`, type: 'BUILDING', status: 'ACTIVE', branch_id: br });
    ids.site = fill(d, 'org_sites', { company_id: c, org_project_id: ids.project, code: `${T}S`, name: `${T} Site`, status: 'ACTIVE', site_type: 'SITE', geofence_type: 'NONE', timezone: 'Asia/Kolkata' });
    const partner = (name, k) => fill(d, 'mdm_partners', { company_id: c, code: `${T}-${k}`, legal_name: name, trade_name: name, constitution: 'PRIVATE_LIMITED', partner_status: 'ACTIVE', steward_role: 'PROCMGR', created_by: 'e2e' });
    ids.dept = partner(`${T} Departmental Gang`, 'D'); ids.sub = partner(`${T} Shree Labour`, 'S'); ids.ganga = partner(`${T} Ganga Labour`, 'G');
    const rate = (o) => fill(d, 'lab_wage_rates', { company_id: c, doc_date: '2026-04-01', status: 'APPROVED', state_code: 'TS', pay_basis: 'DAILY', effective_from: '2026-04-01', ...o });
    rate({ kind: 'MINIMUM', skill_category: 'SKILLED', rate_minor: 70000 }); rate({ kind: 'MINIMUM', skill_category: 'UNSKILLED', rate_minor: 50000 }); rate({ kind: 'CONTRACT', contractor_id: ids.dept, skill_category: 'SKILLED', trade_code: 'MASON', rate_minor: 80000 });
    const worker = (wc, contractor, o = {}) => { const id = fill(d, 'lab_workers', { company_id: c, doc_date: '2026-04-01', status: 'APPROVED', worker_code: wc, name: `Worker ${wc}`, dob: '1990-01-01', gender: 'MALE', home_state: 'TS', trade_code: 'MASON', skill_category: 'SKILLED', contractor_id: contractor, worker_status: 'ACTIVE', ...o }); d.prepare('UPDATE lab_workers SET root_id = id WHERE id = ?').run(id); return id; };
    const punch = (w, date, type, hhmm) => fill(d, 'att_punches', { company_id: c, person_type: 'WORKER', person_id: w, punch_site_id: ids.site, punch_type: type, work_date: date, device_time: `${date}T${hhmm}:00+05:30`, server_time: `${date}T${hhmm}:00+05:30`, effective_time: `${date}T${hhmm}:00+05:30`, method: 'MOBILE', recorded_by: 'e2e', client_uuid: `${T}${w}${date}${type}`, result: 'ACCEPTED', project_id: ids.project, site_id: ids.site });
    const day = (w, date) => { punch(w, date, 'IN', '08:00'); punch(w, date, 'OUT', '17:00'); };
    const w1 = worker(`${T}W1`, ids.dept, { uan: '100200300400' }); const w2 = worker(`${T}W2`, ids.dept, { trade_code: 'HELPER', skill_category: 'UNSKILLED' }); ids.w1 = `${T}W1`; ids.w2 = `${T}W2`;
    for (const m of weeks) for (let k = 0; k < 3; k += 1) { day(w1, plus(m, k)); day(w2, plus(m, k)); }
    const s1 = worker(`${T}S1`, ids.sub); const s2 = worker(`${T}S2`, ids.sub); const g1 = worker(`${T}G1`, ids.ganga); ids.s1 = `${T}S1`; ids.g1 = `${T}G1`;
    for (const k of ['05', '06', '07']) { day(s1, `${last}-${k}`); day(s2, `${last}-${k}`); day(g1, `${last}-${k}`); }
    // the payroll of last month, approved and locked, with its lines: the source of the ECR, ESI and PT of the statutory calendar
    const e1 = fill(d, 'hr_employees', { company_id: c, emp_code: `${T}1`, first_name: 'Ravi', full_name: 'Ravi Kumar', gender: 'MALE', dob: '1990-01-01', mobile: '9000000001', employment_type: 'PERMANENT', doj: '2020-01-01', record_status: 'APPROVED', employment_status: 'ACTIVE' });
    const e2 = fill(d, 'hr_employees', { company_id: c, emp_code: `${T}2`, first_name: 'Sita', full_name: 'Sita Devi', gender: 'FEMALE', dob: '1992-01-01', mobile: '9000000002', employment_type: 'PERMANENT', doj: '2021-04-01', record_status: 'APPROVED', employment_status: 'ACTIVE' });
    ids.emps = [e1, e2];
    fill(d, 'hr_employee_statutory', { company_id: c, employee_id: e1, pf_applicable: 1, esi_applicable: 0, pt_state: 'TS', uan: '100200300400', pan_last4: '1234' });
    fill(d, 'hr_employee_statutory', { company_id: c, employee_id: e2, pf_applicable: 1, esi_applicable: 1, pt_state: 'TS', uan: '100200300401', esic_ip: '3100200301', pan_last4: '5678' });
    const run = fill(d, 'pay_runs', { company_id: c, period: last, run_type: 'REGULAR', status: 'APPROVED', employees_count: 2, gross_paise: 4500000, net_paise: 3800000, tds_paise: 150000, locked_at: `${last}-28T00:00:00Z` });
    const pf = [{ code: 'PF_EE', name: 'PF', type: 'DEDUCTION', amount: 1800 }, { code: 'PF_ER', name: 'EPF', type: 'EMPLOYER', amount: 551 }, { code: 'EPS_ER', name: 'EPS', type: 'EMPLOYER', amount: 1250 }, { code: 'EDLI_ER', name: 'EDLI', type: 'EMPLOYER', amount: 75 }, { code: 'PF_ADMIN', name: 'Admin', type: 'EMPLOYER', amount: 75 }, { code: 'PT', name: 'PT', type: 'DEDUCTION', amount: 200 }];
    fill(d, 'pay_run_lines', { company_id: c, run_id: run, employee_id: e1, days_in_month: 30, payable_days: 30, paid_days: 30, lop_days: 0, components_json: JSON.stringify([{ code: 'BASIC', name: 'Basic', type: 'EARNING', amount: 20000 }, ...pf]), gross_paise: 2000000, deductions_paise: 200000, employer_paise: 250000, net_paise: 1800000, tds_paise: 90000, tds_json: JSON.stringify({ regime: 'NEW' }), wages_json: JSON.stringify({ pfBase: 20000, pfWage: 15000, esiWage: 20000 }) });
    fill(d, 'pay_run_lines', { company_id: c, run_id: run, employee_id: e2, days_in_month: 30, payable_days: 30, paid_days: 30, lop_days: 0, components_json: JSON.stringify([{ code: 'BASIC', name: 'Basic', type: 'EARNING', amount: 25000 }, ...pf, { code: 'ESI_EE', name: 'ESI', type: 'DEDUCTION', amount: 188 }, { code: 'ESI_ER', name: 'ESI', type: 'EMPLOYER', amount: 813 }]), gross_paise: 2500000, deductions_paise: 219800, employer_paise: 226300, net_paise: 2000000, tds_paise: 60000, tds_json: JSON.stringify({ regime: 'OLD' }), wages_json: JSON.stringify({ pfBase: 25000, pfWage: 15000, esiWage: 25000 }) });
  } finally { d.close(); }
  // a task of the workflow decided by a role
  const decide = async (role, docId) => { const res = await request.get('/api/v1/workflow/tasks?mine=assigned', { headers: H(role, c, u(role)) }); const task = (await res.json()).data.rows.find((x) => x.instance?.docId === String(docId)); expect(task, `${role} task of ${docId}`).toBeTruthy(); await as(role, 'post', `/workflow/tasks/${task.id}/act`, { action: 'approve' }); };
  // the week three weeks back: sent, approved, the mason paid in cash; the week two weeks back in draft
  const approved = await as('SE', 'post', '/pay/wage-runs', { siteId: ids.site, contractorId: ids.dept, cycle: 'WEEKLY', periodFrom: weeks[0] });
  await as('SE', 'post', `/pay/wage-runs/${approved.id}/submit`, {}); for (const r of ['SACC', 'PM', 'HRMGR']) await decide(r, approved.id);
  const mason = approved.lines.find((l) => l.workerCode === ids.w1);
  await as('SACC', 'post', `/pay/wage-runs/${approved.id}/pay`, { lineIds: [mason.id], mode: 'CASH', paidOn: plus(weeks[0], 7) });
  const draft = await as('SE', 'post', '/pay/wage-runs', { siteId: ids.site, contractorId: ids.dept, cycle: 'WEEKLY', periodFrom: weeks[1] });
  // the contractors' wage sheets of last month
  const files = async (check) => { const d2 = db(); try { for (const n of ['sheet.pdf', 'proof.pdf']) { const f = fill(d2, 'core_files', { company_id: c, storage_key: `e2e-${T}-${check}-${n}-${Date.now()}`, original_name: n, extension: 'pdf', mime: 'application/pdf', category: 'document', size_bytes: 10, sha256: `h${T}${check}${n}${Date.now()}`, scan_status: 'CLEAN', linked_entity: 'pay_contractor_wage_checks', linked_id: check, version_no: 1, retention_class: 'standard', created_by: 'e2e', source_type: 'e2e' }); await as('SUBCO', 'post', `/pay/wage-checks/${check}/attach`, { kind: n.startsWith('sheet') ? 'SHEET' : 'PROOF', fileId: f }); } } finally { d2.close(); } };
  const sheet = async (check, lines) => { const res = await request.put(`/api/v1/pay/wage-checks/${check}/sheet`, { headers: H('SUBCO', c, u('SUBCO')), data: { lines } }); expect(res.status(), await res.text()).toBe(200); };
  const short = await as('SUBCO', 'post', '/pay/wage-checks', { contractorId: ids.sub, projectId: ids.project, siteId: ids.site, period: last });
  await sheet(short.id, [{ workerCode: ids.s1, days: 2, gross: 1400, net: 1400, paidOn: `${last}-10` }]); await files(short.id); await as('SUBCO', 'post', `/pay/wage-checks/${short.id}/submit`, {});
  const clean = await as('SUBCO', 'post', '/pay/wage-checks', { contractorId: ids.ganga, projectId: ids.project, siteId: ids.site, period: last });
  await sheet(clean.id, [{ workerCode: ids.g1, days: 3, gross: 2400, net: 2400, paidOn: `${last}-10` }]); await files(clean.id); await as('SUBCO', 'post', `/pay/wage-checks/${clean.id}/submit`, {});
  const compiling = await as('SUBCO', 'post', '/pay/wage-checks', { contractorId: ids.dept, projectId: ids.project, siteId: ids.site, period: last });
  // the ECR of last month prepared by payroll and its file generated
  const ecr = await as('PAY', 'post', '/pay/stat/filings', { type: 'ECR', period: last });
  await as('PAY', 'post', '/pay/stat/registers', { registerType: 'ECR_FILE', period: last });
  return { tag, T, c, u, as, decide, last, ...ids, approved: approved.id, draft: draft.id, short: short.id, clean: clean.id, compiling: compiling.id, ecr: ecr.id };
}
