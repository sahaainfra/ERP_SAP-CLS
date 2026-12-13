import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import '../src/server/modules/registry.js';
import { setupCompany, startApi } from './helpers.js';
import { enableFlags } from './tst-fixtures.js';

// Part 30.10 (brief P756: report scope, exports equal to the page, gates with reviewer evidence, no data versus zero, denied, no
// accidental role or business change): what Go-Live Readiness now says and offers rests on the server, which this round does not change.
// Access to the route and each role's actions are unchanged. Before anything is generated nothing is tested (no module, no run, no
// decision; the page says so instead of 0 / 0). The page offers a move of a criterion, or the completion of a step, only to the role the
// server lets do it (the owner or the programme manager; anyone else is 403). Met needs its evidence, a waiver its reason, a mandatory
// criterion is never waived, a change on a stale version is 409. A failed script needs its defect (title of 5 or more); sent twice with one
// draft key it raises one defect. A decision needs two attendees and 20 characters of minutes; GO needs every mandatory criterion met; one
// decision waits at a time. A returned decision needs a reason (the page sent a fixed one). Each export holds the rows the page shows.
const opened = [];
after(async () => { for (const c of opened) await c(); });
let n = 0;
const key = () => ({ 'idempotency-key': `p756-${Date.now().toString(36)}-${(n += 1)}` });
const G = '/api/v1/tst/golive';
const who = (roles, user) => ({ roles, user: user ?? `p56-${roles.toLowerCase()}` });
const csvRows = (buf) => { const lines = Buffer.from(buf).toString('utf8').replace(/^\uFEFF/, '').split('\r\n'); const end = lines.indexOf(''); return lines.slice(1, end < 0 ? undefined : end); };
const VIEW = ['SYSADM', 'ITADM', 'DIR', 'CFO', 'HRMGR', 'PCMGR', 'PM', 'AUD'];

