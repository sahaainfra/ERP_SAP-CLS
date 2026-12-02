import { isEnabled } from '../core/feature-flags/service.js';

/**
 * PACK-69 (ADR-823, ff.close.pack69): the closeout read against Billing (22.x) and Finance (23.x), the owners of the money.
 *  - The final account agreed with the client against what the client has certified to date (approved certifications, gross): the
 *    difference is what is still to be certified (a final bill) or was certified beyond the agreement.
 *  - Retention and security deposits from the retention ledger of Billing (22.07), per party and kind: deducted, released, balance, and the
 *    release requests still in progress.
 *  - Open payables (AP bills not yet paid or adjusted, and bills not yet approved) and open receivables (AR invoices not yet received,
 *    credited or written off) of the project.
 * With the flag on, four automatic checks join the closeout's readiness; each section is shown only to who may see its source (bill or
 * finance permission); the checks themselves say counts, never amounts.
 */
export const CLOSE_FIN_FLAG = 'ff.close.pack69';
export const FIN_AUTO = ['FINAL_ACCOUNT_CERTIFIED', 'RETENTION_SETTLED', 'PAYABLES_SETTLED', 'RECEIVABLES_SETTLED'];
export const FIN_AUTO_TITLE = {
  FINAL_ACCOUNT_CERTIFIED: 'The final account certified in full by the client (22.03)',
  RETENTION_SETTLED: 'No retention or security deposit held, no release in progress (22.07)',
  PAYABLES_SETTLED: 'No payable of the project open (23.03)',
  RECEIVABLES_SETTLED: 'No receivable of the project open (23.05)',
};
const rs = (p) => (p == null ? null : (p / 100).toFixed(2));

