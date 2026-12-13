import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import '../src/server/modules/registry.js';
import { setupCompany, startApi } from './helpers.js';

// P731–P733 (briefs: valid submit, untouched draft, negative validation, conflict or duplicate, restricted role; reconcile figures to their
// source and as-of window, missing data is not zero, idempotent scheduling and scoped recipients; reconcile report totals against controlled
// input and the export, date boundaries, empty results, no cross-scope reporting): what the three pages now say rests on the server, which
// this round does not change.
// Subscriptions: each person sees only their own; a subscription to another person's saved report is refused; a duplicate name and a stale
// version are 409; a create replays its idempotency key; who may open the page is unchanged. Usage: company-wide counts of finished exports and
// of scheduled runs within the period (a run 40 days old counts in 90 days only), only 7/30/90 days, only for the audit permission. AI: the
// usage totals equal the sum of the features; the log's dates bound what it lists and its export; access is unchanged.
const B = '/api/v1/bi';
const A = '/api/v1/ai';
let seq = 0;
const key = (k) => ({ 'content-type': 'application/json', 'idempotency-key': k ?? `p731-${Date.now().toString(36)}-${(seq += 1)}` });
const as = (roles, user) => ({ roles, user, company: '1' });
const R = Object.fromEntries(['DIR', 'PD', 'PM', 'PCMGR', 'AUD', 'SE', 'X-CLI', 'SYSADM', 'ITADM', 'CFO'].map((r) => [r, as(r, `p31-${r.toLowerCase()}`)]));
const DAY = 86_400_000;
const at = (n) => new Date(Date.now() - n * DAY).toISOString();
const opened = [];
after(async () => { for (const a of opened) await a.close(); });

