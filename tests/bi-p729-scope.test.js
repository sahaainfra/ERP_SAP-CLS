import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import '../src/server/modules/registry.js';
import { todayIST } from '../src/shared/dates.js';
import { setupCompany, startApi } from './helpers.js';

// P729–P730 (briefs: visible results match the server's filters, counts, page bounds and export scope; reconcile figures to the source by
// project and as-of month; missing data is not zero; idempotent scheduling and scoped recipients; valid submit, untouched draft, negative
// validation, conflict or duplicate, restricted role): what the two pages now say rests on the server, which this round does not change.
// Governed reports: each role sees the datasets of its source permissions; a run adds up to the source bills of its scope (a cancelled bill
// left out, a project without bills absent, not zero), pages through its total, reads a captured month like the live data and refuses a month
// without a snapshot; a run needs a measure; only a certified dataset runs; a saved report runs for whom it is shared with and nobody else;
// a schedule names a role code and replays its idempotency key; certification is maker-checker. The builder: who may open it, its preview
// and export hold the same projects, a duplicate name and a stale version are 409, a shared report needs its roles.
const B = '/api/v1/bi';
const G = `${B}/governed`;
let seq = 0;
const key = (k) => ({ 'content-type': 'application/json', 'idempotency-key': k ?? `p729-${Date.now().toString(36)}-${(seq += 1)}` });
const as = (roles, user) => ({ roles, user, company: '1' });
const R = Object.fromEntries(['DIR', 'CFO', 'PD', 'PM', 'PCMGR', 'QS', 'QCE', 'ACCMGR', 'AUD', 'SE', 'X-CLI', 'SYSADM'].map((r) => [r, as(r, `p29-${r.toLowerCase()}`)]));
const OPS = as('SYSADM,QS', 'p29-ops');
const opened = [];
after(async () => { for (const a of opened) await a.close(); });

