// PACK-71 (AUD-DEF-003, ADR-825): the SQL that the mount file of `bi` (index.js) runs: its job handlers, event consumers, workflow,
// search and record adapters. Named, parameterised statements; index.js calls them by name and keeps its logic. Moved verbatim.
const SQL = Object.freeze({
  'sqlite_master.select': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'rpt_subscriptions'`,
  'core_audit_log.select': `SELECT a.entity_id AS report, json_extract(a.new_values, '$.format') AS format, COUNT(*) AS total
        FROM core_audit_log a JOIN core_audit_chain c ON c.audit_id = a.id
        WHERE c.company_id = ? AND c.occurred_at >= ? AND a.entity = 'report' AND a.action = 'export' AND a.entity_id IN (?, ?)
        GROUP BY a.entity_id, format ORDER BY a.entity_id, format`,
  'rpt_runs.select': `SELECT status, COUNT(*) AS total FROM rpt_runs WHERE company_id = ? AND scheduled_at >= ?
        GROUP BY status ORDER BY status`,
});

const sql = (name) => {
  const text = SQL[name];
  if (text === undefined) throw new Error(`No statement "${name}" in modules/bi/repository.js`);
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
