// P290, P289: what the estimate API refuses (src/server/modules/est/validators.js and estimate.js), said on the page before anything is sent. Each check returns { field: key }; the page words the key (est.check.*).
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const blank = (x) => String(x ?? '').trim() === '';
const badNumber = (x, max) => !blank(x) && !(Number.isFinite(Number(x)) && Number(x) >= 0 && Number(x) <= max);

/** The header of a new estimate: a tender or a project; a title of 3 when given; the basis date today or earlier; a region code of up to 10 letters; the percentages from 0 to 1000 (the server's limit). */
export function checkHeader(v, { today } = {}) {
  const out = {};
  if (v.for === 'TENDER' ? blank(v.tenderId) : !v.projectId) out[v.for === 'TENDER' ? 'tenderId' : 'projectId'] = v.for === 'TENDER' ? 'tender' : 'project';
  if (!blank(v.title) && String(v.title).trim().length < 3) out.title = 'title';
  if (!DAY.test(v.basisDate ?? '') || (today && v.basisDate > today)) out.basisDate = 'basis';
  if (!blank(v.region) && !/^[A-Za-z]{2,10}$/.test(String(v.region).trim())) out.region = 'region';
  for (const k of ['hoOverheadPct', 'contingencyPct', 'escalationPct', 'gstPct']) if (blank(v[k]) || badNumber(v[k], 1000)) out[k] = 'percent';
  return out;
}

/** The items of the grid: each with its section, number (once), description and unit; a quantity from 0; priced at a cost rate from 0, from a chosen analysis, or a build-up; the markup from 0 to 1000. Keys are `items.i.field` as the server's. */
export function checkItems(rows) {
  const out = {}; const seen = new Map();
  rows.forEach((r, i) => {
    const at = (f) => `items.${i}.${f}`;
    if (blank(r.sectionCode)) out[at('sectionCode')] = 'section';
    if (blank(r.itemNo)) out[at('itemNo')] = 'itemNo';
    else { const k = String(r.itemNo).trim().toLowerCase(); if (seen.has(k)) out[at('itemNo')] = 'itemTwice'; seen.set(k, i); }
    if (blank(r.description)) out[at('description')] = 'description';
    if (blank(r.uom)) out[at('uom')] = 'uom';
    if (blank(r.qty) || badNumber(r.qty, 1e9)) out[at('qty')] = 'qty';
    if (r.mode === 'RATE' && badNumber(r.costRate, 1e12)) out[at('costRate')] = 'rate';
    if (r.mode === 'ANALYSIS' && blank(r.analysisId)) out[at('analysisId')] = 'analysis';
    if (blank(r.markupPct) || badNumber(r.markupPct, 1000)) out[at('markupPct')] = 'percent';
  });
  return out;
}

// P295, P297: what the take-off and BBS API refuses (src/server/modules/est/mto-validators.js and mto.js), said before anything is sent.
const tooLong = (x, max) => String(x ?? '').trim().length > max;
/** The header of a new take-off sheet or BBS: a title of 3, the project, the drawing number; a BBS its member; a drawing revision of up to 20. */
export function checkSheetHead(v, { bbs = false } = {}) {
  const out = {};
  if (String(v.title ?? '').trim().length < 3) out.title = 'title3';
  if (!v.projectId) out.projectId = 'project';
  if (blank(v.drawingRef)) out.drawingRef = 'drawing';
  if (tooLong(v.drawingRev, 20)) out.drawingRev = 'rev20';
  if (bbs && blank(v.member)) out.member = 'member';
  return out;
}

/** The measurement lines of a take-off: each described, with its template; a measured line its dimensions (from 0) and deductions not above the measured quantity; a line as given its quantity;
 * on a take-off (not an engineering MTO) a line as given carries its work or material item; the unit. Keys are `lines.i.field` as the server's. */
