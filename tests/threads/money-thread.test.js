import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { U as BASE, approvedContract, as, fill, key, ready } from '../ctr-helpers.js';

// PACK-67 (30.01, D-800): the money thread driven through the public API, as the people who do each step, with the balances asserted at each
// step. Seeded: the masters (company, chart, client, project with its signed-off baseline from the award, the approved contract BOQ, GSTINs). Driven
// through the API, each approval by its approvers in the workflow: contract → measurement (MB) certified → client RA bill approved and sent →
// client certification → GST tax invoice approved → AR invoice (from the event) → receipt posted → general ledger.
// The upstream half of the thread (tender → plan, PR → PO → GRN → issue → DPR) is in procure-thread.test.js; see docs/erp/threads/API_THREADS.md.
const U = { ...BASE, mse: as('SE', 'mse1'), qs2: as('QS', 'qs2'), fin: as('FINEX', 'finx1') };
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const day = (n) => new Date(Date.now() + 5.5 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
const B = '/api/v1/bill'; const F = '/api/v1/fin';

test('PACK-67 money thread: contract → MB → RA bill → certification → GST invoice → AR → receipt → GL, balances at each step', async () => {
  const r = await ready(opened, { baseline: true }); const d = r.d;
  const bc = (who, method, path, body) => r.api.call(method, `${B}${path}`, { ...who, headers: key(), body });
  const fc = (who, method, path, body) => r.api.call(method, `${F}${path}`, { ...who, headers: key(), body });
  for (const [u, role] of [['qs2', 'QS'], ['finx1', 'FINEX']]) d.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(u, u, JSON.stringify([role]), `${u}@example.com`);
  const own = [{ stateCode: '27', gstin: '27AAACC1234A1Z5', tradeName: 'CLS Mumbai' }];
  if (d.prepare('SELECT 1 FROM core_company_settings WHERE company_id = 1').get()) d.prepare('UPDATE core_company_settings SET gstins_json = ? WHERE company_id = 1').run(JSON.stringify(own)); else fill(d, 'core_company_settings', { company_id: 1, legal_name: 'CLS', gstins_json: JSON.stringify(own) });
  fill(d, 'mdm_partner_gstins', { company_id: 1, partner_id: r.client, state_code: '27', gstin: '27AAAGS9999B1ZX', gstin_status: 'ACTIVE' });
  if (!d.prepare("SELECT 1 FROM mdm_partner_roles WHERE partner_id = ? AND partner_role = 'CLIENT'").get(r.client)) fill(d, 'mdm_partner_roles', { company_id: 1, partner_id: r.client, partner_role: 'CLIENT' });
  assert.equal((await fc(U.acc, 'GET', '/journals/options')).status, 200, 'the chart of accounts');
  const acct = (code) => d.prepare('SELECT id FROM fin_accounts WHERE company_id = 1 AND code = ?').get(code)?.id;
  /** The balance of an account (debit positive), paise, over the posted journals. */
  const bal = (code) => { const x = d.prepare("SELECT COALESCE(SUM(l.debit_paise), 0) - COALESCE(SUM(l.credit_paise), 0) AS b FROM fin_journal_lines l JOIN fin_journals j ON j.id = l.journal_id WHERE j.company_id = 1 AND j.status = 'APPROVED' AND l.account_id = ?").get(acct(code)); return x.b; };
  const tb = () => d.prepare("SELECT COALESCE(SUM(l.debit_paise), 0) AS dr, COALESCE(SUM(l.credit_paise), 0) AS cr FROM fin_journal_lines l JOIN fin_journals j ON j.id = l.journal_id WHERE j.company_id = 1 AND j.status = 'APPROVED'").get();
  const steps = [];
  const step = (name, check) => { steps.push(name); const t = tb(); assert.equal(t.dr, t.cr, `${name}: the ledger balances (debits = credits)`); check?.(); };

  // 1. the contract, from the signed-off baseline, approved by the commercial managers, the project director and the director
  const k = await approvedContract(r, { original: 1_000_000, contractType: 'ITEM_RATE', pvcApplicable: false });
  assert.equal(k.status, 'APPROVED'); step('contract approved');
  // the contract BOQ (seeded: the BOQ module's own approval is outside this thread's money)
  const ver = fill(d, 'proj_boq_versions', { company_id: 1, org_project_id: r.A, vtype: 'CONTRACT', version_no: 1, name: 'Contract BOQ', status: 'APPROVED', frozen_at: '2026-03-30' });
  const item = fill(d, 'proj_boq_lines', { company_id: 1, version_id: ver, line_kind: 'ITEM', item_code: '2.1', description: 'RCC M25 in footings', uom: 'cum', qty: 500_000, rate: 60_000_000, amount: 0 });
  const loc = fill(d, 'proj_locations', { company_id: 1, project_id: r.A, loc_type: 'BLOCK', code: 'B1', name: 'Block 1' });
  // 2. the measurement: 20 cum of RCC M25, measured by the site engineer, certified by the QS and the project manager
  const m = await bc(U.mse, 'POST', '/mb-entries', { projectId: r.A, boqLineId: item, locationId: loc, description: 'Footings F1-F8', template: 'QTY', qty: 20, measuredOn: day(-1) });
  assert.equal(m.status, 201, JSON.stringify(m.json)); assert.equal((await bc(U.mse, 'POST', `/mb-entries/${m.json.data.id}/submit`)).status, 202);
  for (const who of [U.qs, U.pm]) assert.equal((await r.act(who, r.wf('bill_mb_entries', m.json.data.id))).status, 200);
  assert.equal(d.prepare('SELECT status FROM bill_mb_entries WHERE id = ?').get(m.json.data.id).status, 'APPROVED'); step('measurement certified', () => assert.equal(bal('140001'), 0, 'nothing receivable yet'));
  // 3. the RA bill from the certified measurement, approved by the QS, the project manager and the commercial manager, sent to the client
  const bb = await bc(U.qs, 'POST', '/client-bills', { projectId: r.A, contractId: k.id, billType: 'RA', periodFrom: day(-30), periodTo: day(0), supply: 'intra', manual: [] });
  assert.equal(bb.status, 201, JSON.stringify(bb.json)); const bill = bb.json.data;
  assert.equal(bill.items[0].thisAmount, 120_000, '20 cum x Rs 6,000');
  assert.equal((await bc(U.qs, 'POST', `/client-bills/${bill.id}/submit`)).status, 202);
  for (const who of [U.qs2, U.pm, U.com]) assert.equal((await r.act(who, r.wf('bill_client_bills', bill.id))).status, 200);
  assert.equal((await bc(U.com, 'POST', `/client-bills/${bill.id}/send`, { sentOn: day(0), clientRef: 'RA/1' })).status, 200);
  assert.equal(d.prepare('SELECT bill_ref FROM bill_mb_entries WHERE id = ?').get(m.json.data.id).bill_ref, (await bc(U.qs, 'GET', `/client-bills/${bill.id}`)).json.data.billNo, 'the measurement is marked billed');
  step('RA bill approved and sent', () => assert.equal(bal('140001'), 0, 'a bill sent is not yet a receivable'));
  // 4. the client certifies it in full
  const c = await bc(U.qs, 'POST', '/certifications', { billId: bill.id, certNo: 'CERT/RA/1', certDate: day(0), items: [] });
  assert.equal(c.status, 201, JSON.stringify(c.json)); assert.equal((await bc(U.qs, 'POST', `/certifications/${c.json.data.id}/submit`)).status, 202);
  assert.equal((await r.act(U.qs2, r.wf('bill_certifications', c.json.data.id))).status, 200);
  step('client certification approved');
  // 5. the GST tax invoice on the certified value, approved by accounts: gapless number, CGST + SGST within the state
  const ti = await bc(U.qs, 'POST', '/tax-invoices', { certificationId: c.json.data.id, gstinFrom: '27AAACC1234A1Z5', gstinTo: '27AAAGS9999B1ZX' });
  assert.equal(ti.status, 201, JSON.stringify(ti.json)); const inv = ti.json.data;
  assert.equal(inv.supply, 'intra'); assert.equal(inv.cgst, inv.sgst); assert.equal(inv.total, inv.taxable + inv.cgst + inv.sgst);
  assert.equal((await bc(U.qs, 'POST', `/tax-invoices/${inv.id}/submit`)).status, 202); assert.equal((await r.act(U.acc, r.wf('bill_tax_invoices', inv.id))).status, 200);
  const tix = (await bc(U.acc, 'GET', `/tax-invoices/${inv.id}`)).json.data; assert.equal(tix.status, 'APPROVED'); assert.match(tix.invoiceNo, /^27\//);
  // 6. the receivable: the AR invoice is made from the tax invoice's event, for its total
  await r.drain();
  const ar = d.prepare("SELECT * FROM ar_invoices WHERE inv_source = 'TAX_INVOICE' AND source_ref = ?").get(String(inv.id));
  assert.ok(ar, 'the AR invoice exists'); assert.equal(ar.amount_paise, Math.round(inv.total * 100)); assert.equal(ar.partner_id, r.client);
  step('GST invoice approved; receivable handed to AR', () => assert.equal(bal('140001'), Math.round(inv.total * 100), 'the receivable is in the ledger at the invoice total'));
  // 7. the receipt: the client pays the invoice less TDS 2 % (Rs 2,400); the bank and TDS receivable rise, the receivable is cleared
  const bank = await fc(U.cfo, 'POST', '/bank-accounts', { code: 'SBI-CA', name: 'SBI collections', bankName: 'State Bank of India', ifsc: 'SBIN0000001', accountNo: '30200012345678', glAccountId: acct('150002'), fileFormat: 'GENERIC_CSV' });
  assert.equal(bank.status, 201, JSON.stringify(bank.json));
  const tds = 2400; const paid = inv.total - tds;
  const rc = await fc(U.fin, 'POST', '/receipts', { partnerId: r.client, receiptDate: day(0), bankAccountId: bank.json.data.id, reference: 'UTR SBIN000777', amount: paid, tds, tdsSection: '393(1)', auto: true, post: true });
  assert.equal(rc.status, 201, JSON.stringify(rc.json)); assert.equal(rc.json.data.status, 'APPROVED'); assert.equal(rc.json.data.unallocated, 0);
  step('receipt posted', () => {
    assert.equal(bal('140001'), 0, 'the receivable is cleared');
    assert.equal(bal('150002'), Math.round(paid * 100), 'the bank received the payment');
    assert.equal(bal('170004'), tds * 100, 'the TDS deducted by the client is receivable from the department');
  });
  assert.equal((await fc(U.fin, 'GET', `/invoices/${ar.id}`)).json.data.balance, 0, 'the AR invoice is settled');
  assert.equal(steps.length, 6, 'six steps checked against the ledger');
});
