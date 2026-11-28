import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import '../src/server/modules/registry.js';
import { setupCompany, startApi } from './helpers.js';
import { todayIST } from '../src/shared/dates.js';
import { runtimeOf } from '../src/server/platform/runtime/index.js';
import { invOf } from '../src/server/modules/inv/index.js';

// Part 16.10: monthly material reconciliation: the figures equal independent ledger sums, theoretical consumption is executed work x norm x (1 + wastage), a variance beyond the allowance needs a reason and an explanation, and the approval chain locks it.
const I = '/api/v1/inv'; const W = '/api/v1/workflow';
const opened = []; after(async () => { for (const a of opened) await a.close(); });
let seq = 0; const key = () => ({ 'content-type': 'application/json', 'idempotency-key': `mrc-${Date.now().toString(36)}-${(seq += 1)}-${Math.random().toString(36).slice(2, 8)}` });
const as = (roles, user, company = '1') => ({ roles, user, company });
const qs = as('QS', 'vqs1'); const qs2 = as('QS', 'vqs2'); const sk = as('SK', 'vsk1'); const sk3 = as('SK', 'vsk3'); const mgr = as('STOREMGR', 'vmgr1'); const mgr2 = as('STOREMGR', 'vmgr2'); const pm = as('PM', 'vpm1'); const pd = as('PD', 'vpd1'); const aud = as('AUD', 'vaud1'); const other = as('QS', 'vqsx', '2');
const TODAY = todayIST(); const MONTH = `${TODAY.slice(0, 7)}`; const thisMonth = (day) => `${MONTH}-${String(day).padStart(2, '0')}`; const hasDay = (d) => Number(TODAY.slice(8)) >= d;

// A row is inserted with the columns given; every other required column gets a harmless value (the checks of other parts are not the subject here).
function fill(d, table, vals) {
  const cols = d.prepare(`PRAGMA table_info(${table})`).all(); const sql = d.prepare("SELECT sql FROM sqlite_master WHERE name = ?").get(table).sql; const names = []; const params = [];
  const first = (name) => { const m = new RegExp(`CHECK \\(${name} IN \\(([^)]*)\\)\\)`).exec(sql); return m ? m[1].split(',')[0].trim().replace(/^'|'$/g, '') : null; };
  for (const c of cols) { if (c.name === 'id') continue; if (c.name in vals) { names.push(c.name); params.push(vals[c.name]); } else if (c.notnull && c.dflt_value == null) { names.push(c.name); params.push(first(c.name) ?? (/INT|REAL|NUM/i.test(c.type) ? 1 : 'x')); } }
  return Number(d.prepare(`INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`).run(...params).lastInsertRowid);
}

