import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import '../src/server/modules/registry.js';
import { setupCompany, startApi } from './helpers.js';
import { todayIST } from '../src/shared/dates.js';
import { runtimeOf } from '../src/server/platform/runtime/index.js';
import { invOf } from '../src/server/modules/inv/index.js';

// Part 16.03: goods receipt (GRN), inspection hold, returns to vendor.
// T-01 partial acceptance after inspection updates stock correctly; excess beyond tolerance is blocked. T-02 posting creates the receipt event once.
const I = '/api/v1/inv'; const W = '/api/v1/workflow';
const opened = []; after(async () => { for (const a of opened) await a.close(); });
let seq = 0; const key = () => ({ 'content-type': 'application/json', 'idempotency-key': `grn-${Date.now().toString(36)}-${(seq += 1)}-${Math.random().toString(36).slice(2, 8)}` });
const as = (roles, user, company = '1') => ({ roles, user, company });
const guard = as('GUARD', 'ig1'); const sk = as('SK', 'isk1'); const sk2 = as('SK', 'isk2'); const mgr = as('STOREMGR', 'imgr1'); const mgr2 = as('STOREMGR', 'imgr2'); const cm = as('CM', 'icm1'); const pr = as('PROCMGR', 'ipr1'); const qce = as('QCE', 'iqc1'); const acc = as('ACCMGR', 'iacc1'); const other = as('STOREMGR', 'imgrx', '2');
const TODAY = todayIST();

async function ready() {
  const api = await startApi(); opened.push(api); await setupCompany(api); const d = api.db;
  for (const [n, r] of [['ig1', ['GUARD']], ['isk1', ['SK']], ['isk2', ['SK']], ['imgr1', ['STOREMGR']], ['imgr2', ['STOREMGR']], ['icm1', ['CM']], ['ipr1', ['PROCMGR']], ['iqc1', ['QCE']], ['iacc1', ['ACCMGR']]]) d.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(n, n, JSON.stringify(r), `${n}@example.com`);
  const pid = Number(d.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (1, 'GR1', 'Receipt tower', 'BUILDING', 'ACTIVE')").run().lastInsertRowid); const pid2 = Number(d.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (1, 'GR2', 'Other tower', 'BUILDING', 'ACTIVE')").run().lastInsertRowid);
  const site = Number(d.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name, status) VALUES (1, ?, 'GR-S1', 'Receipt site', 'ACTIVE')").run(pid).lastInsertRowid);
  const cat = Number(d.prepare("INSERT INTO mdm_item_categories (company_id, code, name, code_prefix, item_types_json, attribute_template_json, steward_role, category_status) VALUES (1, 'CEMENT', 'Cement', 'CEM', '[]', '[]', 'PROCMGR', 'ACTIVE')").run().lastInsertRowid);
  const item = (code, o = {}) => Number(d.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from, item_status, stock_tracked, batch_tracked) VALUES (1, ?, ?, 'MATERIAL', ?, 'bag', '2026-01-01', 'ACTIVE', ?, ?)").run(code, `Item ${code}`, cat, o.stock === false ? 0 : 1, o.batch ? 1 : 0).lastInsertRowid);
  const cement = item('GR-CEM'); const steel = item('GR-STL', { batch: true }); const hire = item('GR-HIRE', { stock: false });
  const vendor = Number(d.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, partner_status, steward_role, created_by) VALUES (1, 'V-GR', 'Receipt Cement Ltd', 'Receipt Cement', 'PRIVATE_LIMITED', 'ACTIVE', 'PROCMGR', 'test')").run().lastInsertRowid);
  const wbs = Number(d.prepare("INSERT INTO proj_wbs (company_id, project_id, code, name, level, weight, created_by) VALUES (1, ?, 'W1', 'Frame', 1, 0, 'test')").run(pid).lastInsertRowid);
  const po = (items) => { const id = Number(d.prepare("INSERT INTO proc_purchase_orders (company_id, doc_no, doc_date, org_project_id, po_site_id, vendor_id, status, requested_by, created_by) VALUES (1, ?, ?, ?, ?, ?, 'APPROVED', 'xic1', 'test')").run(`PO/GR/${(seq += 1)}`, TODAY, pid, site, vendor).lastInsertRowid); const lines = items.map(([it, qty, rate], i) => Number(d.prepare("INSERT INTO proc_po_lines (company_id, po_id, line_no, item_id, description, qty, uom, rate, balance_qty, wbs_id, created_by) VALUES (1, ?, ?, ?, 'Line', ?, 'bag', ?, ?, ?, 'test')").run(id, i + 1, it, qty, rate, qty, it === hire ? wbs : null).lastInsertRowid)); return { id, lines }; };
  const call = (who, method, path, body, k = key()) => api.call(method, `${I}${path}`, { ...who, headers: k, body });
  const act = async (who, instanceId, action = 'approve') => { const task = (await api.call('GET', `${W}/tasks?mine=assigned`, who)).json.data.rows.find((x) => x.instance.id === instanceId); assert.ok(task, `${who.user} has the task of instance ${instanceId}`); return api.call('POST', `${W}/tasks/${task.id}/act`, { ...who, headers: key(), body: { action, comment: action === 'approve' ? 'Fine, approved' : 'Please correct this and send again' } }); };
  const hasTask = async (who, instanceId) => (await api.call('GET', `${W}/tasks?mine=assigned`, who)).json.data.rows.some((x) => x.instance.id === instanceId);
  const store = async (code) => { const c = await call(mgr, 'POST', '/stores', { code, name: `Store ${code}`, type: 'SITE_STORE', projectId: pid, siteId: site, keepers: ['isk1'] }); assert.equal(c.status, 201, JSON.stringify(c.json)); const s = await call(mgr, 'POST', `/stores/${c.json.data.id}/submit`); assert.equal((await act(mgr2, s.json.data.workflowInstanceId)).status, 200); return c.json.data; };
  const drain = () => runtimeOf(d).bus.drain(); const events = (type) => d.prepare('SELECT payload FROM core_outbox WHERE event_type = ? ORDER BY id').all(type).map((x) => { const j = JSON.parse(x.payload); return j.data ?? j; });
  const grn = (who, body) => call(who, 'POST', '/grns', body);
  const approveGrn = async (id, who = mgr) => { const s = await call(sk, 'POST', `/grns/${id}/submit`); assert.equal(s.status, 202, JSON.stringify(s.json)); assert.equal((await act(who, s.json.data.workflowInstanceId)).status, 200); return s.json.data; };
  const bal = (storeId, itemId) => ({ ...d.prepare('SELECT COALESCE(SUM(qty_on_hand), 0) AS q, COALESCE(SUM(qty_inspection), 0) AS i FROM inv_balances WHERE store_id = ? AND item_id = ?').get(storeId, itemId) });
  return { api, d, pid, pid2, site, cement, steel, hire, vendor, wbs, po, call, act, hasTask, store, drain, events, grn, approveGrn, bal };
}
const line = (r, p, i, over = {}) => ({ poLineId: p.lines[i], receivedQty: 100, ...over });

