import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { ready, as, fill, U as QU } from './qa-helpers.js';

// P646–P650: the lists of the posting engine and of the AP bills. Search narrows the posting rules, the postings and the AP bills (none of the
// three had a searchable column); the rules list exports (it offered Export with no export registered); the postings and the AP bills export
// every row the list selects (they stopped at 100), say how many rows they hold (x-export-rows) and follow the right to export; the replays are a
// List Report with paging and an export; every list export is behind the flag of its pages.
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const U = { ...QU, fin: as('FINEX', 'fin1'), acc: as('ACCMGR', 'acc1'), cfo: as('CFO', 'cfo1'), aud: as('AUD', 'aud1'), dir: as('DIR', 'dir1'), it: as('ITADM', 'it1') };

async function world() {
  const r = await ready(opened, { users: Object.values(U) });
  const get = (path, who = U.acc) => r.api.raw('GET', `/api/v1${path}`, { ...who });
  const json = async (path, who = U.acc) => { const x = await r.api.call('GET', `/api/v1${path}`, { ...who }); assert.equal(x.status, 200, `${path}: ${JSON.stringify(x.json)}`); return x.json; };
  return { ...r, get, json };
}
const csvOf = async (res) => { assert.equal(res.status, 200, res.buffer.toString().slice(0, 300)); return res.buffer.toString(); };

test('P646 P647 P648 search narrows the rules and the postings; the rules, postings and replays export every row; only behind ff.fin.p2302', async () => {
  const w = await world();
  const rules = await w.json('/fin/posting-rules?q=GRN');
  assert.ok(rules.data.length >= 1 && rules.data.every((x) => /GRN|goods receipt|inv\.grn/i.test(`${x.ruleCode} ${x.name} ${x.eventType}`)), 'the search narrows the rules (it returned every rule)');
  const all = await w.json('/fin/posting-rules?pageSize=100'); assert.ok(all.data.length > rules.data.length);
  const rc = await csvOf(await w.get('/ui/lists/fin.posting_rules/export?format=csv', U.aud)); assert.match(rc, /GRN/, 'the rules export (no export was registered)');

  for (let i = 0; i < 105; ++i) fill(w.d, 'fin_posting_log', { company_id: 1, event_id: `ev-${i}`, event_type: 'inv.grn.posted', event_date: '2026-05-06', doc_type: 'inv_grns', doc_id: String(i), doc_ref: `GRN/BULK/${String(i).padStart(3, '0')}`, log_status: i % 2 ? 'FAILED' : 'POSTED', error_code: i % 2 ? 'NO_RULE' : null, error: i % 2 ? 'No rule matched' : null, attempts: 1, amount_paise: 100_000 + i, payload_json: '{}', created_at: '2026-05-06T10:00:00Z' });
  const one = await w.json('/fin/postings?q=GRN/BULK/042'); assert.deepEqual(one.data.map((x) => x.docRef), ['GRN/BULK/042'], 'the search narrows the postings');
  for (const path of ['/fin/postings/export?format=csv&page=2&pageSize=25', '/ui/lists/fin.postings/export?format=csv&page=2&pageSize=25']) {
    const res = await w.get(path); const csv = await csvOf(res);
    assert.equal(csv.match(/GRN\/BULK\/\d{3}/g)?.length, 105, `${path}: every posting, not the first 100 nor the page shown`);
    if (path.startsWith('/fin/')) { assert.ok(csv.startsWith('﻿'), 'UTF-8 BOM kept'); assert.equal(res.headers.get('x-export-rows'), '105'); }
  }
  const failed = await csvOf(await w.get('/fin/postings/export?format=csv&filter[status]=FAILED')); assert.equal(failed.match(/GRN\/BULK\/\d{3}/g)?.length, 52, 'the filter narrows the file');
  assert.equal((await w.get('/fin/postings/export?format=csv', U.dir)).status, 403, 'the director holds no posting right');

  for (let i = 0; i < 3; ++i) fill(w.d, 'fin_replay_runs', { company_id: 1, doc_no: `RPL/T${i}`, event_types_json: '["inv.grn.posted"]', from_date: '2026-05-01', to_date: '2026-05-31', dry_run_json: JSON.stringify({ events: 2 + i, wouldPost: 1 + i, total: 1000 * (i + 1), failures: {} }), dry_run_hash: `h${i}`, status: 'DRAFT', requested_by: 'it1', created_by: 'it1', source_type: 'fin_replay_runs' });
  const runs = await w.json('/fin/replays?pageSize=10&sort=docNo', U.cfo);
  assert.deepEqual(runs.data.map((x) => x.docNo), ['RPL/T0', 'RPL/T1', 'RPL/T2'], 'the replays sort like a List Report');
  assert.deepEqual((await w.json('/fin/replays?sort=-docNo', U.cfo)).data.map((x) => x.docNo), ['RPL/T2', 'RPL/T1', 'RPL/T0']); assert.equal(runs.data[0].dryRun.events, 2);
  assert.equal((await w.json('/fin/replays?q=RPL/T2', U.cfo)).data.length, 1);
  assert.equal((await csvOf(await w.get('/ui/lists/fin.replays/export?format=csv', U.cfo))).match(/RPL\/T\d/g)?.length, 3);
  assert.equal((await w.get('/fin/replays', U.fin)).status, 403, 'the finance maker holds no replay right');

  w.d.prepare('UPDATE core_feature_flags SET enabled = 0 WHERE key = ?').run('ff.fin.p2302');
  for (const path of ['/ui/lists/fin.posting_rules/export?format=csv', '/ui/lists/fin.postings/export?format=csv', '/ui/lists/fin.replays/export?format=csv']) assert.equal((await w.get(path)).status, 404, `${path} with the flag off`);
});