async function ready() {
  const api = await startApi(); opened.push(api); await setupCompany(api); const d = api.db;
  for (const [n, r] of [['vqs1', ['QS']], ['vqs2', ['QS']], ['vsk1', ['SK']], ['vsk3', ['SK']], ['vmgr1', ['STOREMGR']], ['vmgr2', ['STOREMGR']], ['vpm1', ['PM']], ['vpd1', ['PD']], ['vaud1', ['AUD']]]) d.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(n, n, JSON.stringify(r), `${n}@example.com`);
  d.exec('PRAGMA foreign_keys = OFF');
  const pid = Number(d.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (1, 'MR1', 'Recon tower', 'BUILDING', 'ACTIVE')").run().lastInsertRowid); const site = Number(d.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name, status) VALUES (1, ?, 'MR-S1', 'Recon site', 'ACTIVE')").run(pid).lastInsertRowid);
  const cat = Number(d.prepare("INSERT INTO mdm_item_categories (company_id, code, name, code_prefix, item_types_json, attribute_template_json, steward_role, category_status) VALUES (1, 'CEMENT', 'Cement', 'CEM', '[]', '[]', 'PROCMGR', 'ACTIVE')").run().lastInsertRowid);
  const item = (code) => Number(d.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from, item_status, stock_tracked) VALUES (1, ?, ?, 'MATERIAL', ?, 'bag', '2026-01-01', 'ACTIVE', 1)").run(code, `Item ${code}`, cat).lastInsertRowid);
  const cement = item('MR-CEM'); const steel = item('MR-STL'); const sub = Number(d.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, partner_status, steward_role, created_by) VALUES (1, 'MRSUB', 'Sub Mason', 'SubM', 'PRIVATE_LIMITED', 'ACTIVE', 'PROCMGR', 'test')").run().lastInsertRowid);
  // work: a BOQ line of 100 m3 of concrete needing 8 bags of cement per m3 with 5% allowed wastage; one activity mapped to it; 50 m3 done and approved in the month
  const ver = fill(d, 'proj_boq_versions', { company_id: 1, project_id: pid }); const line = fill(d, 'proj_boq_lines', { company_id: 1, version_id: ver, line_kind: 'ITEM', item_code: 'C1', description: 'Concrete', uom: 'm3', qty: 100_000 });
  fill(d, 'proj_boq_line_norms', { company_id: 1, line_id: line, resource_item_id: cement, norm_type: 'MATERIAL', description: 'Cement', uom: 'bag', qty_per_unit: 8000, wastage_pct: 500 });
  const act = fill(d, 'plan_activities', { company_id: 1, code: 'ACT1', name: 'Slab concrete', project_id: pid }); fill(d, 'plan_activity_boq', { company_id: 1, activity_id: act, boq_line_id: line, qty: 100_000 });
  const call = (who, method, path, body, k = key()) => api.call(method, `${I}${path}`, { ...who, headers: k, body });
  const tasksOf = async (who) => (await api.call('GET', `${W}/tasks?mine=assigned`, who)).json.data.rows;
  const act2 = async (who, instanceId, action = 'approve') => { const task = (await tasksOf(who)).find((x) => x.instance.id === instanceId); assert.ok(task, `${who.user} has the task of instance ${instanceId}`); return api.call('POST', `${W}/tasks/${task.id}/act`, { ...who, headers: key(), body: { action, comment: action === 'approve' ? 'Fine, approved' : 'Please correct this and send again' } }); };
  const hasTask = async (who, instanceId) => (await tasksOf(who)).some((x) => x.instance.id === instanceId);
  const store = async (code) => { const c = await api.call('POST', `${I}/stores`, { ...mgr, headers: key(), body: { code, name: `Store ${code}`, type: 'SITE_STORE', projectId: pid, siteId: site, keepers: ['vsk1'] } }); assert.equal(c.status, 201, JSON.stringify(c.json)); const s = await api.call('POST', `${I}/stores/${c.json.data.id}/submit`, { ...mgr, headers: key(), body: {} }); assert.equal((await act2(mgr2, s.json.data.workflowInstanceId)).status, 200); return c.json.data; };
  // ledger rows are posted through the stock engine with dates in the month (the stock engine takes any date up to today)
  const move = async (st, itemId, type, qty, date, rate = 40) => { const r = await call(mgr, 'POST', '/movements', { storeId: st.id, itemId, type, qty, ...(type === 'ISSUE' ? {} : { rate }), date, reason: 'For the reconciliation test' }); assert.equal(r.status, 201, JSON.stringify(r.json)); };
  const dpr = (date, qty, status = 'APPROVED', scope = 'SITE', day = null) => { const id = fill(d, 'site_dprs', { company_id: 1, org_project_id: pid, dpr_site_id: site, dpr_date: day ? date.slice(0, 8) + String(day).padStart(2, '0') : date, status, scope, supervisor: 'sup', doc_no: `DPR/T/${(seq += 1)}` }); fill(d, 'site_dpr_work', { company_id: 1, dpr_id: id, activity_id: act, qty }); return id; };
  const events = (type) => d.prepare('SELECT payload FROM core_outbox WHERE event_type = ? ORDER BY id').all(type).map((x) => { const j = JSON.parse(x.payload); return j.data ?? j; });
  const material = async (itemId, pct = 5) => { const r = await call(qs, 'POST', '/reconciliation-materials', { itemId, defaultWastagePct: pct }); assert.equal(r.status, 201, JSON.stringify(r.json)); return r.json.data; };
  return { api, d, pid, site, cement, steel, sub, act, call, act2, hasTask, store, move, dpr, events, material, drain: () => runtimeOf(d).bus.drain() };
}

