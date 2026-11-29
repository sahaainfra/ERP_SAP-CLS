// PACK-30: golden output of the client RA bill. Three running-account bills of one contract, worked out by the same arithmetic as the bill
// (src/server/modules/bill/ra-calc.js) and the same engine formulas (est.percent_amount, tax.gst_split): previous + this = cumulative per item;
// retention with its cap; mobilisation advance recovered in its band; secured advance on materials paid by one bill and recovered by the next;
// BOCW cess; income-tax TDS (194C) and GST-TDS; GST; net payable. Amounts are paise.
import { DatabaseSync } from 'node:sqlite';
import { migrateUp } from '../src/server/platform/db/index.js';
import { calcOf } from '../src/server/platform/calc/index.js';
import { advanceRecoveryOf, netOf, retentionOf, securedAdvanceOf, statutoryOf, valueOf } from '../src/server/modules/bill/ra-calc.js';

const D = (p) => (p / 100).toFixed(2); const toP = (s) => Math.round(Number(s) * 100);

const CONTRACT = { contractPaise: 250_000_000, retentionBp: 500, retentionCapBp: 200, advanceTotal: 25_000_000, recoveryStartPct: 10, recoveryEndPct: 80, gstPct: 18, cessPct: 1, tdsPct: 2, gstTdsPct: 2, securedPct: 75 };
// item code, rate (x10000), quantity of each bill (x1000)
/** @type {Array<[string, string, string, number, number[]]>} */
const ITEMS = [['2.1', 'RCC M25 in footings', 'cum', 60_000_000, [20_500, 40_000, 35_000]], ['2.2', 'Steel reinforcement Fe500D', 'MT', 600_000_000, [3_000, 6_500, 4_000]], ['5.4', 'Brick masonry in CM 1:6', 'cum', 52_000_000, [0, 30_000, 60_000]]];
// materials at site, not yet built in, at the end of each bill's period: description, uom, quantity (x1000), rate (x10000)
/** @type {Array<Array<[string, string, number, number]>>} */
const MATERIALS = [[], [['Cement OPC 53', 'bag', 400_000, 3_800_000], ['TMT bars 16 mm', 'MT', 12_500, 580_000_000]], []];

export function raBillGolden() {
  const db = new DatabaseSync(':memory:'); migrateUp(db); const engine = calcOf(db); engine.ensureBuiltins(); const at = { date: '2026-06-30' }; // fixed date: the version of the formulas in force then
  const pctOf = (basePaise, pct) => { const out = engine.evaluate('est.percent_amount', { base: D(Math.max(0, basePaise)), percent: String(pct) }, at); return { paise: toP(out.result.amount), formula: `${out.formula.code} v${out.formula.version}` }; };
  const gstOf = (taxable) => { const out = engine.evaluate('tax.gst_split', { taxable: D(Math.max(0, taxable)), gst_percent: String(CONTRACT.gstPct), supply: 'intra' }, at); return { cgst: toP(out.result.cgst), sgst: toP(out.result.sgst), igst: toP(out.result.igst), total: toP(out.result.tax_total) }; };
  const bills = []; let prevGross = 0; let retainedBefore = 0; let advanceRecovered = 0; let securedPaidBefore = 0; let securedRecoveredBefore = 0; const prevQty = new Map();
  for (let n = 0; n < 3; n += 1) {
    const items = ITEMS.map(([code, description, uom, rateX4, qtys]) => {
      const prev = prevQty.get(code) ?? 0; const thisQ = qtys[n]; const cum = prev + thisQ; prevQty.set(code, cum);
      return { code, description, uom, rate: rateX4 / 10000, prevQty: prev / 1000, thisQty: thisQ / 1000, cumQty: cum / 1000, prevAmount: valueOf(prev, rateX4), thisAmount: valueOf(cum, rateX4) - valueOf(prev, rateX4), cumAmount: valueOf(cum, rateX4) };
    });
    const gross = items.reduce((s, x) => s + x.thisAmount, 0); const taxable = gross; const gst = gstOf(taxable); const deductions = [];
    const ret = retentionOf({ gross, contractPaise: CONTRACT.contractPaise, retentionBp: CONTRACT.retentionBp, retentionCapBp: CONTRACT.retentionCapBp, retainedBefore, pctOf }); if (ret?.amount > 0) deductions.push({ kind: 'RETENTION', basis: ret.basis, amount: ret.amount, note: ret.note });
    const adv = advanceRecoveryOf({ gross, prevGross, contractPaise: CONTRACT.contractPaise, advanceTotal: CONTRACT.advanceTotal, advanceOutstanding: CONTRACT.advanceTotal - advanceRecovered, recoveryStartPct: CONTRACT.recoveryStartPct, recoveryEndPct: CONTRACT.recoveryEndPct }); if (adv?.amount > 0) deductions.push({ kind: 'ADVANCE_RECOVERY', basis: adv.basis, amount: adv.amount, note: `band ${adv.band[0]}% to ${adv.band[1]}%` });
    const sa = securedAdvanceOf({ materials: MATERIALS[n].map(([description, uom, qtyTh, rateX4]) => ({ description, uom, qtyTh, rateX4 })), pct: CONTRACT.securedPct, outstandingBefore: securedPaidBefore - securedRecoveredBefore, pctOf });
    if (sa.recovered > 0) deductions.push({ kind: 'SECURED_ADVANCE', basis: null, amount: sa.recovered, note: 'secured advance of the earlier bills recovered' });
    for (const s of statutoryOf({ gross, taxable, cessPct: CONTRACT.cessPct, tdsPct: CONTRACT.tdsPct, gstTdsPct: CONTRACT.gstTdsPct, pctOf })) deductions.push({ kind: s.kind, basis: s.basis, amount: s.amount, note: s.note });
    const deductionsTotal = deductions.reduce((s, x) => s + x.amount, 0); const net = netOf({ taxable, gst: gst.total, securedPaid: sa.paid, deductionsTotal });
    bills.push({ bill: `RA-${n + 1}`, items, prevGross, gross, cumGross: prevGross + gross, taxable, gst, securedAdvance: { materialsValue: sa.value, pct: sa.pct, paid: sa.paid, lines: sa.lines }, deductions, deductionsTotal, net });
    prevGross += gross; retainedBefore += ret?.amount ?? 0; advanceRecovered += adv?.amount ?? 0; securedPaidBefore += sa.paid; securedRecoveredBefore += sa.recovered;
  }
  db.close();
  return { contract: CONTRACT, bills };
}
