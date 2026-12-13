// Parts 26.01 (certificates) and 26.02 (handover) (briefs P705–P708): the synthetic world of the commissioning certificates, the handovers, a
// handover and the client asset register.
import { expect } from '@playwright/test';
import { api, company, db, fill } from './hse-helpers.js';

// The synthetic world of P705–P708, one company with two projects:
//  - Tower A (project A, with a site): systems made through the API by the QA/QC engineer, each with a tag whose class A sheet is passed and
//    whose mechanical completion certificate was requested through the API, then moved on in the database (the approval workflow is not run):
//      FW-01 Fire water: its MC certificate approved, waiting for the client's signature (the page's next step);
//      HV-01 Chilled water: its MC certificate issued, signed by the client on 20 November 2026 (evidence for the handover's commissioning item);
//      PS-01 Pump set: its MC certificate in approval;
//  - handovers made through the API by the project manager:
//      Tower A whole-project handover: a draft, its as-built item done with a file, the rest open (not ready), assets DG-01 and AHU-01;
//      Podium (an area of Tower A): issued in the database on 20 November 2026 with its client signatory;
//      Pump house B whole-project handover: every mandatory item done with a file, then approved in the database: the client's signature is next;
//        asset PMP-01;
//  - Pump house B has no commissioning systems and no snags, so its handover stays ready.
// The users, projects, files and status moves are rows put in the database; the systems, sheets, certificate requests, handovers, item records
// and assets go through the API.
export const HO_ROLES = ['PM', 'PD', 'DOC', 'QCMGR', 'QCE', 'AUD', 'CM', 'X-CLI', 'SYSADM'];
export const SIGNED = '2026-11-20';

