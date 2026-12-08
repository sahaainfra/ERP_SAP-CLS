// P444-P450: what the stock API refuses (inv/validators.js and service.js, part 16.01), said on the page before anything is sent. Each check returns { field: key }; the page words the key as
// inv check.<key> and links it to the control. The server decides the rest (who may post where, free stock, negative stock, the valuation, the approval); these only save a round trip and keep
// what was typed.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const len = (x) => String(x ?? '').trim().length;
const blank = (x) => len(x) === 0;
const dp = (n, k) => Math.abs(n * 10 ** k - Math.round(n * 10 ** k)) < 1e-6;
const realDay = (v) => DAY.test(String(v)) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
/** A quantity above zero up to 1e9 with at most 3 decimals. */
const qty = (x) => { if (blank(x)) return false; const n = Number(x); return Number.isFinite(n) && n > 0 && n <= 1e9 && dp(n, 3); };
/** A rate of zero or more up to 1e9 with at most 2 decimals. */
const money = (x) => { if (blank(x)) return false; const n = Number(x); return Number.isFinite(n) && n >= 0 && n <= 1e9 && dp(n, 2); };
const BIN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,19}$/;
const STORE = /^[A-Za-z0-9][A-Za-z0-9_-]{1,19}$/;

/** A period of the ledger: real days, the end not before the start. */
export function checkPeriod({ from, to } = {}) {
  const out = {};
  if (!blank(from) && !realDay(from)) out.from = 'date';
  if (!blank(to) && !realDay(to)) out.to = 'date';
  if (!out.from && !out.to && !blank(from) && !blank(to) && to < from) out.to = 'toBeforeFrom';
  return out;
}

/** A reason of 5 to 1000 characters (the server's `reason`). */
export const checkReason = (text) => (len(text) < 5 ? { reason: 'reason5' } : len(text) > 1000 ? { reason: 'text1000' } : {});

/** A movement posted by hand: the store (and a different receiving store for a transfer), the item, a quantity above zero with 3 decimals, a rate of zero or more with 2 decimals for a
 *  receipt or return, a batch up to 40, a date that is a day and not after today, a reason of 5 to 1000. */
export function checkMovement(f, { today = null } = {}) {
  const out = {};
  const transfer = f.kind === 'TRANSFER';
  if (!f.storeId) out[transfer ? 'fromStoreId' : 'storeId'] = 'store';
  if (transfer) { if (!f.toStoreId) out.toStoreId = 'toStore'; else if (String(f.toStoreId) === String(f.storeId)) out.toStoreId = 'otherStore'; }
  if (!f.itemId) out.itemId = 'item';
  if (!qty(f.qty)) out.qty = 'qtyAbove';
  if (['RECEIPT', 'RETURN'].includes(f.kind) && !money(f.rate)) out.rate = 'rate';
  if (len(f.batchNo) > 40) out.batchNo = 'text40';
  if (!realDay(f.date)) out.date = 'date'; else if (today && f.date > today) out.date = 'notFuture';
  Object.assign(out, checkReason(f.reason));
  return out;
}

/** Opening stock pasted as lines "store, item, qty, rate[, batch, bin, project]": 1 to 2000 lines, each with a store code of 2 to 20, an item code, a quantity above zero, a rate of zero or more,
 *  a batch up to 40, a bin up to 20 and a project code up to 30. Returns the rows to send, or the first line that is wrong (counted from 1). */
