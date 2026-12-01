import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { Worker } from 'node:worker_threads';
import { createWorkerPool, offload } from '../src/server/platform/workers/pool.js';
import { renderPdfInline } from '../src/server/modules/eng/tpl-pdf.js';

// PACK-56: the worker pool that keeps heavy work off the event loop: back-pressure, fairness between companies, limits and pinning by kind,
// a worker that dies, and the real PDF task giving the same document as the request thread.
function fakeWorkers(log) {
  return () => { const w = new EventEmitter(); w.unref = () => {}; w.terminate = async () => { w.emit('exit'); }; w.postMessage = (m) => { log.push({ w, ...m }); }; return w; };
}
const reply = (entry, result = 'ok') => entry.w.emit('message', { id: entry.id, ok: true, result });

test('PACK-56 back-pressure: beyond the queue limit a task is refused with 503 and Retry-After; fairness: one company runs at most its share', async () => {
  const log = []; const pool = createWorkerPool({ size: 3, maxQueue: 2, perCompany: 2, workerFactory: fakeWorkers(log) });
  const a = [1, 2, 3].map((n) => pool.run('pdf', [n], { companyId: 7 }));
  a[2].catch(() => {}); // still queued when the pool closes
  assert.equal(log.length, 2, 'company 7 runs two at once although three workers are free');
  const b = pool.run('pdf', ['b'], { companyId: 8 });
  assert.equal(log.length, 3, 'another company gets the free worker straight away');
  pool.run('pdf', ['q1'], { companyId: 7 }).catch(() => {});
  assert.throws(() => pool.run('pdf', ['q2'], { companyId: 7 }), (e) => e.status === 503 && e.code === 'BUSY' && e.details[0].retryAfterSeconds === 30);
  assert.equal(pool.stats().refused, 1);
  reply(log[0], 'first'); assert.equal(await a[0], 'first');
  assert.equal(log.length, 4, 'a finished task makes room for the next of the same company');
  for (const e of log.slice(1)) reply(e);
  assert.deepEqual(await Promise.all([a[1], b]), ['ok', 'ok']);
  await pool.close();
});

test('PACK-56 a limited kind runs once at a time on its pinned worker; a worker that dies fails its task and the next task gets a new worker', async () => {
  const log = []; const pool = createWorkerPool({ size: 2, perCompany: 5, workerFactory: fakeWorkers(log) });
  const p1 = pool.run('people', ['x']); const p2 = pool.run('people', ['y']);
  assert.equal(log.length, 1, 'one detection at a time');
  const first = log[0].w;
  log[0].w.emit('error', new Error('wasm crashed'));
  await assert.rejects(p1, /wasm crashed/);
  assert.equal(log.length, 2); assert.notEqual(log[1].w, first, 'a new worker took over worker 0');
  reply(log[1], [{ label: 'FACE' }]); assert.deepEqual(await p2, [{ label: 'FACE' }]);
  assert.equal(pool.stats().failed, 1);
  await pool.close();
});

test('PACK-56 with no workers (ERP_WORKERS=0, the default) the work runs in the calling thread as before', { skip: Number(process.env.ERP_WORKERS ?? 0) > 0 ? 'ERP_WORKERS is set' : false }, async () => {
  assert.equal(await offload('pdf', [2, 3], (a, b) => a + b), 5);
});

test('PACK-56 the real PDF task on a worker thread gives the same document as the request thread', async () => {
  const pool = createWorkerPool({ size: 1, workerFactory: () => new Worker(new URL('../src/server/platform/workers/tasks.mjs', import.meta.url)) });
  const html = '<h1>Daily progress report</h1><p>रोज़ाना प्रगति — 12 m³ of M20 placed</p><table><tr><td>1</td><td>Slab</td></tr></table>';
  const [w, inline] = await Promise.all([pool.run('pdf', [html, { title: 'DPR' }]), renderPdfInline(html, { title: 'DPR' })]);
  assert.equal(w.pages, inline.pages);
  assert.equal(Buffer.from(w.buffer).subarray(0, 5).toString(), '%PDF-');
  assert.ok(Math.abs(w.buffer.length - inline.buffer.length) < 200, `${w.buffer.length} vs ${inline.buffer.length} bytes (only the creation time differs)`);
  await pool.close();
});
