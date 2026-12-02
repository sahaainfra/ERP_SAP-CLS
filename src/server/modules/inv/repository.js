// PACK-71 (AUD-DEF-003, ADR-825): the SQL that the mount file of `inv` (index.js) runs: its job handlers, event consumers, workflow,
// search and record adapters. Named, parameterised statements; index.js calls them by name and keeps its logic. Moved verbatim.
const SQL = Object.freeze({
  'sqlite_master.select': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'inv_stores'`,
  'org_companies.select': 'SELECT id FROM org_companies',
  'org_companies.select2': 'SELECT 1 FROM org_companies',
  'inv_stores.select': 'SELECT s.*, p.code AS pcode FROM inv_stores s LEFT JOIN org_projects p ON p.id = s.org_project_id WHERE s.id = ?',
  'inv_store_changes.select': 'SELECT c.*, s.code, s.name FROM inv_store_changes c JOIN inv_stores s ON s.id = c.store_id WHERE c.id = ?',
  'inv_adjustments.select': 'SELECT a.*, s.code AS scode FROM inv_adjustments a JOIN inv_stores s ON s.id = a.store_id WHERE a.id = ?',
  'inv_gate_inward.select': 'SELECT x.*, t.name AS sname FROM inv_gate_inward x JOIN org_sites t ON t.id = x.org_site_id WHERE x.id = ?',
  'inv_gate_passes.select': 'SELECT x.*, t.name AS sname FROM inv_gate_passes x JOIN org_sites t ON t.id = x.org_site_id WHERE x.id = ?',
  'inv_grns.select': 'SELECT g.*, s.code AS scode, v.legal_name AS vname FROM inv_grns g JOIN inv_stores s ON s.id = g.store_id JOIN mdm_partners v ON v.id = g.vendor_id WHERE g.id = ?',
  'inv_grn_lines.select': 'SELECT l.*, i.code FROM inv_grn_lines l JOIN mdm_items i ON i.id = l.item_id WHERE l.grn_id = ? AND l.deleted_at IS NULL ORDER BY l.line_no',
  'proc_purchase_orders.select': 'SELECT doc_no FROM proc_purchase_orders WHERE id = ?',
  'inv_rtvs.select': 'SELECT r.*, v.legal_name AS vname, g.doc_no AS gno FROM inv_rtvs r JOIN mdm_partners v ON v.id = r.vendor_id JOIN inv_grns g ON g.id = r.grn_id WHERE r.id = ?',
  'inv_issues.select': 'SELECT i.*, s.code AS scode FROM inv_issues i JOIN inv_stores s ON s.id = i.store_id WHERE i.id = ?',
  'inv_issue_lines.select': 'SELECT l.*, i.code FROM inv_issue_lines l JOIN mdm_items i ON i.id = l.item_id WHERE l.issue_id = ? AND l.deleted_at IS NULL ORDER BY l.line_no',
  'inv_site_returns.select': 'SELECT r.*, i.doc_no AS ino FROM inv_site_returns r JOIN inv_issues i ON i.id = r.issue_id WHERE r.id = ?',
  'inv_transfers.select': 'SELECT t.*, f.code AS fcode, o.code AS tcode FROM inv_transfers t JOIN inv_stores f ON f.id = t.from_store_id JOIN inv_stores o ON o.id = t.to_store_id WHERE t.id = ?',
  'inv_transfer_lines.select': 'SELECT l.*, i.code FROM inv_transfer_lines l JOIN mdm_items i ON i.id = l.item_id WHERE l.transfer_id = ? AND l.deleted_at IS NULL ORDER BY l.line_no',
  'inv_transfer_discrepancies.select': 'SELECT d.*, t.doc_no, t.company_id AS cid FROM inv_transfer_discrepancies d JOIN inv_transfers t ON t.id = d.transfer_id WHERE d.id = ?',
  'inv_count_plans.select': 'SELECT p.*, s.code AS scode FROM inv_count_plans p JOIN inv_stores s ON s.id = p.store_id WHERE p.id = ?',
  'inv_reorder_changes.select': 'SELECT c.*, s.code AS scode FROM inv_reorder_changes c JOIN inv_stores s ON s.id = c.store_id WHERE c.id = ?',
  'rta_movements.select': 'SELECT m.*, i.code AS icode FROM rta_movements m JOIN mdm_items i ON i.id = m.item_id WHERE m.id = ?',
  'rta_damage_recoveries.select': 'SELECT r.*, i.code AS icode FROM rta_damage_recoveries r JOIN mdm_items i ON i.id = r.item_id WHERE r.id = ?',
  'mrc_reconciliations.select': 'SELECT r.*, p.code AS pcode, s.code AS scode FROM mrc_reconciliations r JOIN org_projects p ON p.id = r.org_project_id JOIN org_sites s ON s.id = r.org_site_id WHERE r.id = ?',
  'mrc_lines.select': 'SELECT over_allowed AS o, recovery_amount AS a FROM mrc_lines WHERE recon_id = ? AND deleted_at IS NULL',
  'ast_small_assets.select': 'SELECT a.*, i.code AS icode FROM ast_small_assets a JOIN mdm_items i ON i.id = a.item_id WHERE a.id = ?',
  'ast_loss_reports.select': 'SELECT l.*, a.tag_code FROM ast_loss_reports l JOIN ast_small_assets a ON a.id = l.asset_id WHERE l.id = ?',
  'inv_scrap_disposals.select': 'SELECT d.*, s.code AS scode FROM inv_scrap_disposals d JOIN inv_stores s ON s.id = d.store_id WHERE d.id = ?',
  'mdm_partners.select': 'SELECT legal_name FROM mdm_partners WHERE id = ?',
});

const sql = (name) => {
  const text = SQL[name];
  if (text === undefined) throw new Error(`No statement "${name}" in modules/inv/repository.js`);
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
