#!/usr/bin/env node
// node scripts/heavy_ops_measure.mjs [--out reports/heavy-ops.json]
// PACK-56: how long each heavy operation holds the event loop (the longest stall seen by a 10 ms ticker, and the p99 of the loop delay), one
// operation at a time and then 10 PDFs with an OCR in parallel. Run with ERP_WORKERS=<n> to measure the same through the worker pool.
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { renderPdf } from '../src/server/modules/eng/tpl-pdf.js';
import { peopleDetect } from '../src/server/modules/ai/vision.js';
import { textOf, closeOcr } from '../src/server/modules/ai/docintel.js';
import { writeXlsx } from '../src/server/platform/export/xlsx-stream.js';
import { workerPool } from '../src/server/platform/workers/pool.js';

const args = process.argv.slice(2); const out = resolve(args.includes('--out') ? args[args.indexOf('--out') + 1] : 'reports/heavy-ops.json');
const sharp = (await import('sharp')).default;
const rows = Array.from({ length: 400 }, (_, i) => `<tr><td>${i + 1}</td><td>M20 concrete for slab ${i} — रोज़ाना प्रगति</td><td>${(i * 137.5).toFixed(2)}</td><td>₹ ${(i * 4321).toLocaleString('en-IN')}</td></tr>`).join('');
const html = `<h1>Daily progress report</h1><p>${'Work done on the site. '.repeat(40)}</p><table><tr><th>#</th><th>Item</th><th>Qty</th><th>Amount</th></tr>${rows}</table>`;
const textImage = await sharp({ create: { width: 1200, height: 400, channels: 3, background: '#ffffff' } }).composite([{ input: Buffer.from('<svg width="1200" height="400"><text x="40" y="120" font-size="56" font-family="sans-serif">INVOICE No INV-2026-0042</text><text x="40" y="230" font-size="56" font-family="sans-serif">Total Rs 1,18,000.00 GSTIN 36AABCD1234E1Z2</text></svg>') }]).png().toBuffer();
const photo = await sharp({ create: { width: 1280, height: 960, channels: 3, background: '#7a8b6c' } }).jpeg().toBuffer();

async function measure(name, fn) {
  const h = monitorEventLoopDelay({ resolution: 5 }); h.enable();
  let longest = 0; let last = performance.now();
  const tick = setInterval(() => { const now = performance.now(); longest = Math.max(longest, now - last - 10); last = now; }, 10);
  const t0 = performance.now(); let ok = true; let note;
  try { const r = await fn(); note = r ?? null; } catch (e) { ok = false; note = String(e.message ?? e).slice(0, 120); }
  const ms = performance.now() - t0; clearInterval(tick); h.disable();
  const row = { name, ok, ms: Math.round(ms), longestStallMs: Math.round(longest), loopP99Ms: Math.round(h.percentile(99) / 1e6), loopMaxMs: Math.round(h.max / 1e6), note };
  console.log(`${name.padEnd(36)} ${String(row.ms).padStart(6)} ms  stall ${String(row.longestStallMs).padStart(5)} ms  p99 ${String(row.loopP99Ms).padStart(5)} ms${ok ? '' : `  FAILED ${note}`}`);
  return row;
}
const xlsx = async () => { const chunks = []; await writeXlsx({ write: (c) => { chunks.push(c); return true; }, end() {}, once() {}, on() {} }, { sheets: [{ name: 'Rows', columns: ['a', 'b', 'c', 'd'].map((k) => ({ key: k, label: k })), rows: Array.from({ length: 20000 }, (_, i) => ({ a: i, b: `Item ${i}`, c: i * 1.5, d: 'text' })) }] }); return `${chunks.length} chunks`; };
const pdf = async () => `${(await renderPdf(html)).buffer.length} bytes`;
const ocr = async () => { const r = await textOf(textImage, 'png'); return r ? `${String(r.text ?? r).slice(0, 30)}` : 'no OCR engine'; };
const people = async () => { const r = await peopleDetect(photo); return r ? `${r.length} found` : 'no vision model'; };

const results = { workers: workerPool().size, at: new Date().toISOString(), rows: [] };
await measure('warm-up pdf', pdf); await measure('warm-up ocr', ocr); await measure('warm-up people', people);
for (const [n, f] of [['pdf (400-row DPR)', pdf], ['xlsx (20,000 rows)', xlsx], ['ocr (one invoice image)', ocr], ['people detection (one photo)', people]]) results.rows.push(await measure(n, f));
results.rows.push(await measure('10 pdf + 1 ocr in parallel', () => Promise.all([...Array.from({ length: 10 }, pdf), ocr()]).then(() => 'done')));
mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, `${JSON.stringify(results, null, 1)}\n`);
await closeOcr().catch(() => {}); await workerPool().close();
process.exit(0);
