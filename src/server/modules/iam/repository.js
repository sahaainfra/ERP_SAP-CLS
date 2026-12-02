// PACK-71 (AUD-DEF-003, ADR-825): the SQL that the mount file of `iam` (index.js) runs: its job handlers, event consumers, workflow,
// search and record adapters. Named, parameterised statements; index.js calls them by name and keeps its logic. Moved verbatim.
const SQL = Object.freeze({
  'iam_users.select': 'SELECT id, company_id FROM iam_users WHERE id = ? AND is_active = 1 AND deleted_at IS NULL',
  'org_projects.select': 'SELECT id, company_id, branch_id, code, name FROM org_projects WHERE id = ? AND is_active = 1',
  'org_sites.select': 'SELECT s.id, s.company_id, s.org_project_id, s.code, s.name, p.branch_id FROM org_sites s JOIN org_projects p ON p.id = s.org_project_id WHERE s.id = ? AND s.is_active = 1',
  'org_departments.select': 'SELECT id, company_id, branch_id, code, name FROM org_departments WHERE id = ? AND is_active = 1',
  'iam_users.select2': 'SELECT u.id, u.company_id, u.display_name, p.department_id FROM iam_users u LEFT JOIN iam_user_profiles p ON p.user_id = u.id WHERE u.id = ? AND u.is_active = 1',
  'sqlite_master.select': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'iam_users'`,
  'iam_refresh_tokens.delete': 'DELETE FROM iam_refresh_tokens WHERE session_id IN (SELECT id FROM iam_sessions WHERE (revoked_at IS NOT NULL AND revoked_at < ?) OR expires_at < ?)',
  'iam_sessions.delete': 'DELETE FROM iam_sessions WHERE ((revoked_at IS NOT NULL AND revoked_at < ?) OR expires_at < ?) AND id NOT IN (SELECT session_id FROM iam_refresh_tokens)',
  'iam_password_resets.delete': 'DELETE FROM iam_password_resets WHERE expires_at < ?',
  'iam_login_throttle.delete': 'DELETE FROM iam_login_throttle WHERE last_failed_at < ?',
  'iam_login_events.delete': 'DELETE FROM iam_login_events WHERE at < ?',
  'org_companies.select': 'SELECT id FROM org_companies WHERE is_active = 1',
});

const sql = (name) => {
  const text = SQL[name];
  if (text === undefined) throw new Error(`No statement "${name}" in modules/iam/repository.js`);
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