test('T-01 FR-01 FR-03 BR-01 the receipt is made from the PO (and the gate entry); the order balance and tolerance are enforced; stock rises by the accepted quantity only when the receipt is approved', async () => {
  const r = await ready(); const st = await r.store('GR-ST'); const p = r.po([[r.cement, 100_000, 4000], [r.steel, 50_000, 7000]]);
  const pre = await r.call(sk, 'GET', `/grns/prefill?poId=${p.id}`); assert.equal(pre.status, 200, JSON.stringify(pre.json)); assert.deepEqual([pre.json.data.lines.length, pre.json.data.lines[0].balanceQty, pre.json.data.lines[0].rate], [2, 100, null], 'the storekeeper sees no rates');
  const tooMuch = await r.grn(sk, { storeId: st.id, poId: p.id, challanNo: 'C1', lines: [line(r, p, 0, { receivedQty: 106 })] }); assert.equal(tooMuch.status, 400); assert.match(JSON.stringify(tooMuch.json), /Send the excess back at the gate/);
  assert.equal((await r.grn(sk, { storeId: st.id, poId: p.id, lines: [line(r, p, 0, { acceptedQty: 120 })] })).status, 400, 'accepted is not more than received');
  assert.equal((await r.grn(sk, { storeId: st.id, poId: p.id, lines: [line(r, p, 1)] })).status, 400, 'a batch item needs its batch');
  const c = await r.grn(sk, { storeId: st.id, poId: p.id, challanNo: 'C1', challanDate: TODAY, invoiceNo: 'INV-9', lines: [line(r, p, 0, { receivedQty: 100, acceptedQty: 90 }), line(r, p, 1, { receivedQty: 50, batchNo: 'B-77', heatNo: 'H-1', mfgDate: TODAY })] }); assert.equal(c.status, 201, JSON.stringify(c.json)); const g = c.json.data;
  assert.deepEqual([g.status, g.lines[0].rejectedQty, g.lines[0].rate, g.excess, g.totalValue], ['DRAFT', 10, null, false, null], 'rejected is worked out; the keeper sees no value'); assert.equal((await r.call(mgr, 'GET', `/grns/${g.id}`)).json.data.totalValue, 90 * 4000 + 50 * 7000);
  assert.deepEqual(r.bal(st.id, r.cement), { q: 0, i: 0 }, 'nothing is posted before approval');
  const s = await r.call(sk, 'POST', `/grns/${g.id}/submit`); assert.equal(s.status, 202); assert.equal(await r.hasTask(sk, s.json.data.workflowInstanceId), false, 'the maker does not approve'); assert.equal(await r.hasTask(pr, s.json.data.workflowInstanceId), false, 'no excess: the procurement manager is not needed'); assert.equal((await r.act(cm, s.json.data.workflowInstanceId)).status, 200, 'the construction manager approves too');
  assert.deepEqual(r.bal(st.id, r.cement), { q: 90_000, i: 0 }, 'the accepted 90, not the received 100'); assert.deepEqual(r.bal(st.id, r.steel), { q: 50_000, i: 0 });
  await r.drain(); const ev = r.events('inv.grn.posted'); assert.equal(ev.length, 1); assert.deepEqual([ev[0].poId, ev[0].lines.length, ev[0].lines[0].acceptedQty], [p.id, 2, 90]);
  const pl = r.d.prepare('SELECT received_qty, accepted_qty, balance_qty FROM proc_po_lines WHERE id = ?').get(p.lines[0]); assert.deepEqual([pl.received_qty, pl.accepted_qty, pl.balance_qty], [100_000, 90_000, 0], 'the order sees the receipt');
  const got = (await r.call(mgr, 'GET', `/grns/${g.id}`)).json.data; assert.equal(got.status, 'APPROVED'); assert.equal(got.postings.length, 2); assert.equal(got.lines[1].batchNo, 'B-77');
  // an excess within the tolerance (5%) needs the procurement manager; the order is already received in full, so use the second line: 50 ordered, 52 received
  const p2 = r.po([[r.cement, 100_000, 4000]]); const e = (await r.grn(sk, { storeId: st.id, poId: p2.id, lines: [line(r, p2, 0, { receivedQty: 104 })] })).json.data; assert.equal(e.excess, true); const es = await r.call(sk, 'POST', `/grns/${e.id}/submit`); assert.equal((await r.act(mgr, es.json.data.workflowInstanceId)).status, 200);
  assert.equal((await r.call(mgr, 'GET', `/grns/${e.id}`)).json.data.status, 'SUBMITTED', 'the excess waits for the procurement manager'); assert.equal((await r.act(pr, es.json.data.workflowInstanceId)).status, 200); assert.equal((await r.call(mgr, 'GET', `/grns/${e.id}`)).json.data.status, 'APPROVED');
});

