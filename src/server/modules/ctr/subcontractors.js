import { transaction } from '../../platform/db/index.js';
import { conflict, forbidden, notFound, unprocessable } from '../../platform/http/errors.js';
import { defineList, parseListRequest, runList } from '../../platform/list/index.js';
import { parameterRegistry } from '../../platform/parameters/index.js';
import { toCsv } from '../../platform/security/csv.js';
import { todayIST } from '../../../shared/dates.js';
import { nowIso, rid } from '../proc/base.js';
import { qaHelpers } from '../qa/common.js';
import { registerExport } from '../rmc/register-export.js';
import { STATUS, createFlow } from '../qa/flow.js';
import { SUB_ITEMS } from './validators.js';

// The subcontractor workspace (part 21.04): the monthly compliance checklist of each subcontractor on each project (compiled by the subcontractor coordinator, verified by a second person), the payment hold that follows from missing mandatory items past the due date (BR-01) and
// is lifted only by an approved waiver, the committed manpower against the daily labour strength of the daily progress reports, the financial summary of the work orders and the period rating that feeds the vendor scorecard (15.08).
for (const [key, type, def, description, min, max] of [
  ['ctr.sub.mandatory_items', 'string', 'CLRA,PF,ESI,WAGE_REG,WC_INSURANCE,BOCW', 'Compliance items that must be in order for a subcontractor to be paid (part 21.04 FR-02), separated by commas; GST_RETURN may be added.', null, null],
  ['ctr.sub.due_days', 'integer', 10, 'Days after the end of the month by which its compliance must be complete.', 0, 90],
  ['ctr.sub.hold_enabled', 'boolean', true, 'Whether missing mandatory compliance past the due date holds the payments of the subcontractor.', null, null],
  ['ctr.sub.shortfall_pct', 'integer', 20, 'A daily labour strength below the committed strength by more than this percent is a shortfall and is told.', 1, 100],
  ['ctr.sub.rating_weights', 'string', '40,25,20,15', 'Weights in percent of the progress, quality, safety and compliance scores in the period rating (sum 100).', null, null]]) {
  if (!parameterRegistry.get(key)) parameterRegistry.define({ key, dataType: type, default: def, scopes: ['system', 'company'], description, ...(min == null ? {} : { min, max }) });
}
/** Other reasons that hold a subcontractor's payments on a project, given by other modules (part 24.03: contract labour wage sheets held for variances):
 *  each is (db, companyId, subcontractorId, projectId) → [{ period, message, ... }]. */
export const subHoldSources = [];
export const ITEM_LABEL = { CLRA: 'CLRA licence', PF: 'PF challan and ECR', ESI: 'ESI challan', WAGE_REG: 'Wage register proof', WC_INSURANCE: 'Workmen compensation insurance', GST_RETURN: 'GST returns filed', BOCW: 'BOCW registration' };
export const COMP_STATE = { OPEN: 'To be compiled', SUBMITTED: 'Waiting for verification', VERIFIED: 'Verified', RETURNED: 'Returned for correction' };
const band = (t) => (t >= 85 ? 'A' : t >= 70 ? 'B' : t >= 55 ? 'C' : 'D');
const rs = (p) => (p == null ? null : Math.round(p) / 100); const lastDay = (p) => { const [y, m] = p.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10); const dayDiff = (a, b) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);
const prevPeriod = (iso) => { const d = new Date(Date.parse(`${iso.slice(0, 7)}-01T00:00:00Z`)); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); };
/** The weights of the rating from the parameter; four whole numbers adding up to 100, else the default. */
export const weightsOf = (s) => { const w = String(s ?? '').split(',').map((x) => Number(x.trim())); return w.length === 4 && w.every((x) => Number.isInteger(x) && x >= 0) && w.reduce((a, b) => a + b, 0) === 100 ? w : [40, 25, 20, 15]; };
/** T-01: the items of a month that stop payment: mandatory and not in order. */
export const missingOf = (items, mandatory) => items.filter((i) => mandatory.includes(i.code) && i.status !== 'OK' && i.status !== 'NA').map((i) => i.code);

export const compList = defineList({ code: 'ctr.sub_compliance', label: 'Monthly compliance', permission: 'ctr.sub_compliance.view', from: 'ctr_sub_compliance x JOIN org_projects p ON p.id = x.org_project_id JOIN mdm_partners s ON s.id = x.subcontractor_id', where: 'x.deleted_at IS NULL', searchable: ['x.doc_no', 's.legal_name', 'p.code', 'x.period'], defaultSort: 'period',
  columns: { docNo: { sql: 'x.doc_no', type: 'text', label: 'Record' }, period: { sql: 'x.period', type: 'text', label: 'Month' }, project: { sql: 'p.code', type: 'text', label: 'Project' }, subcontractor: { sql: 's.legal_name', type: 'text', label: 'Subcontractor' }, dueDate: { sql: 'x.due_date', type: 'date', label: 'Due' }, missing: { sql: 'x.missing_mandatory', type: 'number', label: 'Mandatory missing' }, state: { sql: 'x.comp_state', type: 'enum', label: 'State', options: Object.entries(COMP_STATE) } } });

