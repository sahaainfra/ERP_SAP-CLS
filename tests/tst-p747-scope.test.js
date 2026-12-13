import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import '../src/server/modules/registry.js';
import { runtimeOf } from '../src/server/platform/runtime/index.js';
import { threadsApi } from './tst-fixtures.js';

// Parts 30.01–30.02 (briefs P747–P748: totals reconciled with the export, empty results, no data versus zero, denied, a run already running):
// what the two pages now say rests on the server, which this round does not change. Access to each route is unchanged (SUPADM's keys
// are the template's; the shell's refusal of SUPADM is a finding of the report, not a change here); a run that does not exist is 404; a
// second run while one is queued is 409; the export's rows are the matrix (status and module filters, the search not applied) and the
// reconciliation's every result of the run; the checks' failed results add up to the failing results; amounts are masked without
// tst.recon.amounts; a company with no reconciliation has no run (not zero differences).
const opened = [];
after(async () => { for (const a of opened) await a.close(); });
const who = (roles) => ({ roles, user: `p47-${roles.toLowerCase()}`, company: '1' });
let n = 0;
const key = () => ({ 'idempotency-key': `p747-${Date.now().toString(36)}-${(n += 1)}` });
const I = '/api/v1/tst/integration'; const R = '/api/v1/tst/reconciliation';
const csvRows = (buf) => { const lines = Buffer.from(buf).toString('utf8').replace(/^\uFEFF/, '').split('\r\n'); const end = lines.indexOf(''); return lines.slice(1, end < 0 ? undefined : end).length; };

test('FR-02 BR-01 P747–P748: access unchanged, missing and running runs, export rows equal to the page, failed results add up, amounts masked, no run is no data', async () => {
  const w = await threadsApi(); opened.push(w.api);
  const { api } = w;
  const call = (r, method, path, body) => api.call(method, path, { ...who(r), headers: key(), body });
  const okay = (res) => { assert.ok(res.status < 300, `${res.status} ${JSON.stringify(res.json)}`); return res.json.data; };

  // ---- access to each route is unchanged
  for (const r of ['ITADM', 'SYSADM', 'AUD', 'DIR']) okay(await call(r, 'GET', I));
  for (const r of ['CFO', 'HRMGR', 'PM', 'SE', 'X-CLI']) assert.equal((await call(r, 'GET', I)).status, 403, `matrix ${r}`);
  for (const r of ['ITADM', 'SYSADM', 'AUD', 'DIR', 'CFO']) okay(await call(r, 'GET', R));
  for (const r of ['HRMGR', 'PM', 'SE', 'X-CLI']) assert.equal((await call(r, 'GET', R)).status, 403, `recon ${r}`);
  assert.equal(okay(await call('AUD', 'GET', I)).can.run, false, 'the auditor may not run a check');
  assert.equal(okay(await call('AUD', 'GET', R)).can.run, false, 'the auditor may not run a reconciliation');
  assert.equal((await call('AUD', 'POST', `${I}/runs`, {})).status, 403);

  // ---- no reconciliation yet: no run, no summary, no exceptions (not zero differences)
  const none = okay(await call('CFO', 'GET', R));
  assert.equal(none.run, null); assert.deepEqual(none.summary, []); assert.equal(none.exceptions.total, 0);
  assert.equal((await call('CFO', 'GET', `${R}/export?format=csv`)).status, 404, 'nothing to export before a run');

  // ---- P747: a run that does not exist is 404; a second run while one is queued is 409
  assert.equal((await call('ITADM', 'GET', `${I}?run=99999999`)).status, 404);
  const first = okay(await call('ITADM', 'POST', `${I}/runs`, {}));
  assert.equal((await call('ITADM', 'POST', `${I}/runs`, {})).status, 409, 'a check already running');
  await runtimeOf(w.d).jobs.drain(5);
  assert.equal(okay(await call('ITADM', 'GET', `${I}/runs/${first.id}`)).status, 'DONE');
  // the export's rows are the matrix with the status and module filters; the search is not applied to the file
  const o = okay(await call('ITADM', 'GET', I));
  const all = await api.raw('GET', `${I}/export?format=csv`, who('ITADM'));
  assert.equal(all.status, 200); assert.equal(csvRows(all.buffer), o.totals.edges);
  const q = okay(await call('ITADM', 'GET', `${I}?q=bill.sub.approved`));
  const withQ = await api.raw('GET', `${I}/export?format=csv&q=bill.sub.approved`, who('ITADM'));
  assert.ok(q.matrix.total < o.totals.edges);
  assert.equal(csvRows(withQ.buffer), o.totals.edges, 'the search is not applied to the file (the page says so)');

  // ---- P748: a run that does not exist is 404; the failed results add up; the export holds every result of the run
  assert.equal((await call('CFO', 'GET', `${R}?run=99999999`)).status, 404);
  okay(await call('CFO', 'POST', `${R}/runs`, {}));
  assert.equal((await call('CFO', 'POST', `${R}/runs`, {})).status, 409, 'a reconciliation already running');
  await runtimeOf(w.d).jobs.drain(5);
  const h = okay(await call('CFO', 'GET', R));
  assert.ok(h.run, 'the run is done');
  const failed = h.summary.reduce((a, s) => a + s.failed, 0);
  assert.equal(okay(await call('CFO', 'GET', `${R}?status=FAIL`)).exceptions.total, failed, 'the checks\' failed results add up to the failing results');
  let every = 0; for (const s of ['PASS', 'FAIL', 'INFO', 'SKIPPED', 'ERROR']) every += okay(await call('CFO', 'GET', `${R}?status=${s}`)).exceptions.total;
  const file = await api.raw('GET', `${R}/export?format=csv`, who('CFO'));
  assert.equal(file.status, 200); assert.equal(csvRows(file.buffer), every, 'every result of the run, passing ones included');
  // amounts are masked without tst.recon.amounts
  const it = okay(await call('ITADM', 'GET', `${R}?status=FAIL`));
  assert.equal(it.amountsVisible, false);
  for (const x of it.exceptions.rows.filter((r) => r.unit === 'money')) { assert.equal(x.masked, true); assert.equal(x.difference, null); }
  assert.equal(okay(await call('AUD', 'GET', R)).amountsVisible, true);
});
