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

// P421-P430: what the comparative statement, purchase order, amendment, rate contract, service order, service entry sheet and expediting APIs refuse (proc/validators.js parts 15.04 to 15.07,
// cs.js, po.js, rc.js, so.js, xpd.js), said before anything is sent. Ceilings, budgets, the balance left on a statement or a contract, approvals and who may do what stay the server's.
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const money2 = (x, { above = false } = {}) => num(x, { max: 1e12, k: 2, above });
const pct2 = (x) => num(x, { max: 100, k: 2 });

/** A comparative statement chosen by hand: each quantity zero or more with 3 decimals, at least one above zero. */
export function checkCsPicks(sel) {
  const out = {}; let any = false;
  for (const [k, v] of Object.entries(sel)) { if (!num(v)) out[`picks.${k}`] = 'qtyZero'; else if (Number(v) > 0) any = true; }
  if (!any && Object.keys(out).length === 0) out.picks = 'chooseAward';
  return out;
}
/** The justification of the statement: with a vendor who is not the L1 the reason and 20 or more characters; never more than 2000. */
export function checkCsJustification(f, { nonL1 = false } = {}) {
  const out = {};
  if (nonL1 && !f.reasonCode) out.reasonCode = 'reasonCode';
  if (len(f.justification) > 2000) out.justification = 'text2000'; else if (nonL1 && len(f.justification) < 20) out.justification = 'justify20';
  return out;
}
/** A negotiation round: the vendor and what was asked and agreed (5 to 1000). */
export function checkNegotiation(f) {
  const out = {};
  if (!f.vendorId) out.vendorId = 'vendor';
  if (len(f.note) < 5) out.note = 'note5'; else if (len(f.note) > 1000) out.note = 'text1000';
  return out;
}

/** The terms of an order: the two-digit GST state code of the place of supply (always asked by the server), an advance of 0 to 100 %, credit of 0 to 365 days, the texts within their lengths. */
function checkTerms(out, f) {
  if (!/^\d{2}$/.test(String(f.stateCode ?? '').trim())) out['terms.deliveryStateCode'] = 'stateCode';
  if (!blank(f.advancePct) && !pct2(f.advancePct)) out['terms.advancePct'] = 'pct';
  if (!blank(f.creditDays) && !whole(f.creditDays, 0, 365)) out['terms.creditDays'] = 'days365';
  for (const [k, max] of [['deliveryAddress', 500], ['paymentTerms', 500], ['warrantyTerms', 500], ['ldTerms', 1000], ['documentsRequired', 1000]]) if (len(f[k]) > max) out[`terms.${k}`] = `text${max}`;
}
/** A purchase order: from a statement (the statement and a vendor chosen in it, the delivery date), from a rate contract (the contract, at least one line above zero and not above what is left on it),
 *  or direct (the vendor, a reason of 10 or more, 1 to 300 lines each with a quantity, a rate, a discount of 0 to 100 and a due date not before today); the terms. When editing only the terms and
 *  the direct lines are checked. */