// the ledger sums computed again, independently of the service
const ledger = (d, itemId, from, to) => d.prepare("SELECT COALESCE(SUM(qty_in), 0) AS i, COALESCE(SUM(qty_out), 0) AS o FROM inv_stock_ledger WHERE item_id = ? AND txn_date BETWEEN ? AND ?").get(itemId, from, to);

test('T-01 FR-01 FR-02 the figures equal the independent ledger sums and the theoretical consumption is executed work x norm x (1 + allowed wastage)', async () => {
  const r = await ready(); const st = await r.store('MR-A'); await r.material(r.cement); assert.equal((await r.call(sk, 'POST', '/reconciliation-materials', { itemId: r.steel })).status, 403, 'only the QS chooses the key materials');
  await r.move(st, r.cement, 'RECEIPT', 500, thisMonth(1)); await r.move(st, r.cement, 'ISSUE', 120, thisMonth(1)); await r.dpr(thisMonth(1), 30_000); await r.dpr(thisMonth(1), 20_000, 'DRAFT', 'SITE', 2); await r.dpr(thisMonth(1), 10_000, 'APPROVED', 'SUPERVISOR', 3);
  const c = await r.call(qs, 'POST', '/reconciliations', { projectId: r.pid, siteId: r.site, period: MONTH }); assert.equal(c.status, 201, JSON.stringify(c.json)); const rec = c.json.data; assert.deepEqual([rec.status, rec.lineCount, rec.docNo.startsWith('MRC')], ['DRAFT', 1, true]);
  const l = rec.lines[0]; const led = ledger(r.d, r.cement, `${MONTH}-01`, TODAY);
  assert.deepEqual([l.opening, l.receipts, l.issues, l.bookClosing], [0, 500, 120, 380], 'receipts and issues of the month'); assert.equal(l.receipts * 1000, led.i); assert.equal(l.issues * 1000, led.o); assert.equal(l.bookClosing, (led.i - led.o) / 1000, 'book closing equals the ledger');
  assert.deepEqual([l.theoreticalBase, l.theoretical, l.allowedWastagePct], [320, 336, 5], '30 m3 (approved site report) + 10 m3 (a supervisor report on a day with no site report) = 40 m3 x 8 bags = 320; with 5% allowed wastage 336; the draft report is not counted');
  assert.deepEqual([l.actual, l.variance, l.wastagePct, l.overAllowed], [120, -216, -62.5, false], 'actual 120 against 336: under the norm');
  assert.equal(l.physicalClosing, null, 'no count in the month'); assert.match(l.executedRef, /ACT1/); assert.equal((await r.call(qs, 'POST', '/reconciliations', { projectId: r.pid, siteId: r.site, period: MONTH })).status, 409, 'one per site and month');
  assert.equal((await r.call(qs, 'POST', '/reconciliations', { projectId: r.pid, siteId: r.site, period: '2999-01' })).status, 400, 'the month has not begun');
});