export function parseOpeningLines(text) {
  const lines = String(text ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return { rows: [], found: { paste: 'pasteNone' }, line: null };
  if (lines.length > 2000) return { rows: [], found: { paste: 'paste2000' }, line: null };
  const rows = [];
  for (let i = 0; i < lines.length; i += 1) {
    const [storeCode = '', itemCode = '', q = '', rate = '', batchNo = '', binCode = '', projectCode = ''] = lines[i].split(',').map((x) => x.trim());
    const ok = len(storeCode) >= 2 && len(storeCode) <= 20 && len(itemCode) >= 1 && len(itemCode) <= 40 && qty(q) && money(rate) && len(batchNo) <= 40 && len(binCode) <= 20 && len(projectCode) <= 30;
    if (!ok) return { rows: [], found: { paste: 'pasteLine' }, line: i + 1 };
    rows.push({ storeCode, itemCode, qty: Number(q), rate: Number(rate), ...(batchNo ? { batchNo } : {}), ...(binCode ? { binCode } : {}), ...(projectCode ? { projectCode } : {}) });
  }
  return { rows, found: {}, line: null };
}

/** A reservation: store, item, a quantity above zero, the source number of 1 to 60. */
export function checkReservation(r) {
  const out = {};
  if (!r.storeId) out.storeId = 'store';
  if (!r.itemId) out.itemId = 'item';
  if (!qty(r.qty)) out.qty = 'qtyAbove';
  if (blank(r.sourceId)) out.sourceId = 'sourceNo'; else if (len(r.sourceId) > 60) out.sourceId = 'text60';
  return out;
}

/** An adjustment: store and item; a count correction a change that is not zero with 3 decimals (a rate, when given, of zero or more); a revaluation the new rate; a reason of 5 to 1000. */
export function checkAdjustment(f) {
  const out = {};
  if (!f.storeId) out.storeId = 'store';
  if (!f.itemId) out['lines.0.itemId'] = 'item';
  if (f.type === 'REVALUATION') { if (!money(f.newRate)) out['lines.0.newRate'] = 'rate'; }
  else {
    const n = Number(f.qtyDelta);
    if (blank(f.qtyDelta) || !Number.isFinite(n) || n === 0 || Math.abs(n) > 1e9 || !dp(n, 3)) out['lines.0.qtyDelta'] = 'qtyChange';
    if (!blank(f.rate) && !money(f.rate)) out['lines.0.rate'] = 'rate';
  }
  Object.assign(out, checkReason(f.reason));
  return out;
}

/** A bin: a code of letters, digits, - or _ up to 20; zone, rack and shelf up to 30. */
export function checkBin(b) {
  const out = {};
  if (!BIN.test(String(b.code ?? '').trim())) out.code = 'binCode';
  for (const k of ['zone', 'rack', 'shelf']) if (len(b[k]) > 30) out[k] = 'text30';
  return out;
}

/** A store: a code of 2 to 20 letters, digits, - or _ (new only), a name of 2 to 120, at most 10 keepers of up to 60 each, an address up to 300. */
export function checkStore(f, { editing = false } = {}) {
  const out = {};
  if (!editing && !STORE.test(String(f.code ?? '').trim())) out.code = 'storeCode';
  if (len(f.name) < 2 || len(f.name) > 120) out.name = 'name120';
  const keepers = String(f.keepers ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  if (keepers.length > 10) out.keepers = 'keepers10'; else if (keepers.some((k) => k.length > 60)) out.keepers = 'text60';
  if (len(f.address) > 300) out.address = 'text300';
  return out;
}

/** A change request of a store: something to change and a reason of 5 to 1000. */
export function checkStoreChange(c) {
  const out = {};
  if (!c.valuationMethod && !c.allowNegative) out.valuationMethod = 'changeSomething';
  Object.assign(out, checkReason(c.reason));
  return out;
}

/** An approver's decision: a return or a rejection says why in 5 or more characters. */
export const checkDecision = (action, comment) => (action !== 'approve' && len(comment) < 5 ? { comment: 'reason5' } : {});

// P451-P460: the gate, receipt and issue forms (inv/validators.js, gate.js, grn.js, issue.js, parts 16.02-16.04). The same shape: { field: key }, the field named as the server names it.
const VEHICLE = /^[A-Za-z0-9][A-Za-z0-9 -]*$/;
/** A weight in kg above zero up to 1e6 with at most 3 decimals. */
const weight = (x) => { if (blank(x)) return false; const n = Number(x); return Number.isFinite(n) && n >= 0.001 && n <= 1e6 && dp(n, 3); };
/** A quantity of zero or more up to 1e9 with at most 3 decimals (blank is zero). */
const zeroQty = (x) => { if (blank(x)) return true; const n = Number(x); return Number.isFinite(n) && n >= 0 && n <= 1e9 && dp(n, 3); };
const vehicleOk = (v) => len(v) >= 4 && len(v) <= 20 && VEHICLE.test(String(v).trim());

/** A vehicle at the gate: the site, the vehicle number (4 to 20 letters, digits, spaces or -), the driver (2 to 80), a phone of 7 to 14 digits, the challan weight, the material (3 to 300). */
export function checkInward(f, { editing = false } = {}) {
  const out = {};
  if (!editing && !f.siteId) out.siteId = 'site';
  if (!vehicleOk(f.vehicleNo)) out.vehicleNo = 'vehicle';
  if (len(f.driverName) < 2 || len(f.driverName) > 80) out.driverName = 'driver';
  if (!blank(f.driverPhone) && !/^\+?\d{7,14}$/.test(String(f.driverPhone).trim())) out.driverPhone = 'phone';
  if (len(f.transporter) > 120) out.transporter = 'text120';
  if (len(f.challanNo) > 40) out.challanNo = 'text40';
  if (!blank(f.challanKg) && !weight(f.challanKg)) out.challanKg = 'weight';
  if (len(f.ewayBillNo) > 20) out.ewayBillNo = 'text20';
  if (len(f.materialDesc) < 3 || len(f.materialDesc) > 300) out.materialDesc = 'material';
  return out;
}

/** A weighment: the gross or the tare (each a weight), the tare under the gross when both are given, a device reference up to 60. */
export function checkWeighment(w) {
  const out = {};
  if (blank(w.grossKg) && blank(w.tareKg)) { out.grossKg = 'grossOrTare'; return out; }
  if (!blank(w.grossKg) && !weight(w.grossKg)) out.grossKg = 'weight';
  if (!blank(w.tareKg) && !weight(w.tareKg)) out.tareKg = 'weight';
  if (!out.grossKg && !out.tareKg && !blank(w.grossKg) && !blank(w.tareKg) && Number(w.tareKg) >= Number(w.grossKg)) out.tareKg = 'tareBelowGross';
  if (len(w.deviceRef) > 60) out.deviceRef = 'text60';
  return out;
}

/** The gate pass code read at the gate (6 to 60) and, when given, the vehicle number. */
export function checkVerify({ code, vehicleNo } = {}) {
  const out = {};
  if (len(code) < 6 || len(code) > 60) out.code = 'passCode';
  if (!blank(vehicleNo) && !vehicleOk(vehicleNo)) out.vehicleNo = 'vehicle';
  return out;
}

/** A gate pass: the site (new only), a returnable one's return date (not before today), a vendor return's vendor, the destination (2 to 200), the purpose (3 to 300), the vehicle, and 1 to 100
 *  items each described (2 to 200) with a quantity above zero and a unit. */
export function checkPass(f, { today = null, editing = false } = {}) {
  const out = {};
  if (!editing && !f.siteId) out.siteId = 'site';
  if (f.type === 'RETURNABLE') { if (blank(f.expectedReturn)) out.expectedReturn = 'returnDate'; else if (!realDay(f.expectedReturn)) out.expectedReturn = 'date'; else if (today && f.expectedReturn < today) out.expectedReturn = 'returnPast'; }
  if (f.type === 'VENDOR_RETURN' && !f.vendorId) out.vendorId = 'vendor';
  if (len(f.destination) < 2 || len(f.destination) > 200) out.destination = 'destination';
  if (len(f.purpose) < 3 || len(f.purpose) > 300) out.purpose = 'purpose';
  if (!blank(f.vehicleNo) && !vehicleOk(f.vehicleNo)) out.vehicleNo = 'vehicle';
  if (len(f.driverName) > 80) out.driverName = 'text80';
  const items = f.items ?? [];
  if (items.length === 0) out.items = 'passItems';
  if (items.length > 100) out.items = 'items100';
  items.forEach((l, i) => {
    if (len(l.description) < 2 || len(l.description) > 200) out[`items.${i}.description`] = 'passItem';
    if (!qty(l.qty)) out[`items.${i}.qty`] = 'qtyAbove';
    if (len(l.uom) < 1 || len(l.uom) > 20) out[`items.${i}.uom`] = 'uom';
  });
  return out;
}

/** A goods receipt: the store, at least one line counted; each counted line's received above zero, accepted (blank is all) of zero or more and not above received, the challan quantity of zero or
 *  more, batch and heat up to 40, the manufacture date not after today; the challan and invoice numbers up to 40. `offline` drops the store (the phone's copy chooses it later). */
export function checkGrn(f, { today = null, offline = false } = {}) {
  const out = {};
  if (!offline && !f.storeId) out.storeId = 'store';
  if (len(f.challanNo) > 40) out.challanNo = 'text40';
  if (len(f.invoiceNo) > 40) out.invoiceNo = 'text40';
  const lines = f.lines ?? [];
  let counted = 0;
  lines.forEach((l, i) => {
    const k = (x) => `lines.${i}.${x}`;
    if (blank(l.receivedQty) && blank(l.acceptedQty)) return;
    counted += 1;
    if (!qty(l.receivedQty)) out[k('receivedQty')] = 'qtyAbove';
    if (!zeroQty(l.acceptedQty)) out[k('acceptedQty')] = 'qtyZero';
    else if (!out[k('receivedQty')] && !blank(l.acceptedQty) && Number(l.acceptedQty) > Number(l.receivedQty)) out[k('acceptedQty')] = 'acceptedOver';
    if (!zeroQty(l.challanQty)) out[k('challanQty')] = 'qtyZero';
    if (len(l.batchNo) > 40) out[k('batchNo')] = 'text40';
    if (len(l.heatNo) > 40) out[k('heatNo')] = 'text40';
    if (!blank(l.mfgDate)) { if (!realDay(l.mfgDate)) out[k('mfgDate')] = 'date'; else if (today && l.mfgDate > today) out[k('mfgDate')] = 'notFuture'; }
  });
  if (counted === 0) out.lines = 'receivedSome';
  return out;
}

/** Quality control's results: for each line a passed and a failed quantity of zero or more, together not above what waits; at least one given. `rows` = [{ id, awaitingQc }], `res` = { id: { p, f } }. */
export function checkInspection(rows, res) {
  const out = {};
  let given = 0;
  for (const l of rows) {
    const v = res[l.id] ?? {};
    if (blank(v.p) && blank(v.f)) continue;
    if (!zeroQty(v.p) || !zeroQty(v.f)) { out[`results.${l.id}`] = 'qtyZero'; continue; }
    const sum = Number(v.p || 0) + Number(v.f || 0);
    if (sum <= 0) continue;
    given += 1;
    if (sum > l.awaitingQc + 1e-9) out[`results.${l.id}`] = 'inspectOver';
  }
  if (given === 0 && Object.keys(out).length === 0) out.results = 'inspectSome';
  return out;
}

/** A return to the vendor: a reason of 5 to 1000 and at least one line with a quantity above zero, no more than can be returned. `rows` = [{ id, returnableQty }], `qtys` = { id: text }. */
export function checkRtv(rows, qtys, reason) {
  const out = {};
  let chosen = 0;
  for (const l of rows) {
    const v = qtys[l.id];
    if (blank(v)) continue;
    if (!qty(v)) { if (Number(v) !== 0) out[`lines.${l.id}`] = 'qtyAbove'; continue; }
    chosen += 1;
    if (Number(v) > l.returnableQty + 1e-9) out[`lines.${l.id}`] = 'returnOver';
  }
  if (chosen === 0 && Object.keys(out).length === 0) out.lines = 'returnSome';
  Object.assign(out, checkReason(reason));
  return out;
}

/** A material issue: the work authorisation, the store, who receives (a subcontractor chosen, a crew chosen, or a name of up to 120), the receiver's user up to 60, at least one line with a
 *  quantity above zero, batch up to 40, a chargeable issue's rate of zero or more with 2 decimals. */
export function checkIssue(f) {
  const out = {};
  if (!f.waId) out.waId = 'wa';
  if (!f.storeId) out.storeId = 'store';
  const sub = String(f.type ?? '').startsWith('SUBCO');
  if (sub) { if (!f.toId) out.toId = 'subcontractor'; }
  else if (f.toKind === 'CREW') { if (!f.toId) out.toId = 'crew'; }
  else if (blank(f.toName)) out.toName = 'receiverWho'; else if (len(f.toName) > 120) out.toName = 'text120';
  if (len(f.receiverUser) > 60) out.receiverUser = 'text60';
  const lines = f.lines ?? [];
  let some = 0;
  lines.forEach((l, i) => {
    if (blank(l.qty)) return;
    if (!qty(l.qty)) { if (Number(l.qty) !== 0) out[`lines.${i}.qty`] = 'qtyAbove'; return; }
    some += 1;
    if (len(l.batchNo) > 40) out[`lines.${i}.batchNo`] = 'text40';
    if (f.type === 'SUBCO_CHARGEABLE' && !blank(l.chargeRate) && !money(l.chargeRate)) out[`lines.${i}.chargeRate`] = 'rate';
  });
  if (f.waId && some === 0 && !Object.keys(out).some((k) => k.startsWith('lines.'))) out.lines = 'issueSome';
  return out;
}

/** The receiver's acknowledgement: the six-digit code, or a name of 2 to 120 and the photo of the signature. */
export function checkAck(method, { otp, name, file } = {}) {
  if (method === 'OTP') return /^\d{6}$/.test(String(otp ?? '')) ? {} : { otp: 'otp6' };
  const out = {};
  if (len(name) < 2 || len(name) > 120) out.receiverName = 'signatureName';
  if (!file) out.signatureFileId = 'signatureFile';
  return out;
}

/** A receipt's documents amended after approval: a new invoice number of 1 to 40 and a reason of 5 to 1000. */
export function checkGrnAmend({ invoiceNo, reason }) {
  const out = {};
  if (blank(invoiceNo)) out.invoiceNo = 'invoiceNo'; else if (len(invoiceNo) > 40) out.invoiceNo = 'text40';
  Object.assign(out, checkReason(reason));
  return out;
}

// ---- P461-P470: site returns, free issue, transfers, counts and scrap (parts 16.04-16.06) ----
const qtyZero = (x) => { const n = Number(x); return Number.isFinite(n) && n >= 0 && n <= 1e9 && dp(n, 3); };
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** A return from site: a reason of 5 to 1000 and at least one line with a quantity above zero, no more than was issued and not yet returned. `rows` = [{ id, qty, returnedQty }], `qtys` = { id: text }. */
export function checkSiteReturn(rows, qtys, reason) {
  return checkRtv(rows.map((l) => ({ id: l.id, returnableQty: Number(l.qty) - Number(l.returnedQty || 0) })), qtys, reason);
}

/** The reconciliation of the free issue: a project and a month such as 2026-12. */
export function checkReconcile({ projectId, period } = {}) {
  const out = {};
  if (!projectId) out.projectId = 'project';
  if (!MONTH.test(String(period ?? ''))) out.period = 'month';
  return out;
}

/** A transfer request: the two stores (not the same), a wanted-by day not before today, a reason up to 500, and lines with an item and a quantity above zero (at least one, at most 200). */
export function checkTransfer(f, { today = null } = {}) {
  const out = {};
  if (!f.fromStoreId) out.fromStoreId = 'store';
  if (!f.toStoreId) out.toStoreId = 'toStore'; else if (f.fromStoreId && String(f.toStoreId) === String(f.fromStoreId)) out.toStoreId = 'otherStore';
  if (!blank(f.requiredBy)) { if (!realDay(f.requiredBy)) out.requiredBy = 'date'; else if (today && f.requiredBy < today) out.requiredBy = 'requiredPast'; }
  if (len(f.reason) > 500) out.reason = 'text500';
  const lines = f.lines ?? [];
  let some = 0;
  lines.forEach((l, i) => {
    const has = Boolean(l.itemId); const typed = !blank(l.qty);
    if (!has && !typed) return;
    if (!has) out[`lines.${i}.itemId`] = 'item';
    if (!typed || !qty(l.qty)) out[`lines.${i}.qty`] = 'qtyAbove';
    if (has && typed && qty(l.qty)) some += 1;
  });
  if (some === 0 && !Object.keys(out).some((k) => k.startsWith('lines.'))) out.lines = 'transferSome';
  if (lines.length > 200) out.lines = 'lines200';
  return out;
}

/** The dispatch of a transfer: a vehicle number of 4 to 20 (letters, digits, spaces or -) if given, the driver up to 80, the e-way bill up to 20. */
export function checkDispatch(d) {
  const out = {};
  if (!blank(d.vehicleNo) && !vehicleOk(d.vehicleNo)) out.vehicleNo = 'vehicle';
  if (len(d.driverName) > 80) out.driverName = 'text80';
  if (len(d.ewayBillNo) > 20) out.ewayBillNo = 'text20';
  return out;
}

/** A receipt of a transfer: received and damaged of zero or more with 3 decimals, together no more than is on the road, a note up to 300; something received or damaged, or the receipt marked final.
 *  `rows` = [{ id, inTransitQty }], `v` = { id: { rec, dam, note } }. */
export function checkReceive(rows, v, final) {
  const out = {};
  let some = false;
  for (const l of rows) {
    const x = v[l.id] ?? {};
    const rec = blank(x.rec) ? 0 : Number(x.rec); const dam = blank(x.dam) ? 0 : Number(x.dam);
    if (!blank(x.rec) && !qtyZero(x.rec)) out[`l.${l.id}.rec`] = 'qtyZero';
    if (!blank(x.dam) && !qtyZero(x.dam)) out[`l.${l.id}.dam`] = 'qtyZero';
    if (!out[`l.${l.id}.rec`] && !out[`l.${l.id}.dam`] && rec + dam > Number(l.inTransitQty) + 1e-9) out[`l.${l.id}.rec`] = 'receiveOver';
    if (len(x.note) > 300) out[`l.${l.id}.note`] = 'text300';
    if (rec > 0 || dam > 0) some = true;
  }
  if (!some && !final && Object.keys(out).length === 0) out.lines = 'receiveSome';
  return out;
}

/** A count plan: the store and a scheduled day. */
export function checkCountPlan(f) {
  const out = {};
  if (!f.storeId) out.storeId = 'store';
  if (blank(f.scheduledDate)) out.scheduledDate = 'date'; else if (!realDay(f.scheduledDate)) out.scheduledDate = 'date';
  return out;
}

/** Counted quantities: zero or more with 3 decimals, at least one line counted. `vals` = { lineId: text }. */
export function checkCounts(lines, vals) {
  const out = {};
  let some = 0;
  for (const l of lines) {
    const v = vals[l.id];
    if (blank(v)) continue;
    if (!qtyZero(v)) out[`l.${l.id}`] = 'qtyZero'; else some += 1;
  }
  if (some === 0 && Object.keys(out).length === 0) out.lines = 'countSome';
  return out;
}

/** The reasons of a count variance: each given reason of 3 to 300, at least one. `lines` = [{ id }], `reasons` = { id: text }. */
export function checkVarianceReasons(lines, reasons) {
  const out = {};
  let some = 0;
  for (const l of lines) {
    const r = reasons[l.id];
    if (blank(r)) continue;
    if (len(r) < 3) out[`r.${l.id}`] = 'reason3'; else if (len(r) > 300) out[`r.${l.id}`] = 'text300'; else some += 1;
  }
  if (some === 0 && Object.keys(out).length === 0) out.reasons = 'reasonSome';
  return out;
}

/** Scrap put in the register: the store, what it is in 2 to 200, a quantity above zero, a unit up to 20 when it is not an item, a weight of zero or more. */
export function checkScrapEntry(f) {
  const out = {};
  if (!f.storeId) out.storeId = 'store';
  if (len(f.description) < 2) out.description = 'scrapWhat'; else if (len(f.description) > 200) out.description = 'text200';
  if (!qty(f.qty)) out.qty = 'qtyAbove';
  if (!f.itemId && len(f.uom) > 20) out.uom = 'uom';
  if (!blank(f.weightKg) && !qtyZero(f.weightKg)) out.weightKg = 'qtyZero';
  return out;
}

/** A disposal: the store, the scrap chosen (1 to 200), for a sale or an auction the dealer and an amount above zero with 2 decimals; a reason up to 500. */
export function checkDisposal(f) {
  const out = {};
  if (!f.storeId) out.storeId = 'store';
  if (!(f.ids ?? []).length) out.entryIds = 'pickScrap'; else if (f.ids.length > 200) out.entryIds = 'lines200';
  if (f.method !== 'WRITE_OFF') {
    if (!f.buyerPartnerId) out.buyerPartnerId = 'dealer';
    if (!money(f.amount) || Number(f.amount) <= 0) out.amount = 'saleAmount';
  }
  if (len(f.reason) > 500) out.reason = 'text500';
  return out;
}

/** The sale invoice of a disposal: 1 to 40. */
export const checkInvoice = (v) => (blank(v) ? { invoiceNo: 'invoiceNo' } : len(v) > 40 ? { invoiceNo: 'text40' } : {});

// ---- P471-P480: reorder, labels, returnable assets and small assets (parts 16.07 to 16.09) ----
const intIn = (x, lo, hi) => { const n = Number(x); return !blank(x) && Number.isInteger(n) && n >= lo && n <= hi; };

/** A reorder change set: a real effective day, a reason up to 500, lines (1 to 500) each with an item once and quantities of zero or more with 3 decimals, the lead days a whole number 0 to 365.
 *  `lines` = [{ itemId, minQty, reorderLevel, reorderQty, maxQty, leadDays }]; a blank quantity is zero, as the page sends it. */
export function checkReorderChange({ lines = [], effectiveFrom, reason } = {}) {
  const out = {};
  if (!blank(effectiveFrom) && !realDay(effectiveFrom)) out.effectiveFrom = 'date';
  if (len(reason) > 500) out.reason = 'text500';
  const seen = new Set(); let some = 0;
  lines.forEach((l, i) => {
    if (!l.itemId) { if (['minQty', 'reorderLevel', 'reorderQty', 'maxQty'].some((k) => !blank(l[k]))) out[`l.${i}.itemId`] = 'item'; return; }
    if (seen.has(String(l.itemId))) out[`l.${i}.itemId`] = 'itemTwice'; seen.add(String(l.itemId)); some += 1;
    for (const k of ['minQty', 'reorderLevel', 'reorderQty', 'maxQty']) if (!blank(l[k]) && !qtyZero(l[k])) out[`l.${i}.${k}`] = 'qtyZero';
    if (!blank(l.leadDays) && !intIn(l.leadDays, 0, 365)) out[`l.${i}.leadDays`] = 'leadDays';
  });
  if (some === 0 && !Object.keys(out).some((k) => k.startsWith('l.'))) out.lines = 'reorderSome';
  if (lines.length > 500) out.lines = 'lines500';
  return out;
}

/** Labels to print: at least one chosen (at most 200), copies a whole number 1 to 100. */
export function checkLabels({ picked = [], copies } = {}) {
  const out = {};
  if (!picked.length) out.picked = 'pickLabel'; else if (picked.length > 200) out.picked = 'lines200';
  if (!intIn(copies, 1, 100)) out.copies = 'copies';
  return out;
}

/** An asset in the returnable catalogue: the item, a unit weight of zero or more (3 decimals), the internal rate and replacement value in rupees (2 decimals), the life 0 to 600 months. */
export function checkRtaAsset(f) {
  const out = {};
  if (!f.itemId) out.itemId = 'item';
  if (!blank(f.unitWeight) && !qtyZero(f.unitWeight)) out.unitWeight = 'qtyZero';
  if (!money(f.internalRate)) out.internalRate = 'money';
  if (!money(f.replacementValue)) out.replacementValue = 'money';
  if (!blank(f.lifeMonths) && !intIn(f.lifeMonths, 0, 600)) out.lifeMonths = 'life';
  return out;
}

const RTA_FROM = ['ISSUE', 'TRANSFER', 'HIRE_OUT', 'REPAIR_OUT', 'REPAIR_IN']; const RTA_TO = ['RECEIPT', 'TRANSFER', 'HIRE_IN', 'RETURN'];
/** A returnable asset movement, as the server checks it (rta.js prepare): the stores its type needs (not the same twice), for an issue a work front or subcontractor, the project and an expected return
 *  not before the day, a hire for hired assets; for a return what is held and a split above zero and not above it; for a hire-in the vendor, a rate above zero; a quantity above zero; a day not after
 *  today; the texts within their lengths. `held` is the quantity the chosen holding has, when known. */
export function checkRtaMovement(f, { today = null, held = null } = {}) {
  const out = {}; const T = f.type;
  if (!f.itemId) out.itemId = 'item';
  if (RTA_FROM.includes(T) && !f.fromStoreId) out.fromStoreId = 'store';
  if (RTA_TO.includes(T) && !f.toStoreId) out.toStoreId = 'toStore';
  if (T === 'TRANSFER' && f.fromStoreId && String(f.fromStoreId) === String(f.toStoreId)) out.toStoreId = 'otherStore';
  if (T === 'ISSUE') {
    if (!f.partyId && blank(f.workFront)) out.workFront = 'frontOrParty'; else if (len(f.workFront) > 80) out.workFront = 'text80';
    if (!f.projectId) out.projectId = 'project';
    if (blank(f.expectedReturn)) out.expectedReturn = 'expectedReturn'; else if (!realDay(f.expectedReturn)) out.expectedReturn = 'date'; else if (realDay(f.movementDate) && f.expectedReturn < f.movementDate) out.expectedReturn = 'expectedBefore';
    if (f.ownership === 'HIRED' && !f.hireId) out.hireId = 'hire';
  }
  if (T === 'HIRE_OUT' && !f.hireId) out.hireId = 'hire';
  if (T === 'RETURN') {
    if (!f.holdingId) out.holdingId = 'holding';
    const parts = ['qtyGood', 'qtyRepairable', 'qtyScrap', 'qtyLost']; let sum = 0;
    for (const k of parts) { if (blank(f[k])) continue; if (!qtyZero(f[k])) out[k] = 'qtyZero'; else sum += Number(f[k]); }
    if (!parts.some((k) => out[k])) { if (sum <= 0) out.qtyGood = 'returnSome'; else if (held != null && sum > Number(held) + 1e-9) out.qtyGood = 'holdOnly'; }
  } else if (!qty(f.qty)) out.qty = 'qtyAbove';
  if (T === 'HIRE_IN') {
    if (!f.vendorId) out.vendorId = 'hireVendor';
    if (blank(f.hireRate) || !(Number(f.hireRate) > 0) || Number(f.hireRate) > 1e8) out.hireRate = 'hireRate';
    if (len(f.orderRef) > 60) out.orderRef = 'text60';
  }
  if (blank(f.movementDate) || !realDay(f.movementDate)) out.movementDate = 'date'; else if (today && f.movementDate > today) out.movementDate = 'notFuture';
  if (len(f.reason) > 500) out.reason = 'text500';
  return out;
}

/** The vendor's bill against a hire period: its number (1 to 40) and amount in rupees (2 decimals). */
export function checkHireBill({ no, amount } = {}) {
  const out = {};
  if (blank(no)) out.billNo = 'billNo'; else if (len(no) > 40) out.billNo = 'text40';
  if (!money(amount)) out.billAmount = 'money';
  return out;
}

/** A small asset: the item and store, the texts up to 60, a value in rupees, inspection every 0 to 3650 days, a calibration due day when it needs calibration. */
export function checkSmallAsset(f) {
  const out = {};
  if (!f.itemId) out.itemId = 'item';
  if (!f.storeId) out.storeId = 'store';
  for (const k of ['serialNo', 'make', 'model', 'purchaseRef']) if (len(f[k]) > 60) out[k] = 'text60';
  if (!blank(f.value) && !money(f.value)) out.value = 'money';
  if (!blank(f.inspectionDays) && !intIn(f.inspectionDays, 0, 3650)) out.inspectionDays = 'days3650';
  if (f.calibrationRequired) { if (blank(f.calibrationDue)) out.calibrationDue = 'calDue'; else if (!realDay(f.calibrationDue)) out.calibrationDue = 'date'; }
  return out;
}

/** One action on a small asset (`kind` as the page names it), with what was typed `v`. */
export function checkAssetAction(kind, v = {}) {
  const out = {};
  if (kind === 'issue' || kind === 'transfer') { if (!v.custodianId) out.custodianId = 'custodian'; }
  if (kind === 'ack') { if (!/^\d{6}$/.test(String(v.otp ?? '').trim())) out.otp = 'otp6'; }
  if (kind === 'sign') { if (blank(v.signedBy)) out.signedBy = 'signatureName'; else if (len(v.signedBy) > 80) out.signedBy = 'text80'; }
  if (kind === 'inspect' && !blank(v.nextDays) && !intIn(v.nextDays, 0, 3650)) out.nextDays = 'days3650';
  if (kind === 'calibrate') { if (len(v.certificateNo) < 2) out.certificateNo = 'certificate'; else if (len(v.certificateNo) > 60) out.certificateNo = 'text60'; if (len(v.lab) > 120) out.lab = 'text120'; if (!realDay(v.dueDate)) out.dueDate = 'date'; }
  if (kind === 'repairOut' && len(v.reference) > 80) out.reference = 'text80';
  if (kind === 'repairIn' && !blank(v.cost) && !money(v.cost)) out.cost = 'money';
  if (kind === 'dispose') { if (len(v.reason) < 5) out.reason = 'reason5'; else if (len(v.reason) > 1000) out.reason = 'text1000'; if ((v.method ?? 'SCRAP') === 'SALE' && !blank(v.amount) && !money(v.amount)) out.amount = 'money'; }
  if (kind === 'loss') { if (len(v.description) < 5) out.description = 'lossWhat'; else if (len(v.description) > 1000) out.description = 'text1000'; }
  if (['return', 'inspect'].includes(kind) && len(v.note) > 300) out.note = 'text300';
  return out;
}

/** The investigation of a loss: up to 2000; recovered from salary or a subcontractor needs the person and an amount above zero, not above the value of the asset (paise). */
export function checkLossReport(e, assetValue = null) {
  const out = {};
  if (len(e.investigation) > 2000) out.investigation = 'text2000';
  if (['SALARY', 'SUBCONTRACTOR'].includes(e.recoveryFrom)) {
    if (!e.recoveryPartyId) out.recoveryPartyId = 'recoverWho';
    if (!money(e.recoveryAmount) || Number(e.recoveryAmount) <= 0) out.recoveryAmount = 'recoverAmount';
    else if (assetValue != null && Number(e.recoveryAmount) * 100 > assetValue + 1e-6) out.recoveryAmount = 'recoverAbove';
  }
  return out;
}

// ---- P481-P485: custody and calibration, the monthly reconciliation and its trend, the materials dashboard and funnel ------------------------------------------------------------------------------------

/** The calibration window: blank (the company's default) or a whole number of days from 0 to 365 (the server's parseAstCalDueQ). */
export const checkDueDays = (v) => { if (blank(v)) return {}; const n = Number(v); return Number.isInteger(n) && n >= 0 && n <= 365 ? {} : { days: 'days365' }; };

/** A month of the reconciliation: a real month, not after this one. */
export function checkMonth(period, { thisMonth = null } = {}) {
  if (!MONTH.test(String(period ?? ''))) return { period: 'month' };
  if (thisMonth && period > thisMonth) return { period: 'monthNotBegun' };
  return {};
}

/** The months of the wastage trend: real months, the end not before the start. */
export function checkMonths({ from, to } = {}) {
  const out = {};
  if (!blank(from) && !MONTH.test(from)) out.from = 'month';
  if (!blank(to) && !MONTH.test(to)) out.to = 'month';
  if (!out.from && !out.to && !blank(from) && !blank(to) && to < from) out.to = 'toBeforeFrom';
  return out;
}

/** A key material: the item and an allowed wastage from 0 to 100 per cent. */
export function checkKeyMaterial({ itemId, pct } = {}) {
  const out = {};
  if (!itemId) out.itemId = 'item';
  const n = Number(pct); if (blank(pct) || !Number.isFinite(n) || n < 0 || n > 100) out.defaultWastagePct = 'pct100';
  return out;
}

/** The explanations of a reconciliation before it goes up (BR-02): every line beyond the allowed wastage has its reason and an explanation; a subcontractor's wastage names who pays and how much
 *  (more than zero, rupees with 2 decimals). The server counts the length the company asks for and the value of the excess. `lines` are the server's lines, `ed(line, key)` what is on the page. */
export function checkReconLines(lines, ed) {
  const out = {};
  lines.forEach((l, i) => {
    const code = ed(l, 'reasonCode'); const text = ed(l, 'explanation');
    if (len(text) > 1000) out[`lines.${i}.explanation`] = 'text1000';
    const amt = ed(l, 'recoveryAmount');
    if (!blank(amt)) { const n = Number(amt); if (!Number.isFinite(n) || n < 0 || !dp(n, 2)) out[`lines.${i}.recoveryAmount`] = 'money'; }
    if (!l.overAllowed) return;
    if (!code) out[`lines.${i}.reasonCode`] = 'reasonCode';
    if (blank(text)) out[`lines.${i}.explanation`] = 'explain';
    if (code === 'SUB_WASTAGE') { if (!ed(l, 'recoveryPartyId')) out[`lines.${i}.recoveryPartyId`] = 'party'; if (!(Number(amt) > 0)) out[`lines.${i}.recoveryAmount`] = 'recovery'; }
  });
  return out;
}

/** A note on a reconciliation: 3 to 1000 characters. */
export const checkNote = (text) => (len(text) < 3 ? { note: 'note3' } : len(text) > 1000 ? { note: 'text1000' } : {});

/** The period of the materials dashboard and the funnel (mmd.js ctx): real days, the end not before the start, and with no end given (the server's today) a start that is not after today. */
export function checkMmdPeriod({ from, to } = {}, { today } = {}) {
  const out = checkPeriod({ from, to });
  if (!out.from && blank(to) && !blank(from) && today && from > today) out.from = 'fromAfterToday';
  return out;
}
