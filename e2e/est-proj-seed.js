import { DatabaseSync } from 'node:sqlite';
import { api, company } from './cls-page-helpers.js';

/** Synthetic estimation review and project master data for the CLS checks of P301-P310 (parts 09.03, 10.01, 10.02, 10.03). The recipes are those of e2e/review.spec.js, e2e/project.spec.js,
 * e2e/baseline.spec.js and e2e/structure.spec.js. Users: an estimator, the commercial manager, the director, a quantity surveyor, the project controls manager, the project director, two project managers,
 * a planner, a site engineer. Partners: a client and a consultant.
 * Estimate (part 09.03): PCC 1:4:8 100 CUM at 5,000 + 20 %, reinforcement 20 MT of steel at 60,000 + bar bending 4,000 per MT + 10 %, cleaning 10 LS at 100; GST 18 %, bid price 23,70,620.00, the discount
 * threshold 2 %. Awards (part 10.02): two awarded tenders each with its approved award and approved estimate (A.1 120,000 CUM at 185.50, A.2 85,000 CUM at 310.25, B.1 9,500 CUM at 9,250.75; contract value
 * 9,72,00,000.00); the first made into a project and a baseline pack signed by estimation, the commercial manager and the project director; the second left for Project from Award. A project in set-up made with
 * the wizard's body and sent for activation. Two plain projects for the WBS, the first started from the building template. Returns the ids. */
