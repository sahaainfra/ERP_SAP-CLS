// PACK-54/55: translate the SQLite schema (as the migrations leave it, read from sqlite_master) into PostgreSQL DDL (ADR-809).
// It covers what the ERP's migrations use: column types, AUTOINCREMENT keys, the timestamp defaults, CHECKs, foreign keys, plain and
// partial indexes, and the append-only triggers. Anything it cannot translate faithfully is listed in `skipped` with the reason: it is
// never dropped silently.
//
//   const { statements, skipped } = translateSchema(sqliteDb, { tables: ['core_holidays', ...] });   // tables omitted = every table

const ISO_MS = `to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
const ISO_S = `to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')`;
const DATE = `to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD')`;
const RESERVED_PG = new Set(['user', 'order', 'group', 'default', 'check', 'references', 'limit', 'offset', 'window', 'end', 'desc', 'asc', 'primary', 'foreign', 'unique', 'table', 'column', 'from', 'to', 'when', 'where', 'select', 'analyse', 'analyze', 'both', 'leading', 'trailing', 'only', 'array', 'current_user', 'session_user', 'role', 'do', 'symmetric', 'variadic', 'fetch', 'grant', 'placing']);

/** Split on commas that are not inside parentheses or quotes. */
export function splitTop(s) {
  const out = []; let depth = 0; let q = null; let cur = '';
  for (const ch of s) {
    if (q) { cur += ch; if (ch === q) q = null; continue; }
    if (ch === "'" || ch === '"' || ch === '`') { q = ch; cur += ch; continue; }
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const quoteIdent = (n) => (RESERVED_PG.has(n.toLowerCase()) ? `"${n}"` : n);
const unq = (n) => n.replace(/^["`[]|["`\]]$/g, '');

/** An SQL expression (a default, a CHECK, an index's WHERE) in PostgreSQL's dialect, or null when it uses something with no equivalent. */
export function translateExpr(e) {
  let x = e
    .replace(/strftime\(\s*'%Y-%m-%dT%H:%M:%fZ'\s*,\s*'now'\s*\)/gi, ISO_MS)
    .replace(/strftime\(\s*'%Y-%m-%dT%H:%M:%SZ'\s*,\s*'now'\s*\)/gi, `to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`)
    .replace(/datetime\(\s*'now'\s*\)/gi, ISO_S)
    .replace(/date\(\s*'now'\s*\)/gi, DATE)
    .replace(/\bCURRENT_TIMESTAMP\b/gi, ISO_S)
    .replace(/\bCOLLATE\s+NOCASE\b/gi, '')
    .replace(/`([^`]+)`/g, '"$1"');
  // functions and operators PostgreSQL has under another name
  x = x.replace(/\blength\s*\(/gi, 'char_length(').replace(/\bifnull\s*\(/gi, 'coalesce(');
  // json_extract(col, '$.key') on a TEXT column holding JSON: the text of that key
  x = x.replace(/json_extract\(\s*(\w+)\s*,\s*'\$\.(\w+)'\s*\)/gi, "(($1::jsonb) ->> '$2')");
  // a.b GLOB 'x*' has no index-friendly PostgreSQL twin; patterns of the migrations are simple character classes
  const glob = /(\w+)\s+(NOT\s+)?GLOB\s+'([^']*)'/gi;
  x = x.replace(glob, (_, col, not, pat) => `${col} ${not ? '!~' : '~'} '${globToRegex(pat)}'`);
  if (/\b(strftime|julianday|json_extract|json_valid|json_each|json_array_length|typeof|unixepoch|printf|instr|substr\s*\([^)]*,\s*-|datetime|date\s*\()/i.test(x)) return null;
  return x;
}
function globToRegex(p) {
  let r = '^';
  for (let i = 0; i < p.length; i += 1) {
    const c = p[i];
    if (c === '*') r += '.*';
    else if (c === '?') r += '.';
    else if (c === '[') { const j = p.indexOf(']', i); r += p.slice(i, j + 1).replace('[^', '[^').replace(/^\[!/, '[^'); i = j; }
    else r += c.replace(/[.+^${}()|\\]/g, '\\$&');
  }
  return `${r}$`;
}

const TYPE = (t) => {
  const u = t.toUpperCase();
  if (!u) return 'TEXT';
  if (/INT/.test(u)) return 'BIGINT';
  if (/CHAR|CLOB|TEXT/.test(u)) return 'TEXT';
  if (/BLOB/.test(u)) return 'BYTEA';
  if (/REAL|FLOA|DOUB/.test(u)) return 'DOUBLE PRECISION';
  if (/BOOL/.test(u)) return 'BIGINT';
  if (/DATE|TIME/.test(u)) return 'TEXT'; // the ERP stores dates and times as ISO text
  return 'NUMERIC';
};
const COLUMN_KEYWORDS = /\b(PRIMARY|NOT|NULL|DEFAULT|CHECK|REFERENCES|UNIQUE|COLLATE|CONSTRAINT|GENERATED|AS)\b/i;

/** One CREATE TABLE statement in PostgreSQL's dialect. */
export function translateTable(sql, { known = null } = {}) {
  const notes = [];
  const m = /^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?("?[\w]+"?)\s*\(([\s\S]*)\)\s*(WITHOUT\s+ROWID|STRICT)?\s*;?\s*$/i.exec(sql.trim());
  if (!m) return { sql: null, notes: ['not a CREATE TABLE this translator reads'] };
  const name = unq(m[1]);
  const body = m[2].replace(/--[^\n]*/g, '');
  const parts = [];
  for (const item of splitTop(body)) {
    if (/^(CONSTRAINT|PRIMARY\s+KEY|UNIQUE|CHECK|FOREIGN\s+KEY)\b/i.test(item)) {
      if (/^FOREIGN\s+KEY/i.test(item)) {
        const ref = /REFERENCES\s+"?(\w+)"?/i.exec(item)?.[1];
        if (known && ref && !known.has(ref)) { notes.push(`foreign key to ${ref} left out (not in this set of tables)`); continue; }
      }
      const t = translateExpr(item);
      if (t == null) { notes.push(`table constraint left out (SQLite-only function): ${item.slice(0, 120)}`); continue; }
      parts.push(`  ${t}`);
      continue;
    }
    const cm = /^("?[\w]+"?)\s*([\s\S]*)$/.exec(item);
    const col = unq(cm[1]);
    let rest = cm[2];
    const k = COLUMN_KEYWORDS.exec(rest);
    const rawType = (k ? rest.slice(0, k.index) : rest).trim();
    rest = k ? rest.slice(k.index) : '';
    let type = TYPE(rawType);
    if (/PRIMARY\s+KEY\s+AUTOINCREMENT/i.test(rest) || (/^INTEGER$/i.test(rawType) && /PRIMARY\s+KEY/i.test(rest) && /AUTOINCREMENT/i.test(rest))) {
      type = 'BIGINT GENERATED BY DEFAULT AS IDENTITY';
      rest = rest.replace(/AUTOINCREMENT/i, '');
    }
    rest = rest.replace(/\bCOLLATE\s+NOCASE\b/gi, () => { notes.push(`${col}: COLLATE NOCASE dropped (comparisons become case-sensitive)`); return ''; });
    rest = rest.replace(/\bON\s+CONFLICT\s+\w+/gi, '');
    if (known) {
      rest = rest.replace(/REFERENCES\s+"?(\w+)"?\s*(\([^)]*\))?(\s+ON\s+(DELETE|UPDATE)\s+(CASCADE|SET\s+NULL|RESTRICT|NO\s+ACTION|SET\s+DEFAULT))*/gi, (all, ref) => {
        if (known.has(ref)) return all;
        notes.push(`${col}: foreign key to ${ref} left out (not in this set of tables)`);
        return '';
      });
    }
    // DEFAULT 'x' / DEFAULT 0 / DEFAULT (expr): translate the expression
    const t = translateExpr(rest);
    if (t == null) { notes.push(`${col}: a CHECK or DEFAULT with a SQLite-only function was left out: ${rest.slice(0, 120)}`); rest = rest.replace(/\bCHECK\s*\((?:[^()]|\([^()]*\))*\)/gi, '').replace(/\bDEFAULT\s*\((?:[^()]|\([^()]*\))*\)/gi, ''); }
    else rest = t;
    parts.push(`  ${quoteIdent(col)} ${type} ${rest.trim()}`.trimEnd());
  }
  return { name, sql: `CREATE TABLE ${quoteIdent(name)} (\n${parts.join(',\n')}\n)`, notes };
}

/** An index in PostgreSQL's dialect (null when its expression has no equivalent). */
export function translateIndex(sql) {
  const t = translateExpr(sql.replace(/\bIF\s+NOT\s+EXISTS\b/i, ''));
  return t == null ? null : t.replace(/\bON\s+("?\w+"?)/i, (_, n) => `ON ${quoteIdent(unq(n))}`);
}

/** The append-only triggers (`BEFORE UPDATE|DELETE ... BEGIN SELECT RAISE(ABORT, '...'); END`) as a PostgreSQL function and trigger. */
export function translateTrigger(sql) {
  const m = /CREATE\s+TRIGGER\s+(?:IF\s+NOT\s+EXISTS\s+)?(\w+)\s+BEFORE\s+(UPDATE|DELETE|INSERT)\s+ON\s+"?(\w+)"?\s+(?:FOR\s+EACH\s+ROW\s+)?BEGIN\s+SELECT\s+RAISE\s*\(\s*ABORT\s*,\s*'((?:[^']|'')*)'\s*\)\s*;\s*END/i.exec(sql);
  if (!m) return null;
  const [, name, op, table, msg] = m;
  return [
    `CREATE OR REPLACE FUNCTION ${name}_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION '${msg.replace(/\$/g, '')}'; END $$`,
    `CREATE TRIGGER ${name} BEFORE ${op} ON ${quoteIdent(table)} FOR EACH ROW EXECUTE FUNCTION ${name}_fn()`,
  ];
}

/** Tables in an order where each comes after the tables its foreign keys point to (a cycle keeps the migration order). */
function byForeignKeys(tables) {
  const names = new Set(tables.map((t) => t.name));
  const deps = new Map(tables.map((t) => [t.name, [...t.sql.matchAll(/REFERENCES\s+"?(\w+)"?/gi)].map((m) => m[1]).filter((n) => n !== t.name && names.has(n))]));
  const out = []; const state = new Map();
  const visit = (t) => {
    if (state.get(t.name)) return;
    state.set(t.name, 'visiting');
    for (const d of deps.get(t.name)) if (!state.get(d)) visit(tables.find((x) => x.name === d));
    state.set(t.name, 'done'); out.push(t);
  };
  tables.forEach(visit);
  return out;
}

/** The schema of a migrated SQLite database as PostgreSQL statements, in an order that satisfies the foreign keys. */
export function translateSchema(db, { tables = null } = {}) {
  const rows = db.prepare("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY rowid").all();
  const isShadow = (n) => rows.some((r) => r.type === 'table' && /VIRTUAL\s+TABLE/i.test(r.sql) && n !== r.name && n.startsWith(`${r.name}_`));
  const want = tables ? new Set(tables) : new Set(rows.filter((r) => r.type === 'table' && !/VIRTUAL\s+TABLE/i.test(r.sql) && !isShadow(r.name)).map((r) => r.name));
  const statements = [];
  const skipped = [];
  const created = [];
  for (const r of byForeignKeys(rows.filter((x) => x.type === 'table'))) {
    if (/VIRTUAL\s+TABLE/i.test(r.sql)) { if (!tables) skipped.push({ object: r.name, reason: 'FTS5 virtual table: PostgreSQL search uses a tsvector column and a GIN index instead (PACK-55)' }); continue; }
    if (!want.has(r.name)) continue;
    const t = translateTable(r.sql, { known: want });
    if (!t.sql) { skipped.push({ object: r.name, reason: t.notes.join('; ') }); continue; }
    statements.push(t.sql);
    created.push(r.name);
    for (const n of t.notes) skipped.push({ object: r.name, reason: n, partial: true });
  }
  for (const r of rows.filter((x) => x.type === 'index' && want.has(x.tbl_name))) {
    const t = translateIndex(r.sql);
    if (t) statements.push(t); else skipped.push({ object: r.name, reason: 'index on an expression with no PostgreSQL equivalent here (json_extract and the like)' });
  }
  for (const r of rows.filter((x) => x.type === 'trigger' && want.has(x.tbl_name))) {
    const t = translateTrigger(r.sql);
    if (t) statements.push(...t); else skipped.push({ object: r.name, reason: 'trigger with logic beyond RAISE(ABORT): rewrite as a PL/pgSQL function (PACK-55)' });
  }
  for (const r of rows.filter((x) => x.type === 'view')) if (!tables) skipped.push({ object: r.name, reason: 'view: translate by hand once its tables exist' });
  return { statements, skipped, tables: created };
}
