// PACK-71 (AUD-DEF-003, ADR-825): the SQL that the mount file of `qa` (index.js) runs: its job handlers, event consumers, workflow,
// search and record adapters. Named, parameterised statements; index.js calls them by name and keeps its logic. Moved verbatim.
const SQL = Object.freeze({
  'sqlite_master.select': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'qa_inspections'`,
  'org_companies.select': 'SELECT id FROM org_companies',
  'qa_checklist_templates.select': 'SELECT code, name, version_no FROM qa_checklist_templates WHERE id = ?',
  'qa_snags.select': 'SELECT * FROM qa_snags WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
  'qa_pour_cards.select': 'SELECT * FROM qa_pour_cards WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
  'qa_ncrs.select': 'SELECT * FROM qa_ncrs WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
  'qa_capa_actions.select': 'SELECT c.*, n.org_project_id AS pid, n.org_site_id AS sid FROM qa_capa_actions c JOIN qa_ncrs n ON n.id = c.ncr_id WHERE c.id = ? AND c.company_id = ? AND c.deleted_at IS NULL',
  'qa_lab_equipment.select': 'SELECT * FROM qa_lab_equipment WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
  'qa_checklist_templates.select2': `SELECT id, code, name, module, version_no AS versionNo, sections_json AS sections, scoring_json AS scoring FROM qa_checklist_templates WHERE company_id = ? AND status = 'APPROVED' AND deleted_at IS NULL ORDER BY name LIMIT 500`,
});

const sql = (name) => {
  const text = SQL[name];
  if (text === undefined) throw new Error(`No statement "${name}" in modules/qa/repository.js`);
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
