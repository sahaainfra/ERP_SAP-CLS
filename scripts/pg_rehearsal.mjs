#!/usr/bin/env node
// node scripts/pg_rehearsal.mjs --source data/e2e.sqlite --to postgres://… [--schema rehearsal] [--rls] [--label 'what the source is'] [--log docs/erp/dr/PG_REHEARSAL_LOG.md] [--no-log]
// PACK-55: the SQLite -> PostgreSQL cut-over, rehearsed end to end on copies and timed (runbook docs/erp/runbooks/postgres-cutover.md).
//  1. freeze    a consistent copy of the source (VACUUM INTO, what the cut-over takes after writes stop); its SHA-256 is recorded
//  2. migrate   scripts/pg_migrate_data.mjs into a schema of its own: schema, copy, sequences, per-table counts and checksums, foreign keys
//  3. smoke     on PostgreSQL, through the async data layer: the audit hash chain re-verified row by row (it hashes every audited value,
//               so a changed text, number or time breaks it), the holiday service read for every company, the outbox readable
//  4. rls       (--rls) row-level security by company applied to the copy and checked: a non-owner role with a company set sees no
//               row of another company in any table
//  5. rollback  the frozen copy is unchanged (same SHA-256): going back before writes is pointing the application at it again
//  6. reverse   (D-921) a holiday calendar written on PostgreSQL as after the switch, then the schema copied back to a new SQLite database
//               (scripts/pg_to_sqlite.mjs): every table equal, the new rows present, the audit chain verified by the SQLite verifier
// Downtime = freeze + migrate + smoke (the application restart is added from the DR drill; the application cannot start on PostgreSQL
// yet, ADR-809). Writes reports/pg-rehearsal.json and appends a row to the log.
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { cpus, platform, arch } from 'node:os';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { postgresDriver, postgresPool } from '../src/server/platform/db/async.js';
import { GENESIS, hashOf, verifyChain } from '../src/server/platform/audit/chain.js';
import { createHolidayService } from '../src/server/modules/core/holidays/service.js';
import { rlsStatements } from './lib/pg_rls.mjs';

const args = process.argv.slice(2);
const opt = (n, d = null) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const source = resolve(opt('source', 'data/e2e.sqlite'));
const url = opt('to') ?? process.env.PG_URL;
const schema = opt('schema', 'rehearsal');
const logPath = opt('log', 'docs/erp/dr/PG_REHEARSAL_LOG.md');
const work = resolve('.deploy-rehearsal/pg');
if (!url) { console.error('Usage: node scripts/pg_rehearsal.mjs --source <sqlite> --to postgres://… [--schema rehearsal] [--rls]'); process.exit(2); }
mkdirSync(work, { recursive: true });
const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
const r = { source, schema, startedAt: new Date().toISOString(), steps: {}, checks: {} };
const timed = async (name, fn) => { const t = performance.now(); const v = await fn(); r.steps[name] = Math.round(performance.now() - t); return v; };

// 0. prepare (before the downtime): the empty schema, from the source's schema (a migration-freeze precedes the cut-over, so it is final)
const run = (extra, report) => spawnSync(process.execPath, ['scripts/pg_migrate_data.mjs', '--from', source, '--to', url, '--schema', schema, ...extra, '--report', report], { encoding: 'utf8' });
await timed('prepare', () => {
  const p = run(['--replace', '--schema-only'], resolve(work, 'schema.json'));
  if (p.status !== 0) { process.stderr.write(p.stderr); throw new Error('the schema could not be created'); }
});

// 1. freeze
const frozen = resolve(work, 'frozen.sqlite');
if (existsSync(frozen)) rmSync(frozen);
await timed('freeze', () => { const db = new DatabaseSync(source, { readOnly: true }); db.exec(`VACUUM INTO '${frozen.replace(/'/g, "''")}'`); db.close(); });
r.sizeMb = +(statSync(frozen).size / 1048576).toFixed(1);
r.frozenSha = sha(frozen);

// 2. migrate
const migReport = resolve(work, 'migration.json');
await timed('migrate', () => {
  const p = spawnSync(process.execPath, ['scripts/pg_migrate_data.mjs', '--from', frozen, '--to', url, '--schema', schema, '--data-only', '--report', migReport], { encoding: 'utf8' });
  process.stdout.write(p.stdout);
  if (p.status !== 0) { process.stderr.write(p.stderr); r.checks.migrate = 'FAILED'; } else r.checks.migrate = 'ok';
});
const mig = JSON.parse(readFileSync(migReport, 'utf8'));
r.migration = { ...mig.summary, steps: mig.steps };

