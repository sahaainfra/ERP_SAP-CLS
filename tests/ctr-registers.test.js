import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { U, ready, approvedContract } from './ctr-helpers.js';
import { ctrOf } from '../src/server/modules/ctr/index.js';

// P594 P596 P597 P598: every column of the contract, amendment, bank guarantee and insurance registers has its value, and their exports are
// the register as shown (search, filters, sort), every row of it, within the export grant as well as the view grant, behind the flag.
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const plus = (n) => new Date(Date.now() + 5.5 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
const csvOf = async (r, who, path) => { const x = await r.api.raw('GET', `/api/v1/ctr${path}`, { ...who }); return { status: x.status, rows: x.headers.get('x-export-rows'), lines: x.buffer.toString('utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/), name: /filename="([^"]+)"/.exec(x.headers.get('content-disposition') ?? '')?.[1] }; };
const bgBody = (r, o = {}) => ({ projectId: r.A, bgNo: `BG-${Math.random().toString(36).slice(2, 8)}`, direction: 'GIVEN', bgType: 'PERFORMANCE', contractId: null, partnerId: r.client, bankName: 'State Bank of India', amount: 1_000_000, issueDate: plus(-10), expiryDate: plus(200), claimExpiry: plus(380), marginPct: 10, commissionPct: 1, ...o });

test('P594 P596 the contract and amendment registers fill Type and Completion, and export what the filters show', async () => {
  const r = await ready(opened); const k = await approvedContract(r, { contractNo: 'SHA/2026/14' });
  const list = (await r.call(U.com, 'GET', '/contracts?sort=-docNo')).json; assert.equal(list.meta.total, 1);
  assert.deepEqual([list.data[0].type, list.data[0].completion], ['ITEM_RATE', '2028-03-31'], 'the list columns type and completion carry values');
  const am = await r.call(U.com, 'POST', '/amendments', { contractId: k.id, kind: 'AMENDMENT', description: 'Extended to 30 September 2028', valueChange: 0, newCompletion: '2028-09-30', terms: {} }); assert.equal(am.status, 201, JSON.stringify(am.json));
  await r.call(U.com, 'POST', `/amendments/${am.json.data.id}/submit`); for (const who of [U.com2, U.pd, U.dir]) await r.act(who, r.wf('ctr_amendments', am.json.data.id));
  assert.equal((await r.call(U.com, 'GET', '/contracts')).json.data[0].completion, '2028-09-30', 'the revised completion is the one shown');
  const all = await csvOf(r, U.com, '/contracts/export'); assert.equal(all.status, 200); assert.equal(all.rows, '1'); assert.equal(all.lines[0], 'Record,Contract no.,Project,Client,Type,Original,Revised,Pending variations,Completion,State,Status', 'the CSV keeps its columns'); assert.match(all.name, /^contracts-\d{4}-\d{2}-\d{2}\.csv$/);
  const none = await csvOf(r, U.com, '/contracts/export?q=no-such-contract&format=csv'); assert.equal(none.status, 200); assert.equal(none.rows, '0'); assert.equal(none.lines.length, 1, 'only the header when the search matches nothing');
  assert.equal((await csvOf(r, U.com, '/contracts/export?filter[status]=DRAFT')).rows, '0'); assert.equal((await csvOf(r, U.com, '/contracts/export?filter[status]=APPROVED')).rows, '1');
  assert.equal((await csvOf(r, U.com, '/contracts/export?filter[bogus]=1')).status, 400, 'a parameter the list does not know is refused');
  assert.equal((await csvOf(r, U.pm, '/contracts/export')).status, 403, 'the project manager sees the register but holds no export grant');
  const amCsv = await csvOf(r, U.com, '/amendments/export?filter[kind]=AMENDMENT'); assert.equal(amCsv.rows, '1'); assert.equal((await csvOf(r, U.com, '/amendments/export?filter[kind]=SUPPLEMENTARY')).rows, '0');
  const xl = await r.api.raw('GET', '/api/v1/ui/lists/ctr.contracts/export?format=xlsx&filter[status]=APPROVED', { ...U.com }); assert.equal(xl.status, 200); assert.equal(xl.headers.get('x-export-rows'), '1');
  const pdf = await r.api.raw('GET', '/api/v1/ui/lists/ctr.amendments/export?format=pdf', { ...U.com }); assert.equal(pdf.status, 200); assert.equal(pdf.headers.get('x-export-rows'), '1');
  const audit = r.d.prepare("SELECT reason FROM core_audit_log WHERE entity = 'ctr_contracts' AND action = 'export' ORDER BY id").all().map((a) => a.reason); assert.deepEqual(audit.slice(0, 4), ['1 row(s)', '0 row(s)', '0 row(s)', '1 row(s)'], 'every CSV export is audited with its row count');
  r.d.prepare("UPDATE core_feature_flags SET enabled = 0 WHERE key = 'ff.ctr.p2101'").run();
  assert.equal((await r.api.raw('GET', '/api/v1/ui/lists/ctr.contracts/export?format=csv', { ...U.com2 })).status, 404, 'with the flag off the list route exports nothing either (another user: exports are rate limited per person)');
  assert.equal((await csvOf(r, U.com2, '/contracts/export')).status, 404);
});

test('P597 P598 the guarantee and policy registers fill Type, Bank and Expiry, and export every row the filters show within the export grant', async () => {
  const r = await ready(opened); const sc = ctrOf(r.d).svc;
  for (let i = 0; i < 101; i += 1) assert.equal((await r.call(U.com, 'POST', '/bank-guarantees', bgBody(r, { bgNo: `PBG-${String(i).padStart(3, '0')}` }))).status, 201);
  assert.equal((await r.call(U.com, 'POST', '/bank-guarantees', bgBody(r, { bgNo: 'RBG-1', direction: 'RECEIVED', bgType: 'RETENTION', bankName: 'Axis Bank', expiryDate: plus(30), claimExpiry: plus(60) }))).status, 201);
  assert.equal((await r.call(U.com, 'POST', '/bank-guarantees', bgBody(r, { projectId: r.B, bgNo: 'BBG-1', bankName: 'HDFC Bank' }))).status, 201);
  const first = (await r.call(U.com, 'GET', '/bank-guarantees?sort=expiry')).json; assert.equal(first.meta.total, 103);
  assert.deepEqual([first.data[0].bgNo, first.data[0].type, first.data[0].bank, first.data[0].expiry], ['RBG-1', 'RETENTION', 'Axis Bank', plus(30)], 'type, bank and expiry carry values; the soonest expiry first');
  const all = await csvOf(r, U.com, '/bank-guarantees/export?sort=expiry'); assert.equal(all.rows, '103', 'more than one page of 100 is exported whole'); assert.equal(all.lines.length, 104); assert.match(all.lines[1], /^[^,]+,RBG-1,/, 'in the order of the register');
  assert.equal(all.lines[0], 'Record,BG no.,Project,Direction,Type,Party,Bank,Amount,Issued,Expiry,Claim period,State');
  const rec = await csvOf(r, U.com, '/bank-guarantees/export?filter[direction]=RECEIVED'); assert.equal(rec.rows, '1'); assert.match(rec.lines[1], /RBG-1/);
  assert.equal((await csvOf(r, U.com, '/bank-guarantees/export?q=HDFC')).rows, '1', 'the search applies too');
  const xl = await r.api.raw('GET', '/api/v1/ui/lists/ctr.bank_guarantees/export?format=xlsx&filter[bank]=Axis%20Bank', { ...U.com }); assert.equal(xl.status, 200); assert.equal(xl.headers.get('x-export-rows'), '1');
  // a reader who sees every project but may export only project A exports only project A's guarantees
  const { authzOf } = await import('../src/server/platform/authz/index.js'); const authz = authzOf(r.d); authz.seed();
  const userId = Number(r.d.prepare("INSERT INTO iam_users (company_id, username, display_name, roles_json) VALUES (1, 'bg-reader', 'Guarantee reader', '[]')").run().lastInsertRowid);
  const grant = r.d.prepare("INSERT INTO iam_assignments (company_id, user_id, role_id, scope_type, scope_ids_json, status, created_by) SELECT 1, ?, id, ?, ?, 'ACTIVE', 'test' FROM iam_roles WHERE code = ?");
  grant.run(userId, 'COMPANY', '[]', 'QS'); grant.run(userId, 'PROJECT', JSON.stringify([r.A]), 'COMMGR'); authz.invalidate();
  const reader = { companyId: 1, user: 'bg-reader', userId, roles: [] };
  assert.equal(sc.guarantees.list(reader, {}).meta.total, 103, 'the register shows both projects');
  const scoped = sc.guarantees.exportCsv(reader, {}); assert.equal(scoped.rows, 102, 'the export leaves out project B'); assert.doesNotMatch(scoped.buffer.toString('utf8'), /BBG-1/);
  assert.equal(sc.guarantees.exportSource(reader, { q: '', filters: [], sort: [], page: 1, pageSize: 25, offset: 0 }).count(), 102);
  // insurance policies
  for (const [no, type, to] of [['CAR-1', 'CAR', plus(40)], ['WC-1', 'WORKMEN_COMP', plus(300)]]) assert.equal((await r.call(U.com, 'POST', '/insurances', { projectId: r.A, contractId: null, policyType: type, policyNo: no, insurer: 'New India Assurance', sumInsured: 5_000_000, premium: 10_000, validFrom: plus(-30), validTo: to, coverage: null })).status, 201);
  const pol = (await r.call(U.com, 'GET', '/insurances?sort=validTo')).json; assert.deepEqual(pol.data.map((x) => [x.policyNo, x.type]), [['CAR-1', 'CAR'], ['WC-1', 'WORKMEN_COMP']]);
  const wc = await csvOf(r, U.com, '/insurances/export?filter[type]=WORKMEN_COMP'); assert.equal(wc.rows, '1'); assert.match(wc.lines[1], /WC-1/); assert.equal(wc.lines[0], 'Record,Policy no.,Project,Type,Insurer,Sum insured,Premium,Valid from,Valid to,State');
  assert.equal((await csvOf(r, U.pm, '/insurances/export')).status, 403, 'the project manager holds no insurance export grant');
  r.d.prepare("UPDATE core_feature_flags SET enabled = 0 WHERE key = 'ff.ctr.p2102'").run();
  assert.equal((await r.api.raw('GET', '/api/v1/ui/lists/ctr.insurances/export?format=csv', { ...U.com })).status, 404); assert.equal((await r.api.raw('GET', '/api/v1/ui/lists/ctr.bank_guarantees/export?format=csv', { ...U.com })).status, 404);
});
