// PACK-71 (AUD-DEF-003, ADR-825): the SQL that the mount file of `ctr` (index.js) runs: its job handlers, event consumers, workflow,
// search and record adapters. Named, parameterised statements; index.js calls them by name and keeps its logic. Moved verbatim.
const SQL = Object.freeze({
  'sqlite_master.select': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'ctr_contracts'`,
  'org_companies.select': 'SELECT id FROM org_companies',
  'ctr_contracts.select': 'SELECT * FROM ctr_contracts WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
  'ctr_work_orders.select': 'SELECT * FROM ctr_work_orders WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
  'ctr_contracts.select2': 'SELECT contract_no FROM ctr_contracts WHERE id = ?',
  'mdm_partners.select': 'SELECT legal_name FROM mdm_partners WHERE id = ?',
  'ctr_work_orders.select2': 'SELECT wo_no FROM ctr_work_orders WHERE id = ?',
});

const sql = (name) => {
  const text = SQL[name];
  if (text === undefined) throw new Error(`No statement "${name}" in modules/ctr/repository.js`);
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