// 3. smoke
const adb = postgresDriver(await postgresPool(url, { schema, max: 4 }));
await timed('smoke', async () => {
  let prev = GENESIS; let n = 0; let broken = null;
  for (const link of await adb.many('SELECT * FROM core_audit_chain ORDER BY seq')) {
    const row = await adb.one('SELECT * FROM core_audit_log WHERE id = ?', [link.audit_id]);
    if (link.prev_hash !== prev || !row || hashOf(prev, row, link) !== link.hash) { broken = link.seq; break; }
    prev = link.hash; n += 1;
  }
  r.checks.auditChain = broken ? `BROKEN at ${broken}` : `ok (${n} entries)`;
  const svc = createHolidayService({ db: null, adb });
  const companies = await adb.many('SELECT id FROM org_companies ORDER BY id');
  let calendars = 0;
  for (const c of companies) calendars += (await svc.listCalendars({ user: 'rehearsal', roles: [], companyId: c.id, grants: { perms: [] } })).length;
  r.checks.holidays = `ok (${companies.length} companies, ${calendars} calendars read)`;
  r.checks.outbox = `ok (${(await adb.one('SELECT COUNT(*) AS n FROM core_outbox')).n} events)`;
});

// 4. row-level security (optional)
if (args.includes('--rls')) {
  await timed('rls', async () => {
    const { tables, statements } = await rlsStatements(adb, schema);
    await adb.query("DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'erp_app') THEN CREATE ROLE erp_app NOLOGIN; END IF; END $$");
    await adb.query(`GRANT USAGE ON SCHEMA ${schema} TO erp_app`);
    await adb.query(`GRANT SELECT ON ALL TABLES IN SCHEMA ${schema} TO erp_app`);
    await adb.tx(async (t) => { for (const s of statements) await t.query(s); });
    const companies = (await adb.many('SELECT id FROM org_companies ORDER BY id')).map((c) => c.id);
    let leaks = 0; let seen = 0; let shared = 0; let hidden = 0;
    // the control: as the owner (no policy applies) the same question does find other companies' rows, so a 0 below means something
    for (const c of companies) for (const tb of tables) hidden += (await adb.one(`SELECT COUNT(*) AS n FROM "${tb}" WHERE company_id IS DISTINCT FROM ${Number(c)} AND company_id IS NOT NULL`)).n;
    for (const c of companies) {
      await adb.tx(async (t) => {
        await t.query('SET LOCAL ROLE erp_app');
        await t.query(`SELECT set_config('erp.company_id', '${Number(c)}', true)`);
        for (const tb of tables) {
          const x = await t.one(`SELECT COUNT(*) FILTER (WHERE company_id IS DISTINCT FROM ${Number(c)} AND company_id IS NOT NULL) AS other, COUNT(*) AS n FROM "${tb}"`);
          leaks += x.other; seen += x.n;
        }
      });
    }
    await adb.tx(async (t) => {
      await t.query('SET LOCAL ROLE erp_app');
      for (const tb of tables) shared += (await t.one(`SELECT COUNT(*) FILTER (WHERE company_id IS NOT NULL) AS n FROM "${tb}"`)).n;
    });
    const verdict = hidden === 0 ? 'NO CONTROL (no rows of another company to hide)' : leaks === 0 && shared === 0 ? 'ok' : 'LEAK';
    r.checks.rls = `${verdict} (${tables.length} tables, ${companies.length} companies; as the owner ${hidden} rows belong to another company than the one asked for; as erp_app: ${leaks} seen, and ${shared} company rows seen with no company set)`;
    r.rls = { tables: tables.length, companies: companies.length, rowsSeen: seen, hiddenByPolicy: hidden };
  });
}
await adb.close();

