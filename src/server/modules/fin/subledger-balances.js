// Amounts in paise at the end of the requested day. Keep historical checks independent
// of subsequent bank returns, receipt cancellations and allocations to older invoices.
export function payableAt(db, companyId, asOf) {
  return db.prepare(`
    WITH bills AS (
      SELECT id, net_payable_paise, adjusted_paise, paid_paise FROM ap_bills
      WHERE company_id = :companyId AND status = 'APPROVED' AND deleted_at IS NULL
        AND bill_source != 'EXPENSE_CLAIM' AND bill_date <= :asOf
    ), payments AS (
      SELECT p.amount_paise, p.released_on, p.pay_status, reversal.voucher_date AS reversed_on
      FROM pmt_payments p
      JOIN pmt_proposal_lines l ON l.id = p.line_id AND l.company_id = p.company_id
      JOIN bills b ON b.id = l.ap_bill_id
      LEFT JOIN fin_journals j ON j.id = p.journal_id AND j.company_id = p.company_id
      LEFT JOIN fin_journals reversal ON reversal.id = j.reversed_by_id AND reversal.company_id = p.company_id
      WHERE p.company_id = :companyId AND p.deleted_at IS NULL AND l.line_kind = 'BILL'
    )
    SELECT (SELECT COALESCE(SUM(net_payable_paise - adjusted_paise - paid_paise), 0) FROM bills)
      + (SELECT COALESCE(SUM(amount_paise), 0) FROM payments
          WHERE released_on > :asOf AND pay_status IN ('PENDING', 'PAID'))
      - (SELECT COALESCE(SUM(amount_paise), 0) FROM payments
          WHERE released_on <= :asOf AND reversed_on > :asOf AND pay_status IN ('FAILED', 'CANCELLED'))
      + (SELECT COALESCE(SUM(a.amount_paise), 0) FROM ap_bill_adjustments a JOIN bills b ON b.id = a.bill_id
          WHERE a.company_id = :companyId AND a.deleted_at IS NULL AND a.adjusted_on > :asOf)
      - (SELECT COALESCE(SUM(total_paise), 0) FROM ap_debit_notes
          WHERE company_id = :companyId AND status = 'APPROVED' AND deleted_at IS NULL AND note_date <= :asOf)
      + (SELECT COALESCE(SUM(a.amount_paise), 0) FROM ap_bill_adjustments a JOIN bills b ON b.id = a.bill_id
          WHERE a.company_id = :companyId AND a.adj_kind = 'DEBIT_NOTE' AND a.deleted_at IS NULL AND a.adjusted_on <= :asOf)
      AS balance
  `).get({ companyId, asOf }).balance;
}

export function receivableAt(db, companyId, asOf) {
  // A subsequently cancelled receipt still reduces the balance on dates before
  // its reversal journal. A cancelled draft never had a posted journal.
  return db.prepare(`
    SELECT (SELECT COALESCE(SUM(amount_paise), 0) FROM ar_invoices
      WHERE company_id = :companyId AND status = 'APPROVED' AND deleted_at IS NULL AND invoice_date <= :asOf)
    - (SELECT COALESCE(SUM(r.amount_paise + r.tds_paise + r.gst_tds_paise + r.retention_paise + r.other_ded_paise), 0)
      FROM ar_receipts r LEFT JOIN fin_journals j ON j.id = r.journal_id AND j.company_id = r.company_id
      LEFT JOIN fin_journals reversal ON reversal.id = j.reversed_by_id AND reversal.company_id = r.company_id
      WHERE r.company_id = :companyId AND r.deleted_at IS NULL AND r.receipt_date <= :asOf
        AND (r.status = 'APPROVED' OR (r.status = 'CANCELLED' AND reversal.voucher_date > :asOf)))
    - (SELECT COALESCE(SUM(total_paise), 0) FROM ar_credit_notes
      WHERE company_id = :companyId AND status = 'APPROVED' AND deleted_at IS NULL AND note_date <= :asOf)
    - (SELECT COALESCE(SUM(amount_paise), 0) FROM ar_writeoffs
      WHERE company_id = :companyId AND status = 'APPROVED' AND deleted_at IS NULL AND writeoff_date <= :asOf)
    AS balance
  `).get({ companyId, asOf }).balance;
}
