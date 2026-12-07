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
