// P335-P338: what the drawing control API refuses (src/server/modules/engg/validators.js, part 11.01), said on the page before anything is sent. Each check returns { field: key }; the page words the key
// (engg.check.*) and links it to the control. The server decides (the project, the links, the rank of a status code, who may act); these only save a round trip and keep what was typed.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const len = (x) => String(x ?? '').trim().length;
const blank = (x) => len(x) === 0;

/** A new drawing: the project, a number of 2 to 60, a title of 3 to 200, a planned receipt date when given, the first revision (1 to 10). */
export function checkNewDrawing(f) {
  const out = {};
  if (blank(f.projectId)) out.projectId = 'project';
  if (len(f.drawingNo) < 2 || len(f.drawingNo) > 60) out.drawingNo = 'drawingNo';
  if (len(f.title) < 3 || len(f.title) > 200) out.title = 'title';
  if (!blank(f.plannedReceipt) && !DAY.test(f.plannedReceipt)) out.plannedReceipt = 'date';
  if (len(f.label) < 1 || len(f.label) > 10) out.label = 'revision';
  return out;
}
/** The drawing's details edited: a title of 3 to 200, a planned receipt date when given. */
export function checkDrawingEdit(f) {
  const out = {};
  if (len(f.title) < 3 || len(f.title) > 200) out.title = 'title';
  if (!blank(f.plannedReceipt) && !DAY.test(f.plannedReceipt)) out.plannedReceipt = 'date';
  return out;
}
/** A new revision: its label (1 to 10) and what changed (at least 5). */
export function checkRevision(f) {
  const out = {};
  if (len(f.label) < 1 || len(f.label) > 10) out.label = 'revision';
  if (len(f.changeNote) < 5) out.changeNote = 'changeNote';
  return out;
}
/** Controlled copies: the issued revision and at least one holder (each a user name of up to 60), at most 60. */
export function checkDistribute(f) {
  const out = {};
  const users = String(f.users ?? '').split(/[,\s]+/).filter(Boolean);
  if (blank(f.revisionId)) out.revisionId = 'revisionPick';
  if (users.length === 0) out.holders = 'holders';
  else if (users.length > 60 || users.some((u) => u.length > 60)) out.holders = 'holdersMany';
  return out;
}
/** A new transmittal: the project, the party (2 to 160), a due date when given, at least one drawing and at most 100. */
export function checkNewTransmittal(f, picked) {
  const out = {};
  if (blank(f.projectId)) out.projectId = 'project';
  if (len(f.party) < 2 || len(f.party) > 160) out.party = 'party';
  if (!blank(f.dueOn) && !DAY.test(f.dueOn)) out.dueOn = 'date';
  if (picked < 1) out.items = 'pick';
  else if (picked > 100) out.items = 'pickMany';
  return out;
}
/** The responses on a transmittal: at least one code; B, C and D carry their comments (the server's rule). Keys are `item.<id>`. */
export function checkResponses(items, resp) {
  const out = {};
  const given = items.filter((i) => !i.responseCode && resp[i.id]?.code);
  if (given.length === 0) out.responses = 'response';
  for (const i of given) if (['B', 'C', 'D'].includes(resp[i.id].code) && blank(resp[i.id].comments)) out[`item.${i.id}`] = 'commentWhy';
  return out;
}

