import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import '../src/server/modules/registry.js';
import { CHECKLIST } from '../src/server/modules/tst/pageaudit.js';
import { setupCompany, startApi } from './helpers.js';
import { enableFlags } from './tst-fixtures.js';

// Parts 30.03–30.04 (briefs P749–P750: export scope, a draft saved once, no data versus zero, denied): what the two pages now say rests
// on the server. Access to each route is unchanged; a page code that is not in the inventory is 404; a manual audit sent twice with one
// draft key is one audit; the export holds every page the list holds (the same module, status, navigation and search; no longer cut at
// 200 rows, the defect this round fixes); the catalogue export holds the list's tests; a company with no catalogue has no tests and no
// run (not zero coverage); the latest run carries its commit, source and suite (the provenance line).
const opened = [];
after(async () => { for (const a of opened) await a.close(); });
const who = (roles) => ({ roles, user: `p49-${roles.toLowerCase()}`, company: '1' });
let n = 0;
const key = () => ({ 'idempotency-key': `p749-${Date.now().toString(36)}-${(n += 1)}` });
const PA = '/api/v1/tst/page-audits'; const TC = '/api/v1/tst/tests';
const csvRows = (buf) => { const lines = Buffer.from(buf).toString('utf8').replace(/^\uFEFF/, '').split('\r\n'); const end = lines.indexOf(''); return lines.slice(1, end < 0 ? undefined : end); };

