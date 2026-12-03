import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import '../src/server/modules/registry.js';
import { governedOf } from '../src/server/modules/bi/governed.js';
import { authzOf } from '../src/server/platform/authz/index.js';
import { todayIST } from '../src/shared/dates.js';
import { setupCompany, startApi } from './helpers.js';

// PACK-62 (27.01-27.03, ADR-816): governed datasets with row-level scope, certification through the metric catalogue's maker-checker chain,
// monthly snapshots read with the same scope, a builder that only runs certified datasets, saved reports, and schedules delivered through
// the outbound gateway of PACK-60 (messages are queued in comm_messages; nothing is sent: no delivery worker runs in the test).
const G = '/api/v1/bi/governed';
let seq = 0;
const key = (k) => ({ 'idempotency-key': `pack62-${k ?? `${Date.now().toString(36)}-${(seq += 1)}`}` });
const as = (roles, user, company = '1') => ({ roles, user, company });
const qs = as('QS', 'g-qs'); const pcm = as('PCMGR', 'g-pcm'); const cfo = as('CFO', 'g-cfo'); const pm = as('PM', 'g-pm'); const qce = as('QCE', 'g-qce');
const ops = as('SYSADM,QS', 'g-ops'); const acc = as('ACCMGR', 'g-acc'); const other = as('QS', 'g-qs', '2');
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const month = todayIST().slice(0, 7);

async function setup({ flag = true } = {}) {
  const api = await startApi(); opened.push(api); await setupCompany(api); const { db } = api;
  const user = db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email, mobile) VALUES (1, ?, ?, ?, ?, ?)');
  for (const [n, r, email] of [['g-qs', 'QS', 'g-qs@example.com'], ['g-qs2', 'QS', null], ['g-pcm', 'PCMGR', 'g-pcm@example.com'], ['g-cfo', 'CFO', 'g-cfo@example.com'],
    ['g-pm', 'PM', 'g-pm@example.com'], ['g-pm2', 'PM', 'g-pm2@example.com'], ['g-acc', 'ACCMGR', 'g-acc@example.com']]) user.run(n, n, JSON.stringify([r]), email, null);
  const fl = db.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, ?, 'PACK-62 fixture', 0, 1)");
  for (const c of [1, 2]) for (const code of ['ff.bill.p2203', 'ff.bill.p2205', 'ff.qa.p1806', ...(flag ? ['ff.bi.pack62'] : [])]) fl.run(code, c);
  if (!db.prepare('SELECT 1 FROM org_companies WHERE id = 2').get()) db.prepare("INSERT INTO org_companies (id, code, legal_name, short_name) VALUES (2, 'OTH62', 'Other Infra', 'OTH')").run();
  const project = (code) => Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (1, ?, ?, 'BUILDING', 'ACTIVE')").run(code, `${code} project`).lastInsertRowid);
  const P = project('G62-P'); const Q = project('G62-Q');
  const S = Number(db.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, constitution, steward_role, partner_status) VALUES (1, 'SUB62', 'Kaveri Builders', 'OTHER', 'COMMGR', 'ACTIVE')").run().lastInsertRowid);
  // the source registers only (their own chains of foreign keys are not needed by the datasets)
  db.exec('PRAGMA foreign_keys = OFF');
  const cb = db.prepare(`INSERT INTO bill_client_bills (company_id, doc_no, bill_no, org_project_id, contract_id, seq_no, period_from, period_to, gross_paise, gst_paise, deductions_paise, net_paise, status, client_state)
    VALUES (?, ?, ?, ?, ?, ?, '2026-10-01', ?, ?, 0, ?, ?, ?, 'SENT')`);
  const bills = {
    p1: Number(cb.run(1, 'CB1', 'CB1', P, 901, 1, '2026-10-31', 100000000, 10000000, 90000000, 'APPROVED').lastInsertRowid),
    p2: Number(cb.run(1, 'CB2', 'CB2', P, 901, 2, '2026-11-30', 50000000, 5000000, 45000000, 'SUBMITTED').lastInsertRowid),
    q1: Number(cb.run(1, 'CB3', 'CB3', Q, 902, 1, '2026-11-30', 30000000, 0, 30000000, 'APPROVED').lastInsertRowid),
    x1: Number(cb.run(2, 'CBX', 'CBX', P, 903, 1, '2026-11-30', 999900000, 0, 999900000, 'APPROVED').lastInsertRowid),
  };
  db.prepare(`INSERT INTO bill_client_bills (company_id, doc_no, bill_no, org_project_id, contract_id, seq_no, period_from, period_to, gross_paise, net_paise, status, client_state)
    VALUES (1, 'CB4', 'CB4', ?, 901, 3, '2026-11-01', '2026-11-30', 7000000, 7000000, 'CANCELLED', 'SENT')`).run(P);
  const sb = db.prepare(`INSERT INTO bill_sub_bills (company_id, doc_no, bill_no, org_project_id, wo_id, subcontractor_id, seq_no, period_from, period_to, gross_paise, tds_paise, deductions_paise, net_paise, status)
    VALUES (1, ?, ?, ?, ?, ?, 1, '2026-11-01', '2026-11-30', ?, ?, ?, ?, 'APPROVED')`);
  sb.run('SB1', 'SB1', P, 911, S, 20000000, 400000, 1000000, 18600000); sb.run('SB2', 'SB2', Q, 912, S, 8000000, 160000, 400000, 7440000);
  const sn = db.prepare(`INSERT INTO qa_snags (company_id, doc_no, org_project_id, category, description, raised_by, punch_class, priority, status, due_date)
    VALUES (1, ?, ?, 'CIVIL', 'Crack in plaster', 'qce', 'A', 'HIGH', ?, ?)`);
  sn.run('SN1', P, 'OPEN', '2026-01-10'); sn.run('SN2', P, 'RECTIFIED', '2026-01-10'); sn.run('SN3', Q, 'OPEN', '2099-01-01');
  db.exec('PRAGMA foreign_keys = ON');
  const get = (who, path) => api.call('GET', G + path, who);
  const post = (who, path, body, k = key()) => api.call('POST', G + path, { ...who, body, headers: k });
  const put = (who, path, body) => api.call('PUT', G + path, { ...who, body });
  const certify = async (dataset) => {
    const r = await post(pcm, `/datasets/${dataset}/certification`, { certify: true, reason: 'Reviewed definition and sources' });
    assert.equal(r.status, 201, JSON.stringify(r.json));
    const d = await post(cfo, `/certification-requests/${r.json.data.id}/decision`, { action: 'approve', comment: 'ok' });
    assert.equal(d.status, 200, JSON.stringify(d.json));
  };
  return { api, db, P, Q, S, bills, get, post, put, certify };
}

