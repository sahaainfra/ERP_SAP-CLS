#!/usr/bin/env node
// node scripts/dr_clean_restore.mjs [--source data/e2e.sqlite] [--pad-mb 0] [--snapshot-every 60] [--run-for 240] [--repo <git url or path>]
//   [--ref HEAD] [--link-modules] [--keep] [--log docs/erp/dr/DRILL_LOG.md]
// PACK-49 (29.06): disaster-recovery drill on a clean checkout, from the off-site copy only.
//  1. "Production": a copy of a populated database runs in the real application with Backup & DR on; the real jobs take a FULL backup and
//     then a SNAPSHOT every --snapshot-every seconds (production: every 15 minutes), each encrypted to the off-site folder with its manifest.
//     A second connection writes a numbered mark every 200 ms, the stand-in for people working.
//  2. Disaster after --run-for seconds: the application is killed and the whole production folder (database, local backups, files) deleted.
//  3. "Clean machine": a fresh `git clone` of the code at --ref, `npm ci`, the client build; then the newest off-site copy is chosen by its
//     manifest, its encrypted and plain hashes checked, decrypted with the key (the only secret carried over), the tables compared with the
//     manifest, and the application started on it until /health/ready answers.
//  RTO = disaster to ready; RPO = disaster minus the moment the restored copy is consistent to; the marks written after it are the loss.
//  Writes reports/dr-drill.json and appends a row to the drill log. Everything happens under .deploy-rehearsal/dr (ignored by git).
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareWithManifest, decryptFile, sha256File } from '../src/server/platform/backup/index.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const W = join(root, '.deploy-rehearsal', 'dr');
const PROD = join(W, 'prod'); const OFF = join(W, 'offhost'); const CLEAN = join(W, 'clean');
const KEY = randomBytes(36).toString('base64url'); // the one secret the clean machine is given
const HEALTH = randomBytes(18).toString('base64url'); // the monitoring token, so readiness itself is checked
const snapEvery = Number(opt('snapshot-every', 60)); const runFor = Number(opt('run-for', 240)); const padMb = Number(opt('pad-mb', 0));
const node = process.execPath;
const t = () => Date.now(); const iso = (ms) => new Date(ms).toISOString();
const steps = []; const step = (name, ms, extra = {}) => { steps.push({ name, seconds: Math.round(ms) / 1000, ...extra }); console.log(`  ${name}: ${(ms / 1000).toFixed(1)} s${extra.detail ? ` (${extra.detail})` : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const H = { 'x-erp-user': 'dr-drill', 'x-erp-roles': 'SYSADM,ITADM', 'x-erp-company': '1', 'content-type': 'application/json' };

async function startApp(cwd, dbPath, port, env = {}) {
  const p = spawn(node, ['src/server/index.js'], { cwd, env: { ...process.env, NODE_ENV: 'test', AUTH_MODE: 'dev-headers', PORT: String(port), DATABASE_PATH: dbPath, BACKUP_KEY: KEY, HEALTH_TOKEN: HEALTH, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
  const until = t() + 120_000;
  while (t() < until) {
    if (p.exitCode != null) throw new Error(`The application stopped: ${out.slice(-800)}`);
    try { const r = await fetch(`http://127.0.0.1:${port}/health/ready`, { headers: { 'x-health-token': HEALTH } }); if (r.status === 200) return { p, ready: await r.json().catch(() => ({})), log: () => out }; } catch { /* not up yet */ }
    await sleep(250);
  }
  p.kill('SIGKILL'); throw new Error(`Not ready in 120 s: ${out.slice(-800)}`);
}

