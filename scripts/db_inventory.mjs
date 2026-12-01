#!/usr/bin/env node
// node scripts/db_inventory.mjs [--json]   (PACK-54)
// The database usage of the server, by module: synchronous call sites (db.prepare, db.exec, transaction) and SQL written for SQLite only,
// to plan the move to the async data layer (src/server/platform/db/async.js) module by module. Written to reports/db-inventory.json.
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = process.cwd();
const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.js') ? [p] : []; });
const SQLITE_ONLY = {
  'INSERT OR IGNORE/REPLACE': /INSERT OR (IGNORE|REPLACE)/gi, 'json_extract / json_each': /json_(extract|each|group_array|object)\s*\(/gi, 'strftime / datetime(': /\b(strftime|datetime|julianday)\s*\(/gi,
  'IS ? (null-safe =)': /\bIS NOT \?|\bIS \?/g, 'instr(': /\binstr\s*\(/gi, 'FTS5 MATCH': /\bMATCH\b|fts5/gi, 'VACUUM INTO': /VACUUM INTO/gi, 'PRAGMA': /\bPRAGMA\b/gi,
  'GROUP_CONCAT': /group_concat\s*\(/gi, 'rowid': /\browid\b/gi, 'substr(created_at': /substr\(\s*\w*\.?created_at/gi, 'last_insert_rowid / lastInsertRowid': /last_insert_rowid|lastInsertRowid/g,
};
const mod = (f) => { const m = /src\/server\/(modules\/([^/]+)|platform\/([^/]+))/.exec(f); return m ? (m[2] ? m[2] : `platform/${m[3]}`) : 'other'; };
const by = {};
for (const f of walk(join(root, 'src', 'server'))) {
  const s = readFileSync(f, 'utf8'); const m = mod(relative(root, f));
  const r = (by[m] ??= { files: 0, prepare: 0, exec: 0, transaction: 0, sqliteOnly: {} });
  r.files += 1; r.prepare += (s.match(/\.prepare\(/g) ?? []).length; r.exec += (s.match(/\bdb\.exec\(/g) ?? []).length; r.transaction += (s.match(/\b(transaction|inTransaction)\(db/g) ?? []).length;
  for (const [k, re] of Object.entries(SQLITE_ONLY)) { const n = (s.match(re) ?? []).length; if (n) r.sqliteOnly[k] = (r.sqliteOnly[k] ?? 0) + n; }
}
const rows = Object.entries(by).map(([module, r]) => ({ module, ...r, sqliteOnlyTotal: Object.values(r.sqliteOnly).reduce((a, b) => a + b, 0) })).sort((a, b) => b.prepare - a.prepare);
const totals = rows.reduce((t, r) => { t.prepare += r.prepare; t.exec += r.exec; t.transaction += r.transaction; for (const [k, v] of Object.entries(r.sqliteOnly)) t.sqliteOnly[k] = (t.sqliteOnly[k] ?? 0) + v; return t; }, { prepare: 0, exec: 0, transaction: 0, sqliteOnly: {} });
mkdirSync(join(root, 'reports'), { recursive: true }); writeFileSync(join(root, 'reports', 'db-inventory.json'), `${JSON.stringify({ totals, rows }, null, 1)}\n`);
if (process.argv.includes('--json')) console.log(JSON.stringify({ totals, rows }, null, 1));
else { console.log(`prepare ${totals.prepare}, exec ${totals.exec}, transaction ${totals.transaction}; SQLite-only: ${JSON.stringify(totals.sqliteOnly)}`); for (const r of rows) console.log(`${r.module.padEnd(22)} files ${String(r.files).padStart(3)} prepare ${String(r.prepare).padStart(5)} exec ${String(r.exec).padStart(3)} tx ${String(r.transaction).padStart(4)} sqlite-only ${r.sqliteOnlyTotal}`); }
