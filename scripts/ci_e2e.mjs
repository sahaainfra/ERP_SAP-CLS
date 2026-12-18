// Keep full-site sweeps out of the workflow shards. Every lane is part of
// the same required matrix, with the same Playwright config and time limit.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const sweeps = {
  'pages-desktop': ['pages', 'desktop', 'mobile'],
  'pages-tablet': ['pages', 'tablet'],
  'ui-desktop': ['ui-v3', 'desktop'],
  'ui-tablet': ['ui-v3', 'tablet'],
  'ui-mobile': ['ui-v3', 'mobile'],
  crawl: ['tst-page-crawl'],
  accessibility: ['tst-a11y-sweep'],
  manuals: ['tst-manual-screens'],
};
const [, , lane, option] = process.argv;
const args = ['node_modules/@playwright/test/cli.js', 'test', '--trace', 'off'];
if (option === '--list') args.push(option);
let dir, file;
if (/^[1-8]$/.test(lane)) {
  dir = mkdtempSync(join(tmpdir(), 'erp-sweeps-'));
  file = join(dir, 'sweeps.txt');
  writeFileSync(file, [...new Set(Object.values(sweeps).map(([name]) => name + '.spec.js'))].join('\n'));
  args.push('--test-list-invert', file, '--shard=' + lane + '/8');
} else if (Object.hasOwn(sweeps, lane)) {
  const [name, ...projects] = sweeps[lane];
  args.push('/e2e/' + name + '[.]spec[.]js$', ...projects.map(p => '--project=' + p));
} else throw new Error('Unknown E2E lane ' + lane);

try {
  const result = spawnSync(process.execPath, args, { stdio: 'inherit' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  if (file) { unlinkSync(file); rmdirSync(dir); }
}
