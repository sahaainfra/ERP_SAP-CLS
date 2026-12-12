import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { ready, as, fill, U as QU } from './qa-helpers.js';

// P656: the lists of receivables and receipts. Search narrows each list (neither had a searchable column); each exports every row the list selects
// (they stopped at 100), says how many rows it holds (x-export-rows) and follows the right to export; the list export is behind the flag of its pages.
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const U = { ...QU, fin: as('FINEX', 'fin1'), acc: as('ACCMGR', 'acc1'), cfo: as('CFO', 'cfo1'), aud: as('AUD', 'aud1'), dir: as('DIR', 'dir1') };

async function world() {
  const r = await ready(opened, { users: Object.values(U) });
  const get = (path, who = U.acc) => r.api.raw('GET', `/api/v1${path}`, { ...who });
  const json = async (path, who = U.acc) => { const x = await r.api.call('GET', `/api/v1${path}`, { ...who }); assert.equal(x.status, 200, `${path}: ${JSON.stringify(x.json)}`); return x.json; };
  const partner = (code, name) => Number(r.d.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, partner_status, steward_role, created_by) VALUES (1, ?, ?, ?, 'PRIVATE_LIMITED', 'ACTIVE', 'PROCMGR', 't')").run(code, name, name).lastInsertRowid);
  return { ...r, get, json, partner };
}
const csvOf = async (res) => { assert.equal(res.status, 200, res.buffer.toString().slice(0, 300)); return res.buffer.toString(); };
const n3 = (i) => String(i).padStart(3, '0');

test('P656 search narrows the receivables and the receipts; both export every row, only with their export right, behind ff.fin.p2305', async () => {
  const w = await world();
  const tshb = w.partner('TSHB', 'Telangana State Housing Board'); const nhai = w.partner('NHAI', 'National Highways Authority of India');
  const gl = fill(w.d, 'fin_accounts', { company_id: 1, code: '120101', name: 'HDFC current account', account_type: 'BANK', account_status: 'ACTIVE' });
  const bank = fill(w.d, 'fin_bank_accounts', { company_id: 1, code: 'HDFC-CA', name: 'HDFC current account', bank_name: 'HDFC Bank', ifsc: 'HDFC0000001', account_no_enc: 'x', account_last4: '5678', gl_account_id: gl, file_format: 'GENERIC_CSV', created_by: 't' });
  for (let i = 0; i < 105; ++i) {
    fill(w.d, 'ar_invoices', { company_id: 1, doc_no: `AR/BULK/${n3(i)}`, inv_source: 'TAX_INVOICE', source_ref: `BULK-${i}`, partner_id: i === 42 ? nhai : tshb, invoice_no: i === 7 ? 'RA-BILL-0707' : `RA-${n3(i)}`, invoice_date: '2026-10-01', due_date: '2026-10-31', taxable_paise: 100000, gst_paise: 18000, amount_paise: 118000, status: i % 2 ? 'APPROVED' : 'DRAFT', created_by: 't' });
    fill(w.d, 'ar_receipts', { company_id: 1, doc_no: `RCPT/BULK/${n3(i)}`, partner_id: i === 42 ? nhai : tshb, receipt_date: '2026-11-02', bank_account_id: bank, reference: i === 9 ? 'SBIN526110200009' : `UTR${n3(i)}`, amount_paise: 100000, unallocated_paise: 100000, status: i % 2 ? 'APPROVED' : 'DRAFT', created_by: 't' });
  }
  assert.deepEqual((await w.json('/fin/invoices?q=National Highways', U.fin)).data.map((x) => x.docNo), ['AR/BULK/042'], 'the client is searched (the search returned every receivable)');
  assert.deepEqual((await w.json('/fin/invoices?q=RA-BILL-0707', U.fin)).data.map((x) => x.docNo), ['AR/BULK/007'], 'the client\'s invoice number is searched');
  assert.deepEqual((await w.json('/fin/receipts?q=SBIN526110200009', U.fin)).data.map((x) => x.docNo), ['RCPT/BULK/009'], 'the UTR is searched');
  assert.deepEqual((await w.json('/fin/receipts?q=National Highways', U.fin)).data.map((x) => x.docNo), ['RCPT/BULK/042'], 'the client of a receipt is searched');
  for (const [list, csvPath, re] of [['fin.ar_invoices', '/fin/invoices/export', /AR\/BULK\/\d{3}/g], ['fin.ar_receipts', '/fin/receipts/export', /RCPT\/BULK\/\d{3}/g]]) {
    for (const path of [`${csvPath}?format=csv&page=2&pageSize=25`, `/ui/lists/${list}/export?format=csv&page=2&pageSize=25`]) {
      const res = await w.get(path, U.cfo); const csv = await csvOf(res);
      assert.equal(csv.match(re)?.length, 105, `${path}: every row, not the first 100 nor the page shown`);
      if (path.startsWith('/fin/')) { assert.ok(csv.startsWith('﻿'), 'UTF-8 BOM'); assert.equal(res.headers.get('x-export-rows'), '105'); }
    }
    assert.equal((await w.get(`${csvPath}?format=csv`, U.dir)).status, 403, `${csvPath}: the director reads receivables but holds no export`);
    assert.equal((await w.get(`/ui/lists/${list}/export?format=csv`, U.dir)).status, 403, `${list}: the director holds no export`);
  }
  assert.equal((await csvOf(await w.get('/fin/invoices/export?format=csv&filter[status]=APPROVED', U.aud))).match(/AR\/BULK\/\d{3}/g)?.length, 52, 'the filter narrows the file');
  assert.equal((await csvOf(await w.get('/ui/lists/fin.ar_receipts/export?format=csv&q=National Highways', U.acc))).match(/RCPT\/BULK\/\d{3}/g)?.length, 1, 'the search narrows the file');
  w.d.prepare('UPDATE core_feature_flags SET enabled = 0 WHERE key = ?').run('ff.fin.p2305');
  for (const path of ['/ui/lists/fin.ar_invoices/export?format=csv', '/ui/lists/fin.ar_receipts/export?format=csv']) assert.equal((await w.get(path, U.aud)).status, 404, `${path} with the flag off`);
});