const totals = (rows, k = 'project') => Object.fromEntries(rows.map((r) => [r[k], r]));

test('Governed Reports navigation matches catalogue access for readers, certifiers and employees', async () => {
  const { api, get } = await setup();
  for (const [who, allowed] of [[qs, true], [qce, true], [pcm, true], [as('EMP', 'g-worker'), false]]) {
    const response = await api.call('GET', '/api/v1/ui/navigation', who);
    assert.equal(response.status, 200);
    const { groups, denied } = response.json.data;
    assert.equal((await get(who, '/datasets')).status, allowed ? 200 : 403);
    assert.equal(groups.some((group) => group.pages.some((page) => page.route === '/bi/governed')), allowed, who.roles);
    assert.equal(denied.some((entry) => entry.route === '/bi/governed' && entry.reason === 'permission'), !allowed);
  }
});

test('PACK-62 flag, catalogue by source permission, and certification by maker-checker before any query', async () => {
  const off = await setup({ flag: false });
  assert.equal((await off.get(qs, '/datasets')).status, 404, 'the flag is off by default: nothing is there');
  const t = await setup();
  const { get, post } = t;
  assert.deepEqual((await get(qs, '/datasets')).json.data.map((d) => d.code), ['client-billing', 'subcontract-billing'], 'QS sees the billing datasets');
  assert.deepEqual((await get(qce, '/datasets')).json.data.map((d) => d.code), ['snags'], 'QCE sees only snags');
  assert.equal((await get(qs, '/datasets/snags')).status, 403, 'no source permission: 403');
  assert.equal((await get(qs, '/datasets/nothing')).status, 404);
  const q = { dataset: 'client-billing', dimensions: ['project'], measures: ['gross', 'net'] };
  const before = await post(qs, '/query', q);
  assert.equal(before.status, 409, 'an uncertified dataset is not usable in the builder');
  // maker-checker
  assert.equal((await post(qs, '/datasets/client-billing/certification', { certify: true, reason: 'Reviewed definition' })).status, 403, 'QS cannot certify');
  assert.equal((await post(pcm, '/datasets/client-billing/certification', { certify: true, reason: 'x' })).status, 400, 'a reason of at least 5 characters');
  assert.equal((await post(pcm, '/datasets/client-billing/certification', { certify: true, reason: 'Reviewed definition' }, {})).status, 400, 'an idempotency key is needed');
  const k = key('cert-1');
  const req = await post(pcm, '/datasets/client-billing/certification', { certify: true, reason: 'Reviewed definition' }, k);
  assert.equal(req.status, 201, JSON.stringify(req.json));
  const again = await post(pcm, '/datasets/client-billing/certification', { certify: true, reason: 'Reviewed definition' }, k);
  assert.equal(again.status, 201); assert.equal(again.json.data.id, req.json.data.id, 'replay returns the same request');
  assert.equal((await post(pcm, '/datasets/client-billing/certification', { certify: true, reason: 'Reviewed again' })).status, 409, 'one open request at a time');
  assert.equal((await post(pcm, `/certification-requests/${req.json.data.id}/decision`, { action: 'approve', comment: 'mine' })).status, 403, 'the maker cannot approve');
  assert.equal((await post(cfo, `/certification-requests/${req.json.data.id}/decision`, { action: 'approve', version: 99 })).status, 409, 'stale request version');
  assert.equal((await post(cfo, `/certification-requests/${req.json.data.id}/decision`, { action: 'approve', comment: 'ok' })).status, 200);
  const ds = (await get(qs, '/datasets/client-billing')).json.data;
  assert.equal(ds.certified, true); assert.equal(ds.certification.certNo, 1);
  assert.equal((await get(pcm, '/datasets/client-billing/certification')).json.data[0].status, 'APPROVED');
  assert.ok(t.db.prepare("SELECT 1 FROM core_audit_log WHERE entity = 'bi_dataset' AND action = 'certification'").get());
  assert.ok(t.db.prepare("SELECT 1 FROM core_outbox WHERE event_type = 'bi.dataset.certification_changed'").get(), 'event published');
  assert.equal((await post(pcm, '/datasets/client-billing/certification', { certify: true, reason: 'Again please' })).status, 409, 'already certified');
});

