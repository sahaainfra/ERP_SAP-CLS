import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import '../src/server/modules/registry.js';
import { ageing, legacyDate } from '../src/server/modules/admin/openings.js';
import { setupCompany, startApi } from './helpers.js';

// PACK-64 (ff.admin.pack64, ADR-818): legacy migration of a running company's opening position.
// (1) templates per opening kind (open payables and receivables, advances, retentions, BOQ executed and RA bills to date) beside the opening
// trial balance and stock of 29.05; (2) a dry run (trial load, rolled back) with its validation report, then the final load, kept only when
// it reconciles; (3) the reconciliation sign-off sheet per module. Acceptance: a mock migration of a sample company reconciles
// (tests/fixtures/pack64: every sub-ledger ties to its control account in the opening trial balance).
const M = '/api/v1/admin/migration';
const F = (name) => readFileSync(new URL(`./fixtures/pack64/${name}`, import.meta.url), 'utf8');
let seq = 0; const key = () => ({ 'content-type': 'application/json', 'idempotency-key': `p64-${Date.now().toString(36)}-${(seq += 1)}` });
const as = (roles, user, company = '1') => ({ roles, user, company });
const it = as('ITADM', 'p64-it'); const fin = as('FINEX', 'p64-fin'); const acc = as('ACCMGR', 'p64-acc'); const cfo = as('CFO', 'p64-cfo'); const com = as('COMMGR', 'p64-com'); const aud = as('AUD', 'p64-aud'); const se = as('SE', 'p64-se');
const opened = []; after(async () => { for (const c of opened) await c(); });
const hour = (h) => new Date(Date.now() + h * 3_600_000).toISOString();

test('legacy dates and the ageing buckets', () => {
  assert.equal(legacyDate('31-03-2026'), '2026-03-31'); assert.equal(legacyDate('5/3/2026'), '2026-03-05'); assert.equal(legacyDate('2026-02-30'), null); assert.equal(legacyDate('31.03.2026'), '2026-03-31');
  assert.deepEqual(ageing([{ due: '2026-03-20', outstanding: 1 }, { due: '2026-02-09', outstanding: 2 }, { due: '2026-01-15', outstanding: 4 }, { date: '2025-12-01', outstanding: 8 }], '2026-03-31'), { b0: 1, b31: 2, b61: 4, b91: 8 });
});

