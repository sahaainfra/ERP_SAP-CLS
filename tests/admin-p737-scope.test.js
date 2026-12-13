import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import '../src/server/modules/registry.js';
import { setupCompany, startApi } from './helpers.js';

// P737–P740 (briefs: scope-safe retrieval and export, privileged approval of keys and configuration, retry and de-duplication, no-data versus
// zero, conflicting version, restricted role): what the four pages now say rests on the server, which this round does not change. Access to
// each route is unchanged; the assistant offers nothing to a role no feature is live for; a change waits for its checker, a second request for
// the same key is refused, a stale decision is 409 and a return needs a comment; the emergency controls need a reason and a holder of the
// right; a status with no sync runs is an empty list and its export holds the same runs; a client needs a scope; the reviewer cannot make
// keys; a period with no API call is zero calls.
const V = '/api/v1';
let seq = 0;
const key = () => ({ 'content-type': 'application/json', 'idempotency-key': `p737-${Date.now().toString(36)}-${(seq += 1)}` });
const ROLES = ['SYSADM', 'ITADM', 'DIR', 'CFO', 'AUD', 'ACCMGR', 'HRMGR', 'FINEX', 'PLANTMGR', 'SE', 'PM', 'X-CLI'];
const R = Object.fromEntries(ROLES.map((r) => [r, { roles: r, user: `p37-${r.toLowerCase()}`, company: '1' }]));
const opened = [];
after(async () => { for (const a of opened) await a.close(); });

