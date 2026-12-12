import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { U as BASE, approvedContract, as, fill, key, ready } from './ctr-helpers.js';
import { apOf } from '../src/server/modules/fin/index.js';
import { billOf } from '../src/server/modules/bill/index.js';

// Part 22.05: the joint measurement of a subcontractor's work against its work order (signed by the subcontractor, verified by someone else), the bill from the verified measurements with previous + this = cumulative, every recovery of the other modules as a deduction (T-01), the compliance hold that stops the approval, the approval bands, the back-to-back warning and the handoff to the payables.
const U = { ...BASE, mse: as('SE', 'mse1'), qs2: as('QS', 'qs2'), sub: as('SUBCO', 'sub1'), com2b: as('COMMGR', 'com2') };
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const day = (n) => new Date(Date.now() + 5.5 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
const B = '/api/v1/bill'; const C = '/api/v1/ctr';
async function world(o = {}) {
  const r = await ready(opened); const d = r.d; const bc = (who, method, path, body, k = key()) => r.api.call(method, `${B}${path}`, { ...who, headers: k, body });
  for (const [u, role] of [['mse1', 'SE'], ['qs2', 'QS'], ['sub1', 'SUBCO']]) d.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(u, u, JSON.stringify([role]), `${u}@example.com`);
  const k = await approvedContract(r); const sub = Number(d.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, partner_status, steward_role, created_by) VALUES (1, 'SUB1', 'Shree Earthworks', 'Shree', 'PARTNERSHIP', 'ACTIVE', 'PROCMGR', 'test')").run().lastInsertRowid); fill(d, 'mdm_partner_roles', { company_id: 1, partner_id: sub, partner_role: 'SUBCONTRACTOR' });
  const ver = fill(d, 'proj_boq_versions', { company_id: 1, org_project_id: r.A, vtype: 'CONTRACT', version_no: 1, name: 'Contract BOQ', status: 'APPROVED' }); const line = (code, rate) => fill(d, 'proj_boq_lines', { company_id: 1, version_id: ver, line_kind: 'ITEM', item_code: code, description: `Item ${code}`, uom: 'cum', qty: 1_000_000, rate, amount: 0 }); const cl1 = line('1.1', 10_000_000); const cl2 = line('1.2', 5_000_000);
  const q1 = o.q1 ?? 100; const r1 = o.r1 ?? 800;
  const woBody = { projectId: r.A, woNo: `WO-${Math.random().toString(36).slice(2, 7)}`, woType: 'ITEM_RATE', contractId: k.id, subcontractorId: sub, selectionKind: 'NEGOTIATED', justification: 'Only local party with the plant', title: 'Earthwork in embankment', startDate: day(0), endDate: day(180), retentionPct: 5, sdPct: 2.5, advancePct: 10, advanceRecoveryPct: 20, tdsSection: '194C', gstMode: o.gstMode ?? 'FORWARD', gstPct: 18, paymentDays: 30, ldPct: 0.5, ldCapPct: 10, safetyPenalty: 5000, items: [{ itemKind: 'BOQ', boqLineId: cl1, clientBoqLineId: cl1, description: 'Earthwork in embankment', uom: 'cum', qty: q1, rate: r1 }, { itemKind: 'BOQ', boqLineId: cl2, clientBoqLineId: cl2, description: 'Backfill', uom: 'cum', qty: 200, rate: 400 }], freeIssue: [] };
  const c = await r.call(U.com, 'POST', '/work-orders', woBody); assert.equal(c.status, 201, JSON.stringify(c.json)); const woId = c.json.data.id; assert.equal((await r.call(U.com, 'POST', `/work-orders/${woId}/submit`)).status, 202); const wf = r.wf('ctr_work_orders', woId); for (const who of [U.com2, U.pd, U.dir, U.cfo]) { if ((await r.call(U.com, 'GET', `/work-orders/${woId}`)).json.data.status === 'APPROVED') break; const a = await r.act(who, wf).catch(() => ({ status: 0 })); void a; }
  const wo = (await r.call(U.com, 'GET', `/work-orders/${woId}`)).json.data; const items = d.prepare('SELECT id, line_no FROM ctr_wo_items WHERE wo_id = ? ORDER BY line_no').all(woId);
  const w = { ...r, bc, k, sub, wo, woId, i1: items[0].id, i2: items[1].id, cl1, cl2, sc: billOf(d).svc };
  w.measure = async (itemId, qty, over = {}) => { const m = await bc(U.mse, 'POST', '/sub-measurements', { woId, woItemId: itemId, description: 'Measured', template: 'QTY', qty, measuredOn: day(-1), ...over }); assert.equal(m.status, 201, JSON.stringify(m.json)); const id = m.json.data.id; assert.equal((await bc(U.sub, 'POST', `/sub-measurements/${id}/sign`, { signer: 'R. Patel', signedOn: day(-1), method: 'MANUAL', signatureRef: 'SIG-1' })).status, 200); const v = await bc(U.qs, 'POST', `/sub-measurements/${id}/verify`); assert.equal(v.status, 200, JSON.stringify(v.json)); return id; };
  w.approve = async (id, who = [U.mse, U.qs2, U.pm]) => { assert.equal((await bc(U.qs, 'POST', `/sub-bills/${id}/submit`)).status, 202); const f = r.wf('bill_sub_bills', id); const res = []; for (const u of who) res.push(await r.act(u, f)); return { res, bill: (await bc(U.qs, 'GET', `/sub-bills/${id}`)).json.data }; };
  w.bill = async (o2 = {}) => bc(U.qs, 'POST', '/sub-bills', { woId, billType: 'RA', periodFrom: day(-30), periodTo: day(0), manual: [], ...o2 });
  return w;
}
const ded = (b, kind) => b.deductions.find((x) => x.kind === kind)?.amount;

test('FR-01 the joint measurement: formulas, the order quantity, the signature of the subcontractor, verification by someone else', async () => {
  const w = await world(); const mk = (o = {}) => w.bc(U.mse, 'POST', '/sub-measurements', { woId: w.woId, woItemId: w.i1, description: 'Embankment km 1', template: 'VOLUME', nos: 2, length: 10, breadth: 5, depth: 0.5, measuredOn: day(-1), ...o });
  assert.equal((await mk({ breadth: null })).status, 422, 'the template needs its factors'); const c = await mk({}); assert.equal(c.status, 201, JSON.stringify(c.json)); const m = c.json.data; assert.deepEqual([m.qty, m.state, m.lineNo, m.ordered, m.subcontractor], [50, 'RECORDED', 1, 100, 'Shree Earthworks']);
  assert.equal((await w.bc(U.pm, 'POST', '/sub-measurements', { woId: w.woId, woItemId: w.i1, description: 'x', template: 'QTY', qty: 1, measuredOn: day(0) })).status, 403); assert.equal((await mk({ nos: 5, length: 10, breadth: 10 })).status, 400, '250 is beyond the ordered 100'); assert.equal((await w.bc(U.qs, 'POST', `/sub-measurements/${m.id}/verify`)).status, 422, 'not signed yet');
  assert.equal((await w.bc(U.mse, 'PATCH', `/sub-measurements/${m.id}`, { depth: 0.6, rowVersion: m.version })).json.data.qty, 60, 'a partial update keeps the other factors'); assert.equal((await w.bc(U.mse, 'POST', `/sub-measurements/${m.id}/verify`)).status, 403);
  const sg = await w.bc(U.sub, 'POST', `/sub-measurements/${m.id}/sign`, { signer: 'R. Patel', signedOn: day(-1), method: 'OTP', signatureRef: 'OTP-88' }); assert.deepEqual([sg.status, sg.json.data.state, sg.json.data.signMethod], [200, 'SIGNED', 'OTP']); assert.equal((await w.bc(U.mse, 'PATCH', `/sub-measurements/${m.id}`, { depth: 0.7 })).status, 409, 'locked once signed');
  assert.equal((await w.bc(U.mse, 'POST', `/sub-measurements/${m.id}/verify`)).status, 403, 'the site engineer may not verify'); assert.equal((await w.bc(U.xcli, 'GET', '/sub-measurements')).status, 403);
  const vf = await w.bc(U.qs, 'POST', `/sub-measurements/${m.id}/verify`); assert.deepEqual([vf.status, vf.json.data.state, vf.json.data.verifiedBy], [200, 'VERIFIED', 'qs1']); await w.drain(); assert.equal(w.events('bill.sub.measured').length, 1); assert.equal((await w.bc(U.qs, 'POST', `/sub-measurements/${m.id}/cancel`, { reason: 'Wrong chainage' })).status, 409, 'a verified measurement is not cancelled');
  assert.equal((await w.bc(U.qs, 'GET', '/sub-measurements/export')).status, 200); assert.equal((await w.bc(U.qs, 'GET', '/sub-measurements')).json.data.length, 1);
});

test('FR-02 FR-03 BR-01 T-01 the bill from the verified measurements: previous + this = cumulative, and every recovery source of the other modules is a deduction', async () => {
  const w = await world(); const d = w.d; const month = day(0).slice(0, 7); await w.measure(w.i1, 60); await w.measure(w.i2, 100); fill(d, 'proj_boq_lines', { company_id: 1, version_id: 1, line_kind: 'ITEM', item_code: 'Z', description: 'unused', uom: 'x', qty: 1, rate: 1, amount: 0 });
  // the recoveries of the owning modules
  const it = fill(d, 'mdm_items', { company_id: 1, code: 'CEM53', name: 'Cement' }); fill(d, 'inv_free_issue_ledger', { company_id: 1, org_project_id: w.A, subcontractor_id: w.sub, item_id: it, period: month, recovery_amount: 150_000, computed_at: '2026-01-01', computed_by: 'job' });
  const iss = fill(d, 'inv_issues', { company_id: 1, org_project_id: w.A, issue_type: 'SUBCO_CHARGEABLE', issued_to_type: 'SUBCONTRACTOR', issued_to_id: w.sub, issued_to_name: 'Shree', issue_date: day(-2), status: 'POSTED' }); fill(d, 'inv_issue_lines', { company_id: 1, issue_id: iss, item_id: it, qty: 10_000, charge_rate: 50_000 });
  fill(d, 'rta_damage_recoveries', { company_id: 1, org_project_id: w.A, party_id: w.sub, loss_kind: 'DAMAGE', qty: 1, amount: 200_000, disposition: 'RECOVER', status: 'APPROVED', requested_by: 'x' });
  fill(d, 'qa_ncrs', { company_id: 1, org_project_id: w.A, responsible_type: 'SUBCONTRACTOR', responsible_id: w.sub, severity: 'MINOR', backcharge: 300_000, backcharge_status: 'PENDING', description: 'Honeycombing' });
  fill(d, 'hse_observations', { company_id: 1, org_project_id: w.A, responsible_type: 'SUBCONTRACTOR', responsible_id: w.sub, penalty_amount: 100_000, status: 'APPROVED', observed_by: 'hse1' });
  const camp = fill(d, 'camp_camps', { company_id: 1, org_project_id: w.A, code: 'C1', name: 'Camp 1' }); fill(d, 'camp_recoveries', { company_id: 1, camp_id: camp, contractor_id: w.sub, period: month, total_paise: 80_000, status: 'APPROVED' });
  assert.equal((await w.bc(U.mse, 'POST', '/sub-bills', { woId: w.woId, billType: 'RA', periodFrom: day(-30), periodTo: day(0) })).status, 403); assert.equal((await w.bc(U.qs, 'POST', '/sub-bills', { woId: w.woId, billType: 'RA', periodFrom: day(-30), periodTo: day(0), net: 1 })).status, 400, 'the net is the server\'s');
  const pv = await w.bc(U.qs, 'POST', '/sub-bills/preview', { woId: w.woId, billType: 'RA', periodFrom: day(-30), periodTo: day(0), manual: [{ kind: 'OTHER', label: 'Tools hire', amount: 500, reason: 'Hire of the scaffolding' }] }); assert.equal(pv.status, 200, JSON.stringify(pv.json)); assert.equal(d.prepare('SELECT COUNT(*) AS n FROM bill_sub_bills').get().n, 0);
  const c = await w.bill({ manual: [{ kind: 'OTHER', label: 'Tools hire', amount: 500, reason: 'Hire of the scaffolding' }] }); assert.equal(c.status, 201, JSON.stringify(c.json)); const b = c.json.data;
  assert.deepEqual([b.status, b.seqNo, b.items.length, b.gross, b.prevGross], ['DRAFT', 1, 2, 88_000, 0]); const i1 = b.items[0]; assert.deepEqual([i1.prevQty, i1.thisQty, i1.cumQty, i1.rate, i1.thisAmount, i1.measuredCum], [0, 60, 60, 800, 48_000, 60]);
  assert.deepEqual(['RETENTION', 'SD', 'ADVANCE_RECOVERY', 'FREE_ISSUE_EXCESS', 'CHARGEABLE_MATERIAL', 'FORMWORK_DAMAGE', 'NCR_BACKCHARGE', 'SAFETY_PENALTY', 'CAMP_MESS', 'CESS', 'TDS', 'OTHER'].map((k) => b.deductions.some((x) => x.kind === k)), Array(12).fill(true), 'every recovery source appears');
  assert.deepEqual([ded(b, 'RETENTION'), ded(b, 'SD'), ded(b, 'ADVANCE_RECOVERY'), ded(b, 'FREE_ISSUE_EXCESS'), ded(b, 'CHARGEABLE_MATERIAL'), ded(b, 'FORMWORK_DAMAGE'), ded(b, 'NCR_BACKCHARGE'), ded(b, 'SAFETY_PENALTY'), ded(b, 'CAMP_MESS'), ded(b, 'CESS'), ded(b, 'TDS'), ded(b, 'OTHER')], [4_400, 2_200, 16_000, 1_500, 5_000, 2_000, 3_000, 1_000, 800, 880, 1_760, 500], 'the advance is limited to the 16,000 given');
  assert.deepEqual([b.deductionsTotal, b.gst, b.net, b.tds, b.rcm], [39_040, 15_840, 64_800, 1_760, 0]); assert.ok(b.deductions.find((x) => x.kind === 'TDS').calc.startsWith('est.percent_amount v')); assert.equal(b.deductions.find((x) => x.kind === 'NCR_BACKCHARGE').sources[0].kind, 'NCR'); assert.equal(pv.json.data.net, b.net);
  assert.equal(b.issues.some((x) => x.code === 'EXCEEDS_CLIENT_CERTIFIED'), true, 'nothing is certified by the client for the back-to-back items: a warning');
  assert.equal((await w.bill()).status, 409, 'one unfinished bill for a work order');
});

test('FR-05 AC-01 the chain of approval, the claims, the payable handoff and the next bill (previous + this = cumulative)', async () => {
  const w = await world(); const d = w.d; await w.measure(w.i1, 60); const ncr = fill(d, 'qa_ncrs', { company_id: 1, org_project_id: w.A, responsible_type: 'SUBCONTRACTOR', responsible_id: w.sub, severity: 'MINOR', backcharge: 300_000, backcharge_status: 'PENDING', description: 'Honeycombing' });
  const b = (await w.bill()).json.data; assert.deepEqual([b.gross, ded(b, 'NCR_BACKCHARGE')], [48_000, 3_000]);
  assert.equal((await w.bc(U.qs, 'POST', `/sub-bills/${b.id}/submit`)).status, 202); const wf = w.wf('bill_sub_bills', b.id); assert.equal((await w.act(U.qs, wf).catch(() => ({ status: 0 }))).status === 200, false, 'the preparer does not approve');
  assert.equal((await w.bc(U.qs, 'PATCH', `/sub-bills/${b.id}`, { notes: 'late' })).status, 409); for (const who of [U.mse, U.qs2]) assert.equal((await w.act(who, wf)).status, 200); assert.equal((await w.bc(U.qs, 'GET', `/sub-bills/${b.id}`)).json.data.status, 'SUBMITTED'); assert.equal((await w.act(U.pm, wf)).status, 200);
  const ap = (await w.bc(U.qs, 'GET', `/sub-bills/${b.id}`)).json.data; assert.deepEqual([ap.status, ap.complianceOk, ap.payableState, ap.can.edit], ['APPROVED', true, 'NOT_POSTED', false]);
  assert.equal(d.prepare('SELECT backcharge_status FROM qa_ncrs WHERE id = ?').get(ncr).backcharge_status, 'POSTED', 'the NCR is marked posted by the owner'); assert.equal(d.prepare('SELECT COUNT(*) AS n FROM bill_sub_claims WHERE bill_id = ? AND active = 1').get(b.id).n, 1); assert.equal(d.prepare('SELECT bill_id FROM bill_sub_measurements LIMIT 1').get().bill_id, b.id);
  const it = d.prepare('SELECT executed_qty_th AS e, billed_qty_th AS b FROM ctr_wo_items WHERE id = ?').get(w.i1); assert.deepEqual([it.e, it.b], [60_000, 60_000], 'the work order records what is executed and billed');
  await w.drain(); const ev = w.events('bill.sub.approved'); assert.deepEqual([ev.length, ev[0].billNo, ev[0].net, ev[0].retention, ev[0].tds, ev[0].dueDate], [1, ap.billNo, ap.net, 2_400, ap.tds, ap.dueDate]);
  const payables = () => d.prepare("SELECT * FROM ap_bills WHERE company_id = 1 AND bill_source = 'SUB_BILL' AND source_ref = ?").all(String(b.id));
  const [payable] = payables();
  assert.ok(payable, 'Finance created the payable for the approved bill');
  const linked = (await w.bc(U.qs, 'GET', `/sub-bills/${b.id}`)).json.data;
  assert.deepEqual([linked.payableState, linked.payableRef], ['POSTED', payable.doc_no]);
  assert.deepEqual([payable.gross_paise, payable.tds_paise, payable.net_payable_paise], [4_800_000, 96_000, Math.round(ap.net * 100)]);
  const event = { companyId: 1, data: ev[0] };
  apOf(d).consumers.onSubBill(event);
  assert.equal(payables().length, 1);
  const link = { billId: b.id, payableRef: payable.doc_no };
  assert.deepEqual(w.sc.subBills.linkPayable(1, link), { replay: true });
  assert.equal((await w.bc(U.qs, 'GET', `/sub-bills/${b.id}`)).json.data.version, linked.version, 'replay preserves the approved bill version');
  assert.throws(() => w.sc.subBills.linkPayable(1, { ...link, payableRef: 'AP/2' }), /another payable/);
  // An older payable can exist without the reference on its source bill.
  d.prepare("UPDATE bill_sub_bills SET payable_state = 'NOT_POSTED', payable_ref = NULL WHERE id = ?").run(b.id);
  apOf(d).consumers.onSubBill(event);
  assert.equal((await w.bc(U.qs, 'GET', `/sub-bills/${b.id}`)).json.data.payableRef, payable.doc_no);
  assert.equal(payables().length, 1);
  assert.equal((await w.bc(U.qs, 'POST', `/sub-bills/${b.id}/amend`, { reason: 'Change the quantities' })).status, 422); assert.equal((await w.bc(U.qs, 'GET', `/sub-bills/${b.id}/print`)).status, 200); assert.equal((await w.bc(U.qs, 'GET', '/sub-bills/export')).status, 200);
  assert.equal((await w.bill()).status, 400, 'nothing new is verified'); await w.measure(w.i1, 20);
  const b2 = (await w.bill()).json.data; const x = b2.items[0]; assert.deepEqual([b2.seqNo, x.prevQty, x.thisQty, x.cumQty, x.prevAmount, x.thisAmount, x.cumAmount, b2.prevGross, b2.cumGross], [2, 60, 20, 80, 48_000, 16_000, 64_000, 48_000, 64_000], 'previous + this = cumulative'); assert.equal(b2.deductions.some((y) => y.kind === 'NCR_BACKCHARGE'), false, 'a recovery is taken once'); assert.equal(ded(b2, 'ADVANCE_RECOVERY'), 3_200, '20% of 16,000');
});

test('FR-04 the compliance hold stops the approval when configured; the bands of the amount add the commercial manager', async () => {
  const w = await world(); const d = w.d; await w.measure(w.i1, 60); fill(d, 'ctr_sub_holds', { company_id: 1, subcontractor_id: w.sub, org_project_id: w.A, hold: 1, reasons_json: JSON.stringify(['The labour licence has expired']) });
  const pv = (await w.bc(U.qs, 'POST', '/sub-bills/preview', { woId: w.woId, billType: 'RA', periodFrom: day(-30), periodTo: day(0) })).json.data; assert.deepEqual([pv.complianceOk, pv.complianceReasons, pv.issues.some((i) => i.code === 'COMPLIANCE_HOLD')], [false, ['The labour licence has expired'], true]);
  const b = (await w.bill()).json.data; const r = await w.approve(b.id); assert.deepEqual(r.res.map((x) => x.status), [200, 200, 422].map((s, i) => (i < 2 ? 200 : r.res[2].status))); assert.notEqual(r.res[2].status, 200, 'the last approval is refused'); assert.match(JSON.stringify(r.res[2].json), /compliance hold/); assert.equal(r.bill.status, 'SUBMITTED', 'nothing was approved'); assert.equal(r.bill.complianceOk, false);
  // the company may allow it; a waiver or a cleared hold also lets it through
  w.setParam('bill.sub.compliance_gate', 'false', 'boolean'); const again = await w.act(U.pm, w.wf('bill_sub_bills', b.id)); assert.equal(again.status, 200, JSON.stringify(again.json)); assert.equal((await w.bc(U.qs, 'GET', `/sub-bills/${b.id}`)).json.data.status, 'APPROVED');
  // above 10 lakh the commercial manager approves as well
  const w2 = await world({ q1: 1000, r1: 2000 }); await w2.measure(w2.i1, 800); const big = (await w2.bill()).json.data; assert.ok(big.net > 1_000_000, `the net ${big.net} is above 10 lakh`); assert.equal((await w2.bc(U.qs, 'POST', `/sub-bills/${big.id}/submit`)).status, 202); const f = w2.wf('bill_sub_bills', big.id); for (const who of [U.mse, U.qs2, U.pm]) assert.equal((await w2.act(who, f)).status, 200);
  assert.equal((await w2.bc(U.qs, 'GET', `/sub-bills/${big.id}`)).json.data.status, 'SUBMITTED', 'waits for the commercial manager'); assert.equal((await w2.act(U.com, f)).status, 200); assert.equal((await w2.bc(U.qs, 'GET', `/sub-bills/${big.id}`)).json.data.status, 'APPROVED');
});

test('FR-06 the back-to-back warning; GST under reverse charge is not paid; roles, scope and the flag', async () => {
  const w = await world({ gstMode: 'RCM' }); await w.measure(w.i1, 60);
  const b = (await w.bill()).json.data; assert.deepEqual([b.gst, b.rcm, b.net], [0, 8_640, 48_000 - b.deductionsTotal], 'the GST under reverse charge is ours and is not in the net'); assert.equal(b.issues.some((x) => x.code === 'EXCEEDS_CLIENT_CERTIFIED'), true);
  await w.bc(U.qs, 'DELETE', `/sub-bills/${b.id}`); w.setParam('bill.sub.back_to_back', 'BLOCK', 'string'); const blk = await w.bill(); assert.equal(blk.status, 400, `blocked beyond the client certified ${JSON.stringify(blk.json)}`); w.setParam('bill.sub.back_to_back', 'OFF', 'string'); const off = (await w.bill()).json.data; assert.equal(off.issues.some((x) => x.code === 'EXCEEDS_CLIENT_CERTIFIED'), false);
  assert.deepEqual([(await w.bc(U.pd, 'GET', '/sub-bills')).status, (await w.bc(U.xcli, 'GET', '/sub-bills')).status, (await w.bc(U.mse, 'GET', '/sub-bills')).status, (await w.bc(U.pd, 'POST', '/sub-bills', { woId: w.woId, billType: 'RA', periodFrom: day(-30), periodTo: day(0) })).status], [200, 403, 200, 403]);
  w.d.prepare("UPDATE core_feature_flags SET enabled = 0 WHERE key = 'ff.bill.p2205'").run(); assert.equal((await w.bc(U.qs, 'GET', '/sub-bills')).status, 404); assert.equal((await w.bc(U.qs, 'GET', '/sub-measurements')).status, 404); assert.equal((await w.bc(U.qs, 'GET', '/client-bills')).status, 200, 'the client bills are a flag of their own'); void C;
});

test('FR-06 back-to-back quantities use client certification through the bill period end', async () => {
  const w = await world();
  await w.measure(w.i1, 60);
  for (const [no, qty, date] of [['MB-1', 55, day(-1)], ['MB-2', 5, day(0)]]) {
    fill(w.d, 'bill_mb_entries', { company_id: 1, doc_no: no, org_project_id: w.A, boq_line_id: w.cl1,
      description: 'Earthwork', template: 'QTY', qty_th: qty * 1000, certified_qty_th: qty * 1000,
      measured_on: day(-2), measured_by: 'mse1', certified_on: date, status: 'APPROVED' });
  }
  const preview = (until) => w.bc(U.qs, 'POST', '/sub-bills/preview', {
    woId: w.woId, billType: 'RA', periodFrom: day(-30), periodTo: until,
  });
  w.setParam('bill.sub.back_to_back', 'BLOCK', 'string');
  const earlier = await preview(day(-1));
  assert.equal(earlier.status, 400, 'only 55 of the 60 measured units were certified at this cutoff');
  const later = await preview(day(0));
  assert.equal(later.status, 200, JSON.stringify(later.json));
  const [item] = later.json.data.items;
  assert.deepEqual([item.clientCertified, item.measuredCum, item.thisQty, item.thisAmount], [60, 60, 60, 48000]);
});
