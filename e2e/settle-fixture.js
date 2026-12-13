// Parts 24.05, 24.02 (tax declarations) and 25.01 (portal users) (briefs P696–P700): the synthetic world of payroll posting and payment, full-and-final
// settlement, my payslips, tax declarations and the portal users list.
import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { createVault } from '../src/server/platform/integrations/vault.js';
import { H, api, company, db, fill, iso } from './hse-helpers.js';

// The synthetic world of P696–P700, one company with the 2026-27 financial year, its chart of accounts and an HDFC current account:
//  - Ravi Kumar (linked to the employee's own user), Sita Devi and Arjun Rao, each with a verified bank account in their own name;
//  - three approved, locked payroll runs:
//      March 2026 (the year before: Ravi's payslip of 2025-26),
//      September 2026 (posted to the ledger, its salary transfer prepared by payroll and released by the accounts manager, waiting for the bank's
//        answer; the payslips generated),
//      October 2026 (approved, not yet posted: the page's next step);
//    their approval events were published before the posting engine took them, so each is posted from the page (the engine does not pick them up);
//  - Sita, who resigned with a last working day of 31 October 2026, cleared and her inputs released by HR: her settlement is drafted by payroll;
//  - Arjun, also cleared, with no approved payroll: a leaver ready for settlement whose settlement cannot be computed (blockers);
//  - tax declarations of 2026-27: Sita's sent for verification; Ravi's of 2025-26 verified; Ravi has none for 2026-27 (an untouched draft);
//  - the portal switched on (gates G1 and G2 passed): a supplier with two contacts, one invited (INVITED) and one whose account is active (ACTIVE).
// The users, employees, runs, separations, declarations and the portal prerequisites are rows put in the database; posting, the transfer, the
// payslips, the settlement and the invitations go through the API.
export const SETTLE_ROLES = ['PAY', 'HRMGR', 'CFO', 'ACCMGR', 'DIR', 'AUD', 'EMP', 'SE', 'SYSADM', 'PROCMGR', 'X-SUP'];
export const RUNS = { march: '2026-03', sept: '2026-09', oct: '2026-10' };
const COMPS = JSON.stringify([
  { code: 'BASIC', name: 'Basic pay', type: 'EARNING', amount: 25000, full: 25000 }, { code: 'DA', name: 'Dearness allowance', type: 'EARNING', amount: 5000, full: 5000 },
  { code: 'HRA', name: 'House rent allowance', type: 'EARNING', amount: 15000, full: 15000 }, { code: 'SPECIAL', name: 'Special allowance', type: 'EARNING', amount: 5000, full: 5000 },
  { code: 'PF_EE', name: 'Provident fund (employee)', type: 'DEDUCTION', amount: 1800 }, { code: 'PT', name: 'Professional tax', type: 'DEDUCTION', amount: 200 },
  { code: 'TDS', name: 'Income tax (TDS on salary)', type: 'DEDUCTION', amount: 1000 }, { code: 'PF_ER', name: 'Employer EPF', type: 'EMPLOYER', amount: 550 },
  { code: 'EPS_ER', name: 'Employer EPS (pension)', type: 'EMPLOYER', amount: 1250 }, { code: 'GRATUITY', name: 'Gratuity provision', type: 'EMPLOYER', amount: 1443 },
]);