export function checkTakeoffLines(rows, tpls, { kind = 'TAKEOFF' } = {}) {
  const out = {};
  rows.forEach((l, i) => {
    const at = (f) => `lines.${i}.${f}`;
    const tpl = tpls.find((p) => p.code === l.template);
    if (blank(l.description)) out[at('description')] = 'lineDescription';
    if (!tpl) { out[at('template')] = 'template'; return; }
    if (tpl.code === 'DIRECT') {
      if (blank(l.quantity) || badNumber(l.quantity, 1e9)) out[at('quantity')] = 'qty';
      if (kind === 'TAKEOFF' && !l.workItemId && !l.materialItemId) out[at('template')] = 'measured';
    } else {
      if (blank(l.nos) || badNumber(l.nos, 1e6)) out[at('nos')] = 'qty';
      for (const d of tpl.dims) if (blank(l[d]) || badNumber(l[d], 1e6)) out[at(d)] = 'dimension';
      if (badNumber(l.deduction, 1e9)) out[at('deduction')] = 'qty';
      else if (!tpl.dims.some((d) => out[at(d)]) && !out[at('nos')]) {
        const gross = Number(l.nos || 1) * ['length', 'breadth', 'height'].reduce((s, d) => s * (tpl.dims.includes(d) ? Number(l[d]) : 1), 1);
        if (Number(l.deduction || 0) > Math.round(gross * 1000) / 1000) out[at('deduction')] = 'deduction';
      }
    }
    if (blank(l.uom || tpl.uom)) out[at('uom')] = 'uom';
  });
  return out;
}

/** The bar marks of a BBS: a mark, once per member; a diameter of 6 to 50 mm; a shape of the library with each of its legs (0 to 100 m); members and bars from 1, whole numbers. Keys are `lines.i.field`. */
export function checkBbsLines(rows, shapes) {
  const out = {}; const seen = new Map();
  rows.forEach((l, i) => {
    const at = (f) => `lines.${i}.${f}`;
    if (blank(l.barMark)) out[at('barMark')] = 'barMark';
    else { const k = `${String(l.member ?? '').trim()}|${String(l.barMark).trim()}`.toLowerCase(); if (seen.has(k)) out[at('barMark')] = 'markTwice'; seen.set(k, i); }
    const dia = Number(l.dia); if (!Number.isInteger(dia) || dia < 6 || dia > 50) out[at('dia')] = 'dia';
    const sh = shapes.find((s) => s.code === l.shapeCode);
    if (!sh) out[at('shapeCode')] = 'shape';
    else for (const k of Object.keys(sh.legs ?? {})) if (blank(l[k]) || badNumber(l[k], 100)) out[at(k)] = 'leg';
    for (const f of ['membersCount', 'barsEach']) { const n = Number(l[f]); if (!Number.isInteger(n) || n < 1) out[at(f)] = 'bars'; }
  });
  return out;
}

/** Two versions to compare: both chosen, not the same one. */
export function checkPair(from, to) {
  if (!from || !to) return null;
  return from === to ? 'samePair' : null;
}

// P301, P302: what the review and bid price API refuses (src/server/modules/est/review-validators.js and review.js), said on the page before anything is sent.
/** The discount: a percentage from 0 to 100 with up to 2 decimals; above 0, why (at least 10 characters). */
export function checkDiscount(v) {
  const out = {};
  const p = String(v.discountPct ?? '').trim();
  if (p === '' || !/^\d{1,3}(\.\d{1,2})?$/.test(p) || Number(p) > 100) out.discountPct = 'discount';
  else if (Number(p) > 0 && String(v.discountReason ?? '').trim().length < 10) out.discountReason = 'discountReason';
  return out;
}
/** A review: a note or a return says what needs attention (at least 5 characters); an approval needs every checklist item ticked. */
export function checkReview({ verdict, comments, checked, items }) {
  const out = {};
  if (verdict !== 'APPROVE' && String(comments ?? '').trim().length < 5) out.comments = 'comments';
  if (verdict === 'APPROVE' && checked.length !== items) out.checked = 'checklist';
  return out;
}
/** The register of assumptions: each line of at least 3 characters (up to 1000). Keys are `lines.i.text`. */
export function checkAssumptions(rows) {
  const out = {};
  rows.forEach((r, i) => { const n = String(r.text ?? '').trim().length; if (n < 3 || n > 1000) out[`lines.${i}.text`] = 'assumption'; });
  return out;
}
