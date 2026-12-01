#!/usr/bin/env node
// node scripts/git_clean_check.mjs   (PACK-48, AUD-DEF-017): after the E2E run, no tracked file may have changed and no untracked file may
// have appeared outside the ignored folders. Exit 1 and list them otherwise.
import { execFileSync } from 'node:child_process';

const out = execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], { encoding: 'utf8' }).split('\n').filter(Boolean);
if (out.length) {
  console.error(`The run changed ${out.length} file(s) under version control (E2E evidence belongs in test-results/evidence, e2e/output.js):`);
  for (const l of out.slice(0, 50)) console.error(`  ${l}`);
  process.exit(1);
}
console.log('git status is clean.');