test('FR-02 inspection hold: the accepted quantity waits in the inspection stock; quality control passes part and fails part; the failed quantity stays held; the receipt is looked at by QC only', async () => {
  const r = await ready(); const st = await r.store('GR-ST'); const p = r.po([[r.cement, 200_000, 4000]]);
  const g = (await r.grn(sk, { storeId: st.id, poId: p.id, lines: [line(r, p, 0, { receivedQty: 100, inspectionRequired: true })] })).json.data; assert.equal(g.lines[0].inspectionStatus, 'PENDING'); await r.approveGrn(g.id);
  assert.deepEqual(r.bal(st.id, r.cement), { q: 100_000, i: 100_000 }, 'on hand 100, all of it under inspection'); const free = (await r.call(mgr, 'GET', '/balances')).json.data[0]; assert.deepEqual([free.onHand, free.inspection], [100, 100]);
  assert.equal((await r.call(sk, 'POST', `/grns/${g.id}/inspection`, { results: [{ lineId: g.lines[0].id, passedQty: 10 }] })).status, 403, 'the storekeeper does not release'); assert.equal((await r.call(qce, 'POST', `/grns/${g.id}/inspection`, { results: [{ lineId: g.lines[0].id, passedQty: 90, failedQty: 20 }] })).status, 400, 'only 100 is under inspection');
  const a = await r.call(qce, 'POST', `/grns/${g.id}/inspection`, { results: [{ lineId: g.lines[0].id, passedQty: 60, failedQty: 40, note: 'cracked bags' }] }); assert.equal(a.status, 200, JSON.stringify(a.json)); const l = a.json.data.lines[0]; assert.deepEqual([l.releasedQty, l.qcRejectedQty, l.inspectionStatus, l.returnableQty], [60, 40, 'PARTIAL', 40]);
  assert.deepEqual(r.bal(st.id, r.cement), { q: 100_000, i: 40_000 }, 'on hand 100, 40 still held: 60 free'); await r.drain(); const ins = r.events('inv.grn.inspected'); assert.deepEqual([ins.length, ins[0].lines[0].passedQty, ins[0].lines[0].failedQty], [1, 60, 40]);
  const proc = (await r.call(pr, 'GET', `/grns/${g.id}`)).json.data; assert.equal(proc.lines[0].qcRejectedQty, 40, 'procurement sees the failure'); assert.equal((await r.call(qce, 'POST', `/grns/${g.id}/amend`, { reason: 'wrong invoice number' })).status, 403);
  // partial acceptance: a second sitting passes 0 and fails nothing more; nothing is left to decide
  assert.equal((await r.call(qce, 'POST', `/grns/${g.id}/inspection`, { results: [{ lineId: g.lines[0].id, passedQty: 1 }] })).status, 400); assert.equal((await r.call(qce, 'GET', `/grns/${g.id}`)).json.data.can.inspect, false);
  const sm = await r.call(mgr, 'GET', '/grns/summary'); assert.equal(sm.json.data.inspectionPending, 0);
});

