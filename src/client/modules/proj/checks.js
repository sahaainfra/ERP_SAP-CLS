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

// P311-P320: the structure, BOQ, team and stakeholder forms (validators.js parts 10.03 to 10.05).
const isDec = (x) => /^\d+(\.\d+)?$/.test(String(x ?? '').trim());
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A location: code (40) and name (200); a chainage from and to in whole metres, the end not before the start. */
export function checkLocation(f) {
  const out = {};
  if (blank(f.code)) out.code = 'codeGiven'; else if (len(f.code) > 40) out.code = 'code40';
  if (blank(f.name)) out.name = 'nameGiven';
  for (const k of ['chainageFrom', 'chainageTo']) if (!blank(f[k]) && !/^\d+$/.test(String(f[k]).trim())) out[k] = 'metres';
  if (!out.chainageFrom && !out.chainageTo && !blank(f.chainageFrom) && !blank(f.chainageTo) && Number(f.chainageTo) < Number(f.chainageFrom)) out.chainageTo = 'chainageOrder';
  return out;
}

/** A work package: code (40) and name (200); at most 500 WBS nodes. */
export function checkWorkPackage(f) {
  const out = {};
  if (blank(f.code)) out.code = 'codeGiven'; else if (len(f.code) > 40) out.code = 'code40';
  if (blank(f.name)) out.name = 'nameGiven';
  if ((f.wbsIds ?? []).length > 500) out.wbsIds = 'tooMany';
  return out;
}

/** A new BOQ version: the project, a name, and the version it is copied from when made from a version. */
export function checkBoqVersion(f) {
  const out = {};
  if (!f.projectId) out.projectId = 'project';
  if (blank(f.name)) out.name = 'nameGiven';
  if (f.from === 'VERSION' && !f.sourceVersionId) out.sourceVersionId = 'sourceVersion';
  return out;
}

/** A BOQ line: item code (60), description; for an item, a unit (20) and the quantity and rate as numbers. */
export function checkBoqLine(f) {
  const out = {};
  if (blank(f.itemCode)) out.itemCode = 'itemCode'; else if (len(f.itemCode) > 60) out.itemCode = 'itemCode';
  if (blank(f.description)) out.description = 'description';
  if (len(f.uom) > 20) out.uom = 'uom';
  if (['ITEM', 'SUBITEM'].includes(f.kind)) for (const k of ['qty', 'rate']) if (!blank(f[k]) && !isDec(f[k])) out[k] = 'number';
  return out;
}

/** A change of quantity: a number. */
export const checkQty = (q) => (isDec(q) ? {} : { qty: 'number' });

/** Splits of a line to WBS nodes: each with a node and a quantity, summing to the quantity of the line; a reason (5) when the version is frozen. Keys are `splits.i.field`, `sum` and `reason`. */
export function checkSplits(rows, { qty, frozen, reason }) {
  const out = {};
  let sum = 0;
  rows.forEach((r, i) => {
    if (!r.wbsId) out[`splits.${i}.wbsId`] = 'node';
    if (!isDec(r.qty)) out[`splits.${i}.qty`] = 'number'; else sum += Number(r.qty);
  });
  if (rows.length && Math.abs(sum - Number(qty)) >= 0.0005) out.sum = 'splitSum';
  if (frozen && len(reason) < 5) out.reason = 'reason5';
  return out;
}

/** Resource norms of a line: each with its description (300), unit (20) and quantity per unit, the wastage a number. */
export function checkNorms(rows, { frozen, reason } = {}) {
  const out = {};
  rows.forEach((r, i) => {
    if (blank(r.description) || len(r.description) > 300) out[`norms.${i}.description`] = 'description';
    if (blank(r.uom) || len(r.uom) > 20) out[`norms.${i}.uom`] = 'uom';
    if (!isDec(r.qtyPerUnit)) out[`norms.${i}.qtyPerUnit`] = 'number';
    if (!blank(r.wastagePct) && !isDec(r.wastagePct)) out[`norms.${i}.wastagePct`] = 'number';
  });
  if (frozen && len(reason) < 5) out.reason = 'reason5';
  return out;
}

/** The first step of the BOQ import: the project, rows pasted, and a name of up to 200. */
export function checkImport(f) {
  const out = {};
  if (!f.projectId) out.projectId = 'project';
  if (!(f.rows > 0)) out.text = 'rows';
  if (len(f.name) > 200) out.name = 'name200';
  return out;
}

/** A team request: the person, the role, the start, an end not before the start, and why (5). */
export function checkTeam(f) {
  const out = {};
  if (blank(f.username)) out.username = 'person';
  if (blank(f.projectRole)) out.projectRole = 'role';
  if (!DAY.test(f.fromDate ?? '')) out.fromDate = 'date';
  if (!blank(f.toDate) && (!DAY.test(f.toDate) || (DAY.test(f.fromDate ?? '') && f.toDate < f.fromDate))) out.toDate = 'datesOrder';
  if (len(f.reason) < 5) out.reason = 'reason5';
  return out;
}

