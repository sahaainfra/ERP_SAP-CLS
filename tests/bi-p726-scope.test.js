import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import '../src/server/modules/registry.js';
import { runtimeOf } from '../src/server/platform/runtime/index.js';
import { todayIST } from '../src/shared/dates.js';
import { setupCompany, startApi } from './helpers.js';

// P726–P728 (briefs: reconcile report totals against controlled input and the export; date boundaries, empty results and no cross-scope
// reporting; valid submit, untouched draft, negative validation, conflict or duplicate, restricted role): what the three pages now say rests on
// the server. The archive holds the person's own reports only, both dates of a range included, and refuses a day not on the calendar as a field;
// the metric catalogue counts the projects in scope, captures them monthly, and checks a certification as the page does (a reason of 5 to 500
// characters, one request at a time, not decided by its requester, a stale version refused); a project metric with no source is no data; the
// report catalogue lists what the role may open, the Project Status report counts the projects of a state, and the catalogue of a company
// without it is not found. The access is the role templates'.
const B = '/api/v1/bi';
let seq = 0;
const key = () => ({ 'content-type': 'application/json', 'idempotency-key': `p726-${Date.now().toString(36)}-${(seq += 1)}` });
const as = (roles, user) => ({ roles, user, company: '1' });
const R = Object.fromEntries(['DIR', 'CFO', 'PD', 'PM', 'PCMGR', 'ITADM', 'AUD', 'SE', 'X-CLI', 'SYSADM'].map((r) => [r, as(r, `p26-${r.toLowerCase()}`)]));
const opened = [];
after(async () => { for (const a of opened) await a.close(); });
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