test('FR-05 return to vendor: what was rejected at the store and what failed inspection goes back; the approval takes the failed stock out, raises the vendor-return gate pass and triggers the debit note; a repeated approval does nothing', async () => {
  const r = await ready(); const st = await r.store('GR-ST'); const p = r.po([[r.cement, 200_000, 4000]]);
  const g = (await r.grn(sk, { storeId: st.id, poId: p.id, lines: [line(r, p, 0, { receivedQty: 100, acceptedQty: 90, inspectionRequired: true })] })).json.data; await r.approveGrn(g.id); await r.call(qce, 'POST', `/grns/${g.id}/inspection`, { results: [{ lineId: g.lines[0].id, passedQty: 50, failedQty: 40 }] });
  assert.equal((await r.call(sk, 'POST', '/rtvs', { grnId: g.id, reason: 'Damaged on arrival', lines: [{ grnLineId: g.lines[0].id, qty: 60 }] })).status, 400, 'only 10 rejected at the store and 40 failed: 50'); assert.equal((await r.call(qce, 'POST', '/rtvs', { grnId: g.id, reason: 'Damaged on arrival', lines: [{ grnLineId: g.lines[0].id, qty: 5 }] })).status, 403);
  const c = await r.call(sk, 'POST', '/rtvs', { grnId: g.id, reason: 'Damaged on arrival', lines: [{ grnLineId: g.lines[0].id, qty: 50 }] }); assert.equal(c.status, 201, JSON.stringify(c.json)); const rv = c.json.data; assert.deepEqual([rv.status, rv.totalValue, rv.lines[0].fromStock], ['DRAFT', null, 40]); assert.equal((await r.call(mgr, 'GET', `/rtvs/${rv.id}`)).json.data.totalValue, 50 * 4000);
  assert.equal((await r.call(sk, 'POST', '/rtvs', { grnId: g.id, reason: 'Another try', lines: [{ grnLineId: g.lines[0].id, qty: 1 }] })).status, 400, 'the rest is on the open return');
  const s = await r.call(sk, 'POST', `/rtvs/${rv.id}/submit`); assert.equal(s.status, 202, JSON.stringify(s.json)); assert.equal(await r.hasTask(mgr, s.json.data.workflowInstanceId), false, 'the procurement manager approves, not the store manager'); assert.deepEqual(r.bal(st.id, r.cement), { q: 90_000, i: 40_000 }, 'nothing leaves before approval');
  assert.equal((await r.act(pr, s.json.data.workflowInstanceId)).status, 200); const done = (await r.call(pr, 'GET', `/rtvs/${rv.id}`)).json.data; assert.deepEqual([done.status, done.debitNote, done.gatePassNo?.startsWith('GPS/')], ['APPROVED', 'TRIGGERED', true]);
  assert.deepEqual(r.bal(st.id, r.cement), { q: 50_000, i: 0 }, 'the 40 failed left the stock; the 10 rejected at the store never entered it'); const gl = (await r.call(mgr, 'GET', `/grns/${g.id}`)).json.data; assert.deepEqual([gl.lines[0].returnedQty, gl.lines[0].returnableQty], [50, 0]);
  const pass = (await r.call(sk, 'GET', `/passes/${done.gatePassId}`)).json.data; assert.deepEqual([pass.type, pass.status, pass.referenceId], ['VENDOR_RETURN', 'DRAFT', rv.docNo]); await r.drain(); const ev = r.events('inv.rtv.posted'); assert.deepEqual([ev.length, ev[0].debitNote, ev[0].totalValue], [1, true, 200_000]);
  const before = r.d.prepare('SELECT COUNT(*) AS n FROM inv_stock_ledger').get().n; invOf(r.d).rtvDecide({ docId: String(rv.id), status: 'APPROVED' }, pr, 'APPROVED'); await r.drain(); assert.equal(r.d.prepare('SELECT COUNT(*) AS n FROM inv_stock_ledger').get().n, before, 'a repeated approval posts nothing'); assert.equal(r.events('inv.rtv.posted').length, 1);
  assert.equal((await r.call(sk, 'POST', `/rtvs/${rv.id}/amend`)).status, 403); assert.equal((await r.call(mgr, 'POST', `/rtvs/${rv.id}/amend`)).status, 422); assert.equal((await r.call(pr, 'GET', `/rtvs/${rv.id}/print`)).status, 200);
});

test('T-02 FR-06 posting creates the receipt event once and the order receipt once, whatever is replayed', async () => {
  const r = await ready(); const st = await r.store('GR-ST'); const p = r.po([[r.cement, 100_000, 4000]]); const g = (await r.grn(sk, { storeId: st.id, poId: p.id, lines: [line(r, p, 0)] })).json.data;
  const k = key(); const s1 = await r.call(sk, 'POST', `/grns/${g.id}/submit`, undefined, k); const s2 = await r.call(sk, 'POST', `/grns/${g.id}/submit`, undefined, k); assert.deepEqual([s1.status, s2.status, s2.json.data.workflowInstanceId], [202, 202, s1.json.data.workflowInstanceId], 'an idempotent replay');
  assert.equal((await r.call(sk, 'POST', `/grns/${g.id}/submit`)).status, 422, 'already submitted'); assert.equal((await r.act(mgr, s1.json.data.workflowInstanceId)).status, 200); const decide = invOf(r.d).grnDecide;
  decide({ docId: String(g.id), status: 'APPROVED' }, mgr, 'APPROVED'); decide({ docId: String(g.id), status: 'APPROVED' }, mgr, 'APPROVED'); await r.drain(); await r.drain();
  assert.equal(r.events('inv.grn.posted').length, 1, 'one receipt event'); assert.equal(r.d.prepare('SELECT COUNT(*) AS n FROM proc_po_receipts WHERE grn_ref = ?').get((await r.call(mgr, 'GET', `/grns/${g.id}`)).json.data.docNo).n, 1, 'one receipt on the order'); assert.deepEqual(r.bal(st.id, r.cement), { q: 100_000, i: 0 });
  assert.equal(r.d.prepare("SELECT COUNT(*) AS n FROM inv_stock_ledger WHERE source_type = 'inv_grn_line'").get().n, 1, 'one ledger entry'); const rate = r.d.prepare("SELECT rate FROM inv_stock_ledger WHERE source_type = 'inv_grn_line'").get().rate; assert.equal(rate, 4000, 'BR-03 the rate of the order');
  // the order is received in full: closed, and a second receipt against it is refused
  assert.equal(r.d.prepare('SELECT status FROM proc_purchase_orders WHERE id = ?').get(p.id).status, 'CLOSED'); assert.equal((await r.grn(sk, { storeId: st.id, poId: p.id, lines: [line(r, p, 0, { receivedQty: 1 })] })).status, 422);
});

