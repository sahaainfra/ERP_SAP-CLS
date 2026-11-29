// PACK-30: the arithmetic of a client running-account bill, from figures only (no database), so the bill (clientbill.js) and the
// golden output `bill.client_ra_bill` work out the same numbers. Amounts are integer paise (ADR-14). Every percentage goes through
// `pctOf(basePaise, pct, field)`, which the caller binds to the calculation engine (formula `est.percent_amount`, trace kept with the bill).

/** Retention on the value of work, limited to the cap (a share of the contract value) less what earlier bills retained. */
export function retentionOf({ gross, contractPaise, retentionBp, retentionCapBp = 0, retainedBefore = 0, pctOf }) {
  if (!(retentionBp > 0)) return null;
  const r = pctOf(gross, retentionBp / 100, 'retention'); let amount = r.paise; let note = `${retentionBp / 100}% of the value of work`;
  if (retentionCapBp > 0) {
    const cap = Math.round((contractPaise * retentionCapBp) / 10000);
    if (retainedBefore + amount > cap) { amount = Math.max(0, cap - retainedBefore); note += `; limited to the cap of ${retentionCapBp / 100}% of the contract value`; }
  }
  return { basis: gross, pct: retentionBp / 100, amount, note, calc: r.formula };
}

/**
 * The mobilisation (and plant) advance recovered by this bill: the advances are recovered in proportion to the value billed inside the band
 * recoveryStartPct..recoveryEndPct of the contract value, never more than is outstanding.
 */
export function advanceRecoveryOf({ gross, prevGross, contractPaise, advanceTotal, advanceOutstanding, recoveryStartPct = 0, recoveryEndPct = 0 }) {
  if (!(advanceOutstanding > 0 && contractPaise > 0 && gross > 0)) return null;
  const lo = Math.round((recoveryStartPct / 100) * contractPaise); const hi = recoveryEndPct > 0 ? Math.round((recoveryEndPct / 100) * contractPaise) : contractPaise;
  const from = Math.max(prevGross, lo); const to = Math.min(prevGross + gross, hi); const covered = Math.max(0, to - from);
  const amount = hi > lo ? Math.min(advanceOutstanding, Math.round((advanceTotal * covered) / (hi - lo))) : 0;
  return { basis: covered, pct: null, amount, band: [recoveryStartPct, recoveryEndPct || 100] };
}

/** The statutory deductions: BOCW cess on the value of work; income-tax TDS (section 194C) and GST-TDS on the taxable value. */
export function statutoryOf({ gross, taxable, cessPct = 0, tdsPct = 0, gstTdsPct = 0, pctOf }) {
  const out = [];
  if (cessPct > 0) { const r = pctOf(gross, cessPct, 'cess'); out.push({ kind: 'CESS', basis: gross, pct: cessPct, amount: r.paise, note: `${cessPct}% of the value of work`, calc: r.formula }); }
  if (tdsPct > 0) { const r = pctOf(taxable, tdsPct, 'tds'); out.push({ kind: 'TDS', basis: taxable, pct: tdsPct, amount: r.paise, note: `${tdsPct}% of the taxable value (section 194C)`, calc: r.formula }); }
  if (gstTdsPct > 0) { const r = pctOf(taxable, gstTdsPct, 'gst_tds'); out.push({ kind: 'GST_TDS', basis: taxable, pct: gstTdsPct, amount: r.paise, note: `${gstTdsPct}% of the taxable value`, calc: r.formula }); }
  return out;
}

/** Value in paise of a quantity (thousandths) at a rate (ten-thousandths of a rupee): qty_th / 1000 x rate_x4 / 10000 x 100. */
export const valueOf = (qtyTh, rateX4) => Math.round((qtyTh * rateX4) / 100000);

/**
 * Secured advance on materials brought to site and not yet built in (CPWD practice): this bill pays `pct`% of the value of the materials
 * listed, and recovers in full the secured advance still outstanding from the earlier bills (the materials are then built in or listed again).
 */
export function securedAdvanceOf({ materials = [], pct = 0, outstandingBefore = 0, pctOf }) {
  const lines = materials.map((m) => ({ description: m.description, uom: m.uom ?? '', qtyTh: m.qtyTh, rateX4: m.rateX4, valuePaise: valueOf(m.qtyTh, m.rateX4) }));
  const value = lines.reduce((n, x) => n + x.valuePaise, 0);
  const r = value > 0 && pct > 0 ? pctOf(value, pct, 'secured_advance') : { paise: 0, formula: null };
  return { lines, value, pct, paid: r.paise, calc: r.formula, recovered: Math.max(0, outstandingBefore) };
}

/** The net payable: taxable value plus GST plus the secured advance paid, less every deduction. */
export const netOf = ({ taxable, gst, securedPaid = 0, deductionsTotal }) => taxable + gst + securedPaid - deductionsTotal;
