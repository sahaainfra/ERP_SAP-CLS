/**
 * PACK-64 (ff.admin.pack64, ADR-816): the opening balances a running construction company brings from Tally or Excel, beyond the opening trial
 * balance and the opening stock of 29.05: open payables and receivables bill by bill, advances given and received, retentions held and
 * withheld by clients, the BOQ executed to date and the RA bills to date of each running project.
 *
 * Each kind is loaded by the Migration Cockpit like the other objects: a trial load (the dry run) inside a savepoint that is rolled back, two
 * passed trials, the owner's and the CFO's sign-off, then the final load in the cut-over freeze, kept only when it reconciles. The rows are
 * checked against the masters (partner, project, BOQ line), against their own arithmetic (outstanding = amount - recovered or released; net =
 * gross - retention - advance recovered - other deductions) and then reconciled as a whole:
 *   - the count and the control total of the legacy report;
 *   - for open items, the ageing on the cut-over date against the legacy ageing;
 *   - against the general ledger: the outstanding of the sub-ledger equals the balance of its control account in the opening trial balance
 *     loaded before it (the opening journal), so the sub-ledgers and the ledger agree on day one;
 *   - for the BOQ, the value at the BOQ's own rates; for the RA bills, the gross to date against the BOQ executed to date of the project.
 * The loaded rows are the migrated opening register `mig_opening_items` (one row a bill, advance, retention, BOQ line or RA bill), read by the
 * reconciliation sign-off sheet. Settling them against payments in AP/AR is D-944.
 */
import { todayIST } from '../../../shared/dates.js';

const money = (label, required = false) => ({ label, type: 'money', required });
const text = (label, required = false) => ({ label, required });
const cols = (o) => Object.entries(o).map(([key, c]) => ({ key, ...c }));
export const OPENING_KINDS = Object.freeze({
  AP_OPEN_ITEMS: { label: 'Open payables (bill by bill)', module: 'FIN', financial: true, items: 'AP', columns: cols({ partnerCode: text('Vendor code', true), docNo: text('Bill number', true), docDate: text('Bill date', true), dueDate: text('Due date'), amount: money('Bill amount', true), outstanding: money('Outstanding', true), projectCode: text('Project') }) },
  AR_OPEN_ITEMS: { label: 'Open receivables (invoice by invoice)', module: 'FIN', financial: true, items: 'AR', columns: cols({ partnerCode: text('Client code', true), docNo: text('Invoice number', true), docDate: text('Invoice date', true), dueDate: text('Due date'), amount: money('Invoice amount', true), outstanding: money('Outstanding', true), projectCode: text('Project') }) },
  ADVANCES: { label: 'Advances given and received', module: 'FIN', financial: true, items: 'ADV', columns: cols({ partnerCode: text('Partner code', true), side: text('GIVEN or RECEIVED', true), docNo: text('Reference', true), docDate: text('Date', true), amount: money('Advance', true), recovered: money('Recovered to date'), outstanding: money('Outstanding', true), projectCode: text('Project') }) },
  RETENTIONS: { label: 'Retentions held and with clients', module: 'FIN', financial: true, items: 'RET', columns: cols({ partnerCode: text('Partner code', true), side: text('HELD (from a vendor) or CLIENT (held by a client)', true), docNo: text('Bill reference', true), docDate: text('Date', true), dueDate: text('Release due'), amount: money('Retained', true), released: money('Released to date'), outstanding: money('Outstanding', true), projectCode: text('Project') }) },
  BOQ_EXECUTED: { label: 'BOQ executed to date', module: 'PROJ', financial: true, items: 'BOQ', columns: cols({ projectCode: text('Project', true), itemCode: text('BOQ item code', true), qty: { label: 'Quantity executed to date', type: 'decimal', required: true }, value: money('Value to date', true), asOf: text('As of') }) },
  RA_BILLS_TO_DATE: { label: 'RA bills to date', module: 'PROJ', financial: true, items: 'RA', columns: cols({ projectCode: text('Project', true), partnerCode: text('Client code', true), docNo: text('RA bill number', true), docDate: text('Bill date', true), gross: money('Gross value', true), retention: money('Retention'), advanceRecovered: money('Advance recovered'), otherDeductions: money('Other deductions'), net: money('Net certified', true), received: money('Received') }) },
});
/** The module each object kind belongs to, for the sign-off sheet. */
export const moduleOfKind = (kind, importModule = null) => OPENING_KINDS[kind]?.module ?? (kind === 'OPENING_TB' ? 'FIN' : kind === 'OPENING_STOCK' ? 'INV' : String(importModule ?? 'MASTERS').toUpperCase().replace(/\s+/g, '_'));
export const MODULE_LABELS = Object.freeze({ FIN: 'Finance: ledger, payables, receivables, advances, retentions', INV: 'Stores: stock by location', PROJ: 'Projects: BOQ executed and RA bills to date', MASTER_DATA: 'Master data' });