export function createSubcontractorService({ db, base, flags, workOrders }) {
  const { audit, fail, may, param, notify, number } = base; void flags; void workOrders; const { evt, gate, scopeOf, pcode, projectOk } = qaHelpers({ db, base }); const today = () => todayIST(); const partner = (id) => db.prepare('SELECT legal_name FROM mdm_partners WHERE id = ?').get(id)?.legal_name ?? null;
  const mandatoryOf = (cid) => String(param(cid, 'ctr.sub.mandatory_items') ?? '').split(',').map((x) => x.trim()).filter((x) => SUB_ITEMS.includes(x));
  const itemsOf = (r) => JSON.parse(r.items_json || '[]');
  /** Items for a new month: the CLRA licence from the labour compliance register (07.08) when it covers the month, the rest to be compiled. */
  function freshItems(cid, subId, period) {
    const lic = db.prepare('SELECT * FROM lab_contractor_compliance WHERE company_id = ? AND contractor_id = ? AND deleted_at IS NULL').get(cid, subId);
    return SUB_ITEMS.map((code) => (code === 'CLRA' && lic?.licence_valid_until && lic.licence_valid_until >= lastDay(period) ? { code, status: 'OK', ref: lic.clra_licence_no ?? null, validUntil: lic.licence_valid_until, note: 'From the labour compliance register' } : { code, status: 'MISSING', ref: null, validUntil: null, note: null }));
  }
  const calc = (cid, items) => { const m = mandatoryOf(cid); const need = items.filter((i) => m.includes(i.code)); const ok = need.filter((i) => i.status === 'OK' || i.status === 'NA').length; return { missing: missingOf(items, m).length, scoreBp: need.length ? Math.round((ok * 10000) / need.length) : 10000 }; };
  const waiverOf = (cid, compId, t = today()) => db.prepare("SELECT * FROM ctr_sub_waivers WHERE company_id = ? AND compliance_id = ? AND status = 'APPROVED' AND valid_until >= ? AND deleted_at IS NULL ORDER BY id DESC").all(cid, compId, t);
  /** BR-01: a month that is past its due date with a mandatory item missing, or that was returned, holds payment unless an approved waiver covers every missing item. */
  function holdReasons(cid, subId, projectId, t = today()) {
    const reasons = []; for (const r of db.prepare("SELECT * FROM ctr_sub_compliance WHERE company_id = ? AND subcontractor_id = ? AND org_project_id = ? AND due_date < ? AND deleted_at IS NULL ORDER BY period").all(cid, subId, projectId, t)) {
      const miss = missingOf(itemsOf(r), mandatoryOf(cid)); const bad = miss.length > 0 || r.comp_state === 'RETURNED'; if (!bad) continue; const waived = new Set(waiverOf(cid, r.id, t).flatMap((w) => JSON.parse(w.items_json))); if (miss.length > 0 && miss.every((c) => waived.has(c))) continue;
      reasons.push({ period: r.period, complianceId: r.id, docNo: r.doc_no, missing: miss.filter((c) => !waived.has(c)), returned: r.comp_state === 'RETURNED', daysLate: dayDiff(t, r.due_date), message: miss.length ? `${r.period}: ${miss.filter((c) => !waived.has(c)).map((c) => ITEM_LABEL[c]).join(', ')} missing, due ${r.due_date}` : `${r.period}: returned for correction, due ${r.due_date}` });
    }
    for (const src of subHoldSources) { try { reasons.push(...(src(db, cid, subId, projectId) ?? [])); } catch { /* a source that fails holds nothing */ } }
    return reasons;
  }
  /** Sets the hold of a subcontractor on a project from the compliance and tells the others once when it changes (23.03, 23.04). */
  function recomputeHold(cid, subId, projectId, actor = { user: 'system' }) {
    const enabled = param(cid, 'ctr.sub.hold_enabled') !== false; const reasons = enabled ? holdReasons(cid, subId, projectId) : []; const hold = reasons.length > 0 ? 1 : 0; const cur = db.prepare('SELECT * FROM ctr_sub_holds WHERE company_id = ? AND subcontractor_id = ? AND org_project_id = ? AND deleted_at IS NULL').get(cid, subId, projectId);
    if (cur && cur.hold === hold && cur.reasons_json === JSON.stringify(reasons)) return { hold: hold === 1, reasons, changed: false };
    if (!cur && hold === 0) return { hold: false, reasons, changed: false };
    if (cur) db.prepare('UPDATE ctr_sub_holds SET hold = ?, reasons_json = ?, since = ?, updated_by = ?, updated_at = ?, version = version + 1 WHERE id = ?').run(hold, JSON.stringify(reasons), hold && !cur.hold ? today() : hold ? cur.since : null, actor.user, nowIso(), cur.id);
    else db.prepare('INSERT INTO ctr_sub_holds (company_id, subcontractor_id, org_project_id, hold, reasons_json, since, created_by, source_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(cid, subId, projectId, hold, JSON.stringify(reasons), today(), actor.user, 'rule');
    const changedState = !cur || cur.hold !== hold;
    if (changedState) { evt('ctr.sub.hold_changed', actor, cid, 'ctr_sub_holds', 0, { subcontractorId: subId, subcontractor: partner(subId), projectId, hold: hold === 1, reasons: reasons.map((x) => x.message) }, projectId);
      notify(cid, 'ctr.sub.alert', ['role:COMMGR', 'role:ACCMGR', 'role:SUBCO'], partner(subId), hold ? 'payment on hold' : 'payment hold lifted', hold ? `Payments to ${partner(subId)} on ${pcode(projectId)} are on hold: ${reasons.map((x) => x.message).join('; ')}.` : `The payment hold on ${partner(subId)} (${pcode(projectId)}) is lifted.`, `/ctr/subcontractors?subcontractorId=${subId}&projectId=${projectId}`, `hold.${subId}.${projectId}.${hold}.${today()}`, { projectId }); }
    return { hold: hold === 1, reasons, changed: changedState };
  }
  const cView = (actor, r, detail = false) => {
    const t = today(); const items = itemsOf(r); const mand = mandatoryOf(r.company_id); const w = { pid: r.org_project_id, sid: r.org_site_id };
    const o = { id: r.id, docNo: r.doc_no, subcontractorId: r.subcontractor_id, subcontractor: partner(r.subcontractor_id), projectId: r.org_project_id, project: pcode(r.org_project_id), period: r.period, dueDate: r.due_date, state: r.comp_state, stateLabel: COMP_STATE[r.comp_state], missing: r.missing_mandatory, scorePct: r.score_bp / 100, overdue: r.due_date < t && (r.missing_mandatory > 0 || r.comp_state === 'RETURNED'), compiledBy: r.compiled_by, verifiedBy: r.verified_by, verifiedAt: r.verified_at, verifyNote: r.verify_note, version: r.version,
      can: { compile: ['OPEN', 'RETURNED'].includes(r.comp_state) && may(actor, 'ctr.sub_compliance.compile', w.pid, w.sid), submit: ['OPEN', 'RETURNED'].includes(r.comp_state) && may(actor, 'ctr.sub_compliance.compile', w.pid, w.sid), verify: r.comp_state === 'SUBMITTED' && r.compiled_by !== actor.user && may(actor, 'ctr.sub_compliance.verify', w.pid, w.sid), waive: r.missing_mandatory > 0 && may(actor, 'ctr.sub_waiver.create', w.pid, w.sid) } };
    if (detail) Object.assign(o, { items: items.map((i) => ({ ...i, label: ITEM_LABEL[i.code], mandatory: mand.includes(i.code) })), waivers: db.prepare('SELECT * FROM ctr_sub_waivers WHERE compliance_id = ? AND deleted_at IS NULL ORDER BY id').all(r.id).map((x) => ({ id: x.id, docNo: x.doc_no, items: JSON.parse(x.items_json), reason: x.reason, validUntil: x.valid_until, status: x.status, statusLabel: STATUS[x.status] })) });
    return o;
  };
  const compRow = (actor, id, key = 'ctr.sub_compliance.view') => { const r = db.prepare('SELECT * FROM ctr_sub_compliance WHERE id = ? AND company_id = ? AND deleted_at IS NULL').get(rid(id), actor.companyId); if (!r || !may(actor, key, r.org_project_id, r.org_site_id)) throw notFound('That compliance record does not exist.'); return r; };
  /** The items of a compliance record checked and merged (the internal compiler and, PACK-61, the subcontractor on the portal use the same rules). */
  const prepItems = (r, b) => {
    const codes = new Set(); for (const [i, x] of b.items.entries()) { if (codes.has(x.code)) fail([{ field: `items.${i}.code`, message: 'An item appears once' }]); codes.add(x.code); if (x.status === 'OK' && mandatoryOf(r.company_id).includes(x.code) && !x.ref) fail([{ field: `items.${i}.ref`, message: `${ITEM_LABEL[x.code]} in order needs its reference (challan, licence or certificate number)` }]); if (x.status === 'OK' && x.validUntil && x.validUntil < lastDay(r.period) && ['CLRA', 'WC_INSURANCE', 'BOCW'].includes(x.code)) fail([{ field: `items.${i}.validUntil`, message: `${ITEM_LABEL[x.code]} ends before the end of ${r.period}` }]); }
    const merged = SUB_ITEMS.map((code) => b.items.find((x) => x.code === code) ?? itemsOf(r).find((x) => x.code === code) ?? { code, status: 'MISSING', ref: null, validUntil: null, note: null }); const c = calc(r.company_id, merged);
    return { merged, c };
  };
  const complianceListOptions = (actor) => ({ select: 'x.*', scopeSql: scopeOf(actor, 'ctr.sub_compliance.view'), params: { c: actor.companyId }, tieBreaker: 'x.id', map: (r) => cView(actor, r) });
  const compliance = {
    list(actor, query) { return runList(db, compList, parseListRequest(compList, query), complianceListOptions(actor)); },
    /** The export of the register is the register as shown (search, filters, sort), every row of it, within the export grant as well as the view grant. */
    exportSource(actor, req) {
      if (!flags.isOn(actor, 'ff.ctr.p2101') || !flags.isOn(actor, 'ff.ctr.p2104')) throw notFound('The subcontractor workspace is not enabled for your company yet.');
      const options = complianceListOptions(actor); options.scopeSql = `(${options.scopeSql}) AND (${scopeOf(actor, 'ctr.sub_compliance.export')})`;
      return registerExport(db, compList, req, 'ctr.sub_compliance.export', options);
    },
    get: (actor, id) => cView(actor, compRow(actor, id), true),
    /** Opens the month for every subcontractor with a live work order on every project (or the one named). */
    open(actor, { period, subcontractorId, projectId }) {
      gate(actor, 'ctr.sub_compliance.compile', 'open the monthly compliance'); const made = []; const live = db.prepare("SELECT DISTINCT subcontractor_id AS s, org_project_id AS p, org_site_id AS site FROM ctr_work_orders WHERE company_id = ? AND status = 'APPROVED' AND wo_state IN ('ISSUED', 'ACCEPTED', 'CLOSED') AND start_date <= ? AND deleted_at IS NULL").all(actor.companyId, lastDay(period));
      for (const x of live) { if ((subcontractorId && x.s !== subcontractorId) || (projectId && x.p !== projectId) || !may(actor, 'ctr.sub_compliance.compile', x.p)) continue; const r = compliance.ensure(actor.companyId, x.s, x.p, x.site, period, actor); if (r.created) made.push(r.id); }
      return { period, opened: made.length, ids: made };
    },
    ensure(cid, subId, projectId, siteId, period, actor = { user: 'system' }) {
      const ex = db.prepare('SELECT id FROM ctr_sub_compliance WHERE company_id = ? AND subcontractor_id = ? AND org_project_id = ? AND period = ? AND deleted_at IS NULL').get(cid, subId, projectId, period); if (ex) return { id: ex.id, created: false };
      const items = freshItems(cid, subId, period); const c = calc(cid, items); const no = number(cid, actor.user, 'CTR_SUB_COMPLIANCE', 'ctr_sub_compliance', 'CSC', {});
      const id = Number(db.prepare('INSERT INTO ctr_sub_compliance (company_id, doc_no, subcontractor_id, org_project_id, org_site_id, period, due_date, items_json, missing_mandatory, score_bp, created_by, source_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(cid, no, subId, projectId, siteId ?? null, period, addDays(lastDay(period), Number(param(cid, 'ctr.sub.due_days') ?? 10)), JSON.stringify(items), c.missing, c.scoreBp, actor.user, 'sweep').lastInsertRowid); return { id, created: true };
    },
    /** FR-01: the coordinator records the state of each item with its reference and validity. */
    saveItems(actor, id, b) {
      const r = compRow(actor, id, 'ctr.sub_compliance.compile'); if (!['OPEN', 'RETURNED'].includes(r.comp_state)) throw conflict('A compliance record waiting for verification or verified is not changed.'); if (b.rowVersion && b.rowVersion !== r.version) throw conflict('Someone changed this; reload it.');
      const { merged, c } = prepItems(r, b);
      return transaction(db, () => { db.prepare('UPDATE ctr_sub_compliance SET items_json = ?, missing_mandatory = ?, score_bp = ?, compiled_by = ?, compiled_at = ?, updated_by = ?, updated_at = ?, version = version + 1 WHERE id = ?').run(JSON.stringify(merged), c.missing, c.scoreBp, actor.user, nowIso(), actor.user, nowIso(), r.id); audit(actor, 'ctr_sub_compliance', r.id, 'compile', r.company_id); recomputeHold(r.company_id, r.subcontractor_id, r.org_project_id, actor); return compliance.get(actor, r.id); });
    },
    submit(actor, id) {
      const r = compRow(actor, id, 'ctr.sub_compliance.compile'); if (!['OPEN', 'RETURNED'].includes(r.comp_state)) throw unprocessable('Only a record to be compiled or returned is sent for verification.'); if (!r.compiled_by) throw unprocessable('Record the items first.');
      db.prepare("UPDATE ctr_sub_compliance SET comp_state = 'SUBMITTED', updated_by = ?, updated_at = ?, version = version + 1 WHERE id = ?").run(actor.user, nowIso(), r.id); audit(actor, 'ctr_sub_compliance', r.id, 'submit', r.company_id);
      notify(r.company_id, 'ctr.sub.alert', ['role:COMMGR', 'role:HRMGR'], r.doc_no, 'compliance to verify', `${partner(r.subcontractor_id)} compliance for ${r.period} on ${pcode(r.org_project_id)} waits for verification.`, `/ctr/sub-compliance?id=${r.id}`, `${r.id}.submitted.${r.version}`, { projectId: r.org_project_id }); return compliance.get(actor, r.id);
    },
    /** The second person confirms the items or returns the record; the compiler never verifies their own. */
    verify(actor, id, { approve, note }) {
      const r = compRow(actor, id, 'ctr.sub_compliance.verify'); if (r.comp_state !== 'SUBMITTED') throw unprocessable('Only a record waiting for verification is verified.'); if (r.compiled_by === actor.user) throw forbidden('The person who compiled the record does not verify it.');
      return transaction(db, () => { const now = nowIso(); db.prepare('UPDATE ctr_sub_compliance SET comp_state = ?, verified_by = ?, verified_at = ?, verify_note = ?, updated_by = ?, updated_at = ?, version = version + 1 WHERE id = ?').run(approve ? 'VERIFIED' : 'RETURNED', actor.user, now, note ?? null, actor.user, now, r.id); audit(actor, 'ctr_sub_compliance', r.id, approve ? 'verify' : 'return', r.company_id, { reason: note ?? undefined });
        const h = recomputeHold(r.company_id, r.subcontractor_id, r.org_project_id, actor); if (approve) evt('ctr.sub.compliance_verified', actor, r.company_id, 'ctr_sub_compliance', r.id, { complianceId: r.id, docNo: r.doc_no, subcontractorId: r.subcontractor_id, projectId: r.org_project_id, period: r.period, missing: r.missing_mandatory, scorePct: r.score_bp / 100, hold: h.hold }, r.org_project_id); return compliance.get(actor, r.id); });
    },
    exportCsv(actor, query = {}) { const l = { data: compliance.exportSource(actor, parseListRequest(compList, query, { extra: ['format'] })).rows() }; const headers = ['Record', 'Month', 'Project', 'Subcontractor', 'Due', 'Mandatory missing', 'State']; const rows = l.data.map((x) => [x.docNo, x.period, x.project, x.subcontractor, x.dueDate, x.missing, x.stateLabel]); audit(actor, 'ctr_sub_compliance', 0, 'export', actor.companyId, { reason: `${rows.length} row(s)` }); return { contentType: 'text/csv; charset=utf-8', fileName: `sub-compliance-${today()}.csv`, rows: rows.length, buffer: Buffer.from(`${String.fromCharCode(0xfeff)}${toCsv(headers, rows)}`, 'utf8') }; },
  };
  // ---- waivers (the approval chain COMMGR then PD) ----------------------------------------------------------------------------------------------------------------
  const wflow = createFlow({ db, base, docType: 'CTR_SUB_WAIVER', table: 'ctr_sub_waivers', perm: 'ctr.sub_waiver', label: 'compliance waiver', route: '/ctr/sub-compliance?waiver=', ctx: (r) => ({ items: JSON.parse(r.items_json).length }), title: (r) => `waiver for ${partner(r.subcontractor_id)}`, notifyCode: 'ctr.sub_waiver.decided', numberKey: 'CTR_SUB_WAIVER', prefix: 'CSW',
    beforeSubmit: (_a, r) => { const c = db.prepare('SELECT * FROM ctr_sub_compliance WHERE id = ?').get(r.compliance_id); const miss = missingOf(itemsOf(c), mandatoryOf(c.company_id)); const bad = JSON.parse(r.items_json).filter((x) => !miss.includes(x)); if (bad.length) fail([{ field: 'items', message: `${bad.map((x) => ITEM_LABEL[x]).join(', ')} is not missing, so it needs no waiver` }]); if (r.valid_until < today()) fail([{ field: 'validUntil', message: 'The waiver ends in the past' }]); },
    onApproved: (actor, r) => { const h = recomputeHold(r.company_id, r.subcontractor_id, r.org_project_id, actor); evt('ctr.sub.waiver_approved', actor, r.company_id, 'ctr_sub_waivers', r.id, { waiverId: r.id, docNo: r.doc_no, complianceId: r.compliance_id, subcontractorId: r.subcontractor_id, projectId: r.org_project_id, items: JSON.parse(r.items_json), validUntil: r.valid_until, reason: r.reason, hold: h.hold }, r.org_project_id); } });
  const wView = (actor, r, detail = false) => ({ id: r.id, docNo: r.doc_no, complianceId: r.compliance_id, subcontractorId: r.subcontractor_id, subcontractor: partner(r.subcontractor_id), projectId: r.org_project_id, project: pcode(r.org_project_id), items: JSON.parse(r.items_json), reason: r.reason, validUntil: r.valid_until, status: r.status, statusLabel: STATUS[r.status], version: r.version, requestedBy: r.requested_by, can: wflow.can(actor, r), ...(detail ? wflow.approveInfo(actor, r) : {}) });
  const waivers = {
    ...wflow,
    list(actor) { const rows = db.prepare(`SELECT x.* FROM ctr_sub_waivers x WHERE ${scopeOf(actor, 'ctr.sub_waiver.view')} AND x.deleted_at IS NULL AND x.status <> 'CANCELLED' ORDER BY x.id DESC LIMIT 200`).all({ c: actor.companyId }); return { data: rows.map((r) => wView(actor, r)) }; },
    get: (actor, id) => wView(actor, wflow.row(actor, id), true),
    create(actor, b) {
      const c = compRow(actor, b.complianceId, 'ctr.sub_waiver.create'); const miss = missingOf(itemsOf(c), mandatoryOf(c.company_id)); if (!miss.length) throw unprocessable('Nothing mandatory is missing in this record.'); const bad = b.items.filter((x) => !miss.includes(x)); if (bad.length) fail([{ field: 'items', message: `${bad.map((x) => ITEM_LABEL[x]).join(', ')} is not missing, so it needs no waiver` }]);
      return transaction(db, () => { const no = wflow.next(actor); const id = Number(db.prepare('INSERT INTO ctr_sub_waivers (company_id, doc_no, compliance_id, subcontractor_id, org_project_id, org_site_id, items_json, reason, valid_until, created_by, source_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(actor.companyId, no, c.id, c.subcontractor_id, c.org_project_id, c.org_site_id, JSON.stringify(b.items), b.reason, b.validUntil, actor.user, 'manual').lastInsertRowid); audit(actor, 'ctr_sub_waivers', id, 'create', actor.companyId); return waivers.get(actor, id); });
    },
    update(actor, id, b) { const r = wflow.row(actor, id, 'ctr.sub_waiver.edit'); if (!wflow.EDITABLE.includes(r.status)) throw conflict('An approved waiver is not edited.'); if (b.rowVersion && b.rowVersion !== r.version) throw conflict('Someone changed this; reload it.'); db.prepare('UPDATE ctr_sub_waivers SET items_json = ?, reason = ?, valid_until = ?, updated_by = ?, updated_at = ?, version = version + 1 WHERE id = ?').run(JSON.stringify(b.items ?? JSON.parse(r.items_json)), b.reason ?? r.reason, b.validUntil ?? r.valid_until, actor.user, nowIso(), r.id); audit(actor, 'ctr_sub_waivers', r.id, 'update', r.company_id); return waivers.get(actor, r.id); },
    remove: (actor, id) => wflow.remove(actor, id), submit(actor, id) { wflow.submit(actor, id); return waivers.get(actor, id); }, withdraw: (actor, id, b) => { wflow.withdraw(actor, id, b); return waivers.get(actor, id); }, cancel: (actor, id, b) => { wflow.cancel(actor, id, b); return waivers.get(actor, id); }, history: (actor, id) => wflow.history(actor, id),
  };
  // ---- committed manpower and the daily strength (FR-03) -----------------------------------------------------------------------------------------------------------
  const manpower = {
    list(actor, q = {}) { gate(actor, 'ctr.sub_workspace.view', 'see the committed manpower'); const rows = db.prepare(`SELECT m.* FROM ctr_sub_manpower m WHERE m.company_id = ? AND m.deleted_at IS NULL ${q.projectId ? 'AND m.org_project_id = ?' : ''} ORDER BY m.org_project_id, m.subcontractor_id, m.trade_code`).all(actor.companyId, ...(q.projectId ? [rid(q.projectId)] : [])); return rows.filter((m) => may(actor, 'ctr.sub_workspace.view', m.org_project_id)).map((m) => ({ id: m.id, subcontractorId: m.subcontractor_id, subcontractor: partner(m.subcontractor_id), projectId: m.org_project_id, project: pcode(m.org_project_id), tradeCode: m.trade_code, committed: m.committed, fromDate: m.from_date, toDate: m.to_date })); },
    set(actor, b) { const pj = projectOk(actor, b.projectId, 'ctr.sub_manpower.manage'); if (!db.prepare("SELECT 1 FROM ctr_work_orders WHERE company_id = ? AND subcontractor_id = ? AND org_project_id = ? AND status = 'APPROVED' AND deleted_at IS NULL").get(actor.companyId, b.subcontractorId, pj.id)) throw unprocessable('This subcontractor has no approved work order on the project.'); if (b.toDate && b.toDate < b.fromDate) fail([{ field: 'toDate', message: 'The end is before the start' }]);
      const ex = db.prepare('SELECT id FROM ctr_sub_manpower WHERE company_id = ? AND subcontractor_id = ? AND org_project_id = ? AND trade_code = ? COLLATE NOCASE AND from_date = ? AND deleted_at IS NULL').get(actor.companyId, b.subcontractorId, pj.id, b.tradeCode, b.fromDate);
      if (ex) db.prepare('UPDATE ctr_sub_manpower SET committed = ?, to_date = ?, updated_by = ?, updated_at = ?, version = version + 1 WHERE id = ?').run(b.committed, b.toDate, actor.user, nowIso(), ex.id); else db.prepare('INSERT INTO ctr_sub_manpower (company_id, subcontractor_id, org_project_id, trade_code, committed, from_date, to_date, created_by, source_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(actor.companyId, b.subcontractorId, pj.id, b.tradeCode.toUpperCase(), b.committed, b.fromDate, b.toDate, actor.user, 'manual'); audit(actor, 'ctr_sub_manpower', ex?.id ?? 0, 'set', actor.companyId); return manpower.list(actor, { projectId: pj.id }); },
    remove(actor, id) { gate(actor, 'ctr.sub_manpower.manage', 'remove committed manpower'); const m = db.prepare('SELECT * FROM ctr_sub_manpower WHERE id = ? AND company_id = ? AND deleted_at IS NULL').get(rid(id), actor.companyId); if (!m || !may(actor, 'ctr.sub_manpower.manage', m.org_project_id)) throw notFound('That commitment does not exist.'); db.prepare('UPDATE ctr_sub_manpower SET deleted_at = ?, deleted_by = ?, is_active = 0 WHERE id = ?').run(nowIso(), actor.user, m.id); audit(actor, 'ctr_sub_manpower', m.id, 'delete', actor.companyId); return { id: m.id, deleted: true }; },
  };
  /** The daily strength (from the approved daily progress reports of the contractor) against the committed manpower valid on the day. */
  function strengthRows(cid, projectId, subId, from, to) {
    const pct = Number(param(cid, 'ctr.sub.shortfall_pct') ?? 20); const rows = []; const commits = db.prepare('SELECT * FROM ctr_sub_manpower WHERE company_id = ? AND org_project_id = ? AND subcontractor_id = ? AND deleted_at IS NULL').all(cid, projectId, subId);
    const actual = new Map(db.prepare("SELECT d.dpr_date AS day, SUM(l.headcount) AS n FROM site_dpr_labour l JOIN site_dprs d ON d.id = l.dpr_id WHERE l.company_id = ? AND l.deleted_at IS NULL AND d.deleted_at IS NULL AND d.status = 'APPROVED' AND d.org_project_id = ? AND l.category = 'CONTRACT' AND l.contractor_id = ? AND d.dpr_date BETWEEN ? AND ? GROUP BY d.dpr_date").all(cid, projectId, subId, from, to).map((x) => [x.day, x.n]));
    for (let d = from; d <= to; d = addDays(d, 1)) { const committed = commits.filter((m) => m.from_date <= d && (!m.to_date || m.to_date >= d)).reduce((n, m) => n + m.committed, 0); if (!committed && !actual.has(d)) continue; const a = actual.get(d); const shortfall = a == null ? null : Math.max(0, committed - a); rows.push({ date: d, committed, actual: a ?? null, reported: a != null, shortfall, shortfallPct: committed > 0 && a != null ? Math.round(((committed - a) * 1000) / committed) / 10 : null, flagged: committed > 0 && a != null && a < committed * (1 - pct / 100) }); }
    return rows;
  }
  function strength(actor, q) {
    gate(actor, 'ctr.sub_workspace.view', 'see the labour strength'); const pj = projectOk(actor, q.projectId, 'ctr.sub_workspace.view'); const to = q.to ?? today(); const from = q.from ?? addDays(to, -13); if (from > to || dayDiff(to, from) > 92) fail([{ field: 'from', message: 'Choose a range of up to 92 days' }]);
    const subs = q.subcontractorId ? [rid(q.subcontractorId)] : db.prepare('SELECT DISTINCT subcontractor_id AS s FROM ctr_sub_manpower WHERE company_id = ? AND org_project_id = ? AND deleted_at IS NULL').all(actor.companyId, pj.id).map((x) => x.s);
    const out = subs.map((s) => { const rows = strengthRows(actor.companyId, pj.id, s, from, to); const rep = rows.filter((x) => x.reported); return { subcontractorId: s, subcontractor: partner(s), rows, days: rows.length, reportedDays: rep.length, flaggedDays: rep.filter((x) => x.flagged).length, avgCommitted: rep.length ? Math.round(rep.reduce((n, x) => n + x.committed, 0) / rep.length) : 0, avgActual: rep.length ? Math.round(rep.reduce((n, x) => n + x.actual, 0) / rep.length) : 0, notReported: rows.filter((x) => !x.reported).length }; });
    return { projectId: pj.id, project: pcode(pj.id), from, to, shortfallPct: Number(param(actor.companyId, 'ctr.sub.shortfall_pct') ?? 20), subcontractors: out };
  }
  /** FR-03: yesterday's shortfall is told once per subcontractor and project. */
  function strengthSweep(companyId, onDate = null) {
    const d = addDays(onDate ?? today(), -1); let told = 0;
    for (const x of db.prepare('SELECT DISTINCT subcontractor_id AS s, org_project_id AS p FROM ctr_sub_manpower WHERE company_id = ? AND deleted_at IS NULL').all(companyId)) { const r = strengthRows(companyId, x.p, x.s, d, d)[0]; if (!r || !r.flagged) continue;
      notify(companyId, 'ctr.sub.alert', ['role:SUBCO', 'role:PM'], partner(x.s), 'labour shortfall', `${partner(x.s)} had ${r.actual} workers on ${pcode(x.p)} on ${d} against ${r.committed} committed (${r.shortfallPct}% short).`, `/ctr/sub-strength?projectId=${x.p}&subcontractorId=${x.s}`, `short.${x.s}.${x.p}.${d}`, { projectId: x.p });
      evt('ctr.sub.shortfall', { user: 'system' }, companyId, 'ctr_sub_manpower', 0, { subcontractorId: x.s, projectId: x.p, date: d, committed: r.committed, actual: r.actual, shortfallPct: r.shortfallPct }, x.p); told += 1; }
    return { told };
  }
  // ---- ratings (FR-06) ----------------------------------------------------------------------------------------------------------------------------------------------------
  function rate(cid, subId, projectId, period, actor = { user: 'system' }) {
    const w = weightsOf(param(cid, 'ctr.sub.rating_weights')); const t = lastDay(period); const wos = db.prepare("SELECT * FROM ctr_work_orders WHERE company_id = ? AND subcontractor_id = ? AND org_project_id = ? AND status = 'APPROVED' AND start_date <= ? AND deleted_at IS NULL").all(cid, subId, projectId, t);
    let value = 0; let executed = 0; let elapsedNum = 0; for (const wo of wos) { const its = db.prepare('SELECT * FROM ctr_wo_items WHERE wo_id = ? AND deleted_at IS NULL').all(wo.id); value += wo.value_paise; executed += its.reduce((n, i) => n + Math.round((i.executed_qty_th * i.rate_x4) / 100000), 0); const span = Math.max(1, dayDiff(wo.end_date, wo.start_date)); elapsedNum += wo.value_paise * Math.min(1, Math.max(0, dayDiff(t, wo.start_date) / span)); }
    const execShare = value ? executed / value : 0; const timeShare = value ? elapsedNum / value : 0; const progress = value ? Math.min(100, Math.round(timeShare < 0.01 ? 100 : (execShare / timeShare) * 100)) : 0;
    const ncr = db.prepare("SELECT severity, COUNT(*) AS n FROM qa_ncrs WHERE company_id = ? AND responsible_type = 'SUBCONTRACTOR' AND responsible_id = ? AND org_project_id = ? AND status NOT IN ('CLOSED', 'CANCELLED', 'DRAFT') AND deleted_at IS NULL GROUP BY severity").all(cid, subId, projectId); const pen = { MINOR: 5, MAJOR: 15, CRITICAL: 40 }; const quality = Math.max(0, 100 - ncr.reduce((n, x) => n + pen[x.severity] * x.n, 0));
    const hs = db.prepare('SELECT * FROM hse_contractor_scores WHERE company_id = ? AND partner_id = ? AND period <= ? AND deleted_at IS NULL ORDER BY period DESC LIMIT 1').get(cid, subId, period); const safety = hs ? hs.score : 100;
    const comp = db.prepare('SELECT * FROM ctr_sub_compliance WHERE company_id = ? AND subcontractor_id = ? AND org_project_id = ? AND period = ? AND deleted_at IS NULL').get(cid, subId, projectId, period); const compliance = comp ? Math.round(comp.score_bp / 100) : 0;
    const total = Math.round((progress * w[0] + quality * w[1] + safety * w[2] + compliance * w[3]) / 100); const details = { value: rs(value), executed: rs(executed), execSharePct: Math.round(execShare * 1000) / 10, timeSharePct: Math.round(timeShare * 1000) / 10, openNcrs: Object.fromEntries(ncr.map((x) => [x.severity, x.n])), safetyPeriod: hs?.period ?? null, safetyData: Boolean(hs), complianceRecord: comp?.doc_no ?? null };
    const ex = db.prepare('SELECT id FROM ctr_sub_ratings WHERE company_id = ? AND subcontractor_id = ? AND org_project_id = ? AND period = ? AND deleted_at IS NULL').get(cid, subId, projectId, period);
    if (ex) db.prepare('UPDATE ctr_sub_ratings SET progress_score = ?, quality_score = ?, safety_score = ?, compliance_score = ?, total = ?, band = ?, weights_json = ?, details_json = ?, computed_at = ?, updated_by = ?, updated_at = ?, version = version + 1 WHERE id = ?').run(progress, quality, safety, compliance, total, band(total), JSON.stringify(w), JSON.stringify(details), nowIso(), actor.user, nowIso(), ex.id);
    else db.prepare('INSERT INTO ctr_sub_ratings (company_id, subcontractor_id, org_project_id, period, progress_score, quality_score, safety_score, compliance_score, total, band, weights_json, details_json, computed_at, created_by, source_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(cid, subId, projectId, period, progress, quality, safety, compliance, total, band(total), JSON.stringify(w), JSON.stringify(details), nowIso(), actor.user, 'rule');
    const row = { subcontractorId: subId, subcontractor: partner(subId), projectId, project: pcode(projectId), period, progress, quality, safety, compliance, total, band: band(total), weights: w, details };
    evt('ctr.sub.rated', actor, cid, 'ctr_sub_ratings', ex?.id ?? 0, { ...row, subcontractor: row.subcontractor }, projectId); return row;
  }
  const ratings = {
    run(actor, { period, projectId, subcontractorId }) {
      gate(actor, 'ctr.sub_rating.run', 'rate subcontractors'); const live = db.prepare("SELECT DISTINCT subcontractor_id AS s, org_project_id AS p FROM ctr_work_orders WHERE company_id = ? AND status = 'APPROVED' AND start_date <= ? AND deleted_at IS NULL").all(actor.companyId, lastDay(period)).filter((x) => (!projectId || x.p === projectId) && (!subcontractorId || x.s === subcontractorId) && may(actor, 'ctr.sub_rating.run', x.p));
      return transaction(db, () => { const rows = live.map((x) => rate(actor.companyId, x.s, x.p, period, actor)); audit(actor, 'ctr_sub_ratings', 0, 'run', actor.companyId, { reason: `${period}: ${rows.length} rating(s)` }); return { period, rated: rows.length, rows }; });
    },
    list(actor, q = {}) { gate(actor, 'ctr.sub_workspace.view', 'see ratings'); return db.prepare(`SELECT * FROM ctr_sub_ratings WHERE company_id = ? AND deleted_at IS NULL ${q.projectId ? 'AND org_project_id = ?' : ''} ${q.subcontractorId ? 'AND subcontractor_id = ?' : ''} ${q.period ? 'AND period = ?' : ''} ORDER BY period DESC, total DESC LIMIT 500`).all(actor.companyId, ...[q.projectId, q.subcontractorId, q.period].filter(Boolean).map((x) => (typeof x === 'number' ? x : rid(x)))).filter((r) => may(actor, 'ctr.sub_workspace.view', r.org_project_id)).map((r) => ({ id: r.id, subcontractorId: r.subcontractor_id, subcontractor: partner(r.subcontractor_id), projectId: r.org_project_id, project: pcode(r.org_project_id), period: r.period, progress: r.progress_score, quality: r.quality_score, safety: r.safety_score, compliance: r.compliance_score, total: r.total, band: r.band, weights: JSON.parse(r.weights_json), details: JSON.parse(r.details_json) })); },
  };
  // ---- the workspace and the payment gate -----------------------------------------------------------------------------------------------------------------------
  function financials(cid, subId, projectId) {
    const wos = db.prepare("SELECT * FROM ctr_work_orders WHERE company_id = ? AND subcontractor_id = ? AND org_project_id = ? AND status = 'APPROVED' AND deleted_at IS NULL ORDER BY id").all(cid, subId, projectId); let value = 0; let certified = 0; let billed = 0; let retention = 0; let advance = 0; let recovered = 0;
    const list = wos.map((wo) => { const its = db.prepare('SELECT * FROM ctr_wo_items WHERE wo_id = ? AND deleted_at IS NULL').all(wo.id); const ce = its.reduce((n, i) => n + Math.round((i.executed_qty_th * i.rate_x4) / 100000), 0); const bi = its.reduce((n, i) => n + Math.round((i.billed_qty_th * i.rate_x4) / 100000), 0); const adv = Math.round((wo.value_paise * wo.advance_bp) / 10000); const rec = Math.min(adv, Math.round((bi * wo.advance_recovery_bp) / 10000)); value += wo.value_paise; certified += ce; billed += bi; retention += Math.round((bi * wo.retention_bp) / 10000); advance += adv; recovered += rec; return { id: wo.id, woNo: wo.wo_no, state: wo.wo_state, value: rs(wo.value_paise), certified: rs(ce), billed: rs(bi) }; });
    return { workOrders: list, value: rs(value), certified: rs(certified), billed: rs(billed), paid: null, retentionHeld: rs(retention), advanceGiven: rs(advance), advanceRecovered: rs(recovered), advanceOutstanding: rs(advance - recovered), paidNote: 'Payments are posted by the accounts payable (23.04); until then they are not shown.' };
  }
  function workspace(actor, { subcontractorId, projectId }) {
    const pj = projectOk(actor, projectId, 'ctr.sub_workspace.view'); const subId = rid(subcontractorId); if (!db.prepare("SELECT 1 FROM ctr_work_orders WHERE company_id = ? AND subcontractor_id = ? AND org_project_id = ? AND deleted_at IS NULL").get(actor.companyId, subId, pj.id)) throw notFound('This subcontractor has no work order on the project.');
    const hold = holdReasons(actor.companyId, subId, pj.id); const comp = db.prepare('SELECT * FROM ctr_sub_compliance WHERE company_id = ? AND subcontractor_id = ? AND org_project_id = ? AND deleted_at IS NULL ORDER BY period DESC LIMIT 6').all(actor.companyId, subId, pj.id); const to = today(); const rows = strengthRows(actor.companyId, pj.id, subId, addDays(to, -13), to); const rep = rows.filter((x) => x.reported);
    const rat = ratings.list(actor, { projectId: pj.id, subcontractorId: subId }); const ncr = db.prepare("SELECT severity, COUNT(*) AS n FROM qa_ncrs WHERE company_id = ? AND responsible_type = 'SUBCONTRACTOR' AND responsible_id = ? AND org_project_id = ? AND status NOT IN ('CLOSED', 'CANCELLED', 'DRAFT') AND deleted_at IS NULL GROUP BY severity").all(actor.companyId, subId, pj.id);
    const hs = db.prepare('SELECT * FROM hse_contractor_scores WHERE company_id = ? AND partner_id = ? AND deleted_at IS NULL ORDER BY period DESC LIMIT 1').get(actor.companyId, subId); const fin = financials(actor.companyId, subId, pj.id); const prog = rat[0]?.details ?? null;
    return { subcontractorId: subId, subcontractor: partner(subId), projectId: pj.id, project: pcode(pj.id), hold: { active: hold.length > 0 && param(actor.companyId, 'ctr.sub.hold_enabled') !== false, reasons: hold }, compliance: comp.map((r) => cView(actor, r)), strength: { from: addDays(to, -13), to, rows, avgCommitted: rep.length ? Math.round(rep.reduce((n, x) => n + x.committed, 0) / rep.length) : 0, avgActual: rep.length ? Math.round(rep.reduce((n, x) => n + x.actual, 0) / rep.length) : 0, flaggedDays: rep.filter((x) => x.flagged).length },
      performance: { latest: rat[0] ?? null, history: rat.slice(0, 6), openNcrs: Object.fromEntries(ncr.map((x) => [x.severity, x.n])), safety: hs ? { period: hs.period, score: hs.score, band: hs.band, incidents: hs.incidents, violations: hs.violations } : null, progress: prog ? { execSharePct: prog.execSharePct, timeSharePct: prog.timeSharePct } : null }, financial: fin,
      can: { compile: may(actor, 'ctr.sub_compliance.compile', pj.id), rate: may(actor, 'ctr.sub_rating.run', pj.id), manpower: may(actor, 'ctr.sub_manpower.manage', pj.id) } };
  }
  function list(actor, q = {}) {
    gate(actor, 'ctr.sub_workspace.view', 'see subcontractors'); const t = today(); const rows = db.prepare(`SELECT w.subcontractor_id AS s, w.org_project_id AS p, COUNT(*) AS n, SUM(w.value_paise) AS v FROM ctr_work_orders w WHERE w.company_id = ? AND w.status = 'APPROVED' AND w.deleted_at IS NULL ${q.projectId ? 'AND w.org_project_id = ?' : ''} GROUP BY w.subcontractor_id, w.org_project_id ORDER BY w.org_project_id, w.subcontractor_id`).all(actor.companyId, ...(q.projectId ? [rid(q.projectId)] : []));
    const data = rows.filter((x) => may(actor, 'ctr.sub_workspace.view', x.p)).map((x) => { const reasons = holdReasons(actor.companyId, x.s, x.p, t); const last = db.prepare('SELECT * FROM ctr_sub_compliance WHERE company_id = ? AND subcontractor_id = ? AND org_project_id = ? AND deleted_at IS NULL ORDER BY period DESC LIMIT 1').get(actor.companyId, x.s, x.p); const rt = db.prepare('SELECT * FROM ctr_sub_ratings WHERE company_id = ? AND subcontractor_id = ? AND org_project_id = ? AND deleted_at IS NULL ORDER BY period DESC LIMIT 1').get(actor.companyId, x.s, x.p);
      return { subcontractorId: x.s, subcontractor: partner(x.s), projectId: x.p, project: pcode(x.p), workOrders: x.n, value: rs(x.v), hold: reasons.length > 0 && param(actor.companyId, 'ctr.sub.hold_enabled') !== false, lastPeriod: last?.period ?? null, lastState: last?.comp_state ?? null, rating: rt ? { total: rt.total, band: rt.band, period: rt.period } : null }; });
    return { data: q.state === 'HOLD' ? data.filter((x) => x.hold) : data, asOf: t };
  }
  /** The gate for the payment of a subcontractor bill (22.05, 23.03, 23.04): whether payment is held and why. */
  function paymentGate(companyId, { subcontractorId, projectId }) { const enabled = param(companyId, 'ctr.sub.hold_enabled') !== false; const reasons = enabled ? holdReasons(companyId, rid(subcontractorId), rid(projectId)) : []; return { blocked: reasons.length > 0, reasons: reasons.map((x) => x.message), enabled }; }
  /** The daily job: opens last month for the live subcontractors, sets the holds past their due dates and tells the labour shortfall of yesterday; a month with no rating yet is rated. */
  function sweep(companyId, onDate = null) {
    const t = onDate ?? today(); const period = prevPeriod(t); let opened = 0; const sysA = { user: 'system', companyId, roles: ['SYSTEM'] };
    for (const x of db.prepare("SELECT DISTINCT subcontractor_id AS s, org_project_id AS p, org_site_id AS site FROM ctr_work_orders WHERE company_id = ? AND status = 'APPROVED' AND wo_state IN ('ISSUED', 'ACCEPTED') AND start_date <= ? AND deleted_at IS NULL").all(companyId, lastDay(period))) { if (compliance.ensure(companyId, x.s, x.p, x.site, period, sysA).created) opened += 1; }
    let holds = 0; for (const x of db.prepare('SELECT DISTINCT subcontractor_id AS s, org_project_id AS p FROM ctr_sub_compliance WHERE company_id = ? AND deleted_at IS NULL').all(companyId)) { const r = recomputeHold(companyId, x.s, x.p, sysA); if (r.changed) holds += 1; }
    const sh = strengthSweep(companyId, t); let rated = 0; for (const x of db.prepare("SELECT DISTINCT subcontractor_id AS s, org_project_id AS p FROM ctr_work_orders WHERE company_id = ? AND status = 'APPROVED' AND start_date <= ? AND deleted_at IS NULL").all(companyId, lastDay(period))) { if (!db.prepare('SELECT 1 FROM ctr_sub_ratings WHERE company_id = ? AND subcontractor_id = ? AND org_project_id = ? AND period = ? AND deleted_at IS NULL').get(companyId, x.s, x.p, period)) { rate(companyId, x.s, x.p, period, sysA); rated += 1; } }
    return { opened, holdChanges: holds, shortfalls: sh.told, rated };
  }
  /** PACK-61 (ff.portal.pack61): the subcontractor compiles and sends its own monthly compliance from the portal. The grant comes from the
   *  portal session; the record must be the partner's, open or returned, and at the version the subcontractor saw. Verification stays
   *  internal (the verifier is never the compiler: the compiler is the portal account). */
  const portalRow = (grant, id, version) => {
    const r = db.prepare('SELECT * FROM ctr_sub_compliance WHERE id = ? AND company_id = ? AND subcontractor_id = ? AND deleted_at IS NULL').get(rid(id), grant.companyId, grant.partnerId);
    if (!r || (grant.projectId != null && r.org_project_id !== grant.projectId)) throw notFound('That compliance record is unavailable.');
    if (!['OPEN', 'RETURNED'].includes(r.comp_state)) throw conflict('A compliance record waiting for verification or verified is not changed.');
    if (r.version !== version) throw conflict('Someone changed this; reload it.');
    return r;
  };
  const portalActor = (grant) => ({ user: `portal:${grant.accountId}`, companyId: grant.companyId });
  compliance.portalSave = (grant, id, b) => {
    const r = portalRow(grant, id, b.version); const actor = portalActor(grant); const { merged, c } = prepItems(r, b);
    return transaction(db, () => { db.prepare('UPDATE ctr_sub_compliance SET items_json = ?, missing_mandatory = ?, score_bp = ?, compiled_by = ?, compiled_at = ?, updated_by = ?, updated_at = ?, version = version + 1 WHERE id = ?').run(JSON.stringify(merged), c.missing, c.scoreBp, actor.user, nowIso(), actor.user, nowIso(), r.id); audit(actor, 'ctr_sub_compliance', r.id, 'compile', r.company_id, { reason: 'portal' }); recomputeHold(r.company_id, r.subcontractor_id, r.org_project_id, actor); return db.prepare('SELECT * FROM ctr_sub_compliance WHERE id = ?').get(r.id); });
  };
  compliance.portalSubmit = (grant, id, { version }) => {
    const r = portalRow(grant, id, version); const actor = portalActor(grant); if (!r.compiled_by) throw unprocessable('Record the items first.');
    return transaction(db, () => { db.prepare("UPDATE ctr_sub_compliance SET comp_state = 'SUBMITTED', updated_by = ?, updated_at = ?, version = version + 1 WHERE id = ?").run(actor.user, nowIso(), r.id); audit(actor, 'ctr_sub_compliance', r.id, 'submit', r.company_id, { reason: 'portal' });
      notify(r.company_id, 'ctr.sub.alert', ['role:COMMGR', 'role:HRMGR'], r.doc_no, 'compliance to verify', `${partner(r.subcontractor_id)} compliance for ${r.period} on ${pcode(r.org_project_id)} waits for verification (sent from the portal).`, `/ctr/sub-compliance?id=${r.id}`, `${r.id}.submitted.${r.version}`, { projectId: r.org_project_id });
      return db.prepare('SELECT * FROM ctr_sub_compliance WHERE id = ?').get(r.id); });
  };
  return { subcontractors: { list, workspace, paymentGate, sweep, compliance, waivers, manpower, strength, strengthSweep, ratings, recomputeHold, rate } };
}
