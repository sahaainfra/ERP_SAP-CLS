// PACK-33: what can honestly be said about a BIM model file without a 3D viewer. An IFC file (ISO 10303-21, "STEP physical file") is plain text:
// a HEADER section names the schema (IFC2X3, IFC4, IFC4X3), the authoring application, the author and the time, and a DATA section holds one entity
// per line (`#12=IFCWALL(...);`). This reads the header and counts the entities by type; it does not interpret geometry. ADR-794.

/** The building elements a site team asks about first, in the order they are shown. */
export const KEY_ELEMENTS = ['IFCBUILDINGSTOREY', 'IFCSPACE', 'IFCWALL', 'IFCWALLSTANDARDCASE', 'IFCSLAB', 'IFCBEAM', 'IFCCOLUMN', 'IFCFOOTING', 'IFCPILE', 'IFCSTAIR', 'IFCRAMP', 'IFCROOF', 'IFCDOOR', 'IFCWINDOW', 'IFCREINFORCINGBAR', 'IFCPIPESEGMENT', 'IFCDUCTSEGMENT', 'IFCCABLESEGMENT'];

/** The quoted strings of a STEP parameter list: 'a', 'b' -> ['a', 'b'] ('' inside a string is one quote). */
function strings(list) {
  const out = []; const re = /'((?:[^']|'')*)'/g; let m;
  while ((m = re.exec(list))) out.push(m[1].replace(/''/g, "'"));
  return out;
}

/** The arguments of one header entity, e.g. FILE_NAME(...); null when absent. */
function headerArgs(header, name) {
  const i = header.indexOf(`${name}(`); if (i < 0) return null;
  let depth = 0; let inStr = false;
  for (let j = i + name.length; j < header.length; j += 1) {
    const c = header[j];
    if (c === "'") { if (inStr && header[j + 1] === "'") { j += 1; continue; } inStr = !inStr; } else if (!inStr) { if (c === '(') depth += 1; else if (c === ')') { depth -= 1; if (depth === 0) return header.slice(i + name.length + 1, j); } }
  }
  return null;
}

/**
 * Reads the text of an IFC file (or its first part): { valid, schema, name, timestamp, authors, organisations, preprocessor, application, entities,
 * byType: [{ type, count }] (most first), keyElements: [{ type, count }], truncated }. `valid` is false when the file is not ISO 10303-21.
 */
export function summariseIfc(text, { truncated = false, top = 20 } = {}) {
  const src = String(text ?? '');
  if (!/^\s*ISO-10303-21\s*;/.test(src)) return { valid: false, reason: 'Not an IFC (ISO 10303-21) file' };
  const hStart = src.indexOf('HEADER;'); const hEnd = src.indexOf('ENDSEC;', hStart);
  const header = hStart >= 0 && hEnd > hStart ? src.slice(hStart, hEnd) : '';
  const fn = headerArgs(header, 'FILE_NAME'); const fnS = fn ? strings(fn) : [];
  const fs = headerArgs(header, 'FILE_SCHEMA'); const schema = fs ? strings(fs)[0] ?? null : null;
  // FILE_NAME(name, time_stamp, (author, ...), (organization, ...), preprocessor_version, originating_system, authorization)
  const groups = fn ? [...fn.matchAll(/\(([^()]*)\)/g)].map((g) => strings(g[1])) : [];
  const counts = new Map(); let entities = 0;
  const dStart = src.indexOf('DATA;', hEnd > 0 ? hEnd : 0);
  if (dStart >= 0) {
    const re = /^\s*#\d+\s*=\s*([A-Z0-9_]+)\s*\(/gm; re.lastIndex = dStart; let m;
    while ((m = re.exec(src))) { entities += 1; counts.set(m[1], (counts.get(m[1]) ?? 0) + 1); }
  }
  const byType = [...counts.entries()].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));
  return {
    valid: true, schema, name: fnS[0] ?? null, timestamp: fnS[1] ?? null, authors: (groups[0] ?? []).filter(Boolean), organisations: (groups[1] ?? []).filter(Boolean),
    preprocessor: fnS.at(-3) ?? null, application: fnS.at(-2) ?? null, entities, byType: byType.slice(0, top), keyElements: KEY_ELEMENTS.filter((k) => counts.has(k)).map((type) => ({ type, count: counts.get(type) })), truncated,
  };
}
