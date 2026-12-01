import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import '../../src/server/modules/registry.js';
import { setupCompany, startApi } from '../helpers.js';
import { todayIST } from '../../src/shared/dates.js';
import { runtimeOf } from '../../src/server/platform/runtime/index.js';

// PACK-67 (30.01, D-800): the procurement half of the money thread through the public API: store approved (two store managers) → vehicle at
// the gate against the purchase order (guard) → unloaded into the store (storekeeper) → goods receipt counted (storekeeper) → approved
// (construction manager) → stock and ledger. Seeded: masters and the approved purchase order (the requisition → RFQ → comparative statement →
// order steps are driven in proc-*.test.js; see docs/erp/threads/API_THREADS.md for what this thread does not drive yet).
const opened = []; after(async () => { for (const a of opened) await a.close(); });
let seq = 0; const key = () => ({ 'content-type': 'application/json', 'idempotency-key': `thr-${Date.now().toString(36)}-${(seq += 1)}-${Math.random().toString(36).slice(2, 8)}` });
const as = (roles, user) => ({ roles, user, company: '1' });
const guard = as('GUARD', 'tg1'); const sk = as('SK', 'tsk1'); const mgr = as('STOREMGR', 'tmgr1'); const mgr2 = as('STOREMGR', 'tmgr2'); const cm = as('CM', 'tcm1'); const acc = as('ACCMGR', 'tacc1');

