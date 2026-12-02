// PACK-61: the subcontractor workspace (25.03) and the client and consultant workspace (25.04) on the external portal, and the isolation
// probe: every route of both workspaces is called with the ids of another partner, another project and another company, and must answer 404
// (lists must leave those rows out).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashToken, newToken } from '../src/server/platform/identity/tokens.js';
import { filesOf } from '../src/server/platform/files/registry.js';
import { toPdf } from '../src/server/platform/export/index.js';
import { todayIST } from '../src/shared/dates.js';
import { startApi } from './helpers.js';

const SUB = '/api/v1/portal/subcontractor';
const CLI = '/api/v1/portal/client';

async function fixture() {
  const api = await startApi();
  const { db } = api;
  const now = Date.now();
  const today = todayIST();
  db.prepare(`INSERT INTO hr_gates (company_id, code, name, status, catalogue_version, passed_at)
    VALUES (1, 'G1', 'Platform Gate', 'PASSED', 'test', CURRENT_TIMESTAMP), (1, 'G2', 'Workforce Gate', 'PASSED', 'test', CURRENT_TIMESTAMP)`).run();
  for (const key of ['ff.portal.p2501', 'ff.portal.p2503', 'ff.portal.p2504']) db.prepare('UPDATE core_feature_flags SET default_enabled = 1 WHERE key = ?').run(key);
  const ins = (sql, ...args) => Number(db.prepare(sql).run(...args).lastInsertRowid);
  const project = (code) => ins("INSERT INTO org_projects (company_id, code, name, type) VALUES (1, ?, ?, 'ROAD')", code, `${code} project`);
  const P = project('P61-A'); const Q = project('P61-B');
  const partner = (code) => {
    const id = ins("INSERT INTO mdm_partners (company_id, code, legal_name, constitution, steward_role, partner_status) VALUES (1, ?, ?, 'OTHER', 'COMMGR', 'ACTIVE')", code, `${code} Infra`);
    db.prepare("INSERT INTO mdm_partner_roles (company_id, partner_id, partner_role) VALUES (1, ?, 'SUBCONTRACTOR')").run(id);
    return id;
  };
  const A = partner('SUB61-A'); const B = partner('SUB61-B');
  let n = 0;
  const account = (partnerId, projectId, type, name) => {
    // a consultant is a project stakeholder; a client and a subcontractor are contacts of a partner with that role
    const stakeholderId = type === 'X-CON' ? ins("INSERT INTO proj_stakeholders (company_id, org_project_id, skind, organisation, name) VALUES (1, ?, 'CONSULTANT', 'Review consultant', ?)", projectId, name) : null;
    const contactId = stakeholderId ? null : ins('INSERT INTO mdm_partner_contacts (company_id, partner_id, name, project_id) VALUES (1, ?, ?, ?)', partnerId, name, projectId);
    n += 1;
    const id = ins(`INSERT INTO ptl_accounts (company_id, partner_id, contact_id, stakeholder_id, project_id, portal_type, doc_no, status, terms_version)
      VALUES (1, ?, ?, ?, ?, ?, ?, 'ACTIVE', '2026-11-20')`, stakeholderId ? null : partnerId, contactId, stakeholderId, projectId, type, `PTL-${String(n).padStart(32, '6')}`);
    const token = newToken();
    db.prepare('INSERT INTO ptl_sessions VALUES (?, ?, ?, ?)').run(hashToken(token), id, now + 600_000, now);
    return { id, token };
  };
  const C = ins("INSERT INTO mdm_partners (company_id, code, legal_name, constitution, steward_role, partner_status) VALUES (1, 'CLI61', 'Owner Authority', 'OTHER', 'COMMGR', 'ACTIVE')");
  db.prepare("INSERT INTO mdm_partner_roles (company_id, partner_id, partner_role) VALUES (1, ?, 'CLIENT')").run(C);
  const subA = account(A, null, 'X-SUB', 'Ravi (A)'); const subB = account(B, null, 'X-SUB', 'Kiran (B)');
  const cliP = account(C, P, 'X-CLI', 'Client of P'); const conP = account(null, P, 'X-CON', 'Consultant of P'); const cliQ = account(C, Q, 'X-CLI', 'Client of Q');
  // the subcontract records: a work order, an item, a measurement, an approved bill, a compliance month and a snag for each partner
  const subRecords = (partnerId, projectId, tag, period = '2026-11') => {
    const wo = ins(`INSERT INTO ctr_work_orders (company_id, doc_no, wo_no, wo_type, org_project_id, subcontractor_id, title, start_date, end_date, value_paise, retention_bp, wo_state, status)
      VALUES (1, ?, ?, 'ITEM_RATE', ?, ?, ?, '2026-11-01', '2027-03-31', 1000000000, 500, 'ACCEPTED', 'APPROVED')`, `WO-${tag}`, `WO-${tag}`, projectId, partnerId, `Earthwork ${tag}`);
    const item = ins("INSERT INTO ctr_wo_items (company_id, wo_id, line_no, description, uom, qty_th, rate_x4, amount_paise) VALUES (1, ?, 1, 'Excavation', 'cum', 1000000, 2500000, 250000000)", wo);
    const meas = ins(`INSERT INTO bill_sub_measurements (company_id, doc_no, org_project_id, wo_id, subcontractor_id, wo_item_id, description, qty_th, measured_by, measured_on)
      VALUES (1, ?, ?, ?, ?, ?, 'Chainage 0-100', 120000, 'qs1', ?)`, `SM-${tag}`, projectId, wo, partnerId, item, today);
    const bill = ins(`INSERT INTO bill_sub_bills (company_id, doc_no, bill_no, org_project_id, wo_id, subcontractor_id, seq_no, period_from, period_to, gross_paise, deductions_paise, net_paise, deductions_json, status)
      VALUES (1, ?, ?, ?, ?, ?, 1, '2026-11-01', '2026-11-30', 30000000, 1500000, 28500000, ?, 'APPROVED')`, `SB-${tag}`, `SB-${tag}`, projectId, wo, partnerId,
    JSON.stringify([{ kind: 'RETENTION', label: 'Retention', amount: 1500000 }]));
    const comp = ins("INSERT INTO ctr_sub_compliance (company_id, doc_no, subcontractor_id, org_project_id, period, due_date, items_json) VALUES (1, ?, ?, ?, ?, '2026-12-07', '[]')", `SC-${tag}`, partnerId, projectId, period);
    const snag = ins(`INSERT INTO qa_snags (company_id, doc_no, org_project_id, category, description, raised_by, responsible_type, responsible_id, punch_class)
      VALUES (1, ?, ?, 'CIVIL', 'Honeycombing at column C4', 'qce1', 'SUBCONTRACTOR', ?, 'A')`, `SN-${tag}`, projectId, partnerId);
    return { wo, item, meas, bill, comp, snag };
  };
  const recA = subRecords(A, P, 'A'); const recB = subRecords(B, Q, 'B');
  // the client side: a contract, a bill sent to the client, a handover and a rectified snag on each project
  const clientRecords = (projectId, tag) => {
    const contract = ins("INSERT INTO ctr_contracts (company_id, doc_no, contract_no, org_project_id, title, contract_type, original_paise) VALUES (1, ?, ?, ?, 'Main contract', 'ITEM_RATE', 50000000000)", `CT-${tag}`, `CT-${tag}`, projectId);
    const bill = ins(`INSERT INTO bill_client_bills (company_id, doc_no, bill_no, org_project_id, contract_id, seq_no, period_from, period_to, gross_paise, net_paise, status, client_state, sent_on)
      VALUES (1, ?, ?, ?, ?, 1, '2026-11-01', '2026-11-30', 100000000, 90000000, 'APPROVED', 'SENT', ?)`, `CB-${tag}`, `CB-${tag}`, projectId, contract, today);
    const handover = ins("INSERT INTO ho_handovers (company_id, org_project_id, doc_no, title, status) VALUES (1, ?, ?, 'Block A', 'APPROVED')", projectId, `HO-${tag}`);
    const snag = ins(`INSERT INTO qa_snags (company_id, doc_no, org_project_id, category, description, raised_by, status, rectified_by, rectified_on)
      VALUES (1, ?, ?, 'FINISHING', 'Paint patch in lobby', 'qce1', 'RECTIFIED', 'site1', ?)`, `SNC-${tag}`, projectId, today);
    return { contract, bill, handover, snag };
  };
  const cP = clientRecords(P, 'P'); const cQ = clientRecords(Q, 'Q');
  // another company's records: the same partner and project ids, moved to company 2, so only the company predicate keeps them out
  if (!db.prepare('SELECT 1 FROM org_companies WHERE id = 2').get()) db.prepare("INSERT INTO org_companies (id, code, legal_name, short_name) VALUES (2, 'OTH61', 'Other Infra', 'OTH')").run();
  const recX = subRecords(A, P, 'X', '2026-10'); const cX = clientRecords(P, 'X');
  for (const [table, id] of [['ctr_work_orders', recX.wo], ['ctr_wo_items', recX.item], ['bill_sub_measurements', recX.meas], ['bill_sub_bills', recX.bill], ['ctr_sub_compliance', recX.comp],
    ['qa_snags', recX.snag], ['ctr_contracts', cX.contract], ['bill_client_bills', cX.bill], ['ho_handovers', cX.handover], ['qa_snags', cX.snag]]) {
    db.prepare(`UPDATE ${table} SET company_id = 2 WHERE id = ?`).run(id);
  }
  const as = (who, key) => ({ user: null, company: null, headers: { Authorization: `Bearer ${who.token}`, ...(key ? { 'Idempotency-Key': `pack61-${key}` } : {}) } });
  return { ...api, P, Q, A, B, subA, subB, cliP, conP, cliQ, recA, recB, recX, cP, cQ, cX, as, today };
}

