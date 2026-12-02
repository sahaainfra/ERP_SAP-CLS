import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { U, attachFile, fill, key, ready } from './qa-helpers.js';

// PACK-69 (ff.close.pack69, ADR-823): the closeout read against Billing and Finance. The agreed final account against what the client has
// certified; retention and deposits from the retention ledger of Billing with the releases in progress; open payables and receivables of
// the project. With the flag on they are four automatic checks of the closeout's readiness; each section of the figures is shown only to who
// may see its source; flag off: nothing changes.
const opened = [];
after(async () => { for (const api of opened) { await api.close(); api.db.close(); } });
const C = '/api/v1/close';

test('PACK-69 closeout financial links: final account against certified billing, retention, payables and receivables', async () => {
  const r = await ready(opened); const d = r.d;
  const call = (who, method, path, body) => r.api.call(method, `${C}${path}`, { ...who, headers: key(), body });
  const okay = (res, status = 200) => { assert.equal(res.status, status, JSON.stringify(res.json)); return res.json.data; };
  const as = (role, user) => { d.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(user, user, JSON.stringify([role]), `${user}@example.com`); return { roles: role, user, company: '1' }; };
  const com = as('COMMGR', 'com69'); const cfo = as('CFO', 'cfo69');
  d.prepare("UPDATE core_feature_flags SET default_enabled = 1, enabled = 1 WHERE key = 'ff.close.p2604' AND company_id IS NULL").run();
  const c = okay(await call(U.pm, 'POST', '/closures', { projectId: r.A }), 201);
  const codes = (x) => x.checklist.filter((i) => i.kind === 'AUTO').map((i) => i.code);

  // flag off: the checklist is as it was and the figures are not there
  assert.deepEqual(codes(c), ['HANDOVER', 'DLP', 'WORK_ORDERS', 'SNAGS', 'FINAL_ACCOUNT', 'PL_SNAPSHOT', 'LESSONS']);
  assert.equal((await call(U.pm, 'GET', `/closures/${c.id}/financial-links`)).status, 404);
  d.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.close.pack69', 1, 'test', 0, 1)").run();

  // the final account of ₹ 9,85,00,000 agreed; two certifications make ₹ 9,80,00,000 of it
  const file = attachFile(r, 'cls_closures', c.id, 'final-account.pdf');
  okay(await call(com, 'PATCH', `/closures/${c.id}`, { finalAccount: 98500000, agreedOn: '2026-11-10', fileId: file }));
  let certNo = 0; const cert = (gross, status = 'APPROVED') => { certNo += 1; const bill = fill(d, 'bill_client_bills', { company_id: 1, org_project_id: r.A, doc_no: `CB/69/${certNo}`, bill_no: `RA-69-${certNo}`, seq_no: certNo }); return fill(d, 'bill_certifications', { company_id: 1, org_project_id: r.A, bill_id: bill, doc_no: `CRT/69/${certNo}`, cert_no: `C-${certNo}`, certified_gross_paise: gross, certified_net_paise: gross, status }); };
  cert(60_000_000_00); cert(38_000_000_00); cert(1_000_000_00, 'DRAFT');
  // retention: ₹ 50,00,000 deducted from the client bills, ₹ 30,00,000 released; a subcontractor's ₹ 2,00,000 held; one release in progress
  const contract = fill(d, 'ctr_contracts', { company_id: 1, org_project_id: r.A }); const wo = fill(d, 'ctr_work_orders', { company_id: 1, org_project_id: r.A, doc_no: 'WO/69/1', wo_no: 'WO-69-1' });
  const ret = (party, kind, type, amount) => fill(d, 'bill_retention_ledger', { company_id: 1, org_project_id: r.A, party_type: party, kind, ...(party === 'CLIENT' ? { contract_id: contract } : { wo_id: wo }), txn_type: type, txn_source: party === 'CLIENT' ? 'CLIENT_BILL' : 'SUB_BILL', amount_paise: amount, balance_paise: 0, txn_date: '2026-10-01' });
  ret('CLIENT', 'RETENTION', 'DEDUCTED', 5_000_000_00); ret('CLIENT', 'RETENTION', 'RELEASED', 3_000_000_00); ret('SUBCONTRACTOR', 'RETENTION', 'DEDUCTED', 200_000_00);
  const rel = fill(d, 'bill_releases', { company_id: 1, org_project_id: r.A, release_type: 'RETENTION', party_type: 'CLIENT', contract_id: contract, release_basis: 'DLP_END', amount_paise: 2_000_000_00, status: 'SUBMITTED' });
  // payables: one approved bill part paid, one draft; receivables: one invoice open
  const ap = fill(d, 'ap_bills', { company_id: 1, org_project_id: r.A, bill_source: 'DIRECT', partner_id: 1, payee_name: 'Vendor', bill_date: '2026-10-01', due_date: '2026-10-31', net_payable_paise: 1_000_000, paid_paise: 400_000, status: 'APPROVED' });
  const apDraft = fill(d, 'ap_bills', { company_id: 1, org_project_id: r.A, bill_source: 'DIRECT', partner_id: 1, payee_name: 'Vendor', bill_date: '2026-10-01', due_date: '2026-10-31', net_payable_paise: 50_000, status: 'DRAFT' });
  const ar = fill(d, 'ar_invoices', { company_id: 1, org_project_id: r.A, inv_source: 'TAX_INVOICE', partner_id: 1, invoice_date: '2026-10-01', due_date: '2026-10-31', amount_paise: 2_500_000, received_paise: 1_000_000, status: 'APPROVED' });
  // another project's records count for nothing here
  cert(5_000_000_00); d.prepare('UPDATE bill_certifications SET org_project_id = ? WHERE id = (SELECT MAX(id) FROM bill_certifications)').run(r.B);

  const g = okay(await call(U.pm, 'GET', `/closures/${c.id}`));
  assert.deepEqual(codes(g), ['HANDOVER', 'DLP', 'WORK_ORDERS', 'SNAGS', 'FINAL_ACCOUNT', 'PL_SNAPSHOT', 'LESSONS', 'FINAL_ACCOUNT_CERTIFIED', 'RETENTION_SETTLED', 'PAYABLES_SETTLED', 'RECEIVABLES_SETTLED']);
  const item = (x, code) => x.checklist.find((i) => i.code === code);
  assert.deepEqual([item(g, 'FINAL_ACCOUNT_CERTIFIED').status, item(g, 'FINAL_ACCOUNT_CERTIFIED').note], ['OPEN', '2 certification(s) fall short of the final account']);
  assert.deepEqual([item(g, 'RETENTION_SETTLED').status, item(g, 'RETENTION_SETTLED').note], ['OPEN', '2 retention or deposit balance(s) held; 1 release request(s) in progress']);
  assert.deepEqual([item(g, 'PAYABLES_SETTLED').note, item(g, 'RECEIVABLES_SETTLED').note], ['1 payable(s) open; 1 bill(s) not yet approved', '1 receivable(s) open; 0 invoice(s) not yet approved']);
  assert.ok(g.readiness.blockers.some((b) => b.startsWith('The final account certified in full')), 'the checks block the request');
  assert.ok(g.checklist.every((i) => !/₹|\d{4,}\.\d{2}/.test(i.note ?? '')), 'the checklist names counts, never amounts');

  // the figures: the commercial manager sees what his permissions show; the project manager the same project
  const f = okay(await call(cfo, 'GET', `/closures/${c.id}/financial-links`));
  assert.deepEqual(f.billing, { certifications: 2, certifiedGross: '98000000.00', certifiedNet: '98000000.00', finalAccount: '98500000.00', toCertify: '500000.00' });
  assert.deepEqual(f.retention.rows.map((x) => [x.partyType, x.kind, x.deducted, x.released, x.balance]), [['CLIENT', 'RETENTION', '5000000.00', '3000000.00', '2000000.00'], ['SUBCONTRACTOR', 'RETENTION', '200000.00', '0.00', '200000.00']]);
  assert.equal(f.retention.releasesInProgress, 1);
  assert.deepEqual(f.payables, { open: 1, outstanding: '6000.00', notApproved: 1 }); assert.deepEqual(f.receivables, { open: 1, outstanding: '15000.00', notApproved: 0 });
  const seen = (x) => Object.fromEntries(['billing', 'retention', 'payables', 'receivables'].map((k) => [k, x[k].hidden !== true]));
  const pmView = okay(await call(U.pm, 'GET', `/closures/${c.id}/financial-links`)); assert.equal(pmView.checks.length, 4);
  for (const [k, v] of Object.entries(seen(pmView))) if (!v) assert.deepEqual(pmView[k], { hidden: true }, `${k} hidden as a whole`);
  assert.equal((await call(U.se, 'GET', `/closures/${c.id}/financial-links`)).status, 403, 'no closeout right: the route policy refuses');
  assert.equal((await r.api.call('GET', `${C}/closures/${c.id}/financial-links`, { ...U.pm, company: '2' })).status, 404, 'another company');

  // settled: certified in full, retention released, the release approved, bills paid, the invoice received
  cert(500_000_00); ret('CLIENT', 'RETENTION', 'RELEASED', 2_000_000_00); ret('SUBCONTRACTOR', 'RETENTION', 'RELEASED', 200_000_00);
  d.prepare("UPDATE bill_releases SET status = 'APPROVED' WHERE id = ?").run(rel);
  d.prepare('UPDATE ap_bills SET paid_paise = net_payable_paise WHERE id = ?').run(ap); d.prepare("UPDATE ap_bills SET status = 'CANCELLED' WHERE id = ?").run(apDraft);
  d.prepare('UPDATE ar_invoices SET received_paise = amount_paise WHERE id = ?').run(ar);
  const s = okay(await call(U.pm, 'GET', `/closures/${c.id}`));
  assert.deepEqual(['FINAL_ACCOUNT_CERTIFIED', 'RETENTION_SETTLED', 'PAYABLES_SETTLED', 'RECEIVABLES_SETTLED'].map((k) => item(s, k).status), ['DONE', 'DONE', 'DONE', 'DONE']);
  // certified beyond the agreement is not settled either
  cert(100_00); assert.equal(item(okay(await call(U.pm, 'GET', `/closures/${c.id}`)), 'FINAL_ACCOUNT_CERTIFIED').note, '4 certification(s) exceed the final account');
});