test('FR-01 FR-02 FR-03 FR-04 BR-01 P756: access unchanged, nothing tested, owner-only moves and steps, checked defect and decision, exports equal to the page', async () => {
  const storagePath = mkdtempSync(join(tmpdir(), 'p756-'));
  const api = await startApi({}, { storagePath }); opened.push(async () => { await api.close(); rmSync(storagePath, { recursive: true, force: true }); });
  await setupCompany(api); enableFlags(api.db, 1, ['ff.qa.p3010', 'ff.admin.p2906']);
  for (const r of [...VIEW, 'SE', 'X-CLI']) api.db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(`p56-${r.toLowerCase()}`, r, JSON.stringify([r]), `p56-${r.toLowerCase()}@example.com`);
  api.db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run('p56-pcmgr2', 'PCMGR 2', JSON.stringify(['PCMGR']), 'p56-pcmgr2@example.com');
  const call = (r, method, path, body, headers = key(), user = null) => api.call(method, `${G}${path}`, { ...who(r, user), headers, body });
  const okay = (res) => { assert.ok(res.status < 300, `${res.status} ${JSON.stringify(res.json)}`); return res.json.data; };
  const file = async (r, path) => { const x = await api.raw('GET', `${G}${path}`, { ...who(r) }); assert.equal(x.status, 200, path); return csvRows(x.buffer); };

  // ---- access to the route and each role's actions are unchanged; nothing generated, run or decided is "not tested"
  for (const r of VIEW) okay(await call(r, 'GET', ''));
  for (const r of ['SE', 'X-CLI']) assert.equal((await call(r, 'GET', '')).status, 403, r);
  const can = async (r) => okay(await call(r, 'GET', '')).can;
  assert.deepEqual(await can('PCMGR'), { manage: true, execute: true, triage: true, export: true });
  assert.deepEqual(await can('ITADM'), { manage: false, execute: true, triage: true, export: true });
  assert.deepEqual(await can('AUD'), { manage: false, execute: true, triage: false, export: true });
  assert.deepEqual(await can('PM'), { manage: false, execute: true, triage: true, export: false });
  let o = okay(await call('AUD', 'GET', ''));
  assert.equal(o.uat.modules.length, 0); assert.ok(!o.cutover.current); assert.equal(o.decision, null); assert.equal(o.hypercare, null);
  assert.equal(o.checklist.ready, false);
  assert.equal((await call('AUD', 'GET', '/export?kind=uat&format=csv')).status, 200);
  assert.equal((await file('AUD', '/export?kind=uat&format=csv')).length, 0, 'no module: the UAT export is empty, not zeros');
  assert.equal((await call('PM', 'GET', '/export?kind=checklist&format=csv')).status, 403, 'no export key');

  // ---- the board: a manual criterion is moved by its owner or the programme manager only, with evidence; a waiver needs its reason
  const item = (c) => o.checklist.items.find((i) => i.criterion === c);
  const comm = item('COMMUNICATION'); const support = item('SUPPORT_MODEL');
  assert.equal(comm.ownerRole, 'PCMGR'); assert.equal(comm.mandatory, false);
  for (const r of ['AUD', 'ITADM', 'CFO']) assert.equal((await call(r, 'POST', `/checklist/${comm.id}`, { status: 'MET', evidence: ['docs/plan.md'] })).status, 403, `${r} is not the owner`);
  assert.equal((await call('PCMGR', 'POST', `/checklist/${comm.id}`, { status: 'MET' })).status, 400, 'Met needs its evidence');
  assert.equal((await call('PCMGR', 'POST', `/checklist/${comm.id}`, { status: 'WAIVED', note: 'too short' })).status, 400, 'a waiver needs 10 characters');
  assert.equal((await call('PCMGR', 'POST', `/checklist/${support.id}`, { status: 'WAIVED', note: 'Not needed for this release.' })).status, 422, 'a mandatory criterion is never waived');
  assert.equal((await call('PCMGR', 'POST', `/checklist/${comm.id}`, { status: 'MET', evidence: ['docs/plan.md'], version: comm.version + 5 })).status, 409, 'a stale version');
  const moved = okay(await call('PCMGR', 'POST', `/checklist/${comm.id}`, { status: 'WAIVED', note: 'Announced by the director in person.', version: comm.version }));
  assert.equal(moved.status, 'WAIVED'); assert.equal(moved.checkedBy, 'p56-pcmgr');

  // ---- UAT: a failed script needs its defect; one draft key raises one defect; the exports hold the page's rows
  okay(await call('PCMGR', 'POST', '/uat/scripts/generate', {}));
  o = okay(await call('PCMGR', 'GET', '?module=site&pageSize=5'));
  const [s1, s2] = o.uat.scripts.rows;
  assert.equal((await call('AUD', 'POST', `/uat/scripts/${s1.id}/run`, { result: 'FAIL' })).status, 400, 'a failure raises a defect');
  assert.equal((await call('AUD', 'POST', `/uat/scripts/${s1.id}/run`, { result: 'FAIL', defect: { title: 'Bad', severity: 'S3' } })).status, 400, 'a defect title of 5 or more');
  const draft = key(); const body = { result: 'FAIL', defect: { title: 'P756 photo not attached on 2G', severity: 'S2' } };
  const first = okay(await call('AUD', 'POST', `/uat/scripts/${s1.id}/run`, body, draft));
  const again = okay(await call('AUD', 'POST', `/uat/scripts/${s1.id}/run`, body, draft));
  assert.equal(again.defect.id, first.defect.id, 'one draft key, one defect');
  assert.equal(api.db.prepare("SELECT COUNT(*) AS n FROM uat_defects WHERE company_id = 1 AND title = 'P756 photo not attached on 2G'").get().n, 1);
  okay(await call('ITADM', 'POST', `/uat/scripts/${s2.id}/run`, { result: 'PASS' }));
  assert.equal((await call('AUD', 'POST', `/uat/defects/${first.defect.id}/triage`, { action: 'triage' })).status, 403, 'the auditor runs scripts, does not triage');
  okay(await call('ITADM', 'POST', `/uat/defects/${first.defect.id}/triage`, { action: 'triage' }));
  o = okay(await call('AUD', 'GET', ''));
  assert.equal((await file('AUD', '/export?kind=uat&format=csv')).length, o.uat.modules.length);
  assert.equal((await file('AUD', '/export?kind=checklist&format=csv')).length, o.checklist.items.length);
  assert.equal(o.uat.openBySeverity.S2, 1);

  // ---- the cut-over: the step waits for its owner; anyone else is refused; what was done is needed (5 or more)
  assert.equal((await call('PCMGR', 'POST', '/cutover/runs', { kind: 'PRODUCTION' })).status, 422, 'production needs an approved GO');
  const dry = okay(await call('PCMGR', 'POST', '/cutover/runs', { kind: 'DRY_RUN' }));
  const run = okay(await call('PCMGR', 'POST', `/cutover/runs/${dry.id}/start`, {}));
  const freeze = run.steps.find((s) => s.code === 'FREEZE_LEGACY');
  assert.equal(freeze.status, 'RUNNING'); assert.equal(freeze.ownerRole, 'ITADM');
  for (const r of ['AUD', 'CFO']) assert.equal((await call(r, 'POST', `/cutover/steps/${freeze.id}/complete`, { result: 'DONE', detail: 'Legacy frozen.' })).status, 403, r);
  assert.equal((await call('ITADM', 'POST', `/cutover/steps/${freeze.id}/complete`, { result: 'FAILED', detail: 'no' })).status, 400, 'what was done, 5 or more');
  okay(await call('ITADM', 'POST', `/cutover/steps/${freeze.id}/complete`, { result: 'DONE', detail: 'Legacy frozen; extracts taken.' }));
  assert.equal((await call('ITADM', 'POST', `/cutover/steps/${freeze.id}/complete`, { result: 'DONE', detail: 'Legacy frozen; extracts taken.' })).status, 409, 'no longer waiting');

  // ---- the decision: two attendees and 20 characters; GO only when ready; one waits at a time; a return needs its reason
  const meeting = { meetingAt: new Date().toISOString(), attendees: ['Programme manager', 'CFO'], recommendation: 'NO_GO', minutes: 'Gates G5 to G7 are not passed; meet again in two weeks.' };
  assert.equal((await call('PCMGR', 'POST', '/decisions', { ...meeting, attendees: ['Programme manager'] })).status, 400, 'two attendees');
  assert.equal((await call('PCMGR', 'POST', '/decisions', { ...meeting, minutes: 'Too short.' })).status, 400, '20 characters of minutes');
  assert.equal((await call('PCMGR', 'POST', '/decisions', { ...meeting, recommendation: 'GO', goLiveAt: new Date(Date.now() + 86_400_000).toISOString() })).status, 422, 'GO needs every mandatory criterion met');
  const dk = key();
  const dec = okay(await call('PCMGR', 'POST', '/decisions', meeting, dk));
  assert.equal(okay(await call('PCMGR', 'POST', '/decisions', meeting, dk)).id, dec.id, 'one draft key, one decision');
  assert.equal((await call('PCMGR', 'POST', '/decisions', meeting)).status, 409, 'one decision waits at a time');
  okay(await call('PCMGR', 'POST', `/requests/${dec.requestId}/act`, { action: 'approve' }, key(), 'p56-pcmgr2'));
  o = okay(await call('CFO', 'GET', ''));
  assert.equal(o.decision.awaitingMe, dec.requestId);
  assert.equal(okay(await call('AUD', 'GET', '')).decision.awaitingMe, null, 'only the step the decision waits for');
  assert.ok((await call('CFO', 'POST', `/requests/${dec.requestId}/act`, { action: 'return' })).status >= 400, 'a return needs its reason');
  const back = okay(await call('CFO', 'POST', `/requests/${dec.requestId}/act`, { action: 'return', comment: 'Add the training figures.' }));
  assert.equal(back.status, 'RETURNED');
  assert.equal(okay(await call('PCMGR', 'GET', '')).decision.status, 'RETURNED');
});