async function setup({ flag = true } = {}) {
  const api = await startApi(); opened.push(() => api.close()); await setupCompany(api); const db = api.db;
  for (const u of [it, fin, acc, cfo, com, aud, se]) db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(u.user, u.user, JSON.stringify([u.roles]), `${u.user}@example.com`);
  const fl = db.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, 1, 'PACK-64 fixture', 0, 1)");
  fl.run('ff.admin.p2905'); if (flag) fl.run('ff.admin.pack64');
  // the masters already migrated (phase 1): partners, the project and its approved BOQ
  const partner = db.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, pan, partner_status, steward_role, created_by) VALUES (1, ?, ?, ?, 'PRIVATE_LIMITED', ?, 'ACTIVE', 'PROCMGR', 'test')");
  partner.run('V-001', 'Sri Sai Steel Traders Pvt Ltd', 'Sai Steel', 'AABCS1429B'); partner.run('V-002', 'Krishna Subcontractors Pvt Ltd', 'Krishna', 'AABCK5055K'); partner.run('C-001', 'Telangana Housing Board', 'TSHB', 'AAAGT1234F');
  const pid = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (1, 'P-001', 'Housing Block A', 'BUILDING', 'ACTIVE')").run().lastInsertRowid);
  const boq = Number(db.prepare("INSERT INTO proj_boq_versions (company_id, doc_no, org_project_id, vtype, version_no, name, status) VALUES (1, 'BOQ-P001', ?, 'CONTRACT', 1, 'Contract BOQ', 'APPROVED')").run(pid).lastInsertRowid);
  const line = db.prepare("INSERT INTO proj_boq_lines (company_id, version_id, line_kind, item_code, description, uom, qty, rate, amount) VALUES (1, ?, 'ITEM', ?, ?, ?, ?, ?, ?)");
  line.run(boq, '1.1', 'Excavation in all soils', 'cum', 5_000_000, 45_000, 225_000_000); line.run(boq, '2.1', 'RCC M25', 'cum', 1_200_000, 650_000, 780_000_000);
  const call = (who, method, path, body) => api.call(method, path, { ...who, headers: key(), body });
  assert.equal((await call(fin, 'GET', '/api/v1/fin/journals/options')).status, 200, 'the chart of accounts is set up');
  return { api, db, call, pid };
}
const OBJECTS = [
  { code: 'OB-TB', name: 'Opening trial balance', kind: 'OPENING_TB', phase: 'BALANCES', sequence: 10, ownerRole: 'ACCMGR', file: 'opening-tb.csv',
    mapping: { rename: { 'GL Code': 'accountCode', Dr: 'debit', Cr: 'credit', Project: 'projectCode' } }, controls: { totalDebit: '7816000.00', totalCredit: '7816000.00' } },
  { code: 'OB-AP', name: 'Open payables', kind: 'AP_OPEN_ITEMS', phase: 'BALANCES', sequence: 20, ownerRole: 'ACCMGR', file: 'ap-open-items.csv',
    mapping: { rename: { 'Party Ledger': 'partnerCode', 'Bill Ref': 'docNo', 'Bill Date': 'docDate', 'Due On': 'dueDate', 'Bill Amount': 'amount', 'Pending Amount': 'outstanding', 'Cost Centre': 'projectCode' }, values: { partnerCode: { 'SAI-STEEL': 'V-001', 'KRISHNA-SUB': 'V-002' } } },
    controls: { count: 3, total: '1026000.00', asOf: '31-03-2026', ageing: { b0: '436000.00', b31: '590000.00', b61: '0', b91: '0' }, controlAccount: '220001' } },
  { code: 'OB-AR', name: 'Open receivables', kind: 'AR_OPEN_ITEMS', phase: 'BALANCES', sequence: 30, ownerRole: 'ACCMGR', file: 'ar-open-items.csv', controls: { count: 2, total: '2096000.00', asOf: '31-03-2026', ageing: { b0: '2096000.00', b31: '0', b61: '0', b91: '0' }, controlAccount: '140001' } },
  { code: 'OB-ADV', name: 'Advances', kind: 'ADVANCES', phase: 'BALANCES', sequence: 40, ownerRole: 'ACCMGR', file: 'advances.csv', controls: { count: 2, total: '1500000.00', controlAccount: { GIVEN: '160001', RECEIVED: '230006' } } },
  { code: 'OB-RET', name: 'Retentions', kind: 'RETENTIONS', phase: 'BALANCES', sequence: 50, ownerRole: 'ACCMGR', file: 'retentions.csv', controls: { count: 2, total: '570000.00', controlAccount: { HELD: '230005', CLIENT: '140002' } } },
  { code: 'OB-BOQ', name: 'BOQ executed to date', kind: 'BOQ_EXECUTED', phase: 'BALANCES', sequence: 60, ownerRole: 'COMMGR', file: 'boq-executed.csv', controls: { count: 2, total: '8263250.00', asOf: '31-03-2026' } },
  { code: 'OB-RA', name: 'RA bills to date', kind: 'RA_BILLS_TO_DATE', phase: 'BALANCES', sequence: 70, ownerRole: 'COMMGR', file: 'ra-bills.csv', controls: { count: 3, total: '7400000.00', net: '6180000.00', received: '3850000.00' } },
];
const full = (m = {}) => ({ rename: {}, upper: [], defaults: {}, values: {}, dropBlank: [], ...m });
const loader = (o) => (o.ownerRole === 'COMMGR' ? com : fin);