/** A stakeholder: the organisation (200) and the name (160), a valid e-mail when given, a phone of up to 30. */
export function checkStakeholder(f) {
  const out = {};
  if (blank(f.organisation) || len(f.organisation) > 200) out.organisation = 'organisation';
  if (blank(f.name) || len(f.name) > 160) out.name = 'nameGiven';
  if (!blank(f.email) && !EMAIL.test(String(f.email).trim())) out.email = 'email';
  if (len(f.phone) > 30) out.phone = 'phone';
  return out;
}

/** A line of the communication matrix: what is reported (300); an audience of up to 160. */
export function checkComm(f) {
  const out = {};
  if (blank(f.info) || len(f.info) > 300) out.info = 'info';
  if (len(f.audience) > 160) out.audience = 'audience';
  return out;
}

// P321-P330: the meeting, risk, issue and progress forms (validators.js parts 10.05 to 10.07).
const isMoney2 = (x) => /^\d+(\.\d+)?$/.test(String(x ?? '').trim()) && Number(x) <= 1e12;
const isWhole = (x, lo, hi) => /^-?\d+$/.test(String(x ?? '').trim()) && Number(x) >= lo && Number(x) <= hi;

/** A new meeting: the project, a title (200), the date, the chair and the minute-taker. */
export function checkNewMeeting(f) {
  const out = {};
  if (!f.projectId) out.projectId = 'project';
  if (blank(f.title) || len(f.title) > 200) out.title = 'title200';
  if (!DAY.test(f.meetingDate ?? '')) out.meetingDate = 'date';
  if (blank(f.chairUser)) out.chairUser = 'person';
  if (blank(f.minuteTaker)) out.minuteTaker = 'person';
  return out;
}

/** A meeting saved: a title and date; each agenda item, decision and external attendee named; each action described with its owner and due date. Keys are the server's (`agenda.i.title`, `actions.i.ownerUser`). */
export function checkMeetingEdit(f) {
  const out = {};
  if (blank(f.title) || len(f.title) > 200) out.title = 'title200';
  if (!DAY.test(f.meetingDate ?? '')) out.meetingDate = 'date';
  if (blank(f.chairUser)) out.chairUser = 'person';
  if (blank(f.minuteTaker)) out.minuteTaker = 'person';
  f.attendees.forEach((a, i) => { if (blank(a.name)) out[`attendees.${i}.name`] = a.kind === 'INTERNAL' ? 'person' : 'nameGiven'; });
  f.agenda.forEach((a, i) => { if (blank(a.title)) out[`agenda.${i}.title`] = 'agendaItem'; });
  f.decisions.forEach((d, i) => { if (blank(d.text)) out[`decisions.${i}.text`] = 'decisionText'; });
  f.actions.forEach((a, i) => {
    if (blank(a.description)) out[`actions.${i}.description`] = 'actionTitle';
    if (blank(a.ownerUser)) out[`actions.${i}.ownerUser`] = 'actionOwner';
    if (!DAY.test(a.dueDate ?? '')) out[`actions.${i}.dueDate`] = 'date';
  });
  return out;
}

/** A new risk or opportunity: the project, a title of 3 to 200, the owner, the most likely cost as an amount; a first action with its due date. */
export function checkNewRisk(f) {
  const out = {};
  if (!f.projectId) out.projectId = 'project';
  if (len(f.title) < 3 || len(f.title) > 200) out.title = 'title3';
  if (blank(f.ownerUser)) out.ownerUser = 'person';
  if (!blank(f.mostLikely) && !isMoney2(f.mostLikely)) out.exposureCost = 'money';
  if (!blank(f.actionText) && !DAY.test(f.actionDue ?? '')) out.actionDue = 'date';
  return out;
}

/** A risk saved: a title of 3, the owner, the exposure as amounts and whole days (0 to 36,500), each action complete and each trigger named with a whole threshold. */
export function checkRiskEdit(f) {
  const out = {};
  if (len(f.title) < 3 || len(f.title) > 200) out.title = 'title3';
  if (blank(f.ownerUser)) out.ownerUser = 'person';
  for (const k of ['min', 'mostLikely', 'max']) {
    if (!isMoney2(f.exposureCost[k])) out[`exposureCost.${k}`] = 'money';
    if (!isWhole(f.exposureDays[k], 0, 36500)) out[`exposureDays.${k}`] = 'days';
  }
  f.actions.forEach((a, i) => {
    if (blank(a.description)) out[`actions.${i}.description`] = 'actionTitle';
    if (blank(a.ownerUser)) out[`actions.${i}.ownerUser`] = 'actionOwner';
    if (!DAY.test(a.dueDate ?? '')) out[`actions.${i}.dueDate`] = 'date';
  });
  f.triggers.forEach((x, i) => {
    if (blank(x.name)) out[`triggers.${i}.name`] = 'indicator';
    if (!isWhole(x.threshold, -1e12, 1e12)) out[`triggers.${i}.threshold`] = 'whole';
  });
  return out;
}