test('P729–P730: governed reports reconcile to their source, page, read history and keep their scope; the builder previews, exports and saves as the server checks; access is unchanged', async () => {
  const api = await startApi(); opened.push(api); await setupCompany(api); const { db } = api;
  for (const who of [...Object.values(R), OPS]) db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(who.user, who.user, JSON.stringify(who.roles.split(',')), `${who.user}@example.com`);
  const flag = db.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, 1, 'P729 fixture', 0, 1)");
  for (const code of ['ff.bi.p2701', 'ff.bi.p2702', 'ff.bi.pack62', 'ff.bill.p2203', 'ff.bill.p2205', 'ff.qa.p1806']) flag.run(code);
  db.exec("INSERT INTO hr_gates (company_id, code, name, status, catalogue_version, passed_at) VALUES (1,'G1','Platform','PASSED','test',CURRENT_TIMESTAMP),(1,'G2','Workforce','PASSED','test',CURRENT_TIMESTAMP)");
  const P = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (1, 'P29-P', 'Highway', 'ROAD', 'ACTIVE')").run().lastInsertRowid);
  const Q = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (1, 'P29-Q', 'Depot', 'BUILDING', 'ACTIVE')").run().lastInsertRowid);
  for (const pid of [P, Q]) db.prepare("INSERT INTO proj_projects (company_id, project_id, pm_user, contract_value, start_date, scheduled_completion, created_by) VALUES (1, ?, 'p29-pm', 100000000, '2026-01-01', '2027-12-31', 'test')").run(pid);
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    const bill = db.prepare(`INSERT INTO bill_client_bills (company_id, doc_no, bill_no, org_project_id, contract_id, seq_no, period_from, period_to, gross_paise, gst_paise, deductions_paise, net_paise, status, client_state)
      VALUES (1, ?, ?, ?, 901, ?, ?, ?, ?, 0, ?, ?, ?, 'SENT')`);
    bill.run('P29-CB1', 'P29-CB1', P, 1, '2026-10-01', '2026-10-31', 100_000_000, 10_000_000, 90_000_000, 'APPROVED');
    bill.run('P29-CB2', 'P29-CB2', P, 2, '2026-11-01', '2026-11-30', 50_000_000, 5_000_000, 45_000_000, 'SUBMITTED');
    bill.run('P29-CB3', 'P29-CB3', P, 3, '2026-11-01', '2026-11-30', 7_000_000, 0, 7_000_000, 'CANCELLED');
  } finally { db.exec('PRAGMA foreign_keys = ON'); }
  const call = (who, method, path, body, k) => api.call(method, path, { ...who, headers: key(k), body });
  const okay = (res, status = 200) => { assert.equal(res.status, status, JSON.stringify(res.json)); return res.json.data; };
  const fields = (res) => (res.json.error?.details ?? []).map((d) => d.field);

  // ---- P729: the datasets of each role (its source permissions; the certifier sees all), and who is refused
  const codes = async (who) => okay(await call(who, 'GET', `${G}/datasets`)).map((d) => d.code).sort();
  assert.deepEqual(await codes(R.PM), ['client-billing', 'snags', 'subcontract-billing']);
  assert.deepEqual(await codes(R.QCE), ['snags'], 'the quality engineer sees the snags only');
  assert.ok(okay(await call(R.CFO, 'GET', `${G}/datasets`)).every((d) => d.canCertify), 'the CFO certifies');
  for (const r of ['X-CLI', 'SYSADM']) assert.equal((await call(R[r], 'GET', `${G}/datasets`)).status, 403, r);

  // certification: checked as the page checks it, one request at a time, not decided by its requester
  const short = await call(R.PCMGR, 'POST', `${G}/datasets/client-billing/certification`, { certify: true, reason: 'ok' });
  assert.equal(short.status, 400); assert.deepEqual(fields(short), ['reason']);
  assert.equal((await call(R.PM, 'POST', `${G}/query`, { dataset: 'client-billing', measures: ['gross'] })).status, 409, 'not certified: it does not run');
  const asked = okay(await call(R.PCMGR, 'POST', `${G}/datasets/client-billing/certification`, { certify: true, reason: 'Reviewed definition and sources' }), 201);
  assert.equal((await call(R.CFO, 'POST', `${G}/datasets/client-billing/certification`, { certify: true, reason: 'Reviewed again today' })).status, 409, 'a second request is refused');
  assert.equal((await call(R.PCMGR, 'POST', `${G}/certification-requests/${asked.id}/decision`, { action: 'approve' })).status, 403, 'the requester does not decide');
  assert.equal((await call(R.CFO, 'POST', `${G}/certification-requests/${asked.id}/decision`, { action: 'approve', version: 99 })).status, 409, 'a stale version');
  okay(await call(R.CFO, 'POST', `${G}/certification-requests/${asked.id}/decision`, { action: 'approve', comment: 'ok' }));

  // a run adds up to the source bills of the scope: the cancelled bill left out, the project without bills absent (no data, not zero)
  const byProject = { dataset: 'client-billing', dimensions: ['project'], measures: ['bills', 'gross', 'net'] };
  const live = okay(await call(R.PM, 'POST', `${G}/query`, byProject));
  const src = db.prepare("SELECT COUNT(*) AS bills, SUM(gross_paise) AS gross, SUM(net_paise) AS net FROM bill_client_bills WHERE company_id = 1 AND org_project_id = ? AND status <> 'CANCELLED' AND deleted_at IS NULL").get(P);
  assert.deepEqual(live.rows, [{ project: 'P29-P', bills: src.bills, gross: src.gross, net: src.net }], JSON.stringify(live.rows));
  assert.equal(live.total, 1); assert.ok(!live.rows.some((r) => r.project === 'P29-Q'), 'a project without bills is no row');
  assert.deepEqual(live.columns.map((c) => [c.key, c.kind, c.unit ?? null]), [['project', 'dimension', null], ['bills', 'measure', 'count'], ['gross', 'measure', 'paise'], ['net', 'measure', 'paise']]);
  const byMonth = okay(await call(R.PM, 'POST', `${G}/query`, { dataset: 'client-billing', dimensions: ['month'], measures: ['gross'], pageSize: 1 }));
  assert.deepEqual([byMonth.total, byMonth.rows.length, byMonth.page], [2, 1, 1], 'a page of one row of two');
  const second = okay(await call(R.PM, 'POST', `${G}/query`, { dataset: 'client-billing', dimensions: ['month'], measures: ['gross'], pageSize: 1, page: 2 }));
  assert.equal(byMonth.rows[0].gross + second.rows[0].gross, src.gross, 'the pages add up to the source');
  const none = await call(R.PM, 'POST', `${G}/query`, { dataset: 'client-billing', dimensions: ['project'], measures: [] });
  assert.equal(none.status, 400, 'a run needs a measure'); assert.ok(fields(none).includes('measures'), JSON.stringify(none.json));
  assert.equal((await call(R.PM, 'POST', `${G}/query`, { dataset: 'subcontract-billing', measures: ['gross'] })).status, 409, 'an uncertified dataset does not run');

  // history: this month's snapshot reads like the live data; a month without one is 404 (no data, not zero)
  const snap = okay(await call(OPS, 'POST', `${G}/datasets/client-billing/snapshots`, {}));
  assert.equal(snap.captured, true);
  const month = todayIST().slice(0, 7); assert.equal(snap.period, month);
  const then = okay(await call(R.PM, 'POST', `${G}/query`, { ...byProject, asOf: month }));
  assert.deepEqual(then.rows, live.rows, 'the snapshot holds the live figures'); assert.equal(then.asOf, month); assert.ok(then.capturedAt);
  const missing = await call(R.PM, 'POST', `${G}/query`, { ...byProject, asOf: '2020-01' });
  assert.equal(missing.status, 404); assert.match(missing.json.error.message, /No snapshot/);

  // saved reports: a name is needed; the report runs for its owner and the role it is shared with, and is not found for anyone else
  const definition = { dimensions: ['project'], measures: ['gross', 'net'], filters: {} };
  assert.equal((await call(R.PM, 'POST', `${G}/reports`, { name: '', dataset: 'client-billing', definition })).status, 400, 'a report needs a name');
  const saved = okay(await call(R.PM, 'POST', `${G}/reports`, { name: 'Billing by project', dataset: 'client-billing', definition, roles: ['QS'] }), 201);
  const ran = okay(await call(R.QS, 'POST', `${G}/reports/${saved.id}/run`, {}));
  assert.equal(ran.report.name, 'Billing by project'); assert.equal(ran.report.mine, false);
  assert.deepEqual(ran.rows, [{ project: 'P29-P', gross: src.gross, net: src.net }], 'the shared report runs in the reader\'s own scope');
  assert.equal((await call(R.ACCMGR, 'POST', `${G}/reports/${saved.id}/run`, {})).status, 404, 'not shared with the accounts manager');
  assert.equal((await call(R.QS, 'DELETE', `${G}/reports/${saved.id}?version=${saved.version}`)).status, 404, 'only the owner deletes');

  // schedules: a role code, shared first; the idempotency key replays the same schedule; a stale version is 409
  const bad = await call(R.PM, 'POST', `${G}/schedules`, { reportId: saved.id, frequency: 'DAILY', channel: 'EMAIL', target: 'ROLE', role: 'qs' });
  assert.equal(bad.status, 400);
  const notShared = await call(R.PM, 'POST', `${G}/schedules`, { reportId: saved.id, frequency: 'DAILY', channel: 'EMAIL', target: 'ROLE', role: 'ACCMGR' });
  assert.equal(notShared.status, 400); assert.deepEqual(fields(notShared), ['role']);
  const once = 'p729-schedule-once';
  const s1 = okay(await call(R.PM, 'POST', `${G}/schedules`, { reportId: saved.id, frequency: 'WEEKLY', channel: 'EMAIL' }, once), 201);
  const s2 = okay(await call(R.PM, 'POST', `${G}/schedules`, { reportId: saved.id, frequency: 'WEEKLY', channel: 'EMAIL' }, once), 201);
  assert.equal(s2.id, s1.id, 'a replayed request makes no second schedule');
  assert.equal(okay(await call(R.PM, 'GET', `${G}/schedules`)).length, 1); assert.ok(s1.nextRunAt);
  assert.equal((await call(R.PM, 'PUT', `${G}/schedules/${s1.id}`, { status: 'PAUSED', version: 9 })).status, 409);
  assert.equal(okay(await call(R.PM, 'PUT', `${G}/schedules/${s1.id}`, { status: 'PAUSED', version: s1.version })).status, 'PAUSED');
  assert.equal(okay(await call(R.QS, 'GET', `${G}/schedules`)).length, 0, 'a schedule is its owner\'s');

  // ---- P730: who opens the builder; its preview and export hold the same projects; save as the server checks
  okay(await call(R.PD, 'GET', `${B}/datasets/project-status`));
  for (const r of ['CFO', 'AUD', 'QS', 'SE', 'X-CLI']) assert.equal((await call(R[r], 'GET', `${B}/datasets/project-status`)).status, 403, r);
  const preview = okay(await call(R.PD, 'POST', `${B}/datasets/project-status/preview`, { fields: ['code', 'name', 'stateLabel'], groupBy: 'state' }));
  assert.equal(preview.meta.total, 2); assert.deepEqual(Object.keys(preview.data[0]), ['code', 'name', 'stateLabel']);
  assert.equal(preview.summary.rows.reduce((a, r) => a + r.count, 0), preview.meta.total, 'the project count adds up to the projects');
  assert.equal(okay(await call(R.PD, 'POST', `${B}/datasets/project-status/preview`, { fields: ['code'], 'filter[state]': 'CLOSED' })).meta.total, 0, 'a state with no project is empty');
  const noFields = await call(R.PD, 'POST', `${B}/datasets/project-status/preview`, { fields: [] });
  assert.equal(noFields.status, 400); assert.deepEqual(fields(noFields), ['fields']);
  const exp = await api.raw('GET', `${B}/datasets/project-status/export?format=csv&fields=code,name`, { ...R.PD, headers: key() });
  assert.equal(exp.status, 200); assert.equal(Number(exp.headers.get('x-export-rows')), preview.meta.total, 'the export holds the previewed projects');
  const body = { name: 'Projects in setup', fields: ['code', 'name'], state: 'SETUP', groupBy: '', shared: false, roles: [] };
  const made = okay(await call(R.PD, 'POST', `${B}/custom-reports`, body), 201);
  const twice = await call(R.PD, 'POST', `${B}/custom-reports`, body);
  assert.equal(twice.status, 409, 'a name already used'); assert.match(twice.json.error.message, /already have/);
  assert.equal((await call(R.PD, 'POST', `${B}/custom-reports`, { ...body, name: '' })).status, 400, 'a report needs a name');
  assert.equal((await call(R.PD, 'POST', `${B}/custom-reports`, { ...body, name: 'Shared', shared: true, roles: [] })).status, 400, 'a shared report names its roles');
  okay(await call(R.PD, 'PUT', `${B}/custom-reports/${made.id}`, { ...body, name: 'Projects in setup (v2)', version: made.version }));
  assert.equal((await call(R.PD, 'PUT', `${B}/custom-reports/${made.id}`, { ...body, version: made.version })).status, 409, 'a stale version');
  assert.equal((await call(R.PM, 'PUT', `${B}/custom-reports/${made.id}`, { ...body, version: made.version + 1 })).status, 404, 'only the owner changes it');
  assert.equal((await call(R.PD, 'DELETE', `${B}/custom-reports/${made.id}?version=${made.version}`)).status, 409, 'a stale delete');
});