test('PACK-62 governed query: company and source scope, filters, validation, and row-level scope of a project-scoped person', async () => {
  const t = await setup();
  const { post, db, P, Q } = t;
  await t.certify('client-billing'); await t.certify('subcontract-billing'); await t.certify('snags');
  const r = await post(qs, '/query', { dataset: 'client-billing', dimensions: ['project'], measures: ['bills', 'gross', 'net'] });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const byP = totals(r.json.data.rows);
  assert.deepEqual({ ...byP['G62-P'] }, { project: 'G62-P', bills: 2, gross: 150000000, net: 135000000 }, 'cancelled bills and company 2 are left out');
  assert.equal(byP['G62-Q'].gross, 30000000);
  assert.equal(r.json.data.total, 2);
  const f = await post(qs, '/query', { dataset: 'client-billing', dimensions: ['project', 'status'], measures: ['net'], filters: { status: 'APPROVED' }, sort: { key: 'net', dir: 'desc' } });
  assert.deepEqual(f.json.data.rows.map((x) => [x.project, x.net]), [['G62-P', 90000000], ['G62-Q', 30000000]]);
  assert.deepEqual((await post(qs, '/query', { dataset: 'subcontract-billing', measures: ['gross', 'tds', 'net'] })).json.data.rows, [{ gross: 28000000, tds: 560000, net: 26040000 }]);
  const snags = await post(qce, '/query', { dataset: 'snags', dimensions: ['project'], measures: ['snags', 'overdue'] });
  assert.deepEqual(snags.json.data.rows.map((x) => ({ ...x })), [{ project: 'G62-P', snags: 2, overdue: 1 }, { project: 'G62-Q', snags: 1, overdue: 0 }]);
  // validation
  assert.equal((await post(qs, '/query', { dataset: 'client-billing', dimensions: ['salary'], measures: ['net'] })).status, 400, 'unknown dimension');
  assert.equal((await post(qs, '/query', { dataset: 'client-billing', measures: ['net'], sort: { key: 'gross' } })).status, 400, 'sort by an unselected field');
  assert.equal((await post(qs, '/query', { dataset: 'client-billing', measures: ['net'], pageSize: 500 })).status, 400, 'page size at most 200');
  assert.equal((await post(qs, '/query', { dataset: 'client-billing', measures: ['net'], filters: { 'status) OR 1=1 --': 'x' } })).status, 400, 'filter keys are dataset dimensions only');
  assert.equal((await post(qs, '/query', { dataset: 'snags', measures: ['snags'] })).status, 403, 'no source permission');
  // company 2 has the flags but no certification: its own uncertified dataset answers 409, and it never sees company 1's rows
  assert.equal((await post(other, '/query', { dataset: 'client-billing', measures: ['net'] })).status, 409);
  // a PM assigned to project P only: the source permission's scope limits the rows (row-level scope)
  const uid = db.prepare("SELECT id FROM iam_users WHERE username = 'g-pm2'").get().id;
  db.prepare("INSERT INTO iam_assignments (company_id, user_id, role_id, scope_type, scope_ids_json, status, created_by) VALUES (1, ?, (SELECT id FROM iam_roles WHERE code = 'PM' AND company_id IS NULL), 'PROJECT', ?, 'ACTIVE', 'test')")
    .run(uid, JSON.stringify([P]));
  authzOf(db).invalidate?.();
  const scoped = authzOf(db).enrich({ companyId: 1, userId: uid, user: 'g-pm2', roles: [] });
  const gov = governedOf(db);
  const mine = gov.query(scoped, { dataset: 'client-billing', dimensions: ['project'], measures: ['gross'], filters: {}, page: 1, pageSize: 50 });
  assert.deepEqual(mine.rows.map((x) => x.project), ['G62-P'], `only project P: ${JSON.stringify(mine.rows)}`);
  const none = gov.query(scoped, { dataset: 'client-billing', dimensions: ['project'], measures: ['gross'], filters: { project: 'G62-Q' }, page: 1, pageSize: 50 });
  assert.deepEqual(none.rows, [], 'filtering for another project does not widen the scope');
  void Q;
});

