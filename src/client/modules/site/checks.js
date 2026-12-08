// P385-P390: what the site execution API refuses (src/server/modules/site/validators.js, parts 14.01 and 14.02), said on the page before anything is sent. Each check returns { field: key }; the page
// words the key (site.check.*) and links it to the control. The server decides the rest (the plan, the checks panel, the tolerance, the approval chain and who may act); these only save a round trip
// and keep what was typed.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const len = (x) => String(x ?? '').trim().length;
const blank = (x) => len(x) === 0;
const qty = (x, { above = false, max = 1e9 } = {}) => { if (blank(x)) return false; const n = Number(x); return Number.isFinite(n) && n >= 0 && n <= max && (!above || n > 0) && Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-6; };
const money = (x) => { const n = Number(x); return Number.isFinite(n) && n >= 0 && n <= 1e12 && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6; };

/** A work authorisation raised or edited: the site and date (new only), the activity, a quantity above zero, start before end, the crew, an emergency's reason of 5 or more, the permit when needed. */
export function checkWa(f, { editing = false, siteId = null, date = '' } = {}) {
  const out = {};
  if (!editing && !siteId) out.siteId = 'site';
  if (!editing && !DAY.test(String(date ?? ''))) out.planDate = 'date';
  if (blank(f.activityId)) out.activityId = 'activity';
  if (!qty(f.plannedQty, { above: true })) out.plannedQty = 'qtyAbove';
  if (!TIME.test(String(f.startTime ?? ''))) out.startTime = 'time';
  if (!TIME.test(String(f.endTime ?? ''))) out.endTime = 'time';
  else if (TIME.test(String(f.startTime ?? '')) && f.endTime <= f.startTime) out.endTime = 'endBeforeStart';
  if (!f.crewIds?.length) out.crews = 'crew';
  if (!editing && f.emergency && len(f.emergencyReason) < 5) out.emergencyReason = 'reason5';
  if (f.permitRequired && blank(f.permitRef)) out.permitRef = 'permit';
  if (len(f.supervisor) > 80) out.supervisor = 'text80';
  if (!blank(f.budgetAmount) && !money(f.budgetAmount)) out.budgetAmount = 'money';
  if (len(f.holdPoints) > 500) out.holdPoints = 'text500';
  return out;
}
/** A WA closed: the quantity done of zero or more when given, each resource used of zero or more, the reason when a material is off by more than the tolerance. */
export function checkClose({ qty: done, res, beyond, why }) {
  const out = {};
  if (!blank(done) && !qty(done)) out.actualQty = 'qty';
  for (const [k, v] of Object.entries(res)) if (!blank(v) && !qty(v)) out[`res-${k}`] = 'qty';
  if (beyond && len(why) < 5) out.varianceReason = 'reason5';
  return out;
}
/** A work front added: a code of 1 to 30 and a name of 2 to 120. */
export function checkFront(f) {
  const out = {};
  if (len(f.code) < 1 || len(f.code) > 30) out.code = 'code30';
  if (len(f.name) < 2 || len(f.name) > 120) out.name = 'name120';
  return out;
}
/** The lines of a daily plan: each with an activity and a quantity above zero (keys lines.0.plannedQty). */
export function checkDailyLines(rows) {
  const out = {};
  rows.forEach((r, i) => { if (blank(r.activityId)) out[`lines.${i}.activityId`] = 'activity'; if (!qty(r.plannedQty, { above: true })) out[`lines.${i}.plannedQty`] = 'qtyAbove'; });
  return out;
}
/** A time window: both HH:MM, the end after the start. */
export function checkWindow(w) {
  const out = {};
  if (!TIME.test(String(w.startTime ?? ''))) out.startTime = 'time';
  if (!TIME.test(String(w.endTime ?? ''))) out.endTime = 'time';
  else if (TIME.test(String(w.startTime ?? '')) && w.endTime <= w.startTime) out.endTime = 'endBeforeStart';
  return out;
}
/** A decision: approving needs nothing; returning and rejecting say why in 5 or more. */
export function checkDecision(action, comment) { return action !== 'approve' && len(comment) < 5 ? { comment: 'reason5' } : {}; }
/** A DPR's numbers before it is saved: quantities of zero or more, head count whole, hours 0 to 24, rain whole millimetres 0 to 2000 (keys work.0.qty, labour.1.headcount, equipment.0.hoursWorked). */
export function checkDpr(f) {
  const out = {};
  f.work.forEach((w, i) => { if (!qty(w.qty)) out[`work.${i}.qty`] = 'qty'; });
  f.labour.forEach((l, i) => {
    const h = Number(l.headcount); if (blank(l.headcount) || !Number.isInteger(h) || h < 0 || h > 5000) out[`labour.${i}.headcount`] = 'headcount';
    if (!qty(l.manDays, { max: 100000 })) out[`labour.${i}.manDays`] = 'qty';
    if (!blank(l.otHours) && !qty(l.otHours, { max: 100000 })) out[`labour.${i}.otHours`] = 'qty';
  });
  f.materials.forEach((m, i) => { if (!qty(m.qty)) out[`materials.${i}.qty`] = 'qty'; });
  f.equipment.forEach((e, i) => { for (const k of ['hoursWorked', 'hoursIdle', 'hoursBreakdown']) if (!blank(e[k]) && !qty(e[k], { max: 24 })) out[`equipment.${i}.${k}`] = 'hours24'; });
  if (!blank(f.rainMm)) { const r = Number(f.rainMm); if (!Number.isInteger(r) || r < 0 || r > 2000) out.rainMm = 'rain'; }
  if (len(f.summary) > 4000) out.summary = 'text4000';
  return out;
}

