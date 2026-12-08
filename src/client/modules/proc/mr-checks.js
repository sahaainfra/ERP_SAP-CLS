// P410: what the material request API refuses (proc/validators.js parseMrCreate and mr.js), said on the page before anything is sent. Each check returns { field: key }; the page words the key
// (proc.check.*) and links it to the control. The server decides the rest (the stock, the approval and who may raise one); these only save a round trip and keep what was typed.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const len = (x) => String(x ?? '').trim().length;

/** A material request: the project and site, a required-by date not before today, at least one line (at most 200), each with a quantity above zero (at most 3 decimals) and a unit; the purpose up to 500. */
export function checkMr(f, lines, { today = null } = {}) {
  const out = {};
  if (!f.projectId) out.projectId = 'project';
  if (!f.siteId) out.siteId = 'site';
  if (!DAY.test(String(f.requiredBy ?? ''))) out.requiredBy = 'date'; else if (today && f.requiredBy < today) out.requiredBy = 'notPast';
  if (len(f.purpose) > 500) out.purpose = 'text500';
  if (lines.length === 0) out.lines = 'lines'; else if (lines.length > 200) out.lines = 'lines200';
  lines.forEach((l, i) => {
    const n = Number(l.qty);
    if (len(l.qty) === 0 || !Number.isFinite(n) || n <= 0 || n > 1e9 || Math.abs(n * 1000 - Math.round(n * 1000)) >= 1e-6) out[`lines.${i}.qty`] = 'qtyAbove';
    if (len(l.uom) === 0) out[`lines.${i}.uom`] = 'uom';
  });
  return out;
}
