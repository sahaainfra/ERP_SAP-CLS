#!/usr/bin/env node
// PACK-57: copy the stored files from the local folder (STORAGE_PATH/files) into the S3-compatible bucket, with checksums.
// Runbook: docs/erp/runbooks/object-storage.md. Local files are never deleted; the database is only read.
//
//   STORAGE_DRIVER=s3 S3_BUCKET=... S3_ACCESS_KEY_ID=... S3_SECRET_ACCESS_KEY=... node --env-file-if-exists=.env scripts/storage_migrate.mjs [options]
//     --dry-run           list what would be copied, copy nothing
//     --no-verify         do not read every object back from the bucket (faster; not for the final run)
//     --concurrency N     objects in flight (default 4)
//     --manifest FILE     where the per-object manifest goes (default reports/storage-migration-<time>.json)
//     --root DIR          the local folder (default STORAGE_PATH/files, or data/files)
// Exit code 0 when every object is copied or already present and verified, 1 when any failed, 2 for a usage or configuration problem.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { existsSync } from 'node:fs';
import { loadConfig } from '../src/server/platform/config/index.js';
import { createS3Storage } from '../src/server/platform/files/s3.js';
import { migrateLocalToBucket } from '../src/server/platform/files/migrate.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name, fallback = null) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1] : fallback; };

let config;
try {
  config = loadConfig(process.env);
} catch (err) {
  console.error(err.message);
  process.exit(2);
}
if (config.storage.driver !== 's3') {
  console.error('Set STORAGE_DRIVER=s3 and the S3_* settings of the target bucket for this run (the application can stay on local until the switch).');
  process.exit(2);
}
const localRoot = resolve(value('--root', join(config.storagePath ?? join(ROOT, 'data'), 'files')));
const target = createS3Storage(config.storage.s3);
let db = null;
if (config.databasePath !== ':memory:' && existsSync(config.databasePath)) db = new DatabaseSync(config.databasePath, { readOnly: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const manifestPath = resolve(value('--manifest', join(ROOT, 'reports', `storage-migration-${stamp}.json`)));
const opts = { dryRun: flag('--dry-run'), verify: !flag('--no-verify'), concurrency: Number(value('--concurrency', '4')) };

console.log(`Copying ${localRoot} -> ${JSON.stringify(target.describe())}${opts.dryRun ? ' (dry run)' : ''}${db ? `, checked against ${config.databasePath}` : ', no database to check against'}`);
const started = Date.now();
let n = 0;
const out = await migrateLocalToBucket({
  localRoot, target, db, ...opts,
  expectSse: config.storage.s3.sse === 'none' ? null : config.storage.s3.sse,
  onItem: (item) => {
    n += 1;
    if (item.status !== 'COPIED' && item.status !== 'PRESENT' && item.status !== 'WOULD_COPY') console.log(`  ${item.status} ${item.key}${item.detail ? `: ${item.detail}` : ''}`);
    else if (n % 500 === 0) console.log(`  ${n} objects...`);
  },
});
const seconds = (Date.now() - started) / 1000;
mkdirSync(dirname(manifestPath), { recursive: true });
writeFileSync(manifestPath, `${JSON.stringify({ at: new Date().toISOString(), source: localRoot, target: target.describe(), seconds, ...out }, null, 1)}\n`);
const s = out.summary;
console.log(`${s.objects} objects, ${(s.bytes / 1048576).toFixed(1)} MB in ${seconds.toFixed(1)} s: ${s.copied} copied, ${s.present} already present, ${s.wouldCopy} would be copied, ${s.verified} read back and verified, ${s.failed} failed.`);
console.log(`Manifest: ${manifestPath}`);
db?.close();
process.exit(s.failed ? 1 : 0);
