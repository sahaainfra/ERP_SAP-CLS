// Parts 24.01 and 24.02 (briefs P685–P690): the synthetic world of the payroll set-up, the payroll run and the register.
import { expect } from '@playwright/test';
import { H, api, company, db, fill, world } from './hse-helpers.js';
import { lastMonth } from './fa-fixture.js';

// The synthetic world of P685–P690, one company with the 2026-27 financial year and its payroll calendar:
//  - the company's pay components (copied from the template on first read) and a salary structure STAFF;
//  - Ravi Kumar (linked to the employee's own user) on ₹6 lakh and Sita Devi on ₹4.8 lakh, both from 1 April, approved by the HR manager and the CFO;
//    Arjun Rao, who joined on 1 June and has no pay yet;
//  - the attendance of the month before last and of last month, locked; Sita has two days of loss of pay last month;
//  - the payroll of the month before last sent, approved and locked; last month's payroll computed and in draft;
//  - a proposal of professional tax for Telangana sent by payroll and waiting for the CFO.
// The users, the employees and the attendance are rows put in the database; the rest goes through the API.
export const PAY_ROLES = [['pay', 'PAY'], ['hr', 'HRMGR'], ['cfo', 'CFO'], ['dir', 'DIR'], ['aud', 'AUD'], ['emp', 'EMP'], ['se', 'SE']];
const KEY = { PAY: 'pay', HRMGR: 'hr', CFO: 'cfo', DIR: 'dir', AUD: 'aud', EMP: 'emp', SE: 'se' };
export const userOf = (w, role) => w.s.u(KEY[role]);
const before = (m) => { const d = new Date(`${m}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); };
const days = (m) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate();
export const COMPONENTS = ['BASIC', 'HRA', 'CONVEYANCE', 'SPECIAL', 'PF_EE', 'PT', 'TDS', 'PF_ER', 'EPS_ER', 'EDLI_ER', 'PF_ADMIN', 'GRATUITY'];

/** @returns {Promise<any>} */
export async function payWorld(request, tag) {
  const c = await company(request, tag.toUpperCase());
  const s = world(c, tag, PAY_ROLES); const T = s.T;
  const as = (role, method, path, body) => api(request, c, role, s.u(KEY[role]), method, path, body);
  const last = lastMonth(); const prev = before(last);
  const d = db(); const emps = [];
  try {
    d.prepare('UPDATE iam_users SET is_active = 1, status = \'ACTIVE\' WHERE company_id = ?').run(c);
    const empUser = d.prepare('SELECT id FROM iam_users WHERE company_id = ? AND username = ?').get(c, s.u('emp')).id;
    for (const [k, name, gender, doj] of [[1, 'Ravi Kumar', 'MALE', '2025-06-01'], [2, 'Sita Devi', 'FEMALE', '2025-06-01'], [3, 'Arjun Rao', 'MALE', '2026-06-01']]) {
      const id = fill(d, 'hr_employees', { company_id: c, emp_code: `${T}0${k}`, first_name: name.split(' ')[0], full_name: name, gender, dob: '1990-01-01', mobile: `90000000${k}${k}`, employment_type: 'PERMANENT', doj, record_status: 'APPROVED', employment_status: 'ACTIVE', salary_payment_mode: 'BANK_TRANSFER', grade: 'M2', user_id: k === 1 ? empUser : null });
      fill(d, 'hr_employee_statutory', { company_id: c, employee_id: id, pf_applicable: 1, esi_applicable: 0, pt_state: 'TS' });
      fill(d, 'hr_employee_banks', { company_id: c, employee_id: id, account_last4: `123${k}`, ifsc: 'HDFC0000001', bank_status: 'ACTIVE', verified_status: 'VERIFIED', is_primary: 1 });
      if (k < 3) for (const m of [prev, last]) for (let day = 1; day <= days(m); day += 1) { const lop = k === 2 && m === last && day < 3; fill(d, 'att_daily', { company_id: c, person_type: 'EMPLOYEE', person_id: id, work_date: `${m}-${String(day).padStart(2, '0')}`, status: lop ? 'ABSENT' : 'PRESENT', paid_day: lop ? 0 : 1, lop_day: lop ? 1 : 0, locked: 1, computed_at: `${m}-28T00:00:00Z`, source: 'SYSTEM' }); }
      emps.push(id);
    }
  } finally { d.close(); }
  await as('PAY', 'get', '/pay/components');
  const structure = await as('PAY', 'post', '/pay/structures', { code: 'STAFF', name: 'Staff', grade: 'M2', components: COMPONENTS.map((code) => ({ code, ...(code === 'CONVEYANCE' ? { value: 1600 } : {}) })) });
  await as('PAY', 'post', '/pay/calendar/generate', { fyStart: '2026-04-01' });
  // a task of the workflow decided by a role
  const decide = async (role, docId) => { const res = await request.get('/api/v1/workflow/tasks?mine=assigned', { headers: H(role, c, s.u(KEY[role])) }); const task = (await res.json()).data.rows.find((x) => x.instance?.docId === String(docId)); expect(task, `${role} task of ${docId}`).toBeTruthy(); await as(role, 'post', `/workflow/tasks/${task.id}/act`, { action: 'approve' }); };
  const assignments = [];
  for (const [i, e] of emps.slice(0, 2).entries()) {
    const a = await as('PAY', 'post', '/pay/assignments', { employeeId: e, structureId: structure.id, ctcAnnual: i ? 480000 : 600000, effectiveFrom: '2026-04-01', reason: 'Joining structure' });
    await as('PAY', 'post', `/pay/assignments/${a.id}/submit`, {}); await decide('HRMGR', a.id); await decide('CFO', a.id); assignments.push(a.id);
  }
  // the month before last: computed, sent, approved and locked; last month: computed, in draft
  const locked = await as('PAY', 'post', '/pay/runs', { period: prev });
  await as('PAY', 'post', `/pay/runs/${locked.id}/submit`, {}); await decide('HRMGR', locked.id); await decide('CFO', locked.id);
  const draft = await as('PAY', 'post', '/pay/runs', { period: last });
  // professional tax of Telangana proposed by payroll, waiting for the CFO
  const pt = await as('PAY', 'post', '/pay/statutory-params', { code: 'PT', state: 'TS', effectiveFrom: `${last}-01`, params: { slabs: [{ upTo: 15000, amount: 0 }, { upTo: 20000, amount: 150 }, { upTo: null, amount: 200 }] }, legalRef: 'Telangana PT Act notification 2026' });
  await as('PAY', 'post', `/pay/statutory-params/${pt.id}/submit`, {});
  return { tag, c, s, last, prev, emps, structure: structure.id, assignments, locked: locked.id, draft: draft.id, pt: pt.id, as, decide };
}
