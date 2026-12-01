#!/usr/bin/env node
// node scripts/pg_backup.mjs --url postgres://… --schema erp --out <dir> [--offsite <dir>] [--drill]
//        [--pg-dump-cmd "pg_dump --dbname=…"] [--pg-restore-cmd "pg_restore"] [--restore-url postgres://…/postgres]
// PACK-55, D-921: a PostgreSQL backup with the manifest idea of the SQLite backups (29.06, PACK-49).
//  1. manifest  per table of the schema: row count and checksum (scripts/lib/pg_copy.mjs), taken with writes stopped or quiet
//  2. dump      pg_dump --format=custom of the schema; its SHA-256 goes into the manifest
//  3. off-site  (--offsite, with BACKUP_KEY set) the dump encrypted with the same function as the SQLite copies, beside its manifest
//  4. drill     (--drill) a new database, the extensions, pg_restore of the dump (the off-site copy decrypted first when there is one),
//               and every table compared with the manifest; the drill database is dropped afterwards
// pg_dump must not be older than the server. When it is (a client 16 against a server 17), pass the server's own tools, for example
// --pg-dump-cmd "docker exec -i erp-pg pg_dump -U postgres -d erp" --pg-restore-cmd "docker exec -i erp-pg pg_restore -U postgres".
import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { decryptFile, encryptFile } from '../src/server/platform/backup/index.js';
import { pgChecksum, pgColumns } from './lib/pg_copy.mjs';

const args = process.argv.slice(2);
const opt = (n, d = null) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const url = opt('url') ?? process.env.PG_URL;
const schema = opt('schema', 'erp');
const outDir = resolve(opt('out', 'data/pg-backups'));
const offsite = opt('offsite');
const key = process.env.BACKUP_KEY ?? null;
if (!url || !/^[a-z_][a-z0-9_]*$/.test(schema)) { console.error('Usage: node scripts/pg_backup.mjs --url postgres://… --schema erp --out <dir> [--offsite <dir>] [--drill]'); process.exit(2); }
if (offsite && (!key || key.length < 32)) { console.error('--offsite needs BACKUP_KEY (at least 32 characters), as the SQLite off-site copies do.'); process.exit(2); }
const words = (s) => s.match(/(?:[^\s"]+|"[^"]*")+/g).map((w) => w.replace(/^"|"$/g, ''));
const dumpCmd = words(opt('pg-dump-cmd', `pg_dump --dbname=${url}`));
const restoreCmd = words(opt('pg-restore-cmd', 'pg_restore'));
const sha = (f) => new Promise((ok, no) => { const h = createHash('sha256'); createReadStream(f).on('data', (d) => h.update(d)).on('end', () => ok(h.digest('hex'))).on('error', no); });
const run = (cmd, extra, { stdin = null, stdout = null } = {}) => /** @type {Promise<void>} */ (new Promise((ok, no) => {
  const p = spawn(cmd[0], [...cmd.slice(1), ...extra], { stdio: [stdin ? 'pipe' : 'ignore', stdout ? 'pipe' : 'ignore', 'pipe'] });
  let err = '';
  p.stderr.on('data', (d) => { err += d; });
  const waits = [];
  if (stdout) waits.push(pipeline(p.stdout, createWriteStream(stdout)));
  if (stdin) waits.push(pipeline(createReadStream(stdin), p.stdin));
  p.on('close', async (code) => { await Promise.all(waits).catch(() => {}); return code === 0 ? ok() : no(new Error(`${cmd[0]} exited ${code}: ${err.trim().slice(0, 400)}`)); });
}));

const pg = (await import('pg')).default;
const asText = { getTypeParser: (oid, f) => (oid === 20 ? (v) => v : pg.types.getTypeParser(oid, f)) };
const connect = async (u, sp) => { const c = new pg.Client({ connectionString: u, types: asText, ...(sp ? { options: `-c search_path=${sp},public` } : {}) }); await c.connect(); return c; };
const steps = {};
const timed = async (n, fn) => { const t = performance.now(); const v = await fn(); steps[n] = Math.round(performance.now() - t); return v; };

mkdirSync(outDir, { recursive: true });
const name = `pg-${schema}-${new Date().toISOString().replace(/\D/g, '').slice(0, 17)}`;
const dump = join(outDir, `${name}.dump`);
const manifest = { kind: 'postgres', schema, name, createdAt: new Date().toISOString(), tables: {} };

// 1. manifest
const src = await connect(url, schema);
const types = await pgColumns(src, schema);
await timed('manifest', async () => { for (const [t, cols] of types) manifest.tables[t] = await pgChecksum(src, t, cols); });
manifest.serverVersion = (await src.query('SHOW server_version')).rows[0].server_version;
await src.end();

// 2. dump
await timed('dump', () => run(dumpCmd, ['--format=custom', `--schema=${schema}`, '--no-owner'], { stdout: dump }));
manifest.file = { name: `${name}.dump`, sha256: await sha(dump) };
writeFileSync(join(outDir, `${name}.manifest.json`), `${JSON.stringify(manifest, null, 1)}\n`);

// 3. off-site
let restoreFrom = dump;
if (offsite) {
  await timed('offsite', async () => {
    mkdirSync(offsite, { recursive: true });
    const enc = join(offsite, `${name}.dump.enc`);
    encryptFile(dump, enc, key);
    manifest.offsite = { name: `${name}.dump.enc`, sha256: await sha(enc) };
    writeFileSync(join(offsite, `${name}.manifest.json`), `${JSON.stringify(manifest, null, 1)}\n`);
    const plain = join(outDir, `${name}.from-offsite.dump`);
    decryptFile(enc, plain, key);
    if ((await sha(plain)) !== manifest.file.sha256) throw new Error('the off-site copy does not decrypt to the dump');
    restoreFrom = plain;
  });
}

// 4. drill
let drill = null;
if (args.includes('--drill')) {
  const dbName = `erp_restore_drill_${randomBytes(3).toString('hex')}`;
  const adminUrl = opt('restore-url', url);
  const admin = await connect(adminUrl);
  try {
    await timed('drill', async () => {
      await admin.query(`CREATE DATABASE ${dbName}`);
      const drillUrl = new URL(adminUrl); drillUrl.pathname = `/${dbName}`;
      const d = await connect(drillUrl.toString());
      await d.query('CREATE EXTENSION IF NOT EXISTS citext WITH SCHEMA public; CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public');
      await d.end();
      const target = restoreCmd[0] === 'docker' ? ['-d', dbName] : [`--dbname=${drillUrl}`];
      await run(restoreCmd, ['--no-owner', '--exit-on-error', ...target], { stdin: restoreFrom });
      const r = await connect(drillUrl.toString(), schema);
      const bad = [];
      for (const [t, cols] of types) {
        const c = await pgChecksum(r, t, cols);
        if (c.rows !== manifest.tables[t].rows || c.checksum !== manifest.tables[t].checksum) bad.push(`${t}: ${manifest.tables[t].rows} -> ${c.rows}`);
      }
      await r.end();
      drill = { database: dbName, tables: types.size, mismatched: bad, ok: bad.length === 0 };
    });
  } finally {
    await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`).catch(() => {});
    await admin.end();
    if (restoreFrom !== dump) rmSync(restoreFrom, { force: true });
  }
}

const rows = Object.values(manifest.tables).reduce((a, t) => a + t.rows, 0);
console.log(JSON.stringify({ name, tables: Object.keys(manifest.tables).length, rows, steps, offsite: Boolean(offsite), drill }));
process.exit(drill && !drill.ok ? 1 : 0);
