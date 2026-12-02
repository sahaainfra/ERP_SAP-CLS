// PACK-71 (AUD-DEF-003, ADR-825): the SQL that the mount file of `eng` (index.js) runs: its job handlers, event consumers, workflow,
// search and record adapters. Named, parameterised statements; index.js calls them by name and keeps its logic. Moved verbatim.
const SQL = Object.freeze({
  'tsk_tasks.select': `SELECT t.id, t.task_no, t.title, t.due_date FROM tsk_tasks t JOIN tsk_assignees a ON a.task_id = t.id AND a.role = 'ASSIGNEE' AND a.is_active = 1 WHERE t.company_id = ? AND a.user_ref = ? AND t.is_active = 1 AND t.status NOT IN ('DONE', 'VERIFIED', 'CLOSED', 'CANCELLED') ORDER BY t.due_date IS NULL, t.due_date, t.id LIMIT 50`,
  'alr_alerts.select': `SELECT a.id, a.message, a.route FROM alr_alerts a WHERE a.company_id = ? AND a.status = 'OPEN' AND a.is_active = 1 AND (a.owner_user_ref = ? OR EXISTS (SELECT 1 FROM json_each(a.recipients_json) j WHERE j.value = ?)) ORDER BY CASE a.severity WHEN 'CRITICAL' THEN 0 WHEN 'WARNING' THEN 1 ELSE 2 END, a.id DESC LIMIT 20`,
  'doc_distributions.select': `SELECT x.id, x.document_id, x.due_at, d.doc_no, d.title, v.revision FROM doc_distributions x JOIN doc_documents d ON d.id = x.document_id JOIN doc_versions v ON v.id = x.version_id WHERE x.company_id = ? AND x.recipient_type = 'USER' AND x.recipient_id = ? AND x.acknowledged_at IS NULL AND x.is_active = 1 ORDER BY x.due_at IS NULL, x.due_at LIMIT 20`,
  'sqlite_master.select': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'wf_definitions'`,
  'comm_messages.delete': `DELETE FROM comm_messages WHERE created_at < ? AND status NOT IN ('QUEUED', 'SENDING')`,
  'comm_otps.delete': `DELETE FROM comm_otps WHERE created_at < ? AND status != 'PENDING'`,
  'wf_instances.select': 'SELECT * FROM wf_instances WHERE id = ?',
  'iam_users.select': 'SELECT 1 FROM iam_users WHERE company_id = ? AND username = ? AND is_active = 1',
  'alr_rules.select': `SELECT DISTINCT event_type FROM alr_rules WHERE trigger_type = 'EVENT' AND status IN ('ACTIVE', 'PENDING') AND event_type IS NOT NULL`,
});

const sql = (name) => {
  const text = SQL[name];
  if (text === undefined) throw new Error(`No statement "${name}" in modules/eng/repository.js`);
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