export function createFinLinks({ db }) {
  const has = (t) => Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t));
  const on = (companyId) => isEnabled(db, CLOSE_FIN_FLAG, { companyId });

  function figures(c) {
    const pid = c.org_project_id; const co = c.company_id;
    const cert = has('bill_certifications') ? db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(certified_gross_paise), 0) AS gross, COALESCE(SUM(certified_net_paise), 0) AS net FROM bill_certifications WHERE company_id = ? AND org_project_id = ? AND status = 'APPROVED' AND deleted_at IS NULL").get(co, pid) : { n: 0, gross: 0, net: 0 };
    const finalAccount = c.final_account_paise;
    const retention = has('bill_retention_ledger') ? db.prepare("SELECT party_type, kind, COALESCE(SUM(CASE WHEN txn_type = 'RELEASED' THEN 0 ELSE amount_paise END), 0) AS deducted, COALESCE(SUM(CASE WHEN txn_type = 'RELEASED' THEN amount_paise ELSE 0 END), 0) AS released FROM bill_retention_ledger WHERE company_id = ? AND org_project_id = ? AND deleted_at IS NULL GROUP BY party_type, kind ORDER BY party_type, kind").all(co, pid).map((r) => ({ partyType: r.party_type, kind: r.kind, deducted: r.deducted, released: r.released, balance: r.deducted - r.released })) : [];
    const releasesOpen = has('bill_releases') ? db.prepare("SELECT COUNT(*) AS n FROM bill_releases WHERE company_id = ? AND org_project_id = ? AND status IN ('DRAFT', 'SUBMITTED', 'RETURNED') AND deleted_at IS NULL").get(co, pid).n : 0;
    const ap = has('ap_bills') ? db.prepare("SELECT SUM(status = 'APPROVED' AND net_payable_paise - paid_paise - adjusted_paise > 0) AS open, COALESCE(SUM(CASE WHEN status = 'APPROVED' AND net_payable_paise - paid_paise - adjusted_paise > 0 THEN net_payable_paise - paid_paise - adjusted_paise ELSE 0 END), 0) AS outstanding, SUM(status IN ('DRAFT', 'SUBMITTED', 'RETURNED')) AS pending FROM ap_bills WHERE company_id = ? AND org_project_id = ? AND deleted_at IS NULL").get(co, pid) : { open: 0, outstanding: 0, pending: 0 };
    const ar = has('ar_invoices') ? db.prepare("SELECT SUM(status = 'APPROVED' AND amount_paise - received_paise - credited_paise - written_off_paise > 0) AS open, COALESCE(SUM(CASE WHEN status = 'APPROVED' AND amount_paise - received_paise - credited_paise - written_off_paise > 0 THEN amount_paise - received_paise - credited_paise - written_off_paise ELSE 0 END), 0) AS outstanding, SUM(status IN ('DRAFT', 'SUBMITTED', 'RETURNED')) AS pending FROM ar_invoices WHERE company_id = ? AND org_project_id = ? AND deleted_at IS NULL").get(co, pid) : { open: 0, outstanding: 0, pending: 0 };
    return { cert, finalAccount, retention, releasesOpen, ap: { open: ap.open ?? 0, outstanding: ap.outstanding, pending: ap.pending ?? 0 }, ar: { open: ar.open ?? 0, outstanding: ar.outstanding, pending: ar.pending ?? 0 } };
  }

  /** The four automatic checks; their notes carry counts, not amounts (the checklist is seen by every reader of the closeout). */
  function checks(c) {
    const f = figures(c); const held = f.retention.filter((r) => r.balance !== 0).length;
    return {
      FINAL_ACCOUNT_CERTIFIED: { ok: f.finalAccount != null && f.cert.gross === f.finalAccount, detail: f.finalAccount == null ? 'final account not recorded' : f.cert.gross === f.finalAccount ? `${f.cert.n} certification(s) make up the final account` : f.cert.gross < f.finalAccount ? `${f.cert.n} certification(s) fall short of the final account` : `${f.cert.n} certification(s) exceed the final account` },
      RETENTION_SETTLED: { ok: held === 0 && f.releasesOpen === 0, detail: `${held} retention or deposit balance(s) held; ${f.releasesOpen} release request(s) in progress` },
      PAYABLES_SETTLED: { ok: f.ap.open === 0 && f.ap.pending === 0, detail: `${f.ap.open} payable(s) open; ${f.ap.pending} bill(s) not yet approved` },
      RECEIVABLES_SETTLED: { ok: f.ar.open === 0 && f.ar.pending === 0, detail: `${f.ar.open} receivable(s) open; ${f.ar.pending} invoice(s) not yet approved` },
    };
  }

  /** GET /close/closures/:id/financial-links: the figures, each section only for who may see its source. */
  function view(actor, c, may) {
    const f = figures(c); const pid = c.org_project_id; const hidden = { hidden: true };
    const ck = checks(c);
    return {
      closureId: c.id, projectId: pid,
      billing: may(actor, 'bill.certification.view', pid) ? { certifications: f.cert.n, certifiedGross: rs(f.cert.gross), certifiedNet: rs(f.cert.net), finalAccount: rs(f.finalAccount), toCertify: f.finalAccount == null ? null : rs(f.finalAccount - f.cert.gross) } : hidden,
      retention: may(actor, 'bill.retention.view', pid) ? { rows: f.retention.map((r) => ({ partyType: r.partyType, kind: r.kind, deducted: rs(r.deducted), released: rs(r.released), balance: rs(r.balance) })), releasesInProgress: f.releasesOpen, link: `/bill/retention?projectId=${pid}` } : hidden,
      payables: may(actor, 'fin.bill.view', pid) ? { open: f.ap.open, outstanding: rs(f.ap.outstanding), notApproved: f.ap.pending } : hidden,
      receivables: may(actor, 'fin.invoice.view', pid) ? { open: f.ar.open, outstanding: rs(f.ar.outstanding), notApproved: f.ar.pending } : hidden,
      checks: FIN_AUTO.map((code) => ({ code, title: FIN_AUTO_TITLE[code], ok: ck[code].ok, note: ck[code].detail })),
    };
  }
  return { on, figures, checks, view };
}