// P391-P400: what the report, site conditions and instruction API refuse (validators.js parts 14.02 to 14.05 and dpr-reports.js), said on the page before anything is sent or asked for.
const ord = (d) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;
const dec = (n, places) => Math.abs(n * 10 ** places - Math.round(n * 10 ** places)) < 1e-6;
const num = (x, { min = 0, max, places = 3, whole = false }) => { const n = Number(x); return Number.isFinite(n) && n >= min && n <= max && (whole ? Number.isInteger(n) : dec(n, places)); };
/** A window of days for a report: both dates, the end not before the start, at most `max` days (the server's 93). */
export function checkRange({ from, to }, { max = 93 } = {}) {
  const out = {};
  if (!DAY.test(String(from ?? ''))) out.from = 'date';
  if (!DAY.test(String(to ?? ''))) out.to = 'date';
  if (!out.from && !out.to) { if (to < from) out.to = 'toBeforeFrom'; else if (ord(to) - ord(from) + 1 > max) out.to = 'range93'; }
  return out;
}
/** A weather record: the site (new only), rain 0 to 2000 mm, temperatures -80 to 70 with the lowest not above the highest, humidity a whole 0 to 100, wind 0 to 500, hours lost 0 to 24, a shutdown's reason of 5 or more, notes up to 1000. */
export function checkWeather(f, { editing = false } = {}) {
  const out = {};
  if (!editing && !f.siteId) out.siteId = 'site';
  if (!editing && !DAY.test(String(f.date ?? ''))) out.date = 'date';
  if (!blank(f.rainfallMm) && !num(f.rainfallMm, { max: 2000 })) out.rainfallMm = 'rainMm';
  for (const k of ['tempMin', 'tempMax']) if (!blank(f[k]) && !num(f[k], { min: -80, max: 70 })) out[k] = 'temp';
  if (!out.tempMin && !out.tempMax && !blank(f.tempMin) && !blank(f.tempMax) && Number(f.tempMin) > Number(f.tempMax)) out.tempMin = 'tempOrder';
  if (!blank(f.humidityPct) && !num(f.humidityPct, { max: 100, whole: true })) out.humidityPct = 'pct';
  if (!blank(f.windKmh) && !num(f.windKmh, { max: 500 })) out.windKmh = 'wind';
  if (!blank(f.hoursLost) && !num(f.hoursLost, { max: 24 })) out.hoursLost = 'hours24';
  if (f.shutdown && len(f.shutdownReason) < 5) out.shutdownReason = 'reason5';
  if (len(f.notes) > 1000) out.notes = 'text1000';
  return out;
}
/** A hindrance raised or edited: the site (new only), a title of 3 to 200, the start date, the end not before it, a description up to 4000 (5 or more to send it). */
export function checkHindrance(f, { editing = false, sending = false } = {}) {
  const out = {};
  if (!editing && !f.siteId) out.siteId = 'site';
  if (len(f.title) < 3 || len(f.title) > 200) out.title = 'title200';
  if (!DAY.test(String(f.startDate ?? ''))) out.startDate = 'date';
  if (!blank(f.endDate) && DAY.test(String(f.startDate ?? '')) && f.endDate < f.startDate) out.endDate = 'toBeforeFrom';
  if (len(f.description) > 4000) out.description = 'text4000';
  else if (sending && len(f.description) < 5) out.description = 'describe5';
  if (len(f.responsibleName) > 120) out.responsibleName = 'text120';
  if (len(f.text) > 500) out.text = 'text500';
  return out;
}
/** A hindrance or instruction closed: the end date (a hindrance) not before the start and not after today, how it was resolved in 5 or more. */
export function checkClosing({ endDate, startDate, today, notes }, { dated = true } = {}) {
  const out = {};
  if (dated) { if (!DAY.test(String(endDate ?? ''))) out.endDate = 'date'; else if (startDate && endDate < startDate) out.endDate = 'toBeforeFrom'; else if (today && endDate > today) out.endDate = 'notFuture'; }
  if (len(notes) < 5) out.closureNotes = 'reason5';
  else if (len(notes) > 2000) out.closureNotes = 'text2000';
  return out;
}
/** A diary note: the site and day (new only), 3 to 4000 characters. */
export function checkDiary(f, { editing = false } = {}) {
  const out = {};
  if (!editing && !f.siteId) out.siteId = 'site';
  if (!editing && !DAY.test(String(f.date ?? ''))) out.date = 'date';
  if (len(f.text) < 3) out.text = 'note3'; else if (len(f.text) > 4000) out.text = 'text4000';
  return out;
}
/** A visit: the site and day (new only), the name 2 to 120, the purpose 3 to 500, the time out not before the time in. */
export function checkVisitor(f, { editing = false } = {}) {
  const out = {};
  if (!editing && !f.siteId) out.siteId = 'site';
  if (!editing && !DAY.test(String(f.date ?? ''))) out.date = 'date';
  if (len(f.visitorName) < 2 || len(f.visitorName) > 120) out.visitorName = 'name120';
  if (len(f.purpose) < 3 || len(f.purpose) > 500) out.purpose = 'purpose500';
  for (const k of ['timeIn', 'timeOut']) if (!blank(f[k]) && !TIME.test(String(f[k]))) out[k] = 'time';
  if (!out.timeIn && !out.timeOut && !blank(f.timeIn) && !blank(f.timeOut) && f.timeOut < f.timeIn) out.timeOut = 'endBeforeStart';
  if (len(f.organisation) > 160) out.organisation = 'text160';
  if (len(f.instructions) > 2000) out.instructions = 'text2000';
  return out;
}
/** An instruction or memo: the site, the date, who it is from (2 to 160), a subject of 3 to 200; an internal site instruction names its recipients (unless an edit keeps those the server holds); a back-charge names the subcontractor and an amount of zero or more. */
export function checkInstruction(f, { siteId = f.siteId, keepParties = false } = {}) {
  const out = {};
  const received = f.type === 'EI' || f.type === 'CI';
  if (!siteId) out.siteId = 'site';
  if (!DAY.test(String(f.date ?? ''))) out.date = 'date';
  if (len(f.fromParty) < 2 || len(f.fromParty) > 160) out.fromParty = 'from160';
  if (len(f.subject) < 3 || len(f.subject) > 200) out.subject = 'subject200';
  if (!blank(f.dueDate) && DAY.test(String(f.date ?? '')) && f.dueDate < f.date) out.dueDate = 'dueBeforeDate';
  if (len(f.description) > 4000) out.description = 'text4000';
  if (f.type === 'ISI' && !keepParties && !f.subs?.length && !f.crews?.length && blank(f.person)) out.parties = 'recipients';
  if (!received && f.type === 'ISI' && f.backcharge) {
    if (blank(f.backchargePartnerId)) out.backchargePartnerId = 'chargeTo';
    if (!blank(f.backchargeAmount) && !money(f.backchargeAmount)) out.backchargeAmount = 'money';
  }
  return out;
}