test('P650 search narrows the AP bills; the export is every row, only with fin.bill.export, and behind ff.fin.p2303', async () => {
  const w = await world();
  const partner = Number(w.d.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, partner_status, steward_role, created_by) VALUES (1, 'CF1', 'Charminar Facility Services Pvt Ltd', 'Charminar', 'PRIVATE_LIMITED', 'ACTIVE', 'PROCMGR', 'test')").run().lastInsertRowid);
  for (let i = 0; i < 105; ++i) fill(w.d, 'ap_bills', { company_id: 1, partner_id: partner, doc_no: `APB/BULK/${String(i).padStart(3, '0')}`, bill_source: 'DIRECT', payee_name: i === 42 ? 'Golconda Pest Control' : 'Charminar Facility Services', bill_no: `CFS/${i}`, bill_date: '2026-07-05', due_date: '2026-08-04', description: `Housekeeping ${i}`, gross_paise: 5_000_000, gst_paise: 0, total_paise: 5_000_000, tds_paise: 0, net_payable_paise: 5_000_000, adjusted_paise: 0, paid_paise: 0, status: 'DRAFT' });
  const one = await w.json('/fin/bills?q=Golconda', U.fin); assert.deepEqual(one.data.map((x) => x.docNo), ['APB/BULK/042'], 'the search narrows the bills (it returned every bill)');
  assert.equal((await w.json('/fin/bills?q=CFS/7', U.fin)).data.length, 1 + 10, 'their bill number is searched');
  for (const path of ['/fin/bills/export?format=csv&page=2&pageSize=25', '/ui/lists/fin.ap_bills/export?format=csv&page=2&pageSize=25']) {
    const res = await w.get(path, U.cfo); const csv = await csvOf(res);
    assert.equal(csv.match(/APB\/BULK\/\d{3}/g)?.length, 105, `${path}: every bill, not the first 100 nor the page shown`);
    if (path.startsWith('/fin/')) assert.equal(res.headers.get('x-export-rows'), '105');
  }
  assert.equal((await csvOf(await w.get('/ui/lists/fin.ap_bills/export?format=csv&q=Golconda', U.aud))).match(/APB\/BULK\/\d{3}/g)?.length, 1, 'the search narrows the file');
  for (const path of ['/fin/bills/export?format=csv', '/ui/lists/fin.ap_bills/export?format=csv']) assert.equal((await w.get(path, U.dir)).status, 403, `${path}: the director reads bills but holds no export`);
  w.d.prepare('UPDATE core_feature_flags SET enabled = 0 WHERE key = ?').run('ff.fin.p2303');
  assert.equal((await w.get('/ui/lists/fin.ap_bills/export?format=csv', U.aud)).status, 404, 'the list export with the flag off');
});
