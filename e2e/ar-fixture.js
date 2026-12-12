import { api, company, db, fill, iso, world } from './hse-helpers.js';

// The synthetic receivables, cash and bank of P656–P660: a company with the 2026-27 financial year and one project (Tower A), and in it
//  - one client, Telangana Housing Board (GSTIN 36), with three receivables of tax invoices: ₹1,18,000 due 31 July and ₹59,000 due 14 September (both
//    overdue), and ₹23,600 due in a month (not yet due);
//  - HDFC current account (book opening ₹5,00,000 on 1 April);
//  - a receipt of ₹1,00,000 with TDS ₹2,000 entered and posted by the finance executive against the oldest invoice; a follow-up call on the second invoice
//    with a promise to pay in a week;
//  - the Tower A site imprest (limit ₹25,000) kept by the site accountant, its float of ₹20,000 withdrawn from the bank (a contra approved by the accounts
//    manager), and a voucher of ₹450 for transport sent by the site accountant;
//  - the bank's statement imported: the float cheque and the client's receipt match by themselves; the bank charges of ₹295 wait to be matched.
// Everything the people do goes through the API as the people who may do it; the masters and the tax invoices' receivables are rows put in the database.
export const AR_ROLES = [['fin', 'FINEX'], ['acc', 'ACCMGR'], ['cfo', 'CFO'], ['aud', 'AUD'], ['dir', 'DIR'], ['pm', 'PM'], ['sacc', 'SACC'], ['qs', 'QS']];
export const userOf = (w, role) => w.s.u(({ FINEX: 'fin', ACCMGR: 'acc', CFO: 'cfo', AUD: 'aud', DIR: 'dir', PM: 'pm', SACC: 'sacc', QS: 'qs' })[role]);

/** @returns {Promise<any>} */
export async function arWorld(request, tag) {
  const c = await company(request, tag.toUpperCase());
  const s = world(c, tag, AR_ROLES); const T = s.T;
  const as = (role, method, path, body) => api(request, c, role, userOf({ s }, role), method, path, body);
  const opt = await as('FINEX', 'get', '/fin/journals/options');
  const bankGl = opt.accounts.find((a) => a.code === '150002').id;
  const d = db(); let client; const inv = [];
  try {
    d.prepare("INSERT INTO core_company_settings (company_id, legal_name, gstins_json) VALUES (?, ?, ?) ON CONFLICT(company_id) DO UPDATE SET gstins_json = excluded.gstins_json").run(c, `${T} Infra Pvt Ltd`, JSON.stringify([{ gstin: '36AAACM1234F1Z5', stateCode: '36' }]));
    client = Number(d.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, pan, partner_status, steward_role, created_by) VALUES (?, ?, 'Telangana Housing Board', 'TSHB', 'GOVERNMENT', 'AAAGT1234F', 'ACTIVE', 'PROCMGR', 'e2e')").run(c, `${T}-TSHB`).lastInsertRowid);
    d.prepare("INSERT INTO mdm_partner_roles (company_id, partner_id, partner_role, created_by) VALUES (?, ?, 'CLIENT', 'e2e')").run(c, client);
    d.prepare("INSERT INTO mdm_partner_gstins (company_id, partner_id, gstin, state_code, gstin_status, created_by) VALUES (?, ?, '36AAAGT1234F1Z1', '36', 'ACTIVE', 'e2e')").run(c, client);
    for (const [no, date, due, amt] of [[`36/${T}/00011`, '2026-07-01', '2026-07-31', 11_800_000], [`36/${T}/00012`, '2026-08-15', '2026-09-14', 5_900_000], [`36/${T}/00013`, iso(-5), iso(25), 2_360_000]]) {
      inv.push(fill(d, 'ar_invoices', { company_id: c, doc_no: `AR/${T}/${inv.length + 1}`, inv_source: 'TAX_INVOICE', source_ref: `${T}-${no}`, org_project_id: s.A, partner_id: client, invoice_no: no, invoice_date: date, due_date: due, taxable_paise: Math.round(amt / 1.18), gst_paise: amt - Math.round(amt / 1.18), amount_paise: amt, interest_bp: 1200, status: 'APPROVED', approved_by: 'e2e' }));
    }
  } finally { d.close(); }
  const day = iso(0);
  const hdfc = await as('CFO', 'post', '/fin/bank-accounts', { code: 'HDFC-CA', name: 'HDFC current account', bankName: 'HDFC Bank', ifsc: 'HDFC0000001', accountNo: '50200012345678', glAccountId: bankGl, fileFormat: 'GENERIC_CSV' });
  await as('CFO', 'put', `/fin/bank-profiles/${hdfc.id}`, { kind: 'CURRENT', scope: 'COMPANY', openingDate: '2026-04-01', opening: 500000 });
  const receipt = await as('FINEX', 'post', '/fin/receipts', { partnerId: client, receiptDate: day, bankAccountId: hdfc.id, reference: `SBIN5${T}01`, amount: '100000', tds: '2000', tdsSection: '393(1)', gstTds: '0', retention: '0', auto: true, post: true });
  await as('FINEX', 'post', `/fin/invoices/${inv[1]}/followups`, { date: day, action: 'CALL', notes: 'Spoke to the executive engineer; the bill is with accounts', contact: 'EE Accounts', promisedDate: iso(7), promised: '59000', nextDate: null });
  const imp = await as('ACCMGR', 'post', '/fin/imprests', { name: 'Tower A site imprest', kind: 'SITE', projectId: s.A, custodian: userOf({ s }, 'SACC'), limit: 25000 });
  const k = await as('FINEX', 'post', '/fin/contras', { kind: 'WITHDRAWAL', date: day, fromBankId: hdfc.id, toImprestId: imp.id, amount: 20000, reference: 'CHQ 300010', purpose: 'Float of the Tower A imprest' });
  await as('FINEX', 'post', `/fin/contras/${k.id}/submit`);
  const task = (await as('ACCMGR', 'get', '/workflow/tasks?mine=assigned')).rows.find((x) => x.instance?.docType === 'FIN_CONTRA');
  await as('ACCMGR', 'post', `/workflow/tasks/${task.id}/act`, { action: 'approve', comment: 'Fixture approval' });
  const impx = await as('SACC', 'get', `/fin/imprests/${imp.id}`);
  const voucher = await as('SACC', 'post', '/fin/imprest-vouchers', { imprestId: imp.id, date: day, payee: 'Sri Sai Transport', category: 'TRANSPORT', description: 'Tempo for shuttering plates', amount: '450', expenseAccountId: impx.defaultHead ?? impx.heads?.[0]?.id });
  await as('SACC', 'post', `/fin/imprest-vouchers/${voucher.id}/submit`);
  const csv = `Txn Date,Value Date,Narration,Ref No,Cheque No,Withdrawal,Deposit,Balance\n${day},${day},CHQ 300010 SELF,,,20000.00,,480000.00\n${day},${day},NEFT CR TSHB SBIN5${T}01,SBIN5${T}01,,,100000.00,580000.00\n${day},${day},BANK CHARGES,,,295.00,,579705.00`;
  const imported = await as('FINEX', 'post', '/fin/bank-statements/import', { bankAccountId: hdfc.id, fileName: 'hdfc-statement.csv', content: csv });
  return { tag, c, s, client, inv, hdfc, receipt, imp, contra: k, voucher, imported, day };
}
