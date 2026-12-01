// PACK-61 (parts 25.03, ADR-815): the subcontractor's workspace on the external portal. Every query is scoped by the portal grant — the company,
// the partner (the subcontractor of record: ctr_work_orders.subcontractor_id, bill_sub_*.subcontractor_id, qa_snags.responsible_id,
// lab_workers.contractor_id) and, when the account is tied to one, the project and the site. A record outside the grant answers 404, never
// 403, so its existence is not disclosed. Writes go through the owning module (bill measurement sign, ctr compliance, qa snag rectification)
// with their own rules; nothing here approves, verifies or posts.
// Money is paise inside and rupees out; quantities x1000 inside.
import { Router } from 'express';
import { z } from 'zod';
import { notFound, unauthorized } from '../../platform/http/errors.js';
import { idempotency } from '../../platform/http/idempotency.js';
import { parse } from '../../platform/validation/index.js';
import { billOf } from '../bill/index.js';
import { ctrOf } from '../ctr/index.js';
import { qaOf } from '../qa/index.js';
import { attachSupplierFiles, createSupplierFiles } from './supplier-files.js';

export const PACK61_FLAG = 'ff.portal.pack61';
const rs = (p) => (p == null ? null : p / 100);
const qty = (t) => (t == null ? null : t / 1000);
const json = (s, d) => { try { return JSON.parse(s ?? ''); } catch { return d; } };
const idOf = (v) => { const n = Number(v); if (!Number.isSafeInteger(n) || n <= 0) throw notFound('That record is unavailable.'); return n; };

const versioned = z.object({ version: z.number().int().min(1) }).strict();
const item = z.object({
  code: z.enum(['CLRA', 'PF', 'ESI', 'WAGE_REG', 'WC_INSURANCE', 'GST_RETURN', 'BOCW']),
  status: z.enum(['OK', 'MISSING', 'NA']),
  ref: z.string().trim().max(120).nullable().optional(),
  validUntil: z.iso.date().nullable().optional(),
  note: z.string().trim().max(500).nullable().optional(),
}).strict();
const complianceItems = versioned.extend({ items: z.array(item).min(1).max(7) });
const rectified = versioned.extend({ note: z.string().trim().max(1000).optional(), fileIds: z.array(z.number().int().positive()).min(1).max(5) });

