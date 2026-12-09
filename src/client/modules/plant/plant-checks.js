// P486-P490: what the plant API refuses (plant/validators.js, equipment.js checkFields and alloc.js rcheck, part 17.01-17.02), said on the page before anything is sent. Each check returns
// { field: key }; the page words the key as plant check.<key> and links it to the control. The server decides the rest (an active class and partner, duplicate codes, the project scope, the approval,
// availability); these only save a round trip and keep what was typed.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const len = (x) => String(x ?? '').trim().length;
const blank = (x) => len(x) === 0;
const dp = (n, k) => Math.abs(n * 10 ** k - Math.round(n * 10 ** k)) < 1e-6;
const realDay = (v) => DAY.test(String(v)) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
/** Blank, or a number of zero or more up to `max` with at most `d` decimals. */
const amount = (x, d, max) => { if (blank(x)) return true; const n = Number(x); return Number.isFinite(n) && n >= 0 && n <= max && dp(n, d); };
const longer = (f, out, limits) => { for (const [k, n] of Object.entries(limits)) if (len(f[k]) > n) out[k] = `text${n}`; };

/** A reason of 5 to 1000 characters (the server's parseReason). */
export const checkReason = (text) => (len(text) < 5 ? { reason: 'reason5' } : len(text) > 1000 ? { reason: 'text1000' } : {});

/** An approver's decision: a return or a rejection says why in 5 or more characters. */
export const checkDecision = (action, comment) => (action !== 'approve' && len(comment) < 5 ? { comment: 'reason5' } : {});

/** A machine: the class (and, with `submit`, what sending for approval needs); for a hired or a subcontractor's machine its owner; a year of manufacture from 1950 to next year; the purchase value in rupees (2 decimals); tank and norm (3 decimals);
 *  a site only with its project; the text lengths of the server. */
export function checkEquipment(f, { thisYear = new Date().getFullYear(), submit = false } = {}) {
  const out = {};
  if (submit) {
    // what sending for approval also needs (equipment.js submit): a road vehicle's registration, a lifting machine's rated capacity, the fuel norm of a machine that burns fuel
    if (f.roadVehicle && blank(f.regNo)) out.regNo = 'regNoRoad';
    if (f.lifting && blank(f.capacity)) out.capacity = 'capacityLifting';
    if (f.fuelType !== 'NONE' && f.fuelType !== 'ELECTRIC' && !(Number(f.fuelNorm) > 0)) out.fuelNorm = 'fuelNormNeeded';
  }
  if (!f.classItemId) out.classItemId = 'classItem';
  if (f.ownership !== 'OWNED' && !f.ownerPartnerId) out.ownerPartnerId = 'owner';
  if (!blank(f.year)) { const y = Number(f.year); if (!Number.isInteger(y) || y < 1950 || y > thisYear + 1) out.year = 'year'; }
  if (!amount(f.purchaseValue, 2, 1e11)) out.purchaseValue = 'money';
  if (!blank(f.purchaseDate) && !realDay(f.purchaseDate)) out.purchaseDate = 'date';
  if (!amount(f.tankCapacity, 3, 1e9)) out.tankCapacity = 'qty3';
  if (!amount(f.fuelNorm, 3, 1e9)) out.fuelNorm = 'qty3';
  if (f.siteId && !f.projectId) out.siteId = 'siteNeedsProject';
  longer(f, out, { assetCode: 40, make: 80, model: 80, serialNo: 80, chassisNo: 80, engineNo: 80, regNo: 20, capacity: 80, gpsDeviceId: 60, operatorLicenceClass: 40 });
  return out;
}

/** A change of status: the new status; a deployed machine needs its project; a site only with its project; a note up to 500. */
export function checkState(sv) {
  const out = {};
  if (!sv.state) out.state = 'newState';
  if (sv.state === 'DEPLOYED' && !sv.projectId) out.projectId = 'deployProject';
  if (sv.siteId && !sv.projectId) out.siteId = 'siteNeedsProject';
  if (len(sv.note) > 500) out.note = 'text500';
  return out;
}

