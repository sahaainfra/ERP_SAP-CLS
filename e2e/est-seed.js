import { DatabaseSync } from 'node:sqlite';
import { api, company } from './cls-page-helpers.js';

const dayIST = (n = 0) => new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);

/** Synthetic estimation and take-off data for the CLS checks of P291-P300 (parts 09.01, 09.02). Users: two estimation managers, a quantity surveyor (prepares the take-off and the BBS), the design lead (releases
 * them). Items: cement (MT), coarse sand (CUM), TMT steel (MT) and the RCC M25 work item (cement 0.4 MT with 2 % wastage, sand 0.42 CUM with 5 % per CUM). A project, Alpha towers.
 * Estimates for the project: one with two items built up from components (v1), its version 2 (the columns 100 -> 120 CUM, a new item C.1), and an empty draft.
 * Take-off (drawing STR-A-201): R0 released (columns C1 4 x 0.45 x 0.3 x 3.2 = 1.728 CUM, beams B1 6 x 5 x 0.3 x 0.45 = 4.05 CUM, both M25) and R1 for drawing revision B (8 beams, 5.4 CUM), a draft.
 * BBS (drawing STR-GF-101, member C1, IS 2502 shapes, the company's bend deductions): B1 12 mm shape 00 a = 6 m, 10 members x 10 bars = 532.8 kg; S1 8 mm shape 51 a = 0.3 b = 0.45, 30 stirrups,
 * cut 1.612 m; 551.902 kg, released; a second schedule (member B2) a draft without lines. The figures are those of the take-off golden case of e2e/mto.spec.js. Returns the ids. */
