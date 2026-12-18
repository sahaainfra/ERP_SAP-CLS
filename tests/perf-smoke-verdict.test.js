// Part 30.06 covers load models and CI reporting against the performance limits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const reports = ['Attendance register of the month', 'Event log (last 100)', 'Trial balance', 'Daily attendance summary'];
const sample = () => reports.map((journey) => ({ model: 'MONTH_END', journey, sloKind: 'REPORT', requests: 5, errors: 0, p95: 25 }));

function verdict(t, results, ci = true) {
  const dir = mkdtempSync(join(tmpdir(), 'erp-verdict-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'report.json');
  writeFileSync(file, JSON.stringify({ profile: 'SMOKE', tool: 'NODE', results }));
  return spawnSync(process.execPath, ['scripts/perf_verdict.mjs', file], {
    encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: String(ci) },
  });
}

test('FR-01 FR-02 Node smoke requires a measurement for each month-end report', (t) => {
  const pass = verdict(t, sample());
  assert.equal(pass.status, 0, pass.stderr);
  assert.doesNotMatch(pass.stdout, /::error/);
  const rows = sample();
  const missing = verdict(t, rows.slice(0, 3));
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /Missing month-end measurement for Daily attendance summary/);
  rows[3].requests = 0;
  assert.equal(verdict(t, rows).status, 1);
});

test('FR-02 failed smoke journeys expose the measured value and error count on GitHub without changing the verdict', (t) => {
  const rows = sample();
  rows[2].errors = 2;
  rows[3].p95 = 3001;
  const run = verdict(t, rows);
  assert.equal(run.status, 1);
  const annotations = run.stdout.split('\n').filter((s) => s.startsWith('::error'));
  assert.equal(annotations.length, 2);
  assert.match(annotations[0], /Trial balance.*errors 2/);
  assert.match(annotations[1], /Daily attendance summary.*3001 ms \/ 3000 ms/);
  const local = verdict(t, rows, false);
  assert.equal(local.status, 1);
  assert.doesNotMatch(local.stdout, /::error/);
});

test('FR-02 the CI failure includes latency distribution and request count without response bodies', (t) => {
  const row = { model: 'USERS', journey: 'Navigation menu', sloKind: 'RECORD', requests: 73, errors: 0,
    p50: 18, p95: 328.38, p99: 1526, max: 1581, _sample: 'private response text' };
  const run = verdict(t, [...sample(), row]);
  assert.equal(run.status, 1);
  const annotation = run.stdout.split('\n').find(line => line.startsWith('::error'));
  assert.match(annotation, /Navigation menu.*328\.38 ms \/ 300 ms.*requests 73.*p50 18 ms.*p99 1526 ms.*max 1581 ms/);
  assert.doesNotMatch(run.stdout, /private response text/);
  assert.equal(verdict(t, [...sample(), { ...row, p95: 300 }]).status, 0);
});
