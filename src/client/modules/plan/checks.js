// P368-P370: what the planning API refuses (src/server/modules/plan/validators.js, part 13.01), said on the page before anything is sent. Each check returns { field: key }; the page words the key
// (plan.check.*) and links it to the control. The server decides the rest (the calendar and its holidays, the dates, the floats and the critical path of the CPM pass, a loop refused with its path, the
// schedule in force and who may act); these only save a round trip and keep what was typed.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const PREFIX = /^[A-Za-z0-9._-]{0,10}$/;
const len = (x) => String(x ?? '').trim().length;
const blank = (x) => len(x) === 0;
const whole = (x, min, max) => { if (blank(x)) return false; const n = Number(x); return Number.isInteger(n) && n >= min && n <= max; };

/** A new schedule: the project, a name of 3 to 200, a calendar in force and the start date. */
export function checkSchedule(f) {
  const out = {};
  if (blank(f.projectId)) out.projectId = 'project';
  if (len(f.name) < 3 || len(f.name) > 200) out.name = 'name200';
  if (blank(f.calendarId)) out.calendarId = 'calendar';
  if (!DAY.test(String(f.startDate ?? ''))) out.startDate = 'date';
  return out;
}
/** An activity added: a name of 2 to 200 and, for a task, a whole number of days from 0 to 36500. */
export function checkActivity(f) {
  const out = {};
  if (len(f.name) < 2 || len(f.name) > 200) out.name = 'activityName';
  if (f.type !== 'MILESTONE' && !whole(f.duration, 0, 36500)) out.duration = 'duration';
  return out;
}
/** A predecessor linked: the activity chosen and a lag of whole days from -3650 to 3650. */
export function checkLink(f) {
  const out = {};
  if (blank(f.predId)) out.predId = 'pred';
  if (!blank(f.lag) && !whole(f.lag, -3650, 3650)) out.lag = 'lag';
  return out;
}
/** Progress at a data date: the date; each percentage 0 to 100 with two decimals; each remaining whole days; a finish not before its start. Returns the first activity that is wrong as `row`. */
export function checkProgress(dataDate, rows) {
  const out = {};
  if (!DAY.test(String(dataDate ?? ''))) out.dataDate = 'date';
  for (const [id, r] of Object.entries(rows ?? {})) {
    const pct = r.pct === undefined || r.pct === '' ? null : Number(r.pct);
    if (pct !== null && (!Number.isFinite(pct) || pct < 0 || pct > 100 || Math.abs(pct * 100 - Math.round(pct * 100)) > 1e-6)) { out.rows = 'pct'; out.row = id; break; }
    if (r.rem !== undefined && r.rem !== '' && !whole(r.rem, 0, 36500)) { out.rows = 'remaining'; out.row = id; break; }
    if (r.actualStart && r.actualFinish && r.actualFinish < r.actualStart) { out.rows = 'finishBeforeStart'; out.row = id; break; }
    if (r.actualFinish && DAY.test(String(dataDate ?? '')) && r.actualFinish > dataDate) { out.rows = 'afterDataDate'; out.row = id; break; }
  }
  return out;
}
/** A bulk edit: at least one field, the duration whole days from 0 to 36500 when given. */
export function checkBulk(bulk) {
  const out = {};
  const given = Object.entries(bulk ?? {}).filter(([, v]) => !blank(v));
  if (given.length === 0) out.set = 'bulkEmpty';
  else if (!blank(bulk.duration) && !whole(bulk.duration, 0, 36500)) out.duration = 'duration';
  return out;
}
/** Generating activities: a template for the template mode, at least one target, a duration of 0 to 3650 for the BOQ mode, a prefix of up to 10 letters, digits, dot, dash or underscore. */
export function checkGenerate(f, target) {
  const out = {};
  if (f.mode === 'TEMPLATE' && blank(f.templateId)) out.templateId = 'template';
  if (f.mode === 'BOQ' && !whole(f.duration, 0, 3650)) out.duration = 'genDuration';
  if (!PREFIX.test(String(f.prefix ?? '').trim())) out.prefix = 'prefix';
  if (f.mode === 'BOQ' || target === 'WBS') { if ((f.wbsIds ?? []).length === 0) out.wbsIds = 'targets'; }
  else if (target === 'LOCATION' && (f.locationIds ?? []).length === 0) out.locationIds = 'targets';
  return out;
}

