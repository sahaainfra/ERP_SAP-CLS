import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { ready, as, fill, key, U as QU } from './qa-helpers.js';

// P641–P645: the exports of the general ledger pages. The journals and recurring journals export every row their list selects (the journal
// export stopped at 100 rows and its workbook and PDF were CSV; the recurring list offered an export that was not registered), the ledger export
// has every posting of the dates asked (it stopped at 500), each says how many rows it holds (x-export-rows), only fin.journal.export may export,
// and every export is behind ff.fin.p2301 like the pages.
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const U = { ...QU, fin: as('FINEX', 'fin1'), acc: as('ACCMGR', 'acc1'), aud: as('AUD', 'aud1'), dir: as('DIR', 'dir1') };

async function world() {
  const r = await ready(opened, { users: Object.values(U) });
  const o = await r.api.call('GET', '/api/v1/fin/journals/options', { ...U.fin, headers: key() }); assert.equal(o.status, 200, JSON.stringify(o.json));
  const acct = (code) => o.json.data.accounts.find((a) => a.code === code).id;
  const get = (path, who = U.acc) => r.api.raw('GET', `/api/v1${path}`, { ...who });
  return { ...r, overheads: acct('560004'), bank: acct('150002'), get };
}

test('P641 P645 the journal and recurring journal exports are the filtered list, every row past 100, only with fin.journal.export and behind ff.fin.p2301', async () => {
  const w = await world();
  for (let i = 0; i < 105; ++i) fill(w.d, 'fin_journals', { company_id: 1, doc_no: `BULK-${String(i).padStart(3, '0')}`, voucher_type: 'JV', voucher_date: '2026-06-15', kind: 'MANUAL', narration: `Bulk journal ${i}`, total_paise: 100_000 + i, status: 'DRAFT' });
  for (const path of ['/fin/journals/export?format=csv&page=2&pageSize=25', '/ui/lists/fin.journals/export?format=csv&page=2&pageSize=25']) {
    const all = await w.get(path); assert.equal(all.status, 200, all.buffer.toString().slice(0, 300));
    const csv = all.buffer.toString(); assert.equal(csv.match(/BULK-\d{3}/g)?.length, 105, `${path}: every journal, not the first 100 nor the page shown`);
    if (path.startsWith('/fin/')) { assert.ok(csv.startsWith('﻿'), 'UTF-8 BOM kept'); assert.equal(all.headers.get('x-export-rows'), '105'); }
    const one = (await w.get(`${path.split('?')[0]}?format=csv&q=BULK-042`)).buffer.toString(); assert.deepEqual(one.match(/Bulk journal \d+/g), ['Bulk journal 42'], `${path}: the search narrows the file`);
  }
  const xlsx = await w.get('/ui/lists/fin.journals/export?format=xlsx'); assert.equal(xlsx.status, 200); assert.match(xlsx.headers.get('content-type'), /spreadsheet/, 'the workbook is a workbook (the old route sent CSV for every format)');
  for (const path of ['/fin/journals/export?format=csv', '/ui/lists/fin.journals/export?format=csv']) assert.equal((await w.get(path, U.dir)).status, 403, `${path}: the director reads journals but holds no export`);

  for (let i = 0; i < 3; ++i) fill(w.d, 'fin_recurring_journals', { company_id: 1, doc_no: `RJN-T${i}`, name: `Hire of crane ${i}`, voucher_type: 'JV', frequency: 'MONTHLY', next_run_on: '2027-01-05', narration: 'Crane hire', total_paise: 1_800_000, rec_status: 'ACTIVE', owner_user: 'fin1' });
  const rc = await w.get('/ui/lists/fin.recurring_journals/export?format=csv'); assert.equal(rc.status, 200, rc.buffer.toString().slice(0, 300));
  assert.equal(rc.buffer.toString().match(/Hire of crane \d/g)?.length, 3, 'the recurring list exports (it offered Export with no export registered)');
  assert.equal((await w.get('/ui/lists/fin.recurring_journals/export?format=csv&q=crane 1')).buffer.toString().match(/Hire of crane \d/g)?.length, 1, 'Search filters templates');
  assert.equal((await w.get('/ui/lists/fin.recurring_journals/export?format=csv', U.dir)).status, 403);

  w.d.prepare('UPDATE core_feature_flags SET enabled = 0 WHERE key = ?').run('ff.fin.p2301');
  for (const path of ['/ui/lists/fin.journals/export?format=csv', '/ui/lists/fin.recurring_journals/export?format=csv']) assert.equal((await w.get(path, U.aud)).status, 404, `${path} with the flag off`);
});

test('P643 P644 the ledger export has every posting of the dates asked (past 500); the ledger and trial balance exports count their rows and need fin.journal.export', async () => {
  const w = await world();
  const day = (i) => `2026-05-${String(1 + (i % 28)).padStart(2, '0')}`;
  for (let i = 0; i < 600; ++i) {
    const j = fill(w.d, 'fin_journals', { company_id: 1, doc_no: `LED-${i}`, voucher_no: `JV/LED/${String(i).padStart(4, '0')}`, voucher_type: 'JV', voucher_date: day(i), kind: 'MANUAL', narration: `Posting ${i}`, total_paise: 100, status: 'APPROVED' });
    fill(w.d, 'fin_journal_lines', { company_id: 1, journal_id: j, line_no: 1, account_id: w.overheads, debit_paise: 100, credit_paise: 0 });
    fill(w.d, 'fin_journal_lines', { company_id: 1, journal_id: j, line_no: 2, account_id: w.bank, debit_paise: 0, credit_paise: 100 });
  }
  const page = (await w.api.call('GET', `/api/v1/fin/ledger?accountId=${w.overheads}&from=2026-04-01&to=2026-05-31`, { ...U.acc, headers: key() })).json.data;
  assert.equal(page.totalRows, 600); assert.equal(page.rows.length, 100, 'the page shows 100');
  const led = await w.get(`/fin/ledger/export?accountId=${w.overheads}&from=2026-04-01&to=2026-05-31`); assert.equal(led.status, 200, led.buffer.toString().slice(0, 300));
  assert.equal(led.headers.get('x-export-rows'), '600'); const csv = led.buffer.toString();
  assert.equal(csv.match(/JV\/LED\/\d{4}/g)?.length, 600, 'every posting, not the first 500'); assert.match(csv, /600 Dr|600\.00 Dr|600 Dr/, 'the running balance reaches ₹600');
  // a date inside May: April comes from the balance projection (empty here) and May from the lines
  const tb = await w.get('/fin/trial-balance/export?asOf=2026-05-30'); assert.equal(tb.status, 200); assert.equal(tb.headers.get('x-export-rows'), '2');
  assert.match(tb.buffer.toString(), /Total,,600,600|Total.*600.*600/, 'the totals row of the file balances like the page');
  for (const path of [`/fin/ledger/export?accountId=${w.overheads}`, '/fin/trial-balance/export']) assert.equal((await w.get(path, U.dir)).status, 403, `${path}: the director reads the ledger but holds no export`);
  assert.equal((await w.api.call('GET', `/api/v1/fin/ledger?accountId=${w.overheads}`, { ...U.dir, headers: key() })).status, 200, 'the director still reads the ledger');
});