/** @returns {Promise<any>} */
export async function hoWorld(request, tag) {
  const T = tag.toUpperCase(); const low = tag.toLowerCase(); const c = await company(request, T); const u = (r) => `${low}-${r.toLowerCase()}`;
  const as = (role, method, path, body) => api(request, c, role, u(role), method, path, body);
  const d = db(); const ids = {};
  let n = 0;
  const file = (dd, name) => Number(dd.prepare("INSERT INTO core_files (company_id, storage_key, original_name, extension, mime, category, size_bytes, sha256, scan_status, linked_entity, linked_id, version_no, retention_class, created_by, source_type) VALUES (?, ?, ?, 'pdf', 'application/pdf', 'document', 10, ?, 'CLEAN', 'ho_handovers', 0, 1, 'standard', 'e2e', 'e2e')").run(c, `k-${low}-${(n += 1)}-${Date.now()}`, name, `h-${low}-${n}-${Date.now()}`).lastInsertRowid);
  try {
    for (const r of HO_ROLES) fill(d, 'iam_users', { company_id: c, username: u(r), display_name: u(r), roles_json: JSON.stringify([r]), email: `${u(r)}@example.com`, status: 'ACTIVE', is_active: 1 });
    for (const key of ['ff.close.p2601', 'ff.close.p2602']) d.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, ?, 'P705 fixture', 0, 1)").run(key, c);
    ids.projectA = fill(d, 'org_projects', { company_id: c, code: `${T}A`, name: 'Tower A', type: 'BUILDING', status: 'ACTIVE' });
    ids.projectB = fill(d, 'org_projects', { company_id: c, code: `${T}B`, name: 'Pump house B', type: 'BUILDING', status: 'ACTIVE' });
    ids.site = fill(d, 'org_sites', { company_id: c, org_project_id: ids.projectA, code: `${T}S`, name: 'Site 1' });
  } finally { d.close(); }
  // commissioning: three systems of Tower A, each with a passed class A sheet and its MC certificate requested
  const tnc = (path, body) => as('QCE', 'post', `/close/commissioning${path}`, body);
  ids.certs = {};
  for (const [code, name, discipline] of [['FW-01', 'Fire water', 'FIRE'], ['HV-01', 'Chilled water', 'HVAC'], ['PS-01', 'Pump set', 'MECHANICAL']]) {
    const s = await tnc('/systems', { projectId: ids.projectA, code, name, discipline });
    const full = await tnc(`/systems/${s.id}/tags`, { tagNo: `${code}-T1`, description: `${name} main unit`, sheets: [{ sheetClass: 'A', title: 'Mechanical completion check' }] });
    const sheet = (full.tags ?? (await as('QCE', 'get', `/close/commissioning/systems/${s.id}`)).tags)[0].sheets[0];
    await tnc(`/sheets/${sheet.id}/record`, { result: 'PASSED' });
    ids.certs[code] = (await tnc(`/systems/${s.id}/certificates`, { kind: 'MC' })).id;
    ids[code] = s.id;
  }
  // handovers of the project manager
  const ho = (path, body) => as('PM', 'post', `/close${path}`, body);
  ids.hoA = (await ho('/handovers', { projectId: ids.projectA, siteId: ids.site, title: 'Tower A handover', scopeType: 'PROJECT', dlpMonths: 12 })).id;
  ids.hoArea = (await ho('/handovers', { projectId: ids.projectA, title: 'Podium handover', scopeType: 'AREA', areaLabel: 'Podium', dlpMonths: 24 })).id;
  ids.hoB = (await ho('/handovers', { projectId: ids.projectB, title: 'Pump house B handover', scopeType: 'PROJECT', dlpMonths: 12 })).id;
  const itemsOf = async (id) => (await as('PM', 'get', `/close/handovers/${id}`)).checklist;
  const d2 = db();
  const files = []; try { for (let i = 0; i < 12; i += 1) files.push(file(d2, `evidence-${i + 1}.pdf`)); ids.signedCopy = file(d2, 'client-signed.pdf'); } finally { d2.close(); }
  const itemsA = await itemsOf(ids.hoA); ids.itemsA = Object.fromEntries(itemsA.map((i) => [i.category, i.id]));
  await ho(`/handover-items/${ids.itemsA.AS_BUILT}/record`, { status: 'DONE', fileId: files[0], note: 'Rev C set' });
  await ho(`/handovers/${ids.hoA}/assets`, { tagNo: 'DG-01', description: 'Diesel generator 500 kVA', location: 'Basement', make: 'Acme', serialNo: 'SN-100', warrantyUntil: '2028-11-30' });
  await ho(`/handovers/${ids.hoA}/assets`, { tagNo: 'AHU-01', description: 'Air handling unit 1', location: 'Roof', make: 'Coolair', warrantyUntil: '2027-12-31' });
  let f = 1;
  for (const i of await itemsOf(ids.hoB)) if (i.mandatory) await ho(`/handover-items/${i.id}/record`, i.category === 'SNAGS' ? { status: 'DONE', note: 'Joint walk done' } : { status: 'DONE', fileId: files[(f += 1)] });
  await ho(`/handovers/${ids.hoB}/assets`, { tagNo: 'PMP-01', description: 'Fire pump 75 kW', location: 'Pump room', make: 'Hydro', warrantyUntil: '2029-03-31' });
  expect((await as('PM', 'get', `/close/handovers/${ids.hoB}`)).readiness.ready, 'Pump house B handover is ready').toBe(true);
  // status moves the approval workflow would make
  const d3 = db();
  try {
    d3.prepare("UPDATE tnc_certificates SET status = 'APPROVED', approved_at = ? WHERE id = ?").run(`${SIGNED}T10:00:00Z`, ids.certs['FW-01']);
    d3.prepare("UPDATE tnc_certificates SET status = 'ISSUED', approved_at = ?, client_signatory = 'Asha Menon', client_signed_on = ?, client_file_id = ?, issued_by = ?, issued_at = ? WHERE id = ?").run(`${SIGNED}T09:00:00Z`, SIGNED, ids.signedCopy, u('PM'), `${SIGNED}T12:00:00Z`, ids.certs['HV-01']);
    d3.prepare("UPDATE tnc_systems SET stage = 'MC' WHERE id = ?").run(ids['HV-01']);
    d3.prepare("UPDATE ho_handovers SET status = 'APPROVED', approved_at = ? WHERE id = ?").run(`${SIGNED}T10:00:00Z`, ids.hoB);
    d3.prepare("UPDATE ho_handovers SET status = 'ISSUED', approved_at = ?, client_signatory = 'Asha Menon', client_signed_on = ?, client_file_id = ?, effective_on = ?, issued_at = ? WHERE id = ?").run(`${SIGNED}T09:00:00Z`, SIGNED, ids.signedCopy, SIGNED, `${SIGNED}T12:00:00Z`, ids.hoArea);
  } finally { d3.close(); }
  return { tag, T, c, u, as, ...ids };
}
