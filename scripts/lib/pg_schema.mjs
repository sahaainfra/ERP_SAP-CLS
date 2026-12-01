// PACK-54/55: translate the SQLite schema (as the migrations leave it, read from sqlite_master) into PostgreSQL DDL (ADR-809).
// It covers what the ERP's migrations use: column types, AUTOINCREMENT keys, the timestamp defaults, CHECKs, foreign keys, plain and
// partial indexes, and the append-only triggers. Anything it cannot translate faithfully is listed in `skipped` with the reason: it is
// never dropped silently.
//
//   const { statements, skipped } = translateSchema(sqliteDb, { tables: ['core_holidays', ...] });   // tables omitted = every table

const ISO_MS = `to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
const ISO_S = `to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')`;
const DATE = `to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD')`;
const RESERVED_PG = new Set(['freeze', 'verbose', 'similar', 'ilike', 'isnull', 'notnull', 'overlaps', 'collation', 'concurrently', 'tablesample', 'lateral', 'user', 'order', 'group', 'default', 'check', 'references', 'limit', 'offset', 'window', 'end', 'desc', 'asc', 'primary', 'foreign', 'unique', 'table', 'column', 'from', 'to', 'when', 'where', 'select', 'analyse', 'analyze', 'both', 'leading', 'trailing', 'only', 'array', 'current_user', 'session_user', 'role', 'do', 'symmetric', 'variadic', 'fetch', 'grant', 'placing']);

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
  // SQLite's IS / IS NOT between two values is PostgreSQL's IS [NOT] DISTINCT FROM (null-safe equality)
  x = x.replace(/\b([\w.]+)\s+IS\s+NOT\s+(?!NULL\b|TRUE\b|FALSE\b|DISTINCT\b)([\w.]+)/gi, '$1 IS DISTINCT FROM $2')
    .replace(/\b([\w.]+)\s+IS\s+(?!NOT\b|NULL\b|TRUE\b|FALSE\b|DISTINCT\b)([\w.]+)/gi, '$1 IS NOT DISTINCT FROM $2');
  // a comparison used as a number (SQLite's true is 1): col = (a = 'x')
  x = x.replace(/(\w+)\s*=\s*\((\w+\s*(?:=|<>)\s*'[^']*')\)/g, '$1 = ($2)::int');
  // json_extract(col, '$.key') on a TEXT column holding JSON: the text of that key
  x = x.replace(/json_extract\(\s*(\w+)\s*,\s*'\$\.(\w+)'\s*\)/gi, "(($1::jsonb) ->> '$2')");
  // a.b GLOB 'x*' has no index-friendly PostgreSQL twin; patterns of the migrations are simple character classes
  const glob = /(\w+)\s+(NOT\s+)?GLOB\s+'([^']*)'/gi;
  x = x.replace(glob, (_, col, not, pat) => `${col} ${not ? '!~' : '~'} '${globToRegex(pat)}'`);
  if (/\b(strftime|julianday|json_extract|json_valid|json_each|json_array_length|typeof|unixepoch|printf|instr|datetime|date)\s*\(/i.test(x)) return null;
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
  const colNames = [];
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
    colNames.push(col);
    let rest = cm[2];
    const k = COLUMN_KEYWORDS.exec(rest);
    const rawType = (k ? rest.slice(0, k.index) : rest).trim();
    rest = k ? rest.slice(k.index) : '';
    let type = TYPE(rawType);
    if (/PRIMARY\s+KEY\s+AUTOINCREMENT/i.test(rest) || (/^INTEGER$/i.test(rawType) && /PRIMARY\s+KEY/i.test(rest) && /AUTOINCREMENT/i.test(rest))) {
      type = 'BIGINT GENERATED BY DEFAULT AS IDENTITY';
      rest = rest.replace(/AUTOINCREMENT/i, '');
    }
    // D-919: a NOCASE column compares and is unique without regard to case; citext does the same in PostgreSQL (LIKE included)
    if (/\bCOLLATE\s+NOCASE\b/i.test(rest) && type === 'TEXT') type = 'CITEXT';
    rest = rest.replace(/\bCOLLATE\s+NOCASE\b/gi, '');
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
  const reserved = colNames.filter((c) => RESERVED_PG.has(c.toLowerCase()));
  const fix = (line) => reserved.reduce((l, c) => l.replace(new RegExp(`(?<!")\\b${c}\\b(?!")`, 'g'), `"${c}"`), line);
  return { name, sql: `CREATE TABLE ${quoteIdent(name)} (\n${parts.map(fix).join(',\n')}\n)`, notes };
}