test('PACK-64 mock migration of a sample company: every object dry-run twice, signed off, loaded in the freeze; every sub-ledger ties to the ledger', async () => {
  const t = await setup();
  const kinds = (await t.call(it, 'GET', M)).json.data.kinds.map((k) => k.code);
  for (const k of ['AP_OPEN_ITEMS', 'AR_OPEN_ITEMS', 'ADVANCES', 'RETENTIONS', 'BOQ_EXECUTED', 'RA_BILLS_TO_DATE']) assert.ok(kinds.includes(k), `${k} offered`);
  // the templates
  const tpl = await t.api.raw('GET', `${M}/templates/AP_OPEN_ITEMS?format=csv`, it);
  assert.equal(tpl.status, 200); assert.match(tpl.buffer.toString('utf8'), /Vendor code \*,Bill number \*,Bill date \*,Due date,Bill amount \*,Outstanding \*,Project/);
  assert.equal((await t.api.raw('GET', `${M}/templates/RA_BILLS_TO_DATE?format=xlsx`, it)).status, 200);
  assert.equal((await t.api.raw('GET', `${M}/templates/NOPE?format=csv`, it)).status, 422, 'an unknown kind');
  for (const o of OBJECTS) {
    const r = await t.call(it, 'POST', `${M}/objects`, { code: o.code, name: o.name, kind: o.kind, phase: o.phase, sequence: o.sequence, ownerRole: o.ownerRole });
    assert.equal(r.status, 201, JSON.stringify(r.json));
    if (o.mapping) assert.equal((await t.call(it, 'PUT', `${M}/objects/${o.code}/mapping`, full(o.mapping))).status, 200);
  }
  // the dry runs: twice each, nothing left behind; the trial balance first so the sub-ledgers tie to it in their trials too
  const items = () => t.db.prepare('SELECT COUNT(*) AS n FROM mig_opening_items').get().n;
  const results = {};
  for (const o of OBJECTS) for (let i = 0; i < 2; i += 1) {
    const r = await t.call(loader(o), 'POST', `${M}/objects/${o.code}/runs`, { type: 'TRIAL', csv: F(o.file), controls: o.controls });
    assert.equal(r.status, 201, JSON.stringify(r.json));
    assert.equal(r.json.data.status, 'PASSED', `${o.code}: ${JSON.stringify(r.json.data.reconciliation.filter((x) => !x.ok).concat(r.json.data.problems))}`);
    results[o.code] = r.json.data;
  }
  assert.equal(items(), 0, 'dry runs leave nothing');
  assert.ok(results['OB-AP'].reconciliation.some((x) => x.check === 'Ledger account 220001 in the opening trial balance (trial of OB-TB)' && x.ok), 'AP ties to the trial of the trial balance');
  assert.ok(results['OB-RA'].reconciliation.every((x) => x.ok));
  // the dry-run validation report of a run
  const rep = await t.api.raw('GET', `${M}/runs/${results['OB-AP'].id}/report?format=csv`, fin);
  assert.equal(rep.status, 200); const repText = rep.buffer.toString('utf8'); assert.match(repText, /Reconciliation,,Total outstanding,1026000.00,1026000.00,OK/); assert.match(repText, /Ageing 31-60 days on 2026-03-31,590000.00,590000.00,OK/);
  // sign-off: the owner, then the CFO
  for (const o of OBJECTS) {
    assert.equal((await t.call(it, 'POST', `${M}/objects/${o.code}/sign-off`, { reason: 'Two clean dry runs against the March closing' })).status, 200);
    const owner = o.ownerRole === 'COMMGR' ? com : acc;
    assert.equal((await t.call(owner, 'POST', `${M}/objects/${o.code}/sign-off/act`, { action: 'approve', comment: 'Agreed with the legacy reports' })).status, 200);
    assert.equal((await t.call(cfo, 'POST', `${M}/objects/${o.code}/sign-off/act`, { action: 'approve', comment: 'Agreed' })).json.data.status, 'SIGNED_OFF', o.code);
  }
  // the cut-over freeze, then the final loads in order
  const cut = (await t.call(it, 'POST', `${M}/cutovers`, { name: 'Go-live 1 April 2026', freezeFrom: hour(-1), freezeTo: hour(24), rollbackPoint: 'Backup before the freeze; Tally read-only' })).json.data;
  assert.equal((await t.call(it, 'POST', `${M}/cutovers/${cut.id}/status`, { status: 'FROZEN' })).status, 200);
  for (const o of OBJECTS) {
    const r = await t.call(loader(o), 'POST', `${M}/objects/${o.code}/runs`, { type: 'FINAL', csv: F(o.file), controls: o.controls });
    assert.equal(r.json.data.status, 'LOADED', `${o.code}: ${JSON.stringify(r.json.data.reconciliation.filter((x) => !x.ok))}`);
    results[o.code] = r.json.data;
  }
  // after the final loads the sub-ledgers tie to the opening journal itself
  assert.ok(results['OB-AP'].reconciliation.some((x) => x.check === 'Ledger account 220001 in the opening trial balance' && x.legacy === '1026000.00' && x.ok));
  assert.ok(results['OB-ADV'].reconciliation.some((x) => /230006.*\(received\)/.test(x.check) && x.migrated === '1200000.00' && x.ok));
  assert.ok(results['OB-RA'].reconciliation.some((x) => /P-001: BOQ executed against billed \(unbilled 863250.00\)/.test(x.check) && x.ok));
  const reg = Object.fromEntries(t.db.prepare('SELECT item_kind, COUNT(*) AS n, SUM(outstanding) AS o FROM mig_opening_items WHERE company_id = 1 GROUP BY item_kind').all().map((r) => [r.item_kind, [r.n, r.o]]));
  assert.deepEqual(reg, { AP: [3, 102_600_000], AR: [2, 209_600_000], ADV_GIVEN: [1, 30_000_000], ADV_RECEIVED: [1, 120_000_000], RET_HELD: [1, 15_000_000], RET_CLIENT: [1, 42_000_000], BOQ: [2, 826_325_000], RA: [3, 233_000_000] });
  // the reconciliation sign-off sheet per module
  const sheet = await t.api.raw('GET', `${M}/signoff-sheet?module=FIN&format=csv`, aud);
  assert.equal(sheet.status, 200); const s = sheet.buffer.toString('utf8');
  assert.match(s, /every check reconciled/); assert.match(s, /OB-AP Open payables/); assert.doesNotMatch(s, /OB-BOQ/, 'only the finance objects');
  assert.match(s, /ACCMGR p64-acc \d{4}-\d{2}-\d{2}; CFO p64-cfo/); assert.match(s, /Module owner: name/);
  assert.match((await t.api.raw('GET', `${M}/signoff-sheet?module=PROJ&format=csv`, aud)).buffer.toString('utf8'), /OB-RA RA bills to date/);
  assert.equal((await t.api.raw('GET', `${M}/signoff-sheet?format=pdf`, aud)).status, 200);
  assert.equal((await t.api.raw('GET', `${M}/signoff-sheet?format=xlsx`, cfo)).status, 200);
  if (process.env.PACK64_SHEET) writeFileSync(process.env.PACK64_SHEET, (await t.api.raw('GET', `${M}/signoff-sheet?format=csv`, aud)).buffer.toString('utf8'));
  // a delta load skips what was migrated; a second full load is refused
  assert.equal((await t.call(fin, 'POST', `${M}/objects/OB-AP/runs`, { type: 'FINAL', csv: F('ap-open-items.csv'), controls: OBJECTS[1].controls })).status, 409);
  const d = await t.call(fin, 'POST', `${M}/objects/OB-AP/runs`, { type: 'FINAL', csv: F('ap-open-items.csv'), controls: { ...OBJECTS[1].controls }, delta: true });
  assert.equal(d.json.data.status, 'LOADED'); assert.equal(d.json.data.detail.skipped, 3); assert.equal(t.db.prepare("SELECT COUNT(*) AS n FROM mig_opening_items WHERE item_kind = 'AP'").get().n, 3);
});

