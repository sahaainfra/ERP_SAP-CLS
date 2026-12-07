import { DatabaseSync } from 'node:sqlite';
import { api, company } from './cls-page-helpers.js';

/** Synthetic project structure, BOQ, team and stakeholder data for the CLS checks of P311-P320 (parts 10.03, 10.04, 10.05). The recipes are those of e2e/structure.spec.js, e2e/boq.spec.js and
 * e2e/meetings.spec.js. Users: two project managers, the project director, a planner, two quantity surveyors, an estimator, the commercial manager, a site engineer (the project-scoped reader), a business
 * developer (no project rights) and a user who is not yet in the team. A road project with the WBS 1 Earthwork and 2 Pavement; the locations BLK-A (building) with its floor BLK-A-F1 and the chainage CH-0-5
 * (0 to 5,000 m); the work packages WP-EW (self, on 1) and WP-PV (subcontract, on 2). The client's BOQ imported as a tender version (1.01 Excavation in soil 1,200 CUM at 185.50, 1.02 Embankment 850 CUM at
 * 310.25, 2.01 DBM 95 CUM at 9,250.75, 2.02 BC 40 CUM at 9,890.00: 17,60,733.75 in all), 1.01 and 1.02 mapped to 1 Earthwork, a norm on 1.01; the contract version made from it, sent by the estimator
 * and approved by the quantity surveyor, the commercial manager and the project manager (frozen). A team member asked for (waiting). Two stakeholders and one line of the communication matrix. Returns the ids. */