test('FR-04 FR-07 a non-stock item is charged to its WBS and moves no stock; photos and certificates are files of the receipt; a receipt without an order is an emergency with a reason; the gate entry is linked', async () => {
  const r = await ready(); const st = await r.store('GR-ST'); const p = r.po([[r.hire, 10_000, 50_000]]);
  assert.equal((await r.grn(sk, { storeId: st.id, poId: p.id, lines: [{ poLineId: p.lines[0], receivedQty: 10 }] })).status, 201, 'the order line carries the WBS'); const bad = r.po([[r.hire, 10_000, 50_000]]); r.d.prepare('UPDATE proc_po_lines SET wbs_id = NULL WHERE po_id = ?').run(bad.id);
  assert.equal((await r.grn(sk, { storeId: st.id, poId: bad.id, lines: [{ poLineId: bad.lines[0], receivedQty: 10 }] })).status, 400, 'a non-stock item needs a WBS or a cost code'); const ok = await r.grn(sk, { storeId: st.id, poId: bad.id, lines: [{ poLineId: bad.lines[0], receivedQty: 10, wbsId: r.wbs }] }); assert.equal(ok.status, 201, JSON.stringify(ok.json)); const g = ok.json.data; assert.equal(g.lines[0].directCharge, true);
  await r.approveGrn(g.id); await r.drain(); assert.equal(r.d.prepare('SELECT COUNT(*) AS n FROM inv_balances').get().n, 0, 'no stock moved'); const ev = r.events('inv.grn.posted').at(-1); assert.deepEqual([ev.lines[0].directCharge, ev.lines[0].wbsId, ev.lines[0].ledgerNo], [true, r.wbs, null]);
  const file = (entityId) => Number(r.d.prepare("INSERT INTO core_files (company_id, storage_key, original_name, extension, mime, category, size_bytes, sha256, scan_status, linked_entity, linked_id, created_by) VALUES (1, ?, 'cert.jpg', 'jpg', 'image/jpeg', 'image', 10, 'abc', 'CLEAN', 'inv_grn', ?, 'isk1')").run(`k${(seq += 1)}`, entityId).lastInsertRowid);
  const pc = r.po([[r.cement, 100_000, 4000]]); const g2 = (await r.grn(sk, { storeId: st.id, poId: pc.id, lines: [line(r, pc, 0)] })).json.data; const f = file(g2.id); const ph = await r.call(sk, 'POST', `/grns/${g2.id}/photos`, { fileId: f, kind: 'MATERIAL' }); assert.equal(ph.status, 200, JSON.stringify(ph.json)); assert.equal(ph.json.data.photos[0].name, 'cert.jpg');
  assert.equal((await r.call(sk, 'POST', `/grns/${g2.id}/photos`, { fileId: file(99999), kind: 'MATERIAL' })).status, 422, 'a file of another record'); assert.equal((await r.call(sk, 'POST', `/grns/${g2.id}/certificates`, { lineId: g2.lines[0].id, fileId: f })).json.data.lines[0].certName, 'cert.jpg');
  // without an order: emergency path
  const noPo = { storeId: st.id, vendorId: r.vendor, lines: [{ itemId: r.cement, rate: 40, receivedQty: 10 }] }; assert.equal((await r.grn(sk, noPo)).status, 400, 'a receipt is against an order'); assert.equal((await r.grn(sk, { ...noPo, emergency: true, emergencyWhy: 'Vendor truck came with an urgent top-up' })).status, 403, 'the keeper has no emergency right');
  assert.equal((await r.grn(mgr, { ...noPo, emergency: true, emergencyWhy: 'short' })).status, 400); const em = await r.grn(mgr, { ...noPo, emergency: true, emergencyWhy: 'Vendor truck came with an urgent top-up' }); assert.equal(em.status, 201, JSON.stringify(em.json)); assert.deepEqual([em.json.data.emergency, em.json.data.poNo], [true, null]);
  const es = await r.call(mgr, 'POST', `/grns/${em.json.data.id}/submit`); assert.equal((await r.act(cm, es.json.data.workflowInstanceId)).status, 200); assert.equal((await r.call(mgr, 'GET', `/grns/${em.json.data.id}`)).json.data.status, 'SUBMITTED', 'the procurement manager decides a receipt without an order'); assert.equal((await r.act(pr, es.json.data.workflowInstanceId)).status, 200);
  // from the gate entry
  const gp = r.po([[r.cement, 100_000, 4000]]); const ge = (await r.call(guard, 'POST', '/inward', { siteId: r.site, vehicleNo: 'MH 12 AB 1', driverName: 'Ravi Kumar', materialDesc: 'Cement', poId: gp.id, vendorId: r.vendor, challanNo: 'GC-1', challanKg: 5000 })).json.data; await r.call(guard, 'POST', `/inward/${ge.id}/submit`);
  assert.equal((await r.grn(sk, { gateInwardId: ge.id, lines: [line(r, gp, 0)] })).status, 422, 'the vehicle is not unloaded yet'); await r.call(sk, 'POST', `/inward/${ge.id}/unloading`, { storeId: st.id }); const rd = await r.call(sk, 'GET', '/grns/ready'); assert.deepEqual(rd.json.data.map((x) => x.docNo), [ge.docNo]);
  const pre = (await r.call(sk, 'GET', `/grns/prefill?gateInwardId=${ge.id}`)).json.data; assert.deepEqual([pre.storeId, pre.poId, pre.challanNo, pre.lines.length], [st.id, gp.id, 'GC-1', 1]); const gg = await r.grn(sk, { gateInwardId: ge.id, lines: [line(r, gp, 0)] }); assert.equal(gg.status, 201, JSON.stringify(gg.json)); assert.equal(gg.json.data.gateNo, ge.docNo);
  assert.equal((await r.grn(sk, { gateInwardId: ge.id, lines: [line(r, gp, 0)] })).status, 409, 'one receipt for a gate entry'); assert.equal((await r.call(sk, 'GET', '/grns/ready')).json.data.length, 0);
});

