import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import '../src/server/modules/registry.js';
import { runtimeOf } from '../src/server/platform/runtime/index.js';
import { fill } from './qa-helpers.js';
import { setupCompany, startApi } from './helpers.js';

import { todayIST } from '../src/shared/dates.js'; // the business date (Asia/Kolkata), as the server reckons it
import { readFileSync } from 'node:fs';
import { readTallyXml } from '../src/server/modules/fin/tally.js';
// Part 29.02: business connectors on the integration hub.
// T-01 a bank statement sync matches transactions, and biometric duplicates are de-duplicated; FR-01 penny-drop; FR-02 Tally export with
// approved mappings and reconciliation; FR-03 punches into attendance through its own service (BR-01); FR-05 telematics; FR-07 health, logs,
// runs and errors; section 8: ITADM configures, ACCMGR/HRMGR approve mappings; mappings are used only once approved.
const A = '/api/v1/admin/connectors';
let seq = 0; const key = () => ({ 'content-type': 'application/json', 'idempotency-key': `con-${Date.now().toString(36)}-${(seq += 1)}` });
const as = (roles, user) => ({ roles, user, company: '1' });
const it = as('ITADM', 'con-it'); const acc = as('ACCMGR', 'con-acc'); const hr = as('HRMGR', 'con-hr'); const plm = as('PLANTMGR', 'con-plm'); const se = as('SE', 'con-se'); const aud = as('AUD', 'con-aud');
const opened = []; after(async () => { for (const c of opened) await c(); });
const today = todayIST();
const ddmmyyyy = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** The connected systems: a bank, a biometric bridge and a telematics provider, all answering over HTTP. */
function systems(state) {
  return createServer((req, res) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => {
    const body = JSON.parse(b || '{}'); res.setHeader('content-type', 'application/json'); state.calls.push({ path: req.url, body });
    if (req.url === '/statements' && state.failStatement) {
      res.statusCode = 400;
      return res.end('{"error":"declined"}');
    }
    if (req.url === '/statements') return res.end(JSON.stringify({ format: 'CSV', content: state.statement }));
    if (req.url === '/penny-drop') return res.end(JSON.stringify({ valid: body.accountNo !== '000000000', nameAtBank: body.accountNo === '111122223333' ? 'SHREE CEMENT TRADERS PVT LTD' : 'SOMEONE ELSE', utr: 'PD1' }));
    if (req.url === '/punches') return res.end(JSON.stringify({ punches: state.punches }));
    if (req.url === '/readings') return res.end(JSON.stringify({ readings: state.readings }));
    res.statusCode = 404; return res.end('{}');
  }); });
}