// P371-P380: the Gantt, histogram, import, baselines, variance, look-ahead, constraints and weekly plans (parts 13.02-13.04).
const qty3 = (x, min = 0) => { if (blank(x)) return false; const n = Number(x); return Number.isFinite(n) && n >= min && n <= 1e12 && Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-6; };
/** An activity added or edited on the Gantt: a name of 2 to 200 (when given) and a duration of whole days 0 to 5000; for an edit, a finish not before its start. */
export function checkGanttActivity(f, { edit = false } = {}) {
  const out = {};
  if ((!edit || !blank(f.name)) && (len(f.name) < 2 || len(f.name) > 200)) out.name = 'activityName';
  if (f.type !== 'MILESTONE' && !blank(f.duration) && !whole(f.duration, 0, 5000)) out.duration = 'ganttDuration';
  if (!edit && f.type !== 'MILESTONE' && blank(f.duration)) out.duration = 'ganttDuration';
  if (!blank(f.start) && !DAY.test(String(f.start))) out.start = 'date';
  if (!blank(f.finish) && !DAY.test(String(f.finish))) out.finish = 'date';
  else if (!blank(f.start) && !blank(f.finish) && f.finish < f.start) out.finish = 'finishBeforeStart';
  return out;
}
/** A Gantt link: the other activity chosen and a lag of whole days from -999 to 999. */
export function checkGanttLink(f) {
  const out = {};
  if (blank(f.otherId)) out.otherId = 'pred';
  if (!blank(f.lag) && !whole(f.lag, -999, 999)) out.lag = 'ganttLag';
  return out;
}
/** Capacity: an item or a trade, a quantity a day above zero with three decimals, a from and a to on or after it, and a reason of 5 to 1000. */
export function checkCapacity(f) {
  const out = {};
  if (blank(f.itemId) && blank(f.trade)) out.trade = 'itemOrTrade';
  if (!qty3(f.qtyPerDay) || Number(f.qtyPerDay) <= 0) out.qtyPerDay = 'qtyAbove';
  if (!DAY.test(String(f.from ?? ''))) out.from = 'date';
  if (!DAY.test(String(f.to ?? ''))) out.to = 'date';
  else if (DAY.test(String(f.from ?? '')) && f.to < f.from) out.to = 'toBeforeFrom';
  if (len(f.reason) < 5 || len(f.reason) > 1000) out.reason = 'reason';
  return out;
}
/** Reading a planning file: a schedule and a file of MS Project XML, Primavera P6 XML or XER, with a name up to 200. */
export function checkImportFile(f) {
  const out = {};
  if (blank(f.scheduleId)) out.scheduleId = 'schedule';
  if (!f.file) out.file = 'file';
  else if (len(f.file.name) > 200) out.file = 'fileName';
  return out;
}
/** A baseline: a name of 3 to 200, a reason of 5 to 1000, a change summary up to 2000 and a reference up to 80; an amendment also needs its revision type. */
export function checkBaseline(f, { amend = false, edit = false } = {}) {
  const out = {};
  if (!amend && !edit && blank(f.scheduleId)) out.scheduleId = 'schedule';
  if ((!amend || !blank(f.name)) && (len(f.name) < 3 || len(f.name) > 200)) out.name = 'name200';
  if (amend && blank(f.revisionType)) out.revisionType = 'revision';
  if ((!edit || !blank(f.reason)) && (len(f.reason) < 5 || len(f.reason) > 1000)) out.reason = 'reason';
  if (len(f.changeSummary) > 2000) out.changeSummary = 'text2000';
  if (len(f.referenceNo) > 80) out.referenceNo = 'text80';
  return out;
}
/** The quality limits: whole days from 1 to 2000 for high float and long duration, a tolerance of 0 to 100. */
export function checkQualityLimits(f) {
  const out = {};
  if (!whole(f.highFloat, 1, 2000)) out.highFloat = 'limitDays';
  if (!whole(f.longDuration, 1, 2000)) out.longDuration = 'limitDays';
  const tol = Number(f.tolerance);
  if (blank(f.tolerance) || !Number.isFinite(tol) || tol < 0 || tol > 100) out.tolerance = 'tolerance';
  return out;
}
/** A constraint: the activity, its type, a description of 3 to 500, an owner up to 60 and a due date. */
export function checkConstraint(f, { edit = false } = {}) {
  const out = {};
  if (!edit && blank(f.activityId)) out.activityId = 'activity';
  if (blank(f.type)) out.type = 'conType';
  if (len(f.description) < 3 || len(f.description) > 500) out.description = 'description500';
  if (len(f.owner) > 60) out.owner = 'text60';
  if (!blank(f.dueDate) && !DAY.test(String(f.dueDate))) out.dueDate = 'date';
  return out;
}
/** A weekly plan: the schedule, the week's start, a note up to 1000 and at least one activity, each with a quantity above zero (three decimals). Returns the first wrong item as `row`. */
export function checkWeekly(f) {
  const out = {};
  if (blank(f.scheduleId)) out.scheduleId = 'schedule';
  if (!DAY.test(String(f.weekStart ?? ''))) out.weekStart = 'date';
  if (len(f.note) > 1000) out.note = 'text1000';
  const items = f.items ?? [];
  if (items.length === 0) out.items = 'commitOne';
  else items.forEach((r, i) => { if (out.items) return; if (blank(r.activityId)) { out.items = 'activity'; out.row = String(i); } else if (!qty3(r.committedQty) || Number(r.committedQty) <= 0) { out.items = 'qtyAbove'; out.row = String(i); } });
  return out;
}
/** Recording a week: each completed quantity 0 or more with three decimals, a note up to 500. Returns the first wrong item as `row`. */
export function checkRecord(rows) {
  const out = {};
  for (const [id, r] of Object.entries(rows ?? {})) {
    if (!blank(r.completedQty) && !qty3(r.completedQty)) { out.items = 'qty'; out.row = id; break; }
    if (len(r.note) > 500) { out.items = 'text500'; out.row = id; break; }
  }
  return out;
}
/** The near-critical threshold of the float report: whole days from 0 to 100. */
export function checkNear(near) { return whole(near, 0, 100) ? {} : { near: 'near' }; }
/** A window of dates (programme, histogram): each a date when given, the end on or after the start. */
export function checkWindow(from, to) {
  const out = {};
  if (!blank(from) && !DAY.test(String(from))) out.from = 'date';
  if (!blank(to) && !DAY.test(String(to))) out.to = 'date';
  else if (!blank(from) && !blank(to) && DAY.test(String(from)) && to < from) out.to = 'toBeforeFrom';
  return out;
}
// P381-P384: delays, the time-impact fragnet and calendars (src/server/modules/plan/validators.js, parts 13.01 and 13.05).
const FRAG = /^[A-Za-z0-9._-]{1,30}$/;
/** A delay recorded or edited: the project (new only), an event of 3 to 200, both dates with the end on or after the start, a description up to 4000, mitigation and concurrency up to 2000. */
export function checkDelay(f, { edit = false } = {}) {
  const out = {};
  if (!edit && blank(f.projectId)) out.projectId = 'project';
  if (len(f.title) < 3 || len(f.title) > 200) out.title = 'delayTitle';
  if (!DAY.test(String(f.startDate ?? ''))) out.startDate = 'date';
  if (!DAY.test(String(f.endDate ?? ''))) out.endDate = 'date';
  else if (DAY.test(String(f.startDate ?? '')) && f.endDate < f.startDate) out.endDate = 'toBeforeFrom';
  if (len(f.description) > 4000) out.description = 'text4000';
  if (len(f.mitigation) > 2000) out.mitigation = 'text2000';
  if (len(f.concurrency) > 2000) out.concurrency = 'text2000';
  return out;
}
/** A fragnet: the data date; each activity a code of 1 to 30 letters, digits, dot, dash or underscore (not repeated), a name of 2 to 200 and whole days 0 to 3650; at least one link with both ends
 * and a lag of whole days -999 to 999. Keys name the row: acts.0.name, links.1.lag. */