// P341-P350: RFIs, submittals, deliverables and vendor documents (engg/validators.js parts 11.02 to 11.04; engg/submittals.js for the comments a code B, C or D needs).
const MONEY = /^\d{1,13}(\.\d{1,2})?$/;
const whole = (x, lo, hi) => /^\d+$/.test(String(x ?? '').trim()) && Number(x) >= lo && Number(x) <= hi;
/** An RFI raised (`withProject`) or its question edited: a subject of 3 to 200, a question of 10 to 4000, a required-by date. */
export function checkRfi(f, withProject = true) {
  const out = {};
  if (withProject && blank(f.projectId)) out.projectId = 'project';
  if (len(f.subject) < 3 || len(f.subject) > 200) out.subject = 'subject';
  if (len(f.question) < 10 || len(f.question) > 4000) out.question = 'question';
  if (!DAY.test(String(f.requiredBy ?? ''))) out.requiredBy = 'date';
  return out;
}
/** An RFI's response: its text (5 to 4000), the cost in rupees (up to two decimals), the delay in whole days (0 to 3650). */
export function checkRfiAnswer(a) {
  const out = {};
  if (len(a.text) < 5 || len(a.text) > 4000) out.text = 'answer';
  if (!MONEY.test(String(a.costImpact ?? '').trim() || '0')) out.costImpact = 'money';
  if (!whole(a.timeImpactDays === '' ? '0' : a.timeImpactDays, 0, 3650)) out.timeImpactDays = 'days';
  return out;
}
/** A new submittal: the project, a title of 3 to 200, a need date when given, the lead time (0 to 1000 days) and review time (0 to 365 days) in whole days. */
export function checkSubmittal(f) {
  const out = {};
  if (blank(f.projectId)) out.projectId = 'project';
  if (len(f.title) < 3 || len(f.title) > 200) out.title = 'title';
  if (!blank(f.needDate) && !DAY.test(f.needDate)) out.needDate = 'date';
  if (!whole(f.leadTimeDays, 0, 1000)) out.leadTimeDays = 'leadDays';
  if (!whole(f.reviewDays, 0, 365)) out.reviewDays = 'reviewDays';
  return out;
}
/** The consultant's response: codes B, C and D need the comments. */
export function checkSubResponse(r) {
  return ['B', 'C', 'D'].includes(r.code) && blank(r.text) ? { text: 'commentWhy' } : {};
}
/** A resubmission: what changed (at least 5). */
export function checkResubmit(note) {
  return len(note) < 5 ? { changeNote: 'changeNote' } : {};
}
/** A new deliverable: the project, a number of 2 to 60, a title of 3 to 200, a whole weight of 1 to 1 000 000, the planned dates when given. */
export function checkDeliverable(f) {
  const out = {};
  if (blank(f.projectId)) out.projectId = 'project';
  if (len(f.deliverableNo) < 2 || len(f.deliverableNo) > 60) out.deliverableNo = 'deliverableNo';
  if (len(f.title) < 3 || len(f.title) > 200) out.title = 'title';
  if (!whole(f.weight, 1, 1_000_000)) out.weight = 'weight';
  for (const k of ['planIfr', 'planIfa', 'planIfc', 'planAsbuilt']) if (!blank(f[k]) && !DAY.test(f[k])) out[k] = 'date';
  return out;
}
/** A client comment: the revision (1 to 10) and the comment (5 to 2000). */
export function checkComment(f) {
  const out = {};
  if (len(f.revision) < 1 || len(f.revision) > 10) out.revision = 'revision';
  if (len(f.comment) < 5 || len(f.comment) > 2000) out.comment = 'comment';
  return out;
}
/** A hold: what it waits for (5 to 2000). */
export function checkHold(f) {
  return len(f.description) < 5 || len(f.description) > 2000 ? { description: 'holdWhy' } : {};
}
/** A vendor document requirement: the project, the purchase order (1 to 80), the vendor (2 to 160), a title of 3 to 200, the due date. */
export function checkVdr(f) {
  const out = {};
  if (blank(f.projectId)) out.projectId = 'project';
  if (len(f.poRef) < 1 || len(f.poRef) > 80) out.poRef = 'po';
  if (len(f.vendor) < 2 || len(f.vendor) > 160) out.vendor = 'vendor';
  if (len(f.title) < 3 || len(f.title) > 200) out.title = 'title';
  if (!DAY.test(String(f.dueDate ?? ''))) out.dueDate = 'date';
  return out;
}
// P351-P355: what the correspondence API refuses (validators.js, part 11.05), said on the page before anything is sent.
/** A letter registered or drafted: the project (when new), the other party (2 to 160), a subject of 3 to 300, the letter date and the reply date when given. */
export function checkLetter(f, withProject = true) {
  const out = {};
  if (withProject && blank(f.projectId)) out.projectId = 'project';
  if (len(f.party) < 2 || len(f.party) > 160) out.party = 'party';
  if (len(f.subject) < 3 || len(f.subject) > 300) out.subject = 'subject300';
  if (Object.hasOwn(f, 'letterDate') && !DAY.test(String(f.letterDate ?? ''))) out.letterDate = 'date';
  if (!blank(f.responseDue) && !DAY.test(f.responseDue)) out.responseDue = 'date';
  return out;
}
/** A letter's subject and reply date edited. */
export function checkLetterEdit(f) {
  const out = {};
  if (len(f.subject) < 3 || len(f.subject) > 300) out.subject = 'subject300';
  if (!blank(f.responseDue) && !DAY.test(f.responseDue)) out.responseDue = 'date';
  return out;
}
/** The acknowledgement of an issued letter: who acknowledged it (2 to 160). */
export function checkAck(f) {
  return len(f.ackBy) < 2 || len(f.ackBy) > 160 ? { ackBy: 'ackBy' } : {};
}
/** A time bar: the project, what must be notified (5 to 500), the event date and the limit in whole days (1 to 1000). */
export function checkTimeBar(f) {
  const out = {};
  if (blank(f.projectId)) out.projectId = 'project';
  if (len(f.description) < 5 || len(f.description) > 500) out.description = 'tbDescription';
  if (!DAY.test(String(f.eventDate ?? ''))) out.eventDate = 'date';
  if (!whole(f.limitDays, 1, 1000)) out.limitDays = 'limitDays';
  return out;
}
