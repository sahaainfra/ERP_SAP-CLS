// PACK-61 (part 25.04, ADR-815): the client's and the consultant's workspace on the external portal. The grant is a project (and, when the
// account is tied to one, a site) of the company: every query is scoped by it and a record outside it answers 404. What they see comes from
// the owning modules — the bills sent to the client (22.04), their certifications, the snags (18.06) and the handovers (26.02); what they send
// back is a review (accept / reject with a note) or, for the consultant, the figures it certified. A return is stored in ptl_reviews and
// announced (event portal.review.returned); the internal team acts on it through the existing certification, QA and handover flows and
// closes it (GET/POST /api/v1/portal/admin/reviews). Nothing is certified, closed or issued from the portal.
import { Router } from 'express';
import { z } from 'zod';
import { writeAudit } from '../../platform/audit/index.js';
import { transaction } from '../../platform/db/index.js';
import { publishEvent } from '../../platform/events/index.js';
import { conflict, forbidden, notFound } from '../../platform/http/errors.js';
import { idempotency } from '../../platform/http/idempotency.js';
import { newPublicId } from '../../platform/identity/tokens.js';
import { parse } from '../../platform/validation/index.js';
import { PACK61_FLAG } from './subcontractor.js';

const rs = (p) => (p == null ? null : p / 100);
const paise = (r) => Math.round(Number(r) * 100);
const idOf = (v) => { const n = Number(v); if (!Number.isSafeInteger(n) || n <= 0) throw notFound('That record is unavailable.'); return n; };
const rupees = z.number().nonnegative().max(1e12).refine((v) => Math.round(v * 100) === Number((v * 100).toFixed(4)), 'At most two decimals');
const review = z.object({ decision: z.enum(['ACCEPT', 'REJECT']), note: z.string().trim().max(2000).optional() }).strict()
  .refine((b) => b.decision === 'ACCEPT' || (b.note ?? '').length >= 5, { message: 'Say why it is rejected (at least 5 characters)', path: ['note'] });
const certification = z.object({ certifiedGross: rupees, certifiedNet: rupees, note: z.string().trim().max(2000).optional() }).strict()
  .refine((b) => b.certifiedNet <= b.certifiedGross, { message: 'The net certified is not more than the gross', path: ['certifiedNet'] });

