// Parts 25.01 (portal invitations) and 26.01 (commissioning) (briefs P701–P704): the synthetic world of the portal invitation form, the
// commissioning register, a commissioning system and the test pack report.
import { expect } from '@playwright/test';
import { H, api, company, db, fill } from './hse-helpers.js';

// The synthetic world of P701–P704, one company with two projects:
//  - Tower A (project A) with a site, and Pump house B (project B);
//  - commissioning systems made through the API by the QA/QC engineer:
//      FW-01 Fire water (A, FIRE): tag FWP-01 with sheets of classes A, B and C, its class A sheet passed: mechanical completion is ready;
//      HV-01 Chilled water (A, HVAC): tag AHU-01 with a class A sheet failed (with its note) and a class B sheet open, an open class A snag
//        linked as its punch; its test packs: a hydrotest passed on 30 November 2026, a loop check failed on 1 December 2026 and a function test
//        not yet tested;
//      PS-01 Pump set (B, MECHANICAL): an insulation test passed on 1 December 2026 (the other project: kept out of a report scoped to A);
//  - a second open snag of project A, not linked (the punch the system page can link);
//  - a site engineer whose only role is held for project B (iam_assignments): a reader scoped to one project;
//  - the portal switched on (gates G1 and G2 passed): a supplier with two contacts, Meena Rao (no account) and Kiran Shah (invited: a second
//    invitation is a duplicate), and the client's representative as a stakeholder of project A.
// The users, projects, snags, assignments and the portal prerequisites are rows put in the database; the systems, tags, sheets, packs, punches and
// the invitation go through the API.
export const TNC_ROLES = ['QCE', 'QCMGR', 'PM', 'AUD', 'CM', 'X-CLI', 'PROCMGR', 'COMMGR', 'SYSADM', 'X-SUP', 'SCOPED'];
export const DATES = { passed: '2026-11-30', failed: '2026-12-01', other: '2026-12-01' };

