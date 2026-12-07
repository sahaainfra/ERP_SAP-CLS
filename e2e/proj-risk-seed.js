import { DatabaseSync } from 'node:sqlite';
import { api, company } from './cls-page-helpers.js';

/** Synthetic meeting, risk, issue and GIS data for the CLS checks of P321-P330 (parts 10.05, 10.06, 10.07). The recipes are those of e2e/meetings.spec.js, e2e/risk.spec.js and e2e/gis.spec.js.
 * Users: two project managers, the project director, a planner, a site engineer (the minute-taker and risk owner), the commercial manager (reads the meetings), a director (reads the risks and
 * issues), a quantity surveyor (reads the map) and a business developer (no project rights). A road project with the main camp (a circle of 300 m) and the chainages CH0 (0 to 1,000 m), CH1 (1,000 to 2,000) and CH2 (2,000 to 3,000), each placed on the map.
 * Meetings: "Weekly progress meeting 12" issued by the chair (the project manager) with one action owned by the planner, due in three days (a task); "Coordination with the consultant" still a draft.
 * Risks: the contingency pool 1,00,00,000; "Monsoon delays the foundation concreting" (4 × 5 = 20, critical, most likely 50,00,000: EMV 35,00,000 at 70 %) with a trigger on rainfall at 100 mm and an
 * action, and "Cement price rises" (2 × 3 = 6, medium, most likely 10,00,000: EMV 3,00,000 at 30 %); EMV 38,00,000 in all. Issue "Tower crane breakdown" (high, open). Progress of Earthwork: CH0 100 %,
 * CH1 50 %, CH2 0 % (50 % of the 3,000 m). Returns the ids. */
export async function projRiskSeed(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase();
  const U = (k) => `${t}-${k}`;
  const db = new DatabaseSync('data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 8000;');
  const users = [['pm', 'PM', 'Manoj Manager'], ['pm2', 'PM', 'Meera Manager'], ['pd', 'PD', 'Padma Director'], ['plan', 'PLAN', 'Pooja Planner'], ['se', 'SE', 'Suresh Engineer'], ['qs', 'QS', 'Qadir Surveyor'], ['dir', 'DIR', 'Devika Director'], ['com', 'COMMGR', 'Chandra Commercial'], ['bd', 'BD', 'Bala Business']];
  for (const [k, role, name] of users) db.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, U(k), name, JSON.stringify([role]), `${U(k)}@example.com`);
  const projectCode = `${code}-R`;
  const id = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type) VALUES (?, ?, 'Ring road package 2', 'ROAD')").run(c, projectCode).lastInsertRowid);
  db.prepare("INSERT INTO proj_projects (company_id, project_id, created_by) VALUES (?, ?, 'e2e')").run(c, id);
  db.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name, status, latitude, longitude, geofence_type, geofence_radius_m) VALUES (?, ?, 'MAIN', 'Main camp', 'ACTIVE', 18.52, 73.85, 'CIRCLE', 300)").run(c, id);
  const loc = (lc, from, to, lat, lng) => Number(db.prepare("INSERT INTO proj_locations (company_id, project_id, loc_type, code, name, chainage_from, chainage_to, lat, lng, created_by) VALUES (?, ?, 'CHAINAGE', ?, ?, ?, ?, ?, ?, 'e2e')").run(c, id, lc, `Chainage ${lc}`, from, to, lat, lng).lastInsertRowid);
  const locs = { CH0: loc('CH0', 0, 1000, 18.52, 73.85), CH1: loc('CH1', 1000, 2000, 18.525, 73.855), CH2: loc('CH2', 2000, 3000, 18.53, 73.86) };
  db.close();
  const as = (role, user) => (m, p, d) => api(request, c, role, U(user), m, p, d);
  const PM = as('PM', 'pm'); const SE = as('SE', 'se'); const PLAN = as('PLAN', 'plan');
  const decide = async (role, user, instanceId) => {
    const tk = (await api(request, c, role, U(user), 'get', '/workflow/tasks?mine=assigned')).rows.find((x) => x.instance.id === instanceId);
    await api(request, c, role, U(user), 'post', `/workflow/tasks/${tk.id}/act`, { action: 'approve', comment: 'checked' });
  };
  const day = (n) => new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
  // meetings: one issued with an action, one draft
  const issued = await SE('post', '/proj/meetings', { projectId: id, mtype: 'WEEKLY_PROGRESS', title: 'Weekly progress meeting 12', meetingDate: day(0), location: 'Site office', chairUser: U('pm'), minuteTaker: U('se'),
    attendees: [{ kind: 'INTERNAL', user: U('se'), name: U('se'), present: true }, { kind: 'EXTERNAL', name: 'R. Kulkarni', organisation: 'Consultant', present: true }], agenda: [{ title: 'Progress against the look-ahead' }],
    minutes: 'The earthwork is four days behind; a second excavator was agreed with the consultant for ten days.', decisions: [{ text: 'Add a second excavator for ten days' }],
    actions: [{ description: 'Mobilise the second excavator', ownerUser: U('plan'), dueDate: day(3), priority: 'HIGH' }] });
  await SE('post', `/proj/meetings/${issued.id}/submit`, {});
  await decide('PM', 'pm', (await SE('get', `/proj/meetings/${issued.id}`)).workflowInstanceId);
  const draft = await SE('post', '/proj/meetings', { projectId: id, mtype: 'COORDINATION', title: 'Coordination with the consultant', meetingDate: day(1), chairUser: U('pm'), minuteTaker: U('se'), attendees: [], agenda: [], decisions: [], actions: [] });
  // risks, the pool and an issue
  await PM('put', '/proj/risk-settings', { projectId: id, contingencyPool: '10000000' });
  const risk = (over) => ({ projectId: id, rtype: 'RISK', title: 'Monsoon delays the foundation concreting', cause: 'Heavy rainfall in July', effect: 'Concreting stops for weeks', category: 'TECHNICAL', ownerUser: U('se'), probability: 4, impactCost: 5, impactTime: 3, strategy: 'MITIGATE',
    exposureCost: { min: '2000000', mostLikely: '5000000', max: '9000000' }, exposureDays: { min: 5, mostLikely: 20, max: 40 }, actions: [{ description: 'Order rain covers and a dewatering pump', ownerUser: U('plan'), dueDate: day(10) }], triggers: [{ name: 'Rainfall', indicator: 'mm in 24 hours', comparator: 'GTE', threshold: 100, unit: 'mm' }], ...over });
  const critical = await SE('post', '/proj/risks', risk({}));
  const medium = await SE('post', '/proj/risks', risk({ title: 'Cement price rises', category: 'COMMERCIAL', probability: 2, impactCost: 2, impactTime: 3, strategy: 'ACCEPT', actions: [], triggers: [], exposureCost: { min: '500000', mostLikely: '1000000', max: '1500000' } }));
  const issue = await SE('post', '/proj/issues', { projectId: id, title: 'Tower crane breakdown', priority: 'HIGH', ownerUser: U('se'), dueDate: day(7), impactCost: '150000', impactTime: 4, description: 'The gearbox failed during the morning lift.' });
  // progress of the earthwork along the chainage
  for (const [lc, pct] of [['CH0', '100'], ['CH1', '50'], ['CH2', '0']]) await PLAN('post', '/proj/gis/progress', { projectId: id, locationId: locs[lc], activity: 'Earthwork', pct, asOf: day(0) });
  return { c, U, id, projectCode, locs, meeting: issued.id, draft: draft.id, critical: critical.id, medium: medium.id, issue: issue.id, decide, day };
}