test('P726–P728: the archive is the person\'s own and keeps its dates; the metric catalogue counts, captures and checks certification; the report catalogue lists and counts; access is unchanged', async () => {
  const api = await startApi(); opened.push(api); await setupCompany(api); const { db } = api;
  for (const who of Object.values(R)) db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(who.user, who.user, JSON.stringify([who.roles]), `${who.user}@example.com`);
  const flag = db.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, 1, 'P726 fixture', 0, 1)");
  for (const code of ['ff.bi.p2701', 'ff.bi.p2702', 'ff.bi.p2703', 'ff.bi.p2705', 'ff.site.p1405']) flag.run(code);
  db.exec("INSERT INTO hr_gates (company_id, code, name, status, catalogue_version, passed_at) VALUES (1,'G1','Platform','PASSED','test',CURRENT_TIMESTAMP),(1,'G2','Workforce','PASSED','test',CURRENT_TIMESTAMP)");
  const today = todayIST(); const yesterday = addDays(today, -1);
  const P = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (1, 'P26-P', 'Highway', 'ROAD', 'ACTIVE')").run().lastInsertRowid);
  const Q = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (1, 'P26-Q', 'Depot', 'BUILDING', 'ACTIVE')").run().lastInsertRowid);
  for (const pid of [P, Q]) db.prepare("INSERT INTO proj_projects (company_id, project_id, pm_user, contract_value, start_date, scheduled_completion, created_by) VALUES (1, ?, 'p26-pm', 100000000, '2026-01-01', '2027-12-31', 'test')").run(pid);
  const lastMonthEnd = addDays(`${today.slice(0, 7)}-01`, -1);
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    const period = Number(db.prepare("INSERT INTO prs_periods (company_id, doc_no, org_project_id, period_type, period_start, period_end, status) VALUES (1, 'P26-PRS', ?, 'MONTH', ?, ?, 'APPROVED')").run(P, `${lastMonthEnd.slice(0, 7)}-01`, lastMonthEnd).lastInsertRowid);
    db.prepare('INSERT INTO prs_evm (company_id, org_project_id, period_id, period_end, spi, cpi) VALUES (1, ?, ?, ?, 8750, 9500)').run(P, period, lastMonthEnd);
  } finally { db.exec('PRAGMA foreign_keys = ON'); }
  const call = (who, method, path, body) => api.call(method, B + path, { ...who, headers: key(), body });
  const okay = (res, status = 200) => { assert.equal(res.status, status, JSON.stringify(res.json)); return res.json.data; };
  const fields = (res) => (res.json.error?.details ?? []).map((d) => d.field);
  const refused = async (who, path) => assert.equal((await call(who, 'GET', path)).status, 403, `${who.roles} ${path}`);
  const { jobs } = runtimeOf(db);
  const drain = async () => { for (let i = 0; i < 20; i += 1) { if (!(await jobs.runNext())) break; } };

  // ---- P726: five days of the director's reports and one of the project manager's
  const days = [0, 1, 2, 3, 4].map((n) => addDays(yesterday, -n));
  const made = {};
  for (const day of days) made[day] = okay(await call(R.DIR, 'GET', `/morning-reports/current?date=${day}`));
  const pm = okay(await call(R.PM, 'GET', `/morning-reports/current?date=${yesterday}`));
  const all = okay(await call(R.DIR, 'GET', '/morning-reports'));
  assert.equal(all.total, days.length, 'the director sees the five reports of theirs');
  assert.ok(all.rows.every((r) => r.id !== pm.id), 'and not the project manager\'s');
  assert.deepEqual(all.rows.map((r) => r.reportDate), [...days].sort().reverse(), 'newest first');
  assert.equal(all.rows.reduce((a, r) => a + r.exceptions, 0), days.reduce((a, d) => a + made[d].exceptions, 0), 'the total row is the reports\' own exceptions');
  const one = okay(await call(R.DIR, 'GET', `/morning-reports?from=${days[2]}&to=${days[2]}`));
  assert.deepEqual([one.total, one.rows[0].reportDate], [1, days[2]], 'a range of one day holds that day');
  const range = okay(await call(R.DIR, 'GET', `/morning-reports?from=${days[3]}&to=${days[1]}`));
  assert.deepEqual(range.rows.map((r) => r.reportDate), [days[1], days[2], days[3]], 'both dates of a range are included');
  assert.equal(okay(await call(R.DIR, 'GET', '/morning-reports?from=2020-01-01&to=2020-01-31')).total, 0);
  assert.equal(okay(await call(R.PM, 'GET', '/morning-reports')).total, 1, 'the project manager sees their one report');
  assert.equal(okay(await call(R.CFO, 'GET', '/morning-reports')).total, 0, 'a recipient with no report sees none, not another\'s');
  const notADay = await call(R.DIR, 'GET', '/morning-reports?from=2026-02-30'); assert.equal(notADay.status, 400); assert.deepEqual(fields(notADay), ['from']);
  for (const r of ['AUD', 'X-CLI', 'SYSADM']) await refused(R[r], '/morning-reports');

  // ---- P727: the count is the projects in scope; the capture records it; a certification is checked as the page checks it
  const cat = okay(await call(R.PD, 'GET', '/metrics'));
  assert.equal(cat.metric.value, 2, 'two projects in scope');
  assert.equal(cat.metric.certified, false); assert.equal(cat.canCertify, false); assert.equal(cat.canCapture, false);
  assert.equal(cat.freshness, 'MISSING'); assert.equal(cat.periods.length, 0);
  okay(await call(R.ITADM, 'POST', '/metrics/snapshots', {}), 202); await drain();
  const captured = okay(await call(R.PD, 'GET', '/metrics'));
  assert.equal(captured.freshness, 'CURRENT'); assert.equal(captured.periods.length, 1); assert.equal(captured.periods[0].value, captured.metric.value, 'the capture holds the count');
  assert.equal((await call(R.PD, 'POST', '/metrics/snapshots', {})).status, 403, 'a reader does not capture');
  const short = await call(R.PCMGR, 'POST', '/metrics/certifications', { certify: true, reason: 'ok' }); assert.equal(short.status, 400); assert.deepEqual(fields(short), ['reason']);
  const before = okay(await call(R.PCMGR, 'GET', '/metrics/certifications')).length;
  assert.equal(before, 0, 'nothing is requested until the form is sent (an untouched draft sends nothing)');
  const req = okay(await call(R.PCMGR, 'POST', '/metrics/certifications', { certify: true, reason: 'Verified with the project register' }), 201);
  assert.equal((await call(R.CFO, 'POST', '/metrics/certifications', { certify: true, reason: 'A second request for the same metric' })).status, 409, 'one request at a time');
  assert.ok((await call(R.PCMGR, 'POST', `/metrics/certifications/${req.id}/act`, { action: 'approve', version: req.version })).status >= 400, 'the requester does not decide');
  assert.equal((await call(R.CFO, 'POST', `/metrics/certifications/${req.id}/act`, { action: 'approve', version: req.version + 3 })).status, 409, 'a stale version');
  okay(await call(R.CFO, 'POST', `/metrics/certifications/${req.id}/act`, { action: 'approve', version: req.version, comment: '' }));
  assert.equal(okay(await call(R.PD, 'GET', '/metrics')).metric.certified, true);
  // a project metric: the source value of P, none for Q (no data, not zero)
  const spiP = okay(await call(R.PD, 'GET', `/metrics/domains/spi?projectId=${P}`));
  assert.equal(spiP.live.value, 0.875);
  const spiQ = okay(await call(R.PD, 'GET', `/metrics/domains/spi?projectId=${Q}`));
  assert.ok(spiQ.live == null || spiQ.live.value == null, `no SPI for Q: ${JSON.stringify(spiQ.live)}`);
  for (const r of ['PM', 'DIR', 'CFO', 'PCMGR', 'ITADM', 'SYSADM']) okay(await call(R[r], 'GET', '/metrics'));
  for (const r of ['AUD', 'X-CLI', 'SE']) await refused(R[r], '/metrics');

  // ---- P728: the catalogue lists what the role may open; the Project Status report counts the projects of a state
  const list = okay(await call(R.PD, 'GET', '/reports'));
  assert.ok(list.some((x) => x.code === 'project-status') && list.some((x) => x.route === '/site/progress-report'), JSON.stringify(list.map((x) => x.code)));
  const status = okay(await call(R.PD, 'GET', '/reports/project-status'));
  assert.equal(status.meta.total, 2); assert.equal(status.data.length, 2);
  const states = [...new Set(status.data.map((r) => r.state))];
  const inState = okay(await call(R.PD, 'GET', `/reports/project-status?filter[state]=${states[0]}`));
  assert.equal(inState.meta.total, status.data.filter((r) => r.state === states[0]).length, 'a state filter counts its projects');
  assert.equal(okay(await call(R.PD, 'GET', '/reports/project-status?filter[state]=CLOSED')).meta.total, 0, 'a state with no project is empty');
  const exp = await api.raw('GET', `${B}/reports/project-status/export?format=csv`, { ...R.PD, headers: key() });
  assert.equal(exp.status, 200); assert.equal(Number(exp.headers.get('x-export-rows')), status.meta.total, 'the export holds the same projects');
  const clientList = okay(await call(R['X-CLI'], 'GET', '/reports'));
  assert.ok(!clientList.some((x) => x.code === 'project-status') || (await call(R['X-CLI'], 'GET', '/reports/project-status')).status === 200, 'the client is offered only what it may open');
  db.prepare("UPDATE core_feature_flags SET enabled = 0 WHERE key = 'ff.bi.p2701' AND company_id = 1").run();
  assert.equal((await call(R.PD, 'GET', '/reports')).status, 404, 'without the flag the catalogue is not available');
});