test('AC-03 AC-04 who sees and does what: the keeper sees no values, accounts reads with them, QC only inspects, another store and another company see nothing, the flag switches it off, a posted receipt is locked', async () => {
  const r = await ready(); const st = await r.store('GR-ST'); const p = r.po([[r.cement, 100_000, 4000]]); const g = (await r.grn(sk, { storeId: st.id, poId: p.id, lines: [line(r, p, 0)] })).json.data;
  assert.equal((await r.call(sk2, 'POST', '/grns', { storeId: st.id, poId: p.id, lines: [line(r, p, 0)] })).status, 404, 'a keeper of another store does not receive here'); assert.equal((await r.call(guard, 'POST', '/grns', { storeId: st.id, poId: p.id, lines: [line(r, p, 0)] })).status, 403); assert.equal((await r.call(other, 'GET', `/grns/${g.id}`)).status, 404, 'another company');
  assert.equal((await r.call(qce, 'GET', `/grns/${g.id}`)).status, 200); assert.equal((await r.call(qce, 'POST', '/grns', { storeId: st.id, poId: p.id, lines: [line(r, p, 0)] })).status, 403); assert.equal((await r.call(acc, 'GET', `/grns/${g.id}`)).json.data.totalValue, 100 * 4000, 'accounts sees the value'); assert.equal((await r.call(acc, 'POST', `/grns/${g.id}/submit`)).status, 403);
  assert.equal((await r.call(sk, 'PATCH', `/grns/${g.id}`, { status: 'APPROVED' })).status, 400, 'the status is not a field'); assert.equal((await r.call(sk, 'PATCH', `/grns/${g.id}`, { invoiceNo: 'I-1', rowVersion: 99 })).status, 409, 'optimistic locking'); assert.equal((await r.call(sk, 'PATCH', `/grns/${g.id}`, { invoiceNo: 'I-1' })).json.data.invoiceNo, 'I-1');
  const sub = await r.approveGrn(g.id); assert.ok(sub.workflowInstanceId); assert.equal((await r.call(sk, 'PATCH', `/grns/${g.id}`, { invoiceNo: 'I-2' })).status, 409, 'a posted receipt is locked'); assert.equal((await r.call(sk, 'POST', `/grns/${g.id}/cancel`, { reason: 'changed my mind' })).status, 422); assert.equal((await r.call(sk, 'DELETE', `/grns/${g.id}`)).status, 409);
  assert.equal((await r.call(sk, 'POST', `/grns/${g.id}/amend`, { reason: 'wrong invoice no' })).status, 403); const am = await r.call(mgr, 'POST', `/grns/${g.id}/amend`, { reason: 'the invoice number was mistyped', invoiceNo: 'I-3' }); assert.deepEqual([am.status, am.json.data.invoiceNo, am.json.data.amendmentNo], [200, 'I-3', 1]);
  const h = (await r.call(mgr, 'GET', `/grns/${g.id}/history`)).json.data; assert.ok(h.approvals.length >= 2 && h.audit.some((x) => x.action === 'amend')); assert.equal((await r.call(sk, 'GET', `/grns/${g.id}/print`)).status, 200); { const lr = await r.call(sk, 'GET', '/grns?pageSize=10'); assert.equal(lr.status, 200, JSON.stringify(lr.json).slice(0, 400)); assert.equal(lr.json.data[0].docNo, g.docNo); }
  const g3 = (await r.grn(sk, { storeId: st.id, poId: p.id, lines: [line(r, p, 0, { receivedQty: 1 })] })).json; assert.equal(g3.error ? 'x' : 'ok', 'ok'); const imp = await r.call(mgr, 'POST', '/grns/import', { rows: [{ storeCode: 'GR-ST', poNo: r.d.prepare('SELECT doc_no FROM proc_purchase_orders WHERE id = ?').get(p.id).doc_no, itemCode: 'GR-CEM', challanNo: 'IMP-1', receivedQty: 5 }] }); assert.equal(imp.status, 201, JSON.stringify(imp.json));
  assert.equal((await r.call(mgr, 'POST', '/grns/import', { rows: [{ storeCode: 'NOPE', poNo: 'x', itemCode: 'y', receivedQty: 1 }] })).status, 400, 'all or nothing'); r.d.prepare("UPDATE core_feature_flags SET enabled = 0 WHERE key = 'ff.inv.p1603'").run(); assert.equal((await r.call(sk, 'GET', '/grns')).status, 404, 'the flag is off'); assert.equal((await r.call(sk, 'GET', '/stores')).status, 200, '16.01 is not affected');
});

