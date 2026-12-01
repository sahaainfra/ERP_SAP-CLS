import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gateCoverage, mergeLcov, parseLcov, shardFiles } from '../scripts/lib/coverage.mjs';
import { shardOf, testWeights } from '../scripts/test_shard.mjs';
import { forAll } from './helpers/property.js';

// PACK-47: the unit tests run in shards on CI; every file runs in exactly one shard, the shards are balanced, and the merged coverage is
// what one run would have reported.
test('PACK-47 every test file is in exactly one of n shards, whatever n, and the heaviest shard is at most the lightest plus the heaviest file', () => {
  forAll('shards', (g) => {
    const files = Array.from({ length: g.int(1, 60) }, (_, i) => ({ file: `t${i}.test.js`, weight: g.int(1, 500) }));
    const n = g.int(1, 8);
    const parts = Array.from({ length: n }, (_, i) => shardFiles(files, i + 1, n));
    assert.deepEqual(parts.flat().sort(), files.map((f) => f.file).sort());
    const w = Object.fromEntries(files.map((f) => [f.file, f.weight]));
    const loads = parts.map((p) => p.reduce((s, f) => s + w[f], 0));
    assert.ok(Math.max(...loads) - Math.min(...loads) <= Math.max(...files.map((f) => f.weight)), `${loads}`);
    assert.deepEqual(shardFiles([...files].reverse(), 1, n), parts[0], 'the order of the listing does not matter');
  }, { runs: 200 });
  assert.throws(() => shardFiles([], 5, 4), /does not exist/);
  assert.throws(() => shardOf('4'), /like 2\/4/);
  const real = testWeights(); assert.ok(real.length > 300);
  assert.deepEqual([1, 2, 3, 4].flatMap((i) => shardOf(`${i}/4`)).sort(), real.map((x) => x.file).sort(), 'the repository\'s own tests');
});

test('PACK-47 merged coverage: a line or branch hit in any shard is hit; the totals are recounted; the gate reads the merged report', () => {
  const a = 'TN:\nSF:src/server/x.js\nFN:1,f\nFNDA:1,f\nFNF:1\nFNH:1\nBRDA:2,0,0,1\nBRDA:2,0,1,0\nBRF:2\nBRH:1\nDA:1,1\nDA:2,1\nDA:3,0\nLF:3\nLH:2\nend_of_record\n';
  const b = 'TN:\nSF:src/server/x.js\nFN:1,f\nFNDA:0,f\nFNF:1\nFNH:0\nBRDA:2,0,0,0\nBRDA:2,0,1,2\nBRF:2\nBRH:1\nDA:1,0\nDA:2,0\nDA:3,4\nLF:3\nLH:1\nend_of_record\nSF:src/server/y.js\nDA:1,0\nBRDA:1,0,0,-\nLF:1\nLH:0\nend_of_record\n';
  const m = mergeLcov([a, b]);
  assert.match(m, /SF:src\/server\/x\.js[\s\S]*BRF:2\nBRH:2[\s\S]*DA:3,4\nLF:3\nLH:3\nend_of_record/);
  assert.match(m, /SF:src\/server\/y\.js[\s\S]*BRDA:1,0,0,0\nBRF:1\nBRH:0[\s\S]*LH:0/);
  assert.match(m, /FNF:1\nFNH:1/);
  assert.deepEqual(parseLcov(m)['src/server/x.js'], { found: 3, hit: 3 });
  assert.equal(gateCoverage({ lcov: m, changed: ['src/server/y.js'], minPercent: 60 }).failures.length, 1);
  assert.equal(mergeLcov([a]).includes('DA:3,0'), true, 'one report merges to itself');
});