test('PACK-61 the subcontractor workspace: work orders, measurements signed on the portal, bills, statement, compliance, workers and snags', async (t) => {
  const f = await fixture();
  t.after(async () => { await f.close(); f.db.close(); });
  const { call, raw, db, as, subA, recA, recB } = f;
  assert.equal((await call('GET', `${SUB}/work-orders`, as(subA))).status, 404, 'off by default (ff.portal.pack61)');
  db.prepare("UPDATE core_feature_flags SET default_enabled = 1 WHERE key = 'ff.portal.pack61'").run();
  assert.equal((await call('GET', `${SUB}/work-orders`, { user: null, company: null })).status, 401, 'a portal session is needed');
  assert.equal((await call('GET', `${SUB}/work-orders`, as(f.cliP))).status, 403, 'a client account is not a subcontractor');

  const wos = (await call('GET', `${SUB}/work-orders`, as(subA))).json.data;
  assert.deepEqual(wos.map((w) => w.woNo), ['WO-A'], 'only its own work orders');
  assert.equal(wos[0].billedApproved, 300000);
  const wo = (await call('GET', `${SUB}/work-orders/${recA.wo}`, as(subA))).json.data;
  assert.deepEqual([wo.items.length, wo.items[0].quantity, wo.items[0].rate, wo.items[0].amount], [1, 1000, 250, 2500000]);

  // the measurement: signed on the portal by the contact, at the version seen (409 when stale), once per key (replay)
  const m = (await call('GET', `${SUB}/measurements?woId=${recA.wo}`, as(subA))).json.data;
  assert.deepEqual(m.map((x) => [x.docNo, x.quantity, x.status, x.canSign]), [['SM-A', 120, 'RECORDED', true]]);
  assert.equal((await call('POST', `${SUB}/measurements/${recA.meas}/sign`, { ...as(subA), body: { version: 1 } })).status, 400, 'an idempotency key is needed');
  assert.equal((await call('POST', `${SUB}/measurements/${recA.meas}/sign`, { ...as(subA, 'm-stale'), body: { version: 9 } })).status, 409, 'a stale version is refused');
  assert.equal((await call('POST', `${SUB}/measurements/${recA.meas}/sign`, { ...as(subA, 'm-bad'), body: { version: 'x' } })).status, 400, 'validation');
  const signed = await call('POST', `${SUB}/measurements/${recA.meas}/sign`, { ...as(subA, 'm-1'), body: { version: 1 } });
  assert.equal(signed.status, 200, JSON.stringify(signed.json));
  assert.deepEqual([signed.json.data.status, signed.json.data.signedBy, signed.json.data.signMethod], ['SIGNED', 'Ravi (A)', 'PORTAL']);
  const replay = await call('POST', `${SUB}/measurements/${recA.meas}/sign`, { ...as(subA, 'm-1'), body: { version: 1 } });
  assert.deepEqual([replay.status, replay.json.data.status], [200, 'SIGNED'], 'the same key replays the answer');
  assert.equal((await call('POST', `${SUB}/measurements/${recA.meas}/sign`, { ...as(subA, 'm-2'), body: { version: 2 } })).status, 409, 'signed once');
  assert.ok(db.prepare("SELECT 1 FROM core_audit_log WHERE entity = 'bill_sub_measurements' AND action = 'sign' AND actor = ?").get(`portal:${subA.id}`), 'audited');
  assert.ok(db.prepare("SELECT 1 FROM core_outbox WHERE event_type = 'bill.sub.signed'").get(), 'announced');

  // bills and the statement
  const bills = (await call('GET', `${SUB}/bills`, as(subA))).json.data;
  assert.deepEqual(bills.map((b) => [b.billNo, b.gross, b.net]), [['SB-A', 300000, 285000]]);
  const bill = (await call('GET', `${SUB}/bills/${recA.bill}`, as(subA))).json.data;
  assert.deepEqual(bill.deductionLines, [{ kind: 'RETENTION', label: 'Retention', amount: 15000 }]);
  const st = (await call('GET', `${SUB}/statement`, as(subA))).json.data;
  assert.deepEqual([st.totals.gross, st.totals.net, st.totals.byKind[0].amount, st.paymentsIncluded], [300000, 285000, 15000, false]);

  // compliance: compiled and sent from the portal; the same rules as inside (a mandatory item in order needs its reference)
  const c0 = (await call('GET', `${SUB}/compliance/${recA.comp}`, as(subA))).json.data;
  assert.equal(c0.canEdit, true);
  const items = [{ code: 'PF', status: 'OK', ref: 'ECR-2611-01' }, { code: 'ESI', status: 'OK', ref: 'ESI-2611' }];
  assert.equal((await call('PUT', `${SUB}/compliance/${recA.comp}/items`, { ...as(subA), body: { version: 9, items } })).status, 409, 'stale');
  assert.equal((await call('PUT', `${SUB}/compliance/${recA.comp}/items`, { ...as(subA), body: { version: c0.version, items: [{ code: 'XX', status: 'OK' }] } })).status, 400);
  const saved = await call('PUT', `${SUB}/compliance/${recA.comp}/items`, { ...as(subA), body: { version: c0.version, items } });
  assert.equal(saved.status, 200, JSON.stringify(saved.json));
  assert.deepEqual(saved.json.data.items.filter((i) => i.status === 'OK').map((i) => i.code).sort(), ['ESI', 'PF']);
  const sent = await call('POST', `${SUB}/compliance/${recA.comp}/submit`, { ...as(subA, 'c-1'), body: { version: saved.json.data.version } });
  assert.deepEqual([sent.status, sent.json.data.state, sent.json.data.canEdit], [200, 'SUBMITTED', false]);
  assert.equal(db.prepare('SELECT compiled_by FROM ctr_sub_compliance WHERE id = ?').get(recA.comp).compiled_by, `portal:${subA.id}`, 'the verifier inside can never be the compiler');
  assert.equal((await call('PUT', `${SUB}/compliance/${recA.comp}/items`, { ...as(subA), body: { version: sent.json.data.version, items } })).status, 409, 'not changed once sent');

  // workers: the approved register of the subcontractor, without identity numbers
  db.prepare(`INSERT INTO lab_workers (company_id, doc_no, doc_date, worker_code, name, dob, gender, trade_code, skill_category, contractor_id, status, aadhaar_last4)
    VALUES (1, 'LW-1', ?, 'W-001', 'Suresh', '1990-01-01', 'MALE', 'MASON', 'SKILLED', ?, 'APPROVED', '4321'), (1, 'LW-2', ?, 'W-002', 'Other', '1990-01-01', 'MALE', 'MASON', 'SKILLED', ?, 'APPROVED', '9999')`)
    .run(f.today, f.A, f.today, f.B);
  const w = (await call('GET', `${SUB}/workers`, as(subA))).json.data;
  assert.deepEqual(w.workers.map((x) => x.code), ['W-001']);
  assert.ok(!JSON.stringify(w).includes('4321'), 'no identity number leaves the server');

  // snags assigned to it: reported rectified with an after-photograph (BR-01), uploaded to the portal and scanned first
  const snags = (await call('GET', `${SUB}/snags`, as(subA))).json.data;
  assert.deepEqual(snags.map((s) => [s.docNo, s.canRectify]), [['SN-A', true]]);
  assert.equal((await call('POST', `${SUB}/snags/${recA.snag}/rectified`, { ...as(subA, 's-0'), body: { version: 1 } })).status, 400, 'a photograph is required');
  const body = new FormData(); body.append('file', new Blob([toPdf({ title: 'after', columns: [{ key: 'a', label: 'A' }], rows: [{ a: 'ok' }] })], { type: 'application/pdf' }), 'after.pdf');
  const up = await raw('POST', `${SUB}/uploads`, { user: null, company: null, headers: { Authorization: `Bearer ${subA.token}` }, body });
  assert.equal(up.status, 201, JSON.stringify(up.json));
  await filesOf(db).scanFile({ fileId: up.json.data.id, attempt: 1 });
  const done = await call('POST', `${SUB}/snags/${recA.snag}/rectified`, { ...as(subA, 's-1'), body: { version: 1, note: 'Grouted and finished', fileIds: [up.json.data.id] } });
  assert.equal(done.status, 200, JSON.stringify(done.json));
  assert.deepEqual([done.json.data.status, done.json.data.afterPhotos], ['RECTIFIED', 1]);
  assert.equal(db.prepare('SELECT linked_entity FROM core_files WHERE id = ?').get(up.json.data.id).linked_entity, 'qa_snags', 'the photograph now belongs to the snag');
  assert.equal(db.prepare('SELECT rectified_by FROM qa_snags WHERE id = ?').get(recA.snag).rectified_by, `portal:${subA.id}`);
  void recB;
});

