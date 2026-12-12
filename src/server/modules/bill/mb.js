import { transaction } from '../../platform/db/index.js';
import { toPdf } from '../../platform/export/index.js';
import { conflict, notFound, unprocessable } from '../../platform/http/errors.js';
import { defineList, parseListRequest, runList } from '../../platform/list/index.js';
import { parameterRegistry } from '../../platform/parameters/index.js';
import { controlRegistry, protocolOf } from '../../platform/protocol/index.js';
import { toCsv } from '../../platform/security/csv.js';
import { todayIST } from '../../../shared/dates.js';
import { assertProjectPeriodOpen } from '../../platform/locks/index.js';
import { nowIso, rid } from '../proc/base.js';
import { qaHelpers } from '../qa/common.js';
import { registerExport } from '../rmc/register-export.js';
import { STATUS, createFlow } from '../qa/flow.js';
import { isEnabled } from '../core/feature-flags/service.js';

// The measurement book (part 22.01): an entry measures a BOQ item at a location from the dimensions (nos x length x breadth x depth less deductions, by formula template), is checked for eligibility (the hold-point inspections approved, the item in the contract BOQ or an approved variation, the
// cumulative quantity against the limit), is checked by the QS lead and, where required, by the client or the consultant, and is certified by the project manager; a certified entry is locked, takes its page and line in the book and feeds the abstract of the bill period. Quantities are x1000.
for (const [key, type, def, description, min, max] of [
  ['bill.mb.lines_per_page', 'integer', 20, 'Entries on a page of the measurement book (part 22.01 FR-06).', 1, 200],
  ['bill.mb.client_check_required', 'boolean', false, 'Whether a new measurement needs the check of the client or the consultant before it is certified (part 22.01 FR-04).', null, null]]) {
  if (!parameterRegistry.get(key)) parameterRegistry.define({ key, dataType: type, default: def, scopes: ['system', 'company'], description, ...(min == null ? {} : { min, max }) });
}
controlRegistry.define({ code: 'CP-BILL-01', module: 'bill', stage: 'VERIFY', description: 'A measurement taking the cumulative quantity of a BOQ item beyond its quantity (with approved variations) needs an approved deviation', enforcement: 'EXCEPTION', evidenceRequired: true, escalationLevel: 1, ownerRole: 'PM', mode: 'ENFORCE',
  evaluate: ({ context }) => ({ pass: false, message: context.message ?? 'The cumulative quantity is beyond the BOQ quantity', details: { over: context.over ?? null, project: context.project ?? null } }) });
export const CHECK_STATUS = { NOT_CHECKED: 'Not checked', CHECKED: 'Checked', DIFFERENCE: 'Checked, differs' };
export const TEMPLATE_LABEL = { QTY: 'Quantity', NOS: 'Number', LENGTH: 'Number x length', AREA: 'Number x length x breadth', VOLUME: 'Number x length x breadth x depth' };
const FACTORS = { QTY: [], NOS: ['nos'], LENGTH: ['nos', 'length'], AREA: ['nos', 'length', 'breadth'], VOLUME: ['nos', 'length', 'breadth', 'depth'] };
const q3 = (x) => (x == null ? null : Math.round(Number(x) * 1000)); const d3 = (t) => (t == null ? null : t / 1000);
/**
 * FR-01 / T-01: the quantity of a measurement by its formula template: the factors multiplied (each x1000, so the product is divided by 1000 for every factor after the first) less the deduction; all in thousandths.
 */
export function mbQty({ template, nosTh, lengthTh, breadthTh, depthTh, deductionTh = 0, qtyTh = null }) {
  if (template === 'QTY') { if (qtyTh == null) throw unprocessable('Give the quantity.'); return { grossTh: qtyTh, netTh: Math.max(0, qtyTh - deductionTh), negative: qtyTh - deductionTh < 0 }; }
  const v = { nos: nosTh, length: lengthTh, breadth: breadthTh, depth: depthTh }; const used = FACTORS[template]; let acc = 1n; for (const [i, k] of used.entries()) { if (v[k] == null) throw unprocessable(`Give the ${k} (${TEMPLATE_LABEL[template]}).`); acc *= BigInt(v[k]); if (i > 0) acc /= 1000n; }
  if (used.length === 1) acc = BigInt(v[used[0]]); const gross = Number(acc); return { grossTh: gross, netTh: Math.max(0, gross - deductionTh), negative: gross - deductionTh < 0 };
}
export const mbList = defineList({ code: 'bill.mb_entries', label: 'Measurement book', permission: 'bill.mb_entry.view', from: 'bill_mb_entries x JOIN org_projects p ON p.id = x.org_project_id JOIN proj_boq_lines b ON b.id = x.boq_line_id LEFT JOIN proj_locations l ON l.id = x.location_id', where: "x.deleted_at IS NULL AND x.status <> 'CANCELLED'", searchable: ['x.doc_no', 'x.description', 'b.item_code', 'l.name', 'p.code'], defaultSort: '-measuredOn',
  columns: { docNo: { sql: 'x.doc_no', type: 'text', label: 'Entry' }, project: { sql: 'p.code', type: 'text', label: 'Project' }, item: { sql: 'b.item_code', type: 'text', label: 'BOQ item' }, location: { sql: "COALESCE(l.name, '')", type: 'text', label: 'Location' }, description: { sql: 'x.description', type: 'text', label: 'Description' }, qty: { sql: '(x.qty_th / 1000.0)', type: 'number', label: 'Quantity' }, certified: { sql: '(COALESCE(x.certified_qty_th, 0) / 1000.0)', type: 'number', label: 'Certified' }, measuredOn: { sql: 'x.measured_on', type: 'date', label: 'Measured' }, check: { sql: 'x.check_status', type: 'enum', label: 'Check', options: Object.entries(CHECK_STATUS) }, page: { sql: 'x.mb_page', type: 'number', label: 'Page' }, status: { sql: 'x.status', type: 'enum', label: 'Approval', options: Object.entries(STATUS) } } });

