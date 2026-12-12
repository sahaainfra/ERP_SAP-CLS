import { createVault } from '../src/server/platform/integrations/vault.js';
import { api, company, db, fill, iso, world } from './hse-helpers.js';

// The synthetic payables and payments of P651–P655: a company with the 2026-27 financial year and one project (Tower A), and in it
//  - two vendors: Deccan Cement Traders (bank account on file, name matched) and Charminar Facility Services (no bank account: paid by cheque);
//  - three approved AP bills: Deccan ₹1,18,000 less TDS ₹2,000 (net ₹1,16,000), Deccan ₹59,000 less TDS ₹1,000 (net ₹58,000), and Charminar
//    ₹23,600 (no TDS);
//  - two debit notes on Deccan made by the finance executive: ₹5,900 (rate difference) waiting for approval, ₹1,180 (short supply) a draft;
//  - two company bank accounts set up by the CFO: HDFC current account (cheques 200001–200100) and SBI cash credit (no cheques);
//  - payment proposal one: the ₹1,16,000 bill by NEFT, made and sent by the finance executive, approved by the accounts manager, released by the
//    CFO and confirmed with the bank's UTR (one payment, PAID); proposal two: the ₹58,000 bill by NEFT, a draft.
// Everything the people do goes through the API as the people who may do it; the masters and the approved bills are rows put in the database.
export const PM_ROLES = [['fin', 'FINEX'], ['acc', 'ACCMGR'], ['cfo', 'CFO'], ['aud', 'AUD'], ['dir', 'DIR'], ['qs', 'QS']];
export const userOf = (w, role) => w.s.u(({ FINEX: 'fin', ACCMGR: 'acc', CFO: 'cfo', AUD: 'aud', DIR: 'dir', QS: 'qs' })[role]);

