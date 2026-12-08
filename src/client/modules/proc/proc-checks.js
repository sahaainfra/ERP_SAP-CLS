// P411-P420: what the requisition, consolidation, MRP, proposal, item parameter, RFQ and quotation APIs refuse (proc/validators.js parts 15.01 to 15.03, pr.js, rfq.js, item-params.js), said on the
// page before anything is sent. Each check returns { field: key }; the page words the key as proc.check.<key> and links it to the control. The server decides the rest (budget, stock, approval, who may
// do what, the vendors allowed, the landed rate); these only save a round trip and keep what was typed.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const len = (x) => String(x ?? '').trim().length;
const blank = (x) => len(x) === 0;
const dp = (n, k) => Math.abs(n * 10 ** k - Math.round(n * 10 ** k)) < 1e-6;
/** A number of zero or more up to `max` with at most `k` decimals (blank is not one). */
const num = (x, { max = 1e9, k = 3, above = false } = {}) => { if (blank(x)) return false; const n = Number(x); return Number.isFinite(n) && (above ? n > 0 : n >= 0) && n <= max && dp(n, k); };
const whole = (x, lo, hi) => { if (blank(x)) return false; const n = Number(x); return Number.isInteger(n) && n >= lo && n <= hi; };
const date = (out, key, v, today, past = 'notPast') => { if (!DAY.test(String(v ?? ''))) out[key] = 'date'; else if (today && v < today) out[key] = past; };

/** A direct requisition: the project, a required-by date not before today, a reason of 10 or more (a direct one, an emergency one), 1 to 300 lines each with a quantity above zero, a unit, the service
 *  described when it is not an item, and an estimated rate (when given) of zero or more with 2 decimals. */
export function checkPr(f, rows, { today = null, direct = true } = {}) {
  const out = {};
  if (!f.projectId) out.projectId = 'project';
  date(out, 'requiredBy', f.requiredBy, today);
  if (direct && len(f.directReason) < 10) out.directReason = 'reason10';
  if (f.isEmergency && len(f.emergencyReason) < 10) out.emergencyReason = 'reason10';
  if (len(f.purpose) > 500) out.purpose = 'text500';
  if (rows.length === 0) out.lines = 'lines'; else if (rows.length > 300) out.lines = 'lines300';
  rows.forEach((l, i) => {
    if (!l.itemId && len(l.serviceDesc) < 2) out[`lines.${i}.serviceDesc`] = 'service';
    if (!num(l.qty, { above: true })) out[`lines.${i}.qty`] = 'qtyAbove';
    if (blank(l.uom)) out[`lines.${i}.uom`] = 'uom';
    if (!blank(l.estRate) && !num(l.estRate, { max: 1e12, k: 2 })) out[`lines.${i}.estRate`] = 'money';
  });
  return out;
}

/** The requests to consolidate: 1 to 50 chosen. */
export function checkConsolidate(ids) { return ids.length === 0 ? { mrIds: 'chooseMr' } : ids.length > 50 ? { mrIds: 'mr50' } : {}; }

/** An MRP run: the project, 1 to 52 weeks ahead, a buffer of 0 to 60 days. */
export function checkRun(f) {
  const out = {};
  if (!f.projectId) out.projectId = 'project';
  if (!whole(f.horizonWeeks, 1, 52)) out.horizonWeeks = 'weeks52';
  if (!whole(f.bufferDays, 0, 60)) out.bufferDays = 'days60';
  return out;
}

/** A proposal changed: a quantity above zero, a required-by date, a note up to 300. Accepting: at least one chosen, at most 100. */
export function checkProposal(f) {
  const out = {};
  if (!num(f.qty, { above: true })) out.qty = 'qtyAbove';
  date(out, 'requiredBy', f.requiredBy, null);
  if (len(f.note) > 300) out.note = 'text300';
  return out;
}
export function checkAccept(ids) { return ids.length === 0 ? { ids: 'chooseProposal' } : ids.length > 100 ? { ids: 'proposal100' } : {}; }

/** Item planning parameters: the item (new only), a lead time of 0 to 730 whole days, minimum order, pack and safety stock of zero or more with 3 decimals, the date they start, a capacity note up to 500. */
export function checkParam(f, { editing = false } = {}) {
  const out = {};
  if (!editing && !f.itemId) out.itemId = 'item';
  if (!whole(f.leadTimeDays, 0, 730)) out.leadTimeDays = 'lead730';
  for (const k of ['moq', 'packSize', 'safetyStock']) if (!blank(f[k]) && !num(f[k])) out[k] = 'qtyZero';
  date(out, 'effectiveFrom', f.effectiveFrom, null);
  if (len(f.capacityNote) > 500) out.capacityNote = 'text500';
  return out;
}