const paise = (v) => { const s = String(v ?? '').replace(/,/g, '').trim(); if (s === '') return 0; const n = Number(s); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };
const rs = (p) => (p / 100).toFixed(2);
/** A date of a legacy extract: 2026-03-31, 31-03-2026, 31/03/2026, 31.03.2026. */
export function legacyDate(v) {
  const s = String(v ?? '').trim(); let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); let iso = null;
  if (m) iso = `${m[1]}-${m[2]}-${m[3]}`; else if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s))) iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return iso && new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) === iso ? iso : null;
}
const days = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
/** The ageing buckets on a date, by the due date (or the document date when there is none). */
export function ageing(items, asOf) {
  const b = { b0: 0, b31: 0, b61: 0, b91: 0 };
  for (const i of items) { const d = days(i.due ?? i.date, asOf); b[d <= 30 ? 'b0' : d <= 60 ? 'b31' : d <= 90 ? 'b61' : 'b91'] += i.outstanding; }
  return b;
}
const recon = (check, legacy, migrated, ok = String(legacy) === String(migrated)) => ({ check, legacy: String(legacy), migrated: String(migrated), ok });

/**
 * Load the rows of an opening kind into `mig_opening_items` (inside the caller's savepoint). Returns { records, errors, reconciliation, detail }.
 * controls: { count?, total?, asOf?, ageing?: { b0, b31, b61, b91 }, controlAccount? }.
 */
