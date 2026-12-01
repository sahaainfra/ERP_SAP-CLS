// D-906 (task after PACK-55): build a request body a route accepts from its own validation errors, so the cross-company write probe
// (scripts/scope_probe.mjs) gets past input validation to the record lookup. Each 400/422 answer lists { field, message } (zod 4 messages
// or the validators' own); nextBody() fills or fixes each named field and returns the new body, or null when it learned nothing.
// Values are obviously synthetic (no real person, number or account).

const CANDIDATES = ['2026-11-15', '2026-11-15T06:00:00.000Z', '2026-11', '10:30', '36', 'PROBE1', 'ABCDE1234F', '36ABCDE1234F1Z5', 'SBIN0001234', '500001',
  'A1', 'probe', 'P-001', '1', 'ABC', 'probe@example.com', 'https://example.com/probe', '9000000000', '00000000-0000-4000-8000-000000000001', 'IN', 'INR', 'en', 'Asia/Kolkata', '2026-27'];

/** A value for a field whose type the message does not tell, from its name. */
function byName(field) {
  const k = field.split('.').pop().toLowerCase();
  if (/(^|_)(ids)$|ids$/.test(k)) return [1];
  if (/(^|_)id$|id$/.test(k)) return 1;
  if (/date|_on$|^from$|^to$|day$/.test(k)) return '2026-11-15';
  if (/_at$|time$/.test(k)) return '2026-11-15T06:00:00.000Z';
  if (/month|period/.test(k)) return '2026-11';
  if (/email/.test(k)) return 'probe@example.com';
  if (/phone|mobile/.test(k)) return '9000000000';
  if (/url|link/.test(k)) return 'https://example.com/probe';
  if (/^(is|has|can|allow)_?|enabled|active|flag/.test(k)) return true;
  if (/amount|qty|quantity|rate|price|count|number|no$|hours|days|percent|value|total|units|version|level|order|seq/.test(k)) return 1;
  if (/lines|items|rows|entries|list/.test(k)) return [{}];
  return 'Scope probe value';
}

/** A value for a field from its validation message (or null when the message says nothing useful). */
export function valueFor(field, message, current) {
  const m = String(message);
  const low = m.toLowerCase();
  let x;
  if ((x = /expected one of (.+)$/i.exec(m))) { const opt = /"([^"]*)"/.exec(x[1]) ?? /'([^']*)'/.exec(x[1]); if (opt) return opt[1]; const n = /(-?\d+(?:\.\d+)?)/.exec(x[1]); if (n) return Number(n[1]); }
  if ((x = /invalid input: expected "([^"]*)"/i.exec(m))) return x[1];
  if ((x = /invalid input: expected (-?\d+(?:\.\d+)?|true|false)$/i.exec(m))) return JSON.parse(x[1]);
  if (!/^too (small|big)/.test(low) && (x = /expected (string|number|int|boolean|array|object|bigint|date|nonoptional)/i.exec(low))) {
    const t = x[1];
    if (t === 'number' || t === 'int' || t === 'bigint') return 1;
    if (t === 'boolean') return true;
    if (t === 'array') return [byName(`${field}.0`) === 'Scope probe value' ? {} : byName(`${field}.0`)];
    if (t === 'object') return {};
    if (t === 'date') return '2026-11-15';
    if (t === 'string' && typeof current === 'string' && /too small/.test(low)) { const n = Number(/>=?\s*(\d+)/.exec(low)?.[1] ?? 1); return 'Scope probe value'.padEnd(Math.max(n, 17), 'x'); }
    if (t === 'string') { const v = byName(field); return typeof v === 'string' ? v : String(v); }
    if (t === 'nonoptional') return byName(field);
  }
  if ((x = /too small: expected (string|number|array) to (?:have|be) (>=?)\s*(-?\d+(?:\.\d+)?)/i.exec(m))) {
    const [, t, op, n] = x; const v = Number(n);
    if (t === 'string') return 'Scope probe value'.padEnd(Math.max(v, 17), 'x');
    if (t === 'number') return op === '>' ? v + 1 : v;
    if (t === 'array') return Array.from({ length: v }, (_, i) => (Array.isArray(current) && current[i] !== undefined ? current[i] : {}));
  }
  if ((x = /too big: expected (string|number|array) to (?:have|be) (<=?)\s*(-?\d+(?:\.\d+)?)/i.exec(m))) {
    const [, t, op, n] = x; const v = Number(n);
    if (t === 'string') return 'Scope probe value'.slice(0, Math.max(1, v));
    if (t === 'number') return op === '<' ? v - 1 : Math.min(v, 1);
    if (t === 'array') return Array.isArray(current) ? current.slice(0, v) : [];
  }
  if (/email/.test(low)) return 'probe@example.com';
  if (/uuid/.test(low)) return '00000000-0000-4000-8000-000000000001';
  if (/url/.test(low)) return 'https://example.com/probe';
  if (/iso datetime|date-time|datetime/.test(low)) return '2026-11-15T06:00:00.000Z';
  if (/iso date|yyyy-mm-dd|real date|date/.test(low)) return '2026-11-15';
  if ((x = /must match pattern \/(.+)\/([a-z]*)$/i.exec(m))) {
    let re; try { re = new RegExp(x[1], x[2]); } catch { return null; }
    return CANDIDATES.find((c) => re.test(c)) ?? null;
  }
  if (/required|missing|must be (given|set|provided)|is empty|cannot be empty/.test(low)) return byName(field);
  return null;
}

const setPath = (obj, path, value) => {
  const keys = path.split('.').filter(Boolean);
  let o = obj;
  for (let i = 0; i < keys.length - 1; i += 1) {
    const k = /^\d+$/.test(keys[i]) ? Number(keys[i]) : keys[i];
    if (o[k] === null || typeof o[k] !== 'object') o[k] = /^\d+$/.test(keys[i + 1]) ? [] : {};
    o = o[k];
  }
  const last = keys[keys.length - 1];
  o[/^\d+$/.test(last) ? Number(last) : last] = value;
};
const getPath = (obj, path) => path.split('.').filter(Boolean).reduce((o, k) => (o == null ? undefined : o[/^\d+$/.test(k) ? Number(k) : k]), obj);
const delPath = (obj, path) => { const keys = path.split('.'); const last = keys.pop(); const p = keys.length ? getPath(obj, keys.join('.')) : obj; if (p && typeof p === 'object') delete p[last]; };

/** The body to try next, from the details of a 400/422 answer; null when nothing new could be learned. */
export function nextBody(body, details) {
  if (!Array.isArray(details) || !details.length) return null;
  const next = structuredClone(body ?? {});
  let changed = false;
  for (const d of details) {
    const field = String(d.field ?? '').replace(/^body\.?/, '');
    const msg = String(d.message ?? '');
    const unknown = /unrecognized key[s]?:?\s*"?([\w.]+)"?/i.exec(msg);
    if (unknown) { delPath(next, field ? `${field}.${unknown[1]}` : unknown[1]); changed = true; continue; }
    if (!field) continue;
    const cur = getPath(next, field);
    const v = valueFor(field, msg, cur);
    if (v === null || v === undefined) continue;
    if (JSON.stringify(cur) === JSON.stringify(v)) continue;
    setPath(next, field, v);
    changed = true;
  }
  return changed ? next : null;
}
