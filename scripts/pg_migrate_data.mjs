#!/usr/bin/env node
// node scripts/pg_migrate_data.mjs --from <copy.sqlite> --to postgres://… [--schema erp] [--replace] [--schema-only | --data-only] [--report reports/pg-migration.json]
// PACK-55: copy an ERP SQLite database into PostgreSQL and prove the copy (ADR-810). Run on a COPY of the database (it is opened read-only
// anyway) and a PostgreSQL schema of its own; --replace drops that schema first, nothing else is ever dropped.
//  1. schema   the source's own schema translated (scripts/lib/pg_schema.mjs), applied in one transaction. --schema-only stops here and
//              --data-only skips it, so the cut-over creates the empty schema before writes stop and only copies during the downtime
//  2. copy     every table in foreign-key order, in batches, with the foreign-key and other triggers held off for the load
//              (session_replication_role = replica: rows arrive exactly as they are, identity values included)
//  3. sequences each identity column continues after the highest id copied
//  4. verify   per table: the row count and a checksum over every value, computed the same way on both sides (order-independent:
//              the sum of each row's SHA-256), and every foreign key checked for rows pointing nowhere
// Each step is timed; the report is the evidence the cut-over runbook (docs/erp/runbooks/postgres-cutover.md) asks for.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { translateSchema } from './lib/pg_schema.mjs';

const args = process.argv.slice(2);
const opt = (n, d = null) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const from = opt('from');
const url = opt('to') ?? process.env.PG_URL;
const schema = opt('schema', 'erp');
const reportPath = resolve(opt('report', 'reports/pg-migration.json'));
if (!from || !url) { console.error('Usage: node scripts/pg_migrate_data.mjs --from <copy.sqlite> --to postgres://… [--schema erp] [--replace]'); process.exit(2); }
if (!/^[a-z_][a-z0-9_]*$/.test(schema)) { console.error('--schema must be a plain lower-case name'); process.exit(2); }

const pg = (await import('pg')).default;
const asText = { getTypeParser: (oid, format) => (oid === 20 ? (v) => v : pg.types.getTypeParser(oid, format)) }; // int8 exactly as written
const client = new pg.Client({ connectionString: url, types: asText, options: `-c search_path=${schema},public` });
await client.connect();
const src = new DatabaseSync(resolve(from), { readOnly: true });
const report = { from, schema, startedAt: new Date().toISOString(), steps: {}, tables: [], problems: [] };
const time = async (step, fn) => { const t = performance.now(); const r = await fn(); report.steps[step] = Math.round(performance.now() - t); return r; };

// ---- 1. schema
const translated = translateSchema(src);
if (translated.skipped.length) report.problems.push(...translated.skipped.map((s) => ({ step: 'schema', object: s.object, problem: s.reason })));
if (!args.includes('--data-only')) await time('schema', async () => {
  if (args.includes('--replace')) await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  await client.query(`CREATE SCHEMA ${schema}`);
  await client.query('BEGIN');
  // one round trip (the simple query protocol runs the whole script); 5,000 statements one by one took about 25 s locally
  try { await client.query(translated.statements.join(';\n')); await client.query('COMMIT'); } catch (e) { await client.query('ROLLBACK'); throw e; }
});

if (args.includes('--schema-only')) {
  await client.end();
  console.log(JSON.stringify({ steps: report.steps, statements: translated.statements.length, tables: translated.tables.length }));
  process.exit(0);
}

// ---- canonical values: the same text whichever side a value comes from
const canon = (v) => {
  if (v === null || v === undefined) return '\u0000';
  if (v instanceof Uint8Array) return `x${Buffer.from(v).toString('hex')}`;
  if (typeof v === 'bigint' || typeof v === 'number') return `n${String(v)}`;
  if (typeof v === 'boolean') return `n${v ? 1 : 0}`;
  return `s${v}`;
};
const MOD = 1n << 64n;
const rowHash = (vals) => BigInt(`0x${createHash('sha256').update(vals.map(canon).join('\u0001')).digest('hex').slice(0, 16)}`);

// PostgreSQL column types decide how a SQLite value is written (a number in a TEXT column becomes its text, as SQLite reads it back)
const pgTypes = new Map();
for (const r of (await client.query('SELECT table_name, column_name, data_type, is_generated FROM information_schema.columns WHERE table_schema = $1', [schema])).rows) {
  if (!pgTypes.has(r.table_name)) pgTypes.set(r.table_name, new Map());
  pgTypes.get(r.table_name).set(r.column_name, { type: r.data_type, generated: r.is_generated === 'ALWAYS' });
}
const numericType = (t) => ['bigint', 'integer', 'smallint', 'double precision', 'numeric', 'real'].includes(t);

