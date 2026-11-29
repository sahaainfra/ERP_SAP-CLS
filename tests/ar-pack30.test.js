import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { ready as qaReady, as, fill, key, U as QU } from './qa-helpers.js';
import { publishEvent } from '../src/server/platform/events/index.js';
import { todayIST } from '../src/shared/dates.js';

// PACK-30 (ff.bill.pack30): a receivable follow-up with a next date becomes a task for the person who logged it, due that day, linked to the receivable.
// Built on the 23.05 fixture (accounts receivable).
//  T-01 a receipt with deductions allocates correctly (oldest first: the amount received plus TDS, GST-TDS and retention settles the invoices; BR-01 what is set against
//  invoices is at most the receipt's amount plus its deductions, the rest on account) and the ageing buckets are right (by days past the due date).
//  and: receivables made by the tax invoice's event (once), linked back to the invoice; the receipt's journal (Dr bank, TDS, GST-TDS, retention; Cr trade receivables);
//  a manual allocation, a receipt on account allocated later, a receipt cancelled and reversed; other income approved and posted; a credit note above ₹5 lakh through
//  the accounts manager and the CFO with its GST and the IRN date; a write-off through the accounts manager, the CFO and a director; follow-ups with a promise, the
//  broken promise escalated; the dunning letter; DSO; the client statement; the TDS deducted by clients; the AP reconciliation of 23.02 reads the receivables; rights.
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const U = { ...QU, fin: as('FINEX', 'fin1'), acc: as('ACCMGR', 'acc1'), cfo: as('CFO', 'cfo1'), dir: as('DIR', 'dir1'), aud: as('AUD', 'aud1'), pm: as('PM', 'pm1'), se: as('SE', 'se9') };
const F = '/api/v1/fin';
const today = todayIST();

async function world() {
  const r = await qaReady(opened, { users: Object.values(U) }); const d = r.d;
  const call = (who, method, path, body, k = key()) => r.api.call(method, `${F}${path}`, { ...who, headers: k, body });
  assert.equal((await call(U.acc, 'GET', '/journals/options')).status, 200);
  const acct = (code) => d.prepare('SELECT id FROM fin_accounts WHERE company_id = 1 AND code = ?').get(code)?.id;
  d.prepare("INSERT INTO core_company_settings (company_id, legal_name, gstins_json) VALUES (1, 'Main Infra Pvt Ltd', ?) ON CONFLICT(company_id) DO UPDATE SET gstins_json = excluded.gstins_json").run(JSON.stringify([{ gstin: '36AAACM1234F1Z5', stateCode: '36' }]));
  const client = Number(d.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, pan, partner_status, steward_role, created_by) VALUES (1, 'C1', 'Telangana Housing Board', 'TSHB', 'GOVERNMENT', 'AAAGT1234F', 'ACTIVE', 'PROCMGR', 'test')").run().lastInsertRowid);
  fill(d, 'mdm_partner_roles', { company_id: 1, partner_id: client, partner_role: 'CLIENT' });
  fill(d, 'mdm_partner_gstins', { company_id: 1, partner_id: client, gstin: '36AAAGT1234F1Z1', state_code: '36', gstin_status: 'ACTIVE' });
  const contract = fill(d, 'ctr_contracts', { company_id: 1, org_project_id: r.A, client_partner_id: client, payment_terms_json: JSON.stringify({ certificationDays: 15, paymentDays: 30, delayInterestPct: 12 }), status: 'APPROVED' });
  const bank = await call(U.cfo, 'POST', '/bank-accounts', { code: 'SBI-CA', name: 'SBI collections', bankName: 'State Bank of India', ifsc: 'SBIN0000001', accountNo: '30200012345678', glAccountId: acct('150002'), fileFormat: 'GENERIC_CSV' });
  assert.equal(bank.status, 201, JSON.stringify(bank.json));
  let n = 0;
  /** A tax invoice issued (22.04): the row, then its event. */
  const issue = (date, taxable, due) => { n += 1; const gst = Math.round(taxable * 18) / 100; const ti = fill(d, 'bill_tax_invoices', { company_id: 1, org_project_id: r.A, contract_id: contract, bill_id: 900 + n, invoice_no: `36/2026-27/0000${n}`, invoice_date: date, taxable_paise: Math.round(taxable * 100), cgst_paise: Math.round(gst * 50), sgst_paise: Math.round(gst * 50), total_paise: Math.round((taxable + gst) * 100), supply: 'intra', gstin_from: '36AAACM1234F1Z5', gstin_to: '36AAAGT1234F1Z1', place_state: '36', due_date: due, status: 'APPROVED', ar_state: 'HANDED' });
    publishEvent(d, { type: 'bill.invoice.issued', entity: 'bill_tax_invoices', entityId: ti, actorId: 'test', companyId: 1, data: { invoiceId: ti, invoiceNo: `36/2026-27/0000${n}`, invoiceDate: date, projectId: r.A, contractId: contract, supply: 'intra', taxable, cgst: gst / 2, sgst: gst / 2, igst: 0, total: taxable + gst, dueDate: due } }); return ti; };
  const arOf = (ti) => d.prepare("SELECT * FROM ar_invoices WHERE inv_source = 'TAX_INVOICE' AND source_ref = ?").get(String(ti));
  return { ...r, call, acct, client, contract, bankId: bank.json.data.id, issue, arOf, drain: () => r.drain() };
}

const flagOn = (d) => d.prepare("INSERT OR IGNORE INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.bill.pack30', 1, 'test', 0, 1)").run();

test('PACK-30 a follow-up with a next date makes a collection task (flag on); none with the flag off or without a next date', async () => {
  const w = await world(); const ta = w.issue('2026-06-01', 1000000, '2026-07-01'); await w.drain(); const a = w.arOf(ta);
  const fu = (body) => w.call(U.acc, 'POST', `/invoices/${a.id}/followups`, { date: today, action: 'CALL', notes: 'Spoke to the EE; bill is with accounts', ...body });
  const tasks = () => w.d.prepare("SELECT * FROM tsk_tasks WHERE source_type = 'ar_followup'").all();
  const next = new Date(Date.parse(today) + 7 * 86_400_000).toISOString().slice(0, 10);
  assert.equal((await fu({ nextDate: next })).status, 201); assert.equal(tasks().length, 0, 'flag off: no task');
  flagOn(w.d);
  assert.equal((await fu({})).status, 201); assert.equal(tasks().length, 0, 'no next date: no task');
  const r = await fu({ nextDate: next, promisedDate: next, promised: 236000 }); assert.equal(r.status, 201, JSON.stringify(r.json));
  const t = tasks(); assert.equal(t.length, 1); assert.equal(t[0].due_date, next); assert.equal(t[0].entity, 'ar_invoices'); assert.equal(t[0].entity_id, String(a.id)); assert.match(t[0].title, new RegExp(`Follow up ${a.doc_no}`)); assert.equal(t[0].priority, 'HIGH', 'a promise makes it high');
  assert.equal(w.d.prepare("SELECT user_ref FROM tsk_assignees WHERE task_id = ? AND role = 'ASSIGNEE'").get(t[0].id).user_ref, 'acc1');
  const f = r.json.data.followups.find((x) => x.taskId); assert.equal(f.taskId, t[0].id, 'the follow-up shows its task');
  assert.equal((await w.call(U.se, 'POST', `/invoices/${a.id}/followups`, { date: today, action: 'CALL', notes: 'x x x', nextDate: next })).status, 403); assert.equal(tasks().length, 1);
});
