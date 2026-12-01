#!/usr/bin/env node
// node scripts/pg_to_sqlite.mjs --from postgres://… --schema erp --template <frozen.sqlite> --out <new.sqlite> [--report reports/pg-to-sqlite.json]
// PACK-55, D-921: the way back after writes. Copies a PostgreSQL schema made by scripts/pg_migrate_data.mjs back into a new SQLite database
// with the schema of the copy the cut-over froze (--template, read only), and proves it table by table with the same counts and checksums.
//  1. schema   the template's tables and indexes (FTS5 shadow tables are made by their virtual table); triggers come after the data, so
//              an AFTER INSERT trigger does not add rows a second time
//  2. copy     every table, in batches, foreign keys off (rows arrive as they are); an external-content FTS5 table is rebuilt from its
//              source table instead of copied
//  3. triggers the template's triggers
//  4. verify   per table: count and checksum on both sides; PRAGMA integrity_check and foreign_key_check on the result
// Exit 1 on any difference. --out must not exist: nothing is overwritten.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { copyColumns, pgChecksum, pgColumns, sqliteChecksum } from './lib/pg_copy.mjs';

const args = process.argv.slice(2);
const opt = (n, d = null) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const url = opt('from') ?? process.env.PG_URL;
const schema = opt('schema', 'erp');
const template = opt('template');
const out = opt('out');
const reportPath = resolve(opt('report', 'reports/pg-to-sqlite.json'));
if (!url || !template || !out) { console.error('Usage: node scripts/pg_to_sqlite.mjs --from postgres://… --schema erp --template <frozen.sqlite> --out <new.sqlite>'); process.exit(2); }
if (!/^[a-z_][a-z0-9_]*$/.test(schema)) { console.error('--schema must be a plain lower-case name'); process.exit(2); }
if (existsSync(out)) { console.error(`${out} exists: choose a new file (nothing is overwritten).`); process.exit(2); }

const pg = (await import('pg')).default;
const client = new pg.Client({ connectionString: url, types: { getTypeParser: (oid, f) => (oid === 20 ? (v) => v : pg.types.getTypeParser(oid, f)) }, options: `-c search_path=${schema},public` });
await client.connect();
const tpl = new DatabaseSync(resolve(template), { readOnly: true });
mkdirSync(dirname(resolve(out)), { recursive: true });
const db = new DatabaseSync(resolve(out));
const report = { from: schema, template, out, startedAt: new Date().toISOString(), steps: {}, tables: [], problems: [] };
const time = async (step, fn) => { const t = performance.now(); const r = await fn(); report.steps[step] = Math.round(performance.now() - t); return r; };

/** @type {{ type: string, name: string, tbl_name: string, sql: string }[]} */
const objects = /** @type {any} */ (tpl.prepare("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY rowid").all());
const virtual = objects.filter((o) => o.type === 'table' && /CREATE\s+VIRTUAL\s+TABLE/i.test(o.sql));
const shadow = (n) => virtual.some((v) => n !== v.name && n.startsWith(`${v.name}_`));
const externalContent = new Map(/** @type {[string, string][]} */ (virtual.map((v) => [v.name, /content\s*=\s*'?(\w+)'?/i.exec(v.sql)?.[1] ?? null]).filter(([, c]) => c)));

// 1. schema
await time('schema', () => {
  db.exec('PRAGMA foreign_keys = OFF; PRAGMA journal_mode = WAL;');
  for (const o of objects.filter((x) => (x.type === 'table' && !shadow(x.name)) || x.type === 'index' || x.type === 'view')) {
    if (o.type === 'index' && shadow(o.tbl_name)) continue;
    db.exec(o.sql);
  }
});