test('PACK-61 the client and consultant workspace: dashboard, bills to certify, snag and handover reviews; the returns are worked inside', async (t) => {
  const f = await fixture();
  t.after(async () => { await f.close(); f.db.close(); });
  const { call, db, as, cliP, conP, cP } = f;
  db.prepare("UPDATE core_feature_flags SET default_enabled = 1 WHERE key = 'ff.portal.pack61'").run();
  assert.equal((await call('GET', `${CLI}/dashboard`, as(f.subA))).status, 403, 'a subcontractor is not a client');
  const dash = (await call('GET', `${CLI}/dashboard`, as(cliP))).json.data;
  assert.deepEqual([dash.project.code, dash.bills.sent, dash.bills.sentNet, dash.bills.awaitingCertification], ['P61-A', 1, 900000, 1]);
  const bills = (await call('GET', `${CLI}/bills`, as(cliP))).json.data;
  assert.deepEqual(bills.map((b) => [b.billNo, b.awaitingCertification]), [['CB-P', true]]);

  // the consultant returns certified figures; a client cannot; validation; one open return per record; replay
  const cert = { certifiedGross: 950000, certifiedNet: 855000.5, note: 'Item 4.2 restricted to the drawings' };
  assert.equal((await call('POST', `${CLI}/bills/${cP.bill}/certification`, { ...as(cliP, 'k-1'), body: cert })).status, 403, 'only the consultant certifies');
  assert.equal((await call('POST', `${CLI}/bills/${cP.bill}/certification`, { ...as(conP, 'k-2'), body: { ...cert, certifiedNet: 2000000 } })).status, 400, 'net above gross');
  const ret = await call('POST', `${CLI}/bills/${cP.bill}/certification`, { ...as(conP, 'k-3'), body: cert });
  assert.equal(ret.status, 201, JSON.stringify(ret.json));
  assert.equal(db.prepare('SELECT certified_net_paise FROM ptl_reviews WHERE doc_no = ?').get(ret.json.data.reference).certified_net_paise, 85500050, 'paise, integers');
  assert.equal((await call('POST', `${CLI}/bills/${cP.bill}/certification`, { ...as(conP, 'k-3'), body: cert })).status, 201, 'replay');
  assert.equal((await call('POST', `${CLI}/bills/${cP.bill}/certification`, { ...as(conP, 'k-4'), body: cert })).status, 409, 'one open return per record');
  assert.ok(db.prepare("SELECT 1 FROM core_outbox WHERE event_type = 'portal.review.returned'").get());
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM bill_certifications').get().n, 0, 'nothing is certified from the portal');

  // snag and handover reviews
  const snags = (await call('GET', `${CLI}/snags`, as(cliP))).json.data;
  assert.deepEqual(snags.map((s) => s.docNo).sort(), ['SN-A', 'SNC-P'], 'the snags of its project only');
  assert.equal((await call('POST', `${CLI}/snags/${cP.snag}/review`, { ...as(cliP, 'r-1'), body: { decision: 'REJECT' } })).status, 400, 'a rejection says why');
  assert.equal((await call('POST', `${CLI}/snags/${f.recA.snag}/review`, { ...as(cliP, 'r-2'), body: { decision: 'ACCEPT' } })).status, 409, 'an open snag is not accepted');
  assert.equal((await call('POST', `${CLI}/snags/${cP.snag}/review`, { ...as(cliP, 'r-3'), body: { decision: 'ACCEPT' } })).status, 201);
  const ho = await call('POST', `${CLI}/handovers/${cP.handover}/review`, { ...as(cliP, 'r-4'), body: { decision: 'REJECT', note: 'Fire NOC copy missing from the dossier' } });
  assert.equal(ho.status, 201);
  assert.equal(db.prepare('SELECT status FROM ho_handovers WHERE id = ?').get(cP.handover).status, 'APPROVED', 'the handover is not changed from the portal');
  const mine = (await call('GET', `${CLI}/returns`, as(cliP))).json.data;
  assert.deepEqual(mine.map((r) => r.entity).sort(), ['HANDOVER', 'SNAG']);

  // inside: each return is seen and closed by whoever acts in the owning flow
  assert.equal((await call('GET', '/api/v1/portal/admin/reviews', { user: 'nobody', roles: 'SE' })).status, 403, 'no permission of an owning flow: refused by the route policy');
  const qs = (await call('GET', '/api/v1/portal/admin/reviews?status=OPEN', { user: 'qs1', roles: 'QS' })).json.data;
  assert.ok(qs.every((r) => r.entity === 'CLIENT_BILL') && qs.length === 1, JSON.stringify(qs));
  assert.equal((await call('POST', `/api/v1/portal/admin/reviews/${qs[0].id}/close`, { user: 'qs1', roles: 'QS', body: { version: 9, note: 'Certified as CERT-1' } })).status, 409, 'stale');
  const closed = await call('POST', `/api/v1/portal/admin/reviews/${qs[0].id}/close`, { user: 'qs1', roles: 'QS', body: { version: qs[0].version, note: 'Recorded as certification CERT-1' } });
  assert.deepEqual([closed.status, closed.json.data.status], [200, 'CLOSED']);
  assert.equal((await call('POST', `/api/v1/portal/admin/reviews/${qs[0].id}/close`, { user: 'other', company: '2', roles: 'QS', body: { version: 2, note: 'Another company' } })).status, 404, 'another company never sees it');
});

