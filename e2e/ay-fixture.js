// Parts 29.04–29.06 (briefs P741–P743): the synthetic world of the template packs and bulk entry, the migration cockpit and backup & DR.
import { expect } from '@playwright/test';
import { company, db, fill, H } from './hse-helpers.js';

// One company with ff.admin.p2904–p2906 and the G1/G2 gates, one user for each role and a second HR manager and IT administrator (the
// independent checkers), and:
//  - bulk entry: HRMGR's draft batch of designations with two cells in error (a bad code, a level out of range) and a second batch submitted
//    for approval, which the second HR manager decides; the auditor sees every batch;
//  - migration: the designations object planned by ITADM, owned by HRMGR, with two passed trial loads and a sign-off asked of the owner; the
//    opening trial balance planned for ACCMGR with one failed trial (the legacy codes are not mapped); no cut-over yet;
//  - backup & DR: one verified full backup, one restore test, and a production restore asked by ITADM and waiting for the second ITADM.
export const AY_ROLES = ['SYSADM', 'ITADM', 'DIR', 'CFO', 'AUD', 'ACCMGR', 'HRMGR', 'FINEX', 'PM', 'SE', 'X-CLI'];
export const SECOND = ['HRMGR', 'ITADM'];
const LEGACY_TB = 'GL Code,Dr,Cr\nB-001,"12,50,000.00",\nC-001,25000.00,\nE-900,,"12,75,000.00"\n';

/** @returns {Promise<any>} */
export async function ayWorld(request, tag) {
  const T = tag.toUpperCase(); const low = tag.toLowerCase(); const c = await company(request, T);
  // a role, or "ROLE#2" for its second user
  const u = (r) => { const [role, n] = r.split('#'); return `${low}-${role.toLowerCase()}${n ? `-${n}` : ''}`; };
  const ids = { desig: `DES-${T}`, tb: `OBTB-${T}` };
  let d = db();
  try {
    for (const r of [...AY_ROLES, ...SECOND.map((x) => `${x}#2`)]) fill(d, 'iam_users', { company_id: c, username: u(r), display_name: u(r), roles_json: JSON.stringify([r.split('#')[0]]), email: `${u(r)}@example.com`, status: 'ACTIVE', is_active: 1 });
    for (const key of ['ff.admin.p2904', 'ff.admin.p2905', 'ff.admin.p2906']) d.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, ?, 'P741 fixture', 0, 1)").run(key, c);
    for (const [code, name] of [['G1', 'Platform Gate'], ['G2', 'Workforce Gate']]) d.prepare("INSERT INTO hr_gates (company_id, code, name, status, catalogue_version, passed_at) VALUES (?, ?, ?, 'PASSED', 'e2e', CURRENT_TIMESTAMP)").run(c, code, name);
    // one production restore may be open at a time across the installation: an earlier run's open request is closed first
    d.prepare("UPDATE ops_restore_requests SET status = 'REJECTED' WHERE status IN ('SUBMITTED', 'APPROVED')").run();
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
  const row = (code, name, level = '3', grade = 'G3') => ({ code, name, grade, level });

  // bulk entry (29.04): a draft with two cells in error, and a batch waiting for the second HR manager
  const draft = await json('HRMGR', 'POST', '/admin/bulk/batches', { templateCode: 'ORG_DESIGNATION', packCode: 'masters', title: 'Designations for the new region', rows: [row(`${T}-SE`, 'Site Engineer'), row('bad code!', 'Fitter', '1', 'G1'), row(`${T}-PM`, 'Project Manager', '99', 'G7')] });
  ids.draft = draft.id; ids.draftVersion = draft.rowVersion;
  const sent = await json('HRMGR', 'POST', '/admin/bulk/batches', { templateCode: 'ORG_DESIGNATION', packCode: 'masters', title: 'Designations of the depot', rows: [row(`${T}-QS`, 'Quantity Surveyor', '4', 'G4'), row(`${T}-CM`, 'Construction Manager', '6', 'G6')] });
  ids.sent = (await json('HRMGR', 'POST', `/admin/bulk/batches/${sent.id}/submit`, { reason: 'The depot opens next month', version: sent.rowVersion })).id;

  // migration (29.05): the designations object with two passed trials and a sign-off asked; the trial balance with a failed trial
  await json('ITADM', 'POST', '/admin/migration/objects', { code: ids.desig, name: 'Designations', kind: 'TEMPLATE:ORG_DESIGNATION', phase: 'MASTERS', sequence: 1, ownerRole: 'HRMGR' });
  const csv = `code,name,level\nL-${low}-SE,Site Engineer,3\nL-${low}-PM,Project Manager,8\n`;
  for (let i = 0; i < 2; i += 1) {
    const run = await json('HRMGR', 'POST', `/admin/migration/objects/${ids.desig}/runs`, { type: 'TRIAL', csv, controls: { count: 2 } });
    expect(run.status, JSON.stringify(run)).toBe('PASSED');
  }
  await json('ITADM', 'POST', `/admin/migration/objects/${ids.desig}/sign-off`, { reason: 'Two clean trial loads against the legacy list' });
  await json('ITADM', 'POST', '/admin/migration/objects', { code: ids.tb, name: 'Opening trial balance', kind: 'OPENING_TB', phase: 'BALANCES', sequence: 10, ownerRole: 'ACCMGR' });
  ids.tbRun = await json('FINEX', 'POST', `/admin/migration/objects/${ids.tb}/runs`, { type: 'TRIAL', csv: LEGACY_TB });
  ids.legacyTb = LEGACY_TB; ids.csv = csv;

  // backup & DR (29.06): a verified full backup, a restore test, and a production restore waiting for the second ITADM
  ids.backup = await json('ITADM', 'POST', '/admin/backups', { type: 'FULL' });
  expect(ids.backup.status).toBe('VERIFIED');
  ids.test = await json('ITADM', 'POST', '/admin/backups/tests', { kind: 'TEST' });
  ids.restore = await json('ITADM', 'POST', '/admin/backups/restores', { backupId: ids.backup.id, incidentRef: `INC-${T}`, incident: 'The database disk failed during the night' });
  return { ...ids, c, T, low, u, call, json, bind: (r) => { req = r; } };
}