export function loadOpenings(db, actor, objectCode, kind, rows, controls = {}, { delta = false } = {}) {
  const k = OPENING_KINDS[kind];
  const partner = db.prepare('SELECT id FROM mdm_partners WHERE company_id = ? AND code = ? COLLATE NOCASE AND deleted_at IS NULL');
  const project = db.prepare('SELECT id FROM org_projects WHERE company_id = ? AND code = ? COLLATE NOCASE AND deleted_at IS NULL');
  const boqLine = db.prepare(`SELECT l.id, l.qty, l.rate FROM proj_boq_lines l JOIN proj_boq_versions v ON v.id = l.version_id
    WHERE v.company_id = ? AND v.org_project_id = ? AND v.status = 'APPROVED' AND v.deleted_at IS NULL AND l.deleted_at IS NULL AND l.item_code = ? COLLATE NOCASE AND l.line_kind IN ('ITEM', 'SUBITEM') ORDER BY v.version_no DESC LIMIT 1`);
  const exists = db.prepare('SELECT 1 FROM mig_opening_items WHERE company_id = ? AND item_kind = ? AND party_key = ? AND ref_no = ? COLLATE NOCASE AND deleted_at IS NULL');
  const asOf = legacyDate(controls.asOf) ?? todayIST();
  const errors = []; const items = []; const kept = []; const seen = new Set(); let skipped = 0; let overBoq = 0; let offRate = 0;
  rows.forEach((r, i) => {
    const line = i + 1; const e = [];
    const bad = (column, message) => e.push({ column, message });
    const p = r.partnerCode !== undefined ? partner.get(actor.companyId, r.partnerCode) : null;
    if (r.partnerCode !== undefined && !p) bad('partnerCode', `${r.partnerCode || '(blank)'} is not a business partner (map the legacy code).`);
    const pr = r.projectCode ? project.get(actor.companyId, r.projectCode) : null;
    if (r.projectCode && !pr) bad('projectCode', `${r.projectCode} is not a project.`);
    if (['BOQ', 'RA'].includes(k.items) && !r.projectCode) bad('projectCode', 'The project is needed.');
    const date = k.items === 'BOQ' ? asOf : legacyDate(r.docDate);
    if (k.items !== 'BOQ' && !date) bad('docDate', `${r.docDate || '(blank)'} is not a date (use 31-03-2026 or 2026-03-31).`);
    const due = r.dueDate ? legacyDate(r.dueDate) : null;
    if (r.dueDate && !due) bad('dueDate', `${r.dueDate} is not a date.`);
    const amt = (key) => { const v = paise(r[key]); if (Number.isNaN(v) || v < 0) { bad(key, `${r[key]} is not an amount of zero or more.`); return 0; } return v; };
    let item = null;
    if (['AP', 'AR'].includes(k.items)) {
      const amount = amt('amount'); const outstanding = amt('outstanding');
      if (outstanding > amount) bad('outstanding', 'The outstanding is more than the bill.');
      item = { kind: k.items, side: k.items === 'AP' ? 'PAYABLE' : 'RECEIVABLE', amount, outstanding, settled: amount - outstanding };
    } else if (k.items === 'ADV') {
      const side = String(r.side ?? '').toUpperCase(); if (!['GIVEN', 'RECEIVED'].includes(side)) bad('side', 'Say GIVEN or RECEIVED.');
      const amount = amt('amount'); const recovered = amt('recovered'); const outstanding = amt('outstanding');
      if (amount - recovered !== outstanding) bad('outstanding', `The outstanding should be ${rs(amount - recovered)} (advance less recovered).`);
      item = { kind: side === 'RECEIVED' ? 'ADV_RECEIVED' : 'ADV_GIVEN', side, amount, outstanding, settled: recovered };
    } else if (k.items === 'RET') {
      const side = String(r.side ?? '').toUpperCase(); if (!['HELD', 'CLIENT'].includes(side)) bad('side', 'Say HELD (retained from a vendor) or CLIENT (retained by a client).');
      const amount = amt('amount'); const released = amt('released'); const outstanding = amt('outstanding');
      if (amount - released !== outstanding) bad('outstanding', `The outstanding should be ${rs(amount - released)} (retained less released).`);
      item = { kind: side === 'CLIENT' ? 'RET_CLIENT' : 'RET_HELD', side, amount, outstanding, settled: released };
    } else if (k.items === 'BOQ') {
      const qty = Number(String(r.qty ?? '').replace(/,/g, '')); const value = amt('value');
      if (!Number.isFinite(qty) || qty < 0) bad('qty', `${r.qty} is not a quantity.`);
      const l = pr ? boqLine.get(actor.companyId, pr.id, r.itemCode) : null;
      if (pr && !l) bad('itemCode', `${r.itemCode} is not an item of the approved BOQ of ${r.projectCode}.`);
      const qtyTh = Math.round(qty * 1000);
      if (l) { if (qtyTh > l.qty) overBoq += 1; if (Math.abs(Math.round((qtyTh * l.rate) / 1000) - value) > 100) offRate += 1; }
      item = { kind: 'BOQ', side: null, amount: value, outstanding: value, settled: 0, qtyTh, boqLineId: l?.id ?? null, ref: String(r.itemCode ?? '') };
    } else if (k.items === 'RA') {
      const gross = amt('gross'); const ret = amt('retention'); const adv = amt('advanceRecovered'); const oth = amt('otherDeductions'); const net = amt('net'); const rec = amt('received');
      if (gross - ret - adv - oth !== net) bad('net', `The net should be ${rs(gross - ret - adv - oth)} (gross less retention, advance recovered and other deductions).`);
      if (rec > net) bad('received', 'More was received than certified.');
      item = { kind: 'RA', side: 'RECEIVABLE', amount: gross, outstanding: net - rec, settled: rec, extra: { retention: ret, advanceRecovered: adv, otherDeductions: oth, net, received: rec } };
    }
    const ref = item?.ref ?? String(r.docNo ?? '').trim();
    if (!ref) bad(k.items === 'BOQ' ? 'itemCode' : 'docNo', 'The reference is needed.');
    const partyKey = `${p?.id ?? ''}:${pr?.id ?? ''}`;
    const key = `${item?.kind}|${partyKey}|${ref.toUpperCase()}`;
    if (seen.has(key)) bad(k.items === 'BOQ' ? 'itemCode' : 'docNo', `${ref} is twice in the extract.`);
    seen.add(key);
    if (e.length) { errors.push({ line, errors: e }); return; }
    if (exists.get(actor.companyId, item.kind, partyKey, ref)) { if (delta) { skipped += 1; kept.push({ ...item, ref, partyKey, partnerId: p?.id ?? null, projectId: pr?.id ?? null, date, due }); return; } errors.push({ line, errors: [{ column: 'docNo', message: `${ref} was migrated already (a later change is a delta load).` }] }); return; }
    items.push({ ...item, ref, partyKey, partnerId: p?.id ?? null, projectId: pr?.id ?? null, date, due });
  });
  if (errors.length) return { records: 0, errors: errors.slice(0, 200), reconciliation: [] };
  const ins = db.prepare(`INSERT INTO mig_opening_items (company_id, object_code, item_kind, side, party_key, partner_id, org_project_id, ref_no, ref_date, due_date, boq_line_id, qty_th, amount, settled, outstanding, extra_json, as_of, created_by, source_type)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'migration')`);
  for (const it of items) ins.run(actor.companyId, objectCode, it.kind, it.side, it.partyKey, it.partnerId, it.projectId, it.ref, it.date, it.due, it.boqLineId ?? null, it.qtyTh ?? null, it.amount, it.settled, it.outstanding, it.extra ? JSON.stringify(it.extra) : null, asOf, actor.user);

  // ---- the reconciliation of the whole extract (in a delta load the rows migrated before still count against the legacy controls)
  const all = items.concat(kept);
  const out = [];
  const totalOf = (list) => list.reduce((a, it) => a + (k.items === 'BOQ' || k.items === 'RA' ? it.amount : it.outstanding), 0);
  const total = totalOf(all);
  out.push(recon('Rows loaded', controls.count ?? rows.length, all.length));
  out.push(recon(k.items === 'BOQ' ? 'Value executed to date' : k.items === 'RA' ? 'Gross billed to date' : 'Total outstanding', controls.total != null ? rs(paise(controls.total)) : rs(total), rs(total)));
  if (['AP', 'AR'].includes(k.items)) {
    const got = ageing(all.map((it) => ({ due: it.due, date: it.date, outstanding: it.outstanding })), asOf);
    for (const [b, label] of [['b0', '0-30 days'], ['b31', '31-60 days'], ['b61', '61-90 days'], ['b91', 'over 90 days']]) {
      out.push(controls.ageing ? recon(`Ageing ${label} on ${asOf}`, rs(paise(controls.ageing[b])), rs(got[b])) : recon(`Ageing ${label} on ${asOf}`, '(no legacy ageing given)', rs(got[b]), true));
    }
  }
  if (k.items === 'RA') {
    const net = all.reduce((a, it) => a + it.extra.net, 0); const rec = all.reduce((a, it) => a + it.extra.received, 0);
    out.push(recon('Net certified to date', controls.net != null ? rs(paise(controls.net)) : rs(net), rs(net)), recon('Received to date', controls.received != null ? rs(paise(controls.received)) : rs(rec), rs(rec)));
    // the gross billed to date of each project against its BOQ executed to date, when that was migrated (work done but not yet billed shows here)
    for (const pid of [...new Set(all.map((it) => it.projectId))]) {
      const boq = db.prepare("SELECT COALESCE(SUM(amount), 0) AS v, COUNT(*) AS n FROM mig_opening_items WHERE company_id = ? AND item_kind = 'BOQ' AND org_project_id = ? AND deleted_at IS NULL").get(actor.companyId, pid);
      if (!boq.n) continue;
      const code = db.prepare('SELECT code FROM org_projects WHERE id = ?').get(pid).code;
      const billed = all.filter((it) => it.projectId === pid).reduce((a, it) => a + it.amount, 0);
      out.push(recon(`${code}: BOQ executed against billed (unbilled ${rs(boq.v - billed)})`, rs(boq.v), rs(billed), billed <= boq.v));
    }
  }
  if (k.items === 'BOQ') {
    out.push(recon('Lines valued at the BOQ rate', all.length, all.length - offRate), recon('Lines beyond the BOQ quantity (information)', '-', String(overBoq), true));
  }
  // the sub-ledger against its control account in the opening trial balance already loaded: one account for payables or receivables, or one
  // account a side for advances ({ GIVEN, RECEIVED }) and retentions ({ HELD, CLIENT })
  if (controls.controlAccount && !['BOQ', 'RA'].includes(k.items)) {
    const map = typeof controls.controlAccount === 'string' ? { [k.items === 'AP' ? 'PAYABLE' : k.items === 'AR' ? 'RECEIVABLE' : '*']: controls.controlAccount } : controls.controlAccount;
    const glBalance = db.prepare(`SELECT COALESCE(SUM(l.debit_paise), 0) AS dr, COALESCE(SUM(l.credit_paise), 0) AS cr FROM fin_journal_lines l JOIN fin_journals j ON j.id = l.journal_id JOIN fin_accounts a ON a.id = l.account_id
      WHERE j.company_id = ? AND a.code = ? AND j.kind = 'OPENING' AND j.status NOT IN ('CANCELLED', 'REJECTED')`);
    for (const [side, account] of Object.entries(map)) {
      const mine = all.filter((it) => side === '*' || it.side === side);
      const credit = mine[0] ? ['AP', 'ADV_RECEIVED', 'RET_HELD'].includes(mine[0].kind) : ['PAYABLE', 'RECEIVED', 'HELD'].includes(side);
      // the opening journal when the trial balance is loaded; before that (a dry run ahead of the cut-over) the balances of the last passed
      // trial of the opening trial balance, so the sub-ledgers are reconciled to the ledger in the trials too
      let gl = glBalance.get(actor.companyId, String(account)); let from = '';
      if (!gl.dr && !gl.cr) {
        const tb = db.prepare("SELECT r.object_code, r.detail_json FROM mig_runs r JOIN mig_objects o ON o.company_id = r.company_id AND o.code = r.object_code WHERE r.company_id = ? AND o.kind = 'OPENING_TB' AND r.status IN ('PASSED', 'LOADED') ORDER BY r.id DESC LIMIT 1").get(actor.companyId);
        const bal = tb ? JSON.parse(tb.detail_json ?? '{}').balances?.[String(account)] : undefined;
        if (bal !== undefined) { gl = { dr: Math.max(bal, 0), cr: Math.max(-bal, 0) }; from = ` (trial of ${tb.object_code})`; }
      }
      const balance = credit ? gl.cr - gl.dr : gl.dr - gl.cr;
      out.push(recon(`Ledger account ${account} in the opening trial balance${from}${side === '*' || side === 'PAYABLE' || side === 'RECEIVABLE' ? '' : ` (${side.toLowerCase()})`}`, rs(balance), rs(mine.reduce((a, it) => a + it.outstanding, 0))));
    }
  }
  return { records: items.length, errors: [], reconciliation: out, detail: { asOf, skipped, kind: k.items } };
}

