// P303-P310: what the project master API refuses (src/server/modules/proj/validators.js, project.js, baseline.js and structure.js), said on the page before anything is sent. Each check returns
// { field: key }; the page words the key (proj.check.*) and links it to the control. The server decides; these only save a round trip and keep what was typed.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const blank = (x) => String(x ?? '').trim() === '';
const len = (x) => String(x ?? '').trim().length;
const isPct = (x) => /^\d+(\.\d+)?$/.test(String(x ?? '').trim()) && Number(x) <= 100;
const isMoney = (x) => /^\d+(\.\d+)?$/.test(String(x ?? '').trim()) && Number(x) <= 1e12;
const isInt = (x, lo, hi) => /^\d+$/.test(String(x ?? '').trim()) && Number(x) >= lo && Number(x) <= hi;
const isNum = (x, lo, hi) => String(x ?? '').trim() !== '' && Number.isFinite(Number(x)) && Number(x) >= lo && Number(x) <= hi;

/** Key clauses: a row is sent with both its title and summary, or left empty; half a row is said, not dropped. Keys are `clauses.i.title` / `clauses.i.summary`. */
export function checkClauses(rows) {
  const out = {};
  rows.forEach((c, i) => {
    const t = !blank(c.title); const s = !blank(c.summary);
    if (t && !s) out[`clauses.${i}.summary`] = 'clauseSummary';
    if (s && !t) out[`clauses.${i}.title`] = 'clauseTitle';
  });
  return out;
}

/** Project from Award: code of 2, name of 3, the contract terms within their limits, a first site (when given) with a name, a position in range and a radius of 10 to 50,000 m when both coordinates are given. */
export function checkFromAward(f, clauses = []) {
  const out = {};
  if (len(f.code) < 2) out['basics.code'] = 'code';
  if (len(f.name) < 3) out['basics.name'] = 'name';
  if (!blank(f.startDate) && !DAY.test(f.startDate)) out['contract.startDate'] = 'date';
  if (!isInt(f.dlpMonths, 0, 120)) out['contract.dlpMonths'] = 'dlp';
  if (!isPct(f.retentionPct)) out['contract.retentionPct'] = 'pct';
  if (!isPct(f.mobAdvancePct)) out['contract.mobAdvancePct'] = 'pct';
  if (!blank(f.siteCode)) {
    if (!blank(f.lat) && !isNum(f.lat, -90, 90)) out['sites.0.latitude'] = 'lat';
    if (!blank(f.lng) && !isNum(f.lng, -180, 180)) out['sites.0.longitude'] = 'lng';
    if (blank(f.lat) !== blank(f.lng)) out[blank(f.lat) ? 'sites.0.latitude' : 'sites.0.longitude'] = 'position';
    if (!blank(f.lat) && !blank(f.lng) && !isInt(f.radius, 10, 50000)) out['sites.0.geofenceRadiusM'] = 'radius';
  }
  return { ...out, ...checkClauses(clauses) };
}

/** The steps of the Project Setup Wizard, as the server checks them. Returns [field, key] pairs in the order of the step. */
export function wizardProblems(k, f) {
  const p = [];
  if (k === 'basics') { if (len(f.basics.code) < 2) p.push(['wz-code', 'code']); if (len(f.basics.name) < 3) p.push(['wz-name', 'name']); if (!f.basics.clientPartnerId) p.push(['wz-client', 'client']); }
  if (k === 'contract') {
    const c = f.contract;
    if (c.contractType !== 'COST_PLUS' && blank(c.contractValue)) p.push(['wz-cvalue', 'value']);
    else if (!blank(c.contractValue) && !isMoney(c.contractValue)) p.push(['wz-cvalue', 'money']);
    if (!c.startDate || !c.scheduledCompletion) p.push([c.startDate ? 'wz-end' : 'wz-start', 'dates']);
    else if (c.scheduledCompletion < c.startDate) p.push(['wz-end', 'datesOrder']);
    if (!isInt(c.dlpMonths, 0, 120)) p.push(['wz-dlp', 'dlp']);
    if (!isPct(c.retentionPct)) p.push(['wz-retention', 'pct']);
    if (!isPct(c.mobAdvancePct)) p.push(['wz-mob', 'pct']);
  }
  if (k === 'sites') {
    if (!f.sites.length) p.push(['wz-site-add', 'sites']);
    f.sites.forEach((s, i) => {
      if (blank(s.code)) p.push([`wz-site-code-${i}`, `siteCode:${i + 1}`]);
      if (blank(s.name)) p.push([`wz-site-name-${i}`, `siteName:${i + 1}`]);
      if (s.geofenceType === 'CIRCLE') {
        if (!isNum(s.latitude, -90, 90)) p.push([`wz-site-lat-${i}`, `siteLat:${i + 1}`]);
        if (!isNum(s.longitude, -180, 180)) p.push([`wz-site-lng-${i}`, `siteLng:${i + 1}`]);
        if (!isInt(s.geofenceRadiusM, 10, 50000)) p.push([`wz-site-radius-${i}`, `siteRadius:${i + 1}`]);
      }
    });
  }
  if (k === 'team') { if (!f.team.pmUser) p.push(['wz-pm', 'pm']); if (!f.team.directorUser) p.push(['wz-director', 'director']); }
  if (k === 'planning') f.milestones.forEach((m, i) => { if (blank(m.code) || blank(m.name) || !DAY.test(m.plannedDate ?? '')) p.push([`wz-ms-code-${i}`, `milestone:${i + 1}`]); });
  return p;
}

