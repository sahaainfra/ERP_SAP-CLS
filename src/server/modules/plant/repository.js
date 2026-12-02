// PACK-71 (AUD-DEF-003, ADR-825): the SQL that the mount file of `plant` (index.js) runs: its job handlers, event consumers, workflow,
// search and record adapters. Named, parameterised statements; index.js calls them by name and keeps its logic. Moved verbatim.
const SQL = Object.freeze({
  'sqlite_master.select': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'plt_equipment'`,
  'org_companies.select': 'SELECT id FROM org_companies',
  'plt_equipment.select': 'SELECT x.*, i.code AS icode, i.name AS iname FROM plt_equipment x JOIN mdm_items i ON i.id = x.class_item_id WHERE x.id = ?',
  'plt_equipment.select2': 'SELECT id, org_project_id, org_site_id FROM plt_equipment WHERE company_id = ? AND deleted_at IS NULL AND (asset_code LIKE ? OR reg_no LIKE ? OR doc_no LIKE ?) ORDER BY id DESC LIMIT ?',
  'plt_equipment.select3': 'SELECT id FROM plt_equipment WHERE company_id = ? AND org_project_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT ?',
  'plt_equipment.select4': 'SELECT company_id, org_project_id AS pid, org_site_id AS sid, status FROM plt_equipment WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
  'plt_documents.select': 'SELECT d.company_id, e.org_project_id AS pid, e.org_site_id AS sid, e.status FROM plt_documents d JOIN plt_equipment e ON e.id = d.equipment_id WHERE d.id = ? AND d.company_id = ? AND d.deleted_at IS NULL',
  'plt_requisitions.select': 'SELECT x.*, p.code AS pcode, i.code AS icode, i.name AS iname FROM plt_requisitions x JOIN org_projects p ON p.id = x.org_project_id JOIN mdm_items i ON i.id = x.class_item_id WHERE x.id = ?',
  'plt_allocations.select': 'SELECT x.*, e.asset_code, p.code AS pcode FROM plt_allocations x JOIN plt_equipment e ON e.id = x.equipment_id JOIN org_projects p ON p.id = x.org_project_id WHERE x.id = ?',
  'plt_requisitions.select2': 'SELECT id, org_project_id, org_site_id FROM plt_requisitions WHERE company_id = ? AND deleted_at IS NULL AND (doc_no LIKE ? OR purpose LIKE ?) ORDER BY id DESC LIMIT ?',
  'plt_requisitions.select3': 'SELECT id FROM plt_requisitions WHERE company_id = ? AND org_project_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT ?',
  'plt_allocations.select2': 'SELECT id, org_project_id, org_site_id FROM plt_allocations WHERE company_id = ? AND deleted_at IS NULL AND doc_no LIKE ? ORDER BY id DESC LIMIT ?',
  'plt_allocations.select3': 'SELECT id FROM plt_allocations WHERE company_id = ? AND org_project_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT ?',
  'plt_logs.select': 'SELECT x.*, e.asset_code, e.ownership, p.code AS pcode FROM plt_logs x JOIN plt_equipment e ON e.id = x.equipment_id JOIN org_projects p ON p.id = x.org_project_id WHERE x.id = ?',
  'plt_logs.select2': 'SELECT id, org_project_id, org_site_id FROM plt_logs WHERE company_id = ? AND deleted_at IS NULL AND doc_no LIKE ? ORDER BY id DESC LIMIT ?',
  'plt_logs.select3': 'SELECT id FROM plt_logs WHERE company_id = ? AND org_project_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT ?',
  'plt_logs.select4': 'SELECT company_id, org_project_id AS pid, org_site_id AS sid, status FROM plt_logs WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
  'plt_fuel_issues.select': 'SELECT x.*, e.asset_code, t.code AS tcode FROM plt_fuel_issues x JOIN plt_equipment e ON e.id = x.equipment_id JOIN plt_fuel_tanks t ON t.id = x.tank_id WHERE x.id = ?',
  'plt_fuel_anomalies.select': `SELECT rule_code FROM plt_fuel_anomalies WHERE issue_id = ? AND anomaly_status <> 'VOID'`,
  'plt_fuel_anomalies.select2': 'SELECT x.*, e.asset_code, t.code AS tcode FROM plt_fuel_anomalies x LEFT JOIN plt_equipment e ON e.id = x.equipment_id LEFT JOIN plt_fuel_tanks t ON t.id = x.tank_id WHERE x.id = ?',
  'plt_fuel_issues.select2': 'SELECT id, org_project_id, org_site_id FROM plt_fuel_issues WHERE company_id = ? AND deleted_at IS NULL AND doc_no LIKE ? ORDER BY id DESC LIMIT ?',
  'plt_fuel_issues.select3': 'SELECT id FROM plt_fuel_issues WHERE company_id = ? AND org_project_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT ?',
  'plt_fuel_issues.select4': 'SELECT company_id, org_project_id AS pid, org_site_id AS sid, status FROM plt_fuel_issues WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
  'plt_fuel_dips.select': 'SELECT company_id, org_project_id AS pid, org_site_id AS sid FROM plt_fuel_dips WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
  'plt_job_cards.select': 'SELECT x.*, e.asset_code FROM plt_job_cards x JOIN plt_equipment e ON e.id = x.equipment_id WHERE x.id = ?',
  'plt_job_cards.select2': 'SELECT id, org_project_id, org_site_id FROM plt_job_cards WHERE company_id = ? AND deleted_at IS NULL AND doc_no LIKE ? ORDER BY id DESC LIMIT ?',
  'plt_job_cards.select3': 'SELECT id FROM plt_job_cards WHERE company_id = ? AND org_project_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT ?',
  'plt_job_cards.select4': 'SELECT company_id, org_project_id AS pid, org_site_id AS sid, status FROM plt_job_cards WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
  'plt_hire_agreements.select': 'SELECT x.*, e.asset_code FROM plt_hire_agreements x JOIN plt_equipment e ON e.id = x.equipment_id WHERE x.id = ?',
  'plt_hire_bills.select': 'SELECT x.*, a.doc_no AS agr, a.direction, a.org_project_id AS pid, a.org_site_id AS sid, e.asset_code FROM plt_hire_bills x JOIN plt_hire_agreements a ON a.id = x.agreement_id JOIN plt_equipment e ON e.id = a.equipment_id WHERE x.id = ?',
  'plt_disposal_recs.select': 'SELECT x.*, e.asset_code, e.org_project_id AS pid, e.org_site_id AS sid FROM plt_disposal_recs x JOIN plt_equipment e ON e.id = x.equipment_id WHERE x.id = ?',
  'plt_disposal_recs.select2': 'SELECT id FROM plt_disposal_recs WHERE company_id = ? AND deleted_at IS NULL AND doc_no LIKE ? ORDER BY id DESC LIMIT ?',
  'rp_plans.select': 'SELECT * FROM rp_plans WHERE id = ?',
  'rp_plans.select2': 'SELECT id FROM rp_plans WHERE company_id = ? AND deleted_at IS NULL AND (doc_no LIKE ? OR name LIKE ?) ORDER BY id DESC LIMIT ?',
});

const sql = (name) => {
  const text = SQL[name];
  if (text === undefined) throw new Error(`No statement "${name}" in modules/plant/repository.js`);
  return text;
};

/** @typedef {{ prepare: (sql: string) => any }} Db */
export const mountSql = Object.freeze({
  /** @param {Db} db @param {string} name @param {...any} args */
  get: (db, name, ...args) => db.prepare(sql(name)).get(...args),
  /** @param {Db} db @param {string} name @param {...any} args */
  all: (db, name, ...args) => db.prepare(sql(name)).all(...args),
  /** @param {Db} db @param {string} name @param {...any} args */
  run: (db, name, ...args) => db.prepare(sql(name)).run(...args),
  /** @param {Db} db @param {string} name @param {...any} args */
  iterate: (db, name, ...args) => db.prepare(sql(name)).iterate(...args),
  /** a prepared statement, for a caller that runs it more than once @param {Db} db @param {string} name */
  statement: (db, name) => db.prepare(sql(name)),
  names: () => Object.keys(SQL),
});
