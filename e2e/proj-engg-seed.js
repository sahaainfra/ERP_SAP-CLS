import { DatabaseSync } from 'node:sqlite';
import { api, company } from './cls-page-helpers.js';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
export const GEO = JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { name: 'Gate 1' }, geometry: { type: 'Point', coordinates: [73.851, 18.521] } }] });
export const TINY = `data:image/png;base64,${PNG.toString('base64')}`;

/** Synthetic GIS, Project 360, drawing, transmittal and RFI data for the CLS checks of P331-P340 (parts 10.07, 10.08, 11.01, 11.02). The recipes are those of e2e/gis.spec.js, e2e/project360.spec.js,
 * e2e/engg.spec.js and e2e/rfi.spec.js.
 * Users: the project manager, a site engineer, a quantity surveyor (reads Project 360, the map and the RFIs), two document controllers, the design coordinator, a quality control engineer (reads the
 * drawings, not the transmittals), the construction manager (reads the transmittals) and a business developer (none of these rights).
 * Projects: "Ring road package 2" in execution (25,00,00,00,000 contract, milestone M1 overdue, a critical risk and an open issue, the chainage CH0) and "Flyover at the junction" in mobilisation.
 * GIS of the ring road: the layer "Site boundary and gates" approved and live, and the overlay "Site plan rev A" still a draft.
 * Drawings of the ring road: STR-101 "Pier 4 reinforcement layout" issued for construction (revision A, a file, approved by document control, design and the project manager) with a controlled copy
 * for the site engineer, and STR-102 "Abutment details" issued for approval (P1, sent). A draft transmittal to Mehta Associates with STR-101. An RFI sent by the site engineer, critical, its ball with design.
 * Returns the ids. */