export function createClientReads(db) {
  const g2 = (g, extra = {}) => ({ companyId: g.companyId, projectId: g.projectId, siteId: g.siteId ?? null, ...extra });
  const inGrant = (alias = 'x') => `${alias}.company_id = @companyId AND ${alias}.org_project_id = @projectId AND (@siteId IS NULL OR ${alias}.org_site_id IS NULL OR ${alias}.org_site_id = @siteId)`;
  const lastCert = (billId) => db.prepare("SELECT * FROM bill_certifications WHERE bill_id = ? AND status = 'APPROVED' AND deleted_at IS NULL ORDER BY id DESC LIMIT 1").get(billId);
  const myReview = (g, entity, id) => db.prepare("SELECT doc_no, decision, status, created_at FROM ptl_reviews WHERE account_id = ? AND entity = ? AND entity_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT 1").get(g.accountId, entity, id);
  const reviewView = (r) => (r ? { reference: r.doc_no, decision: r.decision, status: r.status, at: r.created_at } : null);
  const billView = (g, b) => {
    const c = lastCert(b.id);
    return { id: b.id, billNo: b.bill_no, type: b.bill_type, seqNo: b.seq_no, periodFrom: b.period_from, periodTo: b.period_to, sentOn: b.sent_on,
      gross: rs(b.gross_paise), cumulativeGross: rs(b.cum_gross_paise), gst: rs(b.gst_paise), deductions: rs(b.deductions_paise), net: rs(b.net_paise),
      certification: c ? { certNo: c.cert_no, certDate: c.cert_date, gross: rs(c.certified_gross_paise), net: rs(c.certified_net_paise), difference: rs(c.diff_net_paise) } : null,
      awaitingCertification: !c, myReturn: reviewView(myReview(g, 'CLIENT_BILL', b.id)) };
  };
  const billRow = (g, id) => {
    const b = db.prepare(`SELECT * FROM bill_client_bills x WHERE x.id = @id AND ${inGrant()} AND x.status = 'APPROVED' AND x.client_state = 'SENT' AND x.deleted_at IS NULL`).get(g2(g, { id: idOf(id) }));
    if (!b) throw notFound('That bill is unavailable.');
    return b;
  };
  const snagRow = (g, id) => {
    const s = db.prepare(`SELECT * FROM qa_snags x WHERE x.id = @id AND ${inGrant()} AND x.status IN ('OPEN', 'RECTIFIED', 'CLOSED') AND x.deleted_at IS NULL`).get(g2(g, { id: idOf(id) }));
    if (!s) throw notFound('That snag is unavailable.');
    return s;
  };
  const handoverRow = (g, id) => {
    const h = db.prepare(`SELECT * FROM ho_handovers x WHERE x.id = @id AND ${inGrant()} AND x.status IN ('APPROVED', 'ISSUED') AND x.deleted_at IS NULL`).get(g2(g, { id: idOf(id) }));
    if (!h) throw notFound('That handover is unavailable.');
    return h;
  };
  const snagView = (g, s) => ({ id: s.id, docNo: s.doc_no, unitRef: s.unit_ref, category: s.category, punchClass: s.punch_class, priority: s.priority, description: s.description,
    dueDate: s.due_date, status: s.status, rectifiedOn: s.rectified_on, closedOn: s.closed_on, myReview: reviewView(myReview(g, 'SNAG', s.id)) });
  const handoverView = (g, h) => ({ id: h.id, docNo: h.doc_no, title: h.title, scopeType: h.scope_type, area: h.area_label, plannedOn: h.planned_on, effectiveOn: h.effective_on,
    dlpMonths: h.dlp_months, status: h.status, clientSignedOn: h.client_signed_on, myReview: reviewView(myReview(g, 'HANDOVER', h.id)) });
  return {
    billRow, snagRow, handoverRow,
    dashboard(g) {
      const pj = db.prepare('SELECT code, name FROM org_projects WHERE id = ?').get(g.projectId);
      const bills = db.prepare(`SELECT * FROM bill_client_bills x WHERE ${inGrant()} AND x.status = 'APPROVED' AND x.client_state = 'SENT' AND x.deleted_at IS NULL`).all(g2(g));
      let sent = 0; let certified = 0; let awaiting = 0;
      for (const b of bills) { sent += b.net_paise; const c = lastCert(b.id); if (c) certified += c.certified_net_paise; else awaiting += 1; }
      const snags = db.prepare(`SELECT x.status, x.punch_class, COUNT(*) AS n FROM qa_snags x WHERE ${inGrant()} AND x.status IN ('OPEN', 'RECTIFIED', 'CLOSED') AND x.deleted_at IS NULL GROUP BY x.status, x.punch_class`).all(g2(g));
      const handovers = db.prepare(`SELECT x.status, COUNT(*) AS n FROM ho_handovers x WHERE ${inGrant()} AND x.status IN ('APPROVED', 'ISSUED') AND x.deleted_at IS NULL GROUP BY x.status`).all(g2(g));
      const open = db.prepare("SELECT COUNT(*) AS n FROM ptl_reviews WHERE account_id = ? AND status = 'OPEN' AND deleted_at IS NULL").get(g.accountId).n;
      return { project: { code: pj?.code ?? null, name: pj?.name ?? null },
        bills: { sent: bills.length, sentNet: rs(sent), certifiedNet: rs(certified), awaitingCertification: awaiting },
        snags: snags.map((r) => ({ status: r.status, punchClass: r.punch_class, count: r.n })),
        handovers: handovers.map((r) => ({ status: r.status, count: r.n })), openReturns: open };
    },
    bills(g) {
      return db.prepare(`SELECT * FROM bill_client_bills x WHERE ${inGrant()} AND x.status = 'APPROVED' AND x.client_state = 'SENT' AND x.deleted_at IS NULL ORDER BY x.seq_no DESC, x.id DESC LIMIT 200`)
        .all(g2(g)).map((b) => billView(g, b));
    },
    bill(g, id) { return billView(g, billRow(g, id)); },
    snags(g) {
      return db.prepare(`SELECT * FROM qa_snags x WHERE ${inGrant()} AND x.status IN ('OPEN', 'RECTIFIED', 'CLOSED') AND x.deleted_at IS NULL ORDER BY CASE x.status WHEN 'RECTIFIED' THEN 0 WHEN 'OPEN' THEN 1 ELSE 2 END, x.id LIMIT 500`)
        .all(g2(g)).map((s) => snagView(g, s));
    },
    handovers(g) {
      return db.prepare(`SELECT * FROM ho_handovers x WHERE ${inGrant()} AND x.status IN ('APPROVED', 'ISSUED') AND x.deleted_at IS NULL ORDER BY x.planned_on, x.id LIMIT 200`)
        .all(g2(g)).map((h) => handoverView(g, h));
    },
    myReturns(g) {
      return db.prepare('SELECT * FROM ptl_reviews WHERE account_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT 200').all(g.accountId)
        .map((r) => ({ reference: r.doc_no, entity: r.entity, entityId: r.entity_id, decision: r.decision, certifiedGross: rs(r.certified_gross_paise), certifiedNet: rs(r.certified_net_paise),
          note: r.note, status: r.status, closeNote: r.close_note, at: r.created_at }));
    },
  };
}