export function checkPo(f, lines, { editing = false, today = null, remaining = {} } = {}) {
  const out = {};
  if (!editing) {
    if (!f.projectId) out.projectId = 'project';
    if (f.source === 'CS') { if (!f.csId) out.csId = 'chooseCs'; if (!f.vendorId) out.vendorId = 'vendor'; date(out, 'deliveryDate', f.deliveryDate, today); }
    if (f.source === 'RATE_CONTRACT') {
      if (!f.rcId) out.rcId = 'chooseRc';
      else {
        const given = Object.entries(f.rcQty ?? {}).filter(([, v]) => !blank(v));
        for (const [id, v] of given) { if (!num(v, { above: true })) out[`rc.${id}.qty`] = 'qtyAbove'; else if (remaining[id] != null && Number(v) > Number(remaining[id]) + 1e-9) out[`rc.${id}.qty`] = 'qtyBalance'; }
        if (given.length === 0) out.lines = 'lines';
      }
      date(out, 'deliveryDate', f.deliveryDate, today);
    }
    if (f.source === 'DIRECT') { if (!f.vendorId) out.vendorId = 'vendor'; if (len(f.directReason) < 10) out.directReason = 'reason10'; else if (len(f.directReason) > 500) out.directReason = 'text500'; }
  }
  if (f.source === 'DIRECT') {
    if (lines.length === 0) out.lines = 'lines'; else if (lines.length > 300) out.lines = 'lines300';
    lines.forEach((l, i) => {
      if (!num(l.qty, { above: true })) out[`lines.${i}.qty`] = 'qtyAbove';
      if (!money2(l.rate)) out[`lines.${i}.rate`] = 'money';
      if (!blank(l.discountPct) && !pct2(l.discountPct)) out[`lines.${i}.discountPct`] = 'pct';
      date(out, `lines.${i}.schedule`, l.dueDate, today);
    });
  }
  checkTerms(out, f);
  return out;
}
/** An amendment: the reason (5 or more); each changed quantity above zero with 3 decimals and not below what is received, each rate and discount as on the order, each due date a date; something changed. */
export function checkPoAmend(reason, changes, lines, { termsChanged = false } = {}) {
  const out = {}; let any = termsChanged;
  if (len(reason) < 5) out.reason = 'reason5'; else if (len(reason) > 1000) out.reason = 'text1000';
  for (const l of lines) {
    const c = changes[l.id] ?? {};
    if (!blank(c.qty)) { any = true; if (!num(c.qty, { above: true })) out[`lines.${l.id}.qty`] = 'qtyAbove'; else if (Number(c.qty) < Number(l.receivedQty ?? 0) - 1e-9) out[`lines.${l.id}.qty`] = 'qtyReceived'; }
    if (!blank(c.rate)) { any = true; if (!money2(c.rate)) out[`lines.${l.id}.rate`] = 'money'; }
    if (!blank(c.discountPct)) { any = true; if (!pct2(c.discountPct)) out[`lines.${l.id}.discountPct`] = 'pct'; }
    if (!blank(c.dueDate)) { any = true; if (!DAY.test(String(c.dueDate))) out[`lines.${l.id}.schedule`] = 'date'; }
  }
  if (!any && Object.keys(out).every((k) => k === 'reason')) out.lines = 'nothingChanged';
  return out;
}
/** An advance asked against an order: an amount above zero with 2 decimals and why (5 to 500). */
export function checkAdvance(f) {
  const out = {};
  if (!money2(f.amount, { above: true })) out.amount = 'moneyAbove';
  if (len(f.reason) < 5) out.reason = 'reason5'; else if (len(f.reason) > 500) out.reason = 'text500';
  return out;
}

/** A rate contract: a title of 3 to 200, the vendor, the validity (the end not before the start), a ceiling value of zero or more; price variation with its index (2 to 30), base month, base value above
 *  zero, the share that varies (0 to 100) and at least one line marked; 1 to 300 lines each with a rate and a ceiling quantity of zero or more. */
