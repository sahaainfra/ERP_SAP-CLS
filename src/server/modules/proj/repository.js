// PACK-71 (AUD-DEF-003, ADR-825): the SQL that the mount file of `proj` (index.js) runs: its job handlers, event consumers, workflow,
// search and record adapters. Named, parameterised statements; index.js calls them by name and keeps its logic. Moved verbatim.
const SQL = Object.freeze({
  'sqlite_master.select': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'proj_projects'`,
  'sqlite_master.select2': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'proj_baseline_packs'`,
  'sqlite_master.select3': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'proj_wbs'`,
  'sqlite_master.select4': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'proj_boq_versions'`,
  'sqlite_master.select5': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'proj_meetings'`,
  'sqlite_master.select6': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'proj_risks'`,
  'sqlite_master.select7': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'gis_layers'`,
  'sqlite_master.select8': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'proj_360_widgets'`,
});

const sql = (name) => {
  const text = SQL[name];
  if (text === undefined) throw new Error(`No statement "${name}" in modules/proj/repository.js`);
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