/** A certificate: the number up to 60, the issuer up to 120, real dates and the end not before the start. */
export function checkDocument(d) {
  const out = {};
  if (!blank(d.validFrom) && !realDay(d.validFrom)) out.validFrom = 'date';
  if (!blank(d.validUntil) && !realDay(d.validUntil)) out.validUntil = 'date';
  if (!out.validFrom && !out.validUntil && !blank(d.validFrom) && !blank(d.validUntil) && d.validUntil < d.validFrom) out.validUntil = 'untilBeforeFrom';
  longer(d, out, { number: 60, issuer: 120 });
  return out;
}

/** A requisition: the project, the class, a whole quantity from 1 to 1000, real dates with the end not before the start, what it is for (3 to 300), the capacity up to 80, a site only with its
 *  project. */
export function checkRequisition(f) {
  const out = {};
  if (!f.projectId) out.projectId = 'project';
  if (f.siteId && !f.projectId) out.siteId = 'siteNeedsProject';
  if (!f.classItemId) out.classItemId = 'classItem';
  const q = Number(f.qty); if (blank(f.qty) || !Number.isInteger(q) || q < 1 || q > 1000) out.qty = 'qty1000';
  if (!realDay(f.fromDate)) out.fromDate = 'date';
  if (!realDay(f.toDate)) out.toDate = 'date';
  if (!out.fromDate && !out.toDate && f.toDate < f.fromDate) out.toDate = 'toBeforeFrom';
  if (len(f.purpose) < 3) out.purpose = 'purpose3'; else if (len(f.purpose) > 300) out.purpose = 'text300';
  if (len(f.capacity) > 80) out.capacity = 'text80';
  return out;
}

/** Meeting a requisition by hire: a whole number of machines up to what is still to be found, and why. */
export function checkHire(h, { open = 1000 } = {}) {
  const out = {};
  const q = Number(h.qty); if (blank(h.qty) || !Number.isInteger(q) || q < 0 || q > open) out.qty = 'hireQty';
  if (len(h.reason) < 5) out.reason = 'reason5'; else if (len(h.reason) > 500) out.reason = 'text500';
  return out;
}

// P491-P500: allocations and their movements (alloc.js acheck, mobilise, arrive, demobilise, transfer; validators parseAlloc*, parseMobilise, parseArrive, parseDemobilise, parseTransfer, parseAssign), daily logs (logs.js derive
// and submit, parseLog*), fuel issues and dips (fuel.js issue derive and submit, dip; parseFuelIssue*, parseDipRecord). Meters only go forward; a correction of a verified record is the amend of an authorised person on the record.
const STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/;
/** Required: a number of zero or more with at most 3 decimals (meters, hours, litres). */
const need3 = (x, max = 1e9) => !blank(x) && amount(x, 3, max);
const lateDay = (v, today) => Boolean(today) && realDay(v) && v > today;