test('F01-1 a receipt into a site store is the project cost and consumes the order commitment; a return to vendor takes back what left the stock; a central store receipt is not yet cost, but a direct charge is', async () => {
  const r = await ready(); const st = await r.store('GR-BUD'); const p = r.po([[r.cement, 100_000, 4000]]);
  // the order's commitment, as the approved order puts it in the ledger: 100 bags at Rs 40, line 1
  const cid = Number(r.d.prepare("INSERT INTO bud_commitments (company_id, org_project_id, resource_type, stage, doc_ref, qty, amount, status, commit_date, src_type, src_id, src_line_id, project_id, created_by, source_type) VALUES (1, ?, 'MATERIAL', 'PO', 'PO/GR', 100000, 400000, 'OPEN', ?, 'proc_po', ?, '1', ?, 'test', 'test')").run(r.pid, TODAY, String(p.id), r.pid).lastInsertRowid);
  const g = (await r.grn(sk, { storeId: st.id, poId: p.id, lines: [line(r, p, 0, { receivedQty: 90, acceptedQty: 90, inspectionRequired: true })] })).json.data; await r.approveGrn(g.id); await r.drain();
  const actual = () => ({ ...r.d.prepare("SELECT amount, qty, consumed_amount, commitment_id, org_project_id FROM bud_actuals WHERE src_type = 'inv_grn' AND src_id = ?").get(String(g.id)) });
  const commitment = () => ({ ...r.d.prepare('SELECT consumed_amount, status FROM bud_commitments WHERE id = ?').get(cid) });
  assert.deepEqual(actual(), { amount: 360000, qty: 90000, consumed_amount: 360000, commitment_id: cid, org_project_id: r.pid }, 'the 90 bags accepted, Rs 3,600, against the order line');
  assert.deepEqual(commitment(), { consumed_amount: 360000, status: 'PARTIAL' }, 'Rs 400 of the order is still committed');
  await r.drain(); assert.equal(r.d.prepare("SELECT COUNT(*) AS n FROM bud_actuals WHERE src_type = 'inv_grn'").get().n, 1, 'recorded once');
  // 40 fail inspection and go back to the vendor
  await r.call(qce, 'POST', `/grns/${g.id}/inspection`, { results: [{ lineId: g.lines[0].id, passedQty: 50, failedQty: 40 }] });
  const rv = (await r.call(sk, 'POST', '/rtvs', { grnId: g.id, reason: 'Damaged on arrival', lines: [{ grnLineId: g.lines[0].id, qty: 40 }] })).json.data; const s = await r.call(sk, 'POST', `/rtvs/${rv.id}/submit`); assert.equal((await r.act(pr, s.json.data.workflowInstanceId)).status, 200); await r.drain();
  assert.deepEqual(actual(), { amount: 200000, qty: 50000, consumed_amount: 200000, commitment_id: cid, org_project_id: r.pid }, 'Rs 1,600 for the 40 returned bags came off');
  assert.deepEqual(commitment(), { consumed_amount: 200000, status: 'PARTIAL' }, 'the order is open again for the replacement');
  assert.equal(r.d.prepare("SELECT COUNT(*) AS n FROM bud_commitment_log WHERE commitment_id = ? AND action = 'UNCONSUMED' AND ref_type = 'inv_rtv'").get(cid).n, 1);
  // a central warehouse belongs to no project: its receipt is not yet anyone's cost; a non-stock line charged to its WBS is, at the receipt
  const c = await r.call(mgr, 'POST', '/stores', { code: 'GR-CW', name: 'Central warehouse', type: 'CENTRAL_WAREHOUSE', keepers: ['isk1'] }); assert.equal(c.status, 201, JSON.stringify(c.json));
  const cs = await r.call(mgr, 'POST', `/stores/${c.json.data.id}/submit`); assert.equal((await r.act(mgr2, cs.json.data.workflowInstanceId)).status, 200);
  const p2 = r.po([[r.cement, 10_000, 4000], [r.hire, 1_000, 500_000]]);
  const g2 = (await r.grn(sk, { storeId: c.json.data.id, poId: p2.id, lines: [line(r, p2, 0, { receivedQty: 10 }), line(r, p2, 1, { receivedQty: 1 })] })); assert.equal(g2.status, 201, JSON.stringify(g2.json)); await r.approveGrn(g2.json.data.id); await r.drain();
  const rows = r.d.prepare("SELECT src_line_id, amount, wbs_id FROM bud_actuals WHERE src_type = 'inv_grn' AND src_id = ?").all(String(g2.json.data.id));
  assert.deepEqual(rows.map((x) => [x.amount, x.wbs_id]), [[500000, r.wbs]], 'only the direct charge, Rs 5,000 on its WBS; the cement waits for its issue');
});

