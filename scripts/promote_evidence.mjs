#!/usr/bin/env node
// node scripts/promote_evidence.mjs <folder> [<folder> ...] [--dry-run]
// PACK-48 (AUD-DEF-017): copy the E2E evidence of a completed part from test-results/evidence/<folder> into docs/erp/<folder>
// (e.g. `screenshots/23.03`, `a11y`), and list every file that is new or changed, for the reviewer (docs/erp/E2E_EVIDENCE.md).
// Files that are byte-identical are not touched. Nothing is deleted from docs/erp.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const from = resolve(root, process.env.ERP_E2E_OUT ?? 'test-results/evidence');
const hash = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });

export function promote(folders, { dryRun = false, source = from, target = join(root, 'docs/erp') } = {}) {
  const out = { added: [], changed: [], same: 0, missing: [] };
  for (const folder of folders) {
    if (folder.includes('..')) throw new RangeError(`${folder}: a folder inside the evidence, not outside it`);
    const src = join(source, folder);
    if (!existsSync(src)) { out.missing.push(folder); continue; }
    for (const f of walk(src)) {
      const rel = relative(source, f); const dst = join(target, rel);
      const kind = !existsSync(dst) ? 'added' : hash(dst) === hash(f) ? 'same' : 'changed';
      if (kind === 'same') { out.same += 1; continue; }
      out[kind].push(rel);
      if (!dryRun) { mkdirSync(dirname(dst), { recursive: true }); copyFileSync(f, dst); }
    }
  }
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2); const folders = args.filter((a) => !a.startsWith('--'));
  if (!folders.length) { console.error('Usage: node scripts/promote_evidence.mjs <folder> [...] [--dry-run]   e.g. screenshots/23.03'); process.exit(2); }
  const r = promote(folders, { dryRun: args.includes('--dry-run') });
  for (const f of r.added) console.log(`added    docs/erp/${f}`);
  for (const f of r.changed) console.log(`CHANGED  docs/erp/${f}`);
  for (const f of r.missing) console.log(`missing  ${f} (no evidence in ${relative(root, from)}; run the spec first)`);
  console.log(`${r.added.length} added, ${r.changed.length} changed (review each image), ${r.same} unchanged${args.includes('--dry-run') ? ' — dry run, nothing copied' : ''}.`);
}