/** Contingency: an amount and why (5). */
export function checkContingency(f) {
  const out = {};
  if (!isMoney2(f.amount)) out.amount = 'money';
  if (len(f.reason) < 5) out.reason = 'reason5';
  return out;
}

/** A reading of a trigger: a whole number. */
export const checkReading = (v) => (isWhole(v, -1e12, 1e12) ? {} : { value: 'whole' });

/** The thresholds and the pool: the pool an amount; medium 2 to 24, high 3 to 25, critical 4 to 25, each above the one before. */
export function checkRiskSettings(f) {
  const out = {};
  if (!isMoney2(f.pool)) out.pool = 'money';
  if (!isWhole(f.medium, 2, 24)) out.medium = 'medium';
  if (!isWhole(f.high, 3, 25)) out.high = 'high';
  if (!isWhole(f.critical, 4, 25)) out.critical = 'critical';
  if (!out.medium && !out.high && Number(f.high) <= Number(f.medium)) out.high = 'levelsOrder';
  if (!out.high && !out.critical && Number(f.critical) <= Number(f.high)) out.critical = 'levelsOrder';
  return out;
}

/** A monthly review: a month such as 2026-11. */
export const checkPeriod = (p) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(String(p ?? '')) ? {} : { period: 'month' });

/** A new issue: the project, a title of 3 to 200, the owner, a due date when given, the cost impact an amount and the delay whole days. */
export function checkNewIssue(f) {
  const out = {};
  if (!f.projectId) out.projectId = 'project';
  if (len(f.title) < 3 || len(f.title) > 200) out.title = 'title3';
  if (blank(f.ownerUser)) out.ownerUser = 'person';
  if (!blank(f.dueDate) && !DAY.test(f.dueDate)) out.dueDate = 'date';
  if (!blank(f.impactCost) && !isMoney2(f.impactCost)) out.impactCost = 'money';
  if (!blank(f.impactTime) && !isWhole(f.impactTime, 0, 36500)) out.impactTime = 'days';
  return out;
}

/** Why something closes or resolves: at least 10 characters. */
export const checkWhy10 = (text, key = 'reason') => (len(text) < 10 ? { [key]: 'reason10' } : {});

/** Progress by location: the location, an activity of 2 to 80, a percentage of 0 to 100, the date. */
export function checkProgress(f) {
  const out = {};
  if (!f.locationId) out.locationId = 'location';
  if (len(f.activity) < 2 || len(f.activity) > 80) out.activity = 'activity';
  if (!(/^\d+(\.\d+)?$/.test(String(f.pct ?? '').trim()) && Number(f.pct) <= 100)) out.pct = 'pct';
  if (!DAY.test(f.asOf ?? '')) out.asOf = 'date';
  return out;
}

// P331: a layer and an overlay of Layers and Overlays (proj/validators.js parseLayerImport, parseOverlayCreate and the service's corner rule). Keys: name, content, imageUrl, s, w, n, e, opacity.
const IMG = /^(https?:\/\/|\/api\/|data:image\/(png|jpeg|webp|gif);base64,)/i;
/** A layer: a name of 2 to 120 and the content; GeoJSON that is not JSON is said (KML is read by the server). */
export function checkLayer(f) {
  const out = {};
  if (len(f.name) < 2 || len(f.name) > 120) out.name = 'name2';
  if (len(f.content) < 2) out.content = 'content';
  else if (String(f.content).length > 45000) out.content = 'contentLong';
  else if (f.format === 'geojson') { try { JSON.parse(f.content); } catch { out.content = 'geojson'; } }
  return out;
}
/** An overlay: a name of 2 to 120, an https, /api/ or embedded image address, the four corners in range with the south-west below and left of the north-east, an opacity of 5 to 100. */
export function checkOverlay(o) {
  const out = {};
  if (len(o.name) < 2 || len(o.name) > 120) out.name = 'name2';
  if (!IMG.test(String(o.imageUrl ?? '').trim())) out.imageUrl = 'imageUrl';
  if (!isNum(o.s, -90, 90)) out.s = 'lat';
  if (!isNum(o.n, -90, 90)) out.n = 'lat';
  if (!isNum(o.w, -180, 180)) out.w = 'lng';
  if (!isNum(o.e, -180, 180)) out.e = 'lng';
  if (!out.s && !out.n && Number(o.s) >= Number(o.n)) out.n = 'corners';
  if (!out.w && !out.e && Number(o.w) >= Number(o.e)) out.e = 'corners';
  if (!isInt(o.opacity, 5, 100)) out.opacity = 'opacity';
  return out;
}