test('FR-02 FR-03 BR-02 an excess beyond the allowed wastage needs a reason and an explanation; excess wastage by a subcontractor carries a recovery; the figures are worked out again at submit', async () => {
  const r = await ready(); const st = await r.store('MR-A'); await r.material(r.cement); await r.move(st, r.cement, 'RECEIPT', 1000, thisMonth(1)); await r.move(st, r.cement, 'ISSUE', 300, thisMonth(1)); await r.move(st, r.cement, 'ISSUE', 5, thisMonth(1)); await r.dpr(thisMonth(1), 30_000);
  const rec = (await r.call(qs, 'POST', '/reconciliations', { projectId: r.pid, siteId: r.site, period: MONTH })).json.data; const l = rec.lines[0]; assert.deepEqual([l.actual, l.theoretical, l.variance, l.overAllowed, l.wastagePct], [305, 252, 53, true, 27.08], '305 issued against 252 allowed: 27.08% over the plain norm of 240');
  const no = await r.call(qs, 'POST', `/reconciliations/${rec.id}/submit`); assert.equal(no.status, 400); assert.match(JSON.stringify(no.json), /choose the reason/); assert.equal((await r.call(sk, 'POST', `/reconciliations/${rec.id}/submit`)).status, 403, 'the keeper contributes, the QS prepares');
  const short = await r.call(qs, 'PATCH', `/reconciliations/${rec.id}`, { lines: [{ lineId: l.id, reasonCode: 'SUB_WASTAGE', explanation: 'Mason loaded too much' }] }); assert.equal(short.status, 200); assert.equal((await r.call(qs, 'POST', `/reconciliations/${rec.id}/submit`)).status, 400, 'a recovery needs the subcontractor and the amount'); assert.equal((await r.call(qs, 'PATCH', `/reconciliations/${rec.id}`, { lines: [{ lineId: l.id, recoveryPartyId: r.sub, recoveryAmount: 999999 }] })).status, 400, 'not above the excess value');
  const ok = await r.call(qs, 'PATCH', `/reconciliations/${rec.id}`, { lines: [{ lineId: l.id, reasonCode: 'SUB_WASTAGE', explanation: 'The mason loaded more than the mix design on the podium slab', recoveryPartyId: r.sub, recoveryAmount: 1500 }] }); assert.equal(ok.status, 200, JSON.stringify(ok.json)); assert.equal(ok.json.data.unexplained, 0);
  await r.move(st, r.cement, 'ISSUE', 10, thisMonth(1)); const s = await r.call(qs, 'POST', `/reconciliations/${rec.id}/submit`); assert.equal(s.status, 202, JSON.stringify(s.json)); const after = (await r.call(qs, 'GET', `/reconciliations/${rec.id}`)).json.data; assert.equal(after.lines[0].issues, 315, 'a late issue is in the figures at submit'); assert.equal(after.lines[0].reasonCode, 'SUB_WASTAGE', 'the explanation is kept');
  const inst = s.json.data.workflowInstanceId; assert.equal(await r.hasTask(qs, inst), false, 'the preparer does not approve'); assert.equal(await r.hasTask(pd, inst), false, 'the project director comes after the project manager'); assert.equal((await r.act2(pm, inst)).status, 200); assert.equal((await r.call(qs, 'GET', `/reconciliations/${rec.id}`)).json.data.status, 'SUBMITTED'); assert.equal((await r.act2(pd, inst)).status, 200);
  const done = (await r.call(qs, 'GET', `/reconciliations/${rec.id}`)).json.data; assert.deepEqual([done.status, done.approvedBy], ['APPROVED', 'vpd1']); assert.equal((await r.call(qs, 'PATCH', `/reconciliations/${rec.id}`, { lines: [] })).status, 409, 'locked'); assert.equal((await r.call(qs, 'POST', `/reconciliations/${rec.id}/recompute`)).status, 409);
  await r.drain(); const ev = r.events('inv.reconciliation.approved')[0]; assert.deepEqual([ev.period, ev.overAllowed, ev.recoveryTotal], [MONTH, 1, 150_000]); const rv = r.events('inv.reconciliation.recovery_approved')[0]; assert.deepEqual([rv.partyId, rv.amount], [r.sub, 150_000]);
});

