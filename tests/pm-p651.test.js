import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { ready, as, fill, U as QU } from './qa-helpers.js';

// P651–P655: the lists of debit notes, payment proposals and payments. Search narrows each list (none had a searchable column); each exports every
// row the list selects (they stopped at 100), says how many rows it holds (x-export-rows) and follows the right to export; the debit notes have a
// CSV of their own; every list export is behind the flag of its pages.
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

test('P651 search narrows the debit notes; the list and the CSV export every row, only with fin.debit_note.export, behind ff.fin.p2303', async () => {
  const w = await world();
  const deccan = w.partner('DC1', 'Deccan Cement Traders Pvt Ltd'); const golconda = w.partner('GP1', 'Golconda Pest Control');
  for (let i = 0; i < 105; ++i) fill(w.d, 'ap_debit_notes', { company_id: 1, doc_no: `DN/BULK/${n3(i)}`, note_kind: 'DEBIT', partner_id: i === 42 ? golconda : deccan, reason: 'RATE_DIFFERENCE', note_date: '2026-11-02', vendor_note_no: `DCT/CN/${i}`, description: i === 7 ? 'Short supply of 20 bags' : 'Rate difference on cement', amount_paise: 100000, gst_paise: 18000, total_paise: 118000, status: i % 2 ? 'APPROVED' : 'DRAFT', created_by: 't' });
  assert.deepEqual((await w.json('/fin/debit-notes?q=Golconda', U.fin)).data.map((x) => x.docNo), ['DN/BULK/042'], 'the vendor is searched (the search returned every note)');
  assert.deepEqual((await w.json('/fin/debit-notes?q=Short supply', U.fin)).data.map((x) => x.docNo), ['DN/BULK/007'], 'what the note is for is searched');
  assert.equal((await w.json('/fin/debit-notes?q=DCT/CN/10', U.fin)).data.length, 6, 'their note number is searched (10 and 100 to 104 hold "DCT/CN/10")');
  for (const path of ['/fin/debit-notes/export?format=csv&page=2&pageSize=25', '/ui/lists/fin.debit_notes/export?format=csv&page=2&pageSize=25']) {
    const res = await w.get(path, U.cfo); const csv = await csvOf(res);
    assert.equal(csv.match(/DN\/BULK\/\d{3}/g)?.length, 105, `${path}: every note, not the first 100 nor the page shown`);
    if (path.startsWith('/fin/')) { assert.ok(csv.startsWith('﻿'), 'UTF-8 BOM'); assert.equal(res.headers.get('x-export-rows'), '105'); assert.match(csv, /Rate difference/); }
  }
  assert.equal((await csvOf(await w.get('/fin/debit-notes/export?format=csv&filter[status]=APPROVED', U.aud))).match(/DN\/BULK\/\d{3}/g)?.length, 52, 'the filter narrows the file');
  assert.equal((await csvOf(await w.get('/ui/lists/fin.debit_notes/export?format=csv&q=Golconda', U.acc))).match(/DN\/BULK\/\d{3}/g)?.length, 1, 'the search narrows the file');
  for (const path of ['/fin/debit-notes/export?format=csv', '/ui/lists/fin.debit_notes/export?format=csv']) assert.equal((await w.get(path, U.dir)).status, 403, `${path}: the director reads notes but holds no export`);
  w.d.prepare('UPDATE core_feature_flags SET enabled = 0 WHERE key = ?').run('ff.fin.p2303');
  for (const path of ['/fin/debit-notes/export?format=csv', '/ui/lists/fin.debit_notes/export?format=csv']) assert.equal((await w.get(path, U.aud)).status, 404, `${path} with the flag off`);
});

