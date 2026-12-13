// Parts 26.03 (defects liability) and 26.04 (closeout) (briefs P709–P712): the synthetic world of the defects liability overview, a period,
// the complaints and the closeouts.
import { api, company, db, fill } from './hse-helpers.js';

// The synthetic world of P709–P712, one company with two projects (today is read from the clock; every date below is fixed or counted from it):
//  - Tower A (project A, with a site) with two issued handovers put in the database:
//      Podium (an area): effective 2026-06-01 for 24 months, so its period runs to 2028-06-01; two client assets, FCU-01 under warranty to
//        2027-12-31 and LIFT-01 whose warranty ended on 2026-08-31;
//      Tower A (whole project): effective 12 months and 7 days ago for 12 months, so its period ends in 7 days (ending within 30 days);
//  - Pump house B (project B) with its whole-project handover issued 2025-11-01 for 12 months: the period ended on 2026-11-01 with no
//    complaint, so the project manager may request its completion certificate;
//  - the periods opened through the API by the project manager (as the handover-issued event would);
//  - complaints of the Podium period raised through the API by the project manager and moved on through the API:
//      DLC-1 Water seepage at the podium slab (major, open);
//      DLC-2 Cracked lobby tile (minor, assigned to the subcontractor Waterproofing Co by the QA/QC engineer);
//      DLC-3 Door closer broken (minor, assigned to the own crew, rectified by the site engineer with a photo: the QA/QC engineer verifies);
//      DLC-4 Fire alarm panel fault (critical, open, its due time put 2 days back in the database: overdue);
//      DLC-5 Paint touch-up (minor, closed: rectified by the site engineer, verified by the QA/QC engineer);
//    and one of the Tower A period: DLC-6 Loose handrail (minor, open);
//  - a warranty claim on FCU-01 (open), raised by the project manager;
//  - closeouts: a draft for Tower A started through the API by the project manager; Pump house B has none.
export const DLP_ROLES = ['PM', 'QCE', 'SE', 'AUD', 'COMMGR', 'PD', 'ACCMGR', 'X-CLI', 'SYSADM'];
const istDay = (n = 0) => new Date(Date.now() + 5.5 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
const monthsBack = (d, m) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCMonth(x.getUTCMonth() - m); return x.toISOString().slice(0, 10); };