test('FR-03 FR-04 BR-01 P749–P750: access unchanged, a missing page, one audit per draft, exports equal to the lists, no catalogue is no data', async () => {
  const api = await startApi(); opened.push(api);
  await setupCompany(api);
  enableFlags(api.db, 1, ['ff.qa.p3003', 'ff.qa.p3004']);
  const call = (r, method, path, body, headers = key()) => api.call(method, path, { ...who(r), headers, body });
  const okay = (res) => { assert.ok(res.status < 300, `${res.status} ${JSON.stringify(res.json)}`); return res.json.data; };

  // ---- access to each route is unchanged
  for (const r of ['ITADM', 'SYSADM', 'AUD', 'DIR', 'HRMGR', 'PM', 'ACCMGR', 'CFO']) okay(await call(r, 'GET', PA));
  for (const r of ['FINEX', 'SE', 'X-CLI']) assert.equal((await call(r, 'GET', PA)).status, 403, `page audit ${r}`);
  for (const r of ['ITADM', 'SYSADM', 'AUD', 'HRMGR']) okay(await call(r, 'GET', TC));
  for (const r of ['DIR', 'CFO', 'PM', 'ACCMGR', 'SE', 'X-CLI']) assert.equal((await call(r, 'GET', TC)).status, 403, `coverage ${r}`);
  const aud = okay(await call('AUD', 'GET', PA));
  assert.deepEqual(aud.can, { record: false, run: false, export: true });
  assert.equal(okay(await call('DIR', 'GET', PA)).can.export, false, 'the director reads, does not export');
  assert.equal((await call('AUD', 'POST', `${PA}/static-scan`, {})).status, 403);
  assert.equal((await call('AUD', 'POST', `${TC}/sync`, {})).status, 403);
  assert.equal(okay(await call('AUD', 'GET', TC)).can.sync, false);

  // ---- a page code that is not in the inventory: 404, said by the panel in words
  assert.equal((await call('ITADM', 'GET', `${PA}/pages/no.such.page`)).status, 404);

  // ---- nothing checked yet: every page is "not tested" (no run), go-live blocked
  const first = okay(await call('ITADM', 'GET', PA));
  assert.equal(first.runs.length, 0); assert.equal(first.totals.notTested, first.totals.pages); assert.equal(first.goLive.blocked, true);
  assert.ok(first.totals.pages > 200, `${first.totals.pages} pages: more than one page of the server's list`);

  // ---- a manual audit sent twice with one draft key is recorded once (a save retried after a lost answer)
  const hr = okay(await call('ITADM', 'GET', `${PA}?module=hr&pageSize=5`)).rows[0];
  const body = { pageCode: hr.code, roleTested: 'PM', checklist: CHECKLIST.map((c, i) => ({ code: c.code, result: i === 0 ? 'FAIL' : 'PASS', ...(i === 0 ? { note: 'Tabs overflow at 360 px' } : {}) })), defects: [{ title: 'Tabs overflow on a phone', severity: 'MAJOR' }] };
  const draft = key();
  const a1 = okay(await call('HRMGR', 'POST', PA, body, draft));
  const a2 = okay(await call('HRMGR', 'POST', PA, body, draft));
  assert.equal(a2.id, a1.id, 'the same draft replays the same audit');
  assert.equal(okay(await call('HRMGR', 'GET', `${PA}/pages/${hr.code}`)).audits.length, 1);
  // a refused save (a failed point without its note) is not kept: the corrected draft saves with the same key
  const draft2 = key();
  const bad = await call('HRMGR', 'POST', PA, { ...body, checklist: body.checklist.map((c, i) => (i === 0 ? { code: c.code, result: 'FAIL' } : c)) }, draft2);
  assert.equal(bad.status, 400);
  okay(await call('HRMGR', 'POST', PA, body, draft2));
  // evidence that is not a file of the audit is refused; the audit stays
  assert.equal((await call('HRMGR', 'POST', `${PA}/${a1.id}/evidence`, { fileId: 999999 })).status, 400);
  assert.equal(okay(await call('HRMGR', 'GET', `${PA}/pages/${hr.code}`)).audits.length, 2);

  // ---- the export holds every page of the list: the same module, status, navigation and search, not cut at 200 rows
  const all = okay(await call('ITADM', 'GET', PA));
  const xAll = await api.raw('GET', `${PA}/export?format=csv`, { ...who('AUD') });
  assert.equal(xAll.status, 200);
  assert.equal(csvRows(xAll.buffer).length, all.total, `export ${csvRows(xAll.buffer).length} rows, list ${all.total}`);
  for (const q of ['?module=hr&status=FAIL', '?q=integration', '?nav=1', '?q=admin&status=NOT_TESTED']) {
    const list = okay(await call('AUD', 'GET', `${PA}${q}`));
    const x = await api.raw('GET', `${PA}/export${q}&format=csv`, { ...who('AUD') });
    assert.equal(csvRows(x.buffer).length, list.total, `export ${q}`);
  }
  assert.equal(okay(await call('AUD', 'GET', `${PA}?module=hr&status=FAIL`)).total, 1, 'the audited page fails');
  assert.equal((await api.raw('GET', `${PA}/export?format=csv`, { ...who('DIR') })).status, 403);

  // ---- no catalogue yet: no tests and no run (not zero coverage); nothing to list
  const none = okay(await call('AUD', 'GET', TC));
  assert.equal(none.totals.tests, 0); assert.equal(none.runs.length, 0); assert.equal(none.tests.total, 0); assert.equal(none.totals.suiteGreen, false);
  assert.equal((await call('AUD', 'GET', `${TC}?part=3004`)).status, 400, 'a part that does not look like 30.04 is refused');

  // ---- sync and a run: the latest run carries its commit, source and suite; the export holds the list's tests
  const synced = okay(await call('ITADM', 'POST', `${TC}/sync`, {}));
  assert.ok(synced.tests > 2000, `${synced.tests} tests`);
  const mine = okay(await call('ITADM', 'GET', `${TC}?part=30.03&pageSize=5`)).tests.rows;
  okay(await call('ITADM', 'POST', '/api/v1/tst/test-runs', { source: 'CI', suite: 'UNIT_API', commitRef: 'abcdef1234', results: [{ file: mine[0].file, name: mine[0].name, result: 'PASS' }, { file: mine[1].file, name: mine[1].name, result: 'FAIL' }] }));
  const cov = okay(await call('AUD', 'GET', TC));
  assert.deepEqual([cov.runs[0].source, cov.runs[0].suite, cov.runs[0].commitRef], ['CI', 'UNIT_API', 'abcdef1234']);
  assert.equal(cov.totals.failed, 1); assert.equal(cov.totals.passed, 1); assert.equal(cov.totals.suiteGreen, false);
  for (const q of ['?part=30.03', '?result=FAIL', '?type=UNIT&q=page', '?part=30.03&result=NOT_RUN']) {
    const list = okay(await call('AUD', 'GET', `${TC}${q}`));
    const x = await api.raw('GET', `${TC}/export${q}&format=csv`, { ...who('AUD') });
    assert.equal(x.status, 200);
    assert.equal(csvRows(x.buffer).length, list.tests.total, `catalogue export ${q}`);
  }
  assert.equal(okay(await call('AUD', 'GET', `${TC}?result=FAIL`)).tests.total, 1);
});