export function createMbService({ db, base, flags }) {
  const { audit, fail, may, notify, param } = base; const { evt, gate, scopeOf, pcode, projectOk } = qaHelpers({ db, base }); const today = () => todayIST();
  const boqOf = (id) => db.prepare('SELECT l.*, v.org_project_id AS pj, v.vtype, v.status AS vstatus, v.variation_ref AS vref, v.id AS vid FROM proj_boq_lines l JOIN proj_boq_versions v ON v.id = l.version_id WHERE l.id = ? AND l.deleted_at IS NULL').get(id);
  /** FR-03: why a measurement may not be certified, or deserves a look. */
  function eligibility(r, boq = boqOf(r.boq_line_id)) {
    const issues = []; const add = (code, severity, message) => issues.push({ code, severity, message });
    if (!boq || boq.pj !== r.org_project_id) { add('ITEM_UNKNOWN', 'BLOCK', 'The BOQ item is not of this project'); return issues; }
    if (!['ITEM', 'SUBITEM'].includes(boq.line_kind)) add('ITEM_NOT_LEAF', 'BLOCK', 'Measure an item, not a bill or a section');
    if (boq.vstatus !== 'APPROVED') { const vo = boq.vtype === 'REVISED' && boq.vref ? db.prepare("SELECT vo_no FROM ctr_variation_orders WHERE company_id = ? AND vo_no = ? COLLATE NOCASE AND status = 'APPROVED' AND deleted_at IS NULL").get(r.company_id, boq.vref) : null; if (vo) add('BY_VARIATION', 'INFO', `The item is in the revised BOQ of the approved variation ${vo.vo_no}`); else add('ITEM_NOT_IN_CONTRACT', 'BLOCK', 'The item is not in the contract BOQ nor in an approved variation'); }
    // hold-point inspections (18.02)
    const holds = r.ir_id ? db.prepare('SELECT * FROM qa_inspection_requests WHERE id = ? AND company_id = ? AND deleted_at IS NULL').all(r.ir_id, r.company_id) : db.prepare("SELECT * FROM qa_inspection_requests WHERE company_id = ? AND deleted_at IS NULL AND status <> 'CANCELLED' AND point_type = 'HOLD' AND ((? IS NOT NULL AND wa_id = ?) OR (? IS NOT NULL AND ? IS NOT NULL AND activity_id = ? AND location_id = ?))").all(r.company_id, r.wa_id, r.wa_id, r.activity_id, r.location_id, r.activity_id, r.location_id);
    for (const h of holds) if (!['APPROVED', 'APPROVED_WITH_COMMENTS'].includes(h.result ?? '')) add('IR_NOT_APPROVED', 'BLOCK', `The inspection ${h.doc_no} (${h.point_type.toLowerCase()} point) is ${h.result ? h.result.toLowerCase().replaceAll('_', ' ') : 'not approved'}: the work is not measured until it is`);
    if (!holds.length && r.wa_id && (db.prepare('SELECT hold_points FROM site_work_authorisations WHERE id = ?').get(r.wa_id)?.hold_points ?? '').trim()) add('NO_INSPECTION', 'WARN', 'The work authorisation names hold points but no inspection request is linked');
    // cumulative against the limit (BOQ quantity and the quantity of approved variations)
    const cum = cumulative(r, boq); if (boq.qty > 0 && cum.total > cum.limit) add('OVER_LIMIT', 'WARN', `Cumulative quantity ${d3(cum.total)} is beyond the BOQ quantity ${d3(cum.limit)} (${d3(cum.total - cum.limit)} over): certifying it needs an approved deviation`);
    return issues;
  }
  /** The quantity measured so far on the item (by its code, across the versions of the BOQ) and its limit: the quantity of the latest approved version. */
  function cumulative(r, boq) {
    const lines = db.prepare('SELECT l.id, l.qty, v.version_no, v.status FROM proj_boq_lines l JOIN proj_boq_versions v ON v.id = l.version_id WHERE v.org_project_id = ? AND l.item_code = ? COLLATE NOCASE AND l.deleted_at IS NULL AND v.deleted_at IS NULL').all(r.org_project_id, boq.item_code); const ids = lines.map((x) => x.id);
    const limit = Math.max(boq.qty, ...lines.filter((x) => x.status === 'APPROVED').map((x) => x.qty), 0);
    const other = ids.length ? db.prepare(`SELECT COALESCE(SUM(CASE WHEN status = 'APPROVED' THEN certified_qty_th ELSE qty_th END), 0) AS s FROM bill_mb_entries WHERE company_id = ? AND boq_line_id IN (${ids.map(() => '?').join(',')}) AND deleted_at IS NULL AND status IN ('APPROVED', 'SUBMITTED') AND id <> ?`).get(r.company_id, ...ids, r.id ?? 0).s : 0;
    return { limit, other, total: other + r.qty_th };
  }
  const flow = createFlow({ db, base, docType: 'BILL_MB_ENTRY', table: 'bill_mb_entries', perm: 'bill.mb_entry', label: 'measurement', route: '/bill/mb-entries?id=', ctx: (r) => ({ qty: d3(r.qty_th), clientCheck: r.client_check_required }), title: (r) => `${r.description}`.slice(0, 80), notifyCode: 'bill.mb_entry.decided', numberKey: 'BILL_MB_ENTRY', prefix: 'MBE',
    beforeSubmit: (actor, r) => {
      const issues = eligibility(r); const blocks = issues.filter((x) => x.severity === 'BLOCK'); if (blocks.length) fail(blocks.map((x) => ({ field: x.code, message: x.message }))); if (r.qty_th <= 0) fail([{ field: 'qty', message: 'The measurement has no quantity' }]);
      db.prepare('UPDATE bill_mb_entries SET eligibility_json = ? WHERE id = ?').run(JSON.stringify(issues), r.id);
      const over = issues.find((x) => x.code === 'OVER_LIMIT'); if (over) { const boq = boqOf(r.boq_line_id); const c = cumulative(r, boq); protocolOf(db).enforce(actor, 'CP-BILL-01', { entity: 'bill_mb_entries', entityId: String(r.id), amount: d3(c.total - c.limit), valueAtRisk: d3(r.qty_th), ref: r.doc_no, project: pcode(r.org_project_id), over: d3(c.total - c.limit), message: over.message }); }
    },
    onApproved: (actor, r) => {
      if (r.client_check_required === 1 && r.check_status === 'NOT_CHECKED') throw unprocessable('The check measurement of the client or the consultant is not recorded: record it before the measurement is certified.');
      const book = r.mb_book; const per = Number(param(r.company_id, 'bill.mb.lines_per_page') ?? 20); const line = (db.prepare('SELECT COALESCE(MAX(mb_line), 0) AS m FROM bill_mb_entries WHERE company_id = ? AND org_project_id = ? AND mb_book = ? AND deleted_at IS NULL').get(r.company_id, r.org_project_id, book).m) + 1; const page = Math.ceil(line / per);
      const cert = r.checked_qty_th ?? r.qty_th; const on = today();
      db.prepare('UPDATE bill_mb_entries SET certified_qty_th = ?, certified_on = ?, bill_period = ?, mb_line = ?, mb_page = ? WHERE id = ?').run(cert, on, on.slice(0, 7), line, page, r.id);
      const f = db.prepare('SELECT * FROM bill_mb_entries WHERE id = ?').get(r.id); evt('bill.mb.certified', actor, r.company_id, 'bill_mb_entries', r.id, certData(f), r.org_project_id);
    } });
  const certData = (r) => { const b = boqOf(r.boq_line_id); return { mbId: r.id, docNo: r.doc_no, projectId: r.org_project_id, boqLineId: r.boq_line_id, boqCode: b?.item_code, description: r.description, locationId: r.location_id, waId: r.wa_id, activityId: r.activity_id, irId: r.ir_id, uom: r.uom, measuredQty: d3(r.qty_th), certifiedQty: d3(r.certified_qty_th), checkedQty: d3(r.checked_qty_th), checkStatus: r.check_status, measuredBy: r.measured_by, measuredOn: r.measured_on, certifiedOn: r.certified_on, period: r.bill_period, book: r.mb_book, page: r.mb_page, line: r.mb_line }; };
  const locName = (id) => (id ? db.prepare('SELECT name FROM proj_locations WHERE id = ?').get(id)?.name ?? null : null);
  const view = (actor, r, detail = false) => {
    const b = boqOf(r.boq_line_id); const c0 = flow.can(actor, r); const w = { pid: r.org_project_id, sid: r.org_site_id };
    const o = { id: r.id, docNo: r.doc_no, projectId: r.org_project_id, project: pcode(r.org_project_id), boqLineId: r.boq_line_id, item: b?.item_code, itemDescription: b?.description, locationId: r.location_id, location: locName(r.location_id), waId: r.wa_id, activityId: r.activity_id, irId: r.ir_id, dprWorkId: r.dpr_work_id, drawingId: r.drawing_id, drawingRef: r.drawing_ref, description: r.description, template: r.template, templateLabel: TEMPLATE_LABEL[r.template], nos: d3(r.nos_th), length: d3(r.length_th), breadth: d3(r.breadth_th), depth: d3(r.depth_th), deduction: d3(r.deduction_th), qty: d3(r.qty_th), uom: r.uom ?? b?.uom, measuredBy: r.measured_by, measuredOn: r.measured_on,
      clientCheckRequired: r.client_check_required === 1, checkStatus: r.check_status, checkLabel: CHECK_STATUS[r.check_status], checkedQty: d3(r.checked_qty_th), checkPct: r.check_pct_bp / 100, checkDiff: d3(r.check_diff_th), checkerName: r.checker_name, checkerOrg: r.checker_org, checkedOn: r.checked_on, certifiedQty: d3(r.certified_qty_th), certifiedOn: r.certified_on, period: r.bill_period, book: r.mb_book, page: r.mb_page, line: r.mb_line, billRef: r.bill_ref, status: r.status, statusLabel: STATUS[r.status], version: r.version, requestedBy: r.requested_by,
      ...((cp) => ({ deductions: JSON.parse(cp?.deductions_json || '[]').map((l) => ({ description: l.description, nos: l.nos ?? null, length: l.length ?? null, breadth: l.breadth ?? null, depth: l.depth ?? null, qty: d3(l.qtyTh) })), geo: cp?.geo_lat_e6 == null ? null : { lat: cp.geo_lat_e6 / 1e6, lng: cp.geo_lng_e6 / 1e6, accuracyM: cp.geo_accuracy_m } }))(capOf(r.id)),
      can: { ...c0, check: r.status === 'SUBMITTED' && r.measured_by !== actor.user && may(actor, 'bill.mb_entry.check', w.pid, w.sid) } };
    if (detail) Object.assign(o, flow.approveInfo(actor, r), { signatureRef: r.signature_ref, checkNote: r.check_note, cancelReason: r.cancel_reason, issues: ['DRAFT', 'RETURNED'].includes(r.status) ? eligibility(r, b) : JSON.parse(r.eligibility_json || '[]'), cumulative: (() => { const c = cumulative(r, b); return { limit: d3(c.limit), others: d3(c.other), total: d3(c.total) }; })() });
    return o;
  };
  /** PACK-18: the capture row of an entry (deduction lines, position) and its writing; the keys are split off the entry's columns. */
  const CAP = ['deductions_json', 'geo_lat_e6', 'geo_lng_e6', 'geo_accuracy_m'];
  const capOf = (id) => db.prepare('SELECT * FROM bill_mb_capture WHERE mb_entry_id = ? AND deleted_at IS NULL').get(id);
  const split = (c) => { const cap = {}; for (const k of CAP) if (k in c) { cap[k] = c[k]; delete c[k]; } return cap; };
  const saveCap = (actor, entry, cap) => {
    if (!Object.keys(cap).length) return; const prev = capOf(entry.id);
    if (prev) { const k = Object.keys(cap); db.prepare(`UPDATE bill_mb_capture SET ${k.map((x) => `${x} = ?`).join(', ')}, updated_by = ?, updated_at = ?, version = version + 1 WHERE id = ?`).run(...Object.values(cap), actor.user, nowIso(), prev.id); return; }
    const k = Object.keys(cap); db.prepare(`INSERT INTO bill_mb_capture (company_id, mb_entry_id, project_id, site_id, ${k.join(', ')}, created_by, source_type) VALUES (?, ?, ?, ?, ${k.map(() => '?').join(', ')}, ?, 'pack18')`).run(entry.company_id, entry.id, entry.org_project_id, entry.org_site_id ?? null, ...Object.values(cap), actor.user);
  };
  /** PACK-18: deduction lines and the position are taken only where the company has turned them on (ff.bill.pack18). */
  const pack18 = (actor, b) => { if ((b.deductions != null || b.geo != null) && !isEnabled(db, 'ff.bill.pack18', { companyId: actor.companyId })) fail([{ field: b.deductions != null ? 'deductions' : 'geo', message: 'Deduction lines and the position are not turned on for this company' }]); };
  /** PACK-18: each deduction line measured with the factors of the entry's template (a missing number of pieces is one); thousandths. */
  const dedLines = (template, lines) => lines.map((l, i) => {
    const th = (x) => (x == null ? null : q3(x)); const f = FACTORS[template];
    if (template === 'QTY') { if (l.qty == null) fail([{ field: `deductions.${i}.qty`, message: 'Give the quantity of this deduction' }]); return { description: l.description, qtyTh: th(l.qty) }; }
    const v = { nosTh: f.includes('nos') ? th(l.nos ?? 1) : null, lengthTh: f.includes('length') ? th(l.length) : null, breadthTh: f.includes('breadth') ? th(l.breadth) : null, depthTh: f.includes('depth') ? th(l.depth) : null };
    for (const [k, x] of Object.entries(v)) if (f.includes(k.replace('Th', '')) && x == null) fail([{ field: `deductions.${i}.${k.replace('Th', '')}`, message: 'Give every dimension of this deduction' }]);
    return { description: l.description, nos: d3(v.nosTh), length: d3(v.lengthTh), breadth: d3(v.breadthTh), depth: d3(v.depthTh), qtyTh: mbQty({ template, ...v }).grossTh };
  });
  /** The columns and the quantity of an entry from its inputs (server side, always). */
  function cols(b, r = {}) {
    const get = (k, rk, conv = q3) => (k in b ? conv(b[k]) : r[rk]); const template = b.template ?? r.template ?? 'VOLUME';
    const nosTh = get('nos', 'nos_th'); const lengthTh = get('length', 'length_th'); const breadthTh = get('breadth', 'breadth_th'); const depthTh = get('depth', 'depth_th'); const stored = JSON.parse(r.deductions_json || '[]'); const raw = Array.isArray(b.deductions) ? b.deductions : (b.deductions === null ? [] : stored.length ? stored.map((l) => ({ ...l, qty: l.qtyTh != null && template === 'QTY' ? l.qtyTh / 1000 : l.qty })) : null); const lines = raw ? dedLines(template, raw) : null; const lineSum = lines ? lines.reduce((n, l) => n + l.qtyTh, 0) : null;
    if (lines && lines.length && Array.isArray(b.deductions) && 'deduction' in b && q3(b.deduction) !== 0 && q3(b.deduction) !== lineSum) fail([{ field: 'deduction', message: `The deduction is the sum of its lines: ${d3(lineSum)}` }]);
    const dedTh = lines && lines.length ? lineSum : 'deduction' in b ? q3(b.deduction) : (r.deduction_th ?? 0); const qtyIn = 'qty' in b ? q3(b.qty) : (template === 'QTY' ? r.qty_th : null);
    const t = mbQty({ template, nosTh, lengthTh, breadthTh, depthTh, deductionTh: dedTh, qtyTh: qtyIn }); if (t.negative) fail([{ field: 'deduction', message: 'The deduction is more than the measured quantity' }]);
    const keep = (k) => FACTORS[template].includes(k);
    return { boq_line_id: b.boqLineId ?? r.boq_line_id, location_id: 'locationId' in b ? b.locationId : r.location_id, wa_id: 'waId' in b ? b.waId : r.wa_id, activity_id: 'activityId' in b ? b.activityId : r.activity_id, ir_id: 'irId' in b ? b.irId : r.ir_id, dpr_work_id: 'dprWorkId' in b ? b.dprWorkId : r.dpr_work_id, drawing_id: 'drawingId' in b ? b.drawingId : r.drawing_id, drawing_ref: 'drawingRef' in b ? b.drawingRef : r.drawing_ref, description: b.description ?? r.description, template,
      nos_th: keep('nos') ? nosTh : null, length_th: keep('length') ? lengthTh : null, breadth_th: keep('breadth') ? breadthTh : null, depth_th: keep('depth') ? depthTh : null, deduction_th: dedTh, qty_th: t.netTh, uom: 'uom' in b ? b.uom : r.uom, measured_on: b.measuredOn ?? r.measured_on,
      ...(lines ? { deductions_json: JSON.stringify(lines) } : {}), ...('geo' in b ? { geo_lat_e6: b.geo ? Math.round(b.geo.lat * 1e6) : null, geo_lng_e6: b.geo ? Math.round(b.geo.lng * 1e6) : null, geo_accuracy_m: b.geo?.accuracyM ?? null } : {}) };
  }
  const links = (actor, pj, c) => {
    const boq = boqOf(c.boq_line_id); if (!boq || boq.pj !== pj) fail([{ field: 'boqLineId', message: 'Not an item of the BOQ of this project' }]);
    if (c.location_id && !db.prepare('SELECT 1 FROM proj_locations WHERE id = ? AND company_id = ? AND project_id = ? AND deleted_at IS NULL').get(rid(c.location_id), actor.companyId, pj)) fail([{ field: 'locationId', message: 'Not a location of this project' }]);
    if (c.wa_id && !db.prepare('SELECT 1 FROM site_work_authorisations WHERE id = ? AND company_id = ? AND deleted_at IS NULL').get(rid(c.wa_id), actor.companyId)) fail([{ field: 'waId', message: 'Not a work authorisation of this company' }]);
    if (c.ir_id && !db.prepare('SELECT 1 FROM qa_inspection_requests WHERE id = ? AND company_id = ? AND deleted_at IS NULL').get(rid(c.ir_id), actor.companyId)) fail([{ field: 'irId', message: 'Not an inspection request of this company' }]);
    if (c.drawing_id && !db.prepare('SELECT 1 FROM engg_drawings WHERE id = ? AND company_id = ? AND org_project_id = ? AND deleted_at IS NULL').get(rid(c.drawing_id), actor.companyId, pj)) fail([{ field: 'drawingId', message: 'Not a drawing of this project' }]);
    if (c.dpr_work_id && !db.prepare("SELECT 1 FROM site_dpr_work w JOIN site_dprs d ON d.id = w.dpr_id WHERE w.id = ? AND w.company_id = ? AND d.org_project_id = ? AND d.status = 'APPROVED'").get(rid(c.dpr_work_id), actor.companyId, pj)) fail([{ field: 'dprWorkId', message: 'Not an approved daily report quantity of this project' }]);
    return boq;
  };
  const mbs = {
    ...flow,
    list(actor, query) { return runList(db, mbList, parseListRequest(mbList, query), { select: 'x.*', scopeSql: scopeOf(actor, 'bill.mb_entry.view'), params: { c: actor.companyId }, tieBreaker: 'x.id', map: (r) => view(actor, r) }); },
    /** The export of the Measurement Book list (P614): the list's own filters, search and sort, and only the entries of projects where the person may both see and export them. */
    exportSource(actor, req) {
      if (!flags.isOn(actor, 'ff.bill.p2201')) throw notFound('The measurement book is not enabled for your company yet.');
      return registerExport(db, mbList, req, 'bill.mb_entry.export', { select: 'x.*', scopeSql: `(${scopeOf(actor, 'bill.mb_entry.view')}) AND (${scopeOf(actor, 'bill.mb_entry.export')})`, params: { c: actor.companyId }, tieBreaker: 'x.id', map: (r) => view(actor, r) });
    },
    /** The projects whose abstract the person may read (P615): the abstract needs only the view permission, not the right to record. */
    abstractProjects(actor) { gate(actor, 'bill.mb_entry.view', 'see the abstract'); return db.prepare("SELECT id, code, name FROM org_projects WHERE company_id = ? AND deleted_at IS NULL AND status = 'ACTIVE' ORDER BY code").all(actor.companyId).filter((p) => may(actor, 'bill.mb_entry.view', p.id)); },
    get: (actor, id) => view(actor, flow.row(actor, id), true),
    options(actor) {
      gate(actor, 'bill.mb_entry.create', 'record measurements'); const pjs = db.prepare("SELECT id, code, name FROM org_projects WHERE company_id = ? AND deleted_at IS NULL AND status = 'ACTIVE' ORDER BY code").all(actor.companyId).filter((p) => may(actor, 'bill.mb_entry.create', p.id));
      return { projects: pjs, templates: Object.entries(TEMPLATE_LABEL).map(([id, label]) => ({ id, label })), clientCheckDefault: param(actor.companyId, 'bill.mb.client_check_required') === true,
        items: db.prepare("SELECT l.id, l.item_code AS code, l.description, l.uom, l.qty, v.org_project_id AS projectId, v.status AS versionStatus FROM proj_boq_lines l JOIN proj_boq_versions v ON v.id = l.version_id WHERE l.company_id = ? AND l.deleted_at IS NULL AND l.line_kind IN ('ITEM', 'SUBITEM') AND v.deleted_at IS NULL AND (v.status = 'APPROVED' OR v.vtype = 'REVISED') ORDER BY v.org_project_id, l.item_code, v.version_no DESC LIMIT 3000").all(actor.companyId).map((l) => ({ ...l, qty: d3(l.qty) })),
        locations: db.prepare("SELECT id, project_id AS projectId, code, name FROM proj_locations WHERE company_id = ? AND deleted_at IS NULL ORDER BY code LIMIT 2000").all(actor.companyId), workAuthorisations: db.prepare("SELECT id, wa_no AS waNo, activity_id AS activityId, location_id AS locationId, plan_date AS date FROM site_work_authorisations WHERE company_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT 500").all(actor.companyId),
        inspections: db.prepare("SELECT id, doc_no AS docNo, point_type AS pointType, result, wa_id AS waId, location_id AS locationId FROM qa_inspection_requests WHERE company_id = ? AND deleted_at IS NULL AND status <> 'CANCELLED' ORDER BY id DESC LIMIT 500").all(actor.companyId), drawings: db.prepare("SELECT id, org_project_id AS projectId, drawing_no AS drawingNo, title FROM engg_drawings WHERE company_id = ? AND deleted_at IS NULL ORDER BY drawing_no LIMIT 1000").all(actor.companyId) };
    },
    /** FR-02: the quantities of the approved daily reports not yet measured; nothing is created or certified from them. */
    suggestions(actor, q) {
      gate(actor, 'bill.mb_entry.create', 'record measurements'); const pj = projectOk(actor, q.projectId, 'bill.mb_entry.create');
      return db.prepare(`SELECT w.id, d.doc_no AS dprNo, d.dpr_date AS date, w.qty, w.uom, w.wa_id AS waId, wa.wa_no AS waNo, w.activity_id AS activityId, a.name AS activity, w.location_id AS locationId, l.name AS location FROM site_dpr_work w JOIN site_dprs d ON d.id = w.dpr_id JOIN plan_activities a ON a.id = w.activity_id LEFT JOIN site_work_authorisations wa ON wa.id = w.wa_id LEFT JOIN proj_locations l ON l.id = w.location_id WHERE w.company_id = ? AND d.org_project_id = ? AND d.status = 'APPROVED' AND w.deleted_at IS NULL AND d.deleted_at IS NULL ${q.activityId ? 'AND w.activity_id = ?' : ''} AND NOT EXISTS (SELECT 1 FROM bill_mb_entries e WHERE e.dpr_work_id = w.id AND e.deleted_at IS NULL AND e.status <> 'CANCELLED') ORDER BY d.dpr_date DESC, w.id DESC LIMIT 100`).all(...[actor.companyId, pj.id, ...(q.activityId ? [rid(q.activityId)] : [])]).map((x) => ({ ...x, qty: d3(x.qty) }));
    },
    /** What the quantity would be and what the checks say, before anything is saved (the mobile form). */
    preview(actor, b) {
      const pj = projectOk(actor, b.projectId, 'bill.mb_entry.create'); pack18(actor, b); const c = cols(b); const capP = split(c); const boq = links(actor, pj.id, c); const probe = { id: 0, company_id: actor.companyId, org_project_id: pj.id, ...c }; const cum = cumulative(probe, boq);
      return { qty: d3(c.qty_th), deduction: d3(c.deduction_th), ...(capP.deductions_json ? { deductions: JSON.parse(capP.deductions_json).map((l) => ({ ...l, qty: d3(l.qtyTh) })) } : {}), uom: c.uom ?? boq.uom, issues: eligibility(probe, boq), cumulative: { limit: d3(cum.limit), others: d3(cum.other), total: d3(cum.total) } };
    },
    create(actor, b) {
      const pj = projectOk(actor, b.projectId, 'bill.mb_entry.create'); pack18(actor, b);
      // part 30.01 (D-777): the monthly lock of the project (27.07) reaches the measurement book too
      assertProjectPeriodOpen(db, { companyId: actor.companyId, projectId: pj.id, date: b.measuredOn ?? todayIST(), what: 'measurement' });
      const c = cols(b); const boq = links(actor, pj.id, c); if (b.value != null && q3(b.value) !== c.qty_th) fail([{ field: 'value', message: `The quantity is worked out by the server: ${d3(c.qty_th)}` }]);
      const cc = b.clientCheckRequired ?? (param(actor.companyId, 'bill.mb.client_check_required') === true);
      const cap = split(c);
      return transaction(db, () => { const no = flow.next(actor); const k = Object.keys(c); const id = Number(db.prepare(`INSERT INTO bill_mb_entries (company_id, doc_no, org_project_id, org_site_id, ${k.join(', ')}, measured_by, client_check_required, created_by, source_type) VALUES (?, ?, ?, ?, ${k.map(() => '?').join(', ')}, ?, ?, ?, ?)`).run(actor.companyId, no, pj.id, b.siteId ?? null, ...Object.values(c).map((v) => (v === undefined ? null : v)), actor.user, cc ? 1 : 0, actor.user, b.dprWorkId ? 'dpr' : 'manual').lastInsertRowid);
        if (!c.uom && boq.uom) db.prepare('UPDATE bill_mb_entries SET uom = ? WHERE id = ?').run(boq.uom, id); saveCap(actor, { id, company_id: actor.companyId, org_project_id: pj.id, org_site_id: b.siteId ?? null }, cap); audit(actor, 'bill_mb_entries', id, 'create', actor.companyId); return mbs.get(actor, id); });
    },
    update(actor, id, b) {
      const r = flow.row(actor, id, 'bill.mb_entry.edit'); if (!flow.EDITABLE.includes(r.status)) throw conflict('A certified measurement is locked: change it by an amendment.'); if (b.rowVersion && b.rowVersion !== r.version) throw conflict('Someone changed this; reload it.'); if (r.measured_by !== actor.user && !may(actor, 'bill.mb_entry.approve', r.org_project_id, r.org_site_id)) throw conflict('Only the person who measured changes the entry.');
      pack18(actor, b); const c = cols(b, { ...r, deductions_json: capOf(r.id)?.deductions_json ?? '[]' }); const cap = split(c); links(actor, r.org_project_id, c); assertProjectPeriodOpen(db, { companyId: r.company_id, projectId: r.org_project_id, date: c.measured_on ?? r.measured_on ?? todayIST(), what: 'measurement' }); const k = Object.keys(c); db.prepare(`UPDATE bill_mb_entries SET ${k.map((x) => `${x} = ?`).join(', ')}, client_check_required = ?, updated_by = ?, updated_at = ?, version = version + 1 WHERE id = ?`).run(...Object.values(c).map((v) => (v === undefined ? null : v)), b.clientCheckRequired == null ? r.client_check_required : b.clientCheckRequired ? 1 : 0, actor.user, nowIso(), r.id); saveCap(actor, r, cap); audit(actor, 'bill_mb_entries', r.id, 'update', r.company_id); return mbs.get(actor, r.id);
    },
    remove: (actor, id) => flow.remove(actor, id), submit(actor, id) { const r0 = db.prepare('SELECT company_id, org_project_id, measured_on FROM bill_mb_entries WHERE id = ? AND company_id = ? AND deleted_at IS NULL').get(Number(id), actor.companyId); if (r0) assertProjectPeriodOpen(db, { companyId: r0.company_id, projectId: r0.org_project_id, date: r0.measured_on ?? todayIST(), what: 'measurement' }); flow.submit(actor, id); return mbs.get(actor, id); }, withdraw: (actor, id, b) => { flow.withdraw(actor, id, b); return mbs.get(actor, id); }, cancel: (actor, id, b) => { flow.cancel(actor, id, b); return mbs.get(actor, id); }, history: (actor, id) => flow.history(actor, id),
    amend(actor, id) { flow.row(actor, id, 'bill.mb_entry.amend'); throw unprocessable('A certified measurement is locked. Measure the difference as a new entry (a negative correction is a deduction in a new entry), or ask for the entry to be cancelled before certification.'); },
    /** FR-04: the check measurement by the QS lead, the consultant or the client: the quantity they found, the percentage of the measurement they checked, the signature; differences are recorded and the certified quantity follows the checked one. */
    check(actor, id, b) {
      const r = flow.row(actor, id, 'bill.mb_entry.check'); if (r.status !== 'SUBMITTED') throw unprocessable('Only a measurement waiting for approval is checked.'); if (r.measured_by === actor.user) throw conflict('The person who measured does not check the measurement.');
      const diff = r.qty_th - q3(b.checkedQty); return transaction(db, () => { db.prepare('UPDATE bill_mb_entries SET check_status = ?, checked_qty_th = ?, check_pct_bp = ?, check_diff_th = ?, checked_by = ?, checker_name = ?, checker_org = ?, checked_on = ?, signature_ref = ?, check_note = ?, updated_by = ?, updated_at = ?, version = version + 1 WHERE id = ?').run(diff === 0 ? 'CHECKED' : 'DIFFERENCE', q3(b.checkedQty), Math.round(b.checkPct * 100), diff, actor.user, b.checkerName, b.checkerOrg ?? null, b.checkedOn, b.signatureRef ?? null, b.note ?? null, actor.user, nowIso(), r.id);
        audit(actor, 'bill_mb_entries', r.id, 'check', r.company_id, { newValues: { checked: b.checkedQty, measured: d3(r.qty_th), difference: d3(diff) } }); evt('bill.mb.checked', actor, r.company_id, 'bill_mb_entries', r.id, { mbId: r.id, docNo: r.doc_no, projectId: r.org_project_id, measuredQty: d3(r.qty_th), checkedQty: b.checkedQty, difference: d3(diff), checkedBy: b.checkerName, checkPct: b.checkPct }, r.org_project_id);
        if (diff !== 0) notify(r.company_id, 'bill.mb.alert', ['role:QS', 'role:PM'], r.doc_no, 'check measurement differs', `${r.doc_no}: measured ${d3(r.qty_th)}, checked ${b.checkedQty} by ${b.checkerName}; the certified quantity follows the checked one.`, `/bill/mb-entries?id=${r.id}`, `${r.id}.diff.${b.checkedQty}`, { projectId: r.org_project_id }); return mbs.get(actor, r.id); });
    },
    /** For billing (22.03): the certified quantity of an item up to a day. */
    certifiedQtyOf(companyId, { projectId, boqLineId, upTo = null }) { const b = boqOf(rid(boqLineId)); return d3(db.prepare(`SELECT COALESCE(SUM(certified_qty_th), 0) AS s FROM bill_mb_entries e JOIN proj_boq_lines l ON l.id = e.boq_line_id WHERE e.company_id = ? AND e.org_project_id = ? AND l.item_code = ? COLLATE NOCASE AND e.status = 'APPROVED' AND e.deleted_at IS NULL ${upTo ? 'AND e.certified_on <= ?' : ''}`).get(...[companyId, rid(projectId), b?.item_code ?? '', ...(upTo ? [upTo] : [])]).s); },
    /** For billing (22.03): the certified entries of a bill are marked with the bill, once, and are then final. */
    markBilled(companyId, { mbIds, billRef }) { return transaction(db, () => { let n = 0; for (const id of mbIds) { const r = db.prepare('SELECT * FROM bill_mb_entries WHERE id = ? AND company_id = ? AND deleted_at IS NULL').get(rid(id), companyId); if (!r) throw notFound(`Entry ${id} does not exist.`); if (r.status !== 'APPROVED') throw unprocessable(`${r.doc_no} is not certified.`); if (r.bill_ref && r.bill_ref !== billRef) throw conflict(`${r.doc_no} is in bill ${r.bill_ref} already.`); if (!r.bill_ref) { db.prepare('UPDATE bill_mb_entries SET bill_ref = ?, updated_at = ?, version = version + 1 WHERE id = ?').run(billRef, nowIso(), r.id); n += 1; } } return { marked: n }; }); },
    importRows(actor, { rows }) {
      gate(actor, 'bill.mb_entry.create', 'import measurements'); const out = []; for (const [i, x] of rows.entries()) { try { const pj = db.prepare('SELECT id FROM org_projects WHERE company_id = ? AND code = ? COLLATE NOCASE AND deleted_at IS NULL').get(actor.companyId, x.projectCode ?? ''); if (!pj) throw new Error('Project code not found'); const l = db.prepare("SELECT l.id FROM proj_boq_lines l JOIN proj_boq_versions v ON v.id = l.version_id WHERE v.org_project_id = ? AND l.item_code = ? COLLATE NOCASE AND l.deleted_at IS NULL AND l.line_kind IN ('ITEM', 'SUBITEM') ORDER BY v.version_no DESC LIMIT 1").get(pj.id, x.boqItemCode ?? ''); if (!l) throw new Error('BOQ item not found'); const loc = x.location ? db.prepare('SELECT id FROM proj_locations WHERE project_id = ? AND (code = ? COLLATE NOCASE OR name = ? COLLATE NOCASE) AND deleted_at IS NULL').get(pj.id, x.location, x.location) : null;
        const d = mbs.create(actor, { projectId: pj.id, boqLineId: l.id, locationId: loc?.id ?? null, description: x.description ?? 'Imported', template: x.template ?? 'VOLUME', nos: x.nos == null ? null : Number(x.nos), length: x.length == null ? null : Number(x.length), breadth: x.breadth == null ? null : Number(x.breadth), depth: x.depth == null ? null : Number(x.depth), deduction: Number(x.deduction ?? 0), qty: x.qty == null ? null : Number(x.qty), measuredOn: x.measuredOn ?? today(), waId: null, activityId: null, irId: null, dprWorkId: null, drawingId: null, drawingRef: null, uom: null, clientCheckRequired: null }); out.push({ row: i + 1, docNo: d.docNo }); } catch (e) { out.push({ row: i + 1, error: e.message }); } }
      return { created: out.filter((x) => x.docNo).length, rows: out };
    },
    exportCsv(actor) { gate(actor, 'bill.mb_entry.export', 'export measurements'); const l = mbs.list(actor, { page: 1, pageSize: 100 }); const headers = ['Entry', 'Project', 'BOQ item', 'Location', 'Description', 'Quantity', 'Checked', 'Certified', 'Measured on', 'Page', 'Approval']; const rows = l.data.map((x) => [x.docNo, x.project, x.item, x.location ?? '', x.description, x.qty, x.checkedQty ?? '', x.certifiedQty ?? '', x.measuredOn, x.page ?? '', x.statusLabel]); audit(actor, 'bill_mb_entries', 0, 'export', actor.companyId, { reason: `${rows.length} row(s)` }); return { contentType: 'text/csv; charset=utf-8', fileName: `measurement-book-${today()}.csv`, buffer: Buffer.from(`${String.fromCharCode(0xfeff)}${toCsv(headers, rows)}`, 'utf8') }; },
    print(actor, id) {
      const r = flow.row(actor, id, 'bill.mb_entry.print'); const v = mbs.get(actor, id); audit(actor, 'bill_mb_entries', r.id, 'print', r.company_id);
      const rows = [['Entry', `${v.docNo}${v.page ? ` (book ${v.book}, page ${v.page}, line ${v.line})` : ''}`], ['Project / item', `${v.project} / ${v.item} ${v.itemDescription}`], ['Location', v.location ?? '-'], ['Description', v.description], ['Formula', `${v.templateLabel}: ${[v.nos, v.length, v.breadth, v.depth].filter((x) => x != null).join(' x ')}${v.deduction ? ` less ${v.deduction}` : ''}`], ['Quantity measured', `${v.qty} ${v.uom ?? ''}`], ['Measured by', `${v.measuredBy} on ${v.measuredOn}`], ['Check', v.checkedQty == null ? 'Not checked' : `${v.checkedQty} by ${v.checkerName} (${v.checkPct}%), difference ${v.checkDiff}`], ['Certified', v.certifiedQty == null ? '-' : `${v.certifiedQty} on ${v.certifiedOn}`], ['Status', v.statusLabel]].map(([k, x]) => ({ k, v: String(x) }));
      return { buffer: toPdf({ columns: [{ key: 'k', label: 'Particular', type: 'text' }, { key: 'v', label: 'Value', type: 'text' }], rows, footer: [r.doc_no], title: `Measurement ${r.doc_no}` }), contentType: 'application/pdf', fileName: `${r.doc_no.replaceAll('/', '-')}.pdf`, rows: rows.length };
    },
    /** FR-06: the abstract of a bill period: by item, what was certified before, in the period and so far, against the BOQ. */
    abstract(actor, q) {
      gate(actor, 'bill.mb_entry.view', 'see the abstract'); const pj = projectOk(actor, q.projectId, 'bill.mb_entry.view'); const period = q.period ?? today().slice(0, 7); const start = `${period}-01`;
      const rows = db.prepare("SELECT l.item_code AS code, MIN(l.description) AS description, MIN(COALESCE(e.uom, l.uom)) AS uom, COALESCE(SUM(CASE WHEN e.certified_on < ? THEN e.certified_qty_th ELSE 0 END), 0) AS prev, COALESCE(SUM(CASE WHEN e.bill_period = ? THEN e.certified_qty_th ELSE 0 END), 0) AS cur, COALESCE(SUM(CASE WHEN e.bill_period <= ? THEN e.certified_qty_th ELSE 0 END), 0) AS cum, COUNT(CASE WHEN e.bill_period = ? THEN 1 END) AS entries FROM bill_mb_entries e JOIN proj_boq_lines l ON l.id = e.boq_line_id WHERE e.company_id = ? AND e.org_project_id = ? AND e.status = 'APPROVED' AND e.deleted_at IS NULL AND e.bill_period <= ? GROUP BY l.item_code COLLATE NOCASE ORDER BY l.item_code").all(start, period, period, period, actor.companyId, pj.id, period);
      const lim = (code) => cumulative({ id: 0, company_id: actor.companyId, org_project_id: pj.id, qty_th: 0 }, { item_code: code, qty: 0 }).limit;
      const out = rows.map((x) => { const limit = lim(x.code); return { code: x.code, description: x.description, uom: x.uom, boqQty: d3(limit), previous: d3(x.prev), current: d3(x.cur), cumulative: d3(x.cum), pct: limit ? Math.round((x.cum * 1000) / limit) / 10 : null, over: limit > 0 && x.cum > limit, entries: x.entries }; });
      return { projectId: pj.id, project: pcode(pj.id), period, rows: out, totals: { items: out.length, entries: out.reduce((n, x) => n + x.entries, 0), over: out.filter((x) => x.over).length } };
    },
    /** FR-06: the book in its traditional form: page by page, line by line. */
    bookPdf(actor, q) {
      gate(actor, 'bill.mb_entry.print', 'print the measurement book'); const pj = projectOk(actor, q.projectId, 'bill.mb_entry.print'); const book = q.book ?? 1; const rowsDb = db.prepare("SELECT * FROM bill_mb_entries WHERE company_id = ? AND org_project_id = ? AND mb_book = ? AND status = 'APPROVED' AND deleted_at IS NULL " + `${q.from ? 'AND certified_on >= ? ' : ''}${q.to ? 'AND certified_on <= ? ' : ''}` + 'ORDER BY mb_line').all(...[actor.companyId, pj.id, book, ...(q.from ? [q.from] : []), ...(q.to ? [q.to] : [])]);
      const rows = rowsDb.map((r) => { const v = view(actor, r); return { page: `${r.mb_page}/${r.mb_line}`, date: r.measured_on, item: `${v.item} ${v.itemDescription}`.slice(0, 60), location: v.location ?? '', description: r.description.slice(0, 80), dims: [v.nos, v.length, v.breadth, v.depth].filter((x) => x != null).join(' x ') + (v.deduction ? ` - ${v.deduction}` : ''), qty: v.qty, certified: v.certifiedQty, by: `${r.measured_by} / ${r.approved_by ?? ''}` }; });
      audit(actor, 'bill_mb_entries', 0, 'print_book', actor.companyId, { reason: `${pcode(pj.id)} book ${book}: ${rows.length} line(s)` });
      return { buffer: toPdf({ columns: [{ key: 'page', label: 'Page/line', type: 'text' }, { key: 'date', label: 'Date', type: 'text' }, { key: 'item', label: 'Item', type: 'text' }, { key: 'location', label: 'Location', type: 'text' }, { key: 'description', label: 'Description', type: 'text' }, { key: 'dims', label: 'No x L x B x D', type: 'text' }, { key: 'qty', label: 'Measured', type: 'number' }, { key: 'certified', label: 'Certified', type: 'number' }, { key: 'by', label: 'Measured / certified by', type: 'text' }], rows, footer: [`${pcode(pj.id)} measurement book ${book}`], title: `Measurement Book ${book}: ${pcode(pj.id)}` }), contentType: 'application/pdf', fileName: `mb-${pcode(pj.id)}-book-${book}.pdf`, rows: rows.length };
    },
  };
  return { mb: mbs };
}
