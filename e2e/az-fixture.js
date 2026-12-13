// Parts 29.07–29.08 (briefs P744–P746): the synthetic world of retention & archival, help & support and the support desk.
import { expect } from '@playwright/test';
import { company, db, fill, H } from './hse-helpers.js';

// One company with ff.admin.p2907 and p2908 and the G1/G2 gates, one user for each role and a second IT administrator (the second support
// agent), and:
//  - archival: a project with four approved daily progress reports of 2015–2016; the retention policy of reports set by SYSADM (12 months,
//    8 years, dispose); the auditor's legal hold on the second report; a first archival job (SYSADM → AUD) approved, which archived two
//    reports and skipped the held one; a second job waiting for the auditor; a disposal of the two archived reports proposed by the auditor
//    and waiting for the director; a former employee who left in 2012 and an active one (for the erasure checks); no policy for journals;
//  - help: a published article on /help and a draft; SE's open ticket raised from /home; PM's data-correction ticket with a correction of an
//    employee's joining date asked by ITADM and waiting for HRMGR; SE's ticket resolved by ITADM, which SE may rate; FINEX's urgent ticket
//    past its SLA.
export const AZ_ROLES = ['SYSADM', 'ITADM', 'DIR', 'CFO', 'AUD', 'ACCMGR', 'HRMGR', 'FINEX', 'PM', 'SE', 'X-CLI'];
export const SECOND = ['ITADM'];