test('PACK-62 snapshots: captured for certified datasets only, read as of a month with the same scope', async () => {
  const t = await setup();
  const { post, get, db, P } = t;
  assert.equal((await post(ops, '/datasets/client-billing/snapshots', {})).status, 409, 'not certified: not captured');
  await t.certify('client-billing');
  assert.equal((await post(qs, '/datasets/client-billing/snapshots', {}, key())).status, 403, 'capturing needs bi.snapshot.run');
  const k = key('snap-1');
  const c = await post(ops, '/datasets/client-billing/snapshots', {}, k);
  assert.equal(c.status, 200, JSON.stringify(c.json)); assert.equal(c.json.data.captured, true);
  assert.equal((await post(ops, '/datasets/client-billing/snapshots', {}, k)).json.data.refreshId, c.json.data.refreshId, 'replay');
  assert.equal((await post(ops, '/datasets/client-billing/snapshots', {})).json.data.captured, false, 'once a month');
  assert.equal((await get(qs, '/datasets/client-billing/snapshots')).json.data[0].period, month);
  db.prepare('UPDATE bill_client_bills SET net_paise = net_paise + 1000000 WHERE bill_no = ?').run('CB1');
  const live = totals((await post(qs, '/query', { dataset: 'client-billing', dimensions: ['project'], measures: ['net'] })).json.data.rows);
  const then = await post(qs, '/query', { dataset: 'client-billing', dimensions: ['project'], measures: ['net'], asOf: month });
  assert.equal(then.status, 200, JSON.stringify(then.json));
  assert.equal(live['G62-P'].net, 136000000); assert.equal(totals(then.json.data.rows)['G62-P'].net, 135000000, 'the snapshot keeps the month');
  assert.ok(then.json.data.capturedAt);
  assert.equal((await post(qs, '/query', { dataset: 'client-billing', measures: ['net'], asOf: '2020-01' })).status, 404, 'no snapshot for that month');
  // a project-scoped reader of the snapshot sees its projects only
  const uid = db.prepare("SELECT id FROM iam_users WHERE username = 'g-pm2'").get().id;
  db.prepare("INSERT INTO iam_assignments (company_id, user_id, role_id, scope_type, scope_ids_json, status, created_by) VALUES (1, ?, (SELECT id FROM iam_roles WHERE code = 'PM' AND company_id IS NULL), 'PROJECT', ?, 'ACTIVE', 'test')")
    .run(uid, JSON.stringify([P]));
  const scoped = authzOf(db).enrich({ companyId: 1, userId: uid, user: 'g-pm2', roles: [] });
  const hist = governedOf(db).query(scoped, { dataset: 'client-billing', dimensions: ['project'], measures: ['net'], filters: {}, page: 1, pageSize: 50, asOf: month });
  assert.deepEqual(hist.rows.map((x) => x.project), ['G62-P']);
  assert.ok(db.prepare("SELECT 1 FROM core_audit_log WHERE entity = 'bi_dataset_refreshes' AND action = 'capture'").get());
});