test('P653 P654 search narrows the proposals and the payments; both export every row, only with their export right, behind ff.fin.p2304', async () => {
  const w = await world();
  const deccan = w.partner('DC1', 'Deccan Cement Traders Pvt Ltd');
  const gl = fill(w.d, 'fin_accounts', { company_id: 1, code: '120101', name: 'HDFC current account', account_type: 'BANK', account_status: 'ACTIVE' });
  const bank = (code, name) => fill(w.d, 'fin_bank_accounts', { company_id: 1, code, name, bank_name: name, ifsc: 'HDFC0000001', account_no_enc: 'x', account_last4: '5678', gl_account_id: gl, file_format: 'GENERIC_CSV', created_by: 't' });
  const hdfc = bank('HDFC-CA', 'HDFC current account'); const sbi = bank('SBI-CC', 'SBI cash credit');
  for (let i = 0; i < 105; ++i) {
    const p = fill(w.d, 'pmt_proposals', { company_id: 1, doc_no: `PP/BULK/${n3(i)}`, bank_account_id: i === 42 ? sbi : hdfc, pay_mode: 'NEFT', pay_date: '2026-11-20', lines_count: 1, total_paise: 5000000, status: 'APPROVED', run_status: 'RELEASED', created_by: 't' });
    const l = fill(w.d, 'pmt_proposal_lines', { company_id: 1, proposal_id: p, line_no: 1, line_kind: 'ON_ACCOUNT', partner_id: deccan, payee_name: 'Deccan Cement Traders Pvt Ltd', amount_paise: 5000000, line_status: 'PAID', created_by: 't' });
    fill(w.d, 'pmt_payments', { company_id: 1, doc_no: `PAY/BULK/${n3(i)}`, proposal_id: p, line_id: l, bank_account_id: i === 42 ? sbi : hdfc, partner_id: deccan, payee_name: i === 7 ? 'Golconda Pest Control' : 'Deccan Cement Traders Pvt Ltd', pay_mode: 'NEFT', amount_paise: 5000000, released_on: '2026-11-20', pay_status: i % 2 ? 'PAID' : 'PENDING', utr: i === 9 ? 'HDFCN52026112000009' : null, created_by: 't' });
  }
  assert.deepEqual((await w.json('/fin/proposals?q=SBI', U.fin)).data.map((x) => x.docNo), ['PP/BULK/042'], 'the bank is searched (the search returned every proposal)');
  assert.deepEqual((await w.json('/fin/payments?q=Golconda', U.fin)).data.map((x) => x.docNo), ['PAY/BULK/007'], 'the payee is searched');
  assert.deepEqual((await w.json('/fin/payments?q=HDFCN52026112000009', U.fin)).data.map((x) => x.docNo), ['PAY/BULK/009'], 'the UTR is searched');
  assert.equal((await w.json('/fin/payments?q=PP/BULK/042', U.fin)).data.length, 1, 'the proposal is searched');
  for (const [list, csvPath, re] of [['fin.payment_proposals', '/fin/proposals/export', /PP\/BULK\/\d{3}/g], ['fin.payments', '/fin/payments/export', /PAY\/BULK\/\d{3}/g]]) {
    for (const path of [`${csvPath}?format=csv&page=2&pageSize=25`, `/ui/lists/${list}/export?format=csv&page=2&pageSize=25`]) {
      const res = await w.get(path, U.cfo); const csv = await csvOf(res);
      assert.equal(csv.match(re)?.length, 105, `${path}: every row, not the first 100 nor the page shown`);
      if (path.startsWith('/fin/')) assert.equal(res.headers.get('x-export-rows'), '105');
    }
    assert.equal((await w.get(`${csvPath}?format=csv`, U.dir)).status, 403, `${csvPath}: the director holds no export`);
    assert.equal((await w.get(`/ui/lists/${list}/export?format=csv`, U.dir)).status, 403, `${list}: the director holds no export`);
  }
  assert.equal((await csvOf(await w.get('/fin/payments/export?format=csv&filter[status]=PAID', U.aud))).match(/PAY\/BULK\/\d{3}/g)?.length, 52, 'the filter narrows the file');
  assert.equal((await csvOf(await w.get('/ui/lists/fin.payment_proposals/export?format=csv&q=SBI', U.acc))).match(/PP\/BULK\/\d{3}/g)?.length, 1, 'the search narrows the file');
  w.d.prepare('UPDATE core_feature_flags SET enabled = 0 WHERE key = ?').run('ff.fin.p2304');
  for (const path of ['/ui/lists/fin.payment_proposals/export?format=csv', '/ui/lists/fin.payments/export?format=csv']) assert.equal((await w.get(path, U.aud)).status, 404, `${path} with the flag off`);
});