/** The reads of the subcontractor workspace (projections of the owning tables, scoped by the grant). */
export function createSubcontractorReads(db) {
  // project and site of the grant: a row with no site is visible to an account tied to a site of its project
  const inGrant = (g, alias = 'x') => `${alias}.company_id = @companyId AND (@projectId IS NULL OR ${alias}.org_project_id = @projectId) AND (@siteId IS NULL OR ${alias}.org_site_id IS NULL OR ${alias}.org_site_id = @siteId)`;
  const p = (g, extra = {}) => ({ companyId: g.companyId, partnerId: g.partnerId, projectId: g.projectId ?? null, siteId: g.siteId ?? null, ...extra });
  const project = (id) => db.prepare('SELECT code, name FROM org_projects WHERE id = ?').get(id);
  const woView = (w) => {
    const pj = project(w.org_project_id);
    const billed = db.prepare("SELECT COALESCE(SUM(gross_paise), 0) AS g FROM bill_sub_bills WHERE wo_id = ? AND status = 'APPROVED' AND deleted_at IS NULL").get(w.id).g;
    return { id: w.id, woNo: w.wo_no, title: w.title, projectCode: pj?.code ?? null, projectName: pj?.name ?? null, state: w.wo_state, startDate: w.start_date, endDate: w.end_date,
      value: rs(w.value_paise), billedApproved: rs(billed), retentionPct: w.retention_bp / 100, paymentDays: w.payment_days, amendmentNo: w.amendment_no, version: w.version };
  };
  const woRow = (g, id) => {
    const w = db.prepare(`SELECT * FROM ctr_work_orders x WHERE x.id = @id AND x.subcontractor_id = @partnerId AND ${inGrant(g)} AND x.wo_state IN ('ISSUED', 'ACCEPTED', 'CLOSED') AND x.deleted_at IS NULL`).get(p(g, { id: idOf(id) }));
    if (!w) throw notFound('That work order is unavailable.');
    return w;
  };
  const measView = (m) => {
    const it = db.prepare('SELECT line_no, description, uom FROM ctr_wo_items WHERE id = ?').get(m.wo_item_id);
    const wo = db.prepare('SELECT wo_no FROM ctr_work_orders WHERE id = ?').get(m.wo_id);
    return { id: m.id, docNo: m.doc_no, woId: m.wo_id, woNo: wo?.wo_no ?? null, item: it ? `${it.line_no}. ${it.description}` : null, uom: it?.uom ?? null, description: m.description,
      quantity: qty(m.qty_th), measuredOn: m.measured_on, status: m.meas_status, signedBy: m.sub_signer, signedOn: m.sub_signed_on, signMethod: m.sign_method,
      verifiedOn: m.verified_on, billed: m.bill_id != null, canSign: m.meas_status === 'RECORDED', version: m.version };
  };
  const billView = (b, detail = false) => {
    const wo = db.prepare('SELECT wo_no FROM ctr_work_orders WHERE id = ?').get(b.wo_id);
    const o = { id: b.id, billNo: b.bill_no, woId: b.wo_id, woNo: wo?.wo_no ?? null, type: b.bill_type, seqNo: b.seq_no, periodFrom: b.period_from, periodTo: b.period_to,
      gross: rs(b.gross_paise), cumulativeGross: rs(b.cum_gross_paise), gst: rs(b.gst_paise), tds: rs(b.tds_paise), deductions: rs(b.deductions_paise), net: rs(b.net_paise),
      status: b.status, paymentState: b.payable_state, complianceOk: b.compliance_ok === 1 };
    if (detail) {
      o.deductionLines = json(b.deductions_json, []).map((d) => ({ kind: d.kind, label: d.label, amount: rs(d.amount) }));
      o.items = db.prepare('SELECT * FROM bill_sub_bill_items WHERE bill_id = ? AND deleted_at IS NULL ORDER BY line_no').all(b.id)
        .map((i) => ({ lineNo: i.line_no, description: i.description, uom: i.uom, rate: i.rate_x4 / 10000, previousQuantity: qty(i.prev_qty_th), thisQuantity: qty(i.this_qty_th), cumulativeQuantity: qty(i.cum_qty_th), thisAmount: rs(i.this_amount_paise), cumulativeAmount: rs(i.cum_amount_paise) }));
    }
    return o;
  };
  const compView = (c, detail = false) => {
    const pj = project(c.org_project_id);
    const o = { id: c.id, docNo: c.doc_no, projectCode: pj?.code ?? null, period: c.period, dueDate: c.due_date, state: c.comp_state, missingMandatory: c.missing_mandatory,
      scorePct: c.score_bp == null ? null : c.score_bp / 100, verifyNote: c.comp_state === 'RETURNED' ? c.verify_note : null, canEdit: ['OPEN', 'RETURNED'].includes(c.comp_state), version: c.version };
    if (detail) o.items = json(c.items_json, []).map((i) => ({ code: i.code, status: i.status, ref: i.ref ?? null, validUntil: i.validUntil ?? null, note: i.note ?? null }));
    return o;
  };
  const snagView = (s) => {
    const pj = project(s.org_project_id);
    return { id: s.id, docNo: s.doc_no, projectCode: pj?.code ?? null, unitRef: s.unit_ref, category: s.category, punchClass: s.punch_class, priority: s.priority,
      description: s.description, dueDate: s.due_date, status: s.status, rectifiedOn: s.rectified_on, reopenCount: s.reopen_count,
      afterPhotos: json(s.after_photos_json, []).length, canRectify: s.status === 'OPEN', version: s.version };
  };
  return {
    workOrders(g) {
      return db.prepare(`SELECT * FROM ctr_work_orders x WHERE x.subcontractor_id = @partnerId AND ${inGrant(g)} AND x.wo_state IN ('ISSUED', 'ACCEPTED', 'CLOSED') AND x.deleted_at IS NULL ORDER BY x.id DESC LIMIT 200`)
        .all(p(g)).map(woView);
    },
    workOrder(g, id) {
      const w = woRow(g, id);
      return { ...woView(w), scope: w.scope_text, items: db.prepare('SELECT * FROM ctr_wo_items WHERE wo_id = ? AND deleted_at IS NULL ORDER BY line_no').all(w.id)
        .map((i) => ({ lineNo: i.line_no, description: i.description, uom: i.uom, quantity: qty(i.qty_th), rate: i.rate_x4 / 10000, amount: rs(i.amount_paise), executed: qty(i.executed_qty_th), billed: qty(i.billed_qty_th) })) };
    },
    measurements(g, /** @type {{ woId?: unknown }} */ { woId } = {}) {
      const wo = woId == null ? null : woRow(g, woId).id;
      return db.prepare(`SELECT * FROM bill_sub_measurements x WHERE x.subcontractor_id = @partnerId AND ${inGrant(g)} AND x.meas_status <> 'CANCELLED' AND x.deleted_at IS NULL AND (@wo IS NULL OR x.wo_id = @wo) ORDER BY x.id DESC LIMIT 200`)
        .all(p(g, { wo })).map(measView);
    },
    measurement(g, id) {
      const m = db.prepare(`SELECT * FROM bill_sub_measurements x WHERE x.id = @id AND x.subcontractor_id = @partnerId AND ${inGrant(g)} AND x.deleted_at IS NULL`).get(p(g, { id: idOf(id) }));
      if (!m) throw notFound('That measurement is unavailable.');
      return measView(m);
    },
    measView,
    bills(g) {
      return db.prepare(`SELECT * FROM bill_sub_bills x WHERE x.subcontractor_id = @partnerId AND ${inGrant(g)} AND x.status NOT IN ('DRAFT', 'CANCELLED') AND x.deleted_at IS NULL ORDER BY x.id DESC LIMIT 200`)
        .all(p(g)).map((b) => billView(b));
    },
    bill(g, id) {
      const b = db.prepare(`SELECT * FROM bill_sub_bills x WHERE x.id = @id AND x.subcontractor_id = @partnerId AND ${inGrant(g)} AND x.status NOT IN ('DRAFT', 'CANCELLED') AND x.deleted_at IS NULL`).get(p(g, { id: idOf(id) }));
      if (!b) throw notFound('That bill is unavailable.');
      return billView(b, true);
    },
    /** The statement of account from the approved bills: per bill and in total, the gross, each kind of deduction and the net, and whether the
     *  payable is posted. Payments made against the payables are not shown yet (D-940). */
    statement(g) {
      const rows = db.prepare(`SELECT * FROM bill_sub_bills x WHERE x.subcontractor_id = @partnerId AND ${inGrant(g)} AND x.status = 'APPROVED' AND x.deleted_at IS NULL ORDER BY x.wo_id, x.seq_no`).all(p(g));
      const byKind = {}; let gross = 0; let net = 0; let ded = 0;
      for (const b of rows) {
        gross += b.gross_paise; net += b.net_paise; ded += b.deductions_paise;
        for (const d of json(b.deductions_json, [])) byKind[d.kind] = { label: d.label, amount: (byKind[d.kind]?.amount ?? 0) + d.amount };
      }
      return { bills: rows.map((b) => billView(b)), totals: { gross: rs(gross), deductions: rs(ded), net: rs(net),
        byKind: Object.entries(byKind).map(([kind, v]) => ({ kind, label: v.label, amount: rs(v.amount) })) }, paymentsIncluded: false };
    },
    compliance(g) {
      return db.prepare(`SELECT * FROM ctr_sub_compliance x WHERE x.subcontractor_id = @partnerId AND ${inGrant(g)} AND x.deleted_at IS NULL ORDER BY x.period DESC, x.id DESC LIMIT 200`)
        .all(p(g)).map((c) => compView(c));
    },
    complianceRecord(g, id) {
      const c = db.prepare(`SELECT * FROM ctr_sub_compliance x WHERE x.id = @id AND x.subcontractor_id = @partnerId AND ${inGrant(g)} AND x.deleted_at IS NULL`).get(p(g, { id: idOf(id) }));
      if (!c) throw notFound('That compliance record is unavailable.');
      return compView(c, true);
    },
    compView,
    /** The workers registered for the subcontractor (approved records), and the labour strength it committed. No identity numbers are shown. */
    workers(g) {
      const workers = db.prepare(`SELECT worker_code, name, trade_code, skill_category, worker_status, induction_status, medical_valid_until, card_issued_at FROM lab_workers x
        WHERE x.company_id = @companyId AND x.contractor_id = @partnerId AND x.status = 'APPROVED' AND x.deleted_at IS NULL
          AND (@projectId IS NULL OR x.project_id IS NULL OR x.project_id = @projectId) ORDER BY x.name LIMIT 1000`).all({ companyId: g.companyId, partnerId: g.partnerId, projectId: g.projectId ?? null })
        .map((w) => ({ code: w.worker_code, name: w.name, trade: w.trade_code, skill: w.skill_category, status: w.worker_status, induction: w.induction_status,
          medicalValidUntil: w.medical_valid_until, cardIssued: w.card_issued_at != null }));
      const manpower = db.prepare(`SELECT x.*, pj.code AS project_code FROM ctr_sub_manpower x JOIN org_projects pj ON pj.id = x.org_project_id
        WHERE x.company_id = @companyId AND x.subcontractor_id = @partnerId AND (@projectId IS NULL OR x.org_project_id = @projectId) AND x.deleted_at IS NULL ORDER BY x.from_date DESC LIMIT 200`).all({ companyId: g.companyId, partnerId: g.partnerId, projectId: g.projectId ?? null })
        .map((m) => ({ projectCode: m.project_code, trade: m.trade_code, committed: m.committed, fromDate: m.from_date, toDate: m.to_date }));
      return { workers, manpower };
    },
    snags(g) {
      return db.prepare(`SELECT * FROM qa_snags x WHERE x.responsible_type = 'SUBCONTRACTOR' AND x.responsible_id = @partnerId AND ${inGrant(g)} AND x.status IN ('OPEN', 'RECTIFIED', 'CLOSED') AND x.deleted_at IS NULL ORDER BY CASE x.status WHEN 'OPEN' THEN 0 WHEN 'RECTIFIED' THEN 1 ELSE 2 END, x.due_date, x.id LIMIT 500`)
        .all(p(g)).map(snagView);
    },
    snagView,
  };
}