// 2. copy
const types = await pgColumns(client, schema);
const BIGINT_LIKE = new Set(['bigint', 'integer', 'smallint']);
await time('copy', async () => {
  for (const [table, cols] of types) {
    if (externalContent.has(table)) continue;
    if (!objects.some((o) => o.type === 'table' && o.name === table)) { report.problems.push({ step: 'copy', object: table, problem: 'not in the template' }); continue; }
    const names = copyColumns(cols);
    const ins = db.prepare(`INSERT INTO "${table}" (${names.map((c) => `"${c}"`).join(', ')}) VALUES (${names.map(() => '?').join(', ')})`);
    const started = performance.now();
    await client.query('BEGIN');
    await client.query(`DECLARE back_rows NO SCROLL CURSOR FOR SELECT ${names.map((c) => `"${c}"`).join(', ')} FROM "${table}"`);
    db.exec('BEGIN');
    let rows = 0;
    try {
      for (;;) {
        const r = await client.query('FETCH 5000 FROM back_rows');
        for (const x of r.rows) {
          ins.run(...names.map((c) => {
            const v = x[c];
            if (v === null) return null;
            const t = cols.get(c).type;
            if (BIGINT_LIKE.has(t)) return BigInt(v);
            if (t === 'numeric') return /^-?\d+$/.test(v) ? BigInt(v) : Number(v);
            return v;
          }));
          rows += 1;
        }
        if (r.rowCount < 5000) break;
      }
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); report.problems.push({ step: 'copy', object: table, problem: e.message }); }
    await client.query('CLOSE back_rows');
    await client.query('COMMIT');
    report.tables.push({ table, rows, copyMs: Math.round(performance.now() - started) });
  }
  for (const [fts] of externalContent) db.exec(`INSERT INTO "${fts}" ("${fts}") VALUES ('rebuild')`);
});

// 3. triggers
await time('triggers', () => { for (const o of objects.filter((x) => x.type === 'trigger')) db.exec(o.sql); });

// 4. verify
await time('verify', async () => {
  for (const row of report.tables) {
    const t = types.get(row.table);
    const a = await pgChecksum(client, row.table, t);
    const b = sqliteChecksum(db, row.table, t);
    Object.assign(row, { pgRows: a.rows, pgChecksum: a.checksum, sqliteRows: b.rows, sqliteChecksum: b.checksum, match: a.rows === b.rows && a.checksum === b.checksum });
    if (!row.match) report.problems.push({ step: 'verify', object: row.table, problem: `rows ${a.rows} -> ${b.rows}, checksum ${a.checksum} -> ${b.checksum}` });
  }
  for (const [fts, src] of externalContent) {
    const n = db.prepare(`SELECT COUNT(*) AS n FROM "${fts}"`).get().n; const m = db.prepare(`SELECT COUNT(*) AS n FROM "${src}"`).get().n;
    if (n !== m) report.problems.push({ step: 'verify', object: fts, problem: `search index has ${n} rows for ${m} in ${src}` });
  }
  const integrity = db.prepare('PRAGMA integrity_check').all().map((r) => r.integrity_check);
  if (integrity.join() !== 'ok') report.problems.push({ step: 'verify', object: 'integrity_check', problem: integrity.slice(0, 5).join('; ') });
  const fk = db.prepare('PRAGMA foreign_key_check').all();
  report.foreignKeyViolations = fk.length;
  if (fk.length) report.problems.push({ step: 'verify', object: 'foreign_key_check', problem: `${fk.length} rows point nowhere (first: ${fk[0].table} -> ${fk[0].parent})` });
});
db.exec('PRAGMA foreign_keys = ON');
db.close();
await client.end();

const total = report.tables.reduce((a, t) => a + t.rows, 0);
report.summary = { tables: report.tables.length, rows: total, matched: report.tables.filter((t) => t.match).length, problems: report.problems.length, msTotal: Object.values(report.steps).reduce((a, b) => a + b, 0) };
report.finishedAt = new Date().toISOString();
mkdirSync(dirname(reportPath), { recursive: true });
writeFileSync(reportPath, `${JSON.stringify(report, null, 1)}\n`);
console.log(JSON.stringify({ steps: report.steps, ...report.summary }));
for (const p of report.problems.slice(0, 30)) console.log(`  ${p.step} ${p.object}: ${String(p.problem).slice(0, 200)}`);
process.exit(report.problems.length ? 1 : 0);
