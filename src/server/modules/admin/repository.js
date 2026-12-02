// PACK-71 (AUD-DEF-003, ADR-825): the SQL that the mount file of `admin` (index.js) runs: its job handlers, event consumers, workflow,
// search and record adapters. Named, parameterised statements; index.js calls them by name and keeps its logic. Moved verbatim.
const SQL = Object.freeze({
  'sqlite_master.select': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'adm_controls'`,
  'sqlite_master.select2': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'int_sync_runs'`,
  'sqlite_master.select3': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'api_clients'`,
  'sqlite_master.select4': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'xl_bulk_batches'`,
  'sqlite_master.select5': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'mig_objects'`,
  'sqlite_master.select6': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'ops_backups'`,
  'sqlite_master.select7': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'arc_records'`,
  'sqlite_master.select8': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'hd_tickets'`,
});

const sql = (name) => {
  const text = SQL[name];
  if (text === undefined) throw new Error(`No statement "${name}" in modules/admin/repository.js`);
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