export async function projEnggSeed(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase();
  const U = (k) => `${t}-${k}`;
  const day = (n) => new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
  const db = new DatabaseSync('data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 8000;');
  const users = [['pm', 'PM', 'Manoj Manager'], ['se', 'SE', 'Suresh Engineer'], ['qs', 'QS', 'Qadir Surveyor'], ['doc1', 'DOC', 'Divya Documents'], ['doc2', 'DOC', 'Dev Documents'], ['des', 'DESIGN', 'Deepa Design'],
    ['qce', 'QCE', 'Kiran Quality'], ['cm', 'CM', 'Charan Construction'], ['bd', 'BD', 'Bala Business']];
  for (const [k, role, name] of users) db.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, U(k), name, JSON.stringify([role]), `${U(k)}@example.com`);
  const mk = (pc, name, state) => {
    const id = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type) VALUES (?, ?, ?, 'ROAD')").run(c, pc, name).lastInsertRowid);
    db.prepare("INSERT INTO proj_projects (company_id, project_id, lifecycle_state, pm_user, contract_value, start_date, scheduled_completion, created_by) VALUES (?, ?, ?, ?, 2500000000, '2026-01-10', '2027-09-30', 'e2e')").run(c, id, state, U('pm'));
    return id;
  };
  const projectCode = `${code}-A`;
  const id = mk(projectCode, 'Ring road package 2', 'EXECUTION'); const other = mk(`${code}-B`, 'Flyover at the junction', 'MOBILISATION');
  const ms = db.prepare("INSERT INTO proj_milestones (company_id, project_id, code, name, planned_date, milestone_status, created_by) VALUES (?, ?, ?, ?, ?, 'PLANNED', 'e2e')");
  ms.run(c, id, 'M1', 'Mobilisation complete', day(-20)); ms.run(c, id, 'M2', 'Earthwork complete', day(60)); ms.run(c, other, 'M1', 'Site handed over', day(40));
  db.prepare("INSERT INTO proj_locations (company_id, project_id, loc_type, code, name, chainage_from, chainage_to, lat, lng, created_by) VALUES (?, ?, 'CHAINAGE', 'CH0', 'Chainage 0', 0, 1000, 18.52, 73.85, 'e2e')").run(c, id);
  db.close();
  const as = (role, user) => (m, p, d) => api(request, c, role, U(user), m, p, d);
  const PM = as('PM', 'pm'); const SE = as('SE', 'se'); const DOC = as('DOC', 'doc1');
  const decide = async (role, user, instanceId) => {
    const tk = (await api(request, c, role, U(user), 'get', '/workflow/tasks?mine=assigned')).rows.find((x) => x.instance.id === instanceId);
    await api(request, c, role, U(user), 'post', `/workflow/tasks/${tk.id}/act`, { action: 'approve', comment: 'checked' });
  };
  // the health of Project 360: a critical risk and an open issue
  await PM('post', '/proj/risks', { projectId: id, rtype: 'RISK', title: 'Monsoon delays concreting', category: 'TECHNICAL', ownerUser: U('se'), probability: 4, impactCost: 5, impactTime: 3, strategy: 'MITIGATE', exposureCost: { min: '2000000', mostLikely: '5000000', max: '9000000' }, actions: [{ description: 'Order rain covers', ownerUser: U('se'), dueDate: day(10) }] });
  await PM('post', '/proj/issues', { projectId: id, title: 'Tower crane breakdown', priority: 'HIGH', ownerUser: U('se'), dueDate: day(-2) });
  // GIS: a live layer and a draft overlay
  await SE('post', '/proj/gis/layers/import', { projectId: id, name: 'Site boundary and gates', ltype: 'BOUNDARY', format: 'geojson', content: GEO });
  const layer = (await SE('get', `/proj/gis/layers?projectId=${id}`))[0];
  await SE('post', `/proj/gis/layers/${layer.id}/submit`, {});
  await decide('PM', 'pm', (await SE('get', `/proj/gis/layers?projectId=${id}`))[0].workflowInstanceId);
  const overlay = await SE('post', '/proj/gis/overlays', { projectId: id, name: 'Site plan rev A', imageUrl: TINY, bounds: [[18.5, 73.83], [18.55, 73.88]], opacity: 70 });
  // drawings: STR-101 issued for construction with a copy for the site engineer, STR-102 for approval
  const str = await DOC('post', '/engg/drawings', { projectId: id, drawingNo: `${code}-STR-101`, title: 'Pier 4 reinforcement layout', discipline: 'STRUCTURAL', packageName: 'Substructure', plannedReceipt: day(-2), revision: { label: 'A', statusCode: 'IFC', changeNote: 'First issue' } });
  const file = async (revisionId, name) => {
    const r = await request.post('/api/v1/core/files', { headers: { 'x-erp-user': U('doc1'), 'x-erp-roles': 'DOC', 'x-erp-company': String(c) }, multipart: { entity: 'engg_drawing_revision', entityId: String(revisionId), file: { name, mimeType: 'image/png', buffer: PNG } } });
    if (r.status() !== 201) throw new Error(`file upload ${r.status()}: ${await r.text()}`);
  };
  await file(str.revisions[0].id, 'pier4-a.png');
  await DOC('post', `/engg/revisions/${str.revisions[0].id}/submit`, {});
  const wf = (await DOC('get', `/engg/drawings/${str.id}`)).revisions[0].workflowInstanceId;
  await decide('DOC', 'doc2', wf); await decide('DESIGN', 'des', wf); await decide('PM', 'pm', wf);
  await DOC('post', `/engg/drawings/${str.id}/distribute`, { revisionId: str.revisions[0].id, holders: [{ user: U('se') }] });
  const ifa = await DOC('post', '/engg/drawings', { projectId: id, drawingNo: `${code}-STR-102`, title: 'Abutment details', discipline: 'CIVIL', revision: { label: 'P1', statusCode: 'IFA', changeNote: 'For approval' } });
  await file(ifa.revisions[0].id, 'abutment.png');
  await DOC('post', `/engg/revisions/${ifa.revisions[0].id}/submit`, {});
  const tx = await DOC('post', '/engg/transmittals', { projectId: id, direction: 'OUT', party: 'Mehta Associates', purpose: 'FOR_INFORMATION', coverNote: 'For your records', dueOn: day(14), items: [{ drawingId: str.id, revisionId: str.revisions[0].id, copies: 1 }] });
  // an RFI on the critical path, sent; the ball with design
  const rfi = await SE('post', '/engg/rfis', { projectId: id, subject: 'Sleeve clashes with beam B12 bars', question: 'The 150 mm sleeve at grid C-4 cuts the bottom bars of beam B12. How are the bars to be arranged?', discipline: 'STRUCTURAL', priority: 'HIGH', requiredBy: day(5), activityRef: 'A1010 Beam B12 reinforcement', activityCritical: true, timeImpactFlag: true });
  await SE('post', `/engg/rfis/${rfi.id}/submit`, {});
  return { c, U, id, other, projectCode, layer: layer.id, overlay: overlay.id, str: str.id, strNo: `${code}-STR-101`, ifa: ifa.id, ifaNo: `${code}-STR-102`, tx: tx.id, rfi: rfi.id, decide, day };
}