test('PACK-67 procure thread: PO → gate entry → GRN → approval → stock and ledger, balances at each step', async () => {
  const api = await startApi(); opened.push(api); await setupCompany(api); const d = api.db;
  for (const [n, r] of [['tg1', 'GUARD'], ['tsk1', 'SK'], ['tmgr1', 'STOREMGR'], ['tmgr2', 'STOREMGR'], ['tcm1', 'CM'], ['tacc1', 'ACCMGR']]) d.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(n, n, JSON.stringify([r]), `${n}@example.com`);
  const call = (who, method, path, body) => api.call(method, `/api/v1/inv${path}`, { ...who, headers: key(), body });
  const act = async (who, instanceId) => { const task = (await api.call('GET', '/api/v1/workflow/tasks?mine=assigned', who)).json.data.rows.find((x) => x.instance.id === instanceId); assert.ok(task, `${who.user} has the task`); return api.call('POST', `/api/v1/workflow/tasks/${task.id}/act`, { ...who, headers: key(), body: { action: 'approve', comment: 'Checked' } }); };
  assert.equal((await api.call('GET', '/api/v1/fin/journals/options', { ...acc, headers: key() })).status, 200, 'the chart of accounts');
  const pid = Number(d.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (1, 'TH1', 'Thread tower', 'BUILDING', 'ACTIVE')").run().lastInsertRowid);
  const site = Number(d.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name, status) VALUES (1, ?, 'TH-S1', 'Thread site', 'ACTIVE')").run(pid).lastInsertRowid);
  const cat = Number(d.prepare("INSERT INTO mdm_item_categories (company_id, code, name, code_prefix, item_types_json, attribute_template_json, steward_role, category_status) VALUES (1, 'THCEM', 'Thread cement', 'THC', '[]', '[]', 'PROCMGR', 'ACTIVE')").run().lastInsertRowid);
  const cement = Number(d.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from, item_status, stock_tracked) VALUES (1, 'TH-CEM', 'Cement OPC 53', 'MATERIAL', ?, 'bag', '2026-01-01', 'ACTIVE', 1)").run(cat).lastInsertRowid);
  const vendor = Number(d.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, partner_status, steward_role, created_by) VALUES (1, 'V-TH', 'Thread Cement Ltd', 'Thread Cement', 'PRIVATE_LIMITED', 'ACTIVE', 'PROCMGR', 'test')").run().lastInsertRowid);
  const po = Number(d.prepare("INSERT INTO proc_purchase_orders (company_id, doc_no, doc_date, org_project_id, po_site_id, vendor_id, status, requested_by, created_by) VALUES (1, 'PO/TH/1', ?, ?, ?, ?, 'APPROVED', 'tpr', 'test')").run(todayIST(), pid, site, vendor).lastInsertRowid);
  const poLine = Number(d.prepare("INSERT INTO proc_po_lines (company_id, po_id, line_no, item_id, description, qty, uom, rate, balance_qty, created_by) VALUES (1, ?, 1, ?, 'Cement OPC 53', 200000, 'bag', 40000, 200000, 'test')").run(po, cement).lastInsertRowid);
  const tb = () => d.prepare("SELECT COALESCE(SUM(l.debit_paise), 0) AS dr, COALESCE(SUM(l.credit_paise), 0) AS cr FROM fin_journal_lines l JOIN fin_journals j ON j.id = l.journal_id WHERE j.company_id = 1 AND j.status = 'APPROVED'").get();
  const stock = (storeId) => d.prepare('SELECT COALESCE(SUM(qty_on_hand), 0) AS q FROM inv_balances WHERE store_id = ? AND item_id = ?').get(storeId, cement).q;
  const steps = [];
  const step = (name, check) => { steps.push(name); const t = tb(); assert.equal(t.dr, t.cr, `${name}: debits = credits`); check?.(); };

  // 1. the site store, approved by a second store manager
  const st = await call(mgr, 'POST', '/stores', { code: 'TH-ST', name: 'Thread store', type: 'SITE_STORE', projectId: pid, siteId: site, keepers: ['tsk1'] });
  assert.equal(st.status, 201, JSON.stringify(st.json)); const s = await call(mgr, 'POST', `/stores/${st.json.data.id}/submit`);
  assert.equal((await act(mgr2, s.json.data.workflowInstanceId)).status, 200); const storeId = st.json.data.id;
  step('store approved', () => assert.equal(stock(storeId), 0));
  // 2. the vehicle at the gate against the order, by the guard; unloaded into the store by the storekeeper
  const ge = await call(guard, 'POST', '/inward', { siteId: site, vehicleNo: 'TS 09 TH 1001', driverName: 'Ravi Kumar', materialDesc: 'Cement', poId: po, vendorId: vendor, challanNo: 'TH-C1', challanKg: 5000 });
  assert.equal(ge.status, 201, JSON.stringify(ge.json)); await call(guard, 'POST', `/inward/${ge.json.data.id}/submit`);
  assert.equal((await call(sk, 'POST', `/inward/${ge.json.data.id}/unloading`, { storeId })).status, 200);
  step('gate entry and unloading', () => assert.equal(stock(storeId), 0, 'unloaded is not yet received'));
  // 3. the receipt: 100 bags counted, 98 accepted
  const g = await call(sk, 'POST', '/grns', { gateInwardId: ge.json.data.id, lines: [{ poLineId: poLine, receivedQty: 100, acceptedQty: 98 }] });
  assert.equal(g.status, 201, JSON.stringify(g.json)); assert.equal(g.json.data.status, 'DRAFT');
  step('GRN counted', () => assert.equal(stock(storeId), 0, 'nothing posted before approval'));
  // 4. approved by the construction manager: stock rises by the accepted quantity; the receipt is posted to the ledger
  const sub = await call(sk, 'POST', `/grns/${g.json.data.id}/submit`); assert.equal(sub.status, 202, JSON.stringify(sub.json));
  assert.equal((await act(cm, sub.json.data.workflowInstanceId)).status, 200);
  await runtimeOf(d).bus.drain(); await runtimeOf(d).jobs.drain(); runtimeOf(d).bus.drain();
  const grn = (await call(mgr, 'GET', `/grns/${g.json.data.id}`)).json.data; assert.equal(grn.status, 'APPROVED');
  step('GRN approved', () => {
    assert.equal(stock(storeId), 98_000, '98 bags in stock');
    const pl = d.prepare('SELECT received_qty, accepted_qty, balance_qty FROM proc_po_lines WHERE id = ?').get(poLine);
    assert.deepEqual([pl.received_qty, pl.accepted_qty, pl.balance_qty], [100_000, 98_000, 100_000], 'the order sees the receipt: its balance falls by what was received (16.03 rule)');
    const posted = d.prepare("SELECT j.id FROM fin_journals j WHERE j.company_id = 1 AND j.status = 'APPROVED' AND (j.source_type LIKE 'inv%' OR j.narration LIKE '%GRN%')").all();
    assert.ok(posted.length >= 1, 'the receipt is posted to the ledger');
    const inventory = d.prepare("SELECT COALESCE(SUM(l.debit_paise), 0) - COALESCE(SUM(l.credit_paise), 0) AS b FROM fin_journal_lines l JOIN fin_journals j ON j.id = l.journal_id JOIN fin_accounts a ON a.id = l.account_id WHERE j.company_id = 1 AND j.status = 'APPROVED' AND a.code = '130001'").get().b;
    assert.equal(inventory, 98 * 40000, 'inventory at the order rate x the accepted quantity');
  });
  assert.equal(steps.length, 4);
});