test('P737–P740: access unchanged, nothing live, maker-checker, stale and duplicate requests, emergency reasons, run scope and export, keys', async () => {
  const api = await startApi(); opened.push(api); await setupCompany(api); const { db } = api;
  for (const who of Object.values(R)) db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(who.user, who.user, JSON.stringify([who.roles]), `${who.user}@example.com`);
  const flag = db.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, 1, 'P737 fixture', 0, 1)");
  for (const code of ['ff.ai.p2801', 'ff.ai.p2802', 'ff.admin.p2901', 'ff.admin.p2902', 'ff.admin.p2903', 'ff.plant.p1707']) flag.run(code);
  db.exec("INSERT INTO hr_gates (company_id, code, name, status, catalogue_version, passed_at) VALUES (1,'G1','Platform','PASSED','test',CURRENT_TIMESTAMP),(1,'G2','Workforce','PASSED','test',CURRENT_TIMESTAMP)");
  const call = (who, method, path, body) => api.call(method, path, { ...who, headers: key(), body });
  const okay = (res, status = 200) => { assert.ok(res.status === status || (status === 200 && res.status === 201), `${res.status} ${JSON.stringify(res.json)}`); return res.json.data; };
  const refusedWith = async (who, method, path, body, codes, what) => { const r = await call(who, method, path, body); assert.ok(codes.includes(r.status), `${what}: ${r.status} ${JSON.stringify(r.json)}`); return r; };

  // ---- access to each route is unchanged (the page's first request)
  for (const r of ROLES) okay(await call(R[r], 'GET', `${V}/ai/assistant/me`));
  for (const r of ['SYSADM', 'ITADM', 'DIR', 'CFO', 'AUD']) okay(await call(R[r], 'GET', `${V}/admin/dashboard`));
  for (const r of ['PM', 'FINEX', 'X-CLI']) assert.equal((await call(R[r], 'GET', `${V}/admin/dashboard`)).status, 403, `control ${r}`);
  for (const r of ['ITADM', 'CFO', 'ACCMGR', 'HRMGR', 'AUD', 'FINEX', 'PLANTMGR']) okay(await call(R[r], 'GET', `${V}/admin/connectors`));
  for (const r of ['SYSADM', 'PM']) assert.equal((await call(R[r], 'GET', `${V}/admin/connectors`)).status, 403, `connectors ${r}`);
  for (const r of ['SYSADM', 'ITADM', 'DIR', 'AUD']) okay(await call(R[r], 'GET', `${V}/admin/api/clients`));
  for (const r of ['CFO', 'PM']) assert.equal((await call(R[r], 'GET', `${V}/admin/api/clients`)).status, 403, `api ${r}`);

  // ---- P737: with no feature live for a role, the panel offers nothing (the page says so; it is not an error)
  const me = okay(await call(R.PM, 'GET', `${V}/ai/assistant/me`));
  assert.equal(me.ask, false); assert.equal(me.draft, false); assert.deepEqual(me.copilots, []); assert.equal(me.killSwitch, false);
  await refusedWith(R.PM, 'POST', `${V}/ai/assistant/ask`, { question: 'What is the status?' }, [403, 404, 422], 'a question with no live feature');

  // ---- P738: the maker raises, nothing applies, the checker decides; a return needs a comment; stale and duplicate requests are refused
  const areas = okay(await call(R.SYSADM, 'GET', `${V}/admin/areas`));
  const before = areas.FEATURE_FLAG.find((x) => x.key === 'ff.ai.p2801').value;
  const raised = okay(await call(R.SYSADM, 'POST', `${V}/admin/changes`, { area: 'FEATURE_FLAG', key: 'ff.ai.p2801', value: !before, reason: 'Pilot the AI gateway' }), 201);
  await refusedWith(R.SYSADM, 'POST', `${V}/admin/changes`, { area: 'FEATURE_FLAG', key: 'ff.ai.p2801', value: !before, reason: 'Pilot the AI gateway' }, [409], 'a second request for a waiting key');
  await refusedWith(R.SYSADM, 'POST', `${V}/admin/changes`, { area: 'FEATURE_FLAG', key: 'ff.ai.p2801', value: !before, reason: 'No' }, [400, 422], 'a reason under 5 characters');
  await refusedWith(R.ITADM, 'POST', `${V}/admin/changes`, { area: 'FEATURE_FLAG', key: 'ff.ai.p2801', value: !before, reason: 'Pilot the AI gateway' }, [403], 'the checker cannot raise');
  assert.equal(okay(await call(R.SYSADM, 'GET', `${V}/admin/areas`)).FEATURE_FLAG.find((x) => x.key === 'ff.ai.p2801').value, before, 'nothing applies until approved');
  const waiting = okay(await call(R.ITADM, 'GET', `${V}/admin/changes?status=SUBMITTED`)).rows;
  const row = waiting.find((x) => x.id === raised.id); assert.ok(row?.canDecide, 'the checker may decide');
  assert.equal(okay(await call(R.SYSADM, 'GET', `${V}/admin/changes?status=SUBMITTED`)).rows.find((x) => x.id === raised.id)?.canDecide, false, 'the maker may not decide their own');
  const dash = okay(await call(R.ITADM, 'GET', `${V}/admin/dashboard`));
  assert.equal(new Set(dash.metrics.map((m) => m.key)).size, dash.metrics.length, 'one figure per key (one table row each)');
  assert.ok(dash.metrics.find((m) => m.key === 'approvals').value >= waiting.length, 'the approvals figure counts at least the waiting changes');
  await refusedWith(R.ITADM, 'POST', `${V}/admin/changes/${raised.id}/act`, { action: 'return', version: row.version }, [400, 422], 'a return without a comment');
  await refusedWith(R.ITADM, 'POST', `${V}/admin/changes/${raised.id}/act`, { action: 'approve', version: row.version + 1 }, [409], 'a stale approval');
  okay(await call(R.ITADM, 'POST', `${V}/admin/changes/${raised.id}/act`, { action: 'approve', version: row.version }));
  assert.equal(okay(await call(R.SYSADM, 'GET', `${V}/admin/areas`)).FEATURE_FLAG.find((x) => x.key === 'ff.ai.p2801').value, !before, 'applied once approved');
  assert.deepEqual(okay(await call(R.ITADM, 'GET', `${V}/admin/changes?status=RETURNED`)).rows, [], 'no returned request: an empty list');
  // emergency controls: a reason, and only a holder of the right
  await refusedWith(R.ITADM, 'POST', `${V}/admin/emergency/read-only`, { on: true, reason: 'No' }, [400, 422], 'read-only without a reason');
  await refusedWith(R.AUD, 'POST', `${V}/admin/emergency/read-only`, { on: true, reason: 'Drill of the runbook' }, [403], 'the auditor may not');
  assert.equal(okay(await call(R.AUD, 'GET', `${V}/admin/emergency`)).canExecute, false);
  assert.equal(okay(await call(R.ITADM, 'GET', `${V}/admin/emergency`)).canExecute, true);

  // ---- P739: a status with no runs is an empty list (zero, not missing); the export holds the listed runs; a bad status is refused
  const runs = okay(await call(R.AUD, 'GET', `${V}/admin/connectors/runs`));
  assert.equal(runs.rows.length, runs.total);
  const none = okay(await call(R.AUD, 'GET', `${V}/admin/connectors/runs?status=RUNNING`));
  assert.equal(none.total, 0); assert.deepEqual(none.rows, []);
  const csv = await api.raw('GET', `${V}/admin/connectors/runs/export?format=csv&status=RUNNING`, R.AUD);
  assert.equal(csv.status, 200);
  assert.equal(csv.buffer.toString('utf8').split(/\r?\n/).filter((l) => /bank\.|biometric|telematics|ACCOUNTING_EXPORT/.test(l)).length, 0, 'the export holds the same (no) runs');
  assert.equal((await call(R.AUD, 'GET', `${V}/admin/connectors/runs?status=LOST`)).status, 400);
  // a mapping: proposed by IT only, decided by its data owner, refused with a comment
  await refusedWith(R.ACCMGR, 'POST', `${V}/admin/connectors/mappings`, { connector: 'ACCOUNTING_EXPORT', entity: 'gl_account', internal: '1201', external: 'SBI', reason: 'Tally ledger' }, [403], 'the data owner cannot propose');
  await refusedWith(R.ITADM, 'POST', `${V}/admin/connectors/mappings`, { connector: 'ACCOUNTING_EXPORT', entity: 'gl_account', internal: '1201', external: 'SBI', reason: 'No' }, [400, 422], 'a reason under 5 characters');
  const map = okay(await call(R.ITADM, 'POST', `${V}/admin/connectors/mappings`, { connector: 'ACCOUNTING_EXPORT', entity: 'gl_account', internal: '1201', external: 'SBI Current A/c', reason: 'Tally ledger of the SBI account' }), 201);
  assert.equal(map.approver, 'ACCMGR');
  const maps = okay(await call(R.ACCMGR, 'GET', `${V}/admin/connectors/mappings`)).rows;
  assert.equal(maps.find((m) => m.id === map.id)?.canApprove, true);
  assert.notEqual(okay(await call(R.ITADM, 'GET', `${V}/admin/connectors/mappings`)).rows.find((m) => m.id === map.id)?.canApprove, true, 'the proposer does not approve');
  await refusedWith(R.ACCMGR, 'POST', `${V}/admin/connectors/mappings/requests/${map.requestId}/act`, { action: 'reject' }, [400, 422], 'a refusal without a comment');
  okay(await call(R.ACCMGR, 'POST', `${V}/admin/connectors/mappings/requests/${map.requestId}/act`, { action: 'approve' }));
  assert.equal(okay(await call(R.ACCMGR, 'GET', `${V}/admin/connectors/mappings`)).rows.find((m) => m.id === map.id).status, 'ACTIVE');

  // ---- P740: a client needs a scope; the reviewer cannot make keys; a write client waits for the director; a period with no call is zero
  await refusedWith(R.ITADM, 'POST', `${V}/admin/api/clients`, { name: 'Partner', role: 'PM', scopes: [], tier: 'STANDARD', environment: 'SANDBOX', reason: 'Partner dashboard' }, [400, 422], 'a client without a scope');
  await refusedWith(R.AUD, 'POST', `${V}/admin/api/clients`, { name: 'Partner', role: 'PM', scopes: ['plant:read'], tier: 'STANDARD', environment: 'SANDBOX', reason: 'Partner dashboard' }, [403], 'the reviewer');
  const readC = okay(await call(R.ITADM, 'POST', `${V}/admin/api/clients`, { name: 'Partner dashboard', role: 'PM', scopes: ['plant:read'], tier: 'STANDARD', environment: 'SANDBOX', reason: 'Read machine positions' }), 201);
  assert.match(readC.clientSecret, /^cs_/);
  const listed = okay(await call(R.AUD, 'GET', `${V}/admin/api/clients`)).rows.find((c) => c.id === readC.id);
  assert.equal(listed.status, 'ACTIVE'); assert.equal(listed.clientSecret, undefined, 'the secret is never listed again');
  const writer = okay(await call(R.ITADM, 'POST', `${V}/admin/api/clients`, { name: 'Fleet tracker feed', role: 'PLANTMGR', scopes: ['plant:write'], tier: 'STANDARD', environment: 'SANDBOX', reason: 'Telematics readings' }), 201);
  const pending = okay(await call(R.DIR, 'GET', `${V}/admin/api/clients`)).rows.find((c) => c.id === writer.id);
  assert.equal(pending.status, 'PENDING_APPROVAL'); assert.equal(pending.canApprove, true);
  assert.notEqual(okay(await call(R.ITADM, 'GET', `${V}/admin/api/clients`)).rows.find((c) => c.id === writer.id).canApprove, true, 'the maker does not approve');
  await refusedWith(R.ITADM, 'POST', `${V}/admin/api/clients/${readC.id}/rotate`, { reason: 'No' }, [400, 422], 'a rotation without a reason');
  const log = okay(await call(R.AUD, 'GET', `${V}/admin/api/deliveries`));
  assert.equal(log.total, 0); assert.deepEqual(log.rows, []);
  const usage = okay(await call(R.AUD, 'GET', `${V}/admin/api/usage`));
  assert.equal(usage.total.calls, 0, 'no call: zero calls'); assert.deepEqual(usage.byClient.filter((c) => c.calls > 0), []);
});