/** @returns {Promise<any>} */
export async function pmWorld(request, tag) {
  const c = await company(request, tag.toUpperCase());
  const s = world(c, tag, PM_ROLES); const T = s.T;
  const as = (role, method, path, body) => api(request, c, role, userOf({ s }, role), method, path, body);
  const opt = await as('FINEX', 'get', '/fin/journals/options');
  const bankGl = opt.accounts.find((a) => a.code === '150002').id;
  const d = db(); let deccan; let charminar; const bills = [];
  try {
    d.prepare("INSERT INTO core_company_settings (company_id, legal_name, gstins_json) VALUES (?, ?, ?) ON CONFLICT(company_id) DO UPDATE SET gstins_json = excluded.gstins_json").run(c, `${T} Infra Pvt Ltd`, JSON.stringify([{ gstin: '36AAACM1234F1Z5', stateCode: '36' }]));
    const vendor = (code, name, pan) => { const id = Number(d.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, pan, partner_status, steward_role, created_by) VALUES (?, ?, ?, ?, 'PRIVATE_LIMITED', ?, 'ACTIVE', 'PROCMGR', 'e2e')").run(c, code, name, name.split(' ')[0], pan).lastInsertRowid);
      d.prepare("INSERT INTO mdm_partner_roles (company_id, partner_id, partner_role, created_by) VALUES (?, ?, 'VENDOR', 'e2e')").run(c, id);
      d.prepare("INSERT INTO mdm_partner_contacts (company_id, partner_id, name, email, is_primary, created_by) VALUES (?, ?, 'Accounts', 'accounts@example.com', 1, 'e2e')").run(c, id); return id; };
    deccan = vendor(`${T}-DC`, 'Deccan Cement Traders Pvt Ltd', 'AABCD1234E'); charminar = vendor(`${T}-CF`, 'Charminar Facility Services Pvt Ltd', 'AABCC1234F');
    d.prepare("INSERT INTO mdm_partner_banks (company_id, partner_id, account_no_encrypted, account_hash, account_last4, ifsc, account_name, bank_status, is_primary, created_by) VALUES (?, ?, ?, ?, '0042', 'HDFC0001234', 'DECCAN CEMENT TRADERS PRIVATE LIMITED', 'ACTIVE', 1, 'e2e')")
      .run(c, deccan, createVault().encrypt('501000000042', `mdm_partner_bank/${c}/${deccan}`), `e2e-${T}`);
    const bill = (n, partner, payee, billNo, date, due, gross, gst, tds) => bills.push(fill(d, 'ap_bills', { company_id: c, doc_no: `APB/${T}/${n}`, bill_source: 'VENDOR_INVOICE', source_ref: `${T}-INV-${n}`, org_project_id: s.A, partner_id: partner, payee_name: payee, bill_no: billNo, bill_date: date, due_date: due, msme: 0, gross_paise: gross, gst_input_paise: gst, total_paise: gross + gst, tds_paise: tds, tds_section: tds ? '393(1)' : null, net_payable_paise: gross + gst - tds, adjusted_paise: 0, paid_paise: 0, status: 'APPROVED', approved_by: 'e2e' }));
    bill(1, deccan, 'Deccan Cement Traders Pvt Ltd', 'DCT/2207', '2026-10-01', '2026-10-31', 10_000_000, 1_800_000, 200_000);
    bill(2, deccan, 'Deccan Cement Traders Pvt Ltd', 'DCT/2251', '2026-11-02', '2026-12-02', 5_000_000, 900_000, 100_000);
    bill(3, charminar, 'Charminar Facility Services Pvt Ltd', 'CFS/2231', '2026-11-04', '2026-12-04', 2_000_000, 360_000, 0);
  } finally { d.close(); }

  const dn1 = await as('FINEX', 'post', '/fin/debit-notes', { kind: 'DEBIT', partnerId: deccan, billId: bills[0], reason: 'RATE_DIFFERENCE', noteDate: '2026-10-20', vendorNoteNo: 'DCT/CN/18', description: 'Cement billed above the agreed rate', amount: '5000', gst: '900' });
  await as('FINEX', 'post', `/fin/debit-notes/${dn1.id}/submit`);
  const dn2 = await as('FINEX', 'post', '/fin/debit-notes', { kind: 'DEBIT', partnerId: deccan, reason: 'SHORT_SUPPLY', noteDate: '2026-11-10', description: 'Twenty bags short on delivery', amount: '1000', gst: '180' });
  const hdfc = await as('CFO', 'post', '/fin/bank-accounts', { code: 'HDFC-CA', name: 'HDFC current account', bankName: 'HDFC Bank', ifsc: 'HDFC0000001', accountNo: '50200012345678', glAccountId: bankGl, fileFormat: 'GENERIC_CSV', chequeFrom: 200001, chequeTo: 200100 });
  const sbi = await as('CFO', 'post', '/fin/bank-accounts', { code: 'SBI-CC', name: 'SBI cash credit', bankName: 'State Bank of India', ifsc: 'SBIN0000002', accountNo: '30987654321', glAccountId: bankGl, fileFormat: 'GENERIC_CSV', chequeFrom: null, chequeTo: null });

  const p1 = await as('FINEX', 'post', '/fin/proposals', { bankAccountId: hdfc.id, payMode: 'NEFT', payDate: iso(0), purpose: 'Cement for October', lines: [{ kind: 'BILL', billId: bills[0], amount: '116000' }] });
  await as('FINEX', 'post', `/fin/proposals/${p1.id}/submit`);
  const task = (await as('ACCMGR', 'get', '/workflow/tasks?mine=assigned')).rows.find((x) => x.instance?.docType === 'FIN_PAYMENT');
  await as('ACCMGR', 'post', `/workflow/tasks/${task.id}/act`, { action: 'approve', comment: 'Fixture approval' });
  await as('CFO', 'post', `/fin/proposals/${p1.id}/release`);
  const run = await as('FINEX', 'get', `/fin/proposals/${p1.id}`);
  const pay1 = run.payments[0];
  await as('FINEX', 'post', '/fin/payments/confirm', { rows: [{ paymentId: pay1.id, status: 'PAID', utr: `HDFCN5${T}0001`.slice(0, 22), paidOn: iso(0) }] });
  const p2 = await as('FINEX', 'post', '/fin/proposals', { bankAccountId: hdfc.id, payMode: 'NEFT', payDate: iso(0), purpose: 'Cement for November', lines: [{ kind: 'BILL', billId: bills[1], amount: '58000' }] });
  return { tag, c, s, deccan, charminar, bills, dn1, dn2, hdfc, sbi, p1, p2, pay1 };
}
