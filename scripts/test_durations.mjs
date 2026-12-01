#!/usr/bin/env node
// node scripts/test_durations.mjs <run.xml> [--out tests/test-durations.json]
// PACK-47: the seconds each test file took in a run with the JUnit reporter (`node --test --test-reporter=junit ...`; its test cases carry
// their file), summed per file, for scripts/test_shard.mjs to balance the CI shards. Files the run did not report keep their size weight.
import { readFileSync, writeFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';

const [xml, ...rest] = process.argv.slice(2);
if (!xml) { console.error('Usage: node scripts/test_durations.mjs <run.xml> [--out tests/test-durations.json]'); process.exit(2); }
const out = rest.includes('--out') ? rest[rest.indexOf('--out') + 1] : 'tests/test-durations.json';
const root = resolve('.');
export function durations(text) {
  const per = {};
  // top-level test cases only: a nested one sits inside its parent <testcase> ... </testcase> and is part of its time
  let depth = 0;
  // attribute values are quoted and may hold '>' (a test named "PAY -> HRMGR"), so a tag is matched attribute by attribute
  for (const m of text.matchAll(/<(\/?)testcase\b((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>/g)) {
    if (m[1]) { depth -= 1; continue; }
    if (depth === 0) {
      const time = /\btime="([\d.]+)"/.exec(m[2]); const file = /\bfile="([^"]+)"/.exec(m[2]);
      if (time && file) { const f = relative(root, file[1]).replace(/\\/g, '/'); per[f] = (per[f] ?? 0) + Number(time[1]); }
    }
    if (!m[3]) depth += 1;
  }
  return Object.fromEntries(Object.entries(per).sort(([a], [b]) => a.localeCompare(b)).map(([f, sec]) => [f, Math.round(sec * 10) / 10]));
}
if (process.argv[1] && resolve(process.argv[1]).endsWith('test_durations.mjs')) {
  const d = durations(readFileSync(xml, 'utf8'));
  writeFileSync(out, `${JSON.stringify(d, null, 1)}\n`);
  console.log(`${Object.keys(d).length} files, ${Math.round(Object.values(d).reduce((a, b) => a + b, 0))} s of tests, written to ${out}.`);
}