export async function estSeed(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase();
  const u = Object.fromEntries(['est', 'est2', 'qs', 'des'].map((k) => [k, `${t}-${k}`]));
  const db = new DatabaseSync('data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 8000;');
  for (const [k, role, name] of [['est', 'EST', 'Esha Estimation'], ['est2', 'EST', 'Eknath Estimation'], ['qs', 'QS', 'Qadir Surveyor'], ['des', 'DESIGN', 'Deepa Design']]) db.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, u[k], name, JSON.stringify([role]), `${u[k]}@example.com`);
  const cat = Number(db.prepare("INSERT INTO mdm_item_categories (company_id, code, name, code_prefix, item_types_json, attribute_template_json, steward_role, category_status) VALUES (?, 'MTE', 'MTO test', 'MTE', '[]', '[]', 'EST', 'ACTIVE')").run(c).lastInsertRowid);
  const item = (ic, name, type, uom) => Number(db.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from, item_status, search_text) VALUES (?, ?, ?, ?, ?, ?, '2026-01-01', 'ACTIVE', ?)").run(c, `${code}-${ic}`, name, type, cat, uom, name.toLowerCase()).lastInsertRowid);
  const it = { cement: item('CEM', 'Cement OPC 53', 'MATERIAL', 'MT'), sand: item('SND', 'Coarse sand', 'MATERIAL', 'CUM'), steel: item('STL', 'TMT steel Fe 500D', 'MATERIAL', 'MT'), m25: item('M25', 'RCC M25 concrete', 'WORK_ITEM', 'CUM') };
  for (const [cid, q, uom, w, n] of [[it.cement, 400, 'MT', 20000, 1], [it.sand, 420, 'CUM', 50000, 2]]) db.prepare('INSERT INTO mdm_item_resources (company_id, parent_item_id, component_item_id, qty_per_unit, uom, wastage_pct, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)').run(c, it.m25, cid, q, uom, w, n);
  const project = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type) VALUES (?, ?, 'Alpha towers', 'BUILDING')").run(c, `${code}P`).lastInsertRowid);
  db.close();
  const decide = async (roles, user, instanceId) => {
    const tk = (await api(request, c, roles, user, 'get', '/workflow/tasks?mine=assigned')).rows.find((x) => x.instance.id === instanceId);
    await api(request, c, roles, user, 'post', `/workflow/tasks/${tk.id}/act`, { action: 'approve', comment: 'checked against the drawing' });
  };
  const E = (m, p, d) => api(request, c, 'EST', u.est, m, p, d);
  const Q = (m, p, d) => api(request, c, 'QS', u.qs, m, p, d);
  // estimates
  const comp = (type, itemId, description, uom, qty, rate) => ({ type, itemId, description, uom, qty, rate });
  const row = (s, sn, no, d, uom, q, mk, components) => ({ sectionCode: s, sectionName: sn, itemNo: no, description: d, uom, qty: q, clientRate: null, workItemId: null, mode: 'MANUAL', analysisId: null, costRate: null, markupPct: mk, notes: null, components });
  const cols = (q) => row('A', 'Concrete', 'A.1', 'RCC M25 in columns', 'CUM', q, '12', [comp('MATERIAL', it.cement, 'Cement OPC 53', 'MT', '0.4', '7000'), comp('MATERIAL', it.sand, 'Coarse sand', 'CUM', '0.42', '1500'), comp('LABOUR', null, 'Mason gang', 'DAY', '0.5', '900')]);
  const rebar = row('B', 'Reinforcement', 'B.1', 'Reinforcement Fe 500D', 'MT', '10', '10', [comp('MATERIAL', it.steel, 'TMT steel Fe 500D', 'MT', '1.02', '62000'), comp('EQUIPMENT', null, 'Bar bending machine', 'HR', '6', '250')]);
  const e1 = await E('post', '/est/estimates', { projectId: project, title: 'Alpha towers, superstructure', basisDate: dayIST(-5), region: 'MH', hoOverheadPct: '2', contingencyPct: '1', escalationPct: '0', gstPct: '18' });
  await E('put', `/est/estimates/${e1.id}/items`, { items: [cols('100'), rebar], version: (await E('get', `/est/estimates/${e1.id}`)).rowVersion });
  const v2 = await E('post', `/est/estimates/${e1.id}/versions`, {});
  const plaster = row('C', 'Finishes', 'C.1', 'Cement plaster 12 mm', 'SQM', '800', '15', [comp('LABOUR', null, 'Plasterer gang', 'DAY', '0.05', '1100')]);
  await E('put', `/est/estimates/${v2.id}/items`, { items: [cols('120'), rebar, plaster], version: (await E('get', `/est/estimates/${v2.id}`)).rowVersion });
  const empty = await E('post', '/est/estimates', { projectId: project, title: 'Alpha towers, external works', basisDate: dayIST(0), region: 'MH', hoOverheadPct: '0', contingencyPct: '0', escalationPct: '0', gstPct: '18' });
  // take-off: R0 released, R1 for drawing revision B
  const line = (ref, d, loc, n, l, b, h) => ({ boqItemRef: ref, description: d, location: loc, template: 'CONCRETE_VOLUME', workItemId: it.m25, materialItemId: null, spec: null, nos: n, length: l, breadth: b, height: h, deduction: '0', quantity: null, uom: null });
  const to = await Q('post', '/est/takeoffs', { kind: 'TAKEOFF', discipline: 'CIVIL', title: 'Tower A superstructure', projectId: project, drawingRef: 'STR-A-201', drawingRev: 'A' });
  await Q('put', `/est/takeoffs/${to.id}/lines`, { lines: [line('B.1', 'Columns C1', 'Grid A1', '4', '0.45', '0.3', '3.2'), line('B.1', 'Beams B1', 'Grid A2', '6', '5', '0.3', '0.45')], version: (await Q('get', `/est/takeoffs/${to.id}`)).rowVersion });
  await Q('post', `/est/takeoffs/${to.id}/submit`, {});
  await decide('DESIGN', u.des, (await Q('get', `/est/takeoffs/${to.id}`)).workflowInstanceId);
  const r1 = await Q('post', `/est/takeoffs/${to.id}/amend`, { drawingRev: 'B', reason: 'drawing revision B: two more beams' });
  await Q('put', `/est/takeoffs/${r1.id}/lines`, { lines: [line('B.1', 'Columns C1', 'Grid A1', '4', '0.45', '0.3', '3.2'), line('B.1', 'Beams B1', 'Grid A2', '8', '5', '0.3', '0.45')], version: (await Q('get', `/est/takeoffs/${r1.id}`)).rowVersion });
  // bar bending schedules
  const bbs = await Q('post', '/est/bbs', { title: 'Columns C1, ground floor', projectId: project, drawingRef: 'STR-GF-101', drawingRev: 'A', member: 'C1' });
  await Q('put', `/est/bbs/${bbs.id}/lines`, { lines: [{ member: 'C1', barMark: 'B1', dia: 12, shapeCode: '00', a: '6', b: null, c: null, d: null, membersCount: 10, barsEach: 10 }, { member: 'C1', barMark: 'S1', dia: 8, shapeCode: '51', a: '0.3', b: '0.45', c: null, d: null, membersCount: 30, barsEach: 1 }], version: (await Q('get', `/est/bbs/${bbs.id}`)).rowVersion });
  await Q('post', `/est/bbs/${bbs.id}/submit`, {});
  await decide('DESIGN', u.des, (await Q('get', `/est/bbs/${bbs.id}`)).workflowInstanceId);
  const bbsDraft = await Q('post', '/est/bbs', { title: 'Beams B2, first floor', projectId: project, drawingRef: 'STR-FF-102', drawingRev: null, member: 'B2' });
  return { c, u, it, project, estimates: { v1: e1.id, v2: v2.id, empty: empty.id }, takeoffs: { r0: to.id, r1: r1.id }, bbs: { released: bbs.id, draft: bbsDraft.id }, decide };
}