export async function estProjSeed(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase();
  const U = (k) => `${t}-${k}`;
  const db = new DatabaseSync('data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 8000;');
  const users = [['est', 'EST', 'Esha Estimation'], ['com', 'COMMGR', 'Chandra Commercial'], ['dir', 'DIR', 'Dinesh Director'], ['qs', 'QS', 'Qadir Surveyor'], ['pcm', 'PCMGR', 'Prakash Controls'], ['pd', 'PD', 'Padma Director'],
    ['pm', 'PM', 'Manoj Manager'], ['pm2', 'PM', 'Meera Manager'], ['plan', 'PLAN', 'Pooja Planner'], ['se', 'SE', 'Suresh Engineer'], ['bd', 'BD', 'Bala Business']];
  for (const [k, role, name] of users) db.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, U(k), name, JSON.stringify([role]), `${U(k)}@example.com`);
  const partner = (pc, name, role) => { const id = Number(db.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, name_key, constitution, partner_status, steward_role, created_by, source_type) VALUES (?, ?, ?, ?, 'PRIVATE_LIMITED', 'ACTIVE', 'COMMGR', 'e2e', 'e2e')").run(c, pc, name, `${name.toLowerCase()} ${t}`).lastInsertRowid); db.prepare('INSERT INTO mdm_partner_roles (company_id, partner_id, partner_role) VALUES (?, ?, ?)').run(c, id, role); return id; };
  const client = partner(`${code}C1`, 'Public Works Department', 'CLIENT'); partner(`${code}E1`, 'Mott Engineers', 'CONSULTANT');
  const cat = Number(db.prepare("INSERT INTO mdm_item_categories (company_id, code, name, code_prefix, item_types_json, attribute_template_json, steward_role, category_status) VALUES (?, 'RVE', 'Review test', 'RVE', '[]', '[]', 'EST', 'ACTIVE')").run(c).lastInsertRowid);
  const steel = Number(db.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from, item_status, search_text) VALUES (?, ?, 'TMT steel Fe 500D', 'MATERIAL', ?, 'MT', '2026-01-01', 'ACTIVE', 'tmt steel')").run(c, `${code}-STL`, cat).lastInsertRowid);
  const estProject = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type) VALUES (?, ?, 'Alpha towers', 'BUILDING')").run(c, `${code}P`).lastInsertRowid);
  // two awarded tenders, each with its approved award and approved estimate (the figures of 08.03 and 09.03 in their tables)
  const value = 97_200_000_00;
  const award = (n) => {
    const tid = Number(db.prepare("INSERT INTO tdr_tenders (company_id, doc_no, doc_date, client_partner_id, name_of_work, location, est_cost_minor, bid_type, period_months, owner, stage, status, created_by) VALUES (?, ?, '2026-06-01', ?, ?, 'Pune', ?, 'ITEM_RATE', 24, ?, 'AWARDED', 'APPROVED', 'e2e')").run(c, `${code}-TDR-${n}`, client, `Four-laning of NH-48, package ${n + 2}`, value, U('est')).lastInsertRowid);
    db.prepare("INSERT INTO tdr_awards (company_id, doc_no, doc_date, tender_id, outcome, loa_no, loa_date, awarded_value_minor, status, created_by) VALUES (?, ?, '2026-10-20', ?, 'WON', ?, '2026-10-25', ?, 'APPROVED', 'e2e')").run(c, `${code}-AW-${n}`, tid, `LOA/${code}/${n}`, value);
    const eid = Number(db.prepare("INSERT INTO est_estimates (company_id, doc_no, version_no, title, tender_id, basis_date, region_code, ho_overhead_pct, contingency_pct, escalation_pct, gst_pct, direct_cost, indirect_cost, overhead_amount, risk_amount, contingency_amount, escalation_amount, total_cost, total_selling, margin_amount, margin_pct, gst_amount, bid_value, status, approved_at, created_by) VALUES (?, ?, 1, ?, ?, '2026-09-01', 'MH', 70000, 20000, 30000, 180000, 80000000000, 6000000000, 4000000000, 1000000000, 500000000, 700000000, 92200000000, 100800000000, 8600000000, 85000, 18000000000, ?, 'APPROVED', '2026-10-10T10:00:00.000Z', 'e2e')").run(c, `${code}-EST-${n}`, `NH-48 package ${n + 2} estimate`, tid, value).lastInsertRowid);
    const item = (sec, secName, no, d, uom, qty, rate, cost, order) => Number(db.prepare("INSERT INTO est_estimate_items (company_id, estimate_id, section_code, section_name, item_no, sort_order, description, uom, qty, client_rate, build_mode, cost_rate, markup_pct, selling_rate, cost_amount, amount, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'MANUAL', ?, 200000, ?, ?, ?, 'e2e')").run(c, eid, sec, secName, no, order, d, uom, Math.round(qty * 1000), Math.round(rate * 10000), Math.round(cost * 10000), Math.round(rate * 100), Math.round(qty * cost * 100), Math.round(qty * rate * 100)).lastInsertRowid);
    item('A', 'Earthwork', 'A.1', 'Excavation in soil', 'CUM', 120000, 185.5, 150, 1); item('A', 'Earthwork', 'A.2', 'Embankment with approved material', 'CUM', 85000, 310.25, 260, 2); item('B', 'Pavement', 'B.1', 'Dense bituminous macadam 50 mm', 'CUM', 9500, 9250.75, 7800, 3);
    for (const [k, tx] of [['ASSUMPTION', 'Bitumen at the IOCL rate of September 2026'], ['EXCLUSION', 'Utility shifting by the owners']]) db.prepare("INSERT INTO est_assumptions (company_id, estimate_id, kind, sort_order, text, created_by) VALUES (?, ?, ?, 1, ?, 'e2e')").run(c, eid, k, tx);
    return tid;
  };
  const tenders = { used: award(1), open: award(2) };
  // plain projects for the WBS
  const plain = (pc, name) => { const id = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type) VALUES (?, ?, ?, 'BUILDING')").run(c, pc, name).lastInsertRowid); db.prepare("INSERT INTO proj_projects (company_id, project_id, created_by) VALUES (?, ?, 'e2e')").run(c, id); return id; };
  const wbs = { a: plain(`${code}-WA`, 'Gamma towers'), b: plain(`${code}-WB`, 'Delta mall') };
  db.close();
  const as = (role, user) => (m, p, d) => api(request, c, role, U(user), m, p, d);
  const E = as('EST', 'est'); const P = as('PCMGR', 'pcm');
  const decide = async (role, user, instanceId) => {
    const tk = (await api(request, c, role, U(user), 'get', '/workflow/tasks?mine=assigned')).rows.find((x) => x.instance.id === instanceId);
    await api(request, c, role, U(user), 'post', `/workflow/tasks/${tk.id}/act`, { action: 'approve', comment: 'checked' });
  };
  // the estimate under review (part 09.03)
  await E('post', '/mdm/resource-rates', { itemId: steel, rate: '60000', uom: 'MT', basis: 'MARKET_SURVEY', effectiveFrom: '2026-01-01' });
  const e0 = await E('post', '/est/estimates', { projectId: estProject, title: 'Alpha towers, structure', basisDate: '2026-10-01', gstPct: '18' });
  await E('put', `/est/estimates/${e0.id}/items`, { version: e0.rowVersion, items: [
    { sectionCode: 'A', sectionName: 'Earthwork and PCC', itemNo: 'A.1', description: 'PCC 1:4:8', uom: 'CUM', qty: '100', clientRate: '5600', mode: 'RATE', costRate: '5000', markupPct: '20' },
    { sectionCode: 'B', sectionName: 'Reinforced concrete', itemNo: 'R.1', description: 'Reinforcement Fe 500D, cut, bent and placed', uom: 'MT', qty: '20', mode: 'MANUAL', markupPct: '10', components: [{ type: 'MATERIAL', itemId: steel, uom: 'MT', qty: '1' }, { type: 'LABOUR', description: 'Bar bending gang', uom: 'MT', qty: '1', rate: '4000' }] },
    { sectionCode: 'C', sectionName: 'Sundries', itemNo: 'C.1', description: 'Cleaning on completion', uom: 'LS', qty: '10', mode: 'RATE', costRate: '100', markupPct: '0' }] });
  // a project and its baseline pack from the first award, signed off
  const made = await P('post', '/proj/projects/from-award', { tenderId: tenders.used, basics: { code: `${code}-NH`, name: 'Four-laning of NH-48, package 3', type: 'ROAD', sector: null }, contract: { startDate: '2026-12-01', dlpMonths: 24, retentionPct: '5', mobAdvancePct: '10', ldSummary: null }, sites: [], team: { pmUser: U('pm'), directorUser: U('pd') }, setup: {}, milestones: [], clauses: [{ title: 'Liquidated damages', summary: '0.05 % of the contract value per day, capped at 10 %', ref: 'GCC 47' }] });
  const pack = made.pack.id;
  await P('post', `/proj/baseline-packs/${pack}/submit`, {});
  const inst = (await P('get', `/proj/baseline-packs/${pack}`)).workflowInstanceId;
  await decide('EST', 'est', inst); await decide('COMMGR', 'com', inst); await decide('PD', 'pd', inst);
  const awardProject = (await P('get', `/proj/baseline-packs/${pack}`)).projectId;
  // a project in set-up, made with the wizard's body and sent for activation
  const opts = await P('get', '/proj/project-options');
  const setup = await P('post', '/proj/projects', {
    basics: { code: `${code}-SET`, name: 'Riverside school block', type: 'BUILDING', sector: null, location: 'Nashik' },
    contract: { clientPartnerId: client, consultantPartnerId: null, funderPartnerId: null, contractType: 'ITEM_RATE', contractNo: `CT/${code}/7`, contractValue: '45000000', startDate: '2027-01-04', scheduledCompletion: '2028-03-31', dlpMonths: 12, retentionPct: '5', mobAdvancePct: '10', ldSummary: null },
    sites: [{ code: 'S1', name: 'School site', siteType: 'SITE', address: null, latitude: 20.0, longitude: 73.79, geofenceType: 'CIRCLE', geofenceRadiusM: 300 }],
    team: { pmUser: U('pm'), directorUser: U('pd') }, setup: { numbering: opts.numbering.map((n) => n.code), folderTemplate: opts.folderDefault ?? null, settings: opts.settingsDefaults }, milestones: [], submit: true, ticked: opts.checklists.ACTIVATE.map((_, i) => i),
  });
  // the WBS of the first plain project from the building template
  await api(request, c, 'PLAN', U('plan'), 'post', `/proj/wbs/template?projectId=${wbs.a}`, { template: 'BUILDING', parentId: null });
  return { c, U, client, steel, estimate: e0.id, tenders, pack, awardProject, setupProject: setup.id, wbs, decide };
}