export function checkRc(f, lines, { editing = false } = {}) {
  const out = {};
  if (len(f.title) < 3 || len(f.title) > 200) out.title = 'title3';
  if (!editing && !f.vendorId) out.vendorId = 'vendor';
  date(out, 'validFrom', f.validFrom, null); date(out, 'validTo', f.validTo, null);
  if (!out.validFrom && !out.validTo && f.validTo < f.validFrom) out.validTo = 'toBeforeFrom';
  if (!blank(f.ceilingValue) && !money2(f.ceilingValue)) out.ceilingValue = 'money';
  if (len(f.paymentTerms) > 500) out.paymentTerms = 'text500';
  if (len(f.terms) > 5000) out.terms = 'text5000';
  if (f.pvOn) {
    if (len(f.indexCode) < 2 || len(f.indexCode) > 30) out['pv.indexCode'] = 'indexCode';
    if (!MONTH.test(String(f.basePeriod ?? ''))) out['pv.basePeriod'] = 'month';
    if (!num(f.baseIndex, { max: 1e7, k: 6, above: true })) out['pv.baseIndex'] = 'positive';
    if (!pct2(f.linkedPct)) out['pv.linkedPct'] = 'pct';
    if (lines.length > 0 && !lines.some((l) => l.pvLinked)) out.lines = 'pvLines';
  }
  if (lines.length === 0) out.lines = 'lines'; else if (lines.length > 300) out.lines = 'lines300';
  lines.forEach((l, i) => {
    if (!money2(l.rate)) out[`lines.${i}.rate`] = 'money';
    if (!blank(l.ceilingQty) && !num(l.ceilingQty)) out[`lines.${i}.ceilingQty`] = 'qtyZero';
  });
  return out;
}
/** An index value: the month and a value above zero. */
export function checkIndex(f) {
  const out = {};
  if (!MONTH.test(String(f.period ?? ''))) out.period = 'month';
  if (!num(f.value, { max: 1e7, k: 6, above: true })) out.value = 'positive';
  return out;
}
/** The month a price variation is worked out for. */
export const checkPvPeriod = (p) => (MONTH.test(String(p ?? '')) ? {} : { period: 'month' });

/** A service order: the project, vendor, a title of 3 to 200, the scope of 10 to 3000, the dates (the end not before the start), 1 to 300 lines each described (2 to 300), a quantity of zero or more
 *  with 3 decimals and a rate. */
export function checkSo(f, lines, { editing = false } = {}) {
  const out = {};
  if (!editing && !f.projectId) out.projectId = 'project';
  if (!editing && !f.vendorId) out.vendorId = 'vendor';
  if (len(f.title) < 3 || len(f.title) > 200) out.title = 'title3';
  if (len(f.scope) < 10) out.scope = 'scope10'; else if (len(f.scope) > 3000) out.scope = 'text3000';
  if (len(f.deliverables) > 2000) out.deliverables = 'text2000';
  if (len(f.paymentTerms) > 500) out.paymentTerms = 'text500';
  date(out, 'startDate', f.startDate, null); date(out, 'endDate', f.endDate, null);
  if (!out.startDate && !out.endDate && f.endDate < f.startDate) out.endDate = 'endBeforeStart';
  if (lines.length === 0) out.lines = 'lines'; else if (lines.length > 300) out.lines = 'lines300';
  lines.forEach((l, i) => {
    if (len(l.description) < 2 || len(l.description) > 300) out[`lines.${i}.description`] = 'describe2';
    if (!num(l.qty)) out[`lines.${i}.qty`] = 'qtyZero';
    if (!money2(l.rate)) out[`lines.${i}.rate`] = 'money';
  });
  return out;
}
/** A service entry sheet: the order, the period inside the order (the end not before the start), at least one line certified above zero, notes up to 300. */
export function checkSe(f, rows, { soId = null, start = null, end = null } = {}) {
  const out = {};
  if (!soId) out.soId = 'chooseOrder';
  date(out, 'periodFrom', f.periodFrom, null); date(out, 'periodTo', f.periodTo, null);
  if (!out.periodFrom && !out.periodTo) {
    if (f.periodTo < f.periodFrom) out.periodTo = 'toBeforeFrom';
    else if ((start && f.periodFrom < start) || (end && f.periodTo > end)) out.periodFrom = 'periodInside';
  }
  let any = false;
  for (const [id, r] of Object.entries(rows)) {
    if (!blank(r.qty)) { if (!num(r.qty, { above: true })) out[`lines.${id}.qty`] = 'qtyAbove'; else any = true; }
    if (len(r.note) > 300) out[`lines.${id}.note`] = 'text300';
  }
  if (soId && !any && !Object.keys(out).some((k) => k.startsWith('lines.'))) out.lines = 'certifyOne';
  return out;
}