/** @returns {Promise<any>} */
export async function tncWorld(request, tag) {
  const T = tag.toUpperCase(); const low = tag.toLowerCase(); const c = await company(request, T); const u = (r) => `${low}-${r.toLowerCase()}`;
  const rolesOf = (r) => (r === 'SCOPED' ? 'EMP' : r);
  const as = (role, method, path, body) => api(request, c, rolesOf(role), u(role), method, path, body);
  const d = db(); const ids = {};
  try {
    for (const r of TNC_ROLES) fill(d, 'iam_users', { company_id: c, username: u(r), display_name: u(r), roles_json: JSON.stringify([rolesOf(r)]), email: `${u(r)}@example.com`, status: 'ACTIVE', is_active: 1 });
    for (const key of ['ff.close.p2601', 'ff.portal.p2501']) d.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, ?, 'P701 fixture', 0, 1)").run(key, c);
    ids.projectA = fill(d, 'org_projects', { company_id: c, code: `${T}A`, name: 'Tower A', type: 'BUILDING', status: 'ACTIVE' });
    ids.projectB = fill(d, 'org_projects', { company_id: c, code: `${T}B`, name: 'Pump house B', type: 'BUILDING', status: 'ACTIVE' });
    ids.site = fill(d, 'org_sites', { company_id: c, org_project_id: ids.projectA, code: `${T}S`, name: 'Site 1' });
    const snag = (n, description) => Number(d.prepare("INSERT INTO qa_snags (company_id, doc_no, org_project_id, category, punch_class, description, raised_by, status) VALUES (?, ?, ?, 'MEP', 'A', ?, 'e2e', 'OPEN')").run(c, `SNG/${T}/${n}`, ids.projectA, description).lastInsertRowid);
    ids.snagLinked = snag(1, 'Chiller vibration above limit'); ids.snagFree = snag(2, 'Pump gland leaking');
    const uid = Number(d.prepare('SELECT id FROM iam_users WHERE company_id = ? AND username = ?').get(c, u('SCOPED')).id);
    d.prepare("INSERT INTO iam_assignments (company_id, user_id, role_id, scope_type, scope_ids_json, status, reason, created_by, source_type) VALUES (?, ?, (SELECT id FROM iam_roles WHERE code = 'SE' AND company_id IS NULL), 'PROJECT', ?, 'ACTIVE', 'e2e', 'e2e', 'e2e')").run(c, uid, JSON.stringify([ids.projectB]));
    for (const [g, name] of [['G1', 'Platform Gate'], ['G2', 'Workforce-First Gate']]) d.prepare("INSERT INTO hr_gates (company_id, code, name, status, catalogue_version, passed_at) VALUES (?, ?, ?, 'PASSED', 'e2e', '2026-11-20T00:00:00Z')").run(c, g, name);
    ids.partner = Number(d.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, constitution, steward_role, partner_status) VALUES (?, ?, ?, 'OTHER', 'PROCMGR', 'ACTIVE')").run(c, `${T}-SUP`, `${T} Aggregates`).lastInsertRowid);
    d.prepare("INSERT INTO mdm_partner_roles (company_id, partner_id, partner_role) VALUES (?, ?, 'VENDOR')").run(c, ids.partner);
    ids.contacts = ['Meena Rao', 'Kiran Shah'].map((name) => Number(d.prepare('INSERT INTO mdm_partner_contacts (company_id, partner_id, name) VALUES (?, ?, ?)').run(c, ids.partner, name).lastInsertRowid));
    ids.stakeholder = fill(d, 'proj_stakeholders', { company_id: c, org_project_id: ids.projectA, skind: 'CLIENT', organisation: 'Client Estates', name: 'Asha Menon', sstatus: 'ACTIVE', is_active: 1 });
  } finally { d.close(); }
  const tnc = (path, body) => as('QCE', 'post', `/close/commissioning${path}`, body);
  const sheets = (...k) => k.map((sheetClass) => ({ sheetClass, title: `Class ${sheetClass} check` }));
  const sys = async (projectId, code, name, discipline) => (await tnc('/systems', { projectId, code, name, discipline })).id;
  ids.fw = await sys(ids.projectA, 'FW-01', 'Fire water', 'FIRE'); ids.hv = await sys(ids.projectA, 'HV-01', 'Chilled water', 'HVAC'); ids.ps = await sys(ids.projectB, 'PS-01', 'Pump set', 'MECHANICAL');
  const fwTag = await tnc(`/systems/${ids.fw}/tags`, { tagNo: 'FWP-01', description: 'Fire water pump', sheets: sheets('A', 'B', 'C') });
  const hvTag = await tnc(`/systems/${ids.hv}/tags`, { tagNo: 'AHU-01', description: 'Air handling unit', sheets: sheets('A', 'B') });
  const sheetOf = async (systemId, cls) => (await as('QCE', 'get', `/close/commissioning/systems/${systemId}`)).tags.flatMap((t) => t.sheets).find((s) => s.sheetClass === cls);
  expect(fwTag.id && hvTag.id).toBeTruthy();
  await tnc(`/sheets/${(await sheetOf(ids.fw, 'A')).id}/record`, { result: 'PASSED' });
  ids.failedSheet = (await sheetOf(ids.hv, 'A')).id; await tnc(`/sheets/${ids.failedSheet}/record`, { result: 'FAILED', note: 'Damper actuator not wired' });
  ids.openSheet = (await sheetOf(ids.hv, 'B')).id;
  await tnc(`/systems/${ids.hv}/punches`, { snagId: ids.snagLinked });
  const pack = async (systemId, packType, procedureRef) => (await tnc(`/systems/${systemId}/test-packs`, { packType, procedureRef })).id;
  ids.packHydro = await pack(ids.hv, 'HYDROTEST', 'PRC-HT-01'); ids.packLoop = await pack(ids.hv, 'LOOP_CHECK', 'PRC-LC-02'); ids.packFunc = await pack(ids.hv, 'FUNCTION', 'PRC-FT-03');
  ids.packIns = await pack(ids.ps, 'INSULATION', 'PRC-IR-04');
  await tnc(`/test-packs/${ids.packHydro}/record`, { result: 'PASSED', witnessedBy: 'R. Iyer', witnessParty: 'Client', testedOn: DATES.passed });
  await tnc(`/test-packs/${ids.packLoop}/record`, { result: 'FAILED', witnessedBy: 'R. Iyer', witnessParty: 'Client', testedOn: DATES.failed, note: 'Loop 4 open circuit' });
  await tnc(`/test-packs/${ids.packIns}/record`, { result: 'PASSED', witnessedBy: 'S. Pillai', witnessParty: 'Consultant', testedOn: DATES.other });
  // the portal: Kiran Shah is invited already
  const res = await request.post('/api/v1/portal/admin/invitations', { headers: H('PROCMGR', c, u('PROCMGR')), data: { partnerId: ids.partner, contactId: ids.contacts[1], portalType: 'X-SUP' } });
  expect(res.status(), await res.text()).toBe(201); ids.invited = (await res.json()).data.account;
  return { tag, T, c, u, as, rolesOf, ...ids };
}
