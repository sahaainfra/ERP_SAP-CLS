import { randomUUID } from 'node:crypto';
import { api, company, db, fill, world } from './hse-helpers.js';

// The synthetic posting engine and payables of P646–P650: a company with the 2026-27 financial year, one project (Tower A) and a site store, and
//  - history from before the engine in the outbox: two goods receipts (₹42,000 and ₹18,500.50 in May) and a vendor invoice of an unregistered supplier
//    (₹11,800, which cannot post); a replay of them sent by IT administration and approved by the accounts manager and the CFO (two post, one fails and
//    waits in Failed Postings), and a second replay left as a draft dry run;
//  - three direct expense bills of one vendor (Charminar Facility Services): ₹59,000 approved by the head of the maker's department and the accounts
//    manager, ₹23,600 waiting for approval and ₹11,800 a draft.
// Everything the people do is done through the API as the people who may do it; the history and the masters are rows put straight in the database.
export const PE_ROLES = [['fin', 'FINEX'], ['acc', 'ACCMGR'], ['cfo', 'CFO'], ['it', 'ITADM'], ['aud', 'AUD'], ['dir', 'DIR'], ['qs', 'QS'], ['head', 'PM']];
export const userOf = (w, role) => w.s.u(({ FINEX: 'fin', ACCMGR: 'acc', CFO: 'cfo', ITADM: 'it', AUD: 'aud', DIR: 'dir', QS: 'qs', PM: 'head' })[role]);

async function approveAll(request, c, who, docType) {
  for (let round = 0; round < 3; round += 1) {
    let acted = 0;
    for (const [roles, user] of who) {
      const tasks = ((await api(request, c, roles, user, 'get', '/workflow/tasks?mine=assigned')).rows ?? []).filter((t) => !docType || t.instance?.docType === docType);
      for (const t of tasks) { await api(request, c, roles, user, 'post', `/workflow/tasks/${t.id}/act`, { action: 'approve', comment: 'Fixture approval' }); acted += 1; }
    }
    if (!acted) return;
  }
}