// P401-P410: what the period, productivity and control API refuse (validators.js parts 14.05 to 14.07 and control.js), said on the page before anything is sent or asked for.
const PERIOD_DAYS = { WEEK: 8, MONTH: 32 };
/** A period: an end date not before the start and not after today, at most 8 days for a week and 32 for a month; an actual cost of zero or more; each adjustment names a new activity, a quantity
 * other than zero with at most 3 decimals and a reason of 5 to 1000 (keys adjustments.0.qty). */
export function checkPeriod(f, { start = null, today = null, cost = true } = {}) {
  const out = {};
  if (!DAY.test(String(f.periodEnd ?? ''))) out.periodEnd = 'date';
  else if (start && DAY.test(start) && f.periodEnd < start) out.periodEnd = 'toBeforeFrom';
  else if (today && f.periodEnd > today) out.periodEnd = 'notFuture';
  else if (start && DAY.test(start) && ord(f.periodEnd) - ord(start) + 1 > (PERIOD_DAYS[f.periodType] ?? 32)) out.periodEnd = f.periodType === 'WEEK' ? 'week8' : 'month32';
  if (cost && !blank(f.actualCost) && !money(f.actualCost)) out.actualCost = 'money';
  const seen = new Set();
  (f.adjustments ?? []).forEach((a, i) => {
    if (blank(a.activityCode)) out[`adjustments.${i}.activityCode`] = 'activity';
    else if (seen.has(a.activityCode)) out[`adjustments.${i}.activityCode`] = 'oncePerActivity';
    seen.add(a.activityCode);
    const n = Number(a.qty); if (blank(a.qty) || !Number.isFinite(n) || n === 0 || Math.abs(n) > 1e9 || !dec(n, 3)) out[`adjustments.${i}.qty`] = 'adjQty';
    if (len(a.reason) < 5) out[`adjustments.${i}.reason`] = 'reason5'; else if (len(a.reason) > 1000) out[`adjustments.${i}.reason`] = 'text1000';
  });
  return out;
}
/** A productivity norm: the project (new only), the activity, an output per unit above zero up to 10 000 000 with at most 3 decimals, the date it applies from, a note up to 500. */
export function checkNorm(f, { editing = false } = {}) {
  const out = {};
  if (!editing && !f.projectId) out.projectId = 'project';
  if (!editing && blank(f.activityCode)) out.activityCode = 'activity';
  if (!num(f.outputPerUnit, { max: 1e7 }) || Number(f.outputPerUnit) <= 0 || blank(f.outputPerUnit)) out.outputPerUnit = 'output';
  if (!DAY.test(String(f.effectiveFrom ?? ''))) out.effectiveFrom = 'date';
  if (len(f.note) > 500) out.note = 'text500';
  return out;
}
/** Man-hours lost: the site, the day (not after today), a reason, hours above zero up to 240 with at most 3 decimals, a note up to 500. */
export function checkLoss(f, { today = null } = {}) {
  const out = {};
  if (!f.siteId) out.siteId = 'site';
  if (!DAY.test(String(f.date ?? ''))) out.date = 'date'; else if (today && f.date > today) out.date = 'notFuture';
  if (blank(f.reasonCode)) out.reasonCode = 'lossReason';
  if (blank(f.hoursLost) || !num(f.hoursLost, { max: 240 }) || Number(f.hoursLost) <= 0) out.hoursLost = 'hours240';
  if (len(f.note) > 500) out.note = 'text500';
  return out;
}
/** An unallocated cost proposed: the WBS node when it came without one, the cost code when it came without one, a note up to 500. */
export function checkAlloc(f, reason) {
  const out = {};
  if (['NO_WBS', 'NO_WBS_NO_COST_CODE'].includes(reason) && !f.wbsId) out.wbsId = 'wbs';
  if (['NO_COST_CODE', 'NO_WBS_NO_COST_CODE'].includes(reason) && !f.costCodeId) out.costCodeId = 'costCode';
  if (len(f.note) > 500) out.note = 'text500';
  return out;
}
/** A control period: a month as YYYY-MM, or none for the whole project to date. */
export const checkMonth = (m) => (blank(m) || /^\d{4}-(0[1-9]|1[0-2])$/.test(String(m)) ? {} : { period: 'month' });
