// Part 27 (briefs P719–P721): the synthetic world of the role dashboard, the dashboard inventory and the leakage & controls tower.
import { expect } from '@playwright/test';
import { api, company, db, fill, H } from './hse-helpers.js';
import { todayIST } from '../src/shared/dates.js';

// One company (the shape of e2e/bi-leakage.spec.js and e2e/bi-role-dashboards.spec.js), with the p2701–p2703, p2709 and p2710 flags on:
//  - HWY (Highway package 7, project manager PM) has the records the detection rules read: two bills of Shree Aggregates with the same bill number
//    and amount (a duplicate invoice), four orders to Deccan Bitumen within a week (a split order) of which one is priced above the benchmark,
//    cement in a store untouched for 240 days (dead stock), and an emergency exception of the order-above-budget control. Two control points:
//    CP-PROC-01 enforced and CP-INV-02 observed.
//  - BLD (Depot building) has no records: no findings, which is not a value at risk of zero.
//  The detection rules run as the background job (as the CFO) and raise the findings.
export const LK_ROLES = ['DIR', 'CFO', 'PD', 'PCMGR', 'AUD', 'PM', 'PROCMGR', 'ACCMGR', 'SE', 'ITADM', 'SYSADM', 'X-CLI'];

/** @returns {Promise<any>} */
export async function lkWorld(request, tag) {
  const T = tag.toUpperCase(); const low = tag.toLowerCase(); const c = await company(request, T); const u = (r) => `${low}-${r.toLowerCase()}`;
  const as = (role, method, path, body) => api(request, c, role, u(role), method, path, body);
  const ago = (n) => todayIST(new Date(Date.now() - n * 86_400_000));
  const agoIso = (n) => new Date(Date.now() - n * 86_400_000).toISOString();
  const d = db(); const ids = {};
  try {
    for (const r of LK_ROLES) fill(d, 'iam_users', { company_id: c, username: u(r), display_name: u(r), roles_json: JSON.stringify([r]), email: `${u(r)}@example.com`, status: 'ACTIVE', is_active: 1 });
    for (const key of ['ff.bi.p2701', 'ff.bi.p2702', 'ff.bi.p2703', 'ff.bi.p2709', 'ff.bi.p2710']) d.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, ?, 'P719 fixture', 0, 1)").run(key, c);
    for (const [code, name] of [['G1', 'Platform Gate'], ['G2', 'Workforce Gate']]) d.prepare("INSERT INTO hr_gates (company_id, code, name, status, catalogue_version, passed_at) VALUES (?, ?, ?, 'PASSED', 'e2e', CURRENT_TIMESTAMP)").run(c, code, name);
    const project = (k, name, type) => {
      const id = fill(d, 'org_projects', { company_id: c, code: `${T}${k}`, name, type, status: 'ACTIVE' });
      d.prepare("INSERT INTO proj_projects (company_id, project_id, pm_user, contract_value, start_date, scheduled_completion, created_by) VALUES (?, ?, ?, 100000000, '2026-01-01', '2027-12-31', 'e2e')").run(c, id, u('PM'));
      return id;
    };
    ids.hwy = project('HWY', 'Highway package 7', 'ROAD'); ids.bld = project('BLD', 'Depot building', 'BUILDING');
    const site = fill(d, 'org_sites', { company_id: c, org_project_id: ids.hwy, code: `${T}S1`, name: 'Km 12 camp', status: 'ACTIVE' });
    fill(d, 'org_sites', { company_id: c, org_project_id: ids.bld, code: `${T}S2`, name: 'Depot yard', status: 'ACTIVE' });
    const vendor = (code, name) => Number(d.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, partner_status, steward_role, created_by) VALUES (?, ?, ?, ?, 'PRIVATE_LIMITED', 'ACTIVE', 'PROCMGR', 'e2e')").run(c, code, name, name).lastInsertRowid);
    const aggregates = vendor(`${T}-SA`, 'Shree Aggregates'); const bitumen = vendor(`${T}-BT`, 'Deccan Bitumen');
    const item = Number(d.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from) VALUES (?, ?, 'OPC cement 53 grade', 'MATERIAL', 2, 'bag', '2024-01-01')").run(c, `${T}-CEM`).lastInsertRowid);
    const bill = d.prepare("INSERT INTO ap_bills (company_id, doc_no, bill_source, org_project_id, org_site_id, partner_id, payee_name, bill_no, bill_date, due_date, total_paise, status) VALUES (?, ?, 'DIRECT', ?, ?, ?, 'Shree Aggregates', 'SA-1042', ?, ?, 18450000, 'APPROVED')");
    bill.run(c, `${T}-APB1`, ids.hwy, site, aggregates, ago(12), ago(-18)); bill.run(c, `${T}-APB2`, ids.hwy, site, aggregates, ago(9), ago(-21));
    const po = d.prepare("INSERT INTO proc_purchase_orders (company_id, doc_no, doc_date, org_project_id, po_site_id, vendor_id, total_amount, status, requested_by) VALUES (?, ?, ?, ?, ?, ?, ?, 'APPROVED', 'buyer')");
    po.run(c, `${T}-PO1`, ago(8), ids.hwy, site, bitumen, 24_000_000); po.run(c, `${T}-PO2`, ago(6), ids.hwy, site, bitumen, 23_500_000); po.run(c, `${T}-PO3`, ago(4), ids.hwy, site, bitumen, 22_000_000);
    const big = Number(po.run(c, `${T}-PO4`, ago(2), ids.hwy, site, bitumen, 90_000_000).lastInsertRowid);
    d.prepare("INSERT INTO proc_po_lines (company_id, po_id, line_no, description, qty, uom, rate, benchmark_rate) VALUES (?, ?, 1, 'Bitumen VG-30', 40000, 't', 5200000, 4600000)").run(c, big);
    const store = Number(d.prepare("INSERT INTO inv_stores (company_id, code, name, store_type, org_project_id, org_site_id, store_status, requested_by) VALUES (?, ?, 'Km 12 store', 'SITE_STORE', ?, ?, 'ACTIVE', 'x')").run(c, `${T}-ST`, ids.hwy, site).lastInsertRowid);
    const bin = Number(d.prepare("INSERT INTO inv_bins (company_id, store_id, code, is_default, created_by) VALUES (?, ?, 'MAIN', 1, 'e2e')").run(c, store).lastInsertRowid);
    d.prepare("INSERT INTO inv_stock_ledger (company_id, doc_no, store_id, bin_id, item_id, txn_type, txn_date, qty_in, balance_qty, balance_value, posted_by) VALUES (?, ?, ?, ?, ?, 'RECEIPT', ?, 80000, 80000, 6400000, 'x')").run(c, `${T}-SL`, store, bin, item, ago(240));
    const cp = Number(d.prepare("INSERT INTO pcs_control_points (company_id, code, module, stage, description, rule_ref, enforcement, owner_role, mode) VALUES (?, 'CP-PROC-01', 'proc', 'APPROVE', 'Order above budget', 'x', 'EXCEPTION', 'PROCMGR', 'ENFORCE')").run(c).lastInsertRowid);
    d.prepare("INSERT INTO pcs_control_points (company_id, code, module, stage, description, rule_ref, enforcement, owner_role, mode) VALUES (?, 'CP-INV-02', 'inv', 'RECORD', 'Issue above norm', 'x', 'WARN', 'STOREMGR', 'OBSERVE')").run(c);
    d.prepare("INSERT INTO pcs_exceptions (company_id, exception_no, control_id, control_code, entity, entity_id, reason_code, justification, value_at_risk, status, emergency, regularise_by, raised_by, project_id, created_at) VALUES (?, ?, ?, 'CP-PROC-01', 'po', '1', 'URGENT', 'Breakdown spares', 4500000, 'APPROVED', 1, ?, ?, ?, ?)")
      .run(c, `${T}-EXC1`, cp, agoIso(3), u('PROCMGR'), ids.hwy, agoIso(12));
  } finally { d.close(); }
  // the detection rules run as the background job
  const run = await request.post('/api/v1/bi/detection/runs', { headers: H('CFO', c, u('CFO')), data: {} });
  expect(run.status(), await run.text()).toBe(202);
  await expect.poll(async () => (await (await request.get('/api/v1/bi/leakage', { headers: H('CFO', c, u('CFO')) })).json()).data?.tiles?.open ?? 0, { timeout: 30_000 }).toBeGreaterThanOrEqual(5);
  const found = (await as('CFO', 'get', '/bi/findings?status=ACTIVE&pageSize=100')).rows;
  ids.dup = found.find((f) => f.ruleCode === 'DUP_INVOICE')?.id ?? found[0].id;
  ids.other = found.find((f) => f.id !== ids.dup).id;
  ids.findings = found.length;
  return { tag, T, c, u, as, ...ids };
}
