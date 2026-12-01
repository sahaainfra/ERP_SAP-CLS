#!/usr/bin/env node
// node scripts/rollback_drill.mjs [--db data/e2e.sqlite] [--since <git ref> | --steps <n>] [--out reports/rollback-drill.json]
// PACK-50 (30.08): rollback of the repository's real migrations on a populated database (a copy; the source is only read).
//  1. the migrations added since --since (default: the merge base with origin/main) are reverted with their down scripts, timed;
//  2. the schema must equal a fresh database migrated only to the release before, and every table those migrations do not name keeps its
//     rows and checksum;
//  3. the migrations are applied again: the schema equals the one we started from, and the untouched tables are still identical.
// Exit 1 on any difference. The deploy rehearsal (scripts/rehearse.mjs) proves the mechanism with a synthetic migration; this proves the
// down scripts of the release itself.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync, existsSync, readdirSync, copyFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listMigrations, migrateDown, migrateUp } from '../src/server/platform/db/index.js';
import { databaseChecksums } from '../src/server/platform/backup/index.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

const all = listMigrations();
let steps = opt('steps', null) == null ? null : Number(opt('steps'));
let since = null;
if (steps == null) {
  since = opt('since', null) ?? (() => { try { return git('merge-base', 'HEAD', 'origin/main'); } catch { return null; } })();
  if (!since) { console.error('No --since or --steps, and no origin/main to compare with.'); process.exit(2); }
  const before = new Set(git('ls-tree', '--name-only', since, 'migrations/').split('\n').map((f) => f.replace(/^migrations\//, '').replace(/\.(up|down)\.sql$/, '')));
  steps = all.filter((m) => !before.has(m.id)).length;
}
const reverting = all.slice(all.length - steps).map((m) => m.id);
const source = resolve(root, opt('db', 'data/e2e.sqlite'));
if (!existsSync(source)) { console.error(`No populated database at ${source}.`); process.exit(2); }
const work = mkdtempSync(join(tmpdir(), 'rollback-drill-'));
const file = join(work, 'db.sqlite');
const schemaOf = (db) => db.prepare("SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name").all().map((r) => `${r.type} ${r.name} ${r.sql ?? ''}`.replace(/"([a-z0-9_]+)"/g, '$1').replace(/\s+/g, ' ')); // quotes around a name are kept by SQLite as written, not a difference
const named = new Set(reverting.flatMap((id) => ['up', 'down'].map((d) => readFileSync(join(root, 'migrations', `${id}.${d}.sql`), 'utf8'))).join('\n').match(/[a-z][a-z0-9_]+/g) ?? []);
const problems = []; const timings = {};
try {
  { const s = new DatabaseSync(source, { readOnly: true }); s.exec(`VACUUM INTO '${file.replaceAll("'", "''")}'`); s.close(); }
  const db = new DatabaseSync(file); db.exec('PRAGMA foreign_keys = ON');
  let t = Date.now(); migrateUp(db); timings.catchUpMs = Date.now() - t; // the copy may be behind the code
  const start = databaseChecksums(db); const startSchema = schemaOf(db);
  const untouched = Object.keys(start.tables).filter((n) => !named.has(n) && !n.startsWith('core_schema_migrations') && n !== 'core_outbox' && n !== 'core_audit_log');
  t = Date.now(); const reverted = migrateDown(db, steps); timings.downMs = Date.now() - t;
  if (reverted.join() !== [...reverting].reverse().join()) problems.push(`reverted ${reverted.join(', ')}, expected ${[...reverting].reverse().join(', ')}`);
  // the release before, built fresh from its migrations
  const prevDir = join(work, 'migrations-prev'); mkdirSync(prevDir);
  for (const f of readdirSync(join(root, 'migrations'))) if (!reverting.some((id) => f.startsWith(`${id}.`))) copyFileSync(join(root, 'migrations', f), join(prevDir, f));
  const fresh = new DatabaseSync(':memory:'); migrateUp(fresh, prevDir);
  const a = new Set(schemaOf(db)); const b = new Set(schemaOf(fresh));
  for (const x of b) if (!a.has(x)) problems.push(`after rollback, missing: ${x.slice(0, 160)}`);
  for (const x of a) if (!b.has(x)) problems.push(`after rollback, extra: ${x.slice(0, 160)}`);
  const down = databaseChecksums(db);
  for (const n of untouched) if (down.tables[n]?.sha256 !== start.tables[n].sha256) problems.push(`rollback changed the data of ${n}`);
  t = Date.now(); const again = migrateUp(db); timings.upAgainMs = Date.now() - t;
  if (again.length !== steps) problems.push(`re-applied ${again.length} of ${steps}`);
  const end = databaseChecksums(db);
  if (schemaOf(db).join('\n') !== startSchema.join('\n')) problems.push('the schema after re-applying differs from the start');
  for (const n of untouched) if (end.tables[n]?.sha256 !== start.tables[n].sha256) problems.push(`re-applying changed the data of ${n}`);
  const integrity = db.prepare('PRAGMA integrity_check').get().integrity_check; if (integrity !== 'ok') problems.push(`integrity: ${integrity}`);
  const fk = db.prepare('PRAGMA foreign_key_check').all(); if (fk.length) problems.push(`${fk.length} foreign key problem(s)`);
  db.close();
  const report = { at: new Date().toISOString(), source: opt('db', 'data/e2e.sqlite'), since, migrations: reverting, untouchedTables: untouched.length, rows: Object.values(start.tables).reduce((s, x) => s + x.rows, 0), timings, ok: problems.length === 0, problems };
  const out = resolve(root, opt('out', 'reports/rollback-drill.json')); mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, `${JSON.stringify(report, null, 1)}\n`);
  console.log(`Rollback drill: ${steps} migration(s) reverted in ${timings.downMs} ms and re-applied in ${timings.upAgainMs} ms on a copy with ${report.rows} rows; ${untouched.length} untouched tables identical; ${problems.length} problem(s).`);
  for (const p of problems.slice(0, 30)) console.log(`  ${p}`);
} finally { rmSync(work, { recursive: true, force: true }); }
process.exit(problems.length ? 1 : 0);