test('FR-02 the physical closing comes from the count, the status page highlights the missing sites and the monthly close can ask for them; amend replaces an approved reconciliation', async () => {
  const r = await ready(); const st = await r.store('MR-A'); await r.material(r.cement); await r.move(st, r.cement, 'RECEIPT', 200, thisMonth(1)); await r.dpr(thisMonth(1), 10_000);
  const sta = (await r.call(qs, 'GET', `/reconciliations/status?period=${MONTH}`)).json.data; assert.deepEqual([sta.rows.length, sta.rows[0].status, sta.rows[0].canGenerate, sta.totals.missing, sta.closeReady], [1, 'MISSING', true, 1, false]); assert.deepEqual(invOf(r.d).mrc.recons.missing(1, MONTH).map((x) => x.site), ['MR-S1']);
  const plan = fill(r.d, 'inv_count_plans', { company_id: 1, store_id: st.id, doc_no: 'CNT/X', plan_type: 'FULL', status: 'CLOSED', closed_at: `${thisMonth(1)}T10:00:00.000Z`, scheduled_date: thisMonth(1) }); fill(r.d, 'inv_count_lines', { company_id: 1, plan_id: plan, item_id: r.cement, line_no: 1, final_qty: 195_000, book_qty: 200_000 });
  const rec = (await r.call(qs, 'POST', '/reconciliations', { projectId: r.pid, siteId: r.site, period: MONTH })).json.data; assert.deepEqual([rec.lines[0].physicalClosing, rec.lines[0].physicalDiff, rec.lines[0].countPlanId], [195, -5, plan]);
  const dd = (await r.call(qs, 'GET', `/reconciliations/lines/${rec.lines[0].id}/drilldown`)).json.data; assert.deepEqual([dd.ledger.length, dd.ledger[0].type, dd.work.length, dd.work[0].executed, dd.work[0].theoretical], [1, 'RECEIPT', 1, 10, 80]);
  const s = await r.call(qs, 'POST', `/reconciliations/${rec.id}/submit`); assert.equal(s.status, 202, JSON.stringify(s.json)); await r.act2(pm, s.json.data.workflowInstanceId); await r.act2(pd, s.json.data.workflowInstanceId);
  const st2 = (await r.call(qs, 'GET', `/reconciliations/status?period=${MONTH}`)).json.data; assert.deepEqual([st2.rows[0].status, st2.closeReady, invOf(r.d).mrc.recons.missing(1, MONTH).length], ['APPROVED', true, 0]);
  const am = await r.call(qs, 'POST', `/reconciliations/${rec.id}/amend`, { reason: 'A late progress report' }); assert.equal(am.status, 201, JSON.stringify(am.json)); assert.equal(am.json.data.status, 'DRAFT'); assert.equal((await r.call(qs, 'GET', `/reconciliations/${rec.id}`)).json.data.status, 'APPROVED', 'the first stays approved until the amendment is');
  const s2 = await r.call(qs, 'POST', `/reconciliations/${am.json.data.id}/submit`); await r.act2(pm, s2.json.data.workflowInstanceId); await r.act2(pd, s2.json.data.workflowInstanceId); assert.deepEqual([(await r.call(qs, 'GET', `/reconciliations/${rec.id}`)).json.data.status, (await r.call(qs, 'GET', `/reconciliations/${am.json.data.id}`)).json.data.status], ['CANCELLED', 'APPROVED'], 'the amendment replaces the first');
});