/** @returns {Promise<any>} */
export async function settleWorld(request, tag) {
  const T = tag.toUpperCase(); const low = tag.toLowerCase(); const c = await company(request, T); const u = (r) => `${low}-${r.toLowerCase()}`;
  const as = (role, method, path, body) => api(request, c, role, u(role), method, path, body);
  expect((await request.get('/api/v1/fin/accounts', { headers: H('ACCMGR', c, u('ACCMGR')) })).status()).toBe(200); // the company's chart from the template
  const d = db(); const v = createVault(); const ids = {};
  try {
    const users = {}; for (const r of SETTLE_ROLES) users[r] = fill(d, 'iam_users', { company_id: c, username: u(r), display_name: u(r), roles_json: JSON.stringify([r]), email: `${u(r)}@example.com`, status: 'ACTIVE', is_active: 1 });
    ids.project = fill(d, 'org_projects', { company_id: c, code: `${T}P`, name: 'Tower A', type: 'BUILDING', status: 'ACTIVE' });
    ids.site = fill(d, 'org_sites', { company_id: c, org_project_id: ids.project, code: `${T}S`, name: 'Site 1' });
    const dept = fill(d, 'org_departments', { company_id: c, code: `${T}D`, name: 'Projects' });
    const emp = (n, name, gender, user) => {
      const id = fill(d, 'hr_employees', { company_id: c, emp_code: `${T}${n}`, first_name: name.split(' ')[0], full_name: name, gender, dob: '1990-08-15', mobile: `900000000${n}`, employment_type: 'PERMANENT', doj: '2019-06-10', record_status: 'APPROVED', employment_status: 'ACTIVE', salary_payment_mode: 'BANK_TRANSFER', department_id: dept, user_id: user ?? null, email: `${low}${n}@example.com` });
      fill(d, 'hr_employee_statutory', { company_id: c, employee_id: id, pf_applicable: 1, esi_applicable: 0, pt_state: 'TS', pan_last4: '1234' });
      fill(d, 'hr_employee_banks', { company_id: c, employee_id: id, account_enc: v.encrypt(`50100${id}123456`, `hr_employee_bank/${c}/${id}`), account_hash: `h${c}-${id}`, account_last4: '3456', ifsc: 'HDFC0000123', account_name: name.toUpperCase(), bank_status: 'ACTIVE', verified_status: 'VERIFIED', is_primary: 1 });
      return id;
    };
    ids.ravi = emp(1, 'Ravi Kumar', 'MALE', users.EMP); ids.sita = emp(2, 'Sita Devi', 'FEMALE', null); ids.arjun = emp(3, 'Arjun Rao', 'MALE', users.SE);
    ids.code = { ravi: `${T}1`, sita: `${T}2`, arjun: `${T}3` };
    const run = (period, who) => {
      const docNo = `PRUN/${T}/${period}`; const id = fill(d, 'pay_runs', { company_id: c, doc_no: docNo, period, run_type: 'REGULAR', status: 'APPROVED', employees_count: who.length, gross_paise: 5000000 * who.length, net_paise: 4700000 * who.length, tds_paise: 100000 * who.length, locked_at: `${period}-28T00:00:00Z` });
      for (const e of who) fill(d, 'pay_run_lines', { company_id: c, run_id: id, employee_id: e, days_in_month: 30, payable_days: 30, paid_days: 30, lop_days: 0, components_json: COMPS, gross_paise: 5000000, taxable_paise: 5000000, deductions_paise: 300000, employer_paise: 324300, net_paise: 4700000, tds_paise: 100000, tds_json: '{"regime":"NEW"}', wages_json: '{"codeWages":30000}', flags_json: '[]', allocation_json: JSON.stringify([{ projectId: ids.project, siteId: ids.site, share: 1 }]), payment_mode: 'BANK_TRANSFER', bank_ok: 1 });
      // the approval event of the run, as 24.02 publishes it at the lock, published before the posting engine took it: the run is posted from the page
      const ev = { eventId: randomUUID(), type: 'pay.run.approved', version: 1, occurredAt: new Date().toISOString(), companyId: c, projectId: null, siteId: null, entity: 'pay_runs', entityId: String(id), actorId: 'cfo', data: { runId: id, docNo, period, type: 'REGULAR', employees: who.length } };
      d.prepare('INSERT INTO core_outbox (event_type, aggregate_id, payload, published_at) VALUES (?, ?, ?, ?)').run('pay.run.approved', String(id), JSON.stringify(ev), `${period}-28T00:00:00Z`);
      return id;
    };
    ids.march = run(RUNS.march, [ids.ravi]); ids.sept = run(RUNS.sept, [ids.ravi, ids.sita]); ids.oct = run(RUNS.oct, [ids.ravi, ids.sita]);
    const gl = d.prepare("SELECT id FROM fin_accounts WHERE company_id = ? AND code = '150002'").get(c).id;
    ids.bank = fill(d, 'fin_bank_accounts', { company_id: c, code: `${T}B`, name: 'HDFC current', bank_name: 'HDFC Bank', ifsc: 'HDFC0000001', account_no_enc: v.encrypt('99887766554433', `fin_bank_account/${c}/${T}B`), account_last4: '4433', gl_account_id: gl, file_format: 'GENERIC_CSV', acct_status: 'ACTIVE' });
    // two cleared leavers whose inputs HR released
    const sep = (n, e, lwd) => fill(d, 'hr_separations', { company_id: c, doc_no: `SEP/${T}/${n}`, doc_date: '2026-10-01', employee_id: e, sep_type: 'RESIGNATION', reason_code: 'BETTER_OPPORTUNITY', reason: 'Moving on', submitted_on: '2026-10-06', notice_days: 30, standard_lwd: '2026-11-05', last_working_day: lwd, status: 'SETTLED', fnf_released_at: '2026-11-03T10:00:00Z', fnf_released_by: 'hr',
      fnf_json: JSON.stringify({ employeeId: e, lastWorkingDay: lwd, noticeDays: 30, servedDays: 25, notice: { shortDays: 5, waiverDays: 0, recoveryDays: 5, payInLieuDays: 0 }, leaveEncashmentDays: 12, gratuity: { eligible: true }, reimbursements: { pendingClaims: 0, amount: 0 }, recoveries: { advances: 0, items: [], total: 0 }, canRelease: true, blockers: [] }) });
    ids.sepSita = sep(1, ids.sita, '2026-10-31'); ids.sepArjun = sep(2, ids.arjun, '2026-11-30');
    // tax declarations
    const decl = (e, fy, status, sections) => fill(d, 'pay_tax_declarations', { company_id: c, employee_id: e, fy, regime: 'OLD', declarations_json: JSON.stringify(sections), proofs_json: '[]', verified_json: status === 'VERIFIED' ? JSON.stringify(sections) : '{}', decl_status: status, submitted_at: '2026-11-20T10:00:00Z', verified_by: status === 'VERIFIED' ? u('PAY') : null, verified_at: status === 'VERIFIED' ? '2026-05-02T10:00:00Z' : null, created_by: 'e2e', source_type: 'ess' });
    ids.declSita = decl(ids.sita, '2026-27', 'SUBMITTED', { sec80C: 150000, sec80D: 25000 }); ids.declRaviOld = decl(ids.ravi, '2025-26', 'VERIFIED', { sec80C: 120000 });
    // the portal: switched on for the company, gates G1 and G2 passed, a supplier with two contacts
    d.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.portal.p2501', ?, 'P700 fixture', 0, 1)").run(c);
    for (const [g, name] of [['G1', 'Platform Gate'], ['G2', 'Workforce-First Gate']]) d.prepare("INSERT INTO hr_gates (company_id, code, name, status, catalogue_version, passed_at) VALUES (?, ?, ?, 'PASSED', 'e2e', '2026-11-20T00:00:00Z')").run(c, g, name);
    ids.partner = Number(d.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, constitution, steward_role, partner_status) VALUES (?, ?, ?, 'OTHER', 'PROCMGR', 'ACTIVE')").run(c, `${T}-SUP`, `${T} Aggregates`).lastInsertRowid);
    d.prepare("INSERT INTO mdm_partner_roles (company_id, partner_id, partner_role) VALUES (?, ?, 'VENDOR')").run(c, ids.partner);
    ids.contacts = ['Meena Rao', 'Kiran Shah'].map((name) => Number(d.prepare('INSERT INTO mdm_partner_contacts (company_id, partner_id, name) VALUES (?, ?, ?)').run(c, ids.partner, name).lastInsertRowid));
  } finally { d.close(); }
  // September: posted, paid through a transfer prepared by payroll and released by the accounts manager (waiting for the bank), its payslips generated
  await as('PAY', 'post', `/pay/posting/runs/${ids.sept}/post`, {});
  const tr = await as('PAY', 'post', '/pay/transfers', { runId: ids.sept, bankAccountId: ids.bank, payDate: iso(0), mode: 'NEFT' }); ids.transfer = tr.id;
  await as('ACCMGR', 'post', `/pay/transfers/${tr.id}/release`, {});
  for (const r of [ids.march, ids.sept]) await as('PAY', 'post', '/pay/payslips/generate', { runId: r });
  // Sita's settlement drafted by payroll
  ids.fnf = (await as('PAY', 'post', '/pay/fnf', { separationId: ids.sepSita })).id;
  // the portal invitations: one stays invited, the other is accepted (ACTIVE)
  const portal = (role, method, path, data) => request[method](`/api/v1/portal${path}`, { headers: H(role, c, u(role)), data });
  ids.accounts = [];
  for (const contactId of ids.contacts) { const res = await portal('PROCMGR', 'post', '/admin/invitations', { partnerId: ids.partner, contactId, portalType: 'X-SUP' }); expect(res.status(), await res.text()).toBe(201); ids.accounts.push((await res.json()).data.account); }
  const d2 = db(); try { d2.prepare("UPDATE ptl_accounts SET status = 'ACTIVE', invite_hash = NULL, activated_at = ?, version = version + 1 WHERE company_id = ? AND doc_no = ?").run('2026-11-21T10:00:00Z', c, ids.accounts[1]); } catch { d2.prepare("UPDATE ptl_accounts SET status = 'ACTIVE', invite_hash = NULL, version = version + 1 WHERE company_id = ? AND doc_no = ?").run(c, ids.accounts[1]); } finally { d2.close(); }
  return { tag, T, c, u, as, ...ids };
}
