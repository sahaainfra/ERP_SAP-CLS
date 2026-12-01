#!/usr/bin/env node
// node scripts/lcov_merge.mjs <out> <in1> <in2> ...   (PACK-47: one lcov report from the unit-test shards, for the coverage gate)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { mergeLcov } from './lib/coverage.mjs';

const [out, ...inputs] = process.argv.slice(2);
if (!out || inputs.length === 0) { console.error('Usage: node scripts/lcov_merge.mjs <out> <in1> [<in2> ...]'); process.exit(2); }
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, mergeLcov(inputs.map((f) => readFileSync(f, 'utf8'))));
console.log(`Merged ${inputs.length} coverage report(s) into ${out}.`);
