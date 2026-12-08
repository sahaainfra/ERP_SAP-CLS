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
