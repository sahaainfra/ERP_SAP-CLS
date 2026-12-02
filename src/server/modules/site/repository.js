// PACK-71 (AUD-DEF-003, ADR-825): the SQL that the mount file of `site` (index.js) runs: its job handlers, event consumers, workflow,
// search and record adapters. Named, parameterised statements; index.js calls them by name and keeps its logic. Moved verbatim.
const SQL = Object.freeze({
  'sqlite_master.select': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'site_work_authorisations'`,
  'org_companies.select': 'SELECT id FROM org_companies',
  'site_work_authorisations.select': 'SELECT x.*, p.code, s.code AS scode, a.code AS acode, a.name AS aname FROM site_work_authorisations x JOIN org_projects p ON p.id = x.org_project_id JOIN org_sites s ON s.id = x.wa_site_id JOIN plan_activities a ON a.id = x.activity_id WHERE x.id = ?',
  'site_wa_resources.select': 'SELECT resource_type, label, uom, planned_qty, headcount FROM site_wa_resources WHERE wa_id = ? AND deleted_at IS NULL ORDER BY resource_type, id',
  'site_work_authorisations.select2': 'SELECT id, org_project_id, wa_site_id FROM site_work_authorisations WHERE company_id = ? AND deleted_at IS NULL AND wa_no LIKE ? ORDER BY id DESC LIMIT ?',
  'site_work_authorisations.select3': 'SELECT id FROM site_work_authorisations WHERE company_id = ? AND org_project_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT ?',
  'site_work_authorisations.select4': 'SELECT company_id, org_project_id, wa_site_id, status FROM site_work_authorisations WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
  'site_dprs.select': 'SELECT x.*, p.code, s.code AS scode FROM site_dprs x JOIN org_projects p ON p.id = x.org_project_id JOIN org_sites s ON s.id = x.dpr_site_id WHERE x.id = ?',
  'site_dpr_notes.select': `SELECT note_text FROM site_dpr_notes WHERE dpr_id = ? AND note_type IN ('HINDRANCE', 'SAFETY') AND deleted_at IS NULL ORDER BY id LIMIT 5`,
  'site_dpr_labour.select': 'SELECT SUM(man_days) AS md, SUM(att_man_days) AS am FROM site_dpr_labour WHERE dpr_id = ? AND deleted_at IS NULL',
  'site_dprs.select2': 'SELECT id, org_project_id, dpr_site_id FROM site_dprs WHERE company_id = ? AND deleted_at IS NULL AND doc_no LIKE ? ORDER BY id DESC LIMIT ?',
  'site_dprs.select3': 'SELECT id FROM site_dprs WHERE company_id = ? AND org_project_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT ?',
  'site_dprs.select4': 'SELECT company_id, org_project_id, dpr_site_id, status FROM site_dprs WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
  'mdm_partners.select': 'SELECT DISTINCT p.id, p.legal_name AS name FROM mdm_partners p JOIN lab_workers w ON w.contractor_id = p.id WHERE p.company_id = ? AND w.deleted_at IS NULL ORDER BY p.legal_name LIMIT 500',
  'mdm_items.select': `SELECT id, code, name, base_uom AS uom FROM mdm_items WHERE company_id = ? AND item_type = 'MATERIAL' AND deleted_at IS NULL AND item_status = 'ACTIVE' ORDER BY code LIMIT 2000`,
  'site_hindrances.select': 'SELECT x.*, p.code, s.code AS scode FROM site_hindrances x JOIN org_projects p ON p.id = x.org_project_id JOIN org_sites s ON s.id = x.hin_site_id WHERE x.id = ?',
  'core_files.select': `SELECT COUNT(*) AS n FROM core_files WHERE company_id = ? AND linked_entity = 'site_hindrance' AND linked_id = ? AND deleted_at IS NULL`,
  'engg_letters.select': 'SELECT letter_no, subject FROM engg_letters WHERE id = ?',
  'site_hindrances.select2': 'SELECT id, org_project_id, hin_site_id FROM site_hindrances WHERE company_id = ? AND deleted_at IS NULL AND doc_no LIKE ? ORDER BY id DESC LIMIT ?',
  'site_hindrances.select3': 'SELECT id FROM site_hindrances WHERE company_id = ? AND org_project_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT ?',
  'site_hindrances.select4': 'SELECT company_id, org_project_id, hin_site_id, status FROM site_hindrances WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
  'site_diary.select': 'SELECT company_id, org_project_id, dy_site_id, signed_at FROM site_diary WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
  'site_instructions.select': 'SELECT x.*, p.code, s.code AS scode FROM site_instructions x JOIN org_projects p ON p.id = x.org_project_id JOIN org_sites s ON s.id = x.ins_site_id WHERE x.id = ?',
  'mdm_partners.select2': 'SELECT legal_name FROM mdm_partners WHERE id = ?',
  'site_instructions.select2': 'SELECT id, org_project_id, ins_site_id FROM site_instructions WHERE company_id = ? AND deleted_at IS NULL AND doc_no LIKE ? ORDER BY id DESC LIMIT ?',
  'site_instructions.select3': 'SELECT id FROM site_instructions WHERE company_id = ? AND org_project_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT ?',
  'site_instructions.select4': 'SELECT company_id, org_project_id, ins_site_id, status FROM site_instructions WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
  'site_instruction_acks.select': 'SELECT a.company_id, a.closed_at, x.org_project_id, x.ins_site_id, x.status FROM site_instruction_acks a JOIN site_instructions x ON x.id = a.instruction_id WHERE a.id = ? AND a.company_id = ? AND a.deleted_at IS NULL',
  'prs_periods.select': 'SELECT x.*, p.code FROM prs_periods x JOIN org_projects p ON p.id = x.org_project_id WHERE x.id = ?',
  'prs_periods.select2': 'SELECT id, org_project_id FROM prs_periods WHERE company_id = ? AND deleted_at IS NULL AND doc_no LIKE ? ORDER BY id DESC LIMIT ?',
  'prs_periods.select3': 'SELECT id FROM prs_periods WHERE company_id = ? AND org_project_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT ?',
  'prs_periods.select4': 'SELECT company_id, org_project_id, status FROM prs_periods WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
  'prod_norms.select': 'SELECT x.*, p.code FROM prod_norms x JOIN org_projects p ON p.id = x.org_project_id WHERE x.id = ?',
  'prod_norms.select2': `SELECT output_per_unit, source FROM prod_norms WHERE org_project_id = ? AND activity_code = ? COLLATE NOCASE AND resource_type = ? AND status = 'APPROVED' AND deleted_at IS NULL ORDER BY (source = 'MANUAL') DESC, effective_from DESC LIMIT 1`,
  'prod_actuals.select': 'SELECT COUNT(*) AS n, SUM(qty) AS q, SUM(man_days) AS md FROM prod_actuals WHERE org_project_id = ? AND activity_code = ? COLLATE NOCASE AND deleted_at IS NULL AND outlier = 0 AND man_days > 0',
  'prod_norms.select3': 'SELECT id FROM prod_norms WHERE company_id = ? AND org_project_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT ?',
  'ctl_unallocated.select': 'SELECT x.*, p.code FROM ctl_unallocated x JOIN org_projects p ON p.id = x.org_project_id WHERE x.id = ?',
  'proj_wbs.select': 'SELECT code, name FROM proj_wbs WHERE id = ?',
  'fin_cost_codes.select': 'SELECT code, name FROM fin_cost_codes WHERE id = ?',
  'ctl_unallocated.select2': `SELECT COUNT(*) AS n, COALESCE(SUM(amount), 0) AS a FROM ctl_unallocated WHERE org_project_id = ? AND status IN ('OPEN', 'RETURNED', 'SUBMITTED') AND deleted_at IS NULL`,
  'ctl_unallocated.select3': 'SELECT id FROM ctl_unallocated WHERE company_id = ? AND org_project_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT ?',
});

const sql = (name) => {
  const text = SQL[name];
  if (text === undefined) throw new Error(`No statement "${name}" in modules/site/repository.js`);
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
