// PACK-71 (AUD-DEF-003, ADR-825): the SQL that the mount file of `plan` (index.js) runs: its job handlers, event consumers, workflow,
// search and record adapters. Named, parameterised statements; index.js calls them by name and keeps its logic. Moved verbatim.
const SQL = Object.freeze({
  'sqlite_master.select': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'plan_schedules'`,
  'plan_schedules.select': 'SELECT x.*, p.code, p.name AS pname FROM plan_schedules x JOIN org_projects p ON p.id = x.org_project_id WHERE x.id = ?',
  'plan_dependencies.select': `SELECT SUM(total_float < 0) AS neg, SUM(constraint_type <> 'NONE') AS cons, SUM(act_type = 'MILESTONE') AS ms, (SELECT COUNT(*) FROM plan_dependencies d WHERE d.schedule_id = ? AND d.deleted_at IS NULL) AS links FROM plan_activities WHERE schedule_id = ? AND deleted_at IS NULL`,
  'plan_activities.select': `SELECT COUNT(*) AS n FROM plan_activities a WHERE a.schedule_id = ? AND a.deleted_at IS NULL AND a.act_type IN ('TASK', 'MILESTONE') AND NOT EXISTS (SELECT 1 FROM plan_dependencies d WHERE d.deleted_at IS NULL AND d.succ_id = a.id) AND NOT EXISTS (SELECT 1 FROM plan_dependencies d WHERE d.deleted_at IS NULL AND d.pred_id = a.id)`,
  'plan_schedules.select2': `SELECT doc_no, finish_date FROM plan_schedules WHERE org_project_id = ? AND status = 'APPROVED' AND id <> ? AND deleted_at IS NULL`,
  'plan_schedules.select3': 'SELECT id, doc_no, version_no, status FROM plan_schedules WHERE org_project_id = ? AND id <> ? AND deleted_at IS NULL ORDER BY version_no',
  'plan_schedules.select4': 'SELECT id, org_project_id FROM plan_schedules WHERE company_id = ? AND deleted_at IS NULL AND doc_no LIKE ? ORDER BY id DESC LIMIT ?',
  'plan_schedules.select5': 'SELECT id FROM plan_schedules WHERE company_id = ? AND org_project_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT ?',
  'plan_schedules.select6': 'SELECT company_id, org_project_id, status FROM plan_schedules WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
  'plan_baselines.select': 'SELECT x.id, x.company_id, x.doc_no, x.name, x.org_project_id, x.schedule_id, x.baseline_no, x.revision_type, x.reason, x.change_summary, x.change_json, x.start_date, x.finish_date, x.activities_count, x.critical_count, x.links_count, x.status, x.requested_by, x.previous_baseline_id, p.code, p.name AS pname FROM plan_baselines x JOIN org_projects p ON p.id = x.org_project_id WHERE x.id = ?',
  'plan_schedules.select7': 'SELECT doc_no, version_no, status FROM plan_schedules WHERE id = ?',
  'plan_baselines.select2': 'SELECT doc_no, baseline_no, finish_date FROM plan_baselines WHERE id = ?',
  'plan_baselines.select3': 'SELECT id, doc_no, baseline_no, status, is_current FROM plan_baselines WHERE org_project_id = ? AND id <> ? AND deleted_at IS NULL ORDER BY baseline_no',
  'plan_baselines.select4': 'SELECT id, org_project_id FROM plan_baselines WHERE company_id = ? AND deleted_at IS NULL AND doc_no LIKE ? ORDER BY id DESC LIMIT ?',
  'plan_baselines.select5': 'SELECT id FROM plan_baselines WHERE company_id = ? AND org_project_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT ?',
  'plan_baselines.select6': 'SELECT company_id, org_project_id, status FROM plan_baselines WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
  'plan_weekly_plans.select': 'SELECT x.*, p.code, p.name AS pname FROM plan_weekly_plans x JOIN org_projects p ON p.id = x.org_project_id WHERE x.id = ?',
  'plan_weekly_items.select': `SELECT COUNT(*) AS n FROM plan_weekly_items i WHERE i.plan_id = ? AND i.deleted_at IS NULL AND EXISTS (SELECT 1 FROM plan_constraints c WHERE c.activity_id = i.activity_id AND c.status = 'OPEN' AND c.deleted_at IS NULL)`,
  'plan_weekly_plans.select2': `SELECT doc_no, week_start, ppc FROM plan_weekly_plans WHERE org_project_id = ? AND status = 'CLOSED' AND deleted_at IS NULL ORDER BY week_start DESC LIMIT 1`,
  'plan_weekly_plans.select3': 'SELECT id, doc_no, revision_no, status FROM plan_weekly_plans WHERE org_project_id = ? AND week_start = ? AND id <> ? AND deleted_at IS NULL ORDER BY revision_no',
  'plan_weekly_plans.select4': 'SELECT id, org_project_id FROM plan_weekly_plans WHERE company_id = ? AND deleted_at IS NULL AND doc_no LIKE ? ORDER BY id DESC LIMIT ?',
  'plan_weekly_plans.select5': 'SELECT id FROM plan_weekly_plans WHERE company_id = ? AND org_project_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT ?',
  'plan_weekly_plans.select6': 'SELECT company_id, org_project_id, status FROM plan_weekly_plans WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
  'plan_delays.select': 'SELECT x.*, p.code, p.name AS pname FROM plan_delays x JOIN org_projects p ON p.id = x.org_project_id WHERE x.id = ?',
  'plan_delay_evidence.select': 'SELECT entity, COUNT(*) AS n FROM plan_delay_evidence WHERE delay_id = ? AND deleted_at IS NULL GROUP BY entity',
  'plan_tia.select': 'SELECT completion_before, completion_after, impact_days, schedule_copy_ref FROM plan_tia WHERE id = ?',
  'plan_delays.select2': 'SELECT id, org_project_id FROM plan_delays WHERE company_id = ? AND deleted_at IS NULL AND doc_no LIKE ? ORDER BY id DESC LIMIT ?',
  'plan_delays.select3': 'SELECT id FROM plan_delays WHERE company_id = ? AND org_project_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT ?',
  'plan_delays.select4': 'SELECT company_id, org_project_id, status FROM plan_delays WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
});

const sql = (name) => {
  const text = SQL[name];
  if (text === undefined) throw new Error(`No statement "${name}" in modules/plan/repository.js`);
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