/** An expediting plan: the order (new only), the date required on site, transit of 0 to 365 whole days, the expediter up to 60. */
export function checkPlan(f, { editing = false, orderId = '' } = {}) {
  const out = {};
  if (!editing && !orderId) out.poId = 'chooseOrder';
  date(out, 'requiredOnSite', f.requiredOnSite, null);
  if (!whole(f.transitDays, 0, 365)) out.transitDays = 'days365';
  if (len(f.expediter) > 60) out.expediter = 'text60';
  return out;
}
/** A milestone's progress: the forecast a date when given, the actual date not after today, remarks up to 500. */
export function checkMilestone(e, { today = null } = {}) {
  const out = {};
  if (!blank(e.forecastDate) && !DAY.test(String(e.forecastDate))) out.forecastDate = 'date';
  if (!blank(e.actualDate)) { if (!DAY.test(String(e.actualDate))) out.actualDate = 'date'; else if (today && e.actualDate > today) out.actualDate = 'notFuture'; }
  if (len(e.remarks) > 500) out.remarks = 'text500';
  return out;
}

// P431-P440: what the inspection, shipment, prequalification, scorecard, action, survey and index APIs refuse (validators.js parts 15.07 to 15.09, xpd.js, vnd.js, rti.js), said first.
const PERIOD = /^\d{4}-(Q[1-4]|0[1-9]|1[0-2])$/;
const notFuture = (out, key, v, today) => { if (!DAY.test(String(v ?? ''))) out[key] = 'date'; else if (today && v > today) out[key] = 'dateNotFuture'; };
const most = (out, key, v, n) => { if (len(v) > n) out[key] = `text${n}`; };

/** An inspection call: the order (new only), the type, the call date, the inspector up to 80, the agency up to 120, the place up to 160, the scope up to 1000. */
export function checkInspection(f, { editing = false, orderId = '' } = {}) {
  const out = {};
  if (!editing && !orderId) out.poId = 'chooseOrder';
  if (!['STAGE', 'FINAL', 'TPI'].includes(f.itype)) out.itype = 'inspType';
  date(out, 'callDate', f.callDate, null);
  most(out, 'inspector', f.inspector, 80); most(out, 'agency', f.agency, 120); most(out, 'location', f.location, 160); most(out, 'scope', f.scope, 1000);
  return out;
}
/** The result of an inspection: the date not after today, the result, and with "passed with punch points" at least one point; each point 3 to 300. */
export function checkInspResult(f, points, { today = null } = {}) {
  const out = {};
  notFuture(out, 'inspectionDate', f.inspectionDate, today);
  if (!['PASSED', 'PASSED_WITH_PUNCH', 'FAILED'].includes(f.result)) out.result = 'inspResult';
  if (f.result === 'PASSED_WITH_PUNCH' && points.length === 0) out.punchPoints = 'punchNeeded';
  if (points.some((p) => len(p) < 3 || len(p) > 300)) out.punchPoints = 'punch300';
  if (points.length > 200) out.punchPoints = 'punch200';
  return out;
}
/** A shipment: the order (new only), the transporter up to 120, vehicle and e-way bill up to 30, LR up to 60, the expected arrival a date when given; an over-dimensional consignment names its
 *  permit and the date it is valid to, not before the arrival; each line's quantity, when given, above zero and no more than the line's balance. */