/** An index in PostgreSQL's dialect (null when its expression has no equivalent). */
export function translateIndex(sql) {
  const t = translateExpr(sql.replace(/\bIF\s+NOT\s+EXISTS\b/i, ''));
  return t == null ? null : t.replace(/\bON\s+("?\w+"?)/i, (_, n) => `ON ${quoteIdent(unq(n))}`);
}

/**
 * A trigger as a PL/pgSQL function and a trigger. Reads `CREATE TRIGGER n BEFORE|AFTER INSERT|DELETE|UPDATE [OF cols] ON t [FOR EACH ROW]
 * [WHEN cond] BEGIN stmt; ... END` where each statement is `SELECT RAISE(ABORT, 'm')` or an INSERT/UPDATE/DELETE on another table.
 * Returns null for anything else (the FTS5 index triggers are replaced by the search table's own definition, see translateFts).
 */
export function translateTrigger(sql) {
  const m = /^CREATE\s+TRIGGER\s+(?:IF\s+NOT\s+EXISTS\s+)?(\w+)\s+(BEFORE|AFTER)\s+(INSERT|DELETE|UPDATE(?:\s+OF\s+[\w\s,]+?)?)\s+ON\s+"?(\w+)"?\s+(?:FOR\s+EACH\s+ROW\s+)?(?:WHEN\s+([\s\S]+?)\s+)?BEGIN\s+([\s\S]*?)\s*END\s*;?\s*$/i.exec(sql.trim());
  if (!m) return null;
  const [, name, when, rawOp, table, cond, body] = m;
  const op = rawOp.replace(/\s+/g, ' ');
  const stmts = body.split(/;\s*(?=(?:[^']*'[^']*')*[^']*$)/).map((x) => x.trim()).filter(Boolean);
  const out = [];
  for (const st of stmts) {
    const raise = /^SELECT\s+RAISE\s*\(\s*ABORT\s*,\s*'((?:[^']|'')*)'\s*\)$/i.exec(st);
    if (raise) { out.push(`RAISE EXCEPTION '%', '${raise[1]}';`); continue; }
    if (/^(INSERT|UPDATE|DELETE)\b/i.test(st)) {
      const t = translateExpr(st);
      if (t == null || /\bcore_search_fts\b/i.test(st)) return null;
      out.push(`${t.replace(/\bNEW\./g, 'NEW.').replace(/\bOLD\./g, 'OLD.')};`);
      continue;
    }
    return null;
  }
  const c = cond ? translateExpr(cond) : null;
  if (cond && c == null) return null;
  const ret = when.toUpperCase() === 'AFTER' ? 'NULL' : /DELETE/i.test(op) ? 'OLD' : 'NEW';
  // the WHEN goes into the function: PostgreSQL does not allow a subquery in a trigger's WHEN, and the archive triggers have one
  const doIt = c ? `IF ${c} THEN ${out.join(' ')} END IF;` : out.join(' ');
  return [
    `CREATE OR REPLACE FUNCTION ${name}_fn() RETURNS trigger LANGUAGE plpgsql AS $fn$ BEGIN ${doIt} RETURN ${ret}; END $fn$`,
    `CREATE TRIGGER ${name} ${when.toUpperCase()} ${op.toUpperCase()} ON ${quoteIdent(table)} FOR EACH ROW EXECUTE FUNCTION ${name}_fn()`,
  ];
}

/**
 * An FTS5 table as a PostgreSQL table: the same columns (rowid kept as the key), a tsvector over the indexed ones and trigram GIN indexes,
 * which give the substring matching the trigram tokenizer gave (pg_trgm). An external-content table (content = 'x') is kept in step with
 * its source by a trigger, as the FTS5 triggers did.
 */
export function translateFts(sql) {
  const m = /CREATE\s+VIRTUAL\s+TABLE\s+(\w+)\s+USING\s+fts5\s*\(([\s\S]*)\)\s*;?$/i.exec(sql.trim());
  if (!m) return null;
  const [, name, args] = m;
  const cols = []; let content = null; let contentRowid = 'rowid';
  for (const a of splitTop(args)) {
    const kv = /^(\w+)\s*=\s*'?([\w]+)'?$/.exec(a);
    if (kv) { if (kv[1] === 'content') content = kv[2]; if (kv[1] === 'content_rowid') contentRowid = kv[2]; continue; }
    const c = /^(\w+)(\s+UNINDEXED)?$/i.exec(a);
    if (c) cols.push({ name: c[1], indexed: !c[2] });
  }
  const indexed = cols.filter((c) => c.indexed).map((c) => c.name);
  const st = [
    `CREATE TABLE ${name} (\n  rowid BIGINT PRIMARY KEY,\n${cols.map((c) => `  ${quoteIdent(c.name)} TEXT`).join(',\n')},\n  tsv tsvector GENERATED ALWAYS AS (to_tsvector('simple', ${indexed.map((c) => `coalesce(${c}, '')`).join(` || ' ' || `)})) STORED\n)`,
    `CREATE INDEX ix_${name}_tsv ON ${name} USING gin (tsv)`,
    ...indexed.map((c) => `CREATE INDEX ix_${name}_${c}_trgm ON ${name} USING gin (${quoteIdent(c)} gin_trgm_ops)`),
  ];
  if (content) {
    const list = indexed.map(quoteIdent).join(', ');
    st.push(
      `CREATE OR REPLACE FUNCTION ${name}_sync_fn() RETURNS trigger LANGUAGE plpgsql AS $fn$ BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN DELETE FROM ${name} WHERE rowid = OLD.${contentRowid}; END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN INSERT INTO ${name} (rowid, ${list}) VALUES (NEW.${contentRowid}, ${indexed.map((c) => `NEW.${quoteIdent(c)}`).join(', ')}); END IF;
  RETURN NULL; END $fn$`,
      `CREATE TRIGGER trg_${name}_sync AFTER INSERT OR DELETE OR UPDATE OF ${list} ON ${quoteIdent(content)} FOR EACH ROW EXECUTE FUNCTION ${name}_sync_fn()`,
    );
  }
  return { name, statements: st, content, columns: cols.map((c) => c.name) };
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
  const want = tables ? new Set(tables) : new Set(rows.filter((r) => r.type === 'table' && !isShadow(r.name)).map((r) => r.name));
  const statements = ['CREATE EXTENSION IF NOT EXISTS citext WITH SCHEMA public', 'CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public'];
  const fts = [];
  const skipped = [];
  const created = [];
  for (const r of byForeignKeys(rows.filter((x) => x.type === 'table'))) {
    if (/VIRTUAL\s+TABLE/i.test(r.sql)) {
      if (!want.has(r.name) && tables) continue;
      const f = translateFts(r.sql);
      if (f) { fts.push(f); created.push(r.name); } else skipped.push({ object: r.name, reason: 'virtual table of a kind this translator does not read' });
      continue;
    }
    if (!want.has(r.name)) continue;
    const t = translateTable(r.sql, { known: want });
    if (!t.sql) { skipped.push({ object: r.name, reason: t.notes.join('; ') }); continue; }
    statements.push(t.sql);
    created.push(r.name);
    for (const n of t.notes) skipped.push({ object: r.name, reason: n, partial: true });
  }
  for (const f of fts) statements.push(...f.statements); // after the tables: an external-content search table has a trigger on its source
  for (const r of rows.filter((x) => x.type === 'index' && want.has(x.tbl_name))) {
    const t = translateIndex(r.sql);
    if (t) statements.push(t); else skipped.push({ object: r.name, reason: 'index on an expression with no PostgreSQL equivalent here (json_extract and the like)' });
  }
  for (const r of rows.filter((x) => x.type === 'trigger' && want.has(x.tbl_name))) {
    if (fts.some((f) => f.content === r.tbl_name && new RegExp(`\\b${f.name}\\b`).test(r.sql))) continue; // replaced by the search table's sync trigger
    const t = translateTrigger(r.sql);
    if (t) statements.push(...t); else skipped.push({ object: r.name, reason: 'trigger this translator cannot read: translate by hand' });
  }
  for (const r of rows.filter((x) => x.type === 'view')) if (!tables) skipped.push({ object: r.name, reason: 'view: translate by hand once its tables exist' });
  return { statements, skipped, tables: created, fts: fts.map((f) => ({ name: f.name, columns: f.columns })) };
}
