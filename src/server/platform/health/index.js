import { randomUUID } from 'node:crypto';
import { unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { clamdVersion } from '../files/scan.js';

export const OUTBOX_MAX_BACKLOG = 1000;
export const OUTBOX_MAX_AGE_MS = 15 * 60 * 1000;

const timed = (fn) => {
  const t = process.hrtime.bigint();
  try {
    return { ...fn(), ms: Number((process.hrtime.bigint() - t) / 1_000_000n) };
  } catch (err) {
    return { status: 'fail', detail: `${err.code ?? err.name}: check failed`, ms: Number((process.hrtime.bigint() - t) / 1_000_000n) };
  }
};

/** Database: can we run a query and read the migration ledger? */
export function checkDatabase(db) {
  return timed(() => {
    db.prepare('SELECT 1').get();
    const n = db.prepare('SELECT COUNT(*) AS n FROM core_schema_migrations').get().n;
    return { status: 'ok', detail: `${n} migrations applied` };
  });
}

/**
 * Queue: the transactional outbox must be readable and not backed up. A large or old backlog means events
 * are not being delivered: "degraded" (still serving) rather than "fail".
 */
export function checkQueue(db, { now = Date.now(), maxBacklog = OUTBOX_MAX_BACKLOG, maxAgeMs = OUTBOX_MAX_AGE_MS } = {}) {
  return timed(() => {
    const r = db.prepare('SELECT COUNT(*) AS n, MIN(created_at) AS oldest FROM core_outbox WHERE published_at IS NULL').get();
    const ageMs = r.oldest ? now - Date.parse(r.oldest) : 0;
    const degraded = r.n > maxBacklog || ageMs > maxAgeMs;
    return { status: degraded ? 'degraded' : 'ok', detail: `${r.n} unpublished event(s), oldest ${Math.round(ageMs / 1000)} s` };
  });
}

/** Storage: the data directory must accept a write. */
export function checkStorage(storagePath) {
  return timed(() => {
    const file = join(storagePath, `.health-${process.pid}-${randomUUID()}`);
    writeFileSync(file, 'ok');
    unlinkSync(file);
    return { status: 'ok', detail: 'writable' };
  });
}

/** PACK-45: the event loop. A p99 delay of the last minute at or above `limitMs` is "degraded": the process still answers, but every request waits that long first. */
export const EVENT_LOOP_LIMIT_MS = 200;
export function checkEventLoop(metrics, { limitMs = EVENT_LOOP_LIMIT_MS } = {}) {
  return timed(() => {
    const lag = metrics?.process?.().eventLoopRecent;
    if (!lag) return { status: 'ok', detail: 'not measured' };
    if (lag.startup) return { status: 'ok', detail: `starting: p99 ${lag.p99Ms} ms while the process starts (judged from its first full minute)` };
    return { status: lag.p99Ms >= limitMs ? 'degraded' : 'ok', detail: `p99 ${lag.p99Ms} ms, max ${lag.maxMs} ms, mean ${lag.meanMs} ms over the last minute (limit ${limitMs} ms)`, p99Ms: lag.p99Ms, maxMs: lag.maxMs, meanMs: lag.meanMs };
  });
}

const RANK = { ok: 0, degraded: 1, fail: 2 };

/** Run all dependency checks; the overall status is the worst one. */
export function runReadiness({ db, storagePath, now = Date.now(), metrics = null }) {
  const checks = { database: checkDatabase(db), queue: checkQueue(db, { now }), storage: checkStorage(storagePath), ...(metrics ? { eventLoop: checkEventLoop(metrics) } : {}) };
  const status = Object.values(checks).reduce((worst, c) => (RANK[c.status] > RANK[worst] ? c.status : worst), 'ok');
  return { status, checks };
}

/** PACK-57: signatures older than this make the anti-virus check "degraded" (freshclam is not updating them). */
export const SIGNATURES_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

const timedAsync = async (fn) => {
  const t = process.hrtime.bigint();
  const ms = () => Number((process.hrtime.bigint() - t) / 1_000_000n);
  try {
    return { ...(await fn()), ms: ms() };
  } catch (err) {
    return { status: 'fail', detail: String(err.message ?? err).slice(0, 200), ms: ms() };
  }
};

/**
 * PACK-57 (D-031): the anti-virus. In staging and production ClamAV is required: no CLAMAV_HOST, or a clamd that does not answer, is
 * "fail" (503), because every upload would stay unavailable. Elsewhere a missing ClamAV is reported but does not fail readiness.
 */
export function checkAntivirus(clamav, { required = false, now = Date.now(), timeoutMs = 3000, version = clamdVersion } = {}) {
  return timedAsync(async () => {
    if (!clamav) {
      if (required) return { status: 'fail', detail: 'no anti-virus configured (CLAMAV_HOST): uploads cannot be released' };
      return { status: 'ok', detail: 'ClamAV not configured (development: only the built-in test-string scanner runs)', configured: false };
    }
    try {
      const v = await version(clamav, { timeoutMs });
      const age = v.signaturesDate ? now - Date.parse(v.signaturesDate) : null;
      const stale = age !== null && age > SIGNATURES_MAX_AGE_MS;
      return { status: stale ? 'degraded' : 'ok', detail: `ClamAV ${v.engine}, signatures ${v.signatures ?? '?'} of ${v.signaturesDate?.slice(0, 10) ?? 'unknown date'}${stale ? ' (older than 3 days: check freshclam)' : ''}`, configured: true, engine: v.engine, signatures: v.signatures, signaturesDate: v.signaturesDate };
    } catch (err) {
      // outside staging and production a configured but stopped ClamAV is degraded: uploads wait for it, the rest works
      return { status: required ? 'fail' : 'degraded', detail: err.message, configured: true };
    }
  });
}

/** PACK-57: the object store, when files are kept in a bucket (STORAGE_DRIVER=s3): the bucket must answer to these credentials. */
export function checkObjectStore(storage) {
  return timedAsync(async () => {
    const out = await storage.check();
    return { status: 'ok', detail: `bucket ${out.bucket} at ${out.endpoint} answers` };
  });
}

/** PACK-57: readiness with the checks that need the network (anti-virus, object store); the overall status is the worst one. */
export async function runReadinessAsync({ db, storagePath, now = Date.now(), metrics = null, config = null, storage = null, antivirusVersion = clamdVersion }) {
  const base = runReadiness({ db, storagePath, now, metrics });
  const prodLike = config ? [config.nodeEnv, config.environment].some((e) => e === 'production' || e === 'staging') : false;
  const [antivirus, objectStore] = await Promise.all([
    checkAntivirus(config?.clamav ?? null, { required: prodLike, now, version: antivirusVersion }),
    storage && typeof storage.check === 'function' ? checkObjectStore(storage) : null,
  ]);
  const checks = { ...base.checks, antivirus, ...(objectStore ? { objectStore } : {}) };
  const status = Object.values(checks).reduce((worst, c) => (RANK[c.status] > RANK[worst] ? c.status : worst), 'ok');
  return { status, checks };
}
