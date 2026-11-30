import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { U as BASE, approvedContract, as, contractBody, fill, key, ready } from './ctr-helpers.js';
import { billOf } from '../src/server/modules/bill/index.js';
import { ctrOf } from '../src/server/modules/ctr/index.js';
import { pdfText, squash } from './helpers/pdf-text.mjs';
import { formatINR } from '../src/shared/money.js';

// PACK-30 (ff.bill.pack30): the secured advance on materials at site paid by a client RA bill and recovered by the next; the difference between a bill and
// its certification raised as a cost claim (success, validation, 403, cross-company 404, 409 once and stale version, idempotent replay, flag off).
const U = { ...BASE, mse: as('SE', 'mse1'), qs2: as('QS', 'qs2') };
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const day = (n) => new Date(Date.now() + 5.5 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
const B = '/api/v1/bill';
async function world(o = {}) {
  const r = await ready(opened, { baseline: true }); const d = r.d; const bc = (who, method, path, body) => r.api.call(method, `${B}${path}`, { ...who, headers: key(), body });
  d.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run('qs2', 'qs2', JSON.stringify(['QS']), 'qs2@example.com');
  const copts = { original: o.original ?? 1_000_000, contractType: o.type ?? 'ITEM_RATE', pvcApplicable: o.pvc ?? true }; let k;
  if (o.milestones) { const c = await r.call(U.com, 'POST', '/contracts', contractBody(r, copts)); assert.equal(c.status, 201, JSON.stringify(c.json)); const cid = c.json.data.id; for (const m of o.milestones) { const mr = await r.call(U.com, 'POST', `/contracts/${cid}/milestones`, m); assert.equal(mr.status, 201, JSON.stringify(mr.json)); } assert.equal((await r.call(U.com, 'POST', `/contracts/${cid}/submit`)).status, 202); const wf0 = r.wf('ctr_contracts', cid); for (const who of [U.com2, U.pd, U.dir]) assert.equal((await r.act(who, wf0)).status, 200); k = (await r.call(U.com, 'GET', `/contracts/${cid}`)).json.data; } else k = await approvedContract(r, copts);
  const ver = fill(d, 'proj_boq_versions', { company_id: 1, org_project_id: r.A, vtype: 'CONTRACT', version_no: 1, name: 'Contract BOQ', status: 'APPROVED', frozen_at: '2026-03-30' });
  const item = fill(d, 'proj_boq_lines', { company_id: 1, version_id: ver, line_kind: 'ITEM', item_code: '2.1', description: 'RCC M25 in footings', uom: 'cum', qty: 500_000, rate: 60_000_000, amount: 0 }); const item2 = fill(d, 'proj_boq_lines', { company_id: 1, version_id: ver, line_kind: 'ITEM', item_code: '2.2', description: 'Reinforcement steel', uom: 'MT', qty: 500_000, rate: 600_000_000, amount: 0 });
  const loc = fill(d, 'proj_locations', { company_id: 1, project_id: r.A, loc_type: 'BLOCK', code: 'B1', name: 'Block 1' });
  const own = [{ stateCode: '27', gstin: '27AAACC1234A1Z5', tradeName: 'CLS Mumbai' }, { stateCode: '29', gstin: '29AAACC1234A1Z3', tradeName: 'CLS Bengaluru' }];
  if (d.prepare('SELECT 1 FROM core_company_settings WHERE company_id = 1').get()) d.prepare('UPDATE core_company_settings SET gstins_json = ? WHERE company_id = 1').run(JSON.stringify(own)); else fill(d, 'core_company_settings', { company_id: 1, legal_name: 'CLS', gstins_json: JSON.stringify(own) });
  for (const [st, g] of [['27', '27AAAGS9999B1ZX'], ['29', '29AAAGS9999B1ZV']]) fill(d, 'mdm_partner_gstins', { company_id: 1, partner_id: r.client, state_code: st, gstin: g, gstin_status: 'ACTIVE' });
  const w = { ...r, bc, k, ver, item, item2, loc, sc: billOf(d).svc };
  w.cert = async (line, qty) => { const m = (await bc(U.mse, 'POST', '/mb-entries', { projectId: r.A, boqLineId: line, locationId: loc, description: 'Measured', template: 'QTY', qty, measuredOn: day(-1) })).json.data; assert.equal((await bc(U.mse, 'POST', `/mb-entries/${m.id}/submit`)).status, 202); const wf = r.wf('bill_mb_entries', m.id); for (const who of [U.qs, U.pm]) assert.equal((await r.act(who, wf)).status, 200); return m.id; };
  w.approve = async (id) => { assert.equal((await bc(U.qs, 'POST', `/client-bills/${id}/submit`)).status, 202); const wf = r.wf('bill_client_bills', id); for (const who of [U.qs2, U.pm, U.com]) { const a = await r.act(who, wf); assert.equal(a.status, 200, JSON.stringify(a.json)); } return (await bc(U.qs, 'GET', `/client-bills/${id}`)).json.data; };
  w.sendBill = async (id) => { const s = await bc(U.com, 'POST', `/client-bills/${id}/send`, { sentOn: day(0), clientRef: 'RA/1' }); assert.equal(s.status, 200, JSON.stringify(s.json)); };
  w.fullBill = async () => { await w.cert(item, 20); await w.cert(item2, 5); const b = (await bc(U.qs, 'POST', '/client-bills', { projectId: r.A, contractId: k.id, billType: 'RA', periodFrom: day(-30), periodTo: day(0), supply: 'intra', manual: [{ kind: 'WATER_ELECTRICITY', amount: 1500, reason: 'Water used by the contractor' }] })).json.data; await w.approve(b.id); await w.sendBill(b.id); return b; };
  w.certify = async (billId, items, extra = {}) => bc(U.qs, 'POST', '/certifications', { billId, certNo: extra.certNo ?? `CERT/${Math.random().toString(36).slice(2, 6)}`, certDate: day(0), items, ...extra });
  w.approveCert = async (id, who = [U.qs2]) => { assert.equal((await bc(U.qs, 'POST', `/certifications/${id}/submit`)).status, 202); const wf = r.wf('bill_certifications', id); for (const u of who) assert.equal((await r.act(u, wf)).status, 200); return (await bc(U.qs, 'GET', `/certifications/${id}`)).json.data; };
  return w;
}

const flagOn = (d, on = true) => { d.prepare("INSERT OR IGNORE INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.bill.pack30', 1, 'test', 0, ?)").run(on ? 1 : 0); d.prepare("UPDATE core_feature_flags SET enabled = ? WHERE key = 'ff.bill.pack30' AND company_id = 1").run(on ? 1 : 0); };
const raBody = (w, o = {}) => ({ projectId: w.A, contractId: w.k.id, billType: 'RA', periodFrom: day(-30), periodTo: day(0), supply: 'intra', ...o });
const ded = (b, kind) => b.deductions.find((x) => x.kind === kind)?.amount;

test('PACK-30 the secured advance on materials at site is paid by one bill at 75 % and recovered in full by the next; refused with the flag off', async () => {
  const w = await world();
  const materials = [{ description: 'Cement OPC 53', uom: 'bag', qty: 400, rate: 380 }, { description: 'TMT bars 16 mm', uom: 'MT', qty: 12.5, rate: 58000 }];
  await w.cert(w.item, 20);
  const off = await w.bc(U.qs, 'POST', '/client-bills/preview', raBody(w, { securedAdvance: materials })); assert.equal(off.status, 400, 'flag off'); assert.match(JSON.stringify(off.json), /not switched on/);
  flagOn(w.d);
  assert.equal((await w.bc(U.qs, 'POST', '/client-bills/preview', raBody(w, { securedAdvance: [{ description: 'Cement', qty: 0, rate: 380 }] }))).status, 400, 'a quantity above zero');
  assert.equal((await w.bc(U.mse, 'POST', '/client-bills', raBody(w, { securedAdvance: materials }))).status, 403);
  const c = await w.bc(U.qs, 'POST', '/client-bills', raBody(w, { securedAdvance: materials })); assert.equal(c.status, 201, JSON.stringify(c.json)); const b1 = c.json.data;
  // materials 400 x 380 + 12.5 x 58,000 = 1,52,000 + 7,25,000 = 8,77,000; 75 % = 6,57,750
  assert.deepEqual([b1.securedAdvance, b1.secured.value, b1.secured.pct, b1.secured.lines.length], [657_750, 877_000, 75, 2]);
  assert.equal(Math.round((b1.taxable + b1.gst + b1.securedAdvance - b1.deductionsTotal) * 100), Math.round(b1.net * 100), 'net = taxable + GST + secured advance - deductions');
  assert.equal(ded(b1, 'SECURED_ADVANCE'), undefined, 'nothing to recover on the first bill');
  assert.equal((await w.bc(U.qs, 'PATCH', `/client-bills/${b1.id}`, { notes: 'x', rowVersion: 99 })).status, 409, 'stale version');
  const pdf = await w.bc(U.qs, 'GET', `/client-bills/${b1.id}/print`); assert.equal(pdf.status, 200);
  // PACK-36 (ff.core.pack36): the RA bill on A4 with the letterhead, in Telugu, with the net payable and the secured advance
  assert.equal((await w.api.raw('GET', `${B}/client-bills/${b1.id}/print-a4`, { ...U.qs })).status, 404, 'flag off');
  w.d.prepare("INSERT OR IGNORE INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.core.pack36', 1, 'PACK-36 test', 0, 1)").run();
  const ra = await w.api.raw('GET', `${B}/client-bills/${b1.id}/print-a4?lang=te`, { ...U.qs }); assert.equal(ra.status, 200); const raText = await pdfText(ra.buffer);
  assert.ok(raText.all.includes(squash('రన్నింగ్ అకౌంట్ బిల్లు')), 'the Telugu title'); assert.ok(raText.all.includes(squash('చెల్లించవలసిన నికర మొత్తం')), 'net payable'); assert.ok(raText.all.includes(squash(formatINR(b1.net))), 'the net amount, Indian grouping');
  assert.ok(raText.all.includes(squash('సెక్యూర్డ్ అడ్వాన్స్')), 'the secured advance line');
  assert.equal((await w.api.raw('GET', `${B}/client-bills/${b1.id}/print-a4`, { ...as('SE', 'nobody') })).status, 403);
  await w.approve(b1.id);
  await w.cert(w.item, 10);
  const b2 = (await w.bc(U.qs, 'POST', '/client-bills', raBody(w))).json.data; assert.equal(ded(b2, 'SECURED_ADVANCE'), 657_750, 'recovered in full by the next bill'); assert.equal(b2.securedAdvance, 0);
  const auto = b2.deductions.find((x) => x.kind === 'SECURED_ADVANCE'); assert.equal(auto.manual, false);
});

test('PACK-30 a certification short of the bill raises a cost claim once, with the differences in its entitlement; 403, 404 for another company, idempotent replay', async () => {
  const w = await world(); flagOn(w.d); const b = await w.fullBill();
  const sub = (await w.bc(U.qs, 'GET', `/certifications/submitted?billId=${b.id}`)).json.data; const line = sub.items.find((i) => i.code === '2.1').lineNo;
  const c = await w.certify(b.id, [{ lineNo: line, certifiedQty: 18, reason: 'Two cubic metres rejected for honeycombing' }]); assert.equal(c.status, 201, JSON.stringify(c.json));
  assert.equal((await w.bc(U.com, 'POST', `/certifications/${c.json.data.id}/claim`, {})).status, 422, 'not approved yet');
  const cert = await w.approveCert(c.json.data.id); assert.equal(cert.status, 'APPROVED');
  assert.equal((await w.bc(U.mse, 'POST', `/certifications/${cert.id}/claim`, {})).status, 403, 'no claim right: refused at the route'); assert.equal((await w.bc(U.pm, 'POST', `/certifications/${cert.id}/claim`, {})).status, 403, 'sees it, may not raise claims');
  assert.equal((await w.bc(U.com, 'POST', `/certifications/${cert.id}/claim`, { clauseRefs: 'Clause 7', unknown: 1 })).status, 400, 'validation');
  assert.equal((await w.bc(U.comX, 'POST', `/certifications/${cert.id}/claim`, {})).status, 404, 'another company');
  assert.equal((await w.bc(U.com, 'POST', `/certifications/${cert.id}/claim`, { rowVersion: cert.version + 5 })).status, 409, 'stale version');
  const k = key(); const call = () => w.api.call('POST', `/api/v1/bill/certifications/${cert.id}/claim`, { ...U.com, headers: k, body: { clauseRefs: 'Clause 7 (measurement)' } });
  const made = await call(); assert.equal(made.status, 201, JSON.stringify(made.json)); const again = await call(); assert.equal(again.status, 201, 'replayed'); assert.deepEqual(again.json.data.claim, made.json.data.claim);
  const claim = w.d.prepare('SELECT * FROM ctr_claims WHERE id = ?').get(made.json.data.claim.id);
  assert.deepEqual([claim.claim_type, claim.contract_id, claim.event_date], ['COST', w.k.id, cert.certDate]); assert.match(claim.entitlement, /2\.1: submitted 20, certified 18/); assert.match(claim.entitlement, /honeycombing/);
  const after1 = (await w.bc(U.com, 'GET', `/certifications/${cert.id}`)).json.data; assert.deepEqual([after1.claimId, after1.claimNo, after1.canRaiseClaim], [claim.id, claim.claim_no, false]);
  assert.equal((await w.bc(U.com, 'POST', `/certifications/${cert.id}/claim`, {})).status, 409, 'once');
  assert.equal(w.d.prepare("SELECT COUNT(*) AS n FROM core_audit_log WHERE entity = 'bill_certifications' AND entity_id = ? AND action = 'claim_raised'").get(String(cert.id)).n, 1);
  assert.ok(ctrOf(w.d).svc.claims);
});

test('PACK-30 a certification in full has nothing to claim; with the flag off nothing is raised', async () => {
  const w = await world(); const b = await w.fullBill();
  const c = await w.certify(b.id, []); assert.equal(c.status, 201, JSON.stringify(c.json)); const cert = await w.approveCert(c.json.data.id);
  assert.equal((await w.bc(U.com, 'POST', `/certifications/${cert.id}/claim`, {})).status, 422, 'flag off'); flagOn(w.d);
  const r = await w.bc(U.com, 'POST', `/certifications/${cert.id}/claim`, {}); assert.equal(r.status, 422); assert.match(JSON.stringify(r.json), /certified the bill in full/);
});
