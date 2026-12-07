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