/** The template of an opening kind: the columns with what each needs, and one example row. */
export function openingTemplate(kind) {
  const k = OPENING_KINDS[kind];
  const example = {
    AP_OPEN_ITEMS: { partnerCode: 'V-0001', docNo: 'SST/1123', docDate: '15-02-2026', dueDate: '17-03-2026', amount: '590000.00', outstanding: '390000.00', projectCode: 'P-001' },
    AR_OPEN_ITEMS: { partnerCode: 'C-0001', docNo: 'RA-07', docDate: '28-02-2026', dueDate: '30-03-2026', amount: '2360000.00', outstanding: '2360000.00', projectCode: 'P-001' },
    ADVANCES: { partnerCode: 'V-0002', side: 'GIVEN', docNo: 'MOB-ADV-1', docDate: '10-06-2025', amount: '500000.00', recovered: '200000.00', outstanding: '300000.00', projectCode: 'P-001' },
    RETENTIONS: { partnerCode: 'C-0001', side: 'CLIENT', docNo: 'RA-01..RA-07', docDate: '31-03-2026', dueDate: '31-03-2027', amount: '840000.00', released: '0', outstanding: '840000.00', projectCode: 'P-001' },
    BOQ_EXECUTED: { projectCode: 'P-001', itemCode: '2.1.3', qty: '1250.500', value: '5627250.00', asOf: '31-03-2026' },
    RA_BILLS_TO_DATE: { projectCode: 'P-001', partnerCode: 'C-0001', docNo: 'RA-07', docDate: '28-02-2026', gross: '2500000.00', retention: '125000.00', advanceRecovered: '15000.00', otherDeductions: '0', net: '2360000.00', received: '0' },
  }[kind];
  return { columns: k.columns, example };
}