/** @returns {Promise<any>} */
export async function peWorld(request, tag) {
  const c = await company(request, tag.toUpperCase());
  const s = world(c, tag, PE_ROLES); const T = s.T;
  const as = (role, method, path, body) => api(request, c, role, s.u(PE_ROLES.find((r) => r[1] === role)[0]), method, path, body);
  const opt = await as('FINEX', 'get', '/fin/journals/options');
  const expense = opt.accounts.find((a) => a.code === '560004').id;
  const d = db();
  let vendor;
  try {
    d.prepare("INSERT INTO core_company_settings (company_id, legal_name, gstins_json) VALUES (?, ?, ?) ON CONFLICT(company_id) DO UPDATE SET gstins_json = excluded.gstins_json").run(c, `${T} Infra Pvt Ltd`, JSON.stringify([{ gstin: '36AAACM1234F1Z5', stateCode: '36' }]));
    const store = fill(d, 'inv_stores', { company_id: c, code: `${T}-ST`, name: 'Tower A store', store_type: 'SITE_STORE', org_project_id: s.A, org_site_id: s.site, requested_by: 'e2e', store_status: 'ACTIVE' });
    const steel = Number(d.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, partner_status, steward_role, created_by) VALUES (?, ?, 'Godavari Steel Ltd', 'Godavari', 'PUBLIC_LIMITED', 'ACTIVE', 'PROCMGR', 'e2e')").run(c, `${T}-GS`).lastInsertRowid);
    vendor = Number(d.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, pan, partner_status, steward_role, created_by) VALUES (?, ?, 'Charminar Facility Services Pvt Ltd', 'Charminar', 'PRIVATE_LIMITED', 'AABCC1234F', 'ACTIVE', 'PROCMGR', 'e2e')").run(c, `${T}-CF`).lastInsertRowid);
    d.prepare("INSERT INTO mdm_partner_gstins (company_id, partner_id, gstin, state_code, gstin_status, created_by) VALUES (?, ?, '36AABCC1234F1Z9', '36', 'ACTIVE', 'e2e')").run(c, vendor);
    d.prepare("INSERT INTO mdm_partner_roles (company_id, partner_id, partner_role, created_by) VALUES (?, ?, 'VENDOR', 'e2e')").run(c, vendor);
    const outbox = (type, entity, entityId, data) => d.prepare("INSERT INTO core_outbox (event_type, aggregate_id, payload, published_at) VALUES (?, ?, ?, '2026-05-31T00:00:00Z')").run(type, String(entityId), JSON.stringify({ eventId: randomUUID(), type, version: 1, occurredAt: '2026-05-20T10:00:00Z', companyId: c, entity, entityId: String(entityId), actorId: 'e2e', data }));
    for (const [i, [date, rupees]] of [['2026-05-06', 42000], ['2026-05-18', 18500.5]].entries()) {
      const no = `GRN/${T}/${i + 1}`; const v = Math.round(rupees * 100);
      const g = fill(d, 'inv_grns', { company_id: c, doc_no: no, received_date: date, org_project_id: s.A, store_id: store, vendor_id: steel, total_value: v, status: 'APPROVED', emergency: 1, emergency_why: 'e2e', requested_by: 'e2e' });
      fill(d, 'inv_stock_ledger', { company_id: c, doc_no: no, store_id: store, item_id: 1, txn_type: 'RECEIPT', txn_date: date, qty_in: 1000, qty_out: 0, rate: v, value: v, balance_qty: 1000, balance_value: v });
      outbox('inv.grn.posted', 'inv_grns', g, { grnId: g, docNo: no, receivedOn: date, storeId: store, storeCode: `${T}-ST`, vendorId: steel, totalValue: v, lines: [] });
    }
    outbox('ap.invoice.matched', 'bill_vendor_invoices', 900000 + c, { invoiceId: 900000 + c, invoiceNo: `GS/${T}/77`, invoiceDate: '2026-05-25', kind: 'PO', projectId: s.A, vendorId: steel, vendorGstin: null, taxable: 10000, tax: 1800, total: 11800, debit: 0, payable: 11800, matchStatus: 'MATCHED', itc: [] });
    // the maker's department and its head (the first step of a direct expense bill)
    const uid = (u) => d.prepare('SELECT id FROM iam_users WHERE company_id = ? AND username = ?').get(c, u).id;
    const dept = fill(d, 'org_departments', { company_id: c, kind: 'DEPARTMENT', code: `${T}-ADM`, name: 'Administration' });
    fill(d, 'iam_user_profiles', { user_id: uid(s.u('fin')), company_id: c, department_id: dept, is_active: 1 });
    fill(d, 'org_assignments', { company_id: c, entity_type: 'DEPARTMENT', entity_id: dept, role: 'HEAD', user_id: uid(s.u('head')), effective_from: '2026-01-01', applied: 1, is_active: 1 });
  } finally { d.close(); }

  // the replay: dry run, sent, approved by the accounts manager and the CFO; a second one left as a draft
  const run1 = await as('ITADM', 'post', '/fin/replays', { eventTypes: ['inv.grn.posted', 'ap.invoice.matched'], from: '2026-04-01', to: '2026-05-31' });
  await as('ITADM', 'post', `/fin/replays/${run1.id}/submit`);
  await approveAll(request, c, [['ACCMGR', s.u('acc')], ['CFO', s.u('cfo')]], 'FIN_REPLAY');
  const run2 = await as('ITADM', 'post', '/fin/replays', { eventTypes: ['inv.grn.posted'], from: '2026-05-01', to: '2026-05-31' });
  const failed = (await api(request, c, 'ACCMGR', s.u('acc'), 'get', '/fin/postings?filter[status]=FAILED'));

  // the direct expense bills
  const bill = (billNo, billDate, description, amount, gst) => ({ partnerId: vendor, projectId: s.A, billNo, billDate, creditDays: null, description, expenseAccountId: expense, amount: String(amount), gst: String(gst), tdsNature: 'CONTRACTOR' });
  const b1 = await as('FINEX', 'post', '/fin/bills', bill('CFS/2207', '2026-07-05', 'Housekeeping of the site office for June', 50000, 9000)); await as('FINEX', 'post', `/fin/bills/${b1.id}/submit`);
  await approveAll(request, c, [['PM', s.u('head')], ['ACCMGR', s.u('acc')]], 'FIN_AP_DIRECT');
  const b2 = await as('FINEX', 'post', '/fin/bills', bill('CFS/2231', '2026-08-04', 'Housekeeping of the site office for July', 20000, 3600)); await as('FINEX', 'post', `/fin/bills/${b2.id}/submit`);
  const b3 = await as('FINEX', 'post', '/fin/bills', bill('CFS/2260', '2026-09-03', 'Pest control of the labour camp (draft)', 10000, 1800));
  const rules = (await api(request, c, 'ACCMGR', s.u('acc'), 'get', '/fin/posting-rules?pageSize=50'));
  return { tag, c, s, vendor, expense, run1, run2, failed, b1, b2, b3, grnRule: rules.find((r) => r.ruleCode === 'GRN') };
}
