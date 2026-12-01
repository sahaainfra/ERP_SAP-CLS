#!/usr/bin/env node
// node scripts/test_shard.mjs <i>/<n> [--weights]
// PACK-47: prints the unit-test files of shard i of n, one per line (scripts/test_coverage.mjs reads ERP_TEST_SHARD=i/n itself).
// Weights: tests/test-durations.json ({ "tests/x.test.js": seconds }) when present, else the file size (1 KB ~ 1 s).
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shardFiles } from './lib/coverage.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function testWeights() {
  const durations = existsSync(join(root, 'tests/test-durations.json')) ? JSON.parse(readFileSync(join(root, 'tests/test-durations.json'), 'utf8')) : {};
  return readdirSync(join(root, 'tests')).filter((f) => f.endsWith('.test.js')).map((f) => `tests/${f}`)
    .map((file) => ({ file, weight: durations[file] ?? statSync(join(root, file)).size / 1024 }));
}

export function shardOf(spec) {
  const m = /^(\d+)\/(\d+)$/.exec(String(spec ?? ''));
  if (!m) throw new RangeError(`ERP_TEST_SHARD must look like 2/4, not "${spec}"`);
  return shardFiles(testWeights(), Number(m[1]), Number(m[2]));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = shardOf(process.argv[2]);
  if (process.argv.includes('--weights')) { const w = Object.fromEntries(testWeights().map((x) => [x.file, x.weight])); for (const f of files) console.log(`${w[f].toFixed(1)}\t${f}`); console.log(`${files.reduce((s, f) => s + w[f], 0).toFixed(0)}\ttotal, ${files.length} files`); }
  else for (const f of files) console.log(f);
}