test('PACK-64 validation: refused rows name the column; a failing reconciliation keeps nothing; roles; flag off; another company', async () => {
  const t = await setup();
  assert.equal((await t.call(it, 'POST', `${M}/objects`, { code: 'OB-AP', name: 'Open payables', kind: 'AP_OPEN_ITEMS', phase: 'MASTERS', sequence: 1, ownerRole: 'ACCMGR' })).status, 422, 'not in the masters phase');
  assert.equal((await t.call(it, 'POST', `${M}/objects`, { code: 'OB-AP', name: 'Open payables', kind: 'AP_OPEN_ITEMS', phase: 'OPEN_DOCUMENTS', sequence: 1, ownerRole: 'ACCMGR' })).status, 201);
  assert.equal((await t.call(it, 'POST', `${M}/objects`, { code: 'OB-RA', name: 'RA bills', kind: 'RA_BILLS_TO_DATE', phase: 'BALANCES', sequence: 2, ownerRole: 'COMMGR' })).status, 201);
  const bad = 'partnerCode,docNo,docDate,dueDate,amount,outstanding,projectCode\nV-009,B-1,31-02-2026,,100,50,P-001\nV-001,B-2,01-03-2026,,100,150,P-404\nV-001,B-3,01-03-2026,,abc,10,\nV-001,B-4,01-03-2026,,100,100,\nV-001,B-4,02-03-2026,,100,100,\n';
  const r = (await t.call(fin, 'POST', `${M}/objects/OB-AP/runs`, { type: 'TRIAL', csv: bad })).json.data;
  assert.equal(r.status, 'FAILED'); const msg = JSON.stringify(r.problems);
  for (const s of ['V-009 is not a business partner', '31-02-2026 is not a date', 'outstanding is more than the bill', 'P-404 is not a project', 'abc is not an amount', 'B-4 is twice in the extract']) assert.ok(msg.includes(s), s);
  assert.deepEqual(r.problems.map((p) => p.line), [1, 2, 3, 5]);
  const report = (await t.api.raw('GET', `${M}/runs/${r.id}/report?format=csv`, aud)).buffer.toString('utf8');
  assert.match(report, /Row refused,1,partnerCode,,,V-009 is not a business partner/);
  // RA arithmetic and the control total
  const ra = (await t.call(com, 'POST', `${M}/objects/OB-RA/runs`, { type: 'TRIAL', csv: 'projectCode,partnerCode,docNo,docDate,gross,retention,advanceRecovered,otherDeductions,net,received\nP-001,C-001,RA-1,01-03-2026,1000,50,0,0,900,0\n' })).json.data;
  assert.match(JSON.stringify(ra.problems), /net should be 950.00/);
  const off = (await t.call(com, 'POST', `${M}/objects/OB-RA/runs`, { type: 'TRIAL', csv: 'projectCode,partnerCode,docNo,docDate,gross,net\nP-001,C-001,RA-1,01-03-2026,1000,1000\n', controls: { total: '1200.00' } })).json.data;
  assert.equal(off.status, 'FAILED'); assert.ok(off.reconciliation.some((x) => x.check === 'Gross billed to date' && !x.ok));
  assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM mig_opening_items').get().n, 0);
  // roles and scope
  assert.equal((await t.call(se, 'POST', `${M}/objects/OB-AP/runs`, { type: 'TRIAL', csv: bad })).status, 403);
  assert.equal((await t.api.raw('GET', `${M}/signoff-sheet?format=csv`, se)).status, 403);
  assert.equal((await t.api.raw('GET', `${M}/runs/${r.id}/report?format=csv`, as('ITADM', 'p64-it', '2'))).status, 404, 'another company');
  assert.equal((await t.api.raw('GET', `${M}/signoff-sheet?format=doc`, aud)).status, 400);
  // the flag off: no opening kinds, no reports
  const t2 = await setup({ flag: false });
  assert.equal((await t2.call(it, 'POST', `${M}/objects`, { code: 'OB-AP', name: 'Open payables', kind: 'AP_OPEN_ITEMS', phase: 'BALANCES', sequence: 1, ownerRole: 'ACCMGR' })).status, 422);
  assert.ok(!(await t2.call(it, 'GET', M)).json.data.kinds.some((k) => k.code === 'AP_OPEN_ITEMS'));
  assert.equal((await t2.api.raw('GET', `${M}/signoff-sheet?format=csv`, aud)).status, 404);
});