export function subcontractorRouter({ db, service, bearer, flags }) {
  const router = Router();
  router.use((_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
  const reads = createSubcontractorReads(db);
  const files = createSupplierFiles(db);
  const once = idempotency(db, { required: true });
  const grantOf = (req) => {
    const scope = service.subcontractorScope(bearer(req));
    if (!flags.isOn({ companyId: scope.companyId }, PACK61_FLAG)) throw notFound('The subcontractor workspace is unavailable.');
    return scope;
  };
  const authenticate = (req, res, next) => {
    const scope = grantOf(req);
    res.locals.grant = scope;
    // the key of idempotency and the files' owner follow the external grant; no internal permission is assigned
    req.actor = { user: `portal-sub:${scope.accountId}:${scope.companyId}:${scope.partnerId}:${scope.projectId}:${scope.siteId}`, companyId: scope.companyId, roles: [] };
    next();
  };
  const signer = (g) => db.prepare('SELECT c.name FROM ptl_accounts a JOIN mdm_partner_contacts c ON c.id = a.contact_id WHERE a.id = ?').get(g.accountId)?.name ?? `Portal account ${g.accountId}`;
  const owner = (get, what) => { const s = get(); if (!s) throw notFound(`${what} is unavailable.`); return s; };
  router.use(authenticate);

  router.get('/work-orders', (_req, res) => res.json({ data: reads.workOrders(res.locals.grant) }));
  router.get('/work-orders/:id', (req, res) => res.json({ data: reads.workOrder(res.locals.grant, req.params.id) }));
  router.get('/measurements', (req, res) => res.json({ data: reads.measurements(res.locals.grant, { woId: req.query.woId }) }));
  router.post('/measurements/:id/sign', once, (req, res) => {
    const g = res.locals.grant; const { version } = parse(versioned, req.body);
    const subMeasures = owner(() => billOf(db)?.svc.subMeasures, 'Measurement signing');
    res.json({ data: reads.measView(subMeasures.portalSign(g, idOf(req.params.id), { version, signer: signer(g) })) });
  });
  router.get('/bills', (_req, res) => res.json({ data: reads.bills(res.locals.grant) }));
  router.get('/bills/:id', (req, res) => res.json({ data: reads.bill(res.locals.grant, req.params.id) }));
  router.get('/statement', (_req, res) => res.json({ data: reads.statement(res.locals.grant) }));
  router.get('/compliance', (_req, res) => res.json({ data: reads.compliance(res.locals.grant) }));
  router.get('/compliance/:id', (req, res) => res.json({ data: reads.complianceRecord(res.locals.grant, req.params.id) }));
  router.put('/compliance/:id/items', (req, res) => {
    const b = parse(complianceItems, req.body);
    const compliance = owner(() => ctrOf(db)?.svc.subcontractors?.compliance, 'Compliance');
    res.json({ data: reads.compView(compliance.portalSave(res.locals.grant, idOf(req.params.id), b), true) });
  });
  router.post('/compliance/:id/submit', once, (req, res) => {
    const b = parse(versioned, req.body);
    const compliance = owner(() => ctrOf(db)?.svc.subcontractors?.compliance, 'Compliance');
    res.json({ data: reads.compView(compliance.portalSubmit(res.locals.grant, idOf(req.params.id), b), true) });
  });
  router.get('/workers', (_req, res) => res.json({ data: reads.workers(res.locals.grant) }));
  router.get('/snags', (_req, res) => res.json({ data: reads.snags(res.locals.grant) }));
  // after-photographs: staged against the portal account (scanned like every upload), then adopted by the snag inside its transaction
  router.post('/uploads', async (req, res) => {
    const scope = res.locals.grant;
    const uploaded = await files.upload(req, scope, () => {
      if (JSON.stringify(grantOf(req)) !== JSON.stringify(scope)) throw unauthorized('Sign in again to upload this file.');
    });
    res.status(201).json({ data: uploaded });
  });
  router.get('/uploads/:id', (req, res) => res.json({ data: files.status(req.actor, res.locals.grant, idOf(req.params.id)) }));
  router.post('/snags/:id/rectified', once, (req, res) => {
    const g = res.locals.grant; const b = parse(rectified, req.body);
    const snags = owner(() => qaOf(db)?.sgv?.snags, 'Snags');
    const row = snags.portalRectify(g, idOf(req.params.id), { version: b.version, note: b.note }, (target) => {
      attachSupplierFiles(db, g, req.actor, b.fileIds, target);
      return b.fileIds;
    });
    res.json({ data: reads.snagView(row) });
  });
  return router;
}