test('PACK-62 saved reports and schedules: ownership, sharing by role, 409 on stale versions, delivery through the outbound gateway', async () => {
  const t = await setup();
  const { get, post, put, db, api } = t;
  await t.certify('client-billing');
  const definition = { dimensions: ['project'], measures: ['gross', 'net'], filters: {} };
  assert.equal((await post(qs, '/reports', { name: 'Billing by project', dataset: 'client-billing', definition, roles: ['PM'] })).status, 403, 'sharing needs ui.view.share');
  assert.equal((await post(pm, '/reports', { name: '', dataset: 'client-billing', definition })).status, 400);
  const k = key('rep-1');
  const made = await post(pm, '/reports', { name: 'Billing by project', dataset: 'client-billing', definition, roles: ['QS'] }, k);
  assert.equal(made.status, 201, JSON.stringify(made.json));
  const id = made.json.data.id;
  assert.equal((await post(pm, '/reports', { name: 'Billing by project', dataset: 'client-billing', definition, roles: ['QS'] }, k)).json.data.id, id, 'replay');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM bi_governed_reports').get().n, 1);
  assert.ok((await get(qs, '/reports')).json.data.some((r) => r.id === id && !r.mine), 'shared with QS');
  assert.equal((await get(acc, `/reports/${id}`)).status, 404, 'not shared with ACCMGR');
  assert.equal((await get(other, `/reports/${id}`)).status, 404, 'another company');
  const run = await post(qs, `/reports/${id}/run`, {});
  assert.equal(run.status, 200, JSON.stringify(run.json)); assert.equal(totals(run.json.data.rows)['G62-P'].gross, 150000000);
  assert.equal((await put(qs, `/reports/${id}`, { name: 'Mine now', definition, roles: [], version: 1 })).status, 404, 'only the owner edits');
  assert.equal((await put(pm, `/reports/${id}`, { name: 'Renamed', definition, roles: ['QS'], version: 9 })).status, 409, 'stale');
  const upd = await put(pm, `/reports/${id}`, { name: 'Renamed', definition: { ...definition, measures: ['net'] }, roles: ['QS'], version: 1 });
  assert.equal(upd.status, 200); assert.equal(upd.json.data.version, 2);
  // schedules
  assert.equal((await post(pm, '/schedules', { reportId: id, frequency: 'DAILY', channel: 'EMAIL', target: 'ROLE' })).status, 400, 'a role schedule names the role');
  assert.equal((await post(pm, '/schedules', { reportId: id, frequency: 'DAILY', channel: 'EMAIL', target: 'ROLE', role: 'ACCMGR' })).status, 400, 'the report is not shared with ACCMGR');
  assert.equal((await post(qs, '/schedules', { reportId: id, frequency: 'DAILY', channel: 'EMAIL' })).status, 404, 'only the owner schedules');
  const sk = key('sch-1');
  const self = await post(pm, '/schedules', { reportId: id, frequency: 'DAILY', channel: 'EMAIL' }, sk);
  assert.equal(self.status, 201, JSON.stringify(self.json));
  assert.equal((await post(pm, '/schedules', { reportId: id, frequency: 'DAILY', channel: 'EMAIL' }, sk)).json.data.id, self.json.data.id, 'replay');
  const role = await post(pm, '/schedules', { reportId: id, frequency: 'WEEKLY', channel: 'EMAIL', target: 'ROLE', role: 'QS' });
  assert.equal(role.status, 201, JSON.stringify(role.json));
  assert.equal((await put(pm, `/schedules/${self.json.data.id}`, { status: 'PAUSED', version: 7 })).status, 409, 'stale');
  const gov = governedOf(db);
  // first run: the company's e-mail connector takes the copies; each is queued in the gateway, one per recipient, run as that recipient
  const later = new Date(Date.now() + 8 * 86_400_000);
  assert.ok(gov.tick(later).runs >= 2);
  let d = (await get(pm, `/schedules/${self.json.data.id}/deliveries`)).json.data;
  assert.equal(d[0].status, 'QUEUED', JSON.stringify(d)); assert.equal(d[0].messageStatus, 'QUEUED');
  const roleRuns = (await get(pm, `/schedules/${role.json.data.id}/deliveries`)).json.data;
  const byUser = Object.fromEntries(roleRuns.filter((x) => x.scheduledFor === roleRuns[0].scheduledFor).map((x) => [x.recipient, x]));
  assert.equal(byUser['g-qs'].status, 'QUEUED'); assert.equal(byUser['g-qs2'].status, 'BLOCKED'); assert.match(byUser['g-qs2'].detail, /NO_ADDRESS/);
  const msg = db.prepare("SELECT to_address, subject, body_redacted, status FROM comm_messages WHERE to_address = 'g-qs@example.com' ORDER BY id DESC").get();
  assert.equal(msg.status, 'QUEUED'); assert.match(msg.subject, /Renamed/); assert.match(msg.body_redacted, /G62-P \| 1350000\.00/);
  assert.equal((await get(qs, `/schedules/${role.json.data.id}/deliveries`)).status, 404, 'deliveries of another owner\'s schedule');
  // the gateway's rules apply: with the e-mail channel switched off the next run is blocked, with the reason recorded
  db.prepare("INSERT INTO comm_channels (company_id, channel, primary_connector, enabled, channel_version, status, created_by) VALUES (1, 'EMAIL', 'mail.test', 0, 1, 'ACTIVE', 'test')").run();
  gov.tick(new Date(Date.now() + 16 * 86_400_000));
  d = (await get(pm, `/schedules/${self.json.data.id}/deliveries`)).json.data;
  assert.equal(d[0].status, 'BLOCKED'); assert.match(d[0].detail, /CHANNEL_OFF/);
  // a revoked certification stops the builder, the reports and the deliveries
  const rv = await post(pcm, '/datasets/client-billing/certification', { certify: false, reason: 'Source definition changing' });
  assert.equal((await post(cfo, `/certification-requests/${rv.json.data.id}/decision`, { action: 'approve', comment: 'ok' })).status, 200);
  assert.equal((await post(qs, `/reports/${id}/run`, {})).status, 409);
  gov.tick(new Date(Date.now() + 40 * 86_400_000));
  assert.equal((await get(pm, `/schedules/${self.json.data.id}/deliveries`)).json.data[0].status, 'SKIPPED');
  // a report whose dataset version moved on must be saved again
  db.prepare('UPDATE bi_governed_reports SET dataset_version = 2 WHERE id = ?').run(id);
  assert.equal((await post(pm, `/reports/${id}/run`, {})).status, 409);
  // delete: stale 409, then gone, and its schedules paused
  assert.equal((await api.call('DELETE', `${G}/reports/${id}?version=1`, pm)).status, 409);
  const v = db.prepare('SELECT version FROM bi_governed_reports WHERE id = ?').get(id).version;
  assert.equal((await api.call('DELETE', `${G}/reports/${id}?version=${v}`, pm)).status, 200);
  assert.equal((await get(pm, `/reports/${id}`)).status, 404);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM bi_report_schedules WHERE report_id = ? AND status = 'ACTIVE'").get(id).n, 0);
});
