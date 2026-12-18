#!/usr/bin/env node
// Part 30.06 T-01: the verdict of a load report (scripts/load_test.mjs or perf/k6/summary.mjs) against the default SLOs — list 500 ms,
// record 300 ms, save 800 ms, report 3 s, real-time 2 s at p95, the punch burst 2,000 a minute, a soak growing less than 10 %.
// Usage: node scripts/perf_verdict.mjs reports/load-load.json   (exit 1 when a journey misses its SLO)
import { readFileSync } from 'node:fs';
import { judgeRun } from '../src/server/modules/tst/perf.js';

const file = process.argv[2];
if (!file) { console.error('usage: node scripts/perf_verdict.mjs <report.json>'); process.exit(2); }
const report = JSON.parse(readFileSync(file, 'utf8'));
const { judged, mem, result } = judgeRun(report);
// Show the failing measurement in GitHub checks even when the artifact isn't available.
function failure(message) {
  if (process.env.GITHUB_ACTIONS === 'true') {
    const escaped = message.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
    console.log(`::error title=Performance check::${escaped}`);
  }
}
for (const x of judged) {
  const line = `${x.status}  ${x.model.padEnd(12)} ${x.journey.padEnd(54)} p95 ${String(x.p95).padStart(8)} ms / ${x.sloMs} ms  errors ${x.errors}${x.targetRps ? `  rate ${x.throughputRps}/s of ${x.targetRps}/s` : ''}`;
  console.log(line.replace(/[\r\n]/g, ' '));
  if (x.status === 'FAIL') {
    // An artifact download may be unavailable. Keep the sample size and tail
    // visible in the check without copying any response or request contents.
    const metrics = ['requests', 'p50', 'p99', 'max']
      .filter(key => Number.isFinite(x[key]))
      .map(key => `${key} ${x[key]}${key === 'requests' ? '' : ' ms'}`);
    failure([line, ...metrics].join('  '));
  }
}
// The Node smoke profile exercises all four month-end reports as well as posting.
const required = ['Attendance register of the month', 'Event log (last 100)', 'Trial balance', 'Daily attendance summary'];
const missing = report.tool === 'NODE' && report.profile === 'SMOKE'
  ? required.filter((name) => !judged.some((x) => x.model === 'MONTH_END' && x.journey === name && x.requests > 0))
  : [];
for (const name of missing) {
  const message = `Missing month-end measurement for ${name}`;
  console.error(message);
  failure(message);
}
if (mem) console.log(`memory ${report.memory.startMb} → ${report.memory.endMb} MB (max ${report.memory.maxMb}); growth after warm-up ${mem.growthPct ?? '—'} %, ${mem.slopeMbPerHour ?? '—'} MB/h`);
const verdict = missing.length ? 'FAIL' : result;
console.log(`${report.profile}: ${verdict}`);
process.exit(verdict === 'PASS' ? 0 : 1);