async function setup() {
  const state = { calls: [], statement: '', punches: [], readings: [] };
  const srv = systems(state); await new Promise((r) => srv.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${srv.address().port}`;
  const api = await startApi(); opened.push(async () => { await api.close(); srv.close(); }); await setupCompany(api); const db = api.db;
  for (const [n, r] of [['con-it', 'ITADM'], ['con-acc', 'ACCMGR'], ['con-hr', 'HRMGR'], ['con-plm', 'PLANTMGR'], ['con-se', 'SE'], ['con-aud', 'AUD']]) db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(n, n, JSON.stringify([r]), `${n}@example.com`);
  db.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.admin.p2902', 1, 'Connectors fixture', 0, 1)").run();
  const project = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (1, 'CN-1', 'Ring road', 'ROAD', 'ACTIVE')").run().lastInsertRowid);
  const site = Number(db.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name) VALUES (1, ?, 'CN-S1', 'Ring road site')").run(project).lastInsertRowid);
  db.exec('PRAGMA foreign_keys = OFF');
  const conn = db.prepare("INSERT INTO core_connectors (company_id, code, name, type, provider, environment, config_json, status) VALUES (1, ?, ?, ?, ?, 'development', ?, 'ENABLED')");
  conn.run('bank.sbi', 'SBI host-to-host', 'bank', 'bank_http', JSON.stringify({ baseUrl: base, corporateId: 'CORP1' }));
  conn.run('bio.site1', 'Site 1 devices', 'biometric', 'biometric_http', JSON.stringify({ baseUrl: base, siteId: site }));
  conn.run('gps.fleet', 'Fleet GPS', 'maps', 'telematics_http', JSON.stringify({ baseUrl: base }));
  const gl = fill(db, 'fin_accounts', { company_id: 1, code: '1201', name: 'SBI current account', account_type: 'BANK', normal_side: 'DR' });
  const exp = fill(db, 'fin_accounts', { company_id: 1, code: '5101', name: 'Cement consumed', account_type: 'EXPENSE', normal_side: 'DR' });
  const bank = fill(db, 'fin_bank_accounts', { company_id: 1, code: 'SBI-CA', name: 'SBI current', bank_name: 'SBI', ifsc: 'SBIN0001234', account_no_enc: 'enc', account_last4: '4321', gl_account_id: gl });
  // the books: a payment of ₹ 1,18,000 released today with its UTR
  fill(db, 'pmt_payments', { company_id: 1, doc_no: 'PAY-1', proposal_id: 1, line_id: 1, partner_id: 1, payee_name: 'Shree Cement', pay_mode: 'NEFT', bank_account_id: bank, amount_paise: 11_800_000, released_on: today, paid_on: today, utr: 'UTR77', pay_status: 'PAID' });
  // two approved journals, one with an unmapped account
  const j1 = fill(db, 'fin_journals', { company_id: 1, doc_no: 'JV/1', voucher_type: 'JV', voucher_no: 'JV/1', voucher_date: today, kind: 'MANUAL', narration: 'Cement consumed', total_paise: 500_000, status: 'APPROVED', posted_at: today });
  fill(db, 'fin_journal_lines', { company_id: 1, journal_id: j1, line_no: 1, account_id: exp, debit_paise: 500_000, credit_paise: 0 });
  fill(db, 'fin_journal_lines', { company_id: 1, journal_id: j1, line_no: 2, account_id: gl, debit_paise: 0, credit_paise: 500_000 });
  const other = fill(db, 'fin_accounts', { company_id: 1, code: '9999', name: 'Suspense', account_type: 'GENERAL', normal_side: 'DR' });
  const j2 = fill(db, 'fin_journals', { company_id: 1, doc_no: 'JV/2', voucher_type: 'JV', voucher_no: 'JV/2', voucher_date: today, kind: 'MANUAL', narration: 'Suspense', total_paise: 1000, status: 'APPROVED', posted_at: today });
  fill(db, 'fin_journal_lines', { company_id: 1, journal_id: j2, line_no: 1, account_id: other, debit_paise: 1000, credit_paise: 0 });
  fill(db, 'fin_journal_lines', { company_id: 1, journal_id: j2, line_no: 2, account_id: gl, debit_paise: 0, credit_paise: 1000 });
  // an employee who punches at the site, and a machine with a tracker
  fill(db, 'hr_employees', { company_id: 1, emp_code: 'E-101', first_name: 'Ravi', full_name: 'Ravi Kumar', gender: 'MALE', dob: '1990-01-01', mobile: '9000000001', employment_type: 'PERMANENT', doj: '2024-01-01', record_status: 'APPROVED', project_id: project });
  fill(db, 'plt_equipment', { company_id: 1, doc_no: 'EQ-1', asset_code: 'EXC-07', class_item_id: 1, requested_by: 'plant', status: 'APPROVED' });
  db.exec('PRAGMA foreign_keys = ON');
  const call = (who, method, path, body) => api.call(method, path, { ...who, headers: key(), body });
  const approveMapping = async (who, proposed) => { const r = await call(who, 'POST', `${A}/mappings/requests/${proposed.requestId}/act`, { action: 'approve', comment: 'Checked' }); assert.equal(r.status, 200, JSON.stringify(r.json)); };
  return { api, db, call, state, bank, site, approveMapping };
}

test('T-01 FR-01 the bank statement sync reaches 23.06 and matches the payment; a second sync takes nothing twice; penny-drop compares the name', async () => {
  const t = await setup();
  t.state.statement = ['Txn Date,Narration,Ref No,Debit,Credit,Balance', `${ddmmyyyy(today)},NEFT SHREE CEMENT,UTR77,"1,18,000.00",,"8,82,000.00"`, `${ddmmyyyy(today)},BANK CHARGES,,59.00,,"8,81,941.00"`].join('\n');
  assert.equal((await t.call(it, 'POST', `${A}/bank.sbi/bank-statement`, { bankAccountId: t.bank, from: today, to: today })).json.data.status, 'FAILED', 'IT may run it, but the import needs the finance right (BR-01)');
  const r = await t.call(acc, 'POST', `${A}/bank.sbi/bank-statement`, { bankAccountId: t.bank, from: today, to: today });
  assert.equal(r.status, 201, JSON.stringify(r.json)); const run = r.json.data;
  assert.deepEqual([run.status, run.detail.lines, run.detail.matched, run.detail.unmatched], ['SUCCEEDED', 2, 1, 1], JSON.stringify(run.detail));
  assert.equal(t.db.prepare("SELECT match_status FROM fin_bank_statements WHERE ref = 'UTR77'").get().match_status, 'AUTO');
  const again = (await t.call(acc, 'POST', `${A}/bank.sbi/bank-statement`, { bankAccountId: t.bank, from: today, to: today })).json.data;
  assert.deepEqual([again.detail.lines, again.detail.duplicates], [0, 2], 'lines seen before are not taken twice');
  assert.equal(t.state.calls.find((c) => c.path === '/statements').body.accountRef, 'SBI-CA', 'the bank is asked by account code, never the stored number');
  assert.ok(t.db.prepare("SELECT 1 FROM core_integration_logs WHERE operation = 'fetchStatement' AND status = 'success'").get(), 'the hub logs the call');
  const ok = (await t.call(acc, 'POST', `${A}/bank.sbi/validate-account`, { ifsc: 'HDFC0000123', accountNo: '111122223333', name: 'Shree Cement Traders Pvt Ltd' })).json.data;
  assert.deepEqual([ok.status, ok.detail.valid, ok.detail.nameScore], ['SUCCEEDED', true, 100]);
  const bad = (await t.call(acc, 'POST', `${A}/bank.sbi/validate-account`, { ifsc: 'HDFC0000123', accountNo: '555566667777', name: 'Shree Cement Traders Pvt Ltd' })).json.data;
  assert.equal(bad.status, 'FAILED'); assert.match(bad.problems[0].message, /does not match/);
  const card = (await t.call(aud, 'GET', A)).json.data.rows.find(c => c.code === 'bank.sbi');
  assert.equal(card.lastRun.status, 'FAILED');
  assert.equal(Object.hasOwn(card.lastRun, 'providerError'), false, 'validation details stay off the health card');
  assert.equal((await t.call(se, 'POST', `${A}/bank.sbi/validate-account`, { ifsc: 'HDFC0000123', accountNo: '111122223333', name: 'x y' })).status, 403);
  // section 9: a bank connector whose activation (ITADM → CFO in the hub) is not yet approved cannot be synced
  t.db.prepare("INSERT INTO core_connectors (company_id, code, name, type, provider, environment, config_json, status) VALUES (1, 'bank.hdfc', 'HDFC', 'bank', 'bank_http', 'development', '{}', 'PENDING')").run();
  const pending = await t.call(acc, 'POST', `${A}/bank.hdfc/bank-statement`, { bankAccountId: t.bank, from: today, to: today });
  assert.equal(pending.status, 422); assert.match(pending.json.error.message, /activation needs approval/);
});

test('FR-07 a later configuration check preserves a failed sync diagnostic until the next run', async () => {
  const t = await setup();
  t.state.failStatement = true;
  const failed = await t.call(acc, 'POST', `${A}/bank.sbi/bank-statement`, { bankAccountId: t.bank, from: today, to: today });
  assert.equal(failed.json.data.status, 'FAILED');
  const failure = failed.json.data.problems[0];
  assert.equal(failure.code, 'PROVIDER_ERROR');
  assert.match(failure.message, /HTTP 400/);
  const probe = await t.call(acc, 'POST', `${A}/bank.sbi/health`, {});
  assert.equal(probe.json.data.status, 'ok');
  const card = async () => (await t.call(aud, 'GET', A)).json.data.rows.find(c => c.code === 'bank.sbi');
  const current = await card();
  assert.equal(current.lastCall.status, 'success');
  assert.equal(current.lastCall.error, null);
  assert.equal(current.lastRun.status, 'FAILED');
  assert.equal(current.lastRun.providerError, failure.message);
  const next = await t.call(acc, 'POST', `${A}/bank.sbi/validate-account`, { ifsc: 'HDFC0000123', accountNo: '111122223333', name: 'Shree Cement Traders Pvt Ltd' });
  assert.equal(next.json.data.status, 'SUCCEEDED');
  const recovered = await card();
  assert.equal(recovered.lastRun.status, 'SUCCEEDED');
  assert.ok(!recovered.lastRun.providerError);
});

test('T-01 FR-03 BR-01 biometric punches go through attendance: mapped device users, a punch pulled twice stored once', async () => {
  const t = await setup();
  // device user 17 is employee E-101 — used only once the HR manager approves the mapping
  const m = (await t.call(it, 'POST', `${A}/mappings`, { connector: 'bio.site1', entity: 'biometric_user', internal: 'E-101', external: '17', reason: 'Enrolled on the gate device' })).json.data;
  assert.equal(m.status, 'PENDING'); assert.equal(m.approver, 'HRMGR');
  assert.equal((await t.call(it, 'POST', `${A}/mappings/requests/${m.requestId}/act`, { action: 'approve', comment: 'self' })).status !== 200, true, 'IT cannot approve its own mapping');
  const at = `${today}T08:01:00+05:30`;
  t.state.punches = [{ logId: 'L1', userCode: '17', time: at, direction: 'IN', deviceSerial: 'ZK-1' }, { logId: 'L1', userCode: '17', time: at, direction: 'IN', deviceSerial: 'ZK-1' }, { logId: 'L2', userCode: '99', time: at, direction: 'IN', deviceSerial: 'ZK-1' }];
  const before = (await t.call(hr, 'POST', `${A}/bio.site1/biometric`, { since: `${today}T00:00:00Z` })).json.data;
  assert.equal(before.errors, 3, 'no approved mapping yet: device codes are not employee codes');
  await t.approveMapping(hr, m);
  const run = (await t.call(hr, 'POST', `${A}/bio.site1/biometric`, { since: `${today}T00:00:00Z` })).json.data;
  assert.deepEqual([run.detail.pulled, run.detail.stored + run.detail.refusedByRules, run.detail.replayed, run.errors], [3, 1, 1, 1], JSON.stringify(run));
  assert.match(run.problems[0].message, /not known/);
  assert.equal(t.db.prepare("SELECT COUNT(*) AS n FROM att_punches WHERE method = 'DEVICE'").get().n, 1, 'T-01: the duplicate is not stored');
  const again = (await t.call(hr, 'POST', `${A}/bio.site1/biometric`, { since: `${today}T00:00:00Z` })).json.data;
  assert.equal(again.detail.replayed, 2); assert.equal(t.db.prepare("SELECT COUNT(*) AS n FROM att_punches WHERE method = 'DEVICE'").get().n, 1);
});

test('FR-02 FR-05 FR-07 Tally export with approved mappings and reconciliation; telematics; health, runs and roles', async () => {
  const t = await setup();
  for (const [internal, external] of [['SBI Current A/c', '1201'], ['Cement Consumption', '5101']]) {
    const m = (await t.call(it, 'POST', `${A}/mappings`, { connector: 'ACCOUNTING_EXPORT', entity: 'gl_account', internal, external, reason: 'Ledger names in Tally' })).json.data;
    assert.equal(m.approver, 'ACCMGR'); await t.approveMapping(acc, m);
  }
  const ex = await t.call(acc, 'POST', `${A}/accounting-export`, { from: today, to: today, companyName: 'Main Infra' });
  assert.equal(ex.status, 201, JSON.stringify(ex.json)); const run = ex.json.data;
  assert.deepEqual([run.status, run.detail.journals, run.detail.exported, run.detail.debit, run.detail.credit, run.detail.balanced], ['PARTIAL', 2, 1, '5000.00', '5000.00', true]);
  assert.match(run.problems[0].message, /9999 Suspense has no approved Tally ledger mapping/);
  const file = await t.api.raw('GET', `${A}/runs/${run.id}/output`, acc); assert.equal(file.status, 200);
  const x = file.buffer.toString('utf8');
  assert.match(x, /<LEDGERNAME>Cement Consumption<\/LEDGERNAME><ISDEEMEDPOSITIVE>Yes<\/ISDEEMEDPOSITIVE><AMOUNT>-5000.00<\/AMOUNT>/);
  assert.match(x, /<LEDGER NAME="SBI Current A\/c" ACTION="Create">/); assert.match(x, /<SVCURRENTCOMPANY>Main Infra<\/SVCURRENTCOMPANY>/);
  assert.equal((await t.call(it, 'POST', `${A}/accounting-export`, { from: today, to: today })).status, 403, 'IT does not export the books');
  // telematics: the tracker id mapped to the asset code
  const m = (await t.call(it, 'POST', `${A}/mappings`, { connector: 'gps.fleet', entity: 'equipment', internal: 'EXC-07', external: 'TRK-555', reason: 'Tracker fitted on the excavator' })).json.data; await t.approveMapping(plm, m);
  t.state.readings = [{ trackerId: 'TRK-555', timestamp: `${today}T06:00:00Z`, lat: 17.4, lng: 78.5, engineHours: 1204.5, ignition: true, fuelLevel: 60 }];
  const tel = (await t.call(plm, 'POST', `${A}/gps.fleet/telematics`, { since: `${today}T00:00:00Z` })).json.data;
  assert.equal(tel.status, 'SUCCEEDED', JSON.stringify(tel)); assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM plt_telematics').get().n, 1);
  // FR-07: the list with health, the runs report and its export; roles
  const l = (await t.call(it, 'GET', A)).json.data; const bank = l.rows.find((c) => c.code === 'bank.sbi');
  assert.deepEqual([bank.health, l.canConfigure], ['UNKNOWN', true]); assert.equal(l.rows.find((c) => c.code === 'gps.fleet').health, 'HEALTHY');
  const runs = (await t.call(aud, 'GET', `${A}/runs`)).json.data; assert.ok(runs.total >= 2);
  assert.equal((await t.api.raw('GET', `${A}/runs/export?format=csv`, aud)).status, 200);
  assert.equal((await t.call(aud, 'POST', `${A}/mappings`, { connector: 'gps.fleet', entity: 'equipment', internal: 'X', external: 'Y', reason: 'auditor may not' })).status, 403);
  assert.equal((await t.call(se, 'GET', A)).status, 403);
  const dup = await t.call(it, 'POST', `${A}/mappings`, { connector: 'gps.fleet', entity: 'equipment', internal: 'EXC-08', external: 'TRK-556', reason: 'second tracker' });
  assert.equal((await t.call(it, 'POST', `${A}/mappings`, { connector: 'gps.fleet', entity: 'equipment', internal: 'EXC-09', external: 'TRK-556', reason: 'same tracker again' })).status, 409, JSON.stringify(dup.json));
  // volume: 100,000 runs list fast
  t.db.exec('BEGIN'); const ins = t.db.prepare("INSERT INTO int_sync_runs (company_id, connector_code, kind, direction, started_at, status) VALUES (1, 'bio.site1', 'BIOMETRIC', 'INBOUND', '2026-11-01T00:00:00Z', 'SUCCEEDED')");
  for (let i = 0; i < 100_000; i += 1) ins.run(); t.db.exec('COMMIT');
  const t0 = performance.now(); const v = await t.call(aud, 'GET', `${A}/runs?connector=bio.site1&pageSize=25`); assert.equal(v.status, 200); assert.ok(performance.now() - t0 < 500);
  void runtimeOf;
});

// PACK-38 (ff.core.pack38): ZKTeco/eSSL devices push their attendance log (ADMS); Tally files read back (recorded fixtures in tests/fixtures/pack38)
const fx = (name) => readFileSync(new URL(`./fixtures/pack38/${name}`, import.meta.url), 'utf8');
test('PACK-38 ADMS push: the device is known by its serial and address; its ATTLOG becomes device punches through the mapping; a resend is a replay; flag off 404', async () => {
  const t = await setup(); const I = '/api/v1/integrations/inbound/iclock';
  t.db.prepare("INSERT INTO core_connectors (company_id, code, name, type, provider, environment, config_json, status) VALUES (1, 'bio.zk', 'Gate devices (push)', 'biometric', 'zk_adms', 'development', ?, 'ENABLED')").run(JSON.stringify({ siteId: t.site, serials: 'ZKSN0001, ZKSN0002', allowedIps: '127.0.0.1, ::1, 198.51.100.0/24', utcOffsetMinutes: 330 }));
  const dev = (method, path, { body, ip } = {}) => t.api.raw(method, `${I}${path}`, { user: null, company: null, body, headers: { 'content-type': 'text/plain', ...(ip ? { 'x-real-ip': ip } : {}) } });
  assert.equal((await dev('GET', '/cdata?SN=ZKSN0001&options=all')).status, 404, 'flag off');
  t.db.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.core.pack38', 1, 'PACK-38 test', 0, 1)").run();
  const hs = await dev('GET', '/cdata?SN=ZKSN0001&options=all'); assert.equal(hs.status, 200); const opts = hs.buffer.toString();
  assert.match(opts, /^GET OPTION FROM: ZKSN0001\n/); assert.match(opts, /TimeZone=5.5/); assert.match(opts, /TransFlag=TransData AttLog/);
  assert.equal((await dev('GET', '/cdata?SN=ZKSN9999&options=all')).status, 404, 'a serial not registered');
  assert.equal((await dev('GET', '/cdata?SN=ZKSN0001&options=all', { ip: '203.0.113.9' })).status, 403, 'an address not allowed');
  assert.equal((await dev('GET', '/getrequest?SN=ZKSN0001', { ip: '198.51.100.40' })).buffer.toString(), 'OK');
  // the device user 1001 is the employee E-101 once HR approves the mapping
  const m = (await t.call(it, 'POST', `${A}/mappings`, { connector: 'bio.zk', entity: 'biometric_user', internal: 'E-101', external: '1001', reason: 'Enrolled on the gate device' })).json.data; await t.approveMapping(hr, m);
  const log = fx('zk-attlog.txt').replaceAll('2026-11-30', today);
  const up = await dev('POST', '/cdata?SN=ZKSN0001&table=ATTLOG&Stamp=9999', { body: log }); assert.equal(up.status, 200, up.buffer.toString().slice(0, 400)); assert.equal(up.buffer.toString(), 'OK: 4');
  const run = t.db.prepare("SELECT * FROM int_sync_runs WHERE connector_code = 'bio.zk' AND kind = 'BIOMETRIC' ORDER BY id DESC").get(); const d = JSON.parse(run.detail_json); const errs = JSON.parse(run.errors_json);
  assert.deepEqual([d.lines, d.stored + d.refusedByRules, d.replayed, run.errors], [4, 2, 0, 2], run.detail_json);
  assert.ok(errs.some((e) => /2002/.test(e.ref)), 'the device user 2002 has no employee'); assert.ok(errs.some((e) => /Not an attendance line/.test(e.message)));
  const punches = t.db.prepare("SELECT punch_type, client_uuid FROM att_punches WHERE method = 'DEVICE' ORDER BY id").all();
  assert.deepEqual(punches.map((p) => [p.punch_type, p.client_uuid]), [['IN', `adms-ZKSN0001-1001-${today}T08:58:12`], ['OUT', `adms-ZKSN0001-1001-${today}T18:05:40`]]);
  const again = await dev('POST', '/cdata?SN=ZKSN0001&table=ATTLOG', { body: log }); assert.equal(again.buffer.toString(), 'OK: 4');
  assert.equal(JSON.parse(t.db.prepare("SELECT detail_json FROM int_sync_runs WHERE connector_code = 'bio.zk' ORDER BY id DESC").get().detail_json).replayed, 2, 'the same lines again are replays');
  assert.equal(t.db.prepare("SELECT COUNT(*) AS n FROM att_punches WHERE method = 'DEVICE'").get().n, 2);
  assert.equal((await dev('POST', '/cdata?SN=ZKSN0001&table=OPERLOG', { body: 'OPLOG 4\t0\t2026-11-30 10:00:00\t0\t0\t0\t0' })).buffer.toString(), 'OK: 0', 'other tables acknowledged, not kept');
  assert.equal((await dev('POST', '/cdata?table=ATTLOG', { body: log })).status, 400, 'no serial');
});

test('PACK-38 Tally: our export reads back balanced; a Tally masters file goes through the mapping report; a day book is reconciled against the chart', async () => {
  const t = await setup();
  for (const [internal, external] of [['SBI Current A/c', '1201'], ['Cement Consumption', '5101']]) { const m = (await t.call(it, 'POST', `${A}/mappings`, { connector: 'ACCOUNTING_EXPORT', entity: 'gl_account', internal, external, reason: 'Tally ledger name' })).json.data; await t.approveMapping(acc, m); }
  const ex = (await t.call(acc, 'POST', `${A}/accounting-export`, { from: today, to: today, companyName: 'Main Infra' })).json.data; assert.ok(ex?.id, JSON.stringify(ex).slice(0, 400));
  const back = readTallyXml((await t.api.raw('GET', `${A}/runs/${ex.id}/output`, acc)).buffer.toString('utf8'));
  assert.deepEqual([back.vouchers.length, back.vouchers.every((v) => v.balanced), back.vouchers[0].debitPaise, back.problems.length], [1, true, 500_000, 0], 'round trip: what we export, Tally (and we) read the same way');
  assert.ok(back.ledgers.some((l) => l.name === 'SBI Current A/c'));
  { const m = (await t.call(it, 'POST', `${A}/mappings`, { connector: 'ACCOUNTING_EXPORT', entity: 'gl_account', internal: 'HDFC Bank Current A/c', external: '1201', reason: 'The bank ledger in the old Tally books' })).json.data; await t.approveMapping(acc, m); }
  // a Tally masters export, recorded: ledgers, the group, opening balances turned debit-positive, entities decoded
  const masters = readTallyXml(fx('tally-masters.xml'));
  assert.deepEqual(masters.ledgers.map((l) => [l.name, l.parent, l.openingBalance]), [['Sri Venkateswara Traders', 'Sundry Creditors', -125000], ['HDFC Bank Current A/c', 'Bank Accounts', 450000.5], ['Cement & Steel Purchases', 'Purchase Accounts', 0], ['Input CGST 9%', 'Duties & Taxes', 0], ['Mess Charges', 'Site Expenses', 0]]);
  assert.deepEqual(masters.groups, [{ name: 'Site Expenses', parent: 'Indirect Expenses' }]); assert.equal(masters.ledgers[0].gstin, '36AABCS1234K1Z5');
  const xmlPost = (path, body) => t.api.raw('POST', `/api/v1/fin${path}`, { ...acc, body, headers: { 'content-type': 'application/xml' } });
  assert.equal((await xmlPost('/import/tally-xml/preview', fx('tally-masters.xml'))).status, 404, 'flag off');
  t.db.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.core.pack38', 1, 'PACK-38 test', 0, 1)").run();
  const pv = await xmlPost('/import/tally-xml/preview', fx('tally-masters.xml')); assert.equal(pv.status, 200, pv.buffer.toString().slice(0, 300));
  assert.equal(pv.json.data.tally.ledgers, 5); assert.equal(pv.json.data.tally.gstins[0].gstin, '36AABCS1234K1Z5');
  assert.equal((await xmlPost('/import/tally-xml/preview', '<html>not tally</html>')).status, 400);
  // a day book: two vouchers balance, one does not; ledgers this chart does not have are named
  const dbk = await xmlPost('/journals/tally-xml/preview', fx('tally-daybook.xml')); assert.equal(dbk.status, 200, dbk.buffer.toString().slice(0, 300)); const r = dbk.json.data;
  assert.deepEqual([r.count, r.unbalanced, r.vouchers[0].debit, r.vouchers[0].credit, r.vouchers[2].balanced], [3, 1, 82840, 82840, false]);
  assert.deepEqual(r.unknownLedgers, ['Cement & Steel Purchases', 'Input CGST 9%', 'Mess Charges', 'Sri Venkateswara Traders'], 'HDFC is known through the export mapping');
  assert.equal(r.vouchers[1].entries.find((e) => e.ledger === 'HDFC Bank Current A/c').account.code, '1201');
  assert.equal((await t.api.raw('POST', '/api/v1/fin/journals/tally-xml/preview', { ...se, body: fx('tally-daybook.xml'), headers: { 'content-type': 'application/xml' } })).status, 403);
});

test('PACK-38 the Tally reader is linear: a file of unclosed tags is refused or read at once, never slow', () => {
  const hostile = `<ENVELOPE><TALLYMESSAGE>${'<LEDGER NAME="x">'.repeat(200_000)}</TALLYMESSAGE></ENVELOPE>`; // ~3.4 MB, under the 5 MB limit
  const t0 = Date.now(); const r = readTallyXml(hostile); const ms = Date.now() - t0;
  assert.deepEqual([r.ledgers.length, r.vouchers.length], [0, 0], 'no ledger closes, so none is read');
  assert.ok(ms < 1500, `read in ${ms} ms`);
  // nested names that share a prefix are told apart (LEDGER vs LEDGERENTRIES.LIST)
  const one = readTallyXml('<ENVELOPE><TALLYMESSAGE><LEDGER NAME="Cash"><PARENT>Cash-in-Hand</PARENT></LEDGER><LEDGERS>no</LEDGERS></TALLYMESSAGE></ENVELOPE>');
  assert.deepEqual(one.ledgers.map((l) => [l.name, l.parent]), [['Cash', 'Cash-in-Hand']]);
});
