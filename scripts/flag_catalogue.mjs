#!/usr/bin/env node
// PACK-70 (ADR-824): the catalogue of the feature flags and its check.
//
//   node scripts/flag_catalogue.mjs --write   rebuild src/server/modules/core/feature-flags/catalogue.json and docs/erp/FLAGS.md
//   node scripts/flag_catalogue.mjs --check   (CI, regression stage `flag-check`) fail when the catalogue is stale or inconsistent
//
// For every flag the code reads (src/server, src/client) the catalogue gives: the owner part (ff.<m>.pNNNN -> part NN.NN, ff.<m>.packNN ->
// PACK-NN), its title and status from docs/erp/PROGRESS.csv, its description and its default per environment as the migrations seed it,
// the migration that introduced it, the flags it depends on, its go-live setting (ON, PILOT, OFF) and whether it is still read at all.
//
// Dependencies: a part flag depends on the flags of the parts its part depends on (PROGRESS.csv depends_on); a pack flag depends on the
// part flags of its module read in the same source files; `extraDeps` adds what neither shows.
// Go-live: an entry whose decision is PROPOSED is computed by the rules below every run; the owner approves it by setting
// `decision: "APPROVED"` (and may change goLive), after which the value is kept and only checked.
// Checks: every flag read is catalogued and seeded with its default row (else it can never be switched on: D-956); dependencies exist and
// have no cycle; a flag ON at go-live depends only on flags ON; a PILOT flag on no flag OFF; the catalogue and FLAGS.md are current.
import { readFileSync, readdirSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { migrateUp } from '../src/server/platform/db/index.js';

const ROOT = new URL('..', import.meta.url).pathname;
const CAT = join(ROOT, 'src/server/modules/core/feature-flags/catalogue.json');
const DOC = join(ROOT, 'docs/erp/FLAGS.md');
const mode = process.argv.includes('--write') ? 'write' : 'check';
const KEY = /(?<![A-Za-z0-9_.$])ff\.[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*(?![A-Za-z0-9_(.])/g;
// UI uplift, security hardening and defect-fix packs: part of the product, ON at go-live; every other pack is a capability a company opts into
const ON_PACKS = new Set(['ff.ui.pack07', 'ff.forms.pack09', 'ff.list.pack10', 'ff.ui.pack11', 'ff.charts.pack12', 'ff.fixes.pack28', 'ff.fixes.pack29', 'ff.iam.pack46']);

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) { if (!['node_modules', 'locales', 'dist'].includes(e.name)) walk(p, out); } else if (/\.(m?js|jsx)$/.test(e.name)) out.push(p);
  }
  return out;
}

// ---- the facts -----------------------------------------------------------------------------------------------------------------------
const files = [...walk(join(ROOT, 'src/server')), ...walk(join(ROOT, 'src/client'))].filter((f) => !f.endsWith('catalogue.json')).sort();
const used = new Map(); // key -> { server: Set(file), client: Set(file) }
for (const f of files) {
  const rel = f.slice(ROOT.length); const side = rel.startsWith('src/client') ? 'client' : 'server';
  for (const k of new Set(readFileSync(f, 'utf8').match(KEY) ?? [])) { if (!used.has(k)) used.set(k, { server: new Set(), client: new Set() }); used.get(k)[side].add(rel); }
}
const db = new DatabaseSync(':memory:'); db.exec('PRAGMA foreign_keys = ON;'); migrateUp(db);
const seeded = new Map();
for (const r of /** @type {any[]} */ (db.prepare('SELECT key, description, environment, company_id, enabled, default_enabled FROM core_feature_flags WHERE deleted_at IS NULL ORDER BY id').all())) {
  if (!seeded.has(r.key)) seeded.set(r.key, { description: null, base: null, env: {} });
  const s = seeded.get(r.key);
  if (r.environment) s.env[r.environment] = r.enabled === 1; else if (r.company_id == null) { s.base = r.default_enabled === 1; s.description = r.description; }
}
const introduced = new Map();
for (const f of readdirSync(join(ROOT, 'migrations')).filter((x) => x.endsWith('.up.sql')).sort()) for (const m of readFileSync(join(ROOT, 'migrations', f), 'utf8').matchAll(/'(ff\.[a-z0-9_]+\.[a-z0-9_.]+)'/g)) if (!introduced.has(m[1])) introduced.set(m[1], f.replace('.up.sql', ''));
const parseCsv = (text) => text.split(/\r?\n/).filter(Boolean).map((line) => { const out = []; let cur = ''; let q = false; for (let i = 0; i < line.length; i += 1) { const c = line[i]; if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i += 1; } else if (c === '"') q = false; else cur += c; } else if (c === '"') q = true; else if (c === ',') { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; });
const parts = new Map(parseCsv(readFileSync(join(ROOT, 'docs/erp/PROGRESS.csv'), 'utf8')).slice(1).filter((r) => /^[\d.]+$/.test(r[0])).map((r) => [r[1], { title: r[2], status: r[7], dependsOn: r[6].split(/\s+/).filter(Boolean) }]));

