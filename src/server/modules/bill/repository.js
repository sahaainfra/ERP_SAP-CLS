// PACK-71 (AUD-DEF-003, ADR-825): the SQL that the mount file of `bill` (index.js) runs: its job handlers, event consumers, workflow,
// search and record adapters. Named, parameterised statements; index.js calls them by name and keeps its logic. Moved verbatim.
const SQL = Object.freeze({
  'sqlite_master.select': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'bill_mb_entries'`,
  'org_companies.select': 'SELECT id FROM org_companies',
  'bill_mb_entries.select': 'SELECT * FROM bill_mb_entries WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
  'bill_mb_entries.select2': 'SELECT * FROM bill_mb_entries WHERE id = ?',
  'bill_deviation_statements.select': 'SELECT * FROM bill_deviation_statements WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
  'bill_extra_items.select': 'SELECT * FROM bill_extra_items WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
  'bill_deviation_statements.select2': 'SELECT * FROM bill_deviation_statements WHERE id = ?',
  'bill_client_bills.select': 'SELECT * FROM bill_client_bills WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
  'bill_client_bills.select2': 'SELECT * FROM bill_client_bills WHERE id = ?',
  'bill_certifications.select': 'SELECT * FROM bill_certifications WHERE id = ?',
  'bill_tax_invoices.select': 'SELECT * FROM bill_tax_invoices WHERE id = ?',
  'bill_sub_bills.select': 'SELECT * FROM bill_sub_bills WHERE id = ?',
  'bill_vendor_invoices.select': 'SELECT * FROM bill_vendor_invoices WHERE id = ?',
  'bill_advances.select': 'SELECT * FROM bill_advances WHERE id = ?',
  'bill_releases.select': 'SELECT * FROM bill_releases WHERE id = ?',
  'bill_cvr_reports.select': 'SELECT * FROM bill_cvr_reports WHERE id = ?',
});

const sql = (name) => {
  const text = SQL[name];
  if (text === undefined) throw new Error(`No statement "${name}" in modules/bill/repository.js`);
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
