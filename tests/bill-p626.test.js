import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { U as CU, as, ready, key, fill } from './ctr-helpers.js';

// P626 P627 P629: the subcontractor measurement, subcontractor bill and vendor invoice exports are the list as shown (its search and filters), every
// row of it and not the first 100, within the export grant as well as the view grant, behind ff.bill.p2205 and ff.bill.p2206. The lists fill their
// Work order, Line, Deductions, Compliance and Payment columns (the rows carried other names, so the columns showed blank).
const U = { ...CU, sub: as('SUBCO', 'sub1'), fin: as('FINEX', 'fin1') };
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const raw = async (r, who, path) => { const x = await r.api.raw('GET', `/api/v1${path}`, { ...who }); return { status: x.status, lines: x.buffer.toString('utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/) }; };
const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const flagOff = (r, flag) => r.d.prepare('UPDATE core_feature_flags SET enabled = 0 WHERE key = ?').run(flag);
// copies of a row, rejected (or verified) so the one-open-bill and duplicate rules do not apply; the lists show every status but cancelled
const copies = (r, table, id, n, set) => { const keys = Object.keys(set(0)); const cols = r.d.prepare(`PRAGMA table_info(${table})`).all().map((x) => x.name).filter((x) => x !== 'id' && !keys.includes(x)); const ins = r.d.prepare(`INSERT INTO ${table} (${cols.join(', ')}, ${keys.join(', ')}) SELECT ${cols.join(', ')}, ${keys.map(() => '?').join(', ')} FROM ${table} WHERE id = ?`); for (let i = 1; i <= n; i += 1) ins.run(...Object.values(set(i)), id); };

async function subWorld(r) {
  for (const u of [U.sub, U.fin]) r.d.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(u.user, u.user, JSON.stringify([u.roles]), `${u.user}@example.com`);
  const b = (who, method, path, body) => r.api.call(method, `/api/v1/bill${path}`, { ...who, headers: key(), body });
  const sub = fill(r.d, 'mdm_partners', { company_id: 1, code: 'SB-1', legal_name: 'Shree Earthworks', constitution: 'PARTNERSHIP', partner_status: 'ACTIVE' }); fill(r.d, 'mdm_partner_roles', { company_id: 1, partner_id: sub, partner_role: 'SUBCONTRACTOR' });
  const wo = fill(r.d, 'ctr_work_orders', { company_id: 1, wo_no: 'WO-P626', org_project_id: r.A, subcontractor_id: sub, wo_type: 'ITEM_RATE', title: 'Earthwork', status: 'APPROVED', wo_state: 'ACCEPTED', value_paise: 8_000_000, retention_bp: 500, sd_bp: 250, advance_bp: 0, advance_recovery_bp: 0, tds_section: '194C', gst_mode: 'FORWARD', gst_bp: 1800, payment_days: 30 });
  const item = fill(r.d, 'ctr_wo_items', { company_id: 1, wo_id: wo, line_no: 1, item_kind: 'CUSTOM', description: 'Earthwork in embankment', uom: 'cum', qty_th: 100_000, rate_x4: 8_000_000, amount_paise: 8_000_000 });
  const m = await b(U.se, 'POST', '/sub-measurements', { woId: wo, woItemId: item, locationId: null, description: 'Embankment ONE', template: 'QTY', qty: 60, deduction: 0, measuredOn: today }); assert.equal(m.status, 201, JSON.stringify(m.json));
  assert.equal((await b(U.sub, 'POST', `/sub-measurements/${m.json.data.id}/sign`, { signer: 'R. Patel', signedOn: today, signatureRef: null, method: 'MANUAL' })).status, 200);
  assert.equal((await b(U.qs, 'POST', `/sub-measurements/${m.json.data.id}/verify`)).status, 200);
  const sb = await b(U.qs, 'POST', '/sub-bills', { woId: wo, siteId: null, billType: 'RA', periodFrom: `${today.slice(0, 8)}01`, periodTo: today, manual: [], notes: null }); assert.equal(sb.status, 201, JSON.stringify(sb.json));
  const vendor = fill(r.d, 'mdm_partners', { company_id: 1, code: 'V-1', legal_name: 'Ultra Cement Ltd', constitution: 'PUBLIC_LIMITED', partner_status: 'ACTIVE' }); const store = fill(r.d, 'inv_stores', { company_id: 1, org_project_id: r.A, code: 'ST-1', name: 'Main store' });
  const itemId = fill(r.d, 'mdm_items', { company_id: 1, code: 'CEM-1', name: 'Cement 53 grade', category_id: r.d.prepare("SELECT id FROM mdm_item_categories WHERE code = 'CEMENT' AND company_id IS NULL").get().id });
  const po = fill(r.d, 'proc_purchase_orders', { company_id: 1, vendor_id: vendor, org_project_id: r.A, status: 'APPROVED', credit_days: 30, requested_by: 'buyer1' }); const pl = fill(r.d, 'proc_po_lines', { company_id: 1, po_id: po, line_no: 1, item_id: itemId, qty: 100_000, uom: 'bag', rate: 40_000, gst_pct: 180_000 });
  const grn = fill(r.d, 'inv_grns', { company_id: 1, po_id: po, vendor_id: vendor, store_id: store, org_project_id: r.A, received_date: today, status: 'APPROVED', requested_by: 'storeman' }); fill(r.d, 'inv_grn_lines', { company_id: 1, grn_id: grn, line_no: 1, po_line_id: pl, item_id: itemId, uom: 'bag', received_qty: 80_000, accepted_qty: 80_000 });
  const vi = await b(U.fin, 'POST', '/vendor-invoices', { invoiceKind: 'PO', vendorId: vendor, poId: po, invoiceNo: 'INV/ONE', invoiceDate: today, source: 'MANUAL', lines: [{ poLineId: pl, qty: 50, rate: 450, gstPct: 18 }] }); assert.equal(vi.status, 201, JSON.stringify(vi.json));
  return { b, wo, m: m.json.data, sb: sb.json.data, vi: vi.json.data, vendor, po, pl };
}

test('FR-01 FR-05 P626 the measurement export holds every row of the list as shown, past 100, within the export grant and behind the flag', async () => {
  const r = await ready(opened, { baseline: false }); const w = await subWorld(r); copies(r, 'bill_sub_measurements', w.m.id, 104, (i) => ({ doc_no: `SMS-COPY-${i}`, description: `Copy ${i}` }));
  const all = await raw(r, U.qs, '/ui/lists/bill.sub_measurements/export?format=csv'); assert.equal(all.status, 200, all.lines.slice(0, 3).join('\n'));
  assert.equal(all.lines.filter((l) => l.includes('SMS-COPY-')).length, 104, 'every row, not the first 100'); assert.ok(all.lines.some((l) => l.includes('Embankment ONE')));
  const one = await raw(r, U.qs, '/ui/lists/bill.sub_measurements/export?format=csv&q=Embankment%20ONE'); assert.equal(one.status, 200); assert.ok(!one.lines.some((l) => l.includes('SMS-COPY-')), 'the search of the list is kept'); assert.ok(one.lines.some((l) => /: 1 row\(s\)/.test(l)));
  for (const [who, status] of [[U.pm, 200], [U.aud, 200], [U.se, 403], [U.sub, 403], [U.dir, 403], [U.qce, 403]]) assert.equal((await raw(r, who, '/ui/lists/bill.sub_measurements/export?format=csv')).status, status, `${who.roles} measurement export`);
  const list = await w.b(U.qs, 'GET', '/sub-measurements?q=Embankment%20ONE'); assert.equal(list.json.data[0].wo, 'WO-P626'); assert.equal(list.json.data[0].line, 1);
  flagOff(r, 'ff.bill.p2205'); assert.equal((await raw(r, U.qs, '/ui/lists/bill.sub_measurements/export?format=csv')).status, 404, 'no export with the flag off');
});

test('FR-02 FR-05 P627 the subcontractor bill export holds every row past 100 within the export grant, with the columns of the list filled', async () => {
  const r = await ready(opened, { baseline: false }); const w = await subWorld(r); copies(r, 'bill_sub_bills', w.sb.id, 104, (i) => ({ doc_no: `SBL-COPY-${i}`, bill_no: `WO-P626/SB-COPY-${i}`, seq_no: 100 + i, status: 'REJECTED' }));
  const all = await raw(r, U.qs, '/ui/lists/bill.sub_bills/export?format=csv'); assert.equal(all.status, 200, all.lines.slice(0, 3).join('\n'));
  assert.equal(all.lines.filter((l) => l.includes('SB-COPY-')).length, 104, 'every row, not the first 100');
  const one = await raw(r, U.qs, `/ui/lists/bill.sub_bills/export?format=csv&q=${encodeURIComponent(w.sb.billNo)}`); assert.ok(!one.lines.some((l) => l.includes('SB-COPY-'))); assert.ok(one.lines.some((l) => /: 1 row\(s\)/.test(l)));
  for (const [who, status] of [[U.pm, 200], [U.com, 200], [U.cfo, 200], [U.acc, 200], [U.pd, 200], [U.aud, 200], [U.se, 403], [U.dir, 403], [U.qce, 403]]) assert.equal((await raw(r, who, '/ui/lists/bill.sub_bills/export?format=csv')).status, status, `${who.roles} bill export`);
  const row = (await w.b(U.qs, 'GET', `/sub-bills?q=${encodeURIComponent(w.sb.billNo)}`)).json.data[0]; assert.equal(row.wo, 'WO-P626'); assert.equal(row.compliance, 'OK'); assert.equal(row.deductions, row.deductionsTotal); assert.ok(row.deductions > 0);
  const held = (await w.b(U.qs, 'GET', '/sub-bills?filter[compliance]=HOLD')).json; assert.equal(held.data.length, 0, 'the compliance filter is a choice of complete or on hold');
  flagOff(r, 'ff.bill.p2205'); assert.equal((await raw(r, U.qs, '/ui/lists/bill.sub_bills/export?format=csv')).status, 404);
});

test('FR-02 FR-05 P629 the vendor invoice export is the queue as shown (a quick queue narrows it), every row past 100, within the export grant and behind the flag', async () => {
  const r = await ready(opened, { baseline: false }); const w = await subWorld(r);
  // SQLite's UTC default ignores the test clock and can still be on the previous day in India.
  // Give the invoice an entered timestamp on the fixture date in both UTC and IST.
  r.d.prepare('UPDATE bill_vendor_invoices SET created_at = ? WHERE id = ?').run(`${today}T00:00:00.000Z`, w.vi.id);
  copies(r, 'bill_vendor_invoices', w.vi.id, 104, (i) => ({ doc_no: `VIN-COPY-${i}`, invoice_no: `INV/COPY/${i}`, status: 'REJECTED', blocked: 0, match_status: 'MATCHED' }));
  const all = await raw(r, U.fin, '/ui/lists/bill.vendor_invoices/export?format=csv'); assert.equal(all.status, 200, all.lines.slice(0, 3).join('\n'));
  assert.equal(all.lines.filter((l) => l.includes('INV/COPY/')).length, 104, 'every row, not the first 100'); assert.ok(all.lines.some((l) => l.includes('INV/ONE')));
  const blocked = await raw(r, U.fin, '/ui/lists/bill.vendor_invoices/export?format=csv&filter[hold]=BLOCKED'); assert.equal(blocked.status, 200); assert.ok(blocked.lines.some((l) => l.includes('INV/ONE'))); assert.ok(!blocked.lines.some((l) => l.includes('INV/COPY/')), 'the queue narrows the export');
  const list = (await w.b(U.fin, 'GET', '/vendor-invoices?filter[hold]=BLOCKED')).json.data; assert.equal(list.length, 1); assert.equal(list[0].hold, 'BLOCKED'); assert.equal(list[0].match, 'EXCEPTION'); assert.equal(list[0].kind, 'PO'); assert.equal(list[0].created, today); assert.equal(list[0].age, 0);
  for (const [who, status] of [[U.acc, 200], [U.cfo, 200], [U.pd, 200], [U.aud, 200], [U.pm, 403], [U.dir, 403], [U.qs, 403], [U.com, 403]]) assert.equal((await raw(r, who, '/ui/lists/bill.vendor_invoices/export?format=csv')).status, status, `${who.roles} invoice export`);
  flagOff(r, 'ff.bill.p2206'); assert.equal((await raw(r, U.fin, '/ui/lists/bill.vendor_invoices/export?format=csv')).status, 404, 'no export with the flag off');
});