export async function projBoqSeed(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase();
  const U = (k) => `${t}-${k}`;
  const db = new DatabaseSync('data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 8000;');
  const users = [['pm', 'PM', 'Manoj Manager'], ['pm2', 'PM', 'Meera Manager'], ['pd', 'PD', 'Padma Director'], ['plan', 'PLAN', 'Pooja Planner'], ['qs', 'QS', 'Qadir Surveyor'], ['qs2', 'QS', 'Quila Surveyor'],
    ['est', 'EST', 'Esha Estimation'], ['com', 'COMMGR', 'Chandra Commercial'], ['se', 'SE', 'Suresh Engineer'], ['bd', 'BD', 'Bala Business'], ['newbie', null, 'Naveen Newbie']];
  for (const [k, role, name] of users) db.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, U(k), name, JSON.stringify(role ? [role] : []), `${U(k)}@example.com`);
  const projectCode = `${code}-R`;
  const id = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type) VALUES (?, ?, 'Ring road package 2', 'ROAD')").run(c, projectCode).lastInsertRowid);
  db.prepare("INSERT INTO proj_projects (company_id, project_id, created_by) VALUES (?, ?, 'e2e')").run(c, id);
  const w = (wc, name) => Number(db.prepare("INSERT INTO proj_wbs (company_id, project_id, code, name, level, weight, created_by) VALUES (?, ?, ?, ?, 1, 500000, 'e2e')").run(c, id, wc, name).lastInsertRowid);
  const wbs = { earth: w('1', 'Earthwork'), pave: w('2', 'Pavement') };
  db.close();
  const as = (role, user) => (m, p, d) => api(request, c, role, U(user), m, p, d);
  const PLAN = as('PLAN', 'plan'); const QS = as('QS', 'qs'); const EST = as('EST', 'est'); const PM = as('PM', 'pm');
  const decide = async (role, user, instanceId) => {
    const tk = (await api(request, c, role, U(user), 'get', '/workflow/tasks?mine=assigned')).rows.find((x) => x.instance.id === instanceId);
    await api(request, c, role, U(user), 'post', `/workflow/tasks/${tk.id}/act`, { action: 'approve', comment: 'checked' });
  };
  // locations: a block with a floor; a chainage
  const block = await PLAN('post', `/proj/locations?projectId=${id}`, { parentId: null, type: 'BUILDING', code: 'BLK-A', name: 'Toll plaza building A' });
  await PLAN('post', `/proj/locations?projectId=${id}`, { parentId: block.id, type: 'FLOOR', code: 'BLK-A-F1', name: 'Ground floor' });
  await PLAN('post', `/proj/locations?projectId=${id}`, { parentId: null, type: 'CHAINAGE', code: 'CH-0-5', name: 'km 0 to 5', chainageFrom: 0, chainageTo: 5000 });
  // work packages
  const wpEw = await PLAN('post', '/proj/work-packages', { projectId: id, code: 'WP-EW', name: 'Earthwork by own gangs', type: 'SELF', wbsIds: [wbs.earth], ownerUser: null });
  await PLAN('post', '/proj/work-packages', { projectId: id, code: 'WP-PV', name: 'Pavement by subcontract', type: 'SUBCONTRACT', wbsIds: [wbs.pave], ownerUser: null });
  // the client's BOQ imported as a tender version
  const rows = [['1.01', 'Earthwork', 'Excavation in soil', '1200', '185.50'], ['1.02', 'Earthwork', 'Embankment with approved material', '850', '310.25'], ['2.01', 'Pavement', 'Dense bituminous macadam 50 mm', '95', '9250.75'], ['2.02', 'Pavement', 'Bituminous concrete 30 mm', '40', '9890.00']]
    .map(([itemCode, section, description, qty, rate], i) => ({ row: i + 2, bill: 'Bill 1 Roadwork', section, itemCode, description, uom: 'CUM', qty, rate }));
  const imported = await QS('post', '/proj/versions/import', { projectId: id, vtype: 'TENDER', name: 'Client BOQ, package 2', rows, commit: true });
  const tender = imported.version.id;
  const lines = (await QS('get', `/proj/versions/${tender}/lines`));
  const lineOf = (ic) => (lines.rows ?? lines.lines ?? lines).find((l) => (l.itemCode ?? l.code) === ic);
  await QS('post', `/proj/versions/${tender}/mapping/bulk`, { lineIds: [lineOf('1.01').id, lineOf('1.02').id], wbsId: wbs.earth });
  await QS('put', `/proj/boq-lines/${lineOf('1.01').id}/norms`, { norms: [{ type: 'EQUIPMENT', description: 'Excavator 1.0 cum', uom: 'HR', qtyPerUnit: '0.05' }] });
  // the contract version, frozen
  const contract = await QS('post', '/proj/versions', { projectId: id, vtype: 'CONTRACT', name: 'Contract BOQ', from: 'VERSION', sourceVersionId: tender });
  await EST('post', `/proj/versions/${contract.id}/submit`, {});
  const inst = (await EST('get', `/proj/versions/${contract.id}`)).workflowInstanceId;
  await decide('QS', 'qs', inst); await decide('COMMGR', 'com', inst); await decide('PM', 'pm', inst);
  // the team and the stakeholders
  const day = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
  await PM('post', '/proj/team', { projectId: id, username: U('newbie'), projectRole: 'QS', fromDate: day, reason: 'The quantity surveyor of this project' });
  const pwd = await PM('post', '/proj/stakeholders', { projectId: id, skind: 'CLIENT', organisation: 'Public Works Department', name: 'A. Joshi', roleTitle: 'Executive engineer', influence: 'HIGH', interest: 'HIGH', email: 'a.joshi@pwd.example' });
  await PM('post', '/proj/stakeholders', { projectId: id, skind: 'COMMUNITY', organisation: 'Gram panchayat Wagholi', name: 'S. Pawar', influence: 'LOW', interest: 'HIGH' });
  await PM('post', '/proj/comm-matrix', { projectId: id, info: 'Weekly progress report', stakeholderId: pwd.id, frequency: 'WEEKLY', channel: 'EMAIL' });
  return { c, U, id, projectCode, wbs, wp: wpEw.id, tender, contract: contract.id, lineOf, decide };
}
