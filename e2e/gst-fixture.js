import { expect } from '@playwright/test';
import { gstinCheckChar } from '../src/shared/gst.js';
import { H, api, company, db, fill, iso, world } from './hse-helpers.js';

// The synthetic GST world of P661–P665: a company with the 2026-27 financial year, one project (Tower A) and its own GSTIN in Telangana (36), and in it
//  - the GST settings proposed by the accounts manager and approved by the CFO (AATO ₹12 crore: e-invoicing and e-way bills on, through the GSP sandbox), and a
//    second version (the e-way bill alert brought to 12 hours) sent to the CFO and waiting;
//  - one client, Maharashtra Housing Board (GSTIN 27), with tax invoices of construction work (SAC 9954, IGST 18 %):
//      ₹14,75,000 of three days ago, its IRN generated from the IRN-due worklist and its e-way bill made (720 km, truck TS09EA1234);
//      ₹3,54,000 of 22 days ago, waiting for its IRN (amber: past day 20 of the 30-day window);
//      ₹2,36,000 of 40 days ago, past the window (blocked);
//      ₹5,90,000 on the 5th of last month, reported earlier (it is in last month's GSTR-1);
//      ₹1,18,000 of yesterday, whose number is too long for the IRP: its IRN failed and waits for a retry;
//  - two vendors, Deccan Cement Traders (36) and Pune Steel Rolling (27), with four bills of last month, and GSTR-2B of last month imported: INV/101 matches,
//    INV/102 differs in amount, B-77 in date, B-78 is not in 2B, and Z-9 of Bengaluru Tiles is in 2B but not in the books; a fifth bill (labour contract, TDS
//    194C ₹4,000) is in the quarter's TDS;
//  - the ITC review of last month made and sent by the accounts manager (waiting for the CFO), and GSTR-1 of last month prepared.
// Everything the people do goes through the API as the people who may do it; the masters, the tax invoices and the bills are rows put in the database.
export const GST_ROLES = [['acc', 'ACCMGR'], ['cfo', 'CFO'], ['fin', 'FINEX'], ['aud', 'AUD'], ['stm', 'STOREMGR'], ['qs', 'QS']];
export const userOf = (w, role) => w.s.u(({ ACCMGR: 'acc', CFO: 'cfo', FINEX: 'fin', AUD: 'aud', STOREMGR: 'stm', QS: 'qs' })[role]);
const g = (first14) => `${first14}${gstinCheckChar(first14)}`;
/** The month before this one in India, as the GST pages default to it. */
export const lastMonth = () => { const d = new Date(`${iso(0).slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); };
const dmy = (d) => `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}`;

/** @returns {Promise<any>} */
export async function gstWorld(request, tag) {
  const c = await company(request, tag.toUpperCase());
  const s = world(c, tag, GST_ROLES); const T = s.T;
  const as = (role, method, path, body) => api(request, c, role, userOf({ s }, role), method, path, body);
  await as('FINEX', 'get', '/fin/journals/options');
  const own = g('36AAACM1234F1Z'); const client = g('27AAAGT1234F1Z'); const v1 = g('36AABCD1111A1Z'); const v2 = g('27AABCE2222B1Z'); const v3 = g('29AABCG4444D1Z');
  const period = lastMonth(); const pd = (day) => `${period}-${day}`; const d = db(); const inv = []; const bills = [];
  try {
    d.prepare("INSERT INTO core_company_settings (company_id, legal_name, address_json, gstins_json) VALUES (?, ?, ?, ?) ON CONFLICT(company_id) DO UPDATE SET address_json = excluded.address_json, gstins_json = excluded.gstins_json")
      .run(c, `${T} Infra Pvt Ltd`, JSON.stringify({ line1: 'Plot 12, Hitech City', line2: '', city: 'Hyderabad', stateCode: '36', pincode: '500081' }), JSON.stringify([{ gstin: own, stateCode: '36' }]));
    const partner = Number(d.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, pan, partner_status, steward_role, created_by) VALUES (?, ?, 'Maharashtra Housing Board', 'MHADA', 'GOVERNMENT', 'AAAGT1234F', 'ACTIVE', 'PROCMGR', 'e2e')").run(c, `${T}-MHADA`).lastInsertRowid);
    fill(d, 'mdm_partner_addresses', { company_id: c, partner_id: partner, address_type: 'BILLING', address: 'Griha Nirman Bhavan, Bandra East', city: 'Mumbai', state_code: '27', pin: '400051', is_default: 1 });
    const contract = fill(d, 'ctr_contracts', { company_id: c, org_project_id: s.A, client_partner_id: partner, status: 'APPROVED' });
    d.prepare("INSERT INTO core_connectors (company_id, code, name, type, provider, environment, config_json, status, max_retries) VALUES (?, ?, 'GST sandbox', 'gsp', 'sandbox', 'development', '{}', 'ENABLED', 0)").run(c, `GSP-${T}`);
    // the IRP takes a document number of at most 16 characters: the fifth invoice's is longer, so its IRN fails and waits for a retry
    for (const [k, date, taxable, state, no] of [[1, iso(-3), 1_250_000, 'PENDING'], [2, iso(-22), 300_000, 'PENDING'], [3, iso(-40), 200_000, 'PENDING'], [4, pd('05'), 500_000, 'GENERATED'], [5, iso(-1), 100_000, 'PENDING', `36/26-27/${T}/RA-05`]]) {
      const igst = Math.round(taxable * 18); inv.push(fill(d, 'bill_tax_invoices', { company_id: c, org_project_id: s.A, contract_id: contract, bill_id: 7000 + c * 10 + k, invoice_no: no ?? `TI/${T.slice(-4)}/0${k}`, invoice_date: date, sac_code: '9954', description: `Construction of housing blocks, RA bill ${k}`, gst_pct_bp: 1800, taxable_paise: taxable * 100, cgst_paise: 0, sgst_paise: 0, igst_paise: igst, total_paise: taxable * 100 + igst, supply: 'inter', gstin_from: own, gstin_to: client, place_state: '27', due_date: date, status: 'APPROVED', irn_state: state, ar_state: 'HANDED' }));
    }
    const exp = d.prepare("SELECT id FROM fin_accounts WHERE company_id = ? AND code = '510001'").get(c).id;
    const vendor = (code, name, gstin) => { const p = Number(d.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, constitution, pan, partner_status, steward_role, created_by) VALUES (?, ?, ?, 'PRIVATE_LIMITED', ?, 'ACTIVE', 'PROCMGR', 'e2e')").run(c, `${T}-${code}`, name, gstin.slice(2, 12)).lastInsertRowid); fill(d, 'mdm_partner_gstins', { company_id: c, partner_id: p, gstin, state_code: gstin.slice(0, 2), gstin_status: 'ACTIVE' }); return p; };
    const p1 = vendor('V1', 'Deccan Cement Traders', v1); const p2 = vendor('V2', 'Pune Steel Rolling', v2); const p3 = vendor('V3', 'Ramesh Labour Contractors', g('36AAFFR5555E1Z'));
    const bill = (p, no, date, taxable, gst, tds = 0) => bills.push(fill(d, 'ap_bills', { company_id: c, doc_no: `AP/${T}/${bills.length + 1}`, bill_source: 'DIRECT', partner_id: p, payee_name: 'Vendor', bill_no: no, bill_date: date, due_date: date, expense_account_id: exp, gross_paise: taxable * 100, gst_input_paise: gst * 100, total_paise: (taxable + gst) * 100, net_payable_paise: (taxable + gst - tds) * 100, ...(tds ? { tds_section: '194C', tds_rate: 20_000, tds_base_paise: taxable * 100, tds_paise: tds * 100 } : {}), status: 'APPROVED' }));
    bill(p1, 'INV/101', pd('05'), 100_000, 18_000); bill(p1, 'INV/102', pd('08'), 100_000, 18_000); bill(p2, 'B-77', pd('10'), 200_000, 36_000); bill(p2, 'B-78', pd('21'), 50_000, 9_000); bill(p3, 'RLC/7', pd('15'), 200_000, 0, 4_000);
  } finally { d.close(); }
  // the settings: proposed by the accounts manager, approved by the CFO; a second version waiting for the CFO
  const decide = async (docType) => { const tasks = await as('CFO', 'get', '/workflow/tasks?mine=assigned'); const task = tasks.rows.find((x) => x.instance?.docType === docType); expect(task, docType).toBeTruthy(); return task; };
  const s1 = await as('ACCMGR', 'post', '/fin/gst/settings', { effectiveFrom: '2026-04-01', aato: '1200000000', einvoiceEnabled: true, ewayEnabled: true, gspConnector: `GSP-${T}`, gspMode: 'SANDBOX', changeNote: 'Turnover above ₹10 crore: e-invoicing and e-way bills through the sandbox' });
  await as('ACCMGR', 'post', `/fin/gst/settings/${s1.id}/submit`, {});
  await as('CFO', 'post', `/workflow/tasks/${(await decide('FIN_GST_SETTINGS')).id}/act`, { action: 'approve', comment: 'Fixture approval' });
  const s2 = await as('ACCMGR', 'post', '/fin/gst/settings', { effectiveFrom: iso(5), aato: '1200000000', einvoiceEnabled: true, ewayEnabled: true, gspConnector: `GSP-${T}`, gspMode: 'SANDBOX', ewayAlertHours: 12, changeNote: 'Alert the transport desk twelve hours before an e-way bill expires' });
  await as('ACCMGR', 'post', `/fin/gst/settings/${s2.id}/submit`, {});
  // the IRN of the first invoice from the worklist, then its e-way bill
  await as('ACCMGR', 'post', '/fin/einvoices', { documentType: 'bill_tax_invoices', documentId: inv[0] });
  const failing = await request.post('/api/v1/fin/einvoices', { headers: H('ACCMGR', c, userOf({ s }, 'ACCMGR')), data: { documentType: 'bill_tax_invoices', documentId: inv[4] } }); expect(failing.status()).toBeLessThan(500);
  const all = (await (await request.get('/api/v1/fin/einvoices', { headers: H('ACCMGR', c, userOf({ s }, 'ACCMGR')) })).json()).data;
  const einv = all.find((x) => x.documentNo === `TI/${T.slice(-4)}/01`); const failed = all.find((x) => x.documentNo.endsWith('/RA-05')); expect(einv.status).toBe('GENERATED'); expect(failed.status).toBe('FAILED');
  const prep = await as('ACCMGR', 'get', `/fin/ewaybills/prepare?documentType=bill_tax_invoices&documentId=${inv[0]}`);
  const ewb = await as('ACCMGR', 'post', '/fin/ewaybills', { documentType: 'bill_tax_invoices', documentId: inv[0], fromPin: prep.fromPin ?? undefined, toPin: prep.toPin ?? undefined, hsn: prep.hsn ?? undefined, distance: 720, vehicleNo: 'TS09EA1234' });
  // GSTR-2B of last month, the ITC review sent to the CFO, GSTR-1 prepared
  const csv = ['GSTIN of supplier,Trade name,Type,Invoice number,Invoice date,Place of supply,Reverse charge,Rate (%),Taxable value,Integrated tax,Central tax,State/UT tax,Cess,ITC availability',
    `${v1},Deccan Cement Traders,Invoice,INV/101,${dmy(pd('05'))},36,N,18,100000,0,9000,9000,0,Yes`, `${v1},Deccan Cement Traders,Invoice,INV/102,${dmy(pd('08'))},36,N,12,100000,0,6000,6000,0,Yes`,
    `${v2},Pune Steel Rolling,Invoice,B-77,${dmy(pd('12'))},36,N,18,200000,36000,0,0,0,Yes`, `${v3},Bengaluru Tiles,Invoice,Z-9,${dmy(pd('22'))},36,N,18,30000,5400,0,0,0,Yes`].join('\n');
  const imported = await as('ACCMGR', 'post', '/fin/gst-recon/import', { period, fileName: `GSTR2B_${period}.csv`, format: 'CSV', content: csv });
  const review = await as('ACCMGR', 'post', '/fin/itc-reviews', { period });
  await as('ACCMGR', 'post', `/fin/itc-reviews/${review.id}/submit`, {});
  await as('ACCMGR', 'post', '/fin/gst-returns/prepare', { period, returnType: 'GSTR1' });
  return { tag, c, s, own, client, inv, bills, settings: [s1, s2], einv, failed, ewb, imported, review, period, csv };
}
