// PACK-71 (AUD-DEF-003, ADR-825): the SQL that the mount file of `proc` (index.js) runs: its job handlers, event consumers, workflow,
// search and record adapters. Named, parameterised statements; index.js calls them by name and keeps its logic. Moved verbatim.
const SQL = Object.freeze({
  'sqlite_master.select': `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'proc_requisitions'`,
  'org_companies.select': 'SELECT id FROM org_companies',
  'proc_rfq_vendors.select': 'SELECT company_id FROM proc_rfq_vendors WHERE token_hash = ?',
  'proc_purchase_orders.select': 'SELECT company_id FROM proc_purchase_orders WHERE ack_token_hash = ?',
  'proc_material_requests.select': 'SELECT x.*, p.code, s.code AS scode FROM proc_material_requests x JOIN org_projects p ON p.id = x.org_project_id JOIN org_sites s ON s.id = x.mr_site_id WHERE x.id = ?',
  'proc_mr_lines.select': 'SELECT l.qty, l.uom, i.code, i.name FROM proc_mr_lines l JOIN mdm_items i ON i.id = l.item_id WHERE l.mr_id = ? AND l.deleted_at IS NULL ORDER BY l.line_no',
  'site_work_authorisations.select': 'SELECT wa_no FROM site_work_authorisations WHERE id = ?',
  'proc_mr_lines.select2': 'SELECT l.id, l.item_id, l.qty, l.uom, i.code, i.name FROM proc_mr_lines l JOIN mdm_items i ON i.id = l.item_id WHERE l.mr_id = ? AND l.deleted_at IS NULL ORDER BY l.line_no',
  'proc_stock_levels.select': `SELECT COALESCE(SUM(free_qty), 0) AS n FROM proc_stock_levels WHERE item_id = ? AND (store_site_id = ? OR store_kind = 'NEARBY') AND deleted_at IS NULL`,
  'proc_material_requests.select2': 'SELECT id, org_project_id, mr_site_id FROM proc_material_requests WHERE company_id = ? AND deleted_at IS NULL AND (doc_no LIKE ? OR purpose LIKE ?) ORDER BY id DESC LIMIT ?',
  'proc_material_requests.select3': 'SELECT id FROM proc_material_requests WHERE company_id = ? AND org_project_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT ?',
  'proc_material_requests.select4': 'SELECT company_id, org_project_id, mr_site_id, status FROM proc_material_requests WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
  'proc_requisitions.select': 'SELECT x.*, p.code, s.code AS scode FROM proc_requisitions x JOIN org_projects p ON p.id = x.org_project_id LEFT JOIN org_sites s ON s.id = x.pr_site_id WHERE x.id = ?',
  'proc_pr_lines.select': 'SELECT l.qty, l.uom, l.est_amount, l.service_desc, i.code, i.name FROM proc_pr_lines l LEFT JOIN mdm_items i ON i.id = l.item_id WHERE l.pr_id = ? AND l.deleted_at IS NULL ORDER BY l.line_no',
  'proc_requisitions.select2': 'SELECT id, org_project_id, pr_site_id FROM proc_requisitions WHERE company_id = ? AND deleted_at IS NULL AND (doc_no LIKE ? OR purpose LIKE ?) ORDER BY id DESC LIMIT ?',
  'proc_requisitions.select3': 'SELECT id FROM proc_requisitions WHERE company_id = ? AND org_project_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT ?',
  'proc_requisitions.select4': 'SELECT company_id, org_project_id, pr_site_id, status FROM proc_requisitions WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
  'proc_item_params.select': 'SELECT x.*, i.code, i.name FROM proc_item_params x JOIN mdm_items i ON i.id = x.item_id WHERE x.id = ?',
  'proc_item_params.select2': `SELECT lead_time_days, moq, safety_stock FROM proc_item_params WHERE company_id = ? AND item_id = ? AND COALESCE(vendor_id, 0) = ? AND status = 'APPROVED' AND effective_from <= ? AND deleted_at IS NULL ORDER BY effective_from DESC LIMIT 1`,
  'proc_mrp_proposals.select': 'SELECT DISTINCT pr_id FROM proc_mrp_proposals WHERE run_id = ? AND pr_id IS NOT NULL',
  'proc_mrp_runs.select': 'SELECT id, org_project_id FROM proc_mrp_runs WHERE company_id = ? AND deleted_at IS NULL AND doc_no LIKE ? ORDER BY id DESC LIMIT ?',
  'proc_mrp_runs.select2': 'SELECT id FROM proc_mrp_runs WHERE company_id = ? AND org_project_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT ?',
  'proc_rfqs.select': 'SELECT x.*, p.code FROM proc_rfqs x JOIN org_projects p ON p.id = x.org_project_id WHERE x.id = ?',
  'proc_rfq_vendors.select2': 'SELECT vendor_id FROM proc_rfq_vendors WHERE rfq_id = ? AND deleted_at IS NULL',
  'mdm_partners.select': 'SELECT COALESCE(trade_name, legal_name) AS n FROM mdm_partners WHERE id = ?',
  'proc_rfqs.select2': 'SELECT id, org_project_id FROM proc_rfqs WHERE company_id = ? AND deleted_at IS NULL AND (doc_no LIKE ? OR title LIKE ?) ORDER BY id DESC LIMIT ?',
  'proc_rfqs.select3': 'SELECT id FROM proc_rfqs WHERE company_id = ? AND org_project_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT ?',
  'proc_quotations.select': 'SELECT id, org_project_id FROM proc_quotations WHERE company_id = ? AND deleted_at IS NULL AND (doc_no LIKE ? OR quote_ref LIKE ?) ORDER BY id DESC LIMIT ?',
  'proc_quotations.select2': 'SELECT id FROM proc_quotations WHERE company_id = ? AND org_project_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT ?',
  'proc_comparative_statements.select': 'SELECT x.*, p.code, f.doc_no AS rfq_no, f.title FROM proc_comparative_statements x JOIN org_projects p ON p.id = x.org_project_id JOIN proc_rfqs f ON f.id = x.rfq_id WHERE x.id = ?',
  'proc_cs_lines.select': 'SELECT DISTINCT vendor_id FROM proc_cs_lines WHERE cs_id = ? AND selected_qty > 0 AND deleted_at IS NULL',
  'proc_cs_lines.select2': 'SELECT COALESCE(SUM(ROUND(l.qty * c.landed_rate / 1000.0)), 0) AS v FROM proc_cs_lines c JOIN proc_rfq_lines l ON l.id = c.rfq_line_id WHERE c.cs_id = ? AND c.is_l1 = 1 AND c.selected_qty > 0 AND c.deleted_at IS NULL',
  'proc_comparative_statements.select2': 'SELECT id, org_project_id FROM proc_comparative_statements WHERE company_id = ? AND deleted_at IS NULL AND doc_no LIKE ? ORDER BY id DESC LIMIT ?',
  'proc_comparative_statements.select3': 'SELECT id FROM proc_comparative_statements WHERE company_id = ? AND org_project_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT ?',
  'proc_comparative_statements.select4': 'SELECT company_id, org_project_id, status FROM proc_comparative_statements WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
  'proc_purchase_orders.select2': 'SELECT x.*, p.code, COALESCE(v.trade_name, v.legal_name) AS vname FROM proc_purchase_orders x JOIN org_projects p ON p.id = x.org_project_id JOIN mdm_partners v ON v.id = x.vendor_id WHERE x.id = ?',
  'proc_po_lines.select': 'SELECT description, qty, uom, rate, cs_rate FROM proc_po_lines WHERE po_id = ? AND deleted_at IS NULL ORDER BY line_no',
  'proc_po_amendments.select': 'SELECT a.*, x.doc_no, x.company_id AS cid, x.org_project_id, x.total_amount AS po_total FROM proc_po_amendments a JOIN proc_purchase_orders x ON x.id = a.po_id WHERE a.id = ?',
  'proc_po_lines.select2': 'SELECT description, qty, received_qty, balance_qty, uom FROM proc_po_lines WHERE po_id = ? AND deleted_at IS NULL ORDER BY line_no',
  'proc_po_advances.select': 'SELECT a.*, x.doc_no AS po_no, x.company_id AS cid, x.org_project_id, x.vendor_id FROM proc_po_advances a JOIN proc_purchase_orders x ON x.id = a.po_id WHERE a.id = ?',
  'proc_po_lines.select3': 'SELECT description, rate, cs_rate, benchmark_rate FROM proc_po_lines WHERE po_id = ? AND deleted_at IS NULL',
  'proc_purchase_orders.select3': 'SELECT id, org_project_id, po_site_id FROM proc_purchase_orders WHERE company_id = ? AND deleted_at IS NULL AND doc_no LIKE ? ORDER BY id DESC LIMIT ?',
  'proc_purchase_orders.select4': 'SELECT id FROM proc_purchase_orders WHERE company_id = ? AND org_project_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT ?',
  'proc_purchase_orders.select5': 'SELECT company_id, org_project_id, po_site_id, status FROM proc_purchase_orders WHERE id = ? AND company_id = ? AND deleted_at IS NULL',
  'proc_rate_contracts.select': 'SELECT x.*, COALESCE(v.trade_name, v.legal_name) AS vname FROM proc_rate_contracts x JOIN mdm_partners v ON v.id = x.vendor_id WHERE x.id = ?',
  'proc_rc_lines.select': 'SELECT description, uom, rate, ceiling_qty FROM proc_rc_lines WHERE rc_id = ? AND deleted_at IS NULL ORDER BY line_no',
  'proc_rc_revisions.select': 'SELECT v.*, x.doc_no, x.company_id AS cid FROM proc_rc_revisions v JOIN proc_rate_contracts x ON x.id = v.rc_id WHERE v.id = ?',
  'proc_service_orders.select': 'SELECT x.*, p.code, COALESCE(v.trade_name, v.legal_name) AS vname FROM proc_service_orders x JOIN org_projects p ON p.id = x.org_project_id JOIN mdm_partners v ON v.id = x.vendor_id WHERE x.id = ?',
  'proc_so_lines.select': 'SELECT description, pricing_kind, qty, uom, rate FROM proc_so_lines WHERE so_id = ? AND deleted_at IS NULL ORDER BY line_no',
  'proc_service_entries.select': 'SELECT e.*, o.doc_no AS so_no, o.title FROM proc_service_entries e JOIN proc_service_orders o ON o.id = e.so_id WHERE e.id = ?',
  'proc_se_lines.select': 'SELECT l.qty, l.rate, o.description, o.uom FROM proc_se_lines l JOIN proc_so_lines o ON o.id = l.so_line_id WHERE l.se_id = ? AND l.deleted_at IS NULL',
  'xpd_expediting_plans.select': 'SELECT x.*, o.doc_no AS ono, p.code AS pcode, COALESCE(v.trade_name, v.legal_name) AS vname FROM xpd_expediting_plans x JOIN proc_purchase_orders o ON o.id = x.po_id JOIN org_projects p ON p.id = x.org_project_id JOIN mdm_partners v ON v.id = o.vendor_id WHERE x.id = ?',
  'xpd_milestones.select': 'SELECT name, planned_date FROM xpd_milestones WHERE plan_id = ? AND deleted_at IS NULL ORDER BY seq_no',
  'xpd_inspections.select': 'SELECT x.*, o.doc_no AS ono, p.code AS pcode, COALESCE(v.trade_name, v.legal_name) AS vname FROM xpd_inspections x JOIN proc_purchase_orders o ON o.id = x.po_id JOIN org_projects p ON p.id = x.org_project_id JOIN mdm_partners v ON v.id = o.vendor_id WHERE x.id = ?',
  'vnd_prequalifications.select': 'SELECT x.*, COALESCE(v.trade_name, v.legal_name) AS vname FROM vnd_prequalifications x JOIN mdm_partners v ON v.id = x.partner_id WHERE x.id = ?',
  'mdm_item_categories.select': 'SELECT name FROM mdm_item_categories WHERE id = ?',
  'vnd_suspensions.select': 'SELECT x.*, COALESCE(v.trade_name, v.legal_name) AS vname FROM vnd_suspensions x JOIN mdm_partners v ON v.id = x.partner_id WHERE x.id = ?',
});

const sql = (name) => {
  const text = SQL[name];
  if (text === undefined) throw new Error(`No statement "${name}" in modules/proc/repository.js`);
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