test('FR-05 the wastage trend by material and site and the top variances; the monthly job makes the reconciliation of a site that has none', async () => {
  const r = await ready(); const st = await r.store('MR-A'); await r.material(r.cement); await r.move(st, r.cement, 'RECEIPT', 1000, thisMonth(1)); await r.move(st, r.cement, 'ISSUE', 300, thisMonth(1)); await r.dpr(thisMonth(1), 30_000);
  assert.equal(invOf(r.d).mrc.recons.generateMonthly(MONTH), 1, 'made by the monthly job'); assert.equal(invOf(r.d).mrc.recons.generateMonthly(MONTH), 0, 'not made twice'); const list = (await r.call(qs, 'GET', '/reconciliations')).json.data; assert.deepEqual([list.length, list[0].preparedBy], [1, 'system']);
  const rec = list[0]; const detail = (await r.call(qs, 'GET', `/reconciliations/${rec.id}`)).json.data; await r.call(qs, 'PATCH', `/reconciliations/${rec.id}`, { lines: [{ lineId: detail.lines[0].id, reasonCode: 'SPILLAGE', explanation: 'Bags were torn in the rain and swept up' }] });
  const s = await r.call(qs, 'POST', `/reconciliations/${rec.id}/submit`); assert.equal(s.status, 202, JSON.stringify(s.json)); const tr = (await r.call(pm, 'GET', '/reconciliations/trend')).json.data; assert.deepEqual([tr.points.length, tr.points[0].period, tr.points[0].wastagePct, tr.points[0].allowedPct], [1, MONTH, 25, 5], '300 against 240 plain norm is 25% wastage'); assert.equal(tr.top.length, 1); assert.equal((await r.call(qs, 'GET', '/reconciliations/trend?siteId=999')).json.data.points.length, 0);
  assert.equal(hasDay(1), true);
});

test('AC-03 AC-04 who sees and does what: the QS prepares, the keeper contributes, the project manager and director approve, the auditor reads; another company and the flag off see nothing; imports only touch drafts; idempotent replay', async () => {
  const r = await ready(); const st = await r.store('MR-A'); await r.material(r.cement); await r.move(st, r.cement, 'RECEIPT', 100, thisMonth(1)); await r.dpr(thisMonth(1), 10_000);
  assert.equal((await r.call(sk, 'POST', '/reconciliations', { projectId: r.pid, siteId: r.site, period: MONTH })).status, 403); assert.equal((await r.call(pm, 'POST', '/reconciliations', { projectId: r.pid, siteId: r.site, period: MONTH })).status, 403, 'the project manager reviews, does not prepare'); const k = key(); const c1 = await r.call(qs, 'POST', '/reconciliations', { projectId: r.pid, siteId: r.site, period: MONTH }, k); const c2 = await r.call(qs, 'POST', '/reconciliations', { projectId: r.pid, siteId: r.site, period: MONTH }, k); assert.equal(c1.json.data.id, c2.json.data.id, 'an idempotent replay'); const rec = c1.json.data;
  assert.equal((await r.call(aud, 'GET', `/reconciliations/${rec.id}`)).status, 200); assert.equal((await r.call(other, 'GET', `/reconciliations/${rec.id}`)).status, 404, 'another company'); assert.equal((await r.call(sk3, 'GET', `/reconciliations/${rec.id}`)).status, 200, 'project grants, not store keepership, scope this report');
  const note = await r.call(sk, 'POST', `/reconciliations/${rec.id}/contributions`, { note: 'Two bags were damaged by rain on the 4th', lineId: rec.lines[0].id }); assert.equal(note.status, 201, JSON.stringify(note.json)); assert.equal(note.json.data.contributions.length, 1); assert.equal((await r.call(aud, 'POST', `/reconciliations/${rec.id}/contributions`, { note: 'I should not be able to' })).status, 403);
  const imp = await r.call(qs, 'POST', '/reconciliations/import', { rows: [{ docNo: rec.docNo, itemCode: 'MR-CEM', reasonCode: 'SPILLAGE', explanation: 'Rain damaged two bags' }] }); assert.equal(imp.status, 200, JSON.stringify(imp.json)); assert.equal((await r.call(qs, 'POST', '/reconciliations/import', { rows: [{ docNo: 'MRC/NOPE', itemCode: 'MR-CEM' }] })).status, 400); assert.equal((await r.call(sk, 'POST', '/reconciliations/import', { rows: [{ docNo: rec.docNo, itemCode: 'MR-CEM' }] })).status, 403);
  assert.equal((await r.call(qs, 'PATCH', `/reconciliations/${rec.id}`, { status: 'APPROVED' })).status, 400, 'the status is not a field'); assert.equal((await r.call(qs, 'PATCH', `/reconciliations/${rec.id}`, { lines: [], rowVersion: 99 })).status, 409, 'optimistic locking'); assert.equal((await r.call(qs, 'GET', `/reconciliations/${rec.id}/print`)).status, 200);
  assert.equal((await r.call(qs2, 'DELETE', `/reconciliations/${rec.id}`)).status, 200, 'a draft is deleted'); r.d.prepare("UPDATE core_feature_flags SET enabled = 0 WHERE key = 'ff.inv.p1610'").run(); assert.equal((await r.call(qs, 'GET', '/reconciliations')).status, 404, 'the flag is off'); assert.equal((await r.api.call('GET', `${I}/stores`, { ...sk })).status, 200, '16.01 is not affected');
});

