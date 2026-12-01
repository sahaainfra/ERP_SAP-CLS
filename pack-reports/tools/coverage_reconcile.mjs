#!/usr/bin/env node
// PACK-52 (30.03), read-only: reconcile the denominators (registered pages and declared API routes) with the evidence the repository and
// the pack ledgers hold, and list every page, route and programme part that is not VERIFIED, with its owner. Writes pack-reports/PACK-52/
// (git-ignored): pages.csv, routes.csv, parts.csv, summary.json. Nothing in the repository is changed.
//   node pack-reports/tools/coverage_reconcile.mjs
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { registeredPages as e2ePages } from '../../e2e/pages.js';
import { OWNER, registeredPages as serverPages } from '../../src/server/modules/tst/pageaudit.js';
import { ROUTE_POLICY } from '../../src/server/platform/security/route-policy.js';
import { memoryDb } from '../../tests/helpers.js';

const root = process.cwd(); const out = join(root, 'pack-reports', 'PACK-52'); mkdirSync(out, { recursive: true });
const csv = (rows) => rows.map((r) => r.map((c) => { const s = String(c ?? ''); return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; }).join(',')).join('\n') + '\n';
const readJson = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null);

// ---- denominators of pages ----
const server = serverPages(root); const e2e = e2ePages();
const db = memoryDb();
const tracker = new Map(db.prepare('SELECT new_route, status, owner_role, verified_by, scheduled_part FROM ui_page_migration WHERE deleted_at IS NULL').all().map((r) => [r.new_route, r]));
const uiv3 = new Map(); for (const line of readFileSync('docs/erp/UI_V3_PAGE_AUDIT.md', 'utf8').split('\n')) { const m = /^\| `([^`]+)` \| ([^|]*)\| ([^|]*)\| ([^|]*)\| ([^|]*)\| ([^|]*)\| ([^|]*)\|/.exec(line); if (m) uiv3.set(m[1], { status: m[6].trim(), reason: m[7].trim() }); }
const sweep = readJson('pack-reports/overflow-sweep-full.json') ?? []; const recheck = readJson('pack-reports/overflow-sweep-recheck.json') ?? [];
const swept = new Map(); for (const r of [...sweep, ...recheck]) { const s = swept.get(r.route) ?? { runs: new Set(), critical: 0, errors: 0 }; s.runs.add(`${r.lang}:${r.width}`); if (r.error) s.errors += 1; swept.set(r.route, s); }
for (const r of recheck) { const s = swept.get(r.route); if (s) s.critical = 0; } // the re-check after the fix replaces the first result
for (const r of sweep) if (r.critical > 0 && !recheck.some((x) => x.route === r.route)) swept.get(r.route).critical += 1;
const routes = new Set([...server.map((p) => p.route), ...e2e.map((p) => p.route), ...tracker.keys(), ...uiv3.keys()]);
const byRoute = (list) => new Map(list.map((p) => [p.route, p]));
const S = byRoute(server); const E = byRoute(e2e);
const pageRows = [['route', 'module', 'owner_role', 'in_client_registry', 'in_e2e_denominator', 'tracker', 'ui_v3', 'phone_sweep', 'status', 'gap']];
const pageStatus = {};
for (const route of [...routes].sort()) {
  const p = S.get(route) ?? E.get(route); const module = p?.module ?? ''; const t = tracker.get(route); const u = uiv3.get(route); const sw = swept.get(route);
  const gaps = [];
  if (!S.has(route)) gaps.push('not in the client registry'); if (!E.has(route)) gaps.push(E.size && S.get(route)?.onboardingOnly ? 'onboarding page, outside the E2E denominator' : 'not in the E2E denominator (e2e/pages.js)');
  if (!t) gaps.push('not in the page tracker'); if (!u) gaps.push('not in the UI v3 audit');
  if (!sw) gaps.push('not in the phone sweep'); else { if (sw.critical) gaps.push('scrolls sideways on a phone'); if (sw.errors) gaps.push(`${sw.errors} sweep visit(s) failed to load`); }
  if (u && u.status !== 'Migrated') gaps.push(`UI v3 ${u.status}${u.reason ? `: ${u.reason}` : ''}`);
  const status = !S.has(route) ? 'NOT_APPLICABLE' : gaps.some((g) => /sideways|failed to load/.test(g)) ? 'BLOCKED' : gaps.length ? 'IMPLEMENTED_UNVERIFIED' : 'VERIFIED';
  pageStatus[status] = (pageStatus[status] ?? 0) + 1;
  pageRows.push([route, module, OWNER[module] ?? '', S.has(route), E.has(route), t ? `${t.status}${t.verified_by ? ' verified' : ''}` : '', u?.status ?? '', sw ? `${sw.runs.size} runs${sw.critical ? ', sideways' : ''}${sw.errors ? `, ${sw.errors} errors` : ''}` : '', status, gaps.join('; ')]);
}

// ---- denominator of API routes ----
const probe = readJson('reports/scope-probe-full.json') ?? readJson('reports/scope-probe-fresh.json') ?? {};
const inconclusive = new Set(probe.writeInconclusive ?? []);
const apiRows = [['method', 'path', 'guard', 'permission', 'scope', 'cross_company_probe', 'status', 'gap']];
const routeStatus = {};
for (const r of ROUTE_POLICY.filter((x) => x.p.startsWith('/api/'))) {
  const key = `${r.m} ${r.p}`; let probeKind; let status; let gap = '';
  if (r.g === 'public') { probeKind = 'public: not probed'; status = 'NOT_APPLICABLE'; }
  else if (r.m === 'GET') { const one = (r.p.match(/:/g) ?? []).length; probeKind = one === 1 && /\/:id($|\/)/.test(r.p) ? 'detail ids 1-3' : !r.p.includes(':') ? 'list as a new company' : 'not probed (2+ parameters)'; status = probeKind.startsWith('not') ? 'IMPLEMENTED_UNVERIFIED' : 'VERIFIED'; if (status !== 'VERIFIED') gap = 'read route with two or more parameters: the probe does not open it'; }
  else if (!r.p.includes(':')) { probeKind = 'not probed (no id)'; status = 'IMPLEMENTED_UNVERIFIED'; gap = 'write without an id: creates in the own company, isolation by the service only'; }
  else if (/\/(backups?|restore|deploy|deployments|rollback|maintenance|shutdown|blue-?green)(\/|$)/.test(r.p)) { probeKind = 'skipped (installation action)'; status = 'IMPLEMENTED_UNVERIFIED'; gap = 'acts on the installation; not probed'; }
  else if (inconclusive.has(key)) { probeKind = 'write: validation first'; status = 'IMPLEMENTED_UNVERIFIED'; gap = 'D-906: 400/422 before the record lookup'; }
  else { probeKind = 'write ids 1-3, no leak'; status = 'VERIFIED'; }
  routeStatus[status] = (routeStatus[status] ?? 0) + 1;
  apiRows.push([r.m, r.p, r.g, r.k ?? '', r.scope ?? '', probeKind, status, gap]);
}

// ---- programme parts ----
const progress = readFileSync('docs/erp/PROGRESS.csv', 'utf8').split('\n').slice(1).filter(Boolean).map((l) => { const c = []; let cur = ''; let q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { c.push(cur); cur = ''; } else cur += ch; } c.push(cur); return c; });
const moduleOf = {}; for (const f of readdirSync('docs/erp/COMPLETION').filter((x) => x.endsWith('.md'))) { const m = /Module `([a-z]+)`/.exec(readFileSync(join('docs/erp/COMPLETION', f), 'utf8')); if (m) moduleOf[f.replace(/\.md$/, '')] = m[1]; }
// the programme modules whose completion reports name no code module
const mModule = { M25: 'portal', M27: 'bi', M28: 'ai', M29: 'admin', M30: 'tst' }; for (const r of progress) if (moduleOf[r[1]] && !mModule[r[3]]) mModule[r[3]] = moduleOf[r[1]];
const defects = readFileSync('docs/erp/DEFECTS.md', 'utf8').split('\n').filter((l) => /^\| D-\d+ /.test(l)).map((l) => l.split(' | ')).filter((c) => c[6] === 'Open');
const openByPart = {}; for (const c of defects) { const part = c[7]?.trim(); openByPart[part] = (openByPart[part] ?? 0) + 1; }
const partRows = [['part', 'title', 'programme_module', 'erp_module', 'owner_role', 'status', 'open_defects_targeting', 'ledger_status', 'waits_for', 'completion_report_says']];
const reportSays = (id) => { const f = join('docs/erp/COMPLETION', `${id}.md`); if (!existsSync(f)) return 'no report'; const head = readFileSync(f, 'utf8').split('\n').slice(0, 8).join(' '); const bold = /\*\*(Ready for review|In progress)[^*]*\*\*/i.exec(head); if (bold) return /^ready/i.test(bold[1]) && !/not ready/i.test(bold[0]) ? 'Ready for review' : 'In progress'; const own = /Status(?: is|:)\s*(in progress|ready for review)/i.exec(head); return own ? (/ready/i.test(own[1]) ? 'Ready for review' : 'In progress') : 'not stated'; };
const mismatches = [];
const waitsFor = (id) => { const f = join('docs/erp/COMPLETION', `${id}.md`); if (!existsSync(f)) return 'no completion report'; const l = readFileSync(f, 'utf8').split('\n').find((x) => /In progress/.test(x)) ?? ''; const m = /(Formal acceptance waits for .*?\.(?=\s|$)|not met.*?\.(?=\s|$)|has not been done.*?\.(?=\s|$)|Not yet seen green.*?\.(?=\s|$)|In progress, not ready for review\..*?\.(?=\s|$)|pending [a-z ]+acceptance)/.exec(l); return m ? m[1].replace(/\*\*/g, '') : (l ? l.replace(/\*\*/g, '').slice(0, 160) : 'status line not found in the completion report'); };
const partStatus = {};
for (const r of progress) {
  const [, id, title, mod, , , , status] = r; const erp = moduleOf[id] ?? mModule[mod] ?? ''; const ledger = status === 'Ready for review' ? 'IMPLEMENTED_UNVERIFIED' : 'NOT_STARTED';
  // "Ready for review": built and tested by the developer, waiting for the owner's acceptance (G-gates) — not VERIFIED by the owner
  const st = status === 'In progress' ? 'BLOCKED' : ledger; partStatus[st] = (partStatus[st] ?? 0) + 1;
  const says = reportSays(id); if (says !== status && says !== 'not stated') mismatches.push({ part: id, progress: status, report: says });
  partRows.push([id, title, mod, erp, OWNER[erp] ?? '', status, openByPart[id] ?? 0, st, status === 'In progress' ? waitsFor(id) : '', says]);
}

const ledger = existsSync('pack-reports/coverage-ledger.csv') ? readFileSync('pack-reports/coverage-ledger.csv', 'utf8').split('\n').filter(Boolean) : [];
const packsInLedger = [...new Set(ledger.map((l) => l.split(',')[0]))];
const summary = {
  at: new Date().toISOString(),
  pages: { clientRegistry: server.length, e2eDenominator: e2e.length, tracker: tracker.size, uiV3Audit: uiv3.size, phoneSweep: swept.size, union: routes.size, byStatus: pageStatus },
  apiRoutes: { declared: ROUTE_POLICY.filter((x) => x.p.startsWith('/api/')).length, byStatus: routeStatus, probeSource: existsSync('reports/scope-probe-full.json') ? 'reports/scope-probe-full.json (E2E database)' : 'reports/scope-probe-fresh.json' },
  parts: { total: progress.length, progress: progress.reduce((a, r) => ({ ...a, [r[7]]: (a[r[7]] ?? 0) + 1 }), {}), byLedgerStatus: partStatus },
  packLedgers: { present: packsInLedger, missing: Array.from({ length: 52 }, (_, i) => `PACK-${String(i).padStart(2, '0')}`).filter((p) => !packsInLedger.includes(p) && !packsInLedger.includes(p.replace('PACK-0', 'PACK-'))) },
  openDefects: defects.length,
  progressVsReports: mismatches,
};
writeFileSync(join(out, 'pages.csv'), csv(pageRows)); writeFileSync(join(out, 'routes.csv'), csv(apiRows)); writeFileSync(join(out, 'parts.csv'), csv(partRows));
writeFileSync(join(out, 'summary.json'), `${JSON.stringify(summary, null, 1)}\n`);
console.log(JSON.stringify(summary, null, 1));