export function checkShipment(f, rows, { editing = false, orderId = '', balance = {} } = {}) {
  const out = {};
  if (!editing && !orderId) out.poId = 'chooseOrder';
  most(out, 'transporter', f.transporter, 120); most(out, 'vehicleNo', f.vehicleNo, 30); most(out, 'ewayBillNo', f.ewayBillNo, 30); most(out, 'lrNo', f.lrNo, 60);
  if (!blank(f.eta)) date(out, 'eta', f.eta, null);
  if (f.isOdc) {
    if (blank(f.odcPermitNo)) out.odcPermitNo = 'permit'; else most(out, 'odcPermitNo', f.odcPermitNo, 60);
    if (blank(f.odcValidTo)) out.odcValidTo = 'permitTo'; else { date(out, 'odcValidTo', f.odcValidTo, null); if (!out.odcValidTo && !blank(f.eta) && !out.eta && f.odcValidTo < f.eta) out.odcValidTo = 'permitBeforeEta'; }
  }
  for (const [id, q] of Object.entries(rows)) {
    if (blank(q)) continue;
    if (!num(q, { above: true })) out[`lines.${id}.qty`] = 'qtyAbove';
    else if (balance[id] != null && Number(q) > balance[id] + 1e-9) out[`lines.${id}.qty`] = 'qtyBalance';
  }
  return out;
}
/** A dispatch: the expected arrival, not before the dispatch date; the LR or bill of lading given on the shipment. */
export function checkDispatch(f, { hasLr = true } = {}) {
  const out = {};
  if (!blank(f.dispatchedOn)) date(out, 'dispatchedOn', f.dispatchedOn, null);
  if (blank(f.eta)) out.eta = 'etaNeeded'; else { date(out, 'eta', f.eta, null); if (!out.eta && !blank(f.dispatchedOn) && !out.dispatchedOn && f.eta < f.dispatchedOn) out.eta = 'etaBeforeDispatch'; }
  if (!hasLr) out.lrNo = 'lrNeeded';
  return out;
}
/** A tracking event: the place up to 120, a note up to 300, a new arrival a date when given, and at least one of them. */
export function checkTrack(f) {
  const out = {};
  most(out, 'location', f.location, 120); most(out, 'note', f.note, 300);
  if (!blank(f.eta)) date(out, 'eta', f.eta, null);
  if (blank(f.location) && blank(f.note) && blank(f.eta)) out.location = 'trackSomething';
  return out;
}
/** A prequalification: the vendor (new only), at least one category (at most 30), at most 20 regions of up to 30, each section's score 0 to 100 and note up to 500, the visit date not after today,
 *  its notes up to 2000, the conditions up to 1000. Sending also needs every section scored, a validity after today and, for a strategic category, the visit report. */
