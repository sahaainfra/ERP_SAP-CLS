import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import '../src/server/modules/registry.js';
import { runtimeOf } from '../src/server/platform/runtime/index.js';
import { todayIST } from '../src/shared/dates.js';
import { setupCompany, startApi } from './helpers.js';

// P722–P725 (briefs: reconcile figures to source modules by project and as-of date; no data versus zero; drilldown/export parity; no added access):
// what the four pages now say rests on the server's figures. The explainer's components and residual add up to its total and the export carries the
// same decomposition; a project with no control fact has no figure at all (no data), and the margin of a project without a CVR says so; the close
// board's columns add up to its cards; a project without an approved cost forecast has no Budget Master rows (no data, not ₹0) and one with a
// forecast has a total row equal to its tiles; the day's site rows add up to the execution tiles and a project's valuation equals its overview; a
// day without a capture has no site and no snapshot; the morning report's exceptions add up by severity, the snapshot verifies, and a report is
// its recipient's alone. The page checks are those of the server (month, date, reason, cut-off), and the access is the role templates'.
const B = '/api/v1/bi';
let seq = 0;
const key = () => ({ 'content-type': 'application/json', 'idempotency-key': `p722-${Date.now().toString(36)}-${(seq += 1)}` });
const as = (roles, user) => ({ roles, user, company: '1' });
const R = Object.fromEntries(['DIR', 'CFO', 'PD', 'PM', 'PCMGR', 'QS', 'PROCMGR', 'AUD', 'SYSADM', 'X-CLI'].map((r) => [r, as(r, `p22-${r.toLowerCase()}`)]));
const opened = [];
after(async () => { for (const a of opened) await a.close(); });
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const monthEnd = (p) => { const [y, m] = p.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const r2 = (v) => Math.round(v * 100) / 100;

test('P722–P725: the explainer, the close, execution and the morning report reconcile; no data is not zero; the checks are the server\'s; access is unchanged', async () => {
  const api = await startApi(); opened.push(api); await setupCompany(api); const { db } = api;
  for (const [, who] of Object.entries(R)) db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(who.user, who.user, JSON.stringify([who.roles]), `${who.user}@example.com`);
  const flag = db.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, 1, 'P722 fixture', 0, 1)");
  for (const code of ['ff.bi.p2701', 'ff.bi.p2702', 'ff.bi.p2703', 'ff.bi.p2704', 'ff.bi.p2705', 'ff.bi.p2706', 'ff.bi.p2707', 'ff.bi.p2708']) flag.run(code);
  db.exec("INSERT INTO hr_gates (company_id, code, name, status, catalogue_version, passed_at) VALUES (1,'G1','Platform','PASSED','test',CURRENT_TIMESTAMP),(1,'G2','Workforce','PASSED','test',CURRENT_TIMESTAMP)");
  const today = todayIST(); const reportDate = addDays(today, -1); const dataDate = addDays(today, -2);
  const [y, m] = today.slice(0, 7).split('-').map(Number);
  const period = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7); const from = `${period}-01`; const to = monthEnd(period);
  const P = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (1, 'P22-P', 'Highway', 'ROAD', 'ACTIVE')").run().lastInsertRowid);
  const Q = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (1, 'P22-Q', 'Depot', 'BUILDING', 'ACTIVE')").run().lastInsertRowid);
  const site = (pid, code) => Number(db.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name, status) VALUES (1, ?, ?, ?, 'ACTIVE')").run(pid, code, `${code} camp`).lastInsertRowid);
  const s1 = site(P, 'P22-S1'); const s2 = site(P, 'P22-S2'); site(Q, 'P22-S3');
  for (const pid of [P, Q]) db.prepare("INSERT INTO proj_projects (company_id, project_id, pm_user, contract_value, start_date, scheduled_completion, created_by) VALUES (1, ?, 'p22-pm', 100000000, '2026-01-01', '2027-12-31', 'test')").run(pid);
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    // P722: control facts and two approved CVRs of P; nothing for Q
    const wbs = (code) => Number(db.prepare("INSERT INTO proj_wbs (company_id, project_id, code, name, level, created_by) VALUES (1, ?, ?, ?, 1, 'test')").run(P, code, `WBS ${code}`).lastInsertRowid);
    const w1 = wbs('1'); const w2 = wbs('2');
    const [c1, c2, c3] = db.prepare('SELECT id FROM fin_cost_codes ORDER BY id LIMIT 3').all().map((x) => x.id);
    const fact = db.prepare('INSERT INTO ctl_facts (company_id, org_project_id, wbs_id, cost_code_id, resource_type, budget_qty, budget_cost, planned_cost, earned_cost, actual_qty, actual_cost) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    fact.run(P, w1, c1, 'MATERIAL', 600_000, 60_000_000, 35_000_000, 30_000_000, 200_000, 13_000_000);
    fact.run(P, w2, c2, 'LABOUR', 400_000, 40_000_000, 20_000_000, 8_000_000, 100_000, 12_000_000);
    fact.run(P, w2, c3, 'EQUIPMENT', 100_000, 10_000_000, 3_000_000, 2_000_000, 30_000, 3_600_000);
    fact.run(P, w1, c2, 'OTHER', 0, 0, 0, 0, 1_000, 2_500_000);
    const cvr = db.prepare("INSERT INTO bill_cvr_reports (company_id, doc_no, org_project_id, period, as_of, status, value_paise, cost_paise, margin_paise, margin_bp, value_lines_json, expense_lines_json) VALUES (1, ?, ?, ?, ?, 'APPROVED', ?, ?, ?, ?, ?, ?)");
    const lines = (o) => JSON.stringify(Object.entries(o).map(([k, [label, amount]]) => ({ key: k, label, amount })));
    cvr.run('P22-CVR1', P, '2026-09', '2026-09-30', 10_000_000, 8_500_000, 1_500_000, 1500, lines({ CERTIFIED: ['Certified', 9_000_000], WIP: ['WIP', 1_000_000] }), lines({ MATERIAL: ['Material', 5_000_000], LABOUR: ['Labour', 3_500_000] }));
    cvr.run('P22-CVR2', P, '2026-10', '2026-10-31', 13_000_000, 11_800_000, 1_200_000, 923, lines({ CERTIFIED: ['Certified', 11_500_000], WIP: ['WIP', 1_200_000], VARIATION: ['Variations', 300_000] }), lines({ MATERIAL: ['Material', 7_000_000], LABOUR: ['Labour', 4_000_000], PLANT: ['Plant', 800_000] }));
    // P723: last month of P, an approved cost forecast of two heads
    db.prepare("INSERT INTO site_dprs (company_id, doc_no, org_project_id, dpr_site_id, dpr_date, supervisor, status) VALUES (1, 'P22-DPRM', ?, ?, ?, 'sup', 'APPROVED')").run(P, s1, `${period}-10`);
    db.prepare("INSERT INTO att_period_locks (company_id, period_start, period_end, status, locked_at, locked_by) VALUES (1, ?, ?, 'LOCKED', CURRENT_TIMESTAMP, 'hr')").run(from, to);
    const head = (code) => Number(db.prepare('INSERT INTO fin_cost_heads (company_id, code, name) VALUES (1, ?, ?)').run(code, `${code} head`).lastInsertRowid);
    const cc = (code, h) => Number(db.prepare('INSERT INTO fin_cost_codes (company_id, code, name, cost_head_id) VALUES (1, ?, ?, ?)').run(code, code, h).lastInsertRowid);
    const k1 = cc('P22-MAT', head('P22M')); const k2 = cc('P22-LAB', head('P22L'));
    const fc = Number(db.prepare("INSERT INTO fc_forecasts (company_id, doc_no, org_project_id, period, version_no, eac_total_paise, status) VALUES (1, 'P22-FC', ?, ?, 1, 0, 'APPROVED')").run(P, period).lastInsertRowid);
    const fl = db.prepare('INSERT INTO fc_forecast_lines (company_id, forecast_id, cost_code_id, line_label, budget_paise, committed_paise, actual_paise, eac_paise) VALUES (1, ?, ?, ?, ?, ?, ?, ?)');
    fl.run(fc, k1, 'Materials', 150_000_000, 80_000_000, 60_000_000, 156_000_000); fl.run(fc, k2, 'Labour', 30_000_000, 0, 12_000_000, 31_000_000);
    // P724: today's approved DPRs of P at two sites
    const version = Number(db.prepare("INSERT INTO proj_boq_versions (company_id, doc_no, org_project_id, vtype, version_no, name, status) VALUES (1, 'P22-BOQ', ?, 'CONTRACT', 1, 'Contract BOQ', 'APPROVED')").run(P).lastInsertRowid);
    const line = (code, uom, qty, rate) => Number(db.prepare("INSERT INTO proj_boq_lines (company_id, version_id, line_kind, item_code, description, uom, qty, rate, amount) VALUES (1, ?, 'ITEM', ?, ?, ?, ?, ?, 0)").run(version, code, `Item ${code}`, uom, qty, rate).lastInsertRowid);
    const gsb = line('2.1', 'm3', 2_000_000, 65_000_000); const dbm = line('4.2', 't', 200_000_000, 725_000);
    const cal = Number(db.prepare("INSERT INTO plan_calendars (company_id, code, name) VALUES (1, 'P22-CAL', 'Week')").run().lastInsertRowid);
    const sch = Number(db.prepare("INSERT INTO plan_schedules (company_id, doc_no, doc_date, org_project_id, name, calendar_id, start_date) VALUES (1, 'P22-SCH', ?, ?, 'Master', ?, ?)").run(today, P, cal, today).lastInsertRowid);
    const act = (code, boq, qty) => { const id = Number(db.prepare('INSERT INTO plan_activities (company_id, schedule_id, code, name) VALUES (1, ?, ?, ?)').run(sch, code, code).lastInsertRowid); db.prepare('INSERT INTO plan_activity_boq (company_id, activity_id, boq_line_id, qty) VALUES (1, ?, ?, ?)').run(id, boq, qty); return id; };
    const a1 = act('GSB', gsb, 2_000_000); const a2 = act('DBM', dbm, 200_000_000);
    let wa = 0;
    const dpr = (siteId, items) => {
      const id = Number(db.prepare("INSERT INTO site_dprs (company_id, doc_no, org_project_id, dpr_site_id, dpr_date, supervisor, status) VALUES (1, ?, ?, ?, ?, 'sup', 'APPROVED')").run(`P22-DPR${siteId}`, P, siteId, today).lastInsertRowid);
      for (const [a, qty, planned] of items) { wa += 1; const w = Number(db.prepare("INSERT INTO site_work_authorisations (company_id, wa_no, org_project_id, wa_site_id, plan_date, activity_id, planned_qty, start_time, end_time, supervisor, status) VALUES (1, ?, ?, ?, ?, ?, 1000, '08:00', '18:00', 'sup', 'APPROVED')").run(`P22-WA${wa}`, P, siteId, today, a).lastInsertRowid); db.prepare('INSERT INTO site_dpr_work (company_id, dpr_id, wa_id, activity_id, qty, planned_qty) VALUES (1, ?, ?, ?, ?, ?)').run(id, w, a, qty, planned); }
    };
    dpr(s1, [[a1, 42_500, 40_000], [a2, 3_200_000, 3_000_000]]); dpr(s2, [[a1, 10_000, 20_000]]);
    // P725: the day before yesterday
    db.prepare("INSERT INTO att_daily (company_id, person_id, work_date, daily_site_id, status, worked_minutes, computed_at) VALUES (1, 1, ?, ?, 'PRESENT', 480, CURRENT_TIMESTAMP)").run(dataDate, s1);
    db.prepare("INSERT INTO hse_incidents (company_id, doc_no, org_project_id, org_site_id, incident_type, classification, severity, occurred_at, description, reported_by, incident_status) VALUES (1, 'P22-INC', ?, ?, 'INJURY', 'FIRST_AID', 'LOW', ?, 'Cut', 'test', 'REPORTED')").run(P, s2, `${dataDate}T10:00`);
  } finally { db.exec('PRAGMA foreign_keys = ON'); }
  const call = (who, method, path, body) => api.call(method, B + path, { ...who, headers: key(), body });
  const okay = (res, status = 200) => { assert.equal(res.status, status, JSON.stringify(res.json)); return res.json.data; };
  const refused = async (who, path, status = 403) => assert.equal((await call(who, 'GET', path)).status, status, `${who.roles} ${path}`);
  const fields = (res) => (res.json.error?.details ?? []).map((d) => d.field);

  // ---- P722: the decomposition adds up; the export is the same; Q has no figure at all; the month and the project are checked
  const why = okay(await call(R.DIR, 'GET', `/explain/why?projectId=${P}`));
  assert.ok(why.components.length >= 3, JSON.stringify(why.components));
  assert.equal(r2(why.components.reduce((a, c) => a + c.amount, 0)), why.explained);
  assert.equal(r2(why.explained + why.residual), why.total); assert.equal(why.check.balanced, true);
  const exp = await api.raw('GET', `${B}/explain/why/export?projectId=${P}&format=csv`, { ...R.DIR, headers: key() });
  assert.equal(exp.status, 200); const csv = exp.buffer.toString('utf8');
  for (const c of why.components) assert.ok(csv.includes(String(c.amount)), `the export holds ${c.label} at ${c.amount}`);
  assert.ok(csv.includes('Residual') && csv.includes(String(why.total)), 'the export holds the residual and the total');
  const margin = okay(await call(R.DIR, 'GET', `/explain/why?projectId=${P}&kpi=margin`));
  assert.equal(r2(margin.components.reduce((a, c) => a + c.amount, 0) + margin.residual), margin.total);
  const none = okay(await call(R.DIR, 'GET', `/explain/why?projectId=${Q}`));
  assert.deepEqual([none.total, none.components.length, none.residual], [0, 0, 0]);
  assert.ok(Object.values(none.figures ?? {}).every((v) => !v), `no control fact: no figure (the page shows dashes), ${JSON.stringify(none.figures)}`);
  assert.ok(okay(await call(R.DIR, 'GET', `/explain/why?projectId=${Q}&kpi=margin`)).empty, 'no approved CVR is said');
  assert.equal((await call(R.DIR, 'GET', '/explain/why?projectId=999999')).status, 404);
  const badMonth = await call(R.DIR, 'GET', `/explain/why?projectId=${P}&period=2026-13`); assert.equal(badMonth.status, 400); assert.deepEqual(fields(badMonth), ['period']);
  assert.equal((await call(R.DIR, 'GET', '/explain/drill?level=txn&id=999999')).status, 404);
  for (const r of ['QS', 'PM', 'PD', 'CFO', 'PCMGR']) okay(await call(R[r], 'GET', '/explain/drill?level=company'));
  for (const r of ['AUD', 'SYSADM', 'X-CLI', 'PROCMGR']) await refused(R[r], '/explain/drill?level=company');

  // ---- P723: the board adds up; a future month, a duplicate, a short reason, a stale version and open steps are refused where the page says them
  const board = okay(await call(R.PCMGR, 'GET', `/monthly-closes/board?period=${period}`));
  assert.equal(board.columns.reduce((a, c) => a + c.count, 0), board.cards.length); assert.equal(board.cards.length, 2);
  assert.equal((await call(R.PCMGR, 'GET', '/monthly-closes/board?period=2026-13')).status, 400);
  const future = new Date(Date.UTC(y, m + 1, 1)).toISOString().slice(0, 7);
  const ahead = await call(R.PCMGR, 'POST', '/monthly-closes', { projectId: P, period: future }); assert.equal(ahead.status, 400); assert.deepEqual(fields(ahead), ['period']);
  const close = okay(await call(R.PCMGR, 'POST', '/monthly-closes', { projectId: P, period }), 201);
  assert.equal((await call(R.PCMGR, 'POST', '/monthly-closes', { projectId: P, period })).status, 409, 'a second close of the month is a duplicate');
  const short = await call(R.PCMGR, 'POST', `/monthly-closes/${close.id}/cancel`, { reason: 'abc' }); assert.equal(short.status, 400); assert.deepEqual(fields(short), ['reason']);
  assert.equal((await call(R.PCMGR, 'POST', `/monthly-closes/${close.id}/submit`, { rowVersion: close.rowVersion + 5 })).status, 409, 'a stale version');
  const open = await call(R.PCMGR, 'POST', `/monthly-closes/${close.id}/submit`, { rowVersion: close.rowVersion });
  assert.equal(open.status, 422); assert.ok(fields(open).length >= 1 && fields(open).every((f) => close.checklist.some((s) => s.code === f)), 'each open step is named by its code (the page names the step)');
  assert.equal((await call(R.PCMGR, 'GET', '/monthly-closes/999999')).status, 404);
  // the Budget Master's totals are its rows; a project without an approved forecast has none, and its MIS cost has no source (no data, not ₹0)
  const bm = close.budgetMaster;
  assert.equal(bm.rows.length, 2);
  for (const k of ['budget', 'committed', 'actual', 'eac', 'variance']) assert.equal(r2(bm.rows.reduce((a, r) => a + r[k], 0)), bm.totals[k], k);
  assert.equal(close.mis.cost.budget, bm.totals.budget); assert.ok(close.mis.cost.route);
  const q = okay(await call(R.PCMGR, 'POST', '/monthly-closes', { projectId: Q, period }), 201);
  assert.deepEqual([q.budgetMaster.rows.length, q.mis.cost.route], [0, null]);
  for (const r of ['DIR', 'PD', 'PM', 'QS']) okay(await call(R[r], 'GET', `/monthly-closes/board?period=${period}`));
  for (const r of ['CFO', 'AUD', 'X-CLI', 'SYSADM']) await refused(R[r], `/monthly-closes/board?period=${period}`);

  // ---- P724: the site rows add up to the tiles; a project's valuation equals its overview; a day without a capture has no data
  const queued = okay(await call(R.DIR, 'POST', '/execution/captures', { date: today }), 202);
  const { jobs } = runtimeOf(db);
  for (let i = 0; i < 10 && jobs.get(queued.id).status === 'QUEUED'; i += 1) await jobs.runNext();
  const ov = okay(await call(R.DIR, 'GET', `/execution?date=${today}`));
  assert.equal(ov.tiles.sitesReporting, 2);
  for (const [k, t] of [['executed', 'executed'], ['planned', 'planned'], ['labour', 'labour'], ['hindrances', 'hindrances']]) assert.equal(r2(ov.sites.reduce((a, s) => a + (s[k] ?? 0), 0)), ov.tiles[t], k);
  const onP = okay(await call(R.DIR, 'GET', `/execution?date=${today}&projectId=${P}`));
  const val = okay(await call(R.DIR, 'GET', `/execution/valuation?date=${today}&projectId=${P}`));
  assert.equal(val.totals.executed, onP.tiles.executed); assert.equal(r2(val.items.reduce((a, it) => a + it.value, 0)), val.totals.executed);
  const onS2 = okay(await call(R.DIR, 'GET', `/execution?date=${today}&projectId=${P}&siteId=${s2}`));
  assert.deepEqual([onS2.sites.length, onS2.tiles.executed], [1, ov.sites.find((s) => s.siteId === s2).executed]);
  const empty = okay(await call(R.DIR, 'GET', `/execution?date=${reportDate}`));
  assert.deepEqual([empty.tiles.sitesReporting, empty.lastCapturedAt, empty.sites.length, empty.projects.length], [0, null, 0, 0], 'no capture: no site and no snapshot (the page shows dashes)');
  assert.equal(okay(await call(R.DIR, 'GET', `/execution/valuation?date=${today}&projectId=${Q}`)).items.length, 0, 'a project without work of the day has no item');
  assert.equal(okay(await call(R.DIR, 'GET', `/execution/valuation?date=${reportDate}&projectId=${P}`)).captured, false, 'a day without a capture is said');
  assert.equal((await call(R.DIR, 'GET', `/execution/valuation?date=${today}&projectId=999999`)).status, 404);
  const notADay = await call(R.DIR, 'GET', '/execution?date=2026-13-45'); assert.equal(notADay.status, 400, 'a day not on the calendar is a field, not a 500'); assert.deepEqual(fields(notADay), ['date']);
  assert.equal((await call(R.DIR, 'GET', '/execution/valuation?date=2026-02-30&projectId=1')).status, 400);
  const qsView = okay(await call(R.QS, 'GET', `/execution?date=${today}`)); assert.deepEqual([qsView.costVisible, qsView.tiles.cost, qsView.can.run], [false, null, false]);
  for (const r of ['PM', 'PD', 'PCMGR']) okay(await call(R[r], 'GET', '/execution'));
  for (const r of ['CFO', 'AUD', 'X-CLI']) await refused(R[r], '/execution');

  // ---- P725: the exceptions add up by severity; the snapshot verifies; a report is its recipient's; a day, a time and a reason are checked
  const rep = okay(await call(R.DIR, 'GET', `/morning-reports/current?date=${reportDate}`));
  const sev = ['CRITICAL', 'WARNING', 'INFO'].map((s) => rep.snapshot.exceptions.filter((e) => e.severity === s).length);
  assert.equal(sev.reduce((a, n) => a + n, 0), rep.snapshot.exceptions.length); assert.equal(rep.exceptions, rep.snapshot.exceptions.length);
  assert.equal(okay(await call(R.DIR, 'GET', `/morning-reports/${rep.id}/verify`)).identical, true);
  assert.equal((await call(R.CFO, 'GET', `/morning-reports/${rep.id}`)).status, 404, 'another person\'s report is not theirs to open');
  const noDay = await call(R.DIR, 'GET', '/morning-reports/current?date=2026-02-30'); assert.equal(noDay.status, 400); assert.deepEqual(fields(noDay), ['date']);
  const ahead2 = await call(R.DIR, 'GET', `/morning-reports/current?date=${addDays(today, 3)}`); assert.equal(ahead2.status, 400); assert.deepEqual(fields(ahead2), ['date']);
  const arch = okay(await call(R.DIR, 'GET', '/morning-reports')); assert.equal(arch.total, 1);
  assert.equal(okay(await call(R.DIR, 'GET', `/morning-reports?from=${today}&to=${reportDate}`)).total, 0, 'a backwards range finds nothing (the page says so before asking)');
  const base = { scopeType: 'ROLE', scopeRef: 'PM', sections: ['progress', 'incidents'], cutoff: '06:00', time: '06:30', channels: ['IN_APP'], pdf: true, active: true, reason: 'Daily for the project managers' };
  const early = await call(R.DIR, 'POST', '/morning-report-settings/requests', { ...base, time: '05:30' }); assert.equal(early.status, 400); assert.deepEqual(fields(early), ['time']);
  const terse = await call(R.DIR, 'POST', '/morning-report-settings/requests', { ...base, reason: 'ok' }); assert.equal(terse.status, 400); assert.deepEqual(fields(terse), ['reason']);
  const req = okay(await call(R.DIR, 'POST', '/morning-report-settings/requests', base), 201);
  assert.equal((await call(R.DIR, 'POST', '/morning-report-settings/requests', base)).status, 409, 'a second change of the same configuration waits for the first');
  assert.equal((await call(R.DIR, 'POST', `/morning-report-settings/requests/${req.id}/act`, { action: 'approve', version: req.version })).status >= 400, true, 'the requester does not decide');
  assert.equal((await call(R.CFO, 'POST', `/morning-report-settings/requests/${req.id}/act`, { action: 'approve', version: req.version + 3 })).status, 409, 'a stale version');
  okay(await call(R.CFO, 'POST', `/morning-report-settings/requests/${req.id}/act`, { action: 'approve', version: req.version }));
  assert.ok(okay(await call(R.DIR, 'GET', '/morning-report-settings')).configs.some((c) => c.scopeRef === 'PM'));
  assert.equal(okay(await call(R.PM, 'GET', '/morning-report-settings')).can.configure, false);
  for (const r of ['PD', 'PM', 'PROCMGR', 'CFO']) okay(await call(R[r], 'GET', '/morning-reports'));
  for (const r of ['AUD', 'X-CLI', 'SYSADM']) await refused(R[r], '/morning-reports');
});
