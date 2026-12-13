import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import '../src/server/modules/registry.js';
import { setupCompany, startApi } from './helpers.js';
import { enableFlags } from './tst-fixtures.js';

// Parts 30.05–30.06 (briefs P751–P752: export scope, a draft saved once, gates with reviewer evidence, no data versus zero, denied): what
// the two pages now say rests on the server, which this round does not change. Access to each route is unchanged; a finding or a run that
// does not exist is 404; a finding sent twice with one draft key is one finding, and a second one with the same title and endpoint is 409;
// a critical finding is never accepted and an accepted risk needs its review date; the person who fixed a finding does not re-test it; a
// refused decision opens the finding again; the export holds the list (every filter and the search); a company with nothing tested has
// no finding, no scan and no reviewed control (the page says "not tested", never "clear"), and no performance run (no verdict); a kind a
// run did not measure is null in the trend (a gap, not 0 ms); the run export holds the run's journeys.
const opened = [];
after(async () => { for (const a of opened) await a.close(); });
const who = (roles, co = '1') => ({ roles, user: `p51-${roles.toLowerCase()}`, company: co });
let n = 0;
const key = () => ({ 'idempotency-key': `p751-${Date.now().toString(36)}-${(n += 1)}` });
const S = '/api/v1/tst/security'; const P = '/api/v1/tst/perf';
const csvRows = (buf) => { const lines = Buffer.from(buf).toString('utf8').replace(/^\uFEFF/, '').split('\r\n'); const end = lines.indexOf(''); return lines.slice(1, end < 0 ? undefined : end); };
const at = (h) => new Date(Date.UTC(2026, 11, 1, h)).toISOString();
const journey = (over = {}) => ({ model: 'USERS', journey: 'Employee list', sloKind: 'LIST', requests: 100, errors: 0, p50: 100, p95: 300, p99: 400, max: 500, throughputRps: 10, ...over });