// ---- 2. copy
const tables = translated.tables;
await time('copy', async () => {
  await client.query('SET session_replication_role = replica');
  for (const t of tables) {
    const types = pgTypes.get(t);
    if (!types) { report.problems.push({ step: 'copy', object: t, problem: 'no such table in PostgreSQL' }); continue; }
    const cols = [...types.entries()].filter(([, c]) => !c.generated).map(([n]) => n);
    const started = performance.now();
    const sel = src.prepare(`SELECT ${cols.map((c) => `"${c}"`).join(', ')} FROM "${t}"`);
    sel.setReadBigInts(true);
    const per = Math.max(1, Math.min(1000, Math.floor(60000 / cols.length)));
    let batch = []; let rows = 0; let sum = 0n; let failed = null;
    const flush = async () => {
      if (!batch.length) return;
      const params = []; const tuples = [];
      for (const r of batch) { tuples.push(`(${cols.map((c) => { params.push(toPg(r[c], types.get(c).type)); return `$${params.length}`; }).join(', ')})`); }
      try { await client.query('SAVEPOINT b'); await client.query(`INSERT INTO "${t}" (${cols.map((c) => `"${c}"`).join(', ')}) VALUES ${tuples.join(', ')}`, params); await client.query('RELEASE b'); }
      catch (e) { await client.query('ROLLBACK TO b'); failed ??= e.message; }
      batch = [];
    };
    await client.query('BEGIN');
    for (const r of sel.iterate()) {
      rows += 1; sum = (sum + rowHash(cols.map((c) => normal(r[c], types.get(c).type)))) % MOD;
      batch.push(r);
      if (batch.length >= per) await flush();
    }
    await flush();
    await client.query('COMMIT');
    report.tables.push({ table: t, rows, sourceChecksum: sum.toString(16), copyMs: Math.round(performance.now() - started) });
    if (failed) report.problems.push({ step: 'copy', object: t, problem: failed });
  }
  await client.query('SET session_replication_role = origin');
});
function toPg(v, type) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'bigint') return v.toString();
  if (v instanceof Uint8Array) return type === 'bytea' ? Buffer.from(v) : Buffer.from(v).toString('utf8');
  return v;
}
/** The value as PostgreSQL will hand it back for that column type, for the source-side checksum. */
function normal(v, type) {
  if (v === null || v === undefined) return null;
  if (numericType(type)) return typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v;
  if (type === 'bytea') return v;
  if (typeof v === 'bigint' || typeof v === 'number') return String(v);
  if (v instanceof Uint8Array) return Buffer.from(v).toString('utf8');
  return v;
}

// ---- 3. sequences
await time('sequences', async () => {
  const ids = (await client.query("SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = $1 AND is_identity = 'YES'", [schema])).rows;
  for (const { table_name: t, column_name: c } of ids) await client.query(`SELECT setval(pg_get_serial_sequence('${schema}."${t}"', '${c}'), COALESCE((SELECT MAX("${c}") FROM "${t}"), 0) + 1, false)`);
});

// ---- 4. verify
await time('verify', async () => {
  for (const row of report.tables) {
    const types = pgTypes.get(row.table);
    const cols = [...types.entries()].filter(([, c]) => !c.generated).map(([n]) => n);
    const r = await client.query(`SELECT ${cols.map((c) => `"${c}"`).join(', ')} FROM "${row.table}"`);
    let sum = 0n;
    const back = (c, v) => {
      if (v === null) return null;
      const t = types.get(c).type;
      if (t === 'bigint') return BigInt(v);
      if (t === 'numeric') return Number(v);
      return v;
    };
    for (const x of r.rows) sum = (sum + rowHash(cols.map((c) => back(c, x[c])))) % MOD;
    row.targetRows = r.rowCount; row.targetChecksum = sum.toString(16);
    row.match = row.targetRows === row.rows && row.targetChecksum === row.sourceChecksum;
    if (!row.match) report.problems.push({ step: 'verify', object: row.table, problem: `rows ${row.rows} -> ${row.targetRows}, checksum ${row.sourceChecksum} -> ${row.targetChecksum}` });
  }
  const fks = (await client.query(`SELECT c.conname, c.conrelid::regclass::text AS child, c.confrelid::regclass::text AS parent,
      (SELECT array_agg(a.attname::text ORDER BY k.n) FROM unnest(c.conkey) WITH ORDINALITY k(attnum, n) JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum) AS cols,
      (SELECT array_agg(a.attname::text ORDER BY k.n) FROM unnest(c.confkey) WITH ORDINALITY k(attnum, n) JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.attnum) AS pcols
    FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace WHERE c.contype = 'f' AND n.nspname = $1`, [schema])).rows;
  report.foreignKeys = { checked: fks.length, orphaned: [] };
  for (const f of fks) {
    const on = f.cols.map((c, i) => `p."${f.pcols[i]}" = c."${c}"`).join(' AND ');
    const n = Number((await client.query(`SELECT COUNT(*) AS n FROM ${f.child} c WHERE ${f.cols.map((c) => `c."${c}" IS NOT NULL`).join(' AND ')} AND NOT EXISTS (SELECT 1 FROM ${f.parent} p WHERE ${on})`)).rows[0].n);
    if (n) report.foreignKeys.orphaned.push({ constraint: f.conname, child: f.child, rows: n });
  }
});
await client.end();

const total = report.tables.reduce((a, t) => a + t.rows, 0);
report.summary = {
  tables: report.tables.length, rows: total, matched: report.tables.filter((t) => t.match).length,
  orphanedForeignKeys: report.foreignKeys.orphaned.length, problems: report.problems.length,
  msTotal: Object.values(report.steps).reduce((a, b) => a + b, 0), rowsPerSecond: Math.round(total / ((report.steps.copy || 1) / 1000)),
};
report.finishedAt = new Date().toISOString();
mkdirSync(dirname(reportPath), { recursive: true });
writeFileSync(reportPath, `${JSON.stringify(report, null, 1)}\n`);
console.log(JSON.stringify({ steps: report.steps, ...report.summary }));
for (const p of report.problems.slice(0, 30)) console.log(`  ${p.step} ${p.object}: ${String(p.problem).slice(0, 200)}`);
for (const o of report.foreignKeys.orphaned.slice(0, 20)) console.log(`  orphan ${o.constraint} (${o.child}): ${o.rows}`);
process.exit(report.problems.length || report.foreignKeys.orphaned.length ? 1 : 0);
