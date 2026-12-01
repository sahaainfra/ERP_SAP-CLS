import { Worker } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { HttpError } from '../http/errors.js';

// PACK-56: heavy work off the event loop. A request that renders a PDF or looks for people in a photograph used to run that code on the one
// thread that serves every request, so every other person waited (event-loop p99 of seconds while PDFs were made). The pool runs it on
// worker threads instead (node:worker_threads, no dependency):
//  - size: ERP_WORKERS workers (0, the default, keeps today's behaviour: the work runs in the request's own thread); started on first use,
//    stopped after a minute without work;
//  - back-pressure: at most ERP_WORKER_QUEUE tasks wait (default 64); one more is refused with 503 and Retry-After, never queued for ever;
//  - fairness: at most ERP_WORKER_PER_COMPANY tasks of one company run at once (default 2), so one company's batch cannot hold every worker;
//  - kinds: a task kind may be limited to a number of parallel runs and pinned to worker 0 (the people detector loads a model once, there).
// The tasks themselves are in ./tasks.mjs; a worker that dies fails its task and is replaced.

const TASKS = new URL('./tasks.mjs', import.meta.url);
const KINDS = { pdf: { limit: Infinity, affinity: null }, people: { limit: 1, affinity: 0 } };

export function createWorkerPool({ size = 0, maxQueue = 64, perCompany = 2, idleMs = 60_000, workerFactory = () => new Worker(TASKS) } = {}) {
  const slots = Array.from({ length: size }, () => ({ worker: null, busy: null }));
  const queue = []; const runningBy = new Map(); const runningKind = new Map();
  const stats = { done: 0, failed: 0, refused: 0, peakQueue: 0 };
  let seq = 0; let idleTimer = null;
  const inc = (m, k, d) => m.set(k, (m.get(k) ?? 0) + d);

  function start(slot) {
    const w = workerFactory(); w.unref();
    w.on('message', ({ id, ok, result, error }) => { const t = slot.busy; if (!t || t.id !== id) return; slot.busy = null; finish(t); if (ok) { stats.done += 1; t.resolve(result); } else { stats.failed += 1; t.reject(Object.assign(new Error(error?.message ?? 'The worker failed'), { code: error?.code, status: error?.status })); } pump(); });
    w.on('error', (e) => { const t = slot.busy; slot.busy = null; slot.worker = null; if (t) { finish(t); stats.failed += 1; t.reject(e); } pump(); });
    w.on('exit', () => { if (slot.worker === w) slot.worker = null; const t = slot.busy; if (t) { slot.busy = null; finish(t); stats.failed += 1; t.reject(new Error('The worker stopped')); pump(); } });
    slot.worker = w; return w;
  }
  function finish(t) { inc(runningBy, t.companyId, -1); inc(runningKind, t.kind, -1); }
  function eligible(t, index) { const k = KINDS[t.kind] ?? { limit: Infinity, affinity: null }; return (k.affinity == null || k.affinity === index) && (runningKind.get(t.kind) ?? 0) < k.limit && (runningBy.get(t.companyId) ?? 0) < perCompany; }
  function pump() {
    clearTimeout(idleTimer);
    for (let i = 0; i < slots.length; i += 1) {
      const slot = slots[i]; if (slot.busy) continue;
      const at = queue.findIndex((t) => eligible(t, i)); if (at < 0) continue;
      const [t] = queue.splice(at, 1);
      inc(runningBy, t.companyId, 1); inc(runningKind, t.kind, 1); slot.busy = t;
      (slot.worker ?? start(slot)).postMessage({ id: t.id, kind: t.kind, args: t.args }, t.transfer);
    }
    if (!queue.length && slots.every((s) => !s.busy)) { idleTimer = setTimeout(() => { for (const s of slots) if (s.worker && !s.busy) { s.worker.terminate(); s.worker = null; } }, idleMs); idleTimer.unref?.(); }
  }
  return {
    size,
    /** Run a task of `kind` with structured-cloneable `args`; resolves with the task's result. Refused with 503 when the queue is full. */
    run(kind, args, { companyId = 0, transfer = [] } = {}) {
      if (queue.length >= maxQueue) { stats.refused += 1; throw new HttpError(503, 'BUSY', 'The server is busy with documents and images. Try again in a minute.', [{ retryAfterSeconds: 30 }]); }
      return new Promise((resolve, reject) => { queue.push({ id: (seq += 1), kind, args, companyId, transfer, resolve, reject }); stats.peakQueue = Math.max(stats.peakQueue, queue.length); pump(); });
    },
    stats: () => ({ size, running: slots.filter((s) => s.busy).length, queued: queue.length, started: slots.filter((s) => s.worker).length, ...stats }),
    async close() { clearTimeout(idleTimer); for (const t of queue.splice(0)) t.reject(new Error('The worker pool is closing')); await Promise.all(slots.map((s) => s.worker?.terminate())); for (const s of slots) s.worker = null; },
  };
}

let shared = null;
const envInt = (k, d) => { const v = Number.parseInt(process.env[k] ?? '', 10); return Number.isFinite(v) && v >= 0 ? v : d; };
/** The process's pool, sized from the environment (ERP_WORKERS, capped at the CPUs less one). */
export function workerPool() {
  shared ??= createWorkerPool({ size: Math.min(envInt('ERP_WORKERS', 0), Math.max(1, availableParallelism() - 1)), maxQueue: envInt('ERP_WORKER_QUEUE', 64), perCompany: Math.max(1, envInt('ERP_WORKER_PER_COMPANY', 2)) });
  return shared;
}

/** Run `kind` in the pool when it has workers, else `inline(...args)` here (ERP_WORKERS=0, or inside a worker already). */
export function offload(kind, args, inline, opts = {}) {
  const pool = workerPool();
  return Promise.resolve().then(() => (pool.size > 0 && !process.env.ERP_IN_WORKER ? pool.run(kind, args, opts) : inline(...args)));
}