/** A period of days (reports, the calendar): real days with the end not before the start, and with `maxDays` no longer than that. */
export function checkPeriod({ from, to }, { maxDays = 0 } = {}) {
  const out = {};
  if (!realDay(from)) out.from = 'date';
  if (!realDay(to)) out.to = 'date';
  if (!out.from && !out.to && to < from) out.to = 'toBeforeFrom';
  else if (!out.from && !out.to && maxDays && (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 > maxDays) out.to = `period${maxDays}`;
  return out;
}

/** An allocation: the project, the machine, real dates in order, a site only with its project, the internal rate in rupees. */
export function checkAllocation(f) {
  const out = {};
  if (!f.projectId) out.projectId = 'project';
  if (f.siteId && !f.projectId) out.siteId = 'siteNeedsProject';
  if (!f.equipmentId) out.equipmentId = 'machine';
  if (!realDay(f.fromDate)) out.fromDate = 'date';
  if (!realDay(f.toDate)) out.toDate = 'date';
  if (!out.fromDate && !out.toDate && f.toDate < f.fromDate) out.toDate = 'toBeforeFrom';
  if (!amount(f.internalRate, 2, 1e11)) out.internalRate = 'money';
  return out;
}

/** Sending a machine: the transport lengths, the meter at departure (blank or 3 decimals) and a day that has come. */
export function checkMobilise(f, { today } = {}) {
  const out = {};
  longer(f, out, { vehicleNo: 20, trailerNo: 20, driverName: 80, gatePassNo: 40 });
  if (!amount(f.dispatchMeter, 3, 1e9)) out.dispatchMeter = 'qty3';
  if (!realDay(f.dispatchedOn)) out.dispatchedOn = 'date'; else if (lateDay(f.dispatchedOn, today)) out.dispatchedOn = 'notFuture';
  return out;
}

/** The arrival: the meter (never below the reading at departure), a day not before the machine left and not to come, the checklist notes up to 300. */
export function checkArrive(f, { dispatchMeter = null, dispatchedOn = null, today } = {}) {
  const out = {};
  if (blank(f.arrivalMeter)) out.arrivalMeter = 'meterNeeded'; else if (!need3(f.arrivalMeter)) out.arrivalMeter = 'qty3'; else if (dispatchMeter != null && Number(f.arrivalMeter) < dispatchMeter) out.arrivalMeter = 'meterBack';
  if (!realDay(f.arrivedOn)) out.arrivedOn = 'date'; else if (lateDay(f.arrivedOn, today)) out.arrivedOn = 'notFuture'; else if (dispatchedOn && f.arrivedOn < dispatchedOn) out.arrivedOn = 'beforeLeft';
  for (const [code, line] of Object.entries(f.checklist ?? {})) if (len(line.note) > 300) out[`checklist.${code}`] = 'text300';
  return out;
}

/** The departure: the meter (never below the reading on arrival), a day not before the arrival and not to come, a note up to 300. */
export function checkDemobilise(f, { arrivalMeter = null, arrivedOn = null, today } = {}) {
  const out = {};
  if (blank(f.departureMeter)) out.departureMeter = 'meterNeeded'; else if (!need3(f.departureMeter)) out.departureMeter = 'qty3'; else if (arrivalMeter != null && Number(f.departureMeter) < arrivalMeter) out.departureMeter = 'meterBack';
  if (!realDay(f.departedOn)) out.departedOn = 'date'; else if (lateDay(f.departedOn, today)) out.departedOn = 'notFuture'; else if (arrivedOn && f.departedOn < arrivedOn) out.departedOn = 'beforeArrived';
  if (len(f.note) > 300) out.note = 'text300';
  return out;
}

/** A transfer: the project it goes to (another project or site than now), a real day, and why in 5 to 300 characters. */
export function checkTransfer(f, { projectId = null, siteId = null } = {}) {
  const out = {};
  if (!f.toProjectId) out.toProjectId = 'project';
  else if (String(f.toProjectId) === String(projectId ?? '') && String(f.toSiteId || '') === String(siteId ?? '')) out.toSiteId = 'samePlace';
  if (!blank(f.onDate) && !realDay(f.onDate)) out.onDate = 'date';
  if (len(f.reason) < 5) out.reason = 'reason5'; else if (len(f.reason) > 300) out.reason = 'text300';
  return out;
}

/** An operator for the machine: the person and real dates in order. */
export function checkOperator(f) {
  const out = {};
  if (!f.pick) out.personId = 'operator';
  if (!realDay(f.fromDate)) out.fromDate = 'date';
  if (!realDay(f.toDate)) out.toDate = 'date';
  if (!out.fromDate && !out.toDate && f.toDate < f.fromDate) out.toDate = 'toBeforeFrom';
  return out;
}

/** A daily log: the machine and a day that has come; both meters, the end not below the start; the hours (3 decimals) adding up to more than nothing and no more than a shift; why the machine was idle;
 *  the unit of work done; the operator of a machine that needs one; the text lengths. */
export function checkLog(f, { today, shiftHours = 24, needsOperator = false } = {}) {
  const out = {};
  if (!f.equipmentId) out.equipmentId = 'machine';
  if (!realDay(f.logDate)) out.logDate = 'date'; else if (lateDay(f.logDate, today)) out.logDate = 'notFuture';
  if (blank(f.startMeter)) out.startMeter = 'meterNeeded'; else if (!need3(f.startMeter)) out.startMeter = 'qty3';
  if (blank(f.endMeter)) out.endMeter = 'meterNeeded'; else if (!need3(f.endMeter)) out.endMeter = 'qty3';
  if (!out.startMeter && !out.endMeter && Number(f.endMeter) < Number(f.startMeter)) out.endMeter = 'endBelowStart';
  const hrs = ['workingHrs', 'idleHrs', 'breakdownHrs']; for (const k of hrs) if (!amount(f[k], 3, 100000)) out[k] = 'qty3';
  const total = hrs.reduce((s, k) => s + (Number(f[k]) || 0), 0);
  if (!out.workingHrs) { if (total === 0) out.workingHrs = 'hoursNeeded'; else if (total > shiftHours + 1e-9) out.workingHrs = 'shiftTooLong'; }
  if (Number(f.idleHrs) > 0 && !f.idleReason) out.idleReason = 'idleReason';
  for (const k of ['workQty', 'fuelLitres']) if (!amount(f[k], 3, 100000)) out[k] = 'qty3';
  if (Number(f.workQty) > 0 && blank(f.workUom)) out.workUom = 'workUom';
  if (needsOperator && !f.operator) out.operator = 'operatorNeeded';
  longer(f, out, { workUom: 20, fuelRef: 60, remarks: 300 });
  return out;
}

/** Sending a log: a flagged reading is explained (5 to 300), the photograph of the meter when the company asks for it, and the vendor's signature on hired equipment. */
export function checkLogSend({ flags = 0, note = '', requirePhoto = false, photo = false, hire = false, signed = false }) {
  const out = {};
  if (flags > 0 && len(note) < 5) out.anomalyNote = 'explainFlag'; else if (len(note) > 300) out.anomalyNote = 'text300';
  if (requirePhoto && !photo) out.meterPhoto = 'meterPhoto';
  if (hire && !signed) out.vendorSignature = 'vendorSign';
  return out;
}

/** A fuel issue: the tank and the machine; a date and time that has come; a meter that never goes back (an unchanged one says why); litres more than zero, within the machine's tank and what the tank holds;
 *  the text lengths. */
export function checkFuelIssue(f, { now, lastMeter = null, capacity = 0, inTank = null } = {}) {
  const out = {};
  if (!f.tankId) out.tankId = 'tank';
  if (!f.equipmentId) out.equipmentId = 'machine';
  if (!STAMP.test(String(f.issueAt ?? '')) || !realDay(String(f.issueAt).slice(0, 10))) out.issueAt = 'stamp'; else if (now && String(f.issueAt).slice(0, 10) > String(now).slice(0, 10)) out.issueAt = 'notFuture';
  if (blank(f.meterReading)) out.meterReading = 'meterNeeded'; else if (!need3(f.meterReading, 1e7)) out.meterReading = 'qty3';
  else if (lastMeter != null && Number(f.meterReading) < lastMeter) out.meterReading = 'meterBack';
  else if (lastMeter != null && Number(f.meterReading) === lastMeter && blank(f.noAdvanceReason)) out.noAdvanceReason = 'noAdvance';
  if (blank(f.litres) || !(Number(f.litres) > 0)) out.litres = 'litres'; else if (!need3(f.litres, 1e7)) out.litres = 'qty3';
  else if (capacity > 0 && Number(f.litres) > capacity) out.litres = 'overTank'; else if (inTank != null && Number(f.litres) > inTank) out.litres = 'tankShort';
  longer(f, out, { noAdvanceReason: 200, receivedBy: 80 });
  return out;
}

/** Sending a fuel issue for verification: the photograph of the meter and the pump, and who received the fuel. */
export function checkFuelSend({ photo = false, receivedBy = '' }) {
  const out = {};
  if (!photo) out.photo = 'pumpPhoto';
  if (blank(receivedBy)) out.receivedBy = 'receivedBy';
  return out;
}

/** A tank dip: the tank; a day that has come and not before the tank opened; the litres (3 decimals) up to the capacity; a note up to 300. */
export function checkDip(f, { today, capacity = 0, openingDate = null } = {}) {
  const out = {};
  if (!f.tankId) out.tankId = 'tank';
  if (!realDay(f.dipDate)) out.dipDate = 'date'; else if (lateDay(f.dipDate, today)) out.dipDate = 'notFuture'; else if (openingDate && f.dipDate < openingDate) out.dipDate = 'beforeOpening';
  if (blank(f.dipLitres)) out.dipLitres = 'litresNeeded'; else if (!need3(f.dipLitres, 1e7)) out.dipLitres = 'qty3'; else if (capacity > 0 && Number(f.dipLitres) > capacity) out.dipLitres = 'overCapacity';
  if (len(f.note) > 300) out.note = 'text300';
  return out;
}

/** A breakdown report: the machine and what happened in 5 to 500 characters. */
export function checkBreakdown(f) {
  const out = {};
  if (!f.equipmentId) out.equipmentId = 'machine';
  if (len(f.description) < 5) out.description = 'happened5'; else if (len(f.description) > 500) out.description = 'text500';
  return out;
}

// P501-P510: fuel stores and receipts (fuel.js tcheck and receive, parseTankCreate, parseFuelReceive), anomalies (parseAnomExplain, parseAnomConfirm, the 15 characters of OTHER), plans and job cards
// (maint.js, parsePlanCreate, parseJobCreate, parseJobComplete, parseWarranty, parseSpareAdd, parseSpareReturn), hire agreements and bills (hire.js bchecks, parseAgrCreate, parseBillCreate). Only what
// the page can know is checked; a code already used, the room left in a tank on a past day, a goods receipt and an overlapping bill are the server's to say.
const money2 = (x) => !blank(x) && amount(x, 2, 1e11);

/** A tank, bowser or fuel card: a code (30) and a name (120); a tank or bowser holds more than nothing and opens with no more than it holds; litres in 3 decimals, the rate in rupees; a site only with its project. */
export function checkTank(f) {
  const out = {};
  if (blank(f.code)) out.code = 'codeNeeded'; else if (len(f.code) > 30) out.code = 'text30';
  if (blank(f.name)) out.name = 'nameNeeded'; else if (len(f.name) > 120) out.name = 'text120';
  if (!amount(f.capacity, 3, 1e7)) out.capacity = 'qty3'; else if (f.type !== 'CARD' && !(Number(f.capacity) > 0)) out.capacity = 'capacityNeeded';
  if (!amount(f.openingLitres, 3, 1e7)) out.openingLitres = 'qty3'; else if (!out.capacity && Number(f.capacity) > 0 && Number(f.openingLitres || 0) > Number(f.capacity)) out.openingLitres = 'openingOver';
  if (!amount(f.openingRate, 2, 1e11)) out.openingRate = 'money';
  if (f.siteId && !f.projectId) out.siteId = 'siteNeedsProject';
  return out;
}

/** Fuel received into a tank: litres more than zero (3 decimals) and no more than the room left today; a day that has come and not before the tank opened; from a goods receipt its number, from a pump
 *  its bill and the rate a litre; the text lengths. */
export function checkReceipt(r, { today, openingDate = null, room = null } = {}) {
  const out = {};
  if (blank(r.litres) || !(Number(r.litres) > 0)) out.litres = 'litres'; else if (!need3(r.litres, 1e7)) out.litres = 'qty3'; else if (room != null && r.receiptDate === today && Number(r.litres) > room) out.litres = 'noRoom';
  if (!realDay(r.receiptDate)) out.receiptDate = 'date'; else if (lateDay(r.receiptDate, today)) out.receiptDate = 'notFuture'; else if (openingDate && r.receiptDate < openingDate) out.receiptDate = 'beforeOpening';
  if (r.source === 'GRN') { if (blank(r.grnNo)) out.grnNo = 'grnNeeded'; else if (len(r.grnNo) > 40) out.grnNo = 'text40'; }
  else {
    if (blank(r.billNo)) out.billNo = 'billNeeded'; else if (len(r.billNo) > 60) out.billNo = 'text60';
    if (blank(r.rate)) out.rate = 'rateNeeded'; else if (!money2(r.rate)) out.rate = 'money';
    if (len(r.pettyRef) > 60) out.pettyRef = 'text60';
  }
  return out;
}

/** Explaining an anomaly: a reason, and what happened in 5 to 500 characters (15 when the reason is "other"). */
export function checkExplain(f) {
  const out = {};
  if (!f.reasonCode) out.reasonCode = 'reasonCode';
  const n = len(f.explanation);
  if (n < 5) out.explanation = 'explain5'; else if (f.reasonCode === 'OTHER' && n < 15) out.explanation = 'explain15'; else if (n > 500) out.explanation = 'text500';
  return out;
}

/** A plan: a code (30) and a task (3 to 200); the class or the machine it is for; an interval more than zero and a warning of zero or more (3 decimals). */
export function checkPlan(f) {
  const out = {};
  if (blank(f.code)) out.code = 'codeNeeded'; else if (len(f.code) > 30) out.code = 'text30';
  if (len(f.task) < 3) out.task = 'task3'; else if (len(f.task) > 200) out.task = 'text200';
  if (f.target === 'class' && !f.classItemId) out.classItemId = 'classItem';
  if (f.target === 'machine' && !f.equipmentId) out.equipmentId = 'machine';
  if (blank(f.interval) || !(Number(f.interval) > 0)) out.interval = 'intervalNeeded'; else if (!need3(f.interval, 1e7)) out.interval = 'qty3';
  if (!amount(f.warnBefore, 3, 1e7)) out.warnBefore = 'qty3';
  return out;
}

/** A job card: the machine; a breakdown says what the complaint is (3 to 500); a preventive one names a service due; the lengths; labour hours and the external cost as numbers. */
export function checkJob(f, { dueCount = 0 } = {}) {
  const out = {};
  if (!f.equipmentId) out.equipmentId = 'machine';
  if (f.type === 'BREAKDOWN' && len(f.complaint) < 3) out.complaint = 'complaint3'; else if (len(f.complaint) > 500) out.complaint = 'text500';
  if (f.type === 'PREVENTIVE' && f.equipmentId && dueCount > 0 && !(f.pm ?? []).length) out.pmStatusIds = 'pickService';
  if (len(f.diagnosis) > 500) out.diagnosis = 'text500';
  longer(f, out, { mechanic: 80, externalRef: 60 });
  if (!amount(f.labourHrs, 3, 100000)) out.labourHrs = 'qty3';
  if (!amount(f.externalCost, 2, 1e11)) out.externalCost = 'money';
  return out;
}

/** Closing the work: what was done (5 to 1000); the meter at service and labour hours (3 decimals); the downtime in order and not to come. */
export function checkJobDone(f, { now } = {}) {
  const out = {};
  if (len(f.workDone) < 5) out.workDone = 'workDone5'; else if (len(f.workDone) > 1000) out.workDone = 'text1000';
  if (!amount(f.meterAtService, 3, 100000)) out.meterAtService = 'qty3';
  if (!amount(f.labourHrs, 3, 100000)) out.labourHrs = 'qty3';
  for (const k of ['downtimeStart', 'downtimeEnd']) if (!blank(f[k])) { if (!STAMP.test(f[k])) out[k] = 'stamp'; else if (now && f[k] > now) out[k] = 'notFuture'; }
  if (!out.downtimeStart && !out.downtimeEnd && !blank(f.downtimeStart) && !blank(f.downtimeEnd) && f.downtimeEnd < f.downtimeStart) out.downtimeEnd = 'downtimeOrder';
  return out;
}

/** A spare asked from stores: the item, the store and a quantity more than zero. A spare returned: a quantity more than zero and up to what is left, and why (3 to 200). */
export function checkSpare(s) {
  const out = {};
  if (!s.itemId) out.itemId = 'item'; if (!s.storeId) out.storeId = 'store';
  if (blank(s.qty) || !(Number(s.qty) > 0)) out.qty = 'qtyNeeded'; else if (!need3(s.qty, 1e7)) out.qty = 'qty3';
  return out;
}
export function checkSpareReturn(r, { max = Infinity } = {}) {
  const out = {};
  if (blank(r.qty) || !(Number(r.qty) > 0)) out.qty = 'qtyNeeded'; else if (!need3(r.qty, 1e7)) out.qty = 'qty3'; else if (Number(r.qty) > max + 1e-9) out.qty = 'overIssued';
  if (len(r.reason) < 3) out.reason = 'reason3'; else if (len(r.reason) > 200) out.reason = 'text200';
  return out;
}

/** A warranty claim: the reference (2 to 60) and the amount in rupees. */
export function checkWarranty(w) {
  const out = {};
  if (len(w.claimRef) < 2) out.claimRef = 'claimRef'; else if (len(w.claimRef) > 60) out.claimRef = 'text60';
  if (!money2(w.claimAmount)) out.claimAmount = blank(w.claimAmount) ? 'amountNeeded' : 'money';
  return out;
}

/** A hire agreement: the machine; the partner unless it is internal; a rate more than zero in rupees; the guaranteed hours (3 decimals), the charges in rupees, GST from 0 to 100; real dates in order. */
export function checkAgreement(f) {
  const out = {};
  if (!f.equipmentId) out.equipmentId = 'machine';
  if (f.direction !== 'INTERNAL' && !f.partnerId) out.partnerId = 'partner';
  if (blank(f.rate) || !(Number(f.rate) > 0)) out.rate = 'rateNeeded'; else if (!money2(f.rate)) out.rate = 'money';
  if (!amount(f.minGuarantee, 3, 100000)) out.minGuarantee = 'qty3';
  for (const k of ['mobCharge', 'demobCharge']) if (!amount(f[k], 2, 1e11)) out[k] = 'money';
  if (f.direction !== 'INTERNAL' && !blank(f.gstPct)) { const g = Number(f.gstPct); if (!Number.isFinite(g) || g < 0 || g > 100) out.gstPct = 'pct100'; }
  if (!realDay(f.from)) out.from = 'date';
  if (!realDay(f.to)) out.to = 'date';
  if (!out.from && !out.to && f.to < f.from) out.to = 'toBeforeFrom';
  return out;
}

/** A hire bill: the agreement; real days in order and a period that has ended; disputed hours (3 decimals, -100000 to 100000) say why. */
export function checkBill(f, { today } = {}) {
  const out = {};
  if (!f.agreementId) out.agreementId = 'agreement';
  if (!realDay(f.periodFrom)) out.periodFrom = 'date';
  if (!realDay(f.periodTo)) out.periodTo = 'date'; else if (lateDay(f.periodTo, today)) out.periodTo = 'periodNotEnded';
  if (!out.periodFrom && !out.periodTo && f.periodTo < f.periodFrom) out.periodTo = 'toBeforeFrom';
  if (!blank(f.disputeHrs)) { const n = Number(f.disputeHrs); if (!Number.isFinite(n) || Math.abs(n) > 100000 || !dp(n, 3)) out.disputeHrs = 'disputeHrs'; else if (n !== 0 && blank(f.disputeReason)) out.disputeReason = 'disputeReason'; }
  if (len(f.disputeReason) > 300) out.disputeReason = 'text300';
  return out;
}

export function checkCostItem(f) {
  const errors = checkPeriod({ from: f.from, to: f.to || f.from });
  if (!f.to) delete errors.to;
  if (!money2(f.monthlyAmount)) errors.monthlyAmount = blank(f.monthlyAmount) ? 'amountNeeded' : 'money';
  return errors;
}

export function checkRecommendation(f) {
  const errors = {};
  if (len(f.reason) < 10) errors.reason = 'reason10';
  if (!amount(f.estValue, 2, 1e11)) errors.estValue = 'money';
  return errors;
}