async function main() {
  rmSync(W, { recursive: true, force: true }); mkdirSync(join(PROD, 'data'), { recursive: true }); mkdirSync(OFF, { recursive: true });
  const source = resolve(root, opt('source', 'data/e2e.sqlite'));
  if (!existsSync(source)) throw new Error(`No populated database at ${source}: run the E2E suite or pass --source.`);
  const prodDb = join(PROD, 'data', 'erp.sqlite');
  console.log('1. Production');
  { const s = new DatabaseSync(source, { readOnly: true }); s.exec(`VACUUM INTO '${prodDb.replaceAll("'", "''")}'`); s.close(); }
  const prep = new DatabaseSync(prodDb);
  prep.exec('PRAGMA journal_mode = WAL');
  prep.exec('CREATE TABLE IF NOT EXISTS dr_drill_marks (id INTEGER PRIMARY KEY, written_at TEXT NOT NULL, pad BLOB)');
  if (padMb > 0) { const ins = prep.prepare('INSERT INTO dr_drill_marks (id, written_at, pad) VALUES (?, ?, ?)'); prep.exec('BEGIN'); for (let i = 0; i < padMb * 4; i++) ins.run(-1 - i, 'padding', randomBytes(256 * 1024)); prep.exec('COMMIT'); }
  prep.prepare("INSERT OR IGNORE INTO core_feature_flags (key, company_id, description, default_enabled, enabled, created_by, source_type) VALUES ('ff.admin.p2906', 1, 'DR drill', 0, 1, 'dr-drill', 'drill')").run();
  prep.close();
  const dbBytes = statSync(prodDb).size;
  console.log(`  database ${(dbBytes / 1048576).toFixed(1)} MB`);
  const prodApp = await startApp(root, prodDb, 3190, { STORAGE_PATH: join(PROD, 'data'), BACKUP_OFFSITE_DIR: OFF });
  const writer = new DatabaseSync(prodDb); writer.exec('PRAGMA busy_timeout = 5000');
  const mark = writer.prepare('INSERT INTO dr_drill_marks (written_at) VALUES (?) RETURNING id');
  let last = null; const marker = setInterval(() => { try { const at = t(); last = { id: mark.get(iso(at)).id, at }; } catch { /* busy: the next one */ } }, 200);
  const backups = [];
  const take = async (type) => { const s = t(); const r = await fetch('http://127.0.0.1:3190/api/v1/admin/backups', { method: 'POST', headers: { ...H, 'idempotency-key': `dr-${type}-${s}` }, body: JSON.stringify({ type }) }); const j = await r.json(); if (r.status >= 300 || j.data?.status !== 'VERIFIED') throw new Error(`${type} backup failed: ${r.status} ${JSON.stringify(j).slice(0, 300)}`); backups.push({ type, seconds: (t() - s) / 1000, name: j.data.name }); return j.data; };
  await take('FULL'); step('FULL backup (copy, checksums, encrypt off site, file replication)', backups[0].seconds * 1000);
  const startedRun = t();
  while (t() - startedRun < runFor * 1000) { await sleep(Math.min(snapEvery * 1000, runFor * 1000 - (t() - startedRun))); if (t() - startedRun < runFor * 1000) await take('SNAPSHOT'); }
  const snaps = backups.filter((b) => b.type === 'SNAPSHOT').map((b) => b.seconds);
  if (snaps.length) step(`SNAPSHOT backups (${snaps.length}, every ${snapEvery} s), the slowest`, Math.max(...snaps) * 1000, { detail: `mean ${(snaps.reduce((a, b) => a + b, 0) / snaps.length).toFixed(2)} s` });

  console.log('2. Disaster');
  const disaster = t(); clearInterval(marker);
  prodApp.p.kill('SIGKILL'); writer.close();
  const lastWritten = last;
  rmSync(PROD, { recursive: true, force: true }); // the host is gone: database, local backups and files
  console.log(`  at ${iso(disaster)}; last mark written ${lastWritten?.id} at ${lastWritten ? iso(lastWritten.at) : '-'}; production folder deleted, the off-site folder holds ${readdirSync(OFF).filter((f) => f.endsWith('.enc')).length} encrypted copies`);

  console.log('3. Clean machine');
  let s = t();
  const repo = opt('repo', root); const ref = opt('ref', 'HEAD');
  const clone = spawnSync('git', ['clone', '--quiet', '--no-hardlinks', repo, CLEAN], { encoding: 'utf8' }); if (clone.status !== 0) throw new Error(`git clone: ${clone.stderr}`);
  const co = spawnSync('git', ['-C', CLEAN, 'checkout', '--quiet', spawnSync('git', ['-C', root, 'rev-parse', ref], { encoding: 'utf8' }).stdout.trim()], { encoding: 'utf8' }); if (co.status !== 0) throw new Error(`git checkout: ${co.stderr}`);
  const commit = spawnSync('git', ['-C', CLEAN, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
  step('code: git clone and checkout', t() - s, { detail: commit });
  s = t();
  let installNote;
  if (args.includes('--link-modules')) { spawnSync('ln', ['-s', join(root, 'node_modules'), join(CLEAN, 'node_modules')]); installNote = 'node_modules linked from the source checkout (not a clean install)'; }
  else { const npm = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['ci', '--no-audit', '--no-fund', '--prefer-offline'], { cwd: CLEAN, encoding: 'utf8', env: { ...process.env, PATH: `${dirname(node)}:${process.env.PATH}` } }); if (npm.status !== 0) throw new Error(`npm ci: ${npm.stderr.slice(-800)}`); installNote = 'npm ci (from the npm cache where present)'; }
  step('dependencies', t() - s, { detail: installNote });
  s = t();
  const build = spawnSync(node, [join(CLEAN, 'node_modules', 'vite', 'bin', 'vite.js'), 'build'], { cwd: CLEAN, encoding: 'utf8' }); if (build.status !== 0) throw new Error(`build: ${build.stderr.slice(-800)}`);
  step('client build', t() - s);
  s = t();
  const manifests = readdirSync(OFF).filter((f) => f.endsWith('.manifest.json')).map((f) => JSON.parse(readFileSync(join(OFF, f), 'utf8'))).sort((a, b) => b.consistentAt.localeCompare(a.consistentAt));
  if (!manifests.length) throw new Error('No manifest off site: the copies cannot be verified.');
  const m = manifests[0]; const enc = join(OFF, `${m.name}.sqlite.enc`);
  const checks = [];
  checks.push({ check: 'encrypted copy hash', ok: sha256File(enc) === m.encryptedSha256 });
  const restored = join(CLEAN, 'data', 'erp.sqlite'); mkdirSync(dirname(restored), { recursive: true });
  decryptFile(enc, restored, KEY);
  checks.push({ check: 'plain copy hash', ok: sha256File(restored) === m.plainSha256 });
  { const r = new DatabaseSync(restored, { readOnly: true }); try { const p = compareWithManifest(r, m); checks.push({ check: 'integrity, row counts and table checksums', ok: p.length === 0, detail: p.slice(0, 3).join('; ') }); } finally { r.close(); } }
  step('choose, verify and decrypt the newest off-site copy', t() - s, { detail: `${m.type} ${m.name}, ${checks.filter((c) => c.ok).length}/${checks.length} checks` });
  if (!checks.every((c) => c.ok)) throw new Error(`Verification failed: ${JSON.stringify(checks)}`);
  s = t();
  const app = await startApp(CLEAN, restored, 3191, { STORAGE_PATH: join(CLEAN, 'data') });
  const ready = t();
  step('start the application until ready (migrations run on start)', ready - s, { detail: `readiness ${app.ready.status}` });
  const api = await fetch('http://127.0.0.1:3191/api/v1/core/session', { headers: H }); const session = await api.json().catch(() => null);
  app.p.kill('SIGTERM');
  const db = new DatabaseSync(restored, { readOnly: true }); const kept = db.prepare('SELECT MAX(id) AS id, MAX(written_at) AS at FROM dr_drill_marks WHERE id > 0').get(); db.close();

  const report = {
    at: iso(disaster), host: `${process.platform} ${process.arch}, Node ${process.version}`, commit, databaseMB: Math.round(dbBytes / 104857.6) / 10, snapshotEverySeconds: snapEvery, ranSeconds: runFor,
    backups, restoredFrom: { name: m.name, type: m.type, consistentAt: m.consistentAt, migration: m.migration },
    rtoSeconds: Math.round((ready - disaster) / 100) / 10, rpoSeconds: Math.round((disaster - Date.parse(m.consistentAt)) / 100) / 10,
    marks: { lastWritten: lastWritten?.id ?? null, lastRestored: kept.id, lost: (lastWritten?.id ?? 0) - Number(kept.id ?? 0), lastRestoredAt: kept.at },
    apiAfterRestore: { status: api.status, user: session?.data?.user ?? null }, checks, steps, install: installNote,
  };
  mkdirSync(join(root, 'reports'), { recursive: true }); writeFileSync(join(root, 'reports', 'dr-drill.json'), `${JSON.stringify(report, null, 1)}\n`);
  const log = resolve(root, opt('log', 'docs/erp/dr/DRILL_LOG.md'));
  if (!existsSync(log)) writeFileSync(log, '# Disaster-recovery drill log (29.06, PACK-49)\n\nOne row per drill of `scripts/dr_clean_restore.mjs`; the full report of the latest is `reports/dr-drill.json`.\n\n| Date (UTC) | Host | Code | DB MB | Snapshot every | Restored from | RTO | RPO | Marks lost | Checks | Install |\n|---|---|---|---|---|---|---|---|---|---|---|\n');
  appendFileSync(log, `| ${report.at.slice(0, 16).replace('T', ' ')} | ${report.host} | ${commit} | ${report.databaseMB} | ${snapEvery} s | ${m.type} ${m.name} | ${report.rtoSeconds} s | ${report.rpoSeconds} s | ${report.marks.lost} of ${report.marks.lastWritten} | ${checks.filter((c) => c.ok).length}/${checks.length} | ${installNote} |\n`);
  console.log(`RTO ${report.rtoSeconds} s, RPO ${report.rpoSeconds} s, ${report.marks.lost} of ${report.marks.lastWritten} marks lost; API after restore ${api.status} as ${report.apiAfterRestore.user}.`);
  if (!args.includes('--keep')) rmSync(W, { recursive: true, force: true });
}

main().catch((e) => { console.error(`DR drill FAILED: ${e.message}`); process.exit(1); });