export function checkPreq(f, sections, { editing = false, send = false, today = null } = {}) {
  const out = {};
  if (!editing && !f.partnerId) out.partnerId = 'vendor';
  if (f.categoryIds.length === 0) out.categoryIds = 'category'; else if (f.categoryIds.length > 30) out.categoryIds = 'category30';
  const regions = String(f.regions ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  if (regions.length > 20 || regions.some((r) => r.length > 30)) out.regions = 'regions20';
  for (const s of sections) {
    const v = f.scores[s.code];
    if (blank(v)) { if (send) out[`scores.${s.code}`] = 'scoreAll'; } else if (!num(v, { max: 100, k: 2 })) out[`scores.${s.code}`] = 'score100';
    most(out, `notes.${s.code}`, f.notes[s.code], 500);
  }
  if (!blank(f.validUntil)) { date(out, 'validUntil', f.validUntil, null); if (!out.validUntil && send && today && f.validUntil <= today) out.validUntil = 'validFuture'; } else if (send) out.validUntil = 'validNeeded';
  if (!blank(f.visitDate)) notFuture(out, 'visitDate', f.visitDate, today);
  most(out, 'visitNotes', f.visitNotes, 2000); most(out, 'conditions', f.conditions, 1000);
  if (send && f.strategic && (blank(f.visitDate) || blank(f.visitNotes))) out.visitNotes = 'visitReport';
  return out;
}
/** A scorecard period: a quarter such as 2026-Q3 or a month such as 2026-09. */
export const checkScorePeriod = (p) => (PERIOD.test(String(p ?? '').trim()) ? {} : { period: 'period' });
/** A score input: the period, a value of 0 to 100, a note up to 500. */
export function checkScoreInput(f) {
  const out = { ...checkScorePeriod(f.period) };
  if (!num(f.value, { max: 100, k: 2 })) out.value = 'score100';
  most(out, 'note', f.note, 500);
  return out;
}
/** A review, corrective action request or development note: a title of 3 to 200, the owner up to 60, the detail up to 2000; a corrective action request needs a due date; a due date not before today. */
export function checkVendorAction(f, { today = null } = {}) {
  const out = {};
  if (len(f.title) < 3 || len(f.title) > 200) out.title = 'title3';
  most(out, 'owner', f.owner, 60); most(out, 'detail', f.detail, 2000);
  if (blank(f.dueDate)) { if (f.kind === 'CAR') out.dueDate = 'carDue'; } else date(out, 'dueDate', f.dueDate, today, 'dueNotPast');
  return out;
}
/** The vendor's answer to an action: 3 to 2000. */
export const checkResponse = (x) => (len(x) < 3 ? { response: 'response3' } : len(x) > 2000 ? { response: 'text2000' } : {});
/** A market survey: the item, the unit (1 to 20), a rate above zero with 2 decimals, the date not after today, the region up to 30, the specification up to 80, a note up to 500. */
export function checkSurvey(f, { today = null } = {}) {
  const out = {};
  if (!f.itemId) out.itemId = 'item';
  if (blank(f.uom) || len(f.uom) > 20) out.uom = 'uom';
  if (!num(f.rate, { k: 2, above: true })) out.rate = 'moneyAbove';
  notFuture(out, 'date', f.date, today);
  most(out, 'region', f.region, 30); most(out, 'spec', f.spec, 80); most(out, 'note', f.note, 500);
  return out;
}
/** A correction of an observation: the new rate above zero and why (5 to 1000). */
export function checkCorrection(f) {
  const out = {};
  if (!num(f.rate, { k: 2, above: true })) out.rate = 'moneyAbove';
  if (len(f.reason) < 5) out.reason = 'reason5'; else most(out, 'reason', f.reason, 1000);
  return out;
}
/** A price index: the group (2 to 40), the region up to 30, the month not after this one, a value above zero. */
export function checkRateIndex(f, { today = null } = {}) {
  const out = {};
  if (len(f.group) < 2 || len(f.group) > 40) out.group = 'group40';
  most(out, 'region', f.region, 30);
  if (!MONTH.test(String(f.period ?? ''))) out.period = 'month'; else if (today && f.period > today.slice(0, 7)) out.period = 'monthNotFuture';
  if (!num(f.value, { max: 1e7, k: 4, above: true })) out.value = 'positive';
  return out;
}
/** Pasted index lines `group, region, month, value`: 1 to 500, each checked; returns the rows and the number of the first wrong line. */
export function readIndexLines(text, { today = null } = {}) {
  const lines = String(text ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  const rows = lines.map((l) => { const [group, region, period, value] = l.split(',').map((s) => s.trim()); return { group: group ?? '', region: region ?? '', period: period ?? '', value: value ?? '' }; });
  if (rows.length === 0) return { rows, found: { paste: 'pasteNone' }, line: null };
  if (rows.length > 500) return { rows, found: { paste: 'paste500' }, line: null };
  const bad = rows.findIndex((r) => Object.keys(checkRateIndex(r, { today })).length > 0);
  return bad < 0 ? { rows: rows.map((r) => ({ group: r.group, region: r.region || undefined, period: r.period, value: Number(r.value) })), found: {}, line: null } : { rows, found: { paste: 'pasteLine' }, line: bad + 1 };
}

// P441-P443: the period of a procurement report (spend, cycle time, compliance). The server refuses a period that starts after it ends (ana.js period()); said on the page and not asked for.
/** A report period: each date given is a real day, and the end is not before the start. Blank dates are the server's defaults (the financial year to today). */
export function checkPeriod({ from, to } = {}) {
  const out = {};
  const real = (v) => DAY.test(String(v)) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
  if (!blank(from) && !real(from)) out.from = 'date';
  if (!blank(to) && !real(to)) out.to = 'date';
  if (!out.from && !out.to && !blank(from) && !blank(to) && to < from) out.to = 'toBeforeFrom';
  return out;
}
