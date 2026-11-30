#!/usr/bin/env node
// PACK-35: segregation-of-duties scan of the routes that move money or post to a ledger (maker is not the checker).
// A money document is normally created, submitted to the workflow engine and decided there; the engine refuses a decision by the person who
// raised the document at every step (src/server/platform/workflow/engine.js, BR-01) and a second decision by someone who decided an earlier
// step. This scan lists the routes that post, release, pay, certify or approve money WITHOUT going through a workflow decision (a direct
// action route) and, for each, finds where the handler stops the maker from also being the checker. A route with no such guard must be listed
// in docs/erp/SOD_EXCEPTIONS.json with the reason (for example: the money was approved earlier in a workflow; this step only executes it).
// Usage: node scripts/sod_scan.mjs [--json reports/sod-scan.json] [--md pack-reports/sod-scan.md]. Exit 1 when a route is neither guarded
// nor listed. Heuristic: the handler is found by its path in the module's route files, the service method by name; the guard by its words.
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { ROUTE_POLICY } = await import(join(ROOT, 'src/server/platform/security/route-policy.js'));

export const MONEY_KEY = /^(fin|pay|bill|ctr|sub|inv\.stock|hr\.(advance|claim|separation|loan)|proc\.(invoice|purchase_order|vendor_invoice|payment))\./;
export const MONEY_ACTION = /\.(post|release|disburse|pay|reverse|finalise|certify|confirm|approve|settle|sanction|authorise)$/;
/** Words that show the maker cannot be the checker here, or that the decision is the workflow engine's. */
export const GUARD = /SEGREGATION_OF_DUTIES|sodOf\(|\bsod\.(check|assert|enforce|act)|\bSOD\(|segregation of duties|engine\.act\(|workflowOf\(db\)\.act\(|wf\.act\(actor|(same\([^)]*actor\.user\)|(prepared|created|raised|submitted|requested|entered|counted)_by ?(===|!==) ?actor\.user|actor\.user ?(===|!==) ?\w+\.(prepared|created|raised|submitted|requested|entered|counted)_by)[^;]*(throw|forbidden|sod\b)/;

const keys = (k) => (Array.isArray(k) ? k : [k]).filter(Boolean);
export const moneyRoutes = (policy = ROUTE_POLICY) => policy.filter((r) => r.m !== 'GET' && keys(r.k).some((k) => MONEY_KEY.test(k) && MONEY_ACTION.test(k)));

function walk(dir, out = []) {
  for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p, out); else if (f.endsWith('.js')) out.push(p); }
  return out;
}
const FILES = walk(join(ROOT, 'src/server/modules')).map((p) => ({ p, text: readFileSync(p, 'utf8') }));

/** Where the route is registered: the path below the module's mount, as written in a route file, with the handler's statement. */
function findHandler(route) {
  const parts = route.p.replace(/^\/api\/v1\/[^/]+/, '').split('/').filter(Boolean);
  for (let n = parts.length; n >= 1; n -= 1) {
    const tail = `/${parts.slice(parts.length - n).join('/')}`;
    const re = new RegExp(`\\.${route.m.toLowerCase()}\\(\\s*['\`]([^'\`]*${tail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})['\`]`);
    for (const f of FILES) {
      const lines = f.text.split('\n');
      for (let i = 0; i < lines.length; i += 1) if (re.test(lines[i])) return { file: f.p, line: i + 1, text: lines.slice(i, i + 4).join('\n') };
    }
  }
  return null;
}
/** From a method's first line to the line before the next method that takes an actor (at most 80 lines). */
const NEXT_METHOD = /^\s*(async\s+)?[A-Za-z_$][\w$]*\s*(:\s*(async\s*)?(function\s*)?)?\(\s*actor\b[^)]*\)\s*\{/;
function bodyFrom(lines, i) { const out = [lines[i]]; for (let k = i + 1; k < Math.min(lines.length, i + 80); k += 1) { if (NEXT_METHOD.test(lines[k])) break; out.push(lines[k]); } return out; }
/** The body of a service method named `name` in the module folder (the first definition found), up to 80 lines. */
function methodBody(dir, name) {
  const own = new RegExp(`(^|[\\s{,.])(async\\s+)?${name}\\s*(:\\s*(async\\s*)?(function\\s*)?)?\\(\\s*actor\\b`);
  const hits = [];
  for (const f of FILES.filter((x) => x.p.startsWith(dir))) {
    const lines = f.text.split('\n');
    for (let i = 0; i < lines.length; i += 1) if (own.test(lines[i]) && !/\.(get|post|put|patch|delete)\(/.test(lines[i]) && !/\breq\.actor\b/.test(lines[i])) hits.push({ file: f.p, line: i + 1, lines: bodyFrom(lines, i) });
  }
  if (hits.length === 1) return hits[0];
  if (hits.length > 1) return { ambiguous: hits.length };
  const def = new RegExp(`(^|[\\s{,])(async\\s+)?${name}\\s*\\(([^)]*)\\)\\s*\\{|(const|function)\\s+${name}\\b`);
  for (const f of FILES.filter((x) => x.p.startsWith(dir))) {
    const lines = f.text.split('\n');
    for (let i = 0; i < lines.length; i += 1) if (def.test(lines[i]) && !/\.(get|post|put|patch|delete)\(/.test(lines[i])) return { file: f.p, line: i + 1, lines: lines.slice(i, i + 80) };
  }
  return null;
}

export function scan({ exceptions = readExceptions() } = {}) {
  const rows = [];
  for (const r of moneyRoutes()) {
    const id = `${r.m} ${r.p}`;
    const h = findHandler(r);
    let status = 'UNVERIFIED'; let evidence = null; let method = null;
    if (h) {
      const call = [...h.text.matchAll(/\b([A-Za-z_$][\w$]*)\.([A-Za-z_$][\w$]*)\(\s*(req\.actor|actor)/g)].map((m) => m[2]).find((x) => !['get', 'post', 'put', 'patch', 'delete'].includes(x));
      method = call ?? null;
      const inline = h.text.split('\n').findIndex((l) => GUARD.test(l));
      if (inline >= 0) { status = 'GUARDED'; evidence = `${relative(ROOT, h.file)}:${h.line + inline}`; }
      else if (call) {
        const b = methodBody(dirname(h.file), call);
        if (b?.ambiguous) evidence = `${call}() is defined ${b.ambiguous} times in the module: review it and list it in the register`;
        else if (b) { const k = b.lines.findIndex((l) => GUARD.test(l)); if (k >= 0) { status = 'GUARDED'; evidence = `${relative(ROOT, b.file)}:${b.line + k}`; } else evidence = `${relative(ROOT, b.file)}:${b.line} (no guard in the method)`; }
      }
    }
    const ex = exceptions[id];
    if (ex) {
      const bad = evidenceProblem(ex);
      status = bad ? 'UNVERIFIED' : 'EXCEPTION'; evidence = ex.evidence ?? evidence;
      rows.push({ route: id, permission: keys(r.k).join(' | '), handler: h ? `${relative(ROOT, h.file)}:${h.line}` : null, method, status, evidence, kind: ex.kind, reason: bad ? `register entry is not valid: ${bad}` : ex.reason });
      continue;
    }
    rows.push({ route: id, permission: keys(r.k).join(' | '), handler: h ? `${relative(ROOT, h.file)}:${h.line}` : null, method, status, evidence, kind: status === 'GUARDED' ? 'GUARDED' : null, reason: null });
  }
  const live = new Set(rows.map((x) => x.route));
  for (const id of Object.keys(exceptions)) if (!live.has(id)) rows.push({ route: id, permission: null, handler: null, method: null, status: 'STALE', evidence: exceptions[id].evidence ?? null, kind: exceptions[id].kind, reason: 'listed in the register but not a direct money route any more: remove the entry' });
  return rows;
}
const KINDS = new Set(['GUARDED', 'APPROVED_UPSTREAM', 'COUNTERPART', 'NOT_A_MONEY_DECISION']);
/** A register entry must name a known kind, give a reason and point at a line that exists. */
function evidenceProblem(ex) {
  if (!KINDS.has(ex.kind)) return `unknown kind ${ex.kind}`;
  if (!String(ex.reason ?? '').trim()) return 'no reason';
  const m = /^(.+):(\d+)$/.exec(String(ex.evidence ?? '')); if (!m) return 'no evidence file:line';
  const file = join(ROOT, m[1]); if (!existsSync(file)) return `${m[1]} does not exist`;
  if (Number(m[2]) > readFileSync(file, 'utf8').split('\n').length) return `${ex.evidence} is past the end of the file`;
  return null;
}
export function readExceptions(file = join(ROOT, 'docs/erp/SOD_EXCEPTIONS.json')) {
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).exceptions ?? {} : {};
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const rows = scan(); const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
  const count = (s) => rows.filter((x) => x.status === s).length;
  const md = [`# SoD scan of money-posting routes (PACK-35)`, '', `${rows.length} direct money routes: ${count('GUARDED')} guarded, ${count('EXCEPTION')} listed exceptions, ${count('UNVERIFIED')} unverified, ${count('STALE')} stale register entries.`, '',
    '| Route | Permission | Status | Kind | Evidence | Reason |', '|---|---|---|---|---|---|', ...rows.map((x) => `| \`${x.route}\` | ${x.permission ?? ''} | ${x.status} | ${x.kind ?? ''} | ${x.evidence ?? x.handler ?? 'handler not found'} | ${x.reason ?? ''} |`)].join('\n');
  for (const [flag, body] of [['--json', JSON.stringify({ rows }, null, 2)], ['--md', md]]) { const f = arg(flag); if (f) { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, `${body}\n`); } }
  console.log(md);
  process.exit(count('UNVERIFIED') || count('STALE') ? 1 : 0);
}