/** An RFQ: the project, a title of 3 to 200, a due date not before today, validity of 1 to 365 days when given, 1 to 300 requisition lines each asked for a quantity above zero and not above what is
 *  left to order on the line (`balance` by line id: a partial quantity is allowed, more is not), at most 50 vendors, and the justification of 20 or more when it is given. */
export function checkRfq(f, chosen, { today = null, balance = {}, vendors = 0 } = {}) {
  const out = {};
  if (!f.projectId) out.projectId = 'project';
  if (len(f.title) < 3 || len(f.title) > 200) out.title = 'title3';
  date(out, 'dueDate', f.dueDate, today, 'dueNotPast');
  if (!blank(f.validityDays) && !whole(f.validityDays, 1, 365)) out['terms.validityDays'] = 'validity365';
  const ids = Object.keys(chosen);
  if (ids.length === 0) out.lines = 'rfqLines'; else if (ids.length > 300) out.lines = 'lines300';
  for (const id of ids) {
    if (!num(chosen[id], { above: true })) out[`lines.${id}.qty`] = 'qtyAbove';
    else if (balance[id] != null && Number(chosen[id]) > Number(balance[id]) + 1e-9) out[`lines.${id}.qty`] = 'qtyBalance';
  }
  if (vendors > 50) out.vendors = 'vendors50';
  if (!blank(f.justification) && len(f.justification) < 20) out.justification = 'justify20';
  if (len(f.justification) > 1000) out.justification = 'text1000';
  return out;
}

/** A quotation keyed in: the RFQ and vendor, validity to a date not before today, delivery in 0 to 1000 whole days, at least one line offered with a quantity above zero, each rate and charge zero or
 *  more with 2 decimals, a discount and GST rate of 0 to 100, the offered quantity of zero or more with 3 decimals. */
export function checkQuote(f, grid, { today = null } = {}) {
  const out = {};
  if (!f.rfqId) out.rfqId = 'rfq';
  if (!f.vendorId) out.vendorId = 'vendor';
  date(out, 'validUntil', f.validUntil, today, 'validNotPast');
  if (!whole(f.deliveryDays, 0, 1000)) out.deliveryDays = 'days1000';
  if (len(f.deviations) > 1000) out.deviations = 'text1000';
  const quoted = grid.filter((l) => !blank(l.rate));
  if (!quoted.some((l) => Number(l.offeredQty) > 0)) out.lines = 'quoteLine';
  grid.forEach((l, i) => {
    if (blank(l.rate)) return;
    if (!num(l.rate, { max: 1e12, k: 2 })) out[`lines.${i}.rate`] = 'money';
    if (!num(l.offeredQty)) out[`lines.${i}.offeredQty`] = 'qtyZero';
    for (const k of ['discountPct', 'gstRate']) if (!blank(l[k]) && !num(l[k], { max: 100, k: 2 })) out[`lines.${i}.${k}`] = 'pct';
    for (const k of ['freight', 'loading', 'otherCharges']) if (!blank(l[k]) && !num(l[k], { max: 1e12, k: 2 })) out[`lines.${i}.${k}`] = 'money';
  });
  return out;
}

/** A clarification asked (5 or more) or answered (2 or more). */
export const checkQuestion = (q) => (len(q) < 5 ? { question: 'question5' } : len(q) > 1000 ? { question: 'text1000' } : {});
export const checkAnswer = (a) => (len(a) < 2 ? { answer: 'answer2' } : len(a) > 2000 ? { answer: 'text2000' } : {});
/** An approval decision: a return or a rejection says why in 5 or more. */
export const checkDecision = (action, comment) => (action !== 'approve' && len(comment) < 5 ? { comment: 'reason5' } : {});
/** An RFQ amended: a due date not before today (the reason is asked by the reason panel). */
export function checkAmend(due, { today = null } = {}) { const out = {}; date(out, 'dueDate', due, today, 'dueNotPast'); return out; }
/** A request met from stock: at least one line with a quantity, each above zero, not above what is still open on the line (a part is allowed), and the store chosen for a transfer. */
export function checkFulfil(rows, lines) {
  const out = {}; let any = false;
  for (const l of lines) {
    const r = rows[l.id]; if (!r || blank(r.qty)) continue; any = true;
    if (!num(r.qty, { above: true })) out[`fulfil.${l.id}.qty`] = 'qtyAbove';
    else if (Number(r.qty) > Number(l.openQty) + 1e-9) out[`fulfil.${l.id}.qty`] = 'qtyOpen';
    if (r.mode === 'TRANSFER' && !r.storeCode) out[`fulfil.${l.id}.storeCode`] = 'store';
  }
  if (!any) out.fulfil = 'fulfilNone';
  return out;
}
