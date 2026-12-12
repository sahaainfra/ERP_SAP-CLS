import { calcOf } from '../../platform/calc/index.js';
import { taxEngineOf } from '../../platform/tax/index.js';
import { transaction } from '../../platform/db/index.js';
import { toPdf } from '../../platform/export/index.js';
import { conflict, forbidden, unprocessable } from '../../platform/http/errors.js';
import { defineList, parseListRequest, runList } from '../../platform/list/index.js';
import { parameterRegistry } from '../../platform/parameters/index.js';
import { toCsv } from '../../platform/security/csv.js';
import { registerExport } from '../rmc/register-export.js';
import { daysBetween, todayIST } from '../../../shared/dates.js';
import { nowIso, rid } from '../proc/base.js';
import { qaHelpers } from '../qa/common.js';
import { STATUS, createFlow } from '../qa/flow.js';
import { DEDUCTION_KIND, amountOf } from './clientbill.js';
import { ctrOf } from '../ctr/index.js';
import { isEnabled } from '../core/feature-flags/service.js';

// The certification of a client bill (part 22.04): what the client certified item by item, the deductions the client made, the differences from what was submitted with their reasons, the disputed quantities carried forward, the GST on the certified value and the due date of the receivable. A difference of more than the allowed percentage needs the commercial manager as well.
// Money is paise inside and rupees in the API; quantities x1000; rates x10000.
for (const [key, type, def, description] of [
  ['bill.cert.diff_pct', 'decimal', 5, 'The percentage by which the certified value may differ from the submitted value before the commercial manager approves the certification as well (part 22.04 workflow).'],
  ['bill.invoice.basis', 'string', 'CERTIFICATION', 'Whether the tax invoice is made on the certification (CERTIFICATION) or on the submission of the bill (SUBMISSION) (part 22.04 FR-02).'],
  ['bill.invoice.sac', 'string', '9954', 'The SAC of the works contract services on the tax invoice (part 22.04 FR-02).'],
  ['bill.invoice.einvoice', 'boolean', true, 'Whether an e-invoice IRN is requested for an issued tax invoice (part 22.04 FR-02; the generation is 23.07).']]) {
  if (!parameterRegistry.get(key)) parameterRegistry.define({ key, dataType: type, default: def, scopes: ['system', 'company'], description, ...(type === 'decimal' ? { min: 0, max: 100 } : {}) });
}
const rs = (p) => (p == null ? null : p / 100); const paise = (r) => Math.round(Number(r) * 100); const D = (p) => (p / 100).toFixed(2); const toP = (s) => Math.round(Number(s) * 100); const d3 = (t) => (t == null ? null : t / 1000); const q3 = (x) => Math.round(Number(x) * 1000);
const PERCENT_ON = { RETENTION: 'gross', CESS: 'gross', TDS: 'taxable', GST_TDS: 'taxable' };
const addDays = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

export const certList = defineList({ code: 'bill.certifications', label: 'Certifications', permission: 'bill.certification.view', from: 'bill_certifications x JOIN org_projects p ON p.id = x.org_project_id JOIN bill_client_bills b ON b.id = x.bill_id', where: "x.deleted_at IS NULL AND x.status <> 'CANCELLED'", searchable: ['x.doc_no', 'x.cert_no', 'b.bill_no', 'p.code'], defaultSort: '-certDate',
  columns: { certNo: { sql: 'x.cert_no', type: 'text', label: 'Certificate' }, bill: { sql: 'b.bill_no', type: 'text', label: 'Bill' }, project: { sql: 'p.code', type: 'text', label: 'Project' }, certDate: { sql: 'x.cert_date', type: 'date', label: 'Certified on' }, submitted: { sql: '(x.submitted_gross_paise / 100.0)', type: 'number', label: 'Submitted' }, certified: { sql: '(x.certified_gross_paise / 100.0)', type: 'number', label: 'Certified' }, diff: { sql: '(x.diff_pct_bp / 100.0)', type: 'number', label: 'Difference %' }, net: { sql: '(x.certified_net_paise / 100.0)', type: 'number', label: 'Certified net' }, status: { sql: 'x.status', type: 'enum', label: 'Approval', options: Object.entries(STATUS) } } });