test('PACK-61 isolation probe: every route of both workspaces answers 404 for another partner\'s, another project\'s and another company\'s records', async (t) => {
  const f = await fixture();
  t.after(async () => { await f.close(); f.db.close(); });
  const { call, db, as, subA, subB, cliP, conP, cliQ, recB, recX, cP, cQ, cX } = f;
  db.prepare("UPDATE core_feature_flags SET default_enabled = 1 WHERE key = 'ff.portal.pack61'").run();
  const subRoutes = [['GET', `/work-orders/${recB.wo}`], ['GET', `/measurements?woId=${recB.wo}`], ['POST', `/measurements/${recB.meas}/sign`, { version: 1 }], ['GET', `/bills/${recB.bill}`],
    ['GET', `/compliance/${recB.comp}`], ['PUT', `/compliance/${recB.comp}/items`, { version: 1, items: [{ code: 'PF', status: 'OK', ref: 'x' }] }], ['POST', `/compliance/${recB.comp}/submit`, { version: 1 }],
    ['POST', `/snags/${recB.snag}/rectified`, { version: 1, fileIds: [1] }]];
  let k = 0;
  for (const [m, path, body] of subRoutes) {
    k += 1; const r = await call(m, SUB + path, { ...as(subA, `iso-${k}`), body });
    assert.equal(r.status, 404, `${m} ${path}: ${r.status} ${JSON.stringify(r.json)}`);
  }
  // another company's records with the same partner and project ids
  for (const [m, path, body] of [['GET', `/work-orders/${recX.wo}`], ['GET', `/bills/${recX.bill}`], ['GET', `/compliance/${recX.comp}`],
    ['POST', `/measurements/${recX.meas}/sign`, { version: 1 }], ['POST', `/snags/${recX.snag}/rectified`, { version: 1, fileIds: [1] }]]) {
    k += 1; const r = await call(m, SUB + path, { ...as(subA, `iso-${k}`), body });
    assert.equal(r.status, 404, `company 2: ${m} ${path}: ${r.status}`);
  }
  // the lists leave the other partner's rows out
  for (const path of ['/work-orders', '/bills', '/compliance', '/snags']) {
    const text = JSON.stringify((await call('GET', SUB + path, as(subA))).json.data);
    assert.ok(!/-[BX]"/.test(text), `${path} shows partner B or company 2: ${text}`);
  }
  assert.ok(!/SB-[BX]/.test(JSON.stringify((await call('GET', `${SUB}/statement`, as(subA))).json.data)));
  // the records of partner B are untouched
  assert.deepEqual({ ...db.prepare('SELECT meas_status, version FROM bill_sub_measurements WHERE id = ?').get(recB.meas) }, { meas_status: 'RECORDED', version: 1 });
  // client and consultant of project P against project Q
  const cliRoutes = [['GET', `/bills/${cQ.bill}`], ['POST', `/bills/${cQ.bill}/review`, { decision: 'ACCEPT' }], ['POST', `/snags/${cQ.snag}/review`, { decision: 'ACCEPT' }],
    ['POST', `/handovers/${cQ.handover}/review`, { decision: 'ACCEPT' }], ['POST', `/snags/${recB.snag}/review`, { decision: 'REJECT', note: 'not mine at all' }]];
  for (const who of [cliP, conP]) for (const [m, path, body] of cliRoutes) {
    k += 1; const r = await call(m, CLI + path, { ...as(who, `iso-${k}`), body });
    assert.equal(r.status, 404, `${m} ${path}: ${r.status}`);
  }
  for (const who of [cliP, conP]) for (const [m, path, body] of [['GET', `/bills/${cX.bill}`], ['POST', `/snags/${cX.snag}/review`, { decision: 'ACCEPT' }], ['POST', `/handovers/${cX.handover}/review`, { decision: 'ACCEPT' }]]) {
    k += 1; const r = await call(m, CLI + path, { ...as(who, `iso-${k}`), body });
    assert.equal(r.status, 404, `company 2: ${m} ${path}: ${r.status}`);
  }
  k += 1; assert.equal((await call('POST', `${CLI}/bills/${cX.bill}/certification`, { ...as(conP, `iso-${k}`), body: { certifiedGross: 1, certifiedNet: 1 } })).status, 404);
  k += 1; assert.equal((await call('POST', `${CLI}/bills/${cQ.bill}/certification`, { ...as(conP, `iso-${k}`), body: { certifiedGross: 1, certifiedNet: 1 } })).status, 404);
  for (const path of ['/bills', '/snags', '/handovers']) {
    const text = JSON.stringify((await call('GET', CLI + path, as(cliP))).json.data);
    assert.ok(!text.includes('-Q"') && !text.includes('-X"') && !text.includes('SN-B'), `${path} shows project Q or company 2: ${text}`);
  }
  // the other side sees its own and nothing of P
  assert.deepEqual((await call('GET', `${CLI}/bills`, as(cliQ))).json.data.map((b) => b.billNo), ['CB-Q']);
  assert.deepEqual((await call('GET', `${SUB}/work-orders`, as(subB))).json.data.map((w) => w.woNo), ['WO-B']);
  void cP;
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ptl_reviews').get().n, 0, 'no refused call left a return');
});
