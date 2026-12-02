import { test, after } from 'node:test';
import { readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import '../src/server/modules/registry.js';
import { publishEvent } from '../src/server/platform/events/index.js';
import { runtimeOf } from '../src/server/platform/runtime/index.js';
import { migrateDown, migrateUp } from '../src/server/platform/db/index.js';
import { approve, as, generate, key, opened, phased, pm, qs, setup } from './bud-fixture.js';
import { enableFlags } from './tst-fixtures.js';
import { memoryDb } from './helpers.js';

// PACK-69 (ff.bud.pack69, ADR-823): budget control per cost code. Commitments (PO, WO) and actuals against the budget of each cost code;
// alerts at 80, 90 and 100 %, told to the project manager once, acknowledged by a manager, cleared when the figure falls back; an approved
// subcontractor bill (22.05) is posted as actual cost and consumes its work order's commitment (before PACK-69 nothing did).
after(async () => { for (const a of opened) await a.close(); });
const sys = as('SYSADM', 'bsys1');
async function ready() {
  const t = await setup(); const g = await generate(t); await phased(t, g.id); await approve(t, g.id);
  t.api.db.prepare("INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, 'bsys1', 'sys', '[\"SYSADM\"]', 'bsys1@example.com')").run();
  const code = (c) => t.api.db.prepare('SELECT id FROM fin_cost_codes WHERE code = ?').get(c).id;
  const rt = runtimeOf(t.api.db); const drain = () => { for (let i = 0; i < 6; i += 1) rt.bus.drain(); };
  return { t, g, lab: code('LAB-SKL'), mat: code('MAT-OTH'), drain };
}
const actual = (r, id, amount, over = {}) => r.t.call(sys, 'POST', '/ingest/actual', { action: 'POST', projectId: r.t.pid, sourceType: 'test_cost', sourceId: id, docRef: id, date: '2026-03-10', lines: [{ lineId: '1', wbsId: r.t.w2, costCodeId: r.lab, resourceType: 'LABOUR', qty: 1, amount, ...over }] });
const live = (r) => r.t.api.db.prepare("SELECT threshold_pct AS t, status FROM bud_cost_alerts WHERE cost_code_id = ? AND status <> 'CLEARED' ORDER BY threshold_pct").all(r.lab).map((x) => [x.t, x.status]);

test('migration 486: the alerts table goes down and comes back; one live alert per project, cost code and threshold', () => {
  const db = memoryDb();
  const after486 = readdirSync(new URL('../migrations/', import.meta.url)).filter((f) => f.endsWith('.up.sql') && f >= '20261229000486').length; // PACK-70 added 487
  assert.equal(migrateDown(db, after486).at(-1), '20261229000486_bud_cost_alerts');
  assert.equal(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'bud_cost_alerts'").get(), undefined);
  migrateUp(db);
  db.exec('PRAGMA foreign_keys = OFF');
  const ins = (st) => db.prepare("INSERT INTO bud_cost_alerts (company_id, org_project_id, cost_code_id, threshold_pct, used_pct_x4, budget_paise, committed_paise, actual_paise, raised_at, status) VALUES (1, 1, 5, 80, 810000, 100, 0, 81, 'x', ?)").run(st);
  ins('CLEARED'); ins('OPEN'); assert.throws(() => ins('ACKNOWLEDGED'), /UNIQUE/); ins('CLEARED');
  assert.throws(() => db.prepare("INSERT INTO bud_cost_alerts (company_id, org_project_id, threshold_pct, used_pct_x4, budget_paise, committed_paise, actual_paise, raised_at) VALUES (1, 1, 75, 0, 0, 0, 0, 'x')").run(), /CHECK/);
});

test('alerts at 80, 90 and 100 % of a cost code: told once, acknowledged by a manager, cleared when the figure falls back; flag off: nothing', async () => {
  const r = await ready(); const { t } = r; const db = t.api.db;
  // flag off: the routes are not there and nothing is raised
  assert.equal((await t.call(pm, 'GET', `/cost-control?projectId=${t.pid}`)).status, 404);
  assert.equal((await actual(r, 'C-0', 1000)).status, 201); r.drain();
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM bud_cost_alerts').get().n, 0, 'flag off: no alert');
  assert.equal((await t.call(sys, 'POST', '/ingest/actual', { action: 'REVERSE', projectId: t.pid, sourceType: 'test_cost', sourceId: 'C-0' })).status, 201);
  enableFlags(db, 1, ['ff.bud.pack69']);
  // LAB-SKL has ₹ 1,35,000 of budget; a work order of ₹ 1,00,000 for it is 74 %: no alert
  const wo = await t.call(sys, 'POST', '/ingest/commitment', { action: 'UPSERT', projectId: t.pid, stage: 'WO', sourceType: 'ctr_work_order', sourceId: 'WO-1', docRef: 'WO/1', lines: [{ lineId: '1', wbsId: t.w2, costCodeId: r.lab, resourceType: 'LABOUR', qty: 1, amount: 100000 }] });
  assert.equal(wo.status, 201, JSON.stringify(wo.json)); r.drain();
  const cc = (await t.call(pm, 'GET', `/cost-control?projectId=${t.pid}`)).json.data; const labRow = () => cc.rows.find((x) => x.costCodeId === r.lab);
  assert.deepEqual([labRow().budget, labRow().committed, labRow().usedPct, labRow().level], ['135000.00', '100000.00', 74.07, 'OK']);
  assert.deepEqual(live(r), []);
  // ₹ 10,000 more spent outside the work order: 81.48 %: the 80 % alert, told to the project manager
  await actual(r, 'C-1', 10000); r.drain();
  assert.deepEqual(live(r), [[80, 'OPEN']]);
  const told = () => db.prepare("SELECT COUNT(*) AS n FROM ntf_notifications WHERE template_code = 'bud.cost.threshold' AND user_ref = 'bpm1'").get().n;
  assert.equal(told(), 1, 'the project manager is told');
  await actual(r, 'C-1', 10000); r.drain(); assert.deepEqual(live(r), [[80, 'OPEN']], 'the same document again raises nothing');
  // ₹ 25,000 more: 100 %: the 90 and 100 % alerts; one message, for the highest
  await actual(r, 'C-2', 25000); r.drain();
  assert.deepEqual(live(r), [[80, 'OPEN'], [90, 'OPEN'], [100, 'OPEN']]); assert.equal(told(), 2, 'one message for the 90 and 100 % crossed together');
  const view = (await t.call(pm, 'GET', `/cost-control?projectId=${t.pid}`)).json.data.rows.find((x) => x.costCodeId === r.lab);
  assert.deepEqual([view.usedPct, view.level, view.available, view.openAlerts], [100, 'OVER', '0.00', 3]);
  // acknowledge: a manager (bud.check.view); a quantity surveyor reads but may not; stale version 409; replay; another company 404
  const list = (await t.call(qs, 'GET', `/cost-alerts?projectId=${t.pid}&status=OPEN`)); assert.equal(list.status, 200); const a100 = list.json.data.rows.find((x) => x.thresholdPct === 100);
  assert.deepEqual([a100.budget, a100.committed, a100.actual, a100.noBudget], ['135000.00', '100000.00', '35000.00', false]);
  assert.equal((await t.call(qs, 'POST', `/cost-alerts/${a100.id}/acknowledge`, { version: a100.version })).status, 403);
  assert.equal((await t.call(pm, 'POST', `/cost-alerts/${a100.id}/acknowledge`, { version: a100.version + 1 })).status, 409, 'stale version');
  assert.equal((await t.call(pm, 'POST', `/cost-alerts/${a100.id}/acknowledge`, { version: a100.version, extra: 1 })).status, 400, 'validation');
  assert.equal((await t.call(pm, 'POST', `/cost-alerts/${a100.id}/acknowledge`, {})).status, 400);
  const k = key(); const ack = await t.call(pm, 'POST', `/cost-alerts/${a100.id}/acknowledge`, { version: a100.version, note: 'Variation for extra labour raised' }, k);
  assert.equal(ack.status, 200, JSON.stringify(ack.json)); assert.deepEqual([ack.json.data.status, ack.json.data.acknowledgedBy], ['ACKNOWLEDGED', 'bpm1']);
  const replay = await t.call(pm, 'POST', `/cost-alerts/${a100.id}/acknowledge`, { version: a100.version, note: 'Variation for extra labour raised' }, k); assert.equal(replay.status, 200, 'an idempotent replay answers the same');
  assert.equal((await t.call(pm, 'POST', `/cost-alerts/${a100.id}/acknowledge`, { version: ack.json.data.version })).status, 409, 'acknowledged already');
  assert.equal((await t.api.call('POST', `/api/v1/bud/cost-alerts/${a100.id}/acknowledge`, { ...as('PM', 'bpm1', '2'), headers: key(), body: { version: 2 } })).status, 404, 'another company');
  assert.equal((await t.api.call('GET', `/api/v1/bud/cost-control?projectId=${t.pid}`, { ...as('PM', 'bpm1', '2') })).status, 404, 'another company');
  assert.ok(db.prepare("SELECT 1 FROM core_audit_log WHERE entity = 'bud_cost_alerts' AND action = 'acknowledge'").get(), 'audited');
  // the figure falls back below 90 % (the C-2 cost reversed): the 90 and 100 % alerts clear; the 80 % stays
  await t.call(sys, 'POST', '/ingest/actual', { action: 'REVERSE', projectId: t.pid, sourceType: 'test_cost', sourceId: 'C-2' }); r.drain();
  assert.deepEqual(live(r), [[80, 'OPEN']]);
  assert.deepEqual(db.prepare('SELECT threshold_pct AS t, status FROM bud_cost_alerts WHERE cost_code_id = ? AND status = ? ORDER BY threshold_pct').all(r.lab, 'CLEARED').map((x) => [x.t, x.status]), [[90, 'CLEARED'], [100, 'CLEARED']]);
  // crossed again: a new alert, the cleared one stays on record
  await actual(r, 'C-3', 25000); r.drain(); assert.deepEqual(live(r), [[80, 'OPEN'], [90, 'OPEN'], [100, 'OPEN']]);
  // cost on a cost code with no budget at all is a 100 % alert
  const none = db.prepare("SELECT id FROM fin_cost_codes WHERE id NOT IN (SELECT COALESCE(cost_code_id, 0) FROM bud_lines) AND deleted_at IS NULL LIMIT 1").get().id;
  await actual(r, 'C-4', 500, { costCodeId: none, wbsId: null, resourceType: 'OTHER' }); r.drain();
  const nb = db.prepare('SELECT threshold_pct, budget_paise FROM bud_cost_alerts WHERE cost_code_id = ?').all(none); assert.deepEqual(nb.map((x) => [x.threshold_pct, x.budget_paise]), [[100, 0]]);
});

test('an approved subcontractor bill posts its lines as actual cost and consumes the work order commitment, once', async () => {
  const r = await ready(); const { t } = r; const db = t.api.db; enableFlags(db, 1, ['ff.bud.pack69']);
  // the budget has a subcontract line for the foundations' labour: the cost code of a subcontract cost on W2 is LAB-SKL
  db.prepare("INSERT INTO bud_lines (company_id, budget_id, line_kind, wbs_id, cost_code_id, resource_type, resource_name, uom, qty, rate, amount, origin, created_by) VALUES (1, ?, 'DIRECT', ?, ?, 'SUBCONTRACT', 'Foundation labour (subcontract)', 'LS', 0, 0, 0, 'MANUAL', 'test')").run(r.g.id, t.w2, r.lab);
  db.exec('PRAGMA foreign_keys = OFF');
  const woId = Number(db.prepare("INSERT INTO ctr_work_orders (company_id, doc_no, wo_no, wo_type, org_project_id, subcontractor_id, title, start_date, end_date, status, created_by) VALUES (1, 'WO/9', 'WO-9', 'ITEM_RATE', ?, 1, 'Foundations', '2026-01-01', '2026-06-30', 'APPROVED', 'test')").run(t.pid).lastInsertRowid);
  const woItem = Number(db.prepare("INSERT INTO ctr_wo_items (company_id, wo_id, line_no, description, qty_th, amount_paise, wbs_id) VALUES (1, ?, 1, 'Excavation and PCC', 1000, 5000000, ?)").run(woId, t.w2).lastInsertRowid);
  const billId = Number(db.prepare("INSERT INTO bill_sub_bills (company_id, doc_no, bill_no, org_project_id, wo_id, subcontractor_id, seq_no, period_from, period_to, status, created_by) VALUES (1, 'SB/1', 'RA-1', ?, ?, 1, 1, '2026-03-01', '2026-03-31', 'APPROVED', 'test')").run(t.pid, woId).lastInsertRowid);
  db.prepare("INSERT INTO bill_sub_bill_items (company_id, bill_id, line_no, wo_item_id, wo_line_no, description, this_qty_th, this_amount_paise) VALUES (1, ?, 1, ?, 1, 'Excavation and PCC', 400, 2000000)").run(billId, woItem);
  db.exec('PRAGMA foreign_keys = ON');
  const c = await t.call(sys, 'POST', '/ingest/commitment', { action: 'UPSERT', projectId: t.pid, stage: 'WO', sourceType: 'ctr_work_order', sourceId: String(woId), docRef: 'WO/9', lines: [{ lineId: '1', wbsId: t.w2, resourceType: 'SUBCONTRACT', qty: 1, amount: 50000 }] });
  assert.equal(c.status, 201, JSON.stringify(c.json));
  const pub = () => { publishEvent(db, { type: 'bill.sub.approved', entity: 'bill_sub_bills', entityId: String(billId), actorId: 'test', companyId: 1, projectId: t.pid, data: { billId, docNo: 'SB/1', projectId: t.pid, woId, subcontractorId: 1, periodTo: '2026-03-31' } }); r.drain(); };
  pub();
  const a = db.prepare("SELECT amount, consumed_amount, cost_code_id, wbs_id, resource_type, actual_date FROM bud_actuals WHERE src_type = 'bill_sub_bills'").all();
  assert.deepEqual(a.map((x) => [x.amount, x.consumed_amount, x.cost_code_id, x.wbs_id, x.resource_type, x.actual_date]), [[2000000, 2000000, r.lab, t.w2, 'SUBCONTRACT', '2026-03-31']], 'the bill line is cost of LAB-SKL and consumes ₹ 20,000 of the work order');
  const w = db.prepare("SELECT amount - consumed_amount - released_amount AS open, status FROM bud_commitments WHERE src_type = 'ctr_work_order'").get(); assert.deepEqual([w.open, w.status], [3000000, 'PARTIAL']);
  pub(); assert.equal(db.prepare("SELECT COUNT(*) AS n FROM bud_actuals WHERE src_type = 'bill_sub_bills'").get().n, 1, 'the event again posts nothing');
  const row = (await t.call(pm, 'GET', `/cost-control?projectId=${t.pid}`)).json.data.rows.find((x) => x.costCodeId === r.lab);
  assert.deepEqual([row.committed, row.actual], ['30000.00', '20000.00'], 'the open work order (no cost code of its own) counts on LAB-SKL by its WBS and resource type');
  // flag off: the consumer does nothing
  db.prepare("UPDATE core_feature_flags SET enabled = 0 WHERE key = 'ff.bud.pack69'").run();
  publishEvent(db, { type: 'bill.sub.approved', entity: 'bill_sub_bills', entityId: 'x', actorId: 'test', companyId: 1, projectId: t.pid, data: { billId: billId + 1, projectId: t.pid, woId } }); r.drain();
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM bud_actuals WHERE src_type = 'bill_sub_bills'").get().n, 1);
});
