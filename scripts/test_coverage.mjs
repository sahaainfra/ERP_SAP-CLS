// Runs the unit and API tests with coverage; writes coverage/lcov.info for the coverage gate.
// PACK-47: ERP_TEST_SHARD=i/n runs only shard i of n (scripts/test_shard.mjs); CI runs the shards on separate runners and merges their
// reports with scripts/lcov_merge.mjs before the coverage gate.
import { mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shardOf } from './test_shard.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
mkdirSync(join(root, 'coverage'), { recursive: true });
const r = spawnSync(
  process.execPath,
  [
    '--test',
    '--experimental-test-coverage',
    '--test-coverage-include=src/server/**',
    '--test-coverage-include=src/shared/**',
    '--test-coverage-include=src/client/platform/**',
    '--test-coverage-include=scripts/lib/**',
    '--test-reporter=spec',
    '--test-reporter-destination=stdout',
    '--test-reporter=lcov',
    '--test-reporter-destination=coverage/lcov.info',
    ...(process.env.ERP_TEST_SHARD ? shardOf(process.env.ERP_TEST_SHARD) : process.env.ERP_TEST_GLOB ? [process.env.ERP_TEST_GLOB] : ['tests/*.test.js']),
  ],
  { cwd: root, stdio: 'inherit', env: { ...process.env, NODE_ENV: 'test' } },
);
process.exit(r.status ?? 1);
