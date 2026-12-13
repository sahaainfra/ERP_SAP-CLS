import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import '../src/server/modules/registry.js';
import { setupCompany, startApi } from './helpers.js';
import { enableFlags } from './tst-fixtures.js';
import { runtimeOf } from '../src/server/platform/runtime/index.js';

// Parts 30.07–30.09 (briefs P753–P755: export scope, a session saved once, gates with reviewer evidence, no data versus zero, denied, no
// cross-scope figures): what the three pages now say rests on the server, which this round does not change. Access to each route and each
// role's actions are unchanged. Accessibility: nothing swept is "blocked" on the server with no sweep (the page says "not tested", never
// zero findings); the export holds the list with every filter and the search; a search under 2 characters is refused (the page says so and
// never sends it); a result that does not exist is 404; a failed journey without what failed is 400; a session sent twice with one draft key
// is one run; a refusal of the sign-off without a reason is 400. Operations: the export holds the filtered deployments; a runbook that does
// not exist is 404 (a malformed one 400); a shift that ends before it starts, or for someone with no account, is 400. Documentation: a
// one-character search is 400 (it took the whole page down); the package-wide counts include manuals a field user does not read (the page
// shows them only to those who read every manual); a rejection without a comment decides nothing and says why for each manual.
const opened = [];
after(async () => { for (const a of opened) await a.close(); });
const who = (roles, co = '1') => ({ roles, user: `p53-${roles.toLowerCase()}`, company: co });
let n = 0;
const key = () => ({ 'idempotency-key': `p753-${Date.now().toString(36)}-${(n += 1)}` });
const A = '/api/v1/tst/a11y'; const O = '/api/v1/tst/ops'; const M = '/api/v1/tst/manuals';
const csvRows = (buf) => { const lines = Buffer.from(buf).toString('utf8').replace(/^\uFEFF/, '').split('\r\n'); const end = lines.indexOf(''); return lines.slice(1, end < 0 ? undefined : end); };
const at = (d, h, m = 0) => new Date(Date.UTC(2026, 11, d, h, m)).toISOString();