/** @returns {Promise<any>} */
export async function dlpWorld(request, tag) {
  const T = tag.toUpperCase(); const low = tag.toLowerCase(); const c = await company(request, T); const u = (r) => `${low}-${r.toLowerCase()}`;
  const as = (role, method, path, body) => api(request, c, role, u(role), method, path, body);
  const d = db(); const ids = {}; let n = 0;
  const file = (dd, name, mime = 'application/pdf') => Number(dd.prepare("INSERT INTO core_files (company_id, storage_key, original_name, extension, mime, category, size_bytes, sha256, scan_status, linked_entity, linked_id, version_no, retention_class, created_by, source_type) VALUES (?, ?, ?, 'pdf', ?, 'document', 10, ?, 'CLEAN', 'dlp_complaints', 0, 1, 'standard', 'e2e', 'e2e')").run(c, `k-${low}-${(n += 1)}-${Date.now()}`, name, mime, `h-${low}-${n}-${Date.now()}`).lastInsertRowid);
  ids.towerEffective = monthsBack(istDay(7), 12);
  try {
    for (const r of DLP_ROLES) fill(d, 'iam_users', { company_id: c, username: u(r), display_name: u(r), roles_json: JSON.stringify([r]), email: `${u(r)}@example.com`, status: 'ACTIVE', is_active: 1 });
    for (const key of ['ff.close.p2601', 'ff.close.p2602', 'ff.close.p2603', 'ff.close.p2604']) d.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, ?, 'P709 fixture', 0, 1)").run(key, c);
    ids.projectA = fill(d, 'org_projects', { company_id: c, code: `${T}A`, name: 'Tower A', type: 'BUILDING', status: 'ACTIVE' });
    ids.projectB = fill(d, 'org_projects', { company_id: c, code: `${T}B`, name: 'Pump house B', type: 'BUILDING', status: 'ACTIVE' });
    ids.site = fill(d, 'org_sites', { company_id: c, org_project_id: ids.projectA, code: `${T}S`, name: 'Site 1' });
    const ho = (project, title, scope, area, effective, months) => fill(d, 'ho_handovers', { company_id: c, org_project_id: project, doc_no: `HO/${T}/${(n += 1)}`, title, scope_type: scope, area_label: area, status: 'ISSUED', effective_on: effective, dlp_months: months, client_signatory: 'Asha Menon', client_signed_on: effective, issued_at: `${effective}T12:00:00Z` });
    ids.hoPodium = ho(ids.projectA, 'Podium handover', 'AREA', 'Podium', '2026-06-01', 24);
    ids.hoTower = ho(ids.projectA, 'Tower A handover', 'PROJECT', null, ids.towerEffective, 12);
    ids.hoB = ho(ids.projectB, 'Pump house B handover', 'PROJECT', null, '2025-11-01', 12);
    const asset = (tagNo, description, until) => fill(d, 'ho_client_assets', { company_id: c, handover_id: ids.hoPodium, org_project_id: ids.projectA, tag_no: tagNo, description, category: 'EQUIPMENT', status: 'ACTIVE', warranty_until: until });
    ids.fcu = asset('FCU-01', 'Fan coil unit level 1', '2027-12-31');
    ids.lift = asset('LIFT-01', 'Passenger lift podium', '2026-08-31');
    ids.partner = Number(d.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, partner_status, steward_role, created_by) VALUES (?, ?, 'Waterproofing Co Pvt Ltd', 'Waterproofing Co', 'PRIVATE_LIMITED', 'ACTIVE', 'PROCMGR', 'e2e')").run(c, `WP-${T}`).lastInsertRowid);
    ids.photos = [file(d, 'closer-after.pdf'), file(d, 'paint-after.pdf')];
  } finally { d.close(); }
  const dl = (role, path, body) => as(role, 'post', `/close/dlp${path}`, body);
  ids.pPodium = (await dl('PM', '/periods', { handoverId: ids.hoPodium })).id;
  ids.pTower = (await dl('PM', '/periods', { handoverId: ids.hoTower })).id;
  ids.pB = (await dl('PM', '/periods', { handoverId: ids.hoB })).id;
  const complaint = async (period, reportedOn, description, severity, location) => (await dl('PM', `/periods/${period}/complaints`, { reportedOn, reportedBy: 'Client FM', description, severity, location })).id;
  ids.c1 = await complaint(ids.pPodium, '2026-12-01', 'Water seepage at the podium slab', 'MAJOR', 'Podium level P1');
  ids.c2 = await complaint(ids.pPodium, '2026-12-02', 'Cracked lobby tile', 'MINOR', 'Lobby');
  ids.c3 = await complaint(ids.pPodium, '2026-12-03', 'Door closer broken', 'MINOR', 'Door D4');
  ids.c4 = await complaint(ids.pPodium, '2026-12-04', 'Fire alarm panel fault', 'CRITICAL', 'Fire control room');
  ids.c5 = await complaint(ids.pPodium, '2026-11-25', 'Paint touch-up at the entrance', 'MINOR', 'Entrance');
  ids.c6 = await complaint(ids.pTower, istDay(-1) < ids.towerEffective ? ids.towerEffective : istDay(-1), 'Loose handrail on stair 2', 'MINOR', 'Stair 2');
  await dl('QCE', `/complaints/${ids.c2}/assign`, { responsibleType: 'SUBCONTRACTOR', partnerId: ids.partner });
  await dl('QCE', `/complaints/${ids.c3}/assign`, { responsibleType: 'OWN_CREW' });
  await dl('SE', `/complaints/${ids.c3}/rectify`, { note: 'Closer replaced and adjusted', fileId: ids.photos[0] });
  await dl('QCE', `/complaints/${ids.c5}/assign`, { responsibleType: 'OWN_CREW' });
  await dl('SE', `/complaints/${ids.c5}/rectify`, { note: 'Entrance wall repainted', fileId: ids.photos[1] });
  await dl('QCE', `/complaints/${ids.c5}/verify`, { accept: true });
  ids.claim = (await dl('PM', `/periods/${ids.pPodium}/claims`, { assetId: ids.fcu, claimedOn: '2026-12-05', description: 'Fan motor noise under warranty' })).id;
  const d2 = db();
  try { d2.prepare('UPDATE dlp_complaints SET due_at = ? WHERE id = ?').run(new Date(Date.now() - 2 * 86_400_000).toISOString(), ids.c4); } finally { d2.close(); }
  ids.closureA = (await as('PM', 'post', '/close/closures', { projectId: ids.projectA })).id;
  return { tag, T, c, u, as, today: istDay(0), ...ids };
}