/** A milestone: code, name and planned date. */
export function checkMilestone(n) {
  const out = {};
  if (blank(n.code)) out.code = 'msCode';
  if (blank(n.name)) out.name = 'msName';
  if (!DAY.test(n.plannedDate ?? '')) out.plannedDate = 'date';
  return out;
}

/** An amendment of the contract terms: at least one change, within limits, and why (5 characters). */
export function checkAmend(v) {
  const out = {};
  const given = ['contractValue', 'scheduledCompletion', 'revisedCompletion', 'dlpMonths', 'retentionPct', 'mobAdvancePct'].filter((k) => !blank(v[k]));
  if (!given.length) out.contractValue = 'amendNothing';
  if (!blank(v.contractValue) && !isMoney(v.contractValue)) out.contractValue = 'money';
  if (!blank(v.dlpMonths) && !isInt(v.dlpMonths, 0, 120)) out.dlpMonths = 'dlp';
  for (const k of ['retentionPct', 'mobAdvancePct']) if (!blank(v[k]) && !isPct(v[k])) out[k] = 'pct';
  if (len(v.reason) < 5) out.reason = 'reason5';
  return out;
}

/** A move through the lifecycle: every checklist item, and why (10 characters) when the move goes through the chain. */
export function checkMove({ picks, items, approval, reason }) {
  const out = {};
  if (picks.length !== items) out.checklist = 'checklist';
  if (approval && len(reason) < 10) out.reason = 'reason10';
  return out;
}

/** A WBS node: a name; a code of up to 40; a weight from 0 to 100 with up to 4 decimals (or empty for a new node). */
export function checkNode(f, { isNew }) {
  const out = {};
  if (blank(f.name)) out.name = 'nodeName';
  if (len(f.code) > 40) out.code = 'code40';
  const w = String(f.weight ?? '').trim();
  if (!(isNew && w === '') && !(/^\d+(\.\d{1,4})?$/.test(w) && Number(w) <= 100)) out.weight = 'weight';
  return out;
}

/** A change request of a baselined WBS: why (5 characters) and each operation complete. Keys are `reason` and `ops.i.field`. */
export function checkChange(reason, ops) {
  const out = {};
  if (len(reason) < 5) out.reason = 'reason5';
  ops.forEach((o, i) => {
    if (o.op === 'add') { if (blank(o.name)) out[`ops.${i}.name`] = 'nodeName'; if (!blank(o.weight) && !(/^\d+(\.\d{1,4})?$/.test(String(o.weight).trim()) && Number(o.weight) <= 100)) out[`ops.${i}.weight`] = 'weight'; }
    else if (blank(o.id)) out[`ops.${i}.id`] = 'node';
    else if (o.op === 'weights' && !(/^\d+(\.\d{1,4})?$/.test(String(o.weight ?? '').trim()) && Number(o.weight) <= 100)) out[`ops.${i}.weight`] = 'weight';
  });
  return out;
}

/** A handover meeting: its date, at least one attendee; each question with its words; each action with its title, owner and due date. */
export function checkMeeting(m) {
  const out = {};
  if (!DAY.test(m.meetingDate ?? '')) out.meetingDate = 'date';
  if (!m.attendees.some((a) => !blank(a.name))) out['attendees.0.name'] = 'attendee';
  m.actions.forEach((a, i) => {
    const any = !blank(a.title) || !blank(a.owner);
    if (!any) return;
    if (blank(a.title)) out[`actions.${i}.title`] = 'actionTitle';
    if (blank(a.owner)) out[`actions.${i}.owner`] = 'actionOwner';
    if (!DAY.test(a.dueDate ?? '')) out[`actions.${i}.dueDate`] = 'date';
  });
  return out;
}