const partOf = (k) => {
  const m = /\.p(\d{4,5})$/.exec(k); if (m) { const d = m[1]; const id = d.length === 4 ? `${d.slice(0, 2)}.${d.slice(2)}` : `${d.slice(0, 3)}.${Number(d.slice(3))}`; return parts.has(id) ? id : null; }
  const p = /\.pack(\d+)$/.exec(k); return p ? `PACK-${p[1]}` : null;
};
const moduleOf = (k) => k.split('.')[1];

// ---- the entries ---------------------------------------------------------------------------------------------------------------------
const before = existsSync(CAT) ? JSON.parse(readFileSync(CAT, 'utf8')).flags ?? {} : {};
const keys = [...used.keys()].sort();
const flagsOfPart = new Map(); for (const k of keys) { const p = partOf(k); if (p && !p.startsWith('PACK')) { if (!flagsOfPart.has(p)) flagsOfPart.set(p, []); flagsOfPart.get(p).push(k); } }
const entries = {};
for (const k of keys) {
  const part = partOf(k); const p = part && parts.get(part); const u = used.get(k); const s = seeded.get(k); const prev = before[k] ?? {};
  let deps = [];
  if (p) deps = p.dependsOn.flatMap((q) => flagsOfPart.get(q) ?? []);
  else if (part?.startsWith('PACK')) { const mine = new Set([...u.server, ...u.client]); deps = keys.filter((o) => o !== k && /\.p\d{4,5}$/.test(o) && moduleOf(o) === moduleOf(k) && [...used.get(o).server, ...used.get(o).client].some((f) => mine.has(f))); }
  deps = [...new Set([...deps, ...(prev.extraDeps ?? [])])].filter((d) => d !== k).sort();
  const env = (e) => (s ? (s.env[e] ?? s.base ?? false) : false);
  entries[k] = {
    part: part ?? null, title: p?.title ?? null, partStatus: p?.status ?? null, description: s?.description ?? null,
    introducedBy: introduced.get(k) ?? null, seeded: Boolean(s && s.base != null),
    defaults: { development: env('development'), test: env('test'), staging: env('staging'), production: env('production') },
    readBy: { server: u.server.size, client: u.client.size },
    dependsOn: deps, ...(prev.extraDeps ? { extraDeps: prev.extraDeps } : {}),
    goLive: prev.decision === 'APPROVED' ? prev.goLive : null, decision: prev.decision === 'APPROVED' ? 'APPROVED' : 'PROPOSED',
    removable: false, note: prev.note ?? null,
  };
}
// seeded but read nowhere: kept in the catalogue as removable, so the clean-up is a decision on record
for (const [k, s] of [...seeded].sort()) if (!entries[k]) entries[k] = { part: partOf(k), title: parts.get(partOf(k))?.title ?? null, partStatus: parts.get(partOf(k))?.status ?? null, description: s.description, introducedBy: introduced.get(k) ?? null, seeded: s.base != null, defaults: { development: s.env.development ?? s.base ?? false, test: s.env.test ?? s.base ?? false, staging: s.env.staging ?? s.base ?? false, production: s.env.production ?? s.base ?? false }, readBy: { server: 0, client: 0 }, dependsOn: [], goLive: 'OFF', decision: before[k]?.decision === 'APPROVED' ? 'APPROVED' : 'PROPOSED', removable: true, note: before[k]?.note ?? 'Seeded but read nowhere in the code: remove its rows by a migration once the owner agrees.' };

