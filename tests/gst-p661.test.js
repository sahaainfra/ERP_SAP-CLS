import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { ready, as, fill, U as QU } from './qa-helpers.js';

// P661–P662: the registers of e-invoices and e-way bills. Search narrows each register (neither had a searchable column); each exports every row the
// register selects (they stopped at 100), says how many rows it holds (x-export-rows) and follows the right to export; the list export the page offers
// (/ui/lists/<code>/export) is behind the flag of its pages, ff.fin.p2307, like the registers themselves.
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const U = { ...QU, fin: as('FINEX', 'fin1'), acc: as('ACCMGR', 'acc1'), cfo: as('CFO', 'cfo1'), aud: as('AUD', 'aud1'), stm: as('STOREMGR', 'stm9') };

async function world() {
  const r = await ready(opened, { users: Object.values(U) });
  const get = (path, who = U.acc) => r.api.raw('GET', `/api/v1${path}`, { ...who });
  const json = async (path, who = U.acc) => { const x = await r.api.call('GET', `/api/v1${path}`, { ...who }); assert.equal(x.status, 200, `${path}: ${JSON.stringify(x.json)}`); return x.json; };
  return { ...r, get, json };
}
const csvOf = async (res) => { assert.equal(res.status, 200, res.buffer.toString().slice(0, 300)); return res.buffer.toString(); };
const n3 = (i) => String(i).padStart(3, '0');

test('P661–P662 search narrows the e-invoices and the e-way bills; both export every row, only with their export right, behind ff.fin.p2307', async () => {
  const w = await world();
  for (let i = 0; i < 105; ++i) {
    fill(w.d, 'gst_einvoices', { company_id: 1, org_project_id: w.A, doc_no: `EINV/BULK/${n3(i)}`, document_type: 'bill_tax_invoices', document_id: 5000 + i, document_no: i === 7 ? 'TI/0707/RA' : `TI/${n3(i)}`, document_date: '2026-11-02', irp_doc_type: 'INV', seller_gstin: '36AAACM1234F1Z5', buyer_gstin: i === 42 ? '27AABCD1234E1Z9' : '36AAAGT1234F1Z2', total_paise: 118000, irn: i === 9 ? 'a'.repeat(63) + 'z' : null, einv_status: i % 2 ? 'GENERATED' : 'FAILED', gsp_mode: 'SANDBOX' });
    fill(w.d, 'gst_ewaybills', { company_id: 1, org_project_id: w.A, doc_no: `EWB/BULK/${n3(i)}`, document_type: 'bill_tax_invoices', document_id: 6000 + i, document_no: `TI/${n3(i)}`, document_date: '2026-11-02', ewb_no: i === 11 ? '331009998877' : `3310${String(i).padStart(8, '0')}`, from_gstin: '36AAACM1234F1Z5', from_state: '36', to_state: '27', distance_km: 720, vehicle_no: i === 42 ? 'TS09EA4242' : 'TS09EA1234', value_paise: 118000, ewb_status: i % 2 ? 'ACTIVE' : 'CANCELLED' });
  }
  assert.deepEqual((await w.json('/fin/einvoices?q=TI/0707/RA', U.fin)).data.map((x) => x.docNo), ['EINV/BULK/007'], 'the document number is searched (the search returned every e-invoice)');
  assert.deepEqual((await w.json('/fin/einvoices?q=27AABCD1234E1Z9', U.fin)).data.map((x) => x.docNo), ['EINV/BULK/042'], 'the recipient GSTIN is searched');
  assert.deepEqual((await w.json(`/fin/einvoices?q=${'a'.repeat(63)}z`, U.cfo)).data.map((x) => x.docNo), ['EINV/BULK/009'], 'the IRN is searched');
  assert.deepEqual((await w.json('/fin/ewaybills?q=331009998877', U.stm)).data.map((x) => x.docNo), ['EWB/BULK/011'], 'the e-way bill number is searched');
  assert.deepEqual((await w.json('/fin/ewaybills?q=TS09EA4242', U.stm)).data.map((x) => x.docNo), ['EWB/BULK/042'], 'the vehicle is searched');
  for (const [list, csvPath, re] of [['fin.einvoices', '/fin/einvoices/export', /EINV\/BULK\/\d{3}/g], ['fin.ewaybills', '/fin/ewaybills/export', /EWB\/BULK\/\d{3}/g]]) {
    for (const path of [`${csvPath}?format=csv&page=2&pageSize=25`, `/ui/lists/${list}/export?format=csv&page=2&pageSize=25`]) {
      const res = await w.get(path, U.cfo); const csv = await csvOf(res);
      assert.equal(csv.match(re)?.length, 105, `${path}: every row, not the first 100 nor the page shown`);
      if (path.startsWith('/fin/')) { assert.ok(csv.startsWith('﻿'), 'UTF-8 BOM'); assert.equal(res.headers.get('x-export-rows'), '105'); }
    }
    assert.equal((await w.get(`${csvPath}?format=csv`, U.fin)).status, 403, `${csvPath}: the finance executive reads the register but holds no export`);
    assert.equal((await w.get(`/ui/lists/${list}/export?format=csv`, U.fin)).status, 403, `${list}: the finance executive holds no export`);
  }
  assert.equal((await w.get('/fin/ewaybills/export?format=csv', U.stm)).status, 403, 'the store manager reads e-way bills but holds no export');
  assert.equal((await csvOf(await w.get('/fin/einvoices/export?format=csv&filter[status]=GENERATED', U.aud))).match(/EINV\/BULK\/\d{3}/g)?.length, 52, 'the filter narrows the file');
  assert.equal((await csvOf(await w.get('/ui/lists/fin.ewaybills/export?format=csv&q=TS09EA4242', U.acc))).match(/EWB\/BULK\/\d{3}/g)?.length, 1, 'the search narrows the file');
  w.d.prepare('UPDATE core_feature_flags SET enabled = 0 WHERE key = ?').run('ff.fin.p2307');
  for (const path of ['/ui/lists/fin.einvoices/export?format=csv', '/ui/lists/fin.ewaybills/export?format=csv', '/fin/einvoices/export?format=csv']) assert.equal((await w.get(path, U.aud)).status, 404, `${path} with the flag off`);
});
