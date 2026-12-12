import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { ready, as, fill, U as QU } from './qa-helpers.js';

// P666–P670: the asset register is searched (it had no searchable column) by the asset's number, its description, the custodian, the class and the project;
// the registers of fixed assets, revenue recognition and cost forecasts export every row they select (they stopped at 100), say how many rows they hold
// (x-export-rows) and follow the right to export; the list export the pages offer (/ui/lists/<code>/export) is behind the flag of its pages, like the pages.
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const U = { ...QU, fin: as('FINEX', 'fin1'), acc: as('ACCMGR', 'acc1'), cfo: as('CFO', 'cfo1'), aud: as('AUD', 'aud1'), pm: as('PM', 'pm1'), pcm: as('PCMGR', 'pcm1'), qs: as('QS', 'qs1'), se: as('SE', 'se9') };

async function world() {
  const r = await ready(opened, { users: Object.values(U) });
  const get = (path, who = U.acc) => r.api.raw('GET', `/api/v1${path}`, { ...who });
  const json = async (path, who = U.acc) => { const x = await r.api.call('GET', `/api/v1${path}`, { ...who }); assert.equal(x.status, 200, `${path}: ${JSON.stringify(x.json)}`); return x.json; };
  return { ...r, get, json };
}
const csvOf = async (res) => { assert.equal(res.status, 200, res.buffer.toString().slice(0, 300)); return res.buffer.toString(); };
const n3 = (i) => String(i).padStart(3, '0');
// 105 months back from 2026-11, so no two records of a project share a month
const monthBack = (i) => { const d = new Date(Date.UTC(2026, 10 - i, 1)); return d.toISOString().slice(0, 7); };

test('P666–P670 the asset register is searched; assets, recognitions and forecasts export every row, only with their export right, behind their flags', async () => {
  const w = await world(); const d = w.d;
  for (let i = 0; i < 105; ++i) {
    fill(d, 'fa_assets', { company_id: 1, org_project_id: i === 42 ? w.B : w.A, doc_no: `FA/BULK/${n3(i)}`, description: i === 7 ? 'Tower crane Potain MC 85' : `Shuttering set ${n3(i)}`, class_code: i === 9 ? 'COMPUTER' : 'PM_CONSTRUCTION', custodian: i === 11 ? 'Ravi Teja (stores)' : 'pm1', cap_source: 'OPENING', cap_date: '2026-06-01', cost_paise: 10000000, wdv_paise: 10000000, accumulated_dep_paise: 0, book_method: 'SLM', asset_state: 'IN_USE', status: i % 2 ? 'APPROVED' : 'DRAFT', version: 1 });
    fill(d, 'pa_revenue_recognition', { company_id: 1, org_project_id: w.A, doc_no: `RR/BULK/${n3(i)}`, period: monthBack(i), status: 'APPROVED', version: 1 });
    fill(d, 'fc_forecasts', { company_id: 1, org_project_id: w.A, doc_no: `FC/BULK/${n3(i)}`, period: monthBack(i), status: 'APPROVED', version: 1 });
  }
  // the search of the register (P666)
  assert.deepEqual((await w.json('/fin/assets?q=Potain', U.fin)).data.map((x) => x.docNo), ['FA/BULK/007'], 'the description is searched (the search returned every asset)');
  assert.deepEqual((await w.json('/fin/assets?q=FA/BULK/104', U.pm)).data.map((x) => x.docNo), ['FA/BULK/104'], 'the asset number is searched');
  assert.deepEqual((await w.json('/fin/assets?q=Ravi Teja', U.cfo)).data.map((x) => x.docNo), ['FA/BULK/011'], 'the custodian is searched');
  assert.deepEqual((await w.json('/fin/assets?q=COMPUTER', U.aud)).data.map((x) => x.docNo), ['FA/BULK/009'], 'the class is searched');
  assert.deepEqual((await w.json('/fin/assets?q=QB1', U.acc)).data.map((x) => x.docNo), ['FA/BULK/042'], "the project's code is searched");
  // every row of each register, in the CSV of the register and in the list export of the page; the count in x-export-rows
  for (const [list, csvPath, re, who] of [['fin.fa_assets', '/fin/assets/export', /FA\/BULK\/\d{3}/g, U.cfo], ['fin.revenue_recognition', '/fin/revenue-recognition/export', /RR\/BULK\/\d{3}/g, U.pcm], ['fin.cost_forecasts', '/fin/cost-forecasts/export', /FC\/BULK\/\d{3}/g, U.cfo]]) {
    for (const path of [`${csvPath}?format=csv&page=2&pageSize=25`, `/ui/lists/${list}/export?format=csv&page=2&pageSize=25`]) {
      const res = await w.get(path, who); const csv = await csvOf(res);
      assert.equal(csv.match(re)?.length, 105, `${path}: every row, not the first 100 nor the page shown`);
      if (path.startsWith('/fin/')) { assert.ok(csv.startsWith('﻿'), 'UTF-8 BOM'); assert.equal(res.headers.get('x-export-rows'), '105', `${path}: x-export-rows`); }
    }
  }
  // the rights: a reader without the export is refused, and so is a role without the register
  assert.equal((await w.get('/fin/assets/export?format=csv', U.fin)).status, 403, 'the finance executive reads the register but holds no export');
  assert.equal((await w.get('/ui/lists/fin.fa_assets/export?format=csv', U.pm)).status, 403, 'the project manager reads the register but holds no export');
  assert.equal((await w.get('/fin/revenue-recognition/export?format=csv', U.pm)).status, 403, 'the project manager reads recognitions but holds no export');
  assert.equal((await w.get('/ui/lists/fin.cost_forecasts/export?format=csv', U.acc)).status, 403, 'the accounts manager reads forecasts but holds no export');
  assert.equal((await w.get('/fin/cost-forecasts/export?format=csv', U.se)).status, 403, 'the site engineer holds no forecast');
  // the filters and the search narrow the file
  assert.equal((await csvOf(await w.get('/fin/assets/export?format=csv&filter[status]=APPROVED', U.aud))).match(/FA\/BULK\/\d{3}/g)?.length, 52, 'the filter narrows the file');
  assert.equal((await csvOf(await w.get('/ui/lists/fin.fa_assets/export?format=csv&q=Potain', U.acc))).match(/FA\/BULK\/\d{3}/g)?.length, 1, 'the search narrows the file');
  assert.equal((await csvOf(await w.get(`/fin/revenue-recognition/export?format=csv&filter[period]=${monthBack(3)}`, U.aud))).match(/RR\/BULK\/\d{3}/g)?.length, 1, 'the month narrows the file');
  // the flags of the pages
  for (const [flag, paths] of [['ff.fin.p2309', ['/ui/lists/fin.fa_assets/export?format=csv', '/fin/assets/export?format=csv']], ['ff.fin.p2310', ['/ui/lists/fin.revenue_recognition/export?format=csv']], ['ff.fin.p2311', ['/ui/lists/fin.cost_forecasts/export?format=csv']]]) {
    d.prepare('UPDATE core_feature_flags SET enabled = 0 WHERE key = ?').run(flag);
    for (const path of paths) assert.equal((await w.get(path, U.aud)).status, 404, `${path} with ${flag} off`);
  }
});