// 6. rollback after writes (D-921): changes made on PostgreSQL after the switch, copied back into a new SQLite database and checked there
await timed('reverse', async () => {
  const w = postgresDriver(await postgresPool(url, { schema, max: 2 }));
  const company = (await w.one('SELECT MIN(id) AS id FROM org_companies')).id;
  const svc = createHolidayService({ db: null, adb: w });
  const actor = { user: 'rehearsal.after-switch', roles: [], companyId: company, grants: { perms: ['core.holiday.configure'] } };
  const cal = await svc.createCalendar(actor, { code: `RB-${Date.now().toString(36).toUpperCase()}`, name: 'Written on PostgreSQL after the switch' }, 'rehearsal');
  await svc.addHoliday(actor, cal.id, { date: '2027-01-26', name: 'Republic Day', type: 'national' }, 'rehearsal');
  await w.close();
  const back = resolve(work, 'rolled-back.sqlite');
  for (const f of [back, `${back}-wal`, `${back}-shm`]) if (existsSync(f)) rmSync(f);
  const p = spawnSync(process.execPath, ['scripts/pg_to_sqlite.mjs', '--from', url, '--schema', schema, '--template', frozen, '--out', back, '--report', resolve(work, 'reverse.json')], { encoding: 'utf8' });
  process.stdout.write(p.stdout);
  const rev = JSON.parse(readFileSync(resolve(work, 'reverse.json'), 'utf8')).summary;
  const sq = new DatabaseSync(back, { readOnly: true });
  const found = sq.prepare('SELECT COUNT(*) AS n FROM core_holidays WHERE calendar_id = ?').get(cal.id).n;
  const chain = verifyChain(sq);
  sq.close();
  // the chain must verify as well as it did in the source: a source with rows written outside the audit service (the synthetic volume
  // rows of a large rehearsal) fails the same way before and after, and that is not the copy's doing
  const fz = new DatabaseSync(frozen, { readOnly: true });
  const before = verifyChain(fz);
  fz.close();
  const chainOk = chain.ok || (!before.ok && chain.problem === before.problem);
  r.reverse = rev;
  r.checks.reverse = p.status === 0 && found === 1 && chainOk
    ? `ok (${rev.matched}/${rev.tables} tables back in SQLite with equal counts and checksums; the rows written on PostgreSQL are there; audit chain ${chain.ok ? `verifies in SQLite: ${chain.checked} entries` : `as in the source (${before.problem})`})`
    : `FAILED (exit ${p.status}, rows found ${found}, chain ${chain.ok ? 'ok' : chain.problem})`;
});

// 5. rollback: the frozen copy is the way back
r.checks.rollback = sha(frozen) === r.frozenSha ? 'ok (frozen SQLite copy unchanged: pointing the application back at it is the rollback)' : 'FAILED (frozen copy changed)';

r.downtimeMs = (r.steps.freeze ?? 0) + (r.steps.migrate ?? 0) + (r.steps.smoke ?? 0);
r.ok = Object.values(r.checks).every((v) => String(v).startsWith('ok')) && r.migration.matched === r.migration.tables && r.migration.orphanedForeignKeys === 0;
r.finishedAt = new Date().toISOString();
mkdirSync('reports', { recursive: true });
writeFileSync('reports/pg-rehearsal.json', `${JSON.stringify(r, null, 1)}\n`);
let code = 'unknown';
try {
  code = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  if (execFileSync('git', ['status', '--porcelain', '--untracked-files=no', '--', '.', `:!${logPath}`], { encoding: 'utf8' }).trim()) code += ' + uncommitted changes';
} catch { /* not a checkout */ }
const versionDb = postgresDriver(await postgresPool(url, { max: 1 }));
const pgVersion = (await versionDb.one('SHOW server_version')).server_version;
await versionDb.close();
if (logPath && !args.includes('--no-log')) {
  if (!existsSync(logPath)) {
    mkdirSync(dirname(logPath), { recursive: true });
    writeFileSync(logPath, '# PostgreSQL cut-over rehearsal log (PACK-55)\n\nOne row per run of `scripts/pg_rehearsal.mjs`; the full report of the latest is `reports/pg-rehearsal.json`. Runbook: `docs/erp/runbooks/postgres-cutover.md`.\n\n| Date (UTC) | Host | Code | PostgreSQL | Source | DB MB | Rows | Tables matched | FK orphans | Prepare (before) | Freeze | Migrate | Smoke | Downtime | RLS | Way back after writes | Result |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|\n');
  }
  const s = (ms) => `${(ms / 1000).toFixed(1)} s`;
  appendFileSync(logPath, `| ${r.startedAt.slice(0, 16).replace('T', ' ')} | ${platform()} ${arch()}, ${cpus().length} CPUs, Node ${process.version} | ${code} | ${pgVersion} | ${opt('label', 'copy of ' + source.replace(`${process.cwd()}/`, ''))} | ${r.sizeMb} | ${r.migration.rows.toLocaleString('en-IN')} | ${r.migration.matched}/${r.migration.tables} | ${r.migration.orphanedForeignKeys} | ${s(r.steps.prepare)} | ${s(r.steps.freeze)} | ${s(r.steps.migrate)} | ${s(r.steps.smoke)} | **${s(r.downtimeMs)}** | ${r.checks.rls ? (r.checks.rls.startsWith('ok') ? 'no leak' : 'LEAK') : 'not run'} | ${r.checks.reverse?.startsWith('ok') ? `ok, ${s(r.steps.reverse)}` : 'FAILED'} | ${r.ok ? 'PASS' : 'FAIL'} |\n`);
}
console.log(JSON.stringify({ ok: r.ok, sizeMb: r.sizeMb, steps: r.steps, downtimeMs: r.downtimeMs, checks: r.checks }, null, 1));
process.exit(r.ok ? 0 : 1);
