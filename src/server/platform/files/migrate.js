import { createHash } from 'node:crypto';
import { readdir, stat } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { sha256File } from './s3.js';

/**
 * PACK-57: copy every stored object of the local-disk adapter into a bucket, under the same key, with checksums. The database is not
 * touched (keys do not change), local files are never deleted, and a second run skips what is already there, so the copy can run while
 * the application is still on STORAGE_DRIVER=local and be repeated just before the switch (runbook docs/erp/runbooks/object-storage.md).
 *
 * For every object: sha256 of the local file; compared with core_files.sha256 when the database records the key; copied with that sha256
 * as metadata; then read back from the bucket and hashed again (verify). Keys the database names but the disk does not have are reported.
 *
 * Item statuses: COPIED, PRESENT (already in the bucket with the same size and sha256), WOULD_COPY (dry run), LOCAL_MISMATCH (the local
 * file is not what the database recorded: not copied), VERIFY_FAILED (the read-back differs), NOT_ENCRYPTED (the bucket stored it without
 * the expected server-side encryption), MISSING_LOCAL (named in the database, absent on disk), ERROR.
 */
export const FAILED = new Set(['LOCAL_MISMATCH', 'VERIFY_FAILED', 'NOT_ENCRYPTED', 'MISSING_LOCAL', 'ERROR']);

async function* walk(root, dir = root) {
  let entries;
  try { entries = await readdir(dir, { withFileTypes: true }); } catch (err) { if (err.code === 'ENOENT') return; throw err; }
  for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (e.name.startsWith('.')) continue; // health-check probes
    const full = join(dir, e.name);
    if (e.isDirectory()) {
      if (dir === root && e.name === '_uploads') continue; // unfinished uploads are temporary and stay local
      yield* walk(root, full);
    } else if (e.isFile()) yield { key: relative(root, full).split(sep).join('/'), path: full };
  }
}

/** The keys the database knows and their recorded sha256 (thumbnails have none). */
export function recordedKeys(db) {
  const out = new Map();
  if (!db) return out;
  const has = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'core_files'").get();
  if (!has) return out;
  for (const r of db.prepare('SELECT id, storage_key, thumbnail_key, sha256 FROM core_files').all()) {
    if (r.storage_key) out.set(r.storage_key, { fileId: r.id, sha256: r.sha256 });
    if (r.thumbnail_key) out.set(r.thumbnail_key, { fileId: r.id, sha256: null });
  }
  return out;
}

async function hashStream(stream) {
  const hash = createHash('sha256');
  let size = 0;
  for await (const chunk of stream) { hash.update(chunk); size += chunk.length; }
  return { sha256: hash.digest('hex'), size };
}

/**
 * @param {{ localRoot: string, target: any, db?: any, dryRun?: boolean, verify?: boolean, concurrency?: number, expectSse?: string | null, onItem?: (item: any) => void }} o
 */
export async function migrateLocalToBucket({ localRoot, target, db = null, dryRun = false, verify = true, concurrency = 4, expectSse = null, onItem = (_item) => {} }) {
  const recorded = recordedKeys(db);
  const seen = new Set();
  const items = [];
  const queue = walk(localRoot);
  const one = async ({ key, path }) => {
    seen.add(key);
    const item = { key, size: null, sha256: null, status: null, fileId: recorded.get(key)?.fileId ?? null, detail: null };
    try {
      item.size = (await stat(path)).size;
      item.sha256 = await sha256File(path);
      const expected = recorded.get(key)?.sha256;
      if (expected && expected !== item.sha256) {
        item.status = 'LOCAL_MISMATCH';
        item.detail = `the database recorded ${expected}`;
        return item;
      }
      const present = await target.head(key);
      if (present && present.size === item.size && present.sha256 === item.sha256) item.status = 'PRESENT';
      else if (dryRun) { item.status = 'WOULD_COPY'; return item; } else {
        const up = await target.upload(key, path, { sha256: item.sha256 });
        item.status = 'COPIED';
        item.multipart = up.multipart;
      }
      if (expectSse) {
        const h = await target.head(key);
        if (h?.sse !== expectSse) { item.status = 'NOT_ENCRYPTED'; item.detail = `server-side encryption ${h?.sse ?? 'none'}, expected ${expectSse}`; return item; }
      }
      if (verify) {
        const back = await hashStream(target.createReadStream(key));
        if (back.sha256 !== item.sha256 || back.size !== item.size) { item.status = 'VERIFY_FAILED'; item.detail = `the bucket returned ${back.size} bytes with sha256 ${back.sha256}`; return item; }
        item.verified = true;
      }
    } catch (err) {
      item.status = 'ERROR';
      item.detail = String(err.message ?? err).slice(0, 300);
    }
    return item;
  };
  const workers = Array.from({ length: Math.max(1, concurrency) }, async () => {
    for (;;) {
      const next = await queue.next();
      if (next.done) return;
      const item = await one(next.value);
      items.push(item);
      onItem(item);
    }
  });
  await Promise.all(workers);
  for (const [key, r] of recorded) {
    if (seen.has(key)) continue;
    const item = { key, size: null, sha256: r.sha256, status: 'MISSING_LOCAL', fileId: r.fileId, detail: 'the database names this key but there is no local file' };
    items.push(item);
    onItem(item);
  }
  items.sort((a, b) => a.key.localeCompare(b.key));
  const count = (s) => items.filter((x) => x.status === s).length;
  const summary = {
    objects: items.length,
    copied: count('COPIED'), present: count('PRESENT'), wouldCopy: count('WOULD_COPY'),
    failed: items.filter((x) => FAILED.has(x.status)).length,
    bytes: items.reduce((a, x) => a + (x.size ?? 0), 0),
    verified: items.filter((x) => x.verified).length,
    dryRun, verify,
  };
  return { summary, items };
}
