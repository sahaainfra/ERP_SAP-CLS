#!/usr/bin/env node
// node scripts/e2e_isolation_audit.mjs [--json] [--max <n>]   (--max: exit 1 when more than n specs share company 1, a ratchet)
// PACK-48: which E2E specs own their data and which share the run's company 1 (the source of cross-spec leakage): a spec that makes a
// company (iam/org/companies or e2e/fixtures.js isolatedCompany) owns its data; one that signs in on the sign-in server (port 3101) uses
// its own people there; the rest read and write the shared company. Prints the counts and the shared list.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export function audit() {
  const rows = readdirSync(join(root, 'e2e')).filter((f) => f.endsWith('.spec.js')).sort().map((f) => {
    const s = readFileSync(join(root, 'e2e', f), 'utf8');
    const kind = /isolatedCompany\(|iam\/org\/companies['`]/.test(s) ? 'own-company' : /localhost:3101/.test(s) ? 'sign-in-server' : 'shared-company';
    return { spec: f, kind };
  });
  const count = (k) => rows.filter((r) => r.kind === k).length;
  return { total: rows.length, ownCompany: count('own-company'), signInServer: count('sign-in-server'), shared: rows.filter((r) => r.kind === 'shared-company').map((r) => r.spec) };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = audit();
  if (process.argv.includes('--json')) console.log(JSON.stringify(a, null, 1));
  else { console.log(`E2E isolation: ${a.total} specs; ${a.ownCompany} make their own company, ${a.signInServer} use their own people on the sign-in server, ${a.shared.length} use the shared company 1.`); for (const s of a.shared) console.log(`  shared  ${s}`); }
  const max = process.argv.includes('--max') ? Number(process.argv[process.argv.indexOf('--max') + 1]) : null;
  if (max != null && a.shared.length > max) { console.error(`E2E isolation FAILED: ${a.shared.length} specs share company 1, more than the ${max} allowed. Give the new spec its own company (e2e/fixtures.js isolatedCompany).`); process.exit(1); }
}