// the proposed go-live of the PROPOSED entries, then held back until it is consistent with what it depends on
const propose = (k, e) => {
  if (e.removable) return 'OFF';
  if (ON_PACKS.has(k)) return 'ON';
  if (e.part?.startsWith('PACK') || !e.part) return 'PILOT';
  return e.partStatus === 'Ready for review' ? 'ON' : 'OFF';
};
for (const [k, e] of Object.entries(entries)) if (e.decision === 'PROPOSED') e.goLive = propose(k, e);
const rank = { OFF: 0, PILOT: 1, ON: 2 };
for (let changed = true; changed;) {
  changed = false;
  for (const e of Object.values(entries)) {
    if (e.decision !== 'PROPOSED') continue;
    const floor = Math.min(...e.dependsOn.map((d) => rank[entries[d]?.goLive ?? 'OFF']), 2);
    const want = e.goLive === 'ON' && floor < 2 ? (floor === 0 ? 'OFF' : 'PILOT') : e.goLive === 'PILOT' && floor === 0 ? 'OFF' : e.goLive;
    if (want !== e.goLive) { e.goLive = want; e.heldBy = e.dependsOn.filter((d) => rank[entries[d]?.goLive ?? 'OFF'] < rank[e.goLive === 'OFF' ? 'PILOT' : 'ON'] || rank[entries[d]?.goLive ?? 'OFF'] === 0); changed = true; }
  }
}
for (const e of Object.values(entries)) if (e.heldBy && !e.heldBy.length) delete e.heldBy;
const catalogue = { about: 'PACK-70 (ADR-824): generated by scripts/flag_catalogue.mjs --write; the owner approves an entry by setting decision to APPROVED. Do not edit the derived fields by hand.', flags: Object.fromEntries(Object.keys(entries).sort().map((k) => [k, entries[k]])) };

// ---- the checks ----------------------------------------------------------------------------------------------------------------------
const problems = [];
for (const [k, e] of Object.entries(catalogue.flags)) {
  if (!e.removable && !e.seeded) problems.push(`${k}: read by the code but no migration seeds its default row, so it can never be switched on (D-956)`);
  for (const d of e.dependsOn) if (!catalogue.flags[d]) problems.push(`${k}: depends on ${d}, which is not a flag of the catalogue`);
  for (const d of e.dependsOn) { const g = catalogue.flags[d]?.goLive; if (e.goLive === 'ON' && g !== 'ON') problems.push(`${k}: ON at go-live but depends on ${d} (${g})`); if (e.goLive === 'PILOT' && g === 'OFF') problems.push(`${k}: PILOT at go-live but depends on ${d} (OFF)`); }
  if (!['ON', 'PILOT', 'OFF'].includes(e.goLive)) problems.push(`${k}: go-live must be ON, PILOT or OFF`);
}
const seen = new Set(); const stack = new Set();
const visit = (k, path) => { if (stack.has(k)) { problems.push(`dependency cycle: ${[...path, k].join(' -> ')}`); return; } if (seen.has(k)) return; seen.add(k); stack.add(k); for (const d of catalogue.flags[k]?.dependsOn ?? []) visit(d, [...path, k]); stack.delete(k); };
for (const k of Object.keys(catalogue.flags)) visit(k, []);

