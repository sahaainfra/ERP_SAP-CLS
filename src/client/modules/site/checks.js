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