test('FR-01 FR-05 BR-01 T-01 P751–P752: access unchanged, missing records, one finding per draft, gates, exports equal to the lists, no data', async () => {
  const api = await startApi(); opened.push(api);
  await setupCompany(api);
  enableFlags(api.db, 1, ['ff.qa.p3005', 'ff.qa.p3006']);
  const call = (r, method, path, body, headers = key()) => api.call(method, path, { ...who(r), headers, body });
  const okay = (res) => { assert.ok(res.status < 300, `${res.status} ${JSON.stringify(res.json)}`); return res.json.data; };

  // ---- access to each route is unchanged
  for (const r of ['ITADM', 'SYSADM', 'AUD', 'DIR']) okay(await call(r, 'GET', S));
  for (const r of ['CFO', 'HRMGR', 'PM', 'SE', 'X-CLI']) assert.equal((await call(r, 'GET', S)).status, 403, `security ${r}`);
  for (const r of ['ITADM', 'SYSADM', 'AUD']) okay(await call(r, 'GET', P));
  for (const r of ['DIR', 'CFO', 'HRMGR', 'PM', 'SE', 'X-CLI']) assert.equal((await call(r, 'GET', P)).status, 403, `performance ${r}`);
  assert.deepEqual(okay(await call('SYSADM', 'GET', S)).can, { record: false, manage: false, retest: false, scan: false, review: false, export: false });
  assert.deepEqual(okay(await call('AUD', 'GET', S)).can, { record: true, manage: false, retest: true, scan: false, review: false, export: true });
  assert.equal((await call('DIR', 'GET', `${S}/export?format=csv`)).status, 403);
  assert.equal(okay(await call('AUD', 'GET', P)).can.record, false);

  // ---- nothing tested: no finding, scan or reviewed control (the page says "not tested"); no performance run (no verdict)
  const none = okay(await call('AUD', 'GET', S));
  assert.equal(none.findings.total, 0); assert.equal(none.scans.length, 0); assert.equal(none.reviews.unreviewed, none.controls.length);
  assert.equal(none.goLive.blocked, false, 'the server says "not blocked": the page must not read it as a clear go-live');
  assert.equal(none.authzCoverage, null);
  const noPerf = okay(await call('AUD', 'GET', P));
  assert.equal(noPerf.verdict, 'NOT_TESTED'); assert.equal(noPerf.runs.total, 0); assert.equal(noPerf.selected, null);

  // ---- a finding sent twice with one draft key is one finding; the same title and endpoint again is 409
  const body = { source: 'PENTEST', severity: 'HIGH', title: 'Another employee record by its id', endpoint: 'GET /api/v1/hr/employees/:id', cwe: 'CWE-639' };
  const draft = key();
  const f1 = okay(await call('AUD', 'POST', `${S}/findings`, body, draft));
  const f2 = okay(await call('AUD', 'POST', `${S}/findings`, body, draft));
  assert.equal(f2.id, f1.id);
  assert.equal((await call('AUD', 'POST', `${S}/findings`, body)).status, 409, 'the same finding again');
  assert.equal((await call('AUD', 'POST', `${S}/findings`, { ...body, title: 'abc' })).status, 400, 'a short title');
  const crit = okay(await call('AUD', 'POST', `${S}/findings`, { source: 'PENTEST', severity: 'CRITICAL', title: 'SQL injection in a report filter', endpoint: 'GET /api/v1/bi/reports' }));
  const med = okay(await call('AUD', 'POST', `${S}/findings`, { source: 'MOBILE', severity: 'MEDIUM', title: 'The offline cache survives sign-out' }));
  assert.equal((await call('ITADM', 'GET', `${S}/findings/99999999`)).status, 404);

  // ---- the gates: a critical is never accepted; an accepted risk has its review date; the fixer never re-tests; a refusal reopens
  assert.equal((await call('ITADM', 'POST', `${S}/findings/${crit.id}/risk`, { decision: 'ACCEPT', reason: 'Low exposure for now', until: '2027-03-31' })).status, 422);
  assert.equal((await call('ITADM', 'POST', `${S}/findings/${med.id}/risk`, { decision: 'ACCEPT', reason: 'Low exposure for now' })).status, 400);
  const asked = okay(await call('ITADM', 'POST', `${S}/findings/${med.id}/risk`, { decision: 'ACCEPT', reason: 'Low exposure for now', until: '2027-03-31' }));
  const reqId = asked.request?.id ?? okay(await call('DIR', 'GET', `${S}/findings/${med.id}`)).request.id;
  okay(await call('DIR', 'POST', `${S}/risk-requests/${reqId}/act`, { action: 'reject', comment: 'Fix it before go-live' }));
  assert.equal(okay(await call('DIR', 'GET', `${S}/findings/${med.id}`)).status, 'OPEN', 'a refused decision opens the finding again');
  okay(await call('ITADM', 'POST', `${S}/findings/${f1.id}/fix`, { fixedIn: 'abcdef1' }));
  assert.equal((await api.call('POST', `${S}/findings/${f1.id}/retest`, { roles: 'ITADM', user: 'p51-itadm', company: '1', headers: key(), body: { result: 'PASS', note: 'Checked again' } })).status, 403, 'the fixer does not re-test');
  okay(await call('AUD', 'POST', `${S}/findings/${f1.id}/retest`, { result: 'PASS', note: 'Another id is refused now' }));
  assert.equal(okay(await call('AUD', 'GET', `${S}/findings/${f1.id}`)).status, 'CLOSED');

  // ---- the export holds the list: every filter and the search (the page passes the search now)
  for (const q of ['', '?status=ACTIVE', '?status=CLOSED', '?severity=CRITICAL&status=BLOCKING', '?q=cache', '?source=PENTEST&q=report', '?status=OPEN']) {
    const list = okay(await call('AUD', 'GET', `${S}${q}`));
    const x = await api.raw('GET', `${S}/export${q ? `${q}&` : '?'}format=csv`, { ...who('AUD') });
    assert.equal(x.status, 200);
    assert.equal(csvRows(x.buffer).length, list.findings.total, `export ${q || '(none)'}`);
  }

  // ---- performance: a missing run is 404; a kind a run did not measure is null in the trend; the run export holds its journeys
  const run = okay(await call('ITADM', 'POST', `${P}/runs`, { profile: 'LOAD', tool: 'NODE', environment: 'staging', startedAt: at(3), finishedAt: at(4), users: 100, commitRef: 'abcdef1', results: [journey(), journey({ journey: 'Employee record', sloKind: 'RECORD', p95: 200 })] }));
  okay(await call('ITADM', 'POST', `${P}/runs`, { profile: 'SOAK', tool: 'NODE', environment: 'staging', startedAt: at(5), finishedAt: at(9), users: 10, results: [journey({ p95: 900 })] }));
  assert.equal((await call('AUD', 'GET', `${P}?run=99999999`)).status, 404, 'the page says the run does not exist');
  assert.equal((await call('AUD', 'GET', `${P}/runs/99999999`)).status, 404);
  const ov = okay(await call('AUD', 'GET', P));
  assert.equal(ov.selected.commitRef, 'abcdef1', 'the provenance line has the commit');
  assert.equal(ov.trend.at(-1).RECORD, null, 'the soak did not measure a record: a gap, not 0 ms');
  assert.equal(ov.verdict, 'FAIL', 'the soak has no memory samples and a list over its SLO');
  assert.equal(okay(await call('AUD', 'GET', `${P}?profile=SOAK&result=PASS`)).runs.total, 0, 'a filter with nothing is not "no run recorded"');
  const x = await api.raw('GET', `${P}/runs/${run.id}/export?format=csv`, { ...who('ITADM') });
  assert.equal(x.status, 200);
  assert.equal(csvRows(x.buffer).length, run.results.length);
  assert.equal((await api.raw('GET', `${P}/runs/${run.id}/export?format=csv`, { ...who('AUD') })).status, 403, 'the auditor reads, does not export the run');
});
