// Part 27 (briefs P729–P730): the synthetic world of the governed reports and the report builder.
import { expect } from '@playwright/test';
import { db, fill, H } from './hse-helpers.js';
import { bxWorld } from './bx-fixture.js';

// The world of e2e/bx-fixture.js (HWY with records, BLD with none, the p2701–p2708 flags, the G1/G2 gates), and:
//  - the quality engineer, the accounts manager and the commercial manager (each reads some governed datasets: their own source permissions);
//  - the PACK-62 flag and the flags of its three source registers (client billing, subcontract billing, snags);
//  - HWY: two client bills (October and November, gross ₹10,00,000.00 and ₹5,00,000.00, net ₹9,00,000.00 and ₹4,50,000.00) and a cancelled one
//    the datasets leave out; a subcontract bill; two snags (one open and overdue). BLD has none: no data, not zero;
//  - client billing certified (the project controls manager asks, the CFO approves); subcontract billing and snags not certified;
//  - this month's snapshot of client billing (captured by an administrator who also reads bills);
//  - the project manager's governed report "Billing by project" (project, gross, net), shared with the quantity surveyor;
//  - the project director's builder report "Projects in setup" (code, project, lifecycle; lifecycle state Setup).
export const BG_ROLES = ['QCE', 'ACCMGR', 'COMMGR'];
const G = '/bi/governed';

/** @returns {Promise<any>} */
export async function bgWorld(request, tag) {
  const w = await bxWorld(request, tag);
  const d = db();
  try {
    for (const r of BG_ROLES) fill(d, 'iam_users', { company_id: w.c, username: w.u(r), display_name: w.u(r), roles_json: JSON.stringify([r]), email: `${w.u(r)}@example.com`, status: 'ACTIVE', is_active: 1 });
    for (const key of ['ff.bi.pack62', 'ff.bill.p2203', 'ff.bill.p2205', 'ff.qa.p1806']) d.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, ?, 'P729 fixture', 0, 1)").run(key, w.c);
    const contract = fill(d, 'ctr_contracts', { company_id: w.c, org_project_id: w.hwy, contract_no: `${w.T}-CON`, title: 'Highway package', contract_type: 'ITEM_RATE', original_paise: 200_000_000, status: 'APPROVED' });
    const bill = d.prepare(`INSERT INTO bill_client_bills (company_id, doc_no, bill_no, org_project_id, contract_id, seq_no, period_from, period_to, gross_paise, gst_paise, deductions_paise, net_paise, status, client_state)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 'SENT')`);
    bill.run(w.c, `${w.T}-CB1`, `${w.T}-CB1`, w.hwy, contract, 1, '2026-10-01', '2026-10-31', 100_000_000, 10_000_000, 90_000_000, 'APPROVED');
    bill.run(w.c, `${w.T}-CB2`, `${w.T}-CB2`, w.hwy, contract, 2, '2026-11-01', '2026-11-30', 50_000_000, 5_000_000, 45_000_000, 'SUBMITTED');
    bill.run(w.c, `${w.T}-CB3`, `${w.T}-CB3`, w.hwy, contract, 3, '2026-11-01', '2026-11-30', 7_000_000, 0, 7_000_000, 'CANCELLED');
    const sub = Number(d.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, constitution, steward_role, partner_status) VALUES (?, ?, 'Kaveri Builders', 'OTHER', 'COMMGR', 'ACTIVE')").run(w.c, `${w.T}-SUB`).lastInsertRowid);
    const order = fill(d, 'ctr_work_orders', { company_id: w.c, org_project_id: w.hwy, contract_id: contract, subcontractor_id: sub, wo_no: `${w.T}-WO`, wo_type: 'ITEM_RATE', title: 'Earthwork', start_date: '2026-10-01', end_date: '2026-11-30', status: 'APPROVED' });
    d.prepare(`INSERT INTO bill_sub_bills (company_id, doc_no, bill_no, org_project_id, wo_id, subcontractor_id, seq_no, period_from, period_to, gross_paise, tds_paise, deductions_paise, net_paise, status)
      VALUES (?, ?, ?, ?, ?, ?, 1, '2026-11-01', '2026-11-30', 20000000, 400000, 1000000, 18600000, 'APPROVED')`).run(w.c, `${w.T}-SB1`, `${w.T}-SB1`, w.hwy, order, sub);
    const snag = d.prepare("INSERT INTO qa_snags (company_id, doc_no, org_project_id, category, description, raised_by, punch_class, priority, status, due_date) VALUES (?, ?, ?, 'CIVIL', 'Crack in plaster', 'qce', 'A', 'HIGH', ?, ?)");
    snag.run(w.c, `${w.T}-SN1`, w.hwy, 'OPEN', '2026-01-10'); snag.run(w.c, `${w.T}-SN2`, w.hwy, 'RECTIFIED', '2026-01-10');
  } finally { d.close(); }
  const once = () => ({ 'idempotency-key': `${w.T}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}` });
  const call = async (roles, user, method, path, body) => {
    const res = await request[method](`/api/v1${path}`, { headers: { ...H(roles, w.c, user), ...once() }, data: body });
    expect(res.status(), `${method} ${path}: ${await res.text()}`).toBeLessThan(300);
    return (await res.json()).data;
  };
  w.call = call;
  // client billing certified by maker-checker
  const asked = await call('PCMGR', w.u('PCMGR'), 'post', `${G}/datasets/client-billing/certification`, { certify: true, reason: 'Reviewed definition and sources' });
  await call('CFO', w.u('CFO'), 'post', `${G}/certification-requests/${asked.id}/decision`, { action: 'approve', comment: 'Checked against the bill register' });
  // this month's snapshot (bi.snapshot.run with the bill permission)
  w.snapshot = await call('SYSADM,QS', w.u('SYSADM'), 'post', `${G}/datasets/client-billing/snapshots`, {});
  expect(w.snapshot.captured).toBe(true);
  w.month = w.snapshot.period;
  w.govReport = await call('PM', w.u('PM'), 'post', `${G}/reports`, { name: 'Billing by project', dataset: 'client-billing', definition: { dimensions: ['project'], measures: ['gross', 'net'], filters: {} }, roles: ['QS'] });
  w.builderReport = (await call('PD', w.u('PD'), 'post', '/bi/custom-reports', { name: 'Projects in setup', fields: ['code', 'name', 'stateLabel'], state: 'SETUP', groupBy: '', shared: false, roles: [] }));
  return w;
}
