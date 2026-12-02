// PACK-71 (AUD-DEF-003, ADR-825): the SQL that the mount file of `fin` (index.js) runs: its job handlers, event consumers, workflow,
// search and record adapters. Named, parameterised statements; index.js calls them by name and keeps its logic. Moved verbatim.
const SQL = Object.freeze({
  'sqlite_master.select': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'fin_accounts'`,
  'sqlite_master.select2': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'fin_journals'`,
  'sqlite_master.select3': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'gst_einvoices'`,
  'sqlite_master.select4': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'fin_posting_rules'`,
  'sqlite_master.select5': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'ap_bills'`,
  'sqlite_master.select6': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'pmt_proposals'`,
  'sqlite_master.select7': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'ar_invoices'`,
  'org_companies.select': 'SELECT id FROM org_companies',
  'sqlite_master.select8': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'gst_2b_lines'`,
  'sqlite_master.select9': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'fa_assets'`,
  'sqlite_master.select10': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'pa_revenue_recognition'`,
  'sqlite_master.select11': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'fc_forecasts'`,
  'sqlite_master.select12': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'pl_snapshots'`,
  'sqlite_master.select13': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'cf_forecasts'`,
  'sqlite_master.select14': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'close_periods'`,
  'sqlite_master.select15': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'ic_transactions'`,
  'sqlite_master.select16': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'fin_imprests'`,
});

const sql = (name) => {
  const text = SQL[name];
  if (text === undefined) throw new Error(`No statement "${name}" in modules/fin/repository.js`);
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