test('P731–P733: subscriptions stay with their owner, usage counts within its period, AI usage and log reconcile; access is unchanged', async () => {
  const api = await startApi(); opened.push(api); await setupCompany(api); const { db } = api;
  for (const who of Object.values(R)) db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(who.user, who.user, JSON.stringify(who.roles.split(',')), `${who.user}@example.com`);
  const flag = db.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, 1, 'P731 fixture', 0, 1)");
  for (const code of ['ff.bi.p2701', 'ff.bi.p2702', 'ff.ai.p2801']) flag.run(code);
  db.exec("INSERT INTO hr_gates (company_id, code, name, status, catalogue_version, passed_at) VALUES (1,'G1','Platform','PASSED','test',CURRENT_TIMESTAMP),(1,'G2','Workforce','PASSED','test',CURRENT_TIMESTAMP)");
  for (const [code, name, state] of [['P31-H', 'Highway', 'SETUP'], ['P31-D', 'Depot', 'EXECUTION']]) {
    const pid = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (1, ?, ?, 'ROAD', 'ACTIVE')").run(code, name).lastInsertRowid);
    db.prepare("INSERT INTO proj_projects (company_id, project_id, pm_user, contract_value, start_date, scheduled_completion, lifecycle_state, created_by) VALUES (1, ?, 'p31-pm', 100000000, '2026-01-01', '2027-12-31', ?, 'test')").run(pid, state);
  }
  const call = (who, method, path, body, k) => api.call(method, path, { ...who, headers: key(k), body });
  const okay = (res, status = 200) => { assert.equal(res.status, status, JSON.stringify(res.json)); return res.json.data; };

  // ---- P731: who may open the page (proj.project.export) is unchanged
  for (const r of ['PD', 'PCMGR', 'DIR']) okay(await call(R[r], 'GET', `${B}/subscriptions`));
  for (const r of ['PM', 'AUD', 'SE', 'X-CLI', 'SYSADM']) assert.equal((await call(R[r], 'GET', `${B}/subscriptions`)).status, 403, r);
  // the report owner's saved report and subscription; a valid create replays its key
  const saved = okay(await call(R.PD, 'POST', `${B}/custom-reports`, { name: 'Projects in setup', fields: ['code', 'name', 'stateLabel'], state: 'SETUP', groupBy: '', shared: false, roles: [] }), 201);
  const body = { name: 'Weekly setup report', savedReportId: saved.id, frequency: 'WEEKLY', format: 'csv', channel: 'IN_APP' };
  const first = okay(await call(R.PD, 'POST', `${B}/subscriptions`, body, 'p731-once'), 201);
  const again = okay(await call(R.PD, 'POST', `${B}/subscriptions`, body, 'p731-once'), 201);
  assert.equal(again.id, first.id, 'the same key makes one subscription');
  assert.ok(first.nextRunAt, 'an active subscription has its next run');
  // negative validation, a duplicate name, a stale version
  assert.equal((await call(R.PD, 'POST', `${B}/subscriptions`, { ...body, name: '  ' })).status, 400, 'a blank name');
  assert.equal((await call(R.PD, 'POST', `${B}/subscriptions`, { ...body, name: 'weekly SETUP report' })).status, 409, 'the name is unique per person, any case');
  const paused = okay(await call(R.PD, 'PATCH', `${B}/subscriptions/${first.id}`, { status: 'PAUSED', version: first.version }));
  assert.equal(paused.nextRunAt, null, 'a paused subscription has no next run');
  const stale = await call(R.PD, 'PATCH', `${B}/subscriptions/${first.id}`, { status: 'ACTIVE', version: first.version });
  assert.equal(stale.status, 409); assert.match(stale.json.error.message, /changed/);
  // the scoped consumer: their own list only, never the owner's saved report or subscription
  const consumer = okay(await call(R.PCMGR, 'GET', `${B}/subscriptions`));
  assert.deepEqual(consumer.subscriptions, []); assert.deepEqual(consumer.savedReports, [], 'another person’s saved report is not offered');
  assert.equal((await call(R.PCMGR, 'POST', `${B}/subscriptions`, { ...body, name: 'Borrowed' })).status, 404, 'a subscription to another person’s saved report is refused');
  assert.equal((await call(R.PCMGR, 'PATCH', `${B}/subscriptions/${first.id}`, { status: 'ACTIVE', version: paused.version })).status, 404, 'another person’s subscription is not found');
  assert.equal((await call(R.PCMGR, 'DELETE', `${B}/subscriptions/${first.id}?version=${paused.version}`)).status, 404);
  const daily = okay(await call(R.PCMGR, 'POST', `${B}/subscriptions`, { name: 'Daily status', frequency: 'DAILY', format: 'xlsx', channel: 'EMAIL' }), 201);
  assert.equal(okay(await call(R.PD, 'GET', `${B}/subscriptions`)).subscriptions.length, 1, 'the owner still sees one');
  // removal: a stale version is refused, then it goes; its name is free again
  assert.equal((await call(R.PCMGR, 'DELETE', `${B}/subscriptions/${daily.id}?version=99`)).status, 409);
  okay(await call(R.PCMGR, 'DELETE', `${B}/subscriptions/${daily.id}?version=${daily.version}`));
  assert.deepEqual(okay(await call(R.PCMGR, 'GET', `${B}/subscriptions`)).subscriptions, []);

  // ---- P732: usage counts within the period, the whole company, for core.audit.view only
  for (const r of ['DIR', 'PD', 'PM', 'SYSADM']) assert.equal((await call(R[r], 'GET', `${B}/usage`)).status, 403, r);
  const empty = okay(await call(R.AUD, 'GET', `${B}/usage?days=7`));
  assert.deepEqual([empty.exports, empty.scheduledRuns], [[], []], 'no exports and no runs: no data, not rows of zero');
  for (const q of ['format=csv', 'format=csv', 'format=xlsx']) assert.equal((await api.raw('GET', `${B}/reports/project-status/export?${q}`, { ...R.PD, headers: key() })).status, 200);
  const run = db.prepare("INSERT INTO rpt_runs (company_id, subscription_id, subscription_version, report_name, channel, scheduled_at, status) VALUES (1, ?, 1, 'Weekly setup report', 'IN_APP', ?, ?)");
  run.run(first.id, at(0.1), 'READY'); run.run(first.id, at(0.2), 'FAILED'); run.run(first.id, at(40), 'READY');
  const count = (rows) => rows.reduce((s, r) => s + r.total, 0);
  const d30 = okay(await call(R.AUD, 'GET', `${B}/usage`));
  assert.equal(d30.days, 30);
  assert.deepEqual(d30.exports.map((x) => [x.report, x.format, x.total]), [['bi.project_status', 'csv', 2], ['bi.project_status', 'xlsx', 1]]);
  assert.equal(count(d30.exports), 3, 'the page’s total of exports');
  assert.deepEqual(d30.scheduledRuns.map((x) => [x.status, x.total]), [['FAILED', 1], ['READY', 1]]);
  const d90 = okay(await call(R.AUD, 'GET', `${B}/usage?days=90`));
  assert.equal(count(d90.scheduledRuns), 3, 'the run 40 days old counts in 90 days only');
  assert.equal((await call(R.AUD, 'GET', `${B}/usage?days=45`)).status, 400, 'only 7, 30 or 90 days');

  // ---- P733: who may open the page (ai.feature.view) is unchanged; usage totals are the sum of the features; the log's dates bound it
  for (const r of ['SYSADM', 'ITADM', 'DIR', 'AUD']) okay(await call(R[r], 'GET', `${A}/features`));
  for (const r of ['PM', 'CFO', 'PD', 'X-CLI']) assert.equal((await call(R[r], 'GET', `${A}/features`)).status, 403, r);
  assert.equal((await call(R.DIR, 'GET', `${A}/logs`)).status, 403, 'the director reads usage, not the log');
  const none = okay(await call(R.AUD, 'GET', `${A}/usage?days=30`));
  assert.deepEqual([none.totals.calls, none.byFeature], [0, []], 'no calls: no rows, not a feature of zero');
  const log = db.prepare(`INSERT INTO ai_logs (company_id, feature_code, user_name, request_ref, tokens_in, tokens_out, cost, outcome, created_at) VALUES (1, 'ai.variance_narrative', ?, ?, ?, ?, ?, ?, ?)`);
  log.run('p31-pm', 'R1', 1000, 200, 1250, 'OK', at(0.1)); log.run('p31-pm', 'R2', 0, 0, 0, 'BLOCKED', at(0.2)); log.run('p31-dir', 'R3', 0, 0, 0, 'ERROR', at(1));
  log.run('p31-sysadm', 'R4', 500, 100, 800, 'OK', at(40));
  const u30 = okay(await call(R.AUD, 'GET', `${A}/usage?days=30`)); const u90 = okay(await call(R.AUD, 'GET', `${A}/usage?days=90`));
  assert.deepEqual([u30.totals.calls, u30.totals.ok, u30.totals.blocked, u30.totals.errors, u30.totals.cost], [3, 1, 1, 1, 12.5]);
  assert.deepEqual([u90.totals.calls, u90.totals.cost], [4, 20.5], 'the call 40 days old counts in 90 days only');
  for (const u of [u30, u90]) {
    assert.equal(u.byFeature.reduce((s, f) => s + f.calls, 0), u.totals.calls, 'the total row is the sum of the features');
    assert.equal(Math.round(u.byFeature.reduce((s, f) => s + f.cost, 0) * 100), Math.round(u.totals.cost * 100));
    assert.equal(u.byFeature.reduce((s, f) => s + f.tokens, 0), u.totals.tokensIn + u.totals.tokensOut);
  }
  const ist = (ms) => new Date(ms + 5.5 * 3600_000).toISOString().slice(0, 10);
  const from = ist(Date.now() - 30 * DAY);
  const listed = okay(await call(R.AUD, 'GET', `${A}/logs?from=${from}&pageSize=50`));
  assert.equal(listed.total, 3, 'the log from the first day of the period has the period’s calls');
  const old = okay(await call(R.AUD, 'GET', `${A}/logs?to=${ist(Date.now() - 39 * DAY)}`));
  assert.deepEqual(old.rows.map((r) => r.requestRef), ['R4'], 'an end date bounds the log');
  assert.equal(okay(await call(R.AUD, 'GET', `${A}/logs?from=${ist(Date.now() + 2 * DAY)}`)).total, 0, 'no call after today: an empty list');
  assert.equal((await call(R.AUD, 'GET', `${A}/logs?from=13-12-2026`)).status, 400, 'a date is YYYY-MM-DD');
  const file = await api.raw('GET', `${A}/logs/export?from=${from}&format=csv`, { ...R.AUD, headers: key() });
  assert.equal(file.status, 200);
  const lines = file.buffer.toString('utf8').trim().split('\n').filter((l) => /\bR[1-4]\b/.test(l));
  assert.equal(lines.length, 3, 'the export holds the same calls as the list');
  assert.equal((await api.raw('GET', `${A}/logs/export?format=csv`, { ...R.DIR, headers: key() })).status, 403, 'the director does not export the log');
});