/** @returns {Promise<any>} */
export async function azWorld(request, tag) {
  const T = tag.toUpperCase(); const low = tag.toLowerCase(); const c = await company(request, T);
  // a role, or "ROLE#2" for its second user
  const u = (r) => { const [role, n] = r.split('#'); return `${low}-${role.toLowerCase()}${n ? `-${n}` : ''}`; };
  const ids = {};
  let d = db();
  try {
    for (const r of [...AZ_ROLES, ...SECOND.map((x) => `${x}#2`)]) fill(d, 'iam_users', { company_id: c, username: u(r), display_name: u(r), roles_json: JSON.stringify([r.split('#')[0]]), email: `${u(r)}@example.com`, status: 'ACTIVE', is_active: 1 });
    for (const key of ['ff.admin.p2907', 'ff.admin.p2908']) d.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, ?, 'P744 fixture', 0, 1)").run(key, c);
    for (const [code, name] of [['G1', 'Platform Gate'], ['G2', 'Workforce Gate']]) d.prepare("INSERT INTO hr_gates (company_id, code, name, status, catalogue_version, passed_at) VALUES (?, ?, ?, 'PASSED', 'e2e', CURRENT_TIMESTAMP)").run(c, code, name);
    ids.project = Number(d.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, 'Old tower', 'BUILDING', 'ACTIVE')").run(c, `${T}-OT`).lastInsertRowid);
    const site = Number(d.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name, status) VALUES (?, ?, ?, 'Old tower site', 'ACTIVE')").run(c, ids.project, `${T}-OS`).lastInsertRowid);
    ids.dprs = [['2015-01-10', 1], ['2015-01-11', 2], ['2015-01-12', 3], ['2016-03-01', 4]].map(([date, n]) => ({ no: `DPR-${T}-00${n}`, id: fill(d, 'site_dprs', { company_id: c, doc_no: `DPR-${T}-00${n}`, org_project_id: ids.project, dpr_site_id: site, dpr_date: date, supervisor: 'e2e', status: 'APPROVED' }) }));
    const emp = (code, status, left) => fill(d, 'hr_employees', { company_id: c, emp_code: code, first_name: code, full_name: `Employee ${code}`, gender: 'OTHER', dob: '1980-01-01', mobile: '9000000000', employment_type: 'PERMANENT', doj: '2005-01-01', employment_status: status, record_status: 'APPROVED', last_working_date: left });
    ids.former = emp(`${T}-F1`, 'SEPARATED', '2012-01-31');
    ids.active = emp(`${T}-A1`, 'ACTIVE', null);
    const art = d.prepare("INSERT INTO hd_articles (company_id, kind, title, body, page_codes_json, roles_json, status, article_version) VALUES (?, 'ARTICLE', ?, ?, ?, '[]', ?, 1)");
    ids.article = Number(art.run(c, 'Raising a good ticket', '## A good ticket\nSay what you did, what you expected and what happened.', '["/help"]', 'PUBLISHED').lastInsertRowid);
    ids.draftArticle = Number(art.run(c, 'Printing a gate pass (draft)', 'Not yet reviewed.', '["/site/gate"]', 'DRAFT').lastInsertRowid);
  } finally {
    d.close();
  }
  let req = request; // the request context of the test that uses the world (one world serves the tests of one size)
  const call = async (role, method, path, data, ok = true) => {
    const res = await req.fetch(`/api/v1${path}`, { method, headers: H(role.split('#')[0], c, u(role)), data });
    if (ok) expect(res.status(), `${role} ${method} ${path}: ${await res.text()}`).toBeLessThan(300);
    return res;
  };
  const json = async (...a) => (await (await call(...a)).json()).data;

  // archival (29.07): the policy, the hold, a first job approved, a second waiting, a disposal waiting for the director
  await json('SYSADM', 'POST', '/admin/archive/policies', { recordClass: 'site.dpr', archiveAfterMonths: 12, retentionYears: 8, legalBasis: 'Contract clause 14: site records kept eight years', actionAfter: 'DISPOSE' });
  ids.hold = await json('AUD', 'POST', '/admin/archive/holds', { entity: 'site.dpr', entityId: ids.dprs[1].id, reason: 'Arbitration over January progress' });
  const job1 = await json('SYSADM', 'POST', '/admin/archive/jobs', { recordClass: 'site.dpr', before: '2015-12-31', reason: 'Archival of the 2015 site records' });
  ids.job1 = (await json('AUD', 'POST', `/admin/archive/jobs/${job1.id}/act`, { action: 'approve' }));
  expect(ids.job1.status, JSON.stringify(ids.job1)).toBe('DONE');
  ids.job2 = await json('SYSADM', 'POST', '/admin/archive/jobs', { recordClass: 'site.dpr', reason: 'Archival of the 2016 site records' });
  ids.records = (await json('AUD', 'GET', '/admin/archive/records')).rows;
  ids.disposal = await json('AUD', 'POST', '/admin/archive/disposals', { recordClass: 'site.dpr', reason: 'Past the eight-year retention of the contract' });

  // help (29.08): open tickets, a correction waiting for its owner, a resolved ticket to rate, one past its SLA
  ids.t1 = await json('SE', 'POST', '/admin/help/tickets', { subject: 'Approvals card does not load', description: 'The approvals card on the home page stays empty since this morning.', category: 'BUG', priority: 'HIGH', pageRef: '/home', pageTitle: 'Home' });
  ids.t2 = await json('PM', 'POST', '/admin/help/tickets', { subject: 'Wrong joining date of an employee', description: 'The joining date of the new site engineer is a year early.', category: 'DATA_CORRECTION', priority: 'MEDIUM' });
  await json('ITADM', 'POST', `/admin/help/tickets/${ids.t2.id}/act`, { action: 'assign' });
  ids.correction = await json('ITADM', 'POST', `/admin/help/tickets/${ids.t2.id}/corrections`, { module: 'hr', entity: 'hr_employees', entityId: String(ids.active), recordRef: `${T}-A1`, changes: [{ field: 'doj', current: '2005-01-01', proposed: '2006-01-01' }], reason: 'The offer letter says 2006' });
  ids.t3 = await json('SE', 'POST', '/admin/help/tickets', { subject: 'Cannot find the gate pass print', description: 'Where is the print button of the gate pass?', category: 'HOW_TO', priority: 'LOW' });
  await json('ITADM', 'POST', `/admin/help/tickets/${ids.t3.id}/act`, { action: 'assign' });
  await json('ITADM', 'POST', `/admin/help/tickets/${ids.t3.id}/act`, { action: 'resolve', resolution: 'It is under More on the gate pass page.' });
  ids.t4 = await json('FINEX', 'POST', '/admin/help/tickets', { subject: 'Payment run stopped', description: 'The vendor payment run stops at the bank file step.', category: 'BUG', priority: 'URGENT' });
  d = db();
  try { d.prepare('UPDATE hd_tickets SET sla_due = ? WHERE id = ?').run(new Date(Date.now() - 3_600_000).toISOString(), ids.t4.id); } finally { d.close(); }
  return { ...ids, c, T, low, u, call, json, bind: (r) => { req = r; } };
}