// PACK-66 (ff.field.pack66, D-674): the GRN at the gate, counted offline. The phone keeps the unloaded vehicles waiting for a receipt (master
// grn_ready); the count made without a connection is a command that becomes a DRAFT receipt through 16.03 when it syncs; replaying it makes
// nothing twice; a second count for the same vehicle is refused (server wins); an edit offline of a draft changed meanwhile is a field conflict.
test('PACK-66 D-674 the GRN count at the gate works offline: master, sync, replay, server wins on a second count, field conflict on an edit', async () => {
  const r = await ready(); const st = await r.store('GR-ST');
  const O = '/api/v1/off'; let k = 0; const ok = () => ({ 'content-type': 'application/json', 'idempotency-key': `off66-${Date.now()}-${(k += 1)}` });
  const off = (who, method, path, body) => r.api.call(method, `${O}${path}`, { ...who, headers: ok(), body });
  const cmd = (over) => ({ id: `cmd-grn-${Date.now().toString(36)}-${(k += 1)}`, seq: k, type: 'grn_count', op: 'create', createdAt: new Date().toISOString(), ...over });
  const gp = r.po([[r.cement, 100_000, 4000]]);
  const ge = (await r.call(guard, 'POST', '/inward', { siteId: r.site, vehicleNo: 'TS 09 AB 1234', driverName: 'Ravi Kumar', materialDesc: 'Cement', poId: gp.id, vendorId: r.vendor, challanNo: 'GC-66', challanKg: 5000 })).json.data;
  await r.call(guard, 'POST', `/inward/${ge.id}/submit`); await r.call(sk, 'POST', `/inward/${ge.id}/unloading`, { storeId: st.id });
  assert.equal((await off(sk, 'POST', '/devices', { deviceId: 'device-gate-0001', name: 'Gate phone', platform: 'Android' })).status, 201);
  // flag off: the master is empty and a count is refused
  let m = (await off(sk, 'GET', '/masters')).json.data;
  assert.deepEqual(m.masters.grn_ready?.rows ?? [], []);
  assert.equal(m.forms.find((f) => f.code === 'grn_count').conflictRule, 'FIELD_MERGE');
  const lines = [{ poLineId: gp.lines[0], receivedQty: '98', acceptedQty: '96' }];
  const sync = (commands) => off(sk, 'POST', '/sync', { deviceId: 'device-gate-0001', deviceTime: new Date().toISOString(), commands });
  const refused = (await sync([cmd({ values: { gateInwardId: ge.id, lines } })])).json.data.results[0];
  assert.equal(refused.status, 'REJECTED'); assert.match(refused.error, /not switched on/);
  r.d.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.field.pack66', 1, 'PACK-66', 0, 1)").run();
  m = (await off(sk, 'GET', '/masters')).json.data;
  const ready66 = m.masters.grn_ready.rows; assert.equal(ready66.length, 1); assert.deepEqual([ready66[0].docNo, ready66[0].lines[0].balanceQty, ready66[0].challanNo], [ge.docNo, 100, 'GC-66']);
  // the count made offline, synced: a DRAFT receipt with the counted quantities
  const c1 = cmd({ values: { gateInwardId: ge.id, challanNo: 'GC-66', lines } });
  const res = (await sync([c1])).json.data.results[0]; assert.equal(res.status, 'APPLIED', JSON.stringify(res));
  const g = (await r.call(sk, 'GET', `/grns/${res.entityId}`)).json.data;
  assert.deepEqual([g.status, g.gateNo, g.lines[0].receivedQty, g.lines[0].acceptedQty, g.lines[0].rejectedQty], ['DRAFT', ge.docNo, 98, 96, 2]);
  assert.equal(r.d.prepare('SELECT source_type FROM inv_grns WHERE id = ?').get(g.id).source_type, 'off_command');
  // the same command again is the same receipt; a second count of the same vehicle is refused (the server wins)
  assert.equal((await sync([c1])).json.data.results[0].entityId, res.entityId);
  const second = (await sync([cmd({ values: { gateInwardId: ge.id, lines } })])).json.data.results[0];
  assert.equal(second.status, 'REJECTED'); assert.match(second.error, /already made for this gate entry/);
  assert.equal(r.d.prepare('SELECT COUNT(*) AS n FROM inv_grns WHERE gate_inward_id = ? AND deleted_at IS NULL').get(ge.id).n, 1);
  // validation on the phone's rules: no lines, a zero count
  assert.equal((await sync([cmd({ values: { gateInwardId: ge.id, lines: [] } })])).json.data.results[0].status, 'REJECTED');
  // an offline edit of the draft that the store manager changed meanwhile: the challan merges, the line both changed is a conflict
  const base = (await r.call(sk, 'GET', `/grns/${g.id}`)).json.data;
  assert.equal((await r.call(sk, 'PATCH', `/grns/${g.id}`, { challanNo: 'GC-66A', lines: [{ poLineId: gp.lines[0], receivedQty: 97, acceptedQty: 97 }], rowVersion: base.rowVersion })).status, 200);
  const edit = (await sync([cmd({ op: 'update', entityId: String(g.id), baseVersion: base.rowVersion, baseValues: { challanNo: 'GC-66', lines: [{ poLineId: gp.lines[0], receivedQty: 98, acceptedQty: 96 }] }, values: { lines: [{ poLineId: gp.lines[0], receivedQty: '99', acceptedQty: '99' }] } })])).json.data.results[0];
  assert.equal(edit.status, 'CONFLICT', JSON.stringify(edit));
  // the storekeeper of another company sees nothing
  assert.equal((await r.call(other, 'GET', `/grns/${g.id}`)).status, 404);
});