// ---- FLAGS.md ------------------------------------------------------------------------------------------------------------------------
const all = Object.entries(catalogue.flags); const count = (f) => all.filter(([, e]) => f(e)).length;
const yn = (b) => (b ? 'on' : 'off');
const doc = [
  '# Feature flags: catalogue and go-live matrix',
  '',
  'Generated by `node scripts/flag_catalogue.mjs --write` from the code, the migrations and `docs/erp/PROGRESS.csv` (PACK-70, ADR-824). Do not edit by hand; the owner approves a go-live setting in `src/server/modules/core/feature-flags/catalogue.json` (`decision: "APPROVED"`). CI (`flag-check`) fails when this file or the catalogue is stale or inconsistent.',
  '',
  `- Flags read by the code: ${count((e) => !e.removable)}; seeded but read nowhere (removable): ${count((e) => e.removable)}.`,
  `- Go-live: ON ${count((e) => e.goLive === 'ON')}, PILOT (per company) ${count((e) => e.goLive === 'PILOT')}, OFF ${count((e) => e.goLive === 'OFF')}; held back by a dependency: ${count((e) => e.heldBy)}.`,
  `- Decisions: approved by the owner ${count((e) => e.decision === 'APPROVED')}, proposed ${count((e) => e.decision === 'PROPOSED')}.`,
  `- Seeded defaults: on in production ${count((e) => e.defaults.production)}, on in staging ${count((e) => e.defaults.staging)}, on in development ${count((e) => e.defaults.development)}, on in test ${count((e) => e.defaults.test)}.`,
  '',
  'Rules of the proposal: a part flag is ON when its part is Ready for review, OFF while it is In progress; UI-uplift, security and defect-fix packs are ON; other packs and unnumbered flags are PILOT (a company opts in); a flag is held back to the level of what it depends on. A flag that has been ON for every company for more than 60 days is a candidate to become code: the go-live matrix of the application lists them from the live data (`GET /api/v1/core/flags/go-live`).',
  '',
  '| Flag | Owner part | Part status | Introduced by | Defaults dev/test/staging/prod | Depends on | Go-live | Decision | Note |',
  '|---|---|---|---|---|---|---|---|---|',
  ...all.map(([k, e]) => `| \`${k}\` | ${e.part ?? '—'}${e.title ? ` ${e.title.replaceAll('|', '/')}` : ''} | ${e.partStatus ?? '—'} | ${e.introducedBy ?? '—'} | ${yn(e.defaults.development)}/${yn(e.defaults.test)}/${yn(e.defaults.staging)}/${yn(e.defaults.production)} | ${e.dependsOn.map((d) => `\`${d}\``).join(' ') || '—'} | ${e.goLive}${e.heldBy ? ` (held by ${e.heldBy.map((d) => `\`${d}\``).join(' ')})` : ''} | ${e.decision} | ${[e.removable ? 'removable' : '', e.note ?? ''].filter(Boolean).join(': ').replaceAll('|', '/')} |`),
  '',
].join('\n');
const catText = `${JSON.stringify(catalogue, null, 1)}\n`;

if (mode === 'write') {
  writeFileSync(CAT, catText); writeFileSync(DOC, doc);
  console.log(`Wrote the catalogue and docs/erp/FLAGS.md: ${all.length} flags; ${problems.length} problem(s).`);
  for (const p of problems) console.log(`  - ${p}`);
  process.exit(problems.length ? 1 : 0);
}
if (!existsSync(CAT) || readFileSync(CAT, 'utf8') !== catText) problems.push('the catalogue is stale: run node scripts/flag_catalogue.mjs --write and review the change');
if (!existsSync(DOC) || readFileSync(DOC, 'utf8') !== doc) problems.push('docs/erp/FLAGS.md is stale: run node scripts/flag_catalogue.mjs --write');
if (problems.length) { console.log(`Flag check FAILED: ${problems.length} problem(s).`); for (const p of problems) console.log(`  - ${p}`); process.exit(1); }
console.log(`Flag check OK: ${all.length} flags catalogued, seeded and consistent; ON ${count((e) => e.goLive === 'ON')}, PILOT ${count((e) => e.goLive === 'PILOT')}, OFF ${count((e) => e.goLive === 'OFF')}.`);
void statSync;