export function createCertService({ db, base }) {
  const { audit, fail, may, param } = base; const { evt, gate, scopeOf, pcode, projectOk } = qaHelpers({ db, base }); const today = () => todayIST(); const num = (c, k) => Number(param(c, k) ?? 0);
  function gstOf(taxable, pct, supply, rec) {
    const out = calcOf(db).evaluate('tax.gst_split', { taxable: D(Math.max(0, taxable)), gst_percent: String(pct), supply }, rec.id ? { entity: 'bill_certifications', entityId: rec.id, field: 'gst', companyId: rec.companyId, user: rec.user } : {});
    return { cgst: toP(out.result.cgst), sgst: toP(out.result.sgst), igst: toP(out.result.igst), total: toP(out.result.tax_total) };
  }
  function pctOf(base2, pct, rec, field) {
    const out = calcOf(db).evaluate('est.percent_amount', { base: D(Math.max(0, base2)), percent: String(pct) }, rec.id ? { entity: 'bill_certifications', entityId: rec.id, field, companyId: rec.companyId, user: rec.user } : {});
    return toP(out.result.amount);
  }
  const billOf = (companyId, id) => { const r = db.prepare('SELECT * FROM bill_client_bills WHERE id = ? AND company_id = ? AND deleted_at IS NULL').get(rid(id), companyId); if (!r) fail([{ field: 'billId', message: 'Not a client bill of this company' }]); return r; };
  /**
   * The whole certification from its inputs: the certified quantities per item (never more than submitted), the escalation and the deductions certified, the GST of the certified value and the differences from the submitted bill.
   */
  function compute({ companyId, user, bill, items = [], escalation = null, escalationReason = null, deductions = [], certDate, certId = 0 }) {
    const rec = { id: certId, companyId, user }; const billItems = db.prepare('SELECT * FROM bill_client_bill_items WHERE bill_id = ? AND deleted_at IS NULL ORDER BY line_no').all(bill.id); const given = new Map(items.map((x) => [x.lineNo, x])); const rows = [];
    for (const [i, it] of items.entries()) if (!billItems.some((b) => b.line_no === it.lineNo)) fail([{ field: `items.${i}.lineNo`, message: `The bill has no line ${it.lineNo}` }]);
    for (const b of billItems) {
      const g = given.get(b.line_no); const certQ = g ? q3(g.certifiedQty) : b.this_qty_th; if (certQ > b.this_qty_th) fail([{ field: 'certifiedQty', message: `${b.item_code}: the client cannot certify more (${d3(certQ)}) than was submitted (${d3(b.this_qty_th)})` }]);
      if (certQ !== b.this_qty_th && (g?.reason ?? '').trim().length < 3) fail([{ field: 'reason', message: `${b.item_code}: say why the certified quantity differs` }]);
      const certAmt = certQ === b.this_qty_th ? b.this_amount_paise : amountOf(certQ, b.rate_x4);
      rows.push({ lineNo: b.line_no, kind: b.item_kind, code: b.item_code, description: b.description, uom: b.uom, rate: b.rate_x4 / 10000, submittedQty: d3(b.this_qty_th), certifiedQty: d3(certQ), submittedAmount: rs(b.this_amount_paise), certifiedAmount: rs(certAmt), reason: g?.reason ?? null, carryForward: Boolean(g?.carryForward) && certQ < b.this_qty_th, _sub: b.this_amount_paise, _cert: certAmt });
    }
    const gross = rows.reduce((n, x) => n + x._cert, 0); const subEsc = bill.escalation_paise; let esc = subEsc;
    if (escalation != null) { esc = paise(escalation); if (esc !== subEsc && (escalationReason ?? '').trim().length < 3) fail([{ field: 'escalationReason', message: 'Say why the certified escalation differs' }]); }
    // D-733: the GST rate checked by the tax engine (23.07)
    const taxable = Math.max(0, gross + esc); const te = taxEngineOf(db)?.documentGst?.(companyId, { date: certDate ?? todayIST(), pct: bill.gst_pct_bp / 100, supply: bill.supply }); if (te?.problems.length) fail(te.problems.map((x) => ({ ...x, message: `${x.message} Correct the bill's GST rate.` }))); const pct = bill.gst_pct_bp / 100; const gst = gstOf(taxable, pct, bill.supply, rec); const bd = JSON.parse(bill.deductions_json); const out = []; const done = new Set();
    for (const [i, x] of deductions.entries()) if (!bd.some((d) => d.kind === x.kind) && !(x.kind in DEDUCTION_KIND)) fail([{ field: `deductions.${i}.kind`, message: 'Not a kind of deduction' }]);
    const baseOf = { gross, taxable };
    for (const d of bd) {
      const given2 = deductions.find((x) => x.kind === d.kind && (x.label ?? null) === (d.manual ? d.label ?? null : null)) ?? deductions.find((x) => x.kind === d.kind && !d.manual); done.add(given2);
      const def = PERCENT_ON[d.kind] && d.pct ? pctOf(baseOf[PERCENT_ON[d.kind]], d.pct, rec, d.kind.toLowerCase()) : d.amount; let cert = def;
      if (given2) { cert = paise(given2.certified); if (cert !== def && (given2.reason ?? '').trim().length < 3) fail([{ field: 'reason', message: `${DEDUCTION_KIND[d.kind]}: say why the certified deduction differs` }]); }
      out.push({ kind: d.kind, label: d.label, submitted: d.amount, certified: cert, reason: given2?.reason ?? null, added: false });
    }
    for (const x of deductions) { if (done.has(x) || bd.some((d) => d.kind === x.kind)) continue; if (paise(x.certified) > 0) { if ((x.reason ?? '').trim().length < 3) fail([{ field: 'reason', message: `${DEDUCTION_KIND[x.kind]}: say why the client made this deduction` }]); out.push({ kind: x.kind, label: x.label ?? DEDUCTION_KIND[x.kind], submitted: 0, certified: paise(x.certified), reason: x.reason, added: true }); } }
    const dTotal = out.reduce((n, x) => n + x.certified, 0); const net = taxable + gst.total + (db.prepare('SELECT paid_paise FROM bill_client_bill_secured WHERE bill_id = ? AND deleted_at IS NULL').get(bill.id)?.paid_paise ?? 0) - dTotal; const subGross = bill.gross_paise; const diffGross = subGross - gross; const diffNet = bill.net_paise - net;
    const pctGross = subGross > 0 ? Math.round((diffGross * 10000) / subGross) : 0; const pctNet = bill.net_paise > 0 ? Math.round((diffNet * 10000) / bill.net_paise) : 0; const bp = Math.abs(pctGross) >= Math.abs(pctNet) ? pctGross : pctNet; const big = Math.abs(bp) > Math.round(num(companyId, 'bill.cert.diff_pct') * 100) ? 1 : 0;
    const disputed = rows.filter((x) => x.carryForward).reduce((n, x) => n + (x._sub - x._cert), 0); const terms = JSON.parse(db.prepare('SELECT payment_terms_json FROM ctr_contracts WHERE id = ?').get(bill.contract_id)?.payment_terms_json || '{}');
    return { rows, gross, esc, escReason: escalationReason, taxable, gst, deductions: out, dTotal, net, subGross, diffGross, diffNet, bp, big, disputed, due: addDays(certDate, Number(terms.paymentDays ?? 0)) };
  }
  const cols = (c, bill) => ({ submitted_gross_paise: bill.gross_paise, submitted_net_paise: bill.net_paise, certified_gross_paise: c.gross, certified_escalation_paise: c.esc, certified_taxable_paise: c.taxable, certified_gst_paise: c.gst.total, certified_gst_json: JSON.stringify({ cgst: c.gst.cgst, sgst: c.gst.sgst, igst: c.gst.igst, escalationReason: c.escReason }), certified_deductions_json: JSON.stringify(c.deductions), certified_deductions_paise: c.dTotal, certified_net_paise: c.net, diff_gross_paise: c.diffGross, diff_net_paise: c.diffNet, diff_pct_bp: c.bp, big_diff: c.big, items_json: JSON.stringify(c.rows), disputed_paise: c.disputed, due_date: c.due });
  const inputsOf = (r) => ({ items: JSON.parse(r.items_json).map((x) => ({ lineNo: x.lineNo, certifiedQty: x.certifiedQty, reason: x.reason, carryForward: x.carryForward })), escalation: rs(r.certified_escalation_paise), escalationReason: JSON.parse(r.certified_gst_json).escalationReason ?? null, deductions: JSON.parse(r.certified_deductions_json).map((x) => ({ kind: x.kind, label: x.label, certified: rs(x.certified), reason: x.reason })) });
  /** PACK-30: the claim raised for a certification's difference (bill_certification_claims). */
  const claimOf = (certId) => db.prepare('SELECT claim_id FROM bill_certification_claims WHERE certification_id = ? AND deleted_at IS NULL').get(certId)?.claim_id ?? null;
  const view = (actor, r, detail = false) => {
    const c0 = flow.can(actor, r); const bill = db.prepare('SELECT bill_no, client_ref, sent_on FROM bill_client_bills WHERE id = ?').get(r.bill_id); const inv = db.prepare("SELECT id, invoice_no, status FROM bill_tax_invoices WHERE certification_id = ? AND deleted_at IS NULL AND status NOT IN ('CANCELLED', 'REJECTED') ORDER BY id DESC LIMIT 1").get(r.id); const gst = JSON.parse(r.certified_gst_json || '{}');
    const o = { id: r.id, docNo: r.doc_no, certNo: r.cert_no, projectId: r.org_project_id, project: pcode(r.org_project_id), contractId: r.contract_id, billId: r.bill_id, billNo: bill?.bill_no, certDate: r.cert_date, sentOn: bill?.sent_on, submittedGross: rs(r.submitted_gross_paise), submittedNet: rs(r.submitted_net_paise), certifiedGross: rs(r.certified_gross_paise), certifiedEscalation: rs(r.certified_escalation_paise), certifiedTaxable: rs(r.certified_taxable_paise), certifiedGst: rs(r.certified_gst_paise), cgst: rs(gst.cgst ?? 0), sgst: rs(gst.sgst ?? 0), igst: rs(gst.igst ?? 0), certifiedDeductions: rs(r.certified_deductions_paise), certifiedNet: rs(r.certified_net_paise),
      diffGross: rs(r.diff_gross_paise), diffNet: rs(r.diff_net_paise), diffPct: r.diff_pct_bp / 100, bigDiff: r.big_diff === 1, disputed: rs(r.disputed_paise), dueDate: r.due_date, fileRef: r.file_ref, notes: r.notes, invoiceId: inv?.id ?? null, claimId: claimOf(r.id), claimNo: claimOf(r.id) ? db.prepare('SELECT claim_no FROM ctr_claims WHERE id = ?').get(claimOf(r.id))?.claim_no ?? null : null, canRaiseClaim: r.status === 'APPROVED' && !claimOf(r.id) && r.diff_net_paise > 0 && may(actor, 'ctr.claim.create', r.org_project_id) && isEnabled(db, 'ff.bill.pack30', { companyId: r.company_id }), invoiceNo: inv?.invoice_no ?? null, status: r.status, statusLabel: STATUS[r.status], version: r.version, requestedBy: r.requested_by, can: { ...c0, amend: false, invoice: r.status === 'APPROVED' && !inv && may(actor, 'bill.tax_invoice.create', r.org_project_id, r.org_site_id) } };
    if (detail) Object.assign(o, flow.approveInfo(actor, r), { items: JSON.parse(r.items_json).map(({ _sub, _cert, ...x }) => x), deductions: JSON.parse(r.certified_deductions_json).map((x) => ({ kind: x.kind, label: x.label, submitted: rs(x.submitted), certified: rs(x.certified), reason: x.reason, added: x.added })), escalationReason: gst.escalationReason ?? null, submittedEscalation: rs(db.prepare('SELECT escalation_paise AS e FROM bill_client_bills WHERE id = ?').get(r.bill_id)?.e ?? 0), cancelReason: r.cancel_reason });
    return o;
  };
  const flow = createFlow({ db, base, docType: 'BILL_CERTIFICATION', table: 'bill_certifications', perm: 'bill.certification', label: 'certification', route: '/bill/certifications?id=', ctx: (r) => ({ bigDiff: r.big_diff, diffPct: r.diff_pct_bp / 100, certifiedNet: rs(r.certified_net_paise) }), title: (r) => `${r.cert_no}`, notifyCode: 'bill.certification.decided', numberKey: 'BILL_CERTIFICATION', prefix: 'CRT',
    beforeSubmit: (actor, r) => {
      const bill = db.prepare('SELECT * FROM bill_client_bills WHERE id = ?').get(r.bill_id); const c = compute({ companyId: r.company_id, user: actor.user, bill, ...inputsOf(r), certDate: r.cert_date }); const k = cols(c, bill);
      db.prepare(`UPDATE bill_certifications SET ${Object.keys(k).map((x) => `${x} = ?`).join(', ')} WHERE id = ?`).run(...Object.values(k), r.id); r.big_diff = c.big;
    },
    onApproved: (actor, r) => {
      const f = db.prepare('SELECT * FROM bill_certifications WHERE id = ?').get(r.id); const bill = db.prepare('SELECT * FROM bill_client_bills WHERE id = ?').get(r.bill_id); const ded = JSON.parse(f.certified_deductions_json); const sumOf = (kind) => rs(ded.filter((x) => x.kind === kind).reduce((n, x) => n + x.certified, 0));
      evt('bill.client.certified', actor, f.company_id, 'bill_certifications', f.id, { certId: f.id, docNo: f.doc_no, certNo: f.cert_no, certDate: f.cert_date, billId: bill.id, billNo: bill.bill_no, projectId: f.org_project_id, contractId: f.contract_id, submittedGross: rs(f.submitted_gross_paise), submittedNet: rs(f.submitted_net_paise), certifiedGross: rs(f.certified_gross_paise), escalation: rs(f.certified_escalation_paise), taxable: rs(f.certified_taxable_paise), gst: rs(f.certified_gst_paise), deductions: rs(f.certified_deductions_paise), certifiedNet: rs(f.certified_net_paise), retention: sumOf('RETENTION'), advanceRecovery: sumOf('ADVANCE_RECOVERY'), differencePct: f.diff_pct_bp / 100, disputed: rs(f.disputed_paise), dueDate: f.due_date }, f.org_project_id);
    } });
  const certs = {
    ...flow,
    list(actor, query) { return runList(db, certList, parseListRequest(certList, query), { select: 'x.*', scopeSql: scopeOf(actor, 'bill.certification.view'), params: { c: actor.companyId }, tieBreaker: 'x.id', map: (r) => view(actor, r) }); },
    // P623: the list export is the list as shown, every row, within the view and the export grant
    exportSource: (actor, req) => registerExport(db, certList, req, 'bill.certification.export', { select: 'x.*', scopeSql: `(${scopeOf(actor, 'bill.certification.view')}) AND (${scopeOf(actor, 'bill.certification.export')})`, params: { c: actor.companyId }, tieBreaker: 'x.id', map: (r) => view(actor, r) }),
    get: (actor, id) => view(actor, flow.row(actor, id), true),
    /** The bills sent to the client and not certified yet, for the form. */
    options(actor) { gate(actor, 'bill.certification.create', 'record certifications'); return { bills: db.prepare("SELECT b.id, b.bill_no AS billNo, b.org_project_id AS projectId, b.period_to AS periodTo, b.gross_paise, b.net_paise, b.sent_on AS sentOn FROM bill_client_bills b WHERE b.company_id = ? AND b.deleted_at IS NULL AND b.status = 'APPROVED' AND b.client_state = 'SENT' AND NOT EXISTS (SELECT 1 FROM bill_certifications c WHERE c.bill_id = b.id AND c.deleted_at IS NULL AND c.status NOT IN ('CANCELLED', 'REJECTED')) ORDER BY b.id DESC LIMIT 300").all(actor.companyId).filter((b) => may(actor, 'bill.certification.create', b.projectId)).map((b) => ({ id: b.id, billNo: b.billNo, projectId: b.projectId, periodTo: b.periodTo, gross: rs(b.gross_paise), net: rs(b.net_paise), sentOn: b.sentOn })), diffPct: num(actor.companyId, 'bill.cert.diff_pct') }; },
    /** What the bill submitted, line by line, for the form to start from. */
    submitted(actor, billId) {
      gate(actor, 'bill.certification.create', 'record certifications'); const b = billOf(actor.companyId, billId); projectOk(actor, b.org_project_id, 'bill.certification.create');
      return { bill: { id: b.id, billNo: b.bill_no, gross: rs(b.gross_paise), escalation: rs(b.escalation_paise), taxable: rs(b.taxable_paise), gst: rs(b.gst_paise), net: rs(b.net_paise), gstPct: b.gst_pct_bp / 100, supply: b.supply, sentOn: b.sent_on }, items: db.prepare('SELECT * FROM bill_client_bill_items WHERE bill_id = ? AND deleted_at IS NULL ORDER BY line_no').all(b.id).map((i) => ({ lineNo: i.line_no, kind: i.item_kind, code: i.item_code, description: i.description, uom: i.uom, rate: i.rate_x4 / 10000, submittedQty: d3(i.this_qty_th), submittedAmount: rs(i.this_amount_paise) })), deductions: JSON.parse(b.deductions_json).map((d) => ({ kind: d.kind, label: d.label, amount: rs(d.amount), manual: Boolean(d.manual) })) };
    },
    preview(actor, b) { const pj = projectOk(actor, billOf(actor.companyId, b.billId).org_project_id, 'bill.certification.create'); const bill = billOf(actor.companyId, b.billId); const c = compute({ companyId: actor.companyId, user: actor.user, bill, items: b.items, escalation: b.escalation, escalationReason: b.escalationReason, deductions: b.deductions, certDate: b.certDate }); void pj; return preview(c); },
    create(actor, b) {
      const bill = billOf(actor.companyId, b.billId); const pj = projectOk(actor, bill.org_project_id, 'bill.certification.create'); if (bill.status !== 'APPROVED' || bill.client_state !== 'SENT') throw unprocessable('Only a bill that was sent to the client is certified.'); if (b.certDate < bill.sent_on) fail([{ field: 'certDate', message: 'The client cannot certify before the bill was sent' }]);
      if (db.prepare("SELECT 1 FROM bill_certifications WHERE bill_id = ? AND deleted_at IS NULL AND status NOT IN ('CANCELLED', 'REJECTED')").get(bill.id)) throw conflict('This bill has a certification already.');
      if (db.prepare('SELECT 1 FROM bill_certifications WHERE company_id = ? AND cert_no = ? COLLATE NOCASE AND deleted_at IS NULL AND status NOT IN (\'CANCELLED\', \'REJECTED\')').get(actor.companyId, b.certNo)) throw conflict('That certificate number is recorded already.');
      return transaction(db, () => { const no = flow.next(actor); const id = Number(db.prepare('INSERT INTO bill_certifications (company_id, doc_no, cert_no, org_project_id, org_site_id, contract_id, bill_id, cert_date, file_ref, notes, requested_by, created_by, source_type, source_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(actor.companyId, no, b.certNo, pj.id, b.siteId ?? null, bill.contract_id, bill.id, b.certDate, b.fileRef ?? null, b.notes ?? null, actor.user, actor.user, 'bill_client_bills', String(bill.id)).lastInsertRowid);
        const c = compute({ companyId: actor.companyId, user: actor.user, bill, items: b.items, escalation: b.escalation, escalationReason: b.escalationReason, deductions: b.deductions, certDate: b.certDate, certId: id }); const k = cols(c, bill); db.prepare(`UPDATE bill_certifications SET ${Object.keys(k).map((x) => `${x} = ?`).join(', ')} WHERE id = ?`).run(...Object.values(k), id);
        if (b.certifiedNet != null && paise(b.certifiedNet) !== c.net) fail([{ field: 'certifiedNet', message: `The certified net is worked out by the server: ${D(c.net)}` }]); audit(actor, 'bill_certifications', id, 'create', actor.companyId); return certs.get(actor, id); });
    },
    update(actor, id, b) {
      const r = flow.row(actor, id, 'bill.certification.edit'); if (!flow.EDITABLE.includes(r.status)) throw conflict('An approved certification is locked.'); if (b.rowVersion && b.rowVersion !== r.version) throw conflict('Someone changed this; reload it.');
      const cur = inputsOf(r); const input = { items: b.items ?? cur.items, escalation: 'escalation' in b ? b.escalation : cur.escalation, escalationReason: 'escalationReason' in b ? b.escalationReason : cur.escalationReason, deductions: b.deductions ?? cur.deductions }; const certDate = b.certDate ?? r.cert_date; const bill = db.prepare('SELECT * FROM bill_client_bills WHERE id = ?').get(r.bill_id);
      return transaction(db, () => { const c = compute({ companyId: r.company_id, user: actor.user, bill, ...input, certDate, certId: r.id }); const k = { ...cols(c, bill), cert_date: certDate, file_ref: 'fileRef' in b ? b.fileRef : r.file_ref, notes: 'notes' in b ? b.notes : r.notes };
        db.prepare(`UPDATE bill_certifications SET ${Object.keys(k).map((x) => `${x} = ?`).join(', ')}, updated_by = ?, updated_at = ?, version = version + 1 WHERE id = ?`).run(...Object.values(k), actor.user, nowIso(), r.id); audit(actor, 'bill_certifications', r.id, 'update', r.company_id); return certs.get(actor, r.id); });
    },
    remove: (actor, id) => flow.remove(actor, id), submit(actor, id) { flow.submit(actor, id); return certs.get(actor, id); }, withdraw: (actor, id, b) => { flow.withdraw(actor, id, b); return certs.get(actor, id); }, cancel: (actor, id, b) => { flow.cancel(actor, id, b); return certs.get(actor, id); }, history: (actor, id) => flow.history(actor, id),
    amend(actor, id) { flow.row(actor, id, 'bill.certification.amend'); throw unprocessable('An approved certification is locked; the receivable is handed on. A later correction by the client is recorded as a deduction or an addition in the next certification.'); },
    /** FR-05: submitted against certified, bill by bill, for a project and a period. */
    // P625: the projects of the analysis need only the view grant (the accounts manager and the CFO hold it without the quantity reconciliation)
    analysisProjects(actor) { gate(actor, 'bill.certification.view', 'see the submitted against the certified'); return db.prepare("SELECT id, code, name FROM org_projects WHERE company_id = ? AND deleted_at IS NULL AND status = 'ACTIVE' ORDER BY code").all(actor.companyId).filter((p) => may(actor, 'bill.certification.view', p.id)); },
    analysis(actor, q) {
      gate(actor, 'bill.certification.view', 'see the submitted against the certified'); const pj = projectOk(actor, q.projectId, 'bill.certification.view');
      const rows = db.prepare("SELECT b.id, b.bill_no, b.period_to, b.sent_on, b.gross_paise, b.net_paise, c.id AS cid, c.cert_no, c.cert_date, c.certified_gross_paise, c.certified_net_paise, c.diff_gross_paise, c.diff_pct_bp, c.big_diff, c.disputed_paise, c.status AS cstatus FROM bill_client_bills b LEFT JOIN bill_certifications c ON c.bill_id = b.id AND c.deleted_at IS NULL AND c.status NOT IN ('CANCELLED', 'REJECTED') WHERE b.company_id = ? AND b.org_project_id = ? AND b.deleted_at IS NULL AND b.status = 'APPROVED' AND b.client_state = 'SENT' AND (? IS NULL OR b.period_to >= ?) AND (? IS NULL OR b.period_to <= ?) ORDER BY b.seq_no").all(actor.companyId, pj.id, q.from ?? null, q.from ?? null, q.to ?? null, q.to ?? null)
        .map((x) => ({ billId: x.id, billNo: x.bill_no, periodTo: x.period_to, sentOn: x.sent_on, submittedGross: rs(x.gross_paise), submittedNet: rs(x.net_paise), certId: x.cid, certNo: x.cert_no, certDate: x.cert_date, certifiedGross: x.cid ? rs(x.certified_gross_paise) : null, certifiedNet: x.cid ? rs(x.certified_net_paise) : null, diffGross: x.cid ? rs(x.diff_gross_paise) : null, diffPct: x.cid ? x.diff_pct_bp / 100 : null, bigDiff: x.big_diff === 1, disputed: rs(x.disputed_paise ?? 0), daysToCertify: x.cid ? daysBetween(x.cert_date, x.sent_on) : null, certStatus: x.cstatus ?? 'NOT_CERTIFIED' })).filter((x) => !q.differencesOnly || (x.diffGross ?? 0) !== 0);
      const certd = rows.filter((x) => x.certId); const sum = (k) => Math.round(certd.reduce((n, x) => n + (x[k] ?? 0), 0) * 100) / 100;
      return { projectId: pj.id, project: pcode(pj.id), rows, totals: { bills: rows.length, certified: certd.length, waiting: rows.length - certd.length, submittedGross: Math.round(rows.reduce((n, x) => n + x.submittedGross, 0) * 100) / 100, certifiedGross: sum('certifiedGross'), diffGross: sum('diffGross'), disputed: sum('disputed'), avgDays: certd.length ? Math.round(certd.reduce((n, x) => n + x.daysToCertify, 0) / certd.length) : null }, thresholdPct: num(actor.companyId, 'bill.cert.diff_pct') };
    },
    /**
     * PACK-30 (ff.bill.pack30): the value the client did not certify is raised as a cost claim on the contract (21.06), with the items, the
     * escalation and the deductions that differ in its entitlement; the claim is linked to the certification, once.
     */
    raiseClaim(actor, id, b) {
      const r = flow.row(actor, id, 'bill.certification.view'); if (!isEnabled(db, 'ff.bill.pack30', { companyId: r.company_id })) throw unprocessable('Claims from certification differences are not switched on for this company.');
      if (!may(actor, 'ctr.claim.create', r.org_project_id)) throw forbidden('You may not raise claims on this project (permission ctr.claim.create).');
      if (r.status !== 'APPROVED') throw unprocessable('Only an approved certification has a difference to claim.'); if (claimOf(r.id)) throw conflict('A claim was raised for this certification already.');
      if (b.rowVersion != null && b.rowVersion !== r.version) throw conflict('Someone changed this; reload it.');
      const short = r.diff_net_paise; if (!(short > 0)) throw unprocessable('The client certified the bill in full: there is no difference to claim.');
      const bill = db.prepare('SELECT bill_no FROM bill_client_bills WHERE id = ?').get(r.bill_id); const items = JSON.parse(r.items_json).filter((x) => x._sub > x._cert && !x.carryForward);
      const lines = [...items.map((x) => `${x.code}: submitted ${x.submittedQty}, certified ${x.certifiedQty} (${D(x._sub - x._cert)})${x.reason ? `; client: ${x.reason}` : ''}`),
        ...JSON.parse(r.certified_deductions_json).filter((x) => x.certified !== x.submitted).map((x) => `${x.label}: submitted ${D(x.submitted)}, certified ${D(x.certified)}${x.reason ? `; client: ${x.reason}` : ''}`)];
      const entitlement = [`Bill ${bill?.bill_no ?? r.bill_id}, certificate ${r.cert_no} of ${r.cert_date}: net submitted ${D(r.submitted_net_paise)}, certified ${D(r.certified_net_paise)}, short by ${D(short)}${r.disputed_paise > 0 ? ` (of which ${D(r.disputed_paise)} carried forward to the next bill and not claimed here)` : ''}.`, ...lines, b.note ?? ''].filter(Boolean).join('\n').slice(0, 4000);
      const claims = ctrOf(db)?.svc?.claims; if (!claims) throw unprocessable('The contract claims (21.06) are not available.');
      return transaction(db, () => {
        const c = claims.create(actor, { projectId: r.org_project_id, siteId: r.org_site_id ?? null, contractId: r.contract_id, claimType: 'COST', title: `Certification difference: ${bill?.bill_no ?? ''} certificate ${r.cert_no}`.slice(0, 200), eventDate: r.cert_date, clauseRefs: b.clauseRefs ?? null, entitlement, eventIds: [] });
        db.prepare("INSERT INTO bill_certification_claims (company_id, certification_id, claim_id, project_id, status, created_by, source_type) VALUES (?, ?, ?, ?, 'ACTIVE', ?, 'bill_certifications')").run(r.company_id, r.id, c.id, r.org_project_id, actor.user); db.prepare('UPDATE bill_certifications SET updated_by = ?, updated_at = ?, version = version + 1 WHERE id = ?').run(actor.user, nowIso(), r.id);
        audit(actor, 'bill_certifications', r.id, 'claim_raised', r.company_id, { newValues: { claimId: c.id, claimNo: c.claimNo, short: rs(short) } });
        evt('bill.certification.claim_raised', actor, r.company_id, 'bill_certifications', r.id, { certId: r.id, certNo: r.cert_no, billId: r.bill_id, claimId: c.id, claimNo: c.claimNo, amount: rs(short) }, r.org_project_id);
        return { certification: certs.get(actor, r.id), claim: { id: c.id, claimNo: c.claimNo, title: c.title } };
      });
    },
    exportCsv(actor) { gate(actor, 'bill.certification.export', 'export certifications'); const l = certs.list(actor, { page: 1, pageSize: 100 }); const headers = ['Certificate', 'Bill', 'Project', 'Certified on', 'Submitted', 'Certified', 'Difference %', 'Certified net', 'Approval']; const rows = l.data.map((x) => [x.certNo, x.billNo, x.project, x.certDate, x.submittedGross, x.certifiedGross, x.diffPct, x.certifiedNet, x.statusLabel]); audit(actor, 'bill_certifications', 0, 'export', actor.companyId, { reason: `${rows.length} row(s)` }); return { contentType: 'text/csv; charset=utf-8', fileName: `certifications-${today()}.csv`, buffer: Buffer.from(`${String.fromCharCode(0xfeff)}${toCsv(headers, rows)}`, 'utf8') }; },
    importRows(actor, { rows }) {
      gate(actor, 'bill.certification.create', 'import certifications'); const out = []; for (const [i, x] of rows.entries()) { try { const bill = db.prepare('SELECT * FROM bill_client_bills WHERE company_id = ? AND bill_no = ? COLLATE NOCASE AND deleted_at IS NULL').get(actor.companyId, x.billNo ?? ''); if (!bill) throw new Error('Bill not found'); const d = certs.create(actor, { billId: bill.id, siteId: null, certNo: x.certNo, certDate: x.certDate, items: [], escalation: null, escalationReason: null, deductions: [], fileRef: null, notes: null, certifiedNet: null }); out.push({ row: i + 1, docNo: d.docNo }); } catch (e) { out.push({ row: i + 1, error: e.message }); } } return out;
    },
    print(actor, id) {
      const r = flow.row(actor, id, 'bill.certification.print'); const v = certs.get(actor, id); audit(actor, 'bill_certifications', r.id, 'print', r.company_id); const m = (x) => (x == null ? '' : x.toFixed(2));
      const rows = v.items.map((i) => ({ item: `${i.code} ${i.description}`, subQty: String(i.submittedQty), certQty: String(i.certifiedQty), subAmt: m(i.submittedAmount), certAmt: m(i.certifiedAmount), reason: i.reason ?? '' }));
      const line = (label, s, c, reason = '') => rows.push({ item: label, subQty: '', certQty: '', subAmt: m(s), certAmt: m(c), reason }); line('Value of work', v.submittedGross, v.certifiedGross); line('Escalation', v.submittedEscalation, v.certifiedEscalation, v.escalationReason ?? ''); line('GST', null, v.certifiedGst); for (const d of v.deductions) line(`Less: ${DEDUCTION_KIND[d.kind]}${d.label && d.label !== DEDUCTION_KIND[d.kind] ? ` (${d.label})` : ''}`, d.submitted, d.certified, d.reason ?? ''); line('Net payable', v.submittedNet, v.certifiedNet);
      return { buffer: toPdf({ columns: [{ key: 'item', label: 'Item', type: 'text' }, { key: 'subQty', label: 'Submitted qty', type: 'number' }, { key: 'certQty', label: 'Certified qty', type: 'number' }, { key: 'subAmt', label: 'Submitted amount', type: 'number' }, { key: 'certAmt', label: 'Certified amount', type: 'number' }, { key: 'reason', label: 'Reason', type: 'text' }], rows, footer: [`${v.certNo} · ${v.billNo} · ${v.project} · certified on ${v.certDate} · difference ${v.diffPct}%`], title: `Certification ${v.certNo}` }), contentType: 'application/pdf', fileName: `${v.certNo.replaceAll('/', '-')}.pdf`, rows: rows.length };
    },
  };
  const preview = (c) => ({ gross: rs(c.gross), escalation: rs(c.esc), taxable: rs(c.taxable), gst: rs(c.gst.total), deductionsTotal: rs(c.dTotal), net: rs(c.net), diffGross: rs(c.diffGross), diffNet: rs(c.diffNet), diffPct: c.bp / 100, bigDiff: c.big === 1, disputed: rs(c.disputed), dueDate: c.due, items: c.rows.map(({ _sub, _cert, ...x }) => x), deductions: c.deductions.map((x) => ({ kind: x.kind, label: x.label, submitted: rs(x.submitted), certified: rs(x.certified), reason: x.reason, added: x.added })) });
  return { certifications: certs };
}