test('PACK-29 D-879 steel from the released bar bending schedules of completed pours; the link endpoint; the daily wastage watch tells the QS and the store manager once', async () => {
  const r = await ready(); const d = r.d; const st = await r.store('MR-B'); await r.material(r.cement); await r.material(r.steel, 3);
  d.prepare("UPDATE mdm_items SET base_uom = 'KG' WHERE id = ?").run(r.steel);
  d.prepare("INSERT INTO core_parameters (company_id, key, value, data_type, scope_type, scope_id, effective_from, created_by, source_type) VALUES (1, 'mto.bbs.steel_items', ?, 'json', 'company', 1, '2020-01-01', 'test', 'test')").run(JSON.stringify({ 12: 'MR-STL', 10: 'MR-STL' }));
  const bbs = (doc, rev, status, lines, projectId = r.pid) => { const id = fill(d, 'mto_bbs', { company_id: 1, doc_no: doc, revision_no: rev, title: `Slab ${doc}`, drawing_ref: 'S-101', member: 'Slab S1', status, project_id: projectId }); lines.forEach(([dia, grams], i) => fill(d, 'mto_bbs_lines', { company_id: 1, bbs_id: id, line_no: i + 1, member: 'Slab S1', bar_mark: `B${i + 1}`, dia_mm: dia, shape_code: '00', bars_each: 1, nos: 1, weight_kg: grams })); return id; };
  const b0 = bbs('BBS-1', 0, 'APPROVED', [[12, 400_000], [10, 100_000], [16, 999_000]]); const draft = bbs('BBS-2', 0, 'DRAFT', [[12, 1000]]);
  const otherP = Number(d.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (1, 'MR2', 'Other', 'BUILDING', 'ACTIVE')").run().lastInsertRowid); const foreign = bbs('BBS-3', 0, 'APPROVED', [[12, 1000]], otherP);
  const pour = fill(d, 'qa_pour_cards', { company_id: 1, doc_no: 'PC/28/1', org_project_id: r.pid, org_site_id: r.site, element: 'Slab S1', grade: 'M25', fck_mpa: 25, pour_status: 'COMPLETED', pour_start: `${thisMonth(1)}T04:00:00.000Z`, pour_end: `${thisMonth(1)}T09:00:00.000Z`, status: 'APPROVED' });
  await r.move(st, r.steel, 'RECEIPT', 1000, thisMonth(1)); await r.move(st, r.steel, 'ISSUE', 540, thisMonth(1));
  const put = (who, body, k = key()) => r.call(who, 'PUT', `/reconciliation-pours/${pour}/bbs`, body, k);
  assert.equal((await put(qs, { bbsIds: [b0], version: 0 })).status, 404, 'flag off: not offered');
  d.prepare("INSERT OR IGNORE INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.fixes.pack29', 1, 'test', 0, 1)").run();
  const bad = await put(qs, { bbsIds: [draft, foreign], version: 0 }); assert.equal(bad.status, 400); assert.deepEqual(bad.json.error.details.map((x) => x.field), ['bbsIds.0', 'bbsIds.1'], 'a draft and another project\'s schedule are refused');
  assert.equal((await put(qs, { bbsIds: ['x'], version: 0 })).status, 400);
  assert.equal((await put(sk, { bbsIds: [b0], version: 0 })).status, 403, 'the storekeeper does not prepare the reconciliation');
  assert.equal((await r.api.call('PUT', `${I}/reconciliation-pours/${pour}/bbs`, { ...other, headers: key(), body: { bbsIds: [b0], version: 0 } })).status, 404, 'another company');
  assert.equal((await put(qs, { bbsIds: [b0], version: 3 })).status, 409, 'a stale version');
  const k1 = key(); const ok1 = await put(qs, { bbsIds: [b0], version: 0 }, k1); assert.equal(ok1.status, 200, JSON.stringify(ok1.json)); assert.equal(ok1.json.data.version, 1); assert.equal(ok1.json.data.bbs[0].ref, 'BBS-1 R0');
  const again = await put(qs, { bbsIds: [b0], version: 0 }, k1); assert.equal(again.status, 200, 'the same key replays the answer'); assert.equal(again.json.data.version, 1);
  assert.equal((await put(qs, { bbsIds: [b0], version: 0 })).status, 409, 'a new write with the old version');
  assert.equal((await r.call(qs, 'GET', `/reconciliation-pours/${pour}/bbs`)).json.data.version, 1);
  // the reconciliation: 400 kg of 12 mm + 100 kg of 10 mm = 500 kg (16 mm is not mapped to this item), 3 % allowed = 515; 540 issued: over the allowance
  const c = await r.call(qs, 'POST', '/reconciliations', { projectId: r.pid, siteId: r.site, period: MONTH }); assert.equal(c.status, 201, JSON.stringify(c.json));
  const sl = c.json.data.lines.find((x) => x.itemId === r.steel); assert.deepEqual([sl.theoreticalBase, sl.theoretical, sl.actual, sl.overAllowed], [500, 515, 540, true]); assert.match(sl.executedRef, /Released BBS of 1 completed pour\(s\): PC\/28\/1 \(BBS-1 R0\)/);
  // a revised schedule counts by its latest released revision
  d.prepare("UPDATE mto_bbs SET status = 'SUPERSEDED' WHERE id = ?").run(b0); bbs('BBS-1', 1, 'APPROVED', [[12, 450_000], [10, 100_000]]);
  const re = await r.call(qs, 'POST', `/reconciliations/${c.json.data.id}/recompute`, {}); assert.equal(re.status, 200, JSON.stringify(re.json)); const sl2 = re.json.data.lines.find((x) => x.itemId === r.steel); assert.deepEqual([sl2.theoreticalBase, sl2.overAllowed], [550, false], '550 kg with 3 % = 566.5: 540 is within');
  // the watch, month to date: put the steel over again (issue 60 more) and run it twice; the QS and the store manager are told once
  await r.move(st, r.steel, 'ISSUE', 60, thisMonth(1));
  const watch = invOf(d).mrc.wastageWatch; assert.ok(watch(1, TODAY) >= 1); watch(1, TODAY);
  const told = d.prepare("SELECT user_ref FROM ntf_notifications WHERE template_code = 'inv.mrc.wastage_alert' ORDER BY user_ref").all().map((x) => x.user_ref);
  assert.ok(told.includes('vqs1') && told.includes('vmgr1'), JSON.stringify(told)); assert.equal(told.length, new Set(told).size, 'once per person, site, material and month');
  // flag off: the norms again (steel has no norm here, so nothing theoretical)
  d.prepare("UPDATE core_feature_flags SET enabled = 0 WHERE key = 'ff.fixes.pack29' AND company_id = 1").run();
  const off = await r.call(qs, 'POST', `/reconciliations/${c.json.data.id}/recompute`, {}); assert.equal(off.json.data.lines.find((x) => x.itemId === r.steel).theoreticalBase, 0); assert.equal(watch(1, TODAY), 0);
});
