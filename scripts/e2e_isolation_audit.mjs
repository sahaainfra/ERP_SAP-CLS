#!/usr/bin/env node
// node scripts/e2e_isolation_audit.mjs [--json] [--max <n>]   (--max: exit 1 when more than n specs write into the shared company 1)
// PACK-48, D-908: which E2E specs own their data and which share the run's company 1 (the source of cross-spec leakage).
//  - own company: the spec makes one (iam/org/companies, e2e/fixtures.js isolatedCompany, the company() helper of e2e/hse-helpers.js,
//    offerCompany and linkCompany of e2e/p759-fixture.js, verifyCompany of e2e/p762-fixture.js, vendorCompany of e2e/p764-fixture.js (each makes its company with hrCompany() or company()),
//    the seed helpers partnersCompany, hrCompany, analysesCompany, attSeed, lvSeed, labSeed and trnSeed of e2e/*-seed.js, the
//    contracts and billing worlds ctrWorld, ctrSubWorld, ctrPvcWorld, mbWorld, billQtyWorld, certWorld, subWorld and ledgerWorld of e2e/ctr-fixture.js, the
//    finance worlds glWorld, peWorld, pmWorld, arWorld, gstWorld, faWorld, plWorld and clWorld of e2e/<area>-fixture.js (each makes its company with company()),
//    or a row inserted into org_companies of the run's database)
//  - sign-in server: it signs in on the sign-in server (port 3101) with its own people
//  - reserved ids: it works in fixed company ids of its own (one per viewport project, e.g. company(info, '31', '32')), never 1; the audit
//    fails when two specs reserve the same id
//  - reads only: it uses company 1 but neither calls a write API nor presses a button that saves, submits or changes anything
//  - installation-wide: it changes installation-wide settings (global feature flags), which no company of its own can isolate; it must
//    put them back (listed for review)
//  - shared writer: it writes into company 1: needs a company of its own (the defect)
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WRITE_API = /request\.(post|put|patch|delete)\(|method:\s*['"](POST|PUT|PATCH|DELETE)['"]/;
const WRITE_UI = /name:\s*(['"`])(Save|Create|Submit|Add|Approve|Post|Record|Delete|Import|Upload|Send|Confirm|Generate|Reject|Issue|Raise|Change|Turn|Enable|Disable|Apply|Publish|Remove)\b|name:\s*\/\^?\(?(save|create|submit|add|approve|record|delete|import|upload|send|confirm|generate|reject|issue|raise|apply|publish|remove)/i;
const WRITE_TESTID = /getByTestId\(\s*['"`][^'"`]*-(save|add|submit|create|start|request|approve|post|send|record|issue|confirm|delete|remove|import|upload)['"`]\s*\)\s*\.click/;

export function audit() {
  const reservedBy = new Map();
  const rows = readdirSync(join(root, 'e2e')).filter((f) => f.endsWith('.spec.js')).sort().map((f) => {
    const s = readFileSync(join(root, 'e2e', f), 'utf8');
    const ids = new Set();
    for (const m of s.matchAll(/\b\w+\(info,\s*'(\d+)',\s*'(\d+)'\)/g)) { ids.add(m[1]); ids.add(m[2]); }
    for (const m of s.matchAll(/info\.project\.name\s*===\s*'desktop'\s*\?\s*'(\d+)'\s*:\s*'(\d+)'/g)) { ids.add(m[1]); ids.add(m[2]); }
    for (const m of s.matchAll(/identity\(\s*'\w+'\s*,\s*'(\d+)'/g)) ids.add(m[1]);
    ids.delete('1');
    const writes = WRITE_API.test(s) || WRITE_UI.test(s) || WRITE_TESTID.test(s);
    const onlyFlagWrites = !WRITE_UI.test(s) && !WRITE_TESTID.test(s) && WRITE_API.test(s) && [...s.matchAll(/request\.(post|put|patch|delete)\(\s*['"`]([^'"`]+)/g)].every((m) => /\/core\/feature-flags\/ff\./.test(m[2]));
    let kind;
    if (/isolatedCompany\(|iam\/org\/companies['`]|\bcompany\(request\b|\b(?:partners|hr|analyses|offer|link|verify|vendor)Company\(request\b|\b(?:att|lv|lab|trn|perf|exit|dsc|bd|tdr|awd|est|estProj|projBoq|projRisk|projEngg|enggDocs|letters|budPages|planPages|planTools|delaySite|siteRecords|siteControl|procPages|procOrders|procVendors|storesReports|inward|movement|asset|controls|fleet|plantOps)Seed\(request\b|\b(?:ctr|ctrSub|ctrPvc|mb|billQty|cert|sub|ledger|gl|pe|pm|ar|gst|fa|pl|cl|icr|jvm|pay|wage|settle|tnc|ho|dlp|cls|bi|lk|bx|bm|bg|bs|ad|ax|ay|az|ba|bb|bc|bd|be)World\(request\b|INSERT INTO org_companies/.test(s)) kind = 'own-company';
    else if (/localhost:3101/.test(s)) kind = 'sign-in-server';
    else if (!writes) kind = 'reads-only';
    else if (ids.size) kind = 'reserved-ids';
    else if (onlyFlagWrites) kind = 'installation-wide';
    else kind = 'shared-writer';
    if (kind === 'reserved-ids') for (const id of ids) reservedBy.set(id, [...(reservedBy.get(id) ?? []), f]);
    return { spec: f, kind, reserved: [...ids] };
  });
  const collisions = [...reservedBy.entries()].filter(([, specs]) => specs.length > 1).map(([id, specs]) => ({ id, specs }));
  const of = (k) => rows.filter((r) => r.kind === k).map((r) => r.spec);
  return {
    total: rows.length, ownCompany: of('own-company').length, signInServer: of('sign-in-server').length, reservedIds: of('reserved-ids').length,
    readsOnly: of('reads-only'), installationWide: of('installation-wide'), shared: of('shared-writer'), collisions,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = audit();
  if (process.argv.includes('--json')) console.log(JSON.stringify(a, null, 1));
  else {
    console.log(`E2E isolation: ${a.total} specs; ${a.ownCompany} make their own company, ${a.signInServer} use their own people on the sign-in server, ${a.reservedIds} work in company ids reserved for them, ${a.readsOnly.length} only read company 1, ${a.installationWide.length} change installation-wide settings, ${a.shared.length} write into the shared company 1.`);
    for (const s of a.installationWide) console.log(`  installation-wide  ${s}`);
    for (const s of a.shared) console.log(`  shared writer      ${s}`);
    for (const c of a.collisions) console.log(`  COLLISION company ${c.id} reserved by ${c.specs.join(', ')}`);
  }
  const max = process.argv.includes('--max') ? Number(process.argv[process.argv.indexOf('--max') + 1]) : null;
  if (a.collisions.length) { console.error('E2E isolation FAILED: two specs reserve the same company id.'); process.exit(1); }
  if (max != null && a.shared.length > max) { console.error(`E2E isolation FAILED: ${a.shared.length} specs write into company 1, more than the ${max} allowed. Give the spec its own company (e2e/fixtures.js isolatedCompany).`); process.exit(1); }
}
