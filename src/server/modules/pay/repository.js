// PACK-71 (AUD-DEF-003, ADR-825): the SQL that the mount file of `pay` (index.js) runs: its job handlers, event consumers, workflow,
// search and record adapters. Named, parameterised statements; index.js calls them by name and keeps its logic. Moved verbatim.
const SQL = Object.freeze({
  'pay_assignments.select': 'SELECT a.*, e.emp_code, e.full_name FROM pay_assignments a JOIN hr_employees e ON e.id = a.employee_id WHERE a.id = ?',
  'pay_assignments.select2': 'SELECT a.*, e.emp_code, e.full_name, s.code AS scode, s.grade, s.senior FROM pay_assignments a JOIN hr_employees e ON e.id = a.employee_id JOIN pay_structures s ON s.id = a.structure_id WHERE a.id = ?',
  'pay_assignments.select3': 'SELECT ctc_annual_paise FROM pay_assignments WHERE id = ?',
  'pay_statutory_params.select': 'SELECT * FROM pay_statutory_params WHERE id = ?',
  'pay_statutory_params.select2': `SELECT params_json, effective_from FROM pay_statutory_params WHERE code = ? AND state_code = ? AND status = 'APPROVED' AND (company_id = ? OR company_id IS NULL) AND effective_from <= ? AND deleted_at IS NULL ORDER BY effective_from DESC LIMIT 1`,
  'stat_filings.select': 'SELECT * FROM stat_filings WHERE id = ?',
  'pay_fnf.select': 'SELECT f.*, e.emp_code, e.full_name FROM pay_fnf f JOIN hr_employees e ON e.id = f.employee_id WHERE f.id = ?',
  'pay_fnf.select2': 'SELECT f.*, e.emp_code, e.full_name, e.doj FROM pay_fnf f JOIN hr_employees e ON e.id = f.employee_id WHERE f.id = ?',
  'pay_runs.select': 'SELECT * FROM pay_runs WHERE id = ?',
  'pay_wage_runs.select': 'SELECT * FROM pay_wage_runs WHERE id = ?',
  'pay_wage_runs.select2': 'SELECT x.*, s.name AS site, p.code AS pcode, c.legal_name FROM pay_wage_runs x JOIN org_sites s ON s.id = x.org_site_id JOIN org_projects p ON p.id = x.org_project_id JOIN mdm_partners c ON c.id = x.contractor_id WHERE x.id = ?',
  'sqlite_master.select': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'pay_components'`,
  'sqlite_master.select2': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'pay_runs'`,
  'sqlite_master.select3': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'pay_wage_runs'`,
  'sqlite_master.select4': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'stat_filings'`,
  'sqlite_master.select5': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'pay_fnf'`,
});

const sql = (name) => {
  const text = SQL[name];
  if (text === undefined) throw new Error(`No statement "${name}" in modules/pay/repository.js`);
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