test('FR-01 FR-04 BR-01 P753–P755: access unchanged, not tested versus zero, exports equal to the lists, missing records, checked decisions, scoped counts', async () => {
  const api = await startApi(); opened.push(api);
  await setupCompany(api);
  enableFlags(api.db, 1, ['ff.qa.p3007', 'ff.qa.p3008', 'ff.qa.p3009']);
  for (const r of ['ITADM', 'SE']) api.db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json) VALUES (1, ?, ?, ?)').run(`p53-${r.toLowerCase()}`, r, JSON.stringify([r]));
  const call = (r, method, path, body, headers = key()) => api.call(method, path, { ...who(r), headers, body });
  const file = async (r, path) => { const x = await api.raw('GET', path, { ...who(r) }); assert.equal(x.status, 200, path); return csvRows(x.buffer); };
  const okay = (res) => { assert.ok(res.status < 300, `${res.status} ${JSON.stringify(res.json)}`); return res.json.data; };

  // ---- access to each route and each role's actions are unchanged
  for (const p of [A, O]) {
    for (const r of ['ITADM', 'SYSADM', 'AUD']) okay(await call(r, 'GET', p));
    for (const r of ['PD', 'DIR', 'CFO', 'HRMGR', 'PM', 'SE', 'X-CLI']) assert.equal((await call(r, 'GET', p)).status, 403, `${p} ${r}`);
  }
  assert.deepEqual(okay(await call('ITADM', 'GET', A)).can, { record: true, signoff: false, export: true });
  assert.deepEqual(okay(await call('SYSADM', 'GET', A)).can, { record: true, signoff: true, export: true });
  assert.deepEqual(okay(await call('AUD', 'GET', A)).can, { record: false, signoff: false, export: true });
  assert.deepEqual(okay(await call('ITADM', 'GET', O)).can, { record: true, manage: true, oncall: true, ack: true, export: true });
  assert.deepEqual(okay(await call('AUD', 'GET', O)).can, { record: false, manage: false, oncall: false, ack: false, export: true });
  assert.deepEqual(okay(await call('ITADM', 'GET', M)).can, { generate: true, viewAll: true, package: false });
  assert.deepEqual(okay(await call('SE', 'GET', M)).can, { generate: false, viewAll: false, package: false });

  // ---- accessibility: nothing swept is "blocked" with no sweep: the page says "not tested", never zero findings
  const none = okay(await call('AUD', 'GET', A));
  assert.equal(none.verdict.swept, false); assert.equal(none.verdict.blocked, true); assert.equal(none.verdict.blockerCount, 0);
  assert.equal(none.results.total, 0); assert.equal(none.runs.length, 0);
  assert.equal((await call('ITADM', 'GET', `${A}?q=d`)).status, 400, 'a one-character search is refused: the page never sends it');
  assert.equal((await call('ITADM', 'GET', `${A}/results/99999999`)).status, 404);
  const sweep = (width, results) => call('ITADM', 'POST', `${A}/runs`, { kind: 'AXE', width, height: 800, theme: 'light', language: 'en', network: 'FAST', final: true, results });
  okay(await sweep(1280, [
    { route: '/site/dprs', violations: [{ rule: 'color-contrast', impact: 'serious', help: 'Contrast', nodes: 2, targets: ['.x'] }] },
    { route: '/inv/scrap', violations: [{ rule: 'label', impact: 'critical', help: 'Label', nodes: 1, targets: ['#q'] }] },
    { route: '/hr/employees', violations: [] },
  ]));
  const swept = okay(await call('AUD', 'GET', A));
  assert.equal(swept.verdict.swept, true); assert.equal(swept.verdict.blockerCount, 2); assert.equal(swept.runs[0].requestedBy, 'p53-itadm', 'the scope line names who ran it');
  // the export holds the list: the same filters and the search, every page of it
  for (const qs of ['', '?q=dprs', '?kind=AXE&width=1280&issue=OPEN', '?issue=ALL', '?q=zzzz']) {
    const list = okay(await call('AUD', 'GET', `${A}${qs}`));
    assert.equal((await file('AUD', `${A}/export${qs}${qs ? '&' : '?'}format=csv`)).length, list.results.total, `export ${qs}`);
  }
  // an issue is fixed with a commit, once; a session sent twice with one draft key is one run; a failed journey says what failed
  const row = okay(await call('ITADM', 'GET', `${A}?q=dprs`)).results.rows[0];
  assert.equal((await call('ITADM', 'POST', `${A}/results/${row.id}/fix`, { fixedIn: 'not-a-commit' })).status, 400);
  okay(await call('ITADM', 'POST', `${A}/results/${row.id}/fix`, { fixedIn: 'abcdef1' }));
  assert.equal((await call('ITADM', 'POST', `${A}/results/${row.id}/fix`, { fixedIn: 'abcdef1' })).status, 409, 'only an open issue is marked fixed');
  assert.equal((await call('AUD', 'POST', `${A}/results/${row.id}/fix`, { fixedIn: 'abcdef1' })).status, 403);
  const session = { kind: 'SCREEN_READER', assistiveTech: 'NVDA', language: 'en', journey: 'Field home read in order', result: 'PASS' };
  const draft = key();
  const s1 = okay(await call('ITADM', 'POST', `${A}/manual`, session, draft));
  const s2 = okay(await call('ITADM', 'POST', `${A}/manual`, session, draft));
  assert.equal(s2.id, s1.id, 'one session per draft key');
  assert.equal((await call('ITADM', 'POST', `${A}/manual`, { ...session, result: 'FAIL' })).status, 400, 'a failed journey says what failed');
  assert.equal((await call('ITADM', 'POST', `${A}/manual`, { kind: 'DEVICE', language: 'en', journey: 'Approve an order', result: 'PASS' })).status, 400, 'a device journey names its device');
  // the sign-off: refused while a business page is blocked; once it holds, a refusal needs its reason
  assert.equal((await call('SYSADM', 'POST', `${A}/signoff`, { reason: 'Every page swept' })).status, 422);
  okay(await sweep(1280, ['/site/dprs', '/inv/scrap', '/hr/employees'].map((route) => ({ route, violations: [] }))));
  const asked = okay(await call('SYSADM', 'POST', `${A}/signoff`, { reason: 'Every page swept at each width' }, key()));
  assert.equal((await call('ITADM', 'POST', `${A}/signoff/${asked.id}/act`, { action: 'reject' })).status, 400, 'a refusal without a reason');
  assert.equal(okay(await call('ITADM', 'POST', `${A}/signoff/${asked.id}/act`, { action: 'reject', comment: 'The device journeys are not run' })).status, 'REJECTED');

  // ---- operations: no deployment is none recorded; the export holds the filtered list; a missing runbook; checked shifts
  const empty = okay(await call('AUD', 'GET', O));
  assert.equal(empty.deployments.total, 0); assert.equal(empty.lastRehearsal, null); assert.ok(empty.runbooks.every((r) => r.status === 'NOT_SYNCED'));
  const dep = (b, user = 'pipeline:release') => api.call('POST', `${O}/deployments`, { roles: 'ITADM', user, company: '1', headers: key(), body: { method: 'BLUE_GREEN', artifactSha256: 'c'.repeat(64), pipelineRun: 'ci-1', ...b } });
  okay(await dep({ environment: 'staging', kind: 'DEPLOY', buildId: 'b1', status: 'SUCCEEDED', startedAt: at(1, 4), finishedAt: at(1, 4, 2) }));
  okay(await dep({ environment: 'staging', kind: 'DEPLOY', buildId: 'b2', status: 'FAILED', startedAt: at(2, 4), finishedAt: at(2, 4, 3) }));
  okay(await dep({ environment: 'production', kind: 'DEPLOY', buildId: 'b1', status: 'SUCCEEDED', startedAt: at(3, 4), finishedAt: at(3, 4, 2) }));
  assert.equal((await dep({ environment: 'production', kind: 'DEPLOY', status: 'SUCCEEDED', startedAt: at(3, 5), finishedAt: at(3, 5, 1) }, 'p53-itadm')).status, 403, 'BR-01: production only through the pipeline');
  for (const qs of ['', '?environment=staging', '?environment=staging&status=FAILED', '?environment=production&status=FAILED']) {
    const list = okay(await call('AUD', 'GET', `${O}${qs}`));
    assert.equal((await file('AUD', `${O}/export${qs}${qs ? '&' : '?'}format=csv`)).length, list.deployments.total, `ops export ${qs}`);
  }
  assert.equal(okay(await call('AUD', 'GET', `${O}?environment=production&status=FAILED`)).deployments.total, 0, 'a filter with nothing: "no deployment matches", not "no deployments"');
  assert.equal((await call('AUD', 'GET', `${O}/runbooks/no-such-runbook`)).status, 404);
  assert.equal((await call('AUD', 'GET', `${O}/runbooks/Bad_Code!`)).status, 400);
  const from = new Date(Date.now() - 3_600_000).toISOString(); const to = new Date(Date.now() + 3_600_000).toISOString();
  assert.equal((await call('ITADM', 'POST', `${O}/oncall`, { username: 'p53-itadm', level: 'L2', fromAt: to, toAt: from })).status, 400, 'a shift ends after it starts');
  assert.equal((await call('ITADM', 'POST', `${O}/oncall`, { username: 'nobody-here', level: 'L2', fromAt: from, toAt: to })).status, 400, 'someone with no account');
  const shift = okay(await call('ITADM', 'POST', `${O}/oncall`, { username: 'p53-itadm', level: 'L2', fromAt: from, toAt: to }));
  assert.equal(okay(await call('AUD', 'GET', O)).oncall.now.L2, 'p53-itadm');
  assert.equal((await call('AUD', 'POST', `${O}/oncall/${shift.id}/cancel`, {})).status, 403);
  okay(await call('ITADM', 'POST', `${O}/oncall/${shift.id}/cancel`, {}));

  // ---- documentation: a one-character search is refused; package-wide counts are not a field user's; checked decisions
  assert.equal((await call('ITADM', 'GET', `${M}?q=x`)).status, 400, 'a one-character search (it took the whole page down)');
  const noPkg = okay(await call('SE', 'GET', M));
  assert.equal(noPkg.package, null); assert.equal(noPkg.total, 0);
  okay(await call('ITADM', 'POST', `${M}/packages`, { only: ['role.SE.en', 'role.PM.en', 'exercises.sandbox.en', 'guide.security.en'] }));
  // the package is generated in the background (the job runner): queued, then ready
  assert.equal(okay(await call('ITADM', 'GET', M)).running.status, 'QUEUED', 'the page shows the queued package and follows its progress');
  await runtimeOf(api.db).jobs.drain();
  const all = okay(await call('ITADM', 'GET', M));
  assert.ok(all.package, `the package is ready: ${JSON.stringify(all.running)}`);
  assert.equal(all.counts.total, 4); assert.equal(all.total, 4);
  const field = okay(await call('SE', 'GET', M));
  assert.ok(field.total < field.counts.total, 'the package-wide counts include manuals the field user does not read');
  assert.deepEqual(field.rows.map((m) => m.code).sort(), ['exercises.sandbox.en', 'role.SE.en']);
  for (const qs of ['', '?q=Site', '?kind=ROLE']) {
    const list = okay(await call('SE', 'GET', `${M}${qs}`));
    assert.equal((await file('SE', `${M}/export${qs}${qs ? '&' : '?'}format=csv`)).length, list.total, `library export ${qs}`);
  }
  okay(await call('ITADM', 'POST', `${M}/submissions`, { reason: 'Manuals of the build for approval' }));
  const exercises = okay(await call('ITADM', 'GET', M)).rows.find((m) => m.code === 'exercises.sandbox.en');
  const silent = okay(await call(exercises.owner, 'POST', `${M}/decisions`, { ids: [exercises.id], action: 'reject' }));
  assert.equal(silent.decided, 0, 'a rejection without a comment decides nothing');
  assert.match(silent.results[0].error, /comment/i, 'and says why for the manual');
  const notMine = okay(await call('SE', 'POST', `${M}/decisions`, { ids: [exercises.id], action: 'approve' }));
  assert.equal(notMine.decided, 0); assert.equal(notMine.results[0].ok, false, 'a manual not waiting for the person is reported, not decided');
  assert.equal(okay(await call(exercises.owner, 'POST', `${M}/decisions`, { ids: [exercises.id], action: 'reject', comment: 'The steps are out of order' })).decided, 1);
});
