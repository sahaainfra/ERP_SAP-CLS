import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { U as CU, ready, key, fill } from './ctr-helpers.js';

// P623 P624 P625: the certification and tax invoice exports are the list as shown (its search), every row of it and not the first 100, within the
// export grant as well as the view grant, behind ff.bill.p2204. The submitted-against-certified analysis lists its projects to who may view a
// certification (the accounts manager and the CFO hold no quantity reconciliation grant).
const U = { ...CU };
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const raw = async (r, who, path) => { const x = await r.api.raw('GET', `/api/v1${path}`, { ...who }); return { status: x.status, lines: x.buffer.toString('utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/) }; };
const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

async function certified(r) {
  const own = JSON.stringify([{ stateCode: '27', gstin: '27AAACC1234A1Z5', tradeName: 'CLS Mumbai' }]); if (r.d.prepare('SELECT 1 FROM core_company_settings WHERE company_id = 1').get()) r.d.prepare('UPDATE core_company_settings SET gstins_json = ? WHERE company_id = 1').run(own); else fill(r.d, 'core_company_settings', { company_id: 1, legal_name: 'CLS', gstins_json: own });
  const k = fill(r.d, 'ctr_contracts', { company_id: 1, contract_no: 'SHA/2026/CE', org_project_id: r.A, title: 'Four-laning', contract_type: 'ITEM_RATE', original_paise: 100_000_000, revised_paise: 100_000_000, retention_bp: 500, payment_terms_json: JSON.stringify({ paymentDays: 28 }), status: 'APPROVED', contract_state: 'ACTIVE' });
  const bid = fill(r.d, 'bill_client_bills', { company_id: 1, bill_no: 'SHA/2026/CE/RA-1', org_project_id: r.A, contract_id: k, seq_no: 1, period_from: `${today.slice(0, 8)}01`, period_to: today, status: 'APPROVED', client_state: 'SENT', sent_on: today, gross_paise: 12_000_000, cum_gross_paise: 12_000_000, taxable_paise: 12_000_000, gst_pct_bp: 1800, supply: 'intra', gst_paise: 2_160_000, deductions_json: '[]', deductions_paise: 0, net_paise: 14_160_000, escalation_paise: 0 });
  fill(r.d, 'bill_client_bill_items', { company_id: 1, bill_id: bid, line_no: 1, item_kind: 'BOQ', item_code: '2.1', description: 'RCC M25 in footings', uom: 'cum', rate_x4: 60_000_000, this_qty_th: 20_000, cum_qty_th: 20_000, this_amount_paise: 12_000_000, cum_amount_paise: 12_000_000 });
  const c = await r.api.call('POST', '/api/v1/bill/certifications', { ...U.qs, headers: key(), body: { billId: bid, siteId: null, certNo: 'CERT/ONE', certDate: today, items: [], escalation: null, escalationReason: null, deductions: [], fileRef: null, notes: null } });
  assert.equal(c.status, 201, JSON.stringify(c.json)); return c.json.data;
}
// copies of the certification, rejected so the one-per-bill rule does not apply; the list shows rejected certifications
const copies = (r, id, n) => { const cols = r.d.prepare('PRAGMA table_info(bill_certifications)').all().map((x) => x.name).filter((x) => !['id', 'doc_no', 'cert_no', 'status'].includes(x)); const ins = r.d.prepare(`INSERT INTO bill_certifications (${cols.join(', ')}, doc_no, cert_no, status) SELECT ${cols.join(', ')}, ?, ?, 'REJECTED' FROM bill_certifications WHERE id = ?`); for (let i = 1; i <= n; i += 1) ins.run(`CERT-COPY-${i}`, `CERT/COPY/${i}`, id); };

test('FR-01 FR-05 P623 the certification export holds every row of the list as shown, past 100, within the export grant and behind the flag', async () => {
  const r = await ready(opened, { baseline: false }); const ce = await certified(r); copies(r, ce.id, 104);
  const all = await raw(r, U.qs, '/ui/lists/bill.certifications/export?format=csv'); assert.equal(all.status, 200, all.lines.slice(0, 3).join('\n'));
  assert.equal(all.lines.filter((l) => l.includes('CERT/COPY/')).length, 104, 'every row, not the first 100'); assert.ok(all.lines.some((l) => l.includes('CERT/ONE')));
  const one = await raw(r, U.qs, '/ui/lists/bill.certifications/export?format=csv&q=CERT%2FONE'); assert.equal(one.status, 200);
  assert.ok(one.lines.some((l) => l.includes('CERT/ONE'))); assert.ok(!one.lines.some((l) => l.includes('CERT/COPY/')), 'the search of the list is kept'); assert.ok(one.lines.some((l) => /: 1 row\(s\)/.test(l)));
  for (const [who, status] of [[U.acc, 200], [U.pm, 200], [U.dir, 403], [U.cfo, 403], [U.qce, 403]]) assert.equal((await raw(r, who, '/ui/lists/bill.certifications/export?format=csv')).status, status, `${who.roles} certification export`);
  for (const [who, status] of [[U.qs, 200], [U.acc, 200], [U.cfo, 200], [U.pm, 403], [U.dir, 403]]) assert.equal((await raw(r, who, '/ui/lists/bill.tax_invoices/export?format=csv')).status, status, `${who.roles} tax invoice export`);
  r.d.prepare("UPDATE core_feature_flags SET enabled = 0 WHERE key = 'ff.bill.p2204'").run();
  assert.equal((await raw(r, U.qs, '/ui/lists/bill.certifications/export?format=csv')).status, 404, 'no export with the flag off');
  assert.equal((await raw(r, U.qs, '/ui/lists/bill.tax_invoices/export?format=csv')).status, 404);
});

test('FR-05 P625 the analysis lists its projects to who may view a certification, without the quantity reconciliation grant', async () => {
  const r = await ready(opened, { baseline: false }); await certified(r); const bc = (who, path) => r.api.call('GET', `/api/v1/bill${path}`, { ...who, headers: key() });
  for (const who of [U.acc, U.cfo, U.qs, U.dir]) { const p = await bc(who, '/cert-analysis/projects'); assert.equal(p.status, 200, `${who.roles}`); assert.ok(p.json.data.some((x) => x.id === r.A), `${who.roles} sees project A`); const a = await bc(who, `/cert-analysis?projectId=${r.A}`); assert.equal(a.status, 200); assert.equal(a.json.data.rows.length, 1); }
  assert.equal((await bc(U.cfo, '/qty-recon/options')).status, 403, 'the CFO holds no reconciliation grant: the old project list refused them');
  assert.equal((await bc(U.qce, '/cert-analysis/projects')).status, 403);
  r.d.prepare("UPDATE core_feature_flags SET enabled = 0 WHERE key = 'ff.bill.p2204'").run();
  assert.equal((await bc(U.acc, '/cert-analysis/projects')).status, 404, 'behind the flag');
});
