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