export function clientRouter({ db, service, bearer, flags }) {
  const router = Router();
  router.use((_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
  const reads = createClientReads(db);
  const once = idempotency(db, { required: true });
  router.use((req, res, next) => {
    const scope = service.clientConsultantScope(bearer(req));
    if (!flags.isOn({ companyId: scope.companyId }, PACK61_FLAG)) throw notFound('The client and consultant workspace is unavailable.');
    res.locals.grant = scope;
    req.actor = { user: `portal-cli:${scope.accountId}:${scope.companyId}:${scope.projectId}:${scope.siteId}`, companyId: scope.companyId, roles: [] };
    next();
  });
  /** Store a return (review or certification) and announce it; one open return per account and record. */
  const record = (g, req, { entity, row, kind, decision, grossPaise = null, netPaise = null, note = null }) => transaction(db, () => {
    if (db.prepare("SELECT 1 FROM ptl_reviews WHERE account_id = ? AND entity = ? AND entity_id = ? AND status = 'OPEN' AND deleted_at IS NULL").get(g.accountId, entity, row.id)) {
      throw conflict('Your earlier return on this record is still open: the project team has not acted on it yet.');
    }
    const ref = `PRV-${newPublicId()}`; const actor = `portal:${g.accountId}`;
    const id = Number(db.prepare(`INSERT INTO ptl_reviews (company_id, account_id, doc_no, entity, entity_id, kind, decision, certified_gross_paise, certified_net_paise, note,
      project_id, site_id, created_by, source_type, source_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ptl_account', ?)`)
      .run(g.companyId, g.accountId, ref, entity, row.id, kind, decision, grossPaise, netPaise, note, row.org_project_id, row.org_site_id ?? null, actor, String(g.accountId)).lastInsertRowid);
    writeAudit(db, { entity: 'ptl_reviews', entityId: id, action: 'create', actor, companyId: g.companyId, newValues: { entity, entityId: row.id, kind, decision, grossPaise, netPaise } });
    publishEvent(db, { type: 'portal.review.returned', entity: 'ptl_review', entityId: id, actorId: actor, companyId: g.companyId, projectId: row.org_project_id,
      data: { reviewId: id, reference: ref, accountId: g.accountId, role: g.role, entity, entityId: row.id, kind, decision } });
    return { reference: ref, entity, entityId: row.id, kind, decision, status: 'OPEN' };
  });

  router.get('/dashboard', (_req, res) => res.json({ data: reads.dashboard(res.locals.grant) }));
  router.get('/bills', (_req, res) => res.json({ data: reads.bills(res.locals.grant) }));
  router.get('/bills/:id', (req, res) => res.json({ data: reads.bill(res.locals.grant, req.params.id) }));
  router.post('/bills/:id/certification', once, (req, res) => {
    const g = res.locals.grant;
    if (g.role !== 'X-CON') throw forbidden('Only the consultant returns certified figures.');
    const b = parse(certification, req.body); const row = reads.billRow(g, req.params.id);
    res.status(201).json({ data: record(g, req, { entity: 'CLIENT_BILL', row, kind: 'CERTIFICATION', decision: 'CERTIFIED', grossPaise: paise(b.certifiedGross), netPaise: paise(b.certifiedNet), note: b.note ?? null }) });
  });
  router.post('/bills/:id/review', once, (req, res) => {
    const g = res.locals.grant; const b = parse(review, req.body); const row = reads.billRow(g, req.params.id);
    res.status(201).json({ data: record(g, req, { entity: 'CLIENT_BILL', row, kind: 'REVIEW', decision: b.decision, note: b.note ?? null }) });
  });
  router.get('/snags', (_req, res) => res.json({ data: reads.snags(res.locals.grant) }));
  router.post('/snags/:id/review', once, (req, res) => {
    const g = res.locals.grant; const b = parse(review, req.body); const row = reads.snagRow(g, req.params.id);
    if (row.status !== 'RECTIFIED' && b.decision === 'ACCEPT') throw conflict('Only a snag reported rectified is accepted.');
    res.status(201).json({ data: record(g, req, { entity: 'SNAG', row, kind: 'REVIEW', decision: b.decision, note: b.note ?? null }) });
  });
  router.get('/handovers', (_req, res) => res.json({ data: reads.handovers(res.locals.grant) }));
  router.post('/handovers/:id/review', once, (req, res) => {
    const g = res.locals.grant; const b = parse(review, req.body); const row = reads.handoverRow(g, req.params.id);
    res.status(201).json({ data: record(g, req, { entity: 'HANDOVER', row, kind: 'REVIEW', decision: b.decision, note: b.note ?? null }) });
  });
  router.get('/returns', (_req, res) => res.json({ data: reads.myReturns(res.locals.grant) }));
  return router;
}

/** The internal side of the returns (ADR-815): each return is seen and closed by whoever acts on it in the owning flow — the certification
 *  of a client bill (bill.certification.create), the verification of a snag (qa.snag.approve), the sign-off of a handover (ho.sign) — for
 *  its project. Closing records what was done; it changes nothing in the owning record. */
export const RETURN_PERMISSION = { CLIENT_BILL: 'bill.certification.create', SNAG: 'qa.snag.approve', HANDOVER: 'ho.sign' };
const closeBody = z.object({ version: z.number().int().min(1), note: z.string().trim().min(5).max(2000) }).strict();
const listQuery = z.object({ status: z.enum(['OPEN', 'CLOSED']).optional() }).strict();

export function createReturnsAdmin(db, authz) {
  const may = (actor, r) => authz.check(actor, RETURN_PERMISSION[r.entity], { companyId: actor.companyId, projectId: r.project_id, siteId: r.site_id }).allowed;
  const view = (r) => {
    const a = db.prepare('SELECT doc_no, portal_type FROM ptl_accounts WHERE id = ?').get(r.account_id);
    const pj = db.prepare('SELECT code FROM org_projects WHERE id = ?').get(r.project_id);
    return { id: r.id, reference: r.doc_no, account: a?.doc_no ?? null, role: a?.portal_type ?? null, projectCode: pj?.code ?? null, entity: r.entity, entityId: r.entity_id,
      kind: r.kind, decision: r.decision, certifiedGross: rs(r.certified_gross_paise), certifiedNet: rs(r.certified_net_paise), note: r.note, status: r.status,
      closedBy: r.closed_by, closedAt: r.closed_at, closeNote: r.close_note, at: r.created_at, version: r.version };
  };
  return {
    list(actor, query) {
      const q = parse(listQuery, query ?? {});
      return db.prepare('SELECT * FROM ptl_reviews WHERE company_id = ? AND (? IS NULL OR status = ?) AND deleted_at IS NULL ORDER BY id DESC LIMIT 500')
        .all(actor.companyId, q.status ?? null, q.status ?? null).filter((r) => may(actor, r)).map(view);
    },
    close(actor, id, body) {
      const b = parse(closeBody, body);
      const r = db.prepare('SELECT * FROM ptl_reviews WHERE id = ? AND company_id = ? AND deleted_at IS NULL').get(idOf(id), actor.companyId);
      if (!r || !may(actor, r)) throw notFound('That return does not exist.');
      if (r.version !== b.version) throw conflict('The return has changed; reload it.');
      if (r.status !== 'OPEN') throw conflict('The return is closed already.');
      return transaction(db, () => {
        db.prepare("UPDATE ptl_reviews SET status = 'CLOSED', closed_by = ?, closed_at = ?, close_note = ?, updated_by = ?, updated_at = ?, version = version + 1 WHERE id = ?")
          .run(actor.user, new Date().toISOString(), b.note, actor.user, new Date().toISOString(), r.id);
        writeAudit(db, { entity: 'ptl_reviews', entityId: r.id, action: 'close', actor: actor.user, companyId: r.company_id, oldValues: { status: 'OPEN' }, newValues: { status: 'CLOSED', note: b.note } });
        return view(db.prepare('SELECT * FROM ptl_reviews WHERE id = ?').get(r.id));
      });
    },
  };
}