export function checkFragnet({ dataDate, acts, links }) {
  const out = {};
  if (!DAY.test(String(dataDate ?? ''))) out.dataDate = 'date';
  if (!acts.length) out.acts = 'fragOne';
  const seen = new Set();
  acts.forEach((a, i) => {
    const code = String(a.code ?? '').trim();
    if (!FRAG.test(code)) out[`acts.${i}.code`] = 'fragCode'; else if (seen.has(code)) out[`acts.${i}.code`] = 'fragCodeTwice';
    seen.add(code);
    if (len(a.name) < 2 || len(a.name) > 200) out[`acts.${i}.name`] = 'activityName';
    if (!whole(a.duration, 0, 3650)) out[`acts.${i}.duration`] = 'genDuration';
  });
  const given = links.filter((l) => !blank(l.pred) || !blank(l.succ));
  if (!given.length) out.links = 'linkOne';
  links.forEach((l, i) => {
    if (blank(l.pred) && blank(l.succ)) return;
    if (!FRAG.test(String(l.pred ?? '').trim())) out[`links.${i}.pred`] = 'fragCode';
    if (!FRAG.test(String(l.succ ?? '').trim())) out[`links.${i}.succ`] = 'fragCode';
    if (!blank(l.lag) && !whole(l.lag, -999, 999)) out[`links.${i}.lag`] = 'ganttLag';
  });
  return out;
}
/** A calendar drafted: a code of 1 to 30, a name of 3 to 120, whole hours 1 to 24, at least one working day, a reason of 5 to 1000 and each exception a date (keys exceptions.0.date). */
export function checkCalendar(f) {
  const out = {};
  if (len(f.code) < 1 || len(f.code) > 30) out.code = 'code30';
  if (len(f.name) < 3 || len(f.name) > 120) out.name = 'name120';
  if (!whole(f.hoursPerDay, 1, 24)) out.hoursPerDay = 'hours';
  if (!f.week.some(Boolean)) out.week = 'workDay';
  if (len(f.reason) < 5 || len(f.reason) > 1000) out.reason = 'reason';
  f.exceptions.forEach((x, i) => { if (!DAY.test(String(x.date ?? ''))) out[`exceptions.${i}.date`] = 'date'; if (len(x.note) > 120) out[`exceptions.${i}.note`] = 'text120'; });
  return out;
}
