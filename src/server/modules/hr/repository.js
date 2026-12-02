// PACK-71 (AUD-DEF-003, ADR-825): the SQL that the mount file of `hr` (index.js) runs: its job handlers, event consumers, workflow,
// search and record adapters. Named, parameterised statements; index.js calls them by name and keeps its logic. Moved verbatim.
const SQL = Object.freeze({
  'sqlite_master.select': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'hr_employees'`,
  'org_companies.select': 'SELECT id FROM org_companies',
  'sqlite_master.select2': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'hr_requisitions'`,
  'sqlite_master.select3': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'hr_deployments'`,
  'sqlite_master.select4': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'att_shifts'`,
  'sqlite_master.select5': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'att_punches'`,
  'sqlite_master.select6': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'att_daily'`,
  'sqlite_master.select7': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'lv_applications'`,
  'sqlite_master.select8': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'lab_workers'`,
  'sqlite_master.select9': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'ess_requests'`,
  'sqlite_master.select10': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'hr_gates'`,
  'sqlite_master.select11': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'trn_sessions'`,
  'sqlite_master.select12': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'perf_reviews'`,
  'sqlite_master.select13': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'exp_claims'`,
  'sqlite_master.select14': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'hr_separations'`,
});

const sql = (name) => {
  const text = SQL[name];
  if (text === undefined) throw new Error(`No statement "${name}" in modules/hr/repository.js`);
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
