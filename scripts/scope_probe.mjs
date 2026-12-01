#!/usr/bin/env node
// npm run erp:scope-probe -- [--db data/e2e.sqlite] [--out reports/scope-probe.json] [--reads-only] [--only <route regex>] [--fresh]
// Cross-company probe (audit AUD-DEF-012/013, remediation step 0.2). On a scratch copy of a populated database (by default the one the
// E2E run leaves behind), a brand-new company is created and a person of it, holding every internal role with every feature on, asks:
//  - every GET route with one `:id` parameter, for ids 1, 2 and 3 (records of other companies in a populated database);
//  - every GET list route without parameters (a new company owns nothing, so a list must be empty or hold installation-wide rows only).
// A detail answer of 200 with data is a leak unless the route is in ALLOWED below (installation-wide records, company_id NULL).
// A list row whose companyId names another company is a leak. Exit 1 on any leak. The source database is only read (VACUUM INTO).
// PACK-46: then every write route (POST, PUT, PATCH, DELETE) with path parameters, every parameter set to 1, 2 and 3, first with an
// empty body and then with a reason. Triggers on every table with a company_id column record any row of another company that the
// request inserted, changed or deleted: that is a write leak, whatever the status code. A 2xx answer whose data names another company
// is a leak too. `--reads-only` skips the write stage. Routes that act on the installation itself (backup, restore, deploy) are skipped.
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const source = resolve(root, opt('db', 'data/e2e.sqlite'));
const out = resolve(root, opt('out', 'reports/scope-probe.json'));

/** Routes that answer installation-wide records (company_id NULL) or a check result about nobody; reviewed 2026-11-24. */
export const ALLOWED = Object.freeze({
  '/api/v1/core/jobs/:id': 'system jobs are installation-wide (core_jobs.company_id NULL)',
  '/api/v1/fin/posting-rules/:id': 'the standard posting rules are installation-wide templates (company_id NULL)',
  '/api/v1/iam/roles/:id': 'the system roles are installation-wide',
  '/api/v1/pay/statutory-params/:id': 'statutory rates are national (company_id NULL)',
  '/api/v1/tpl/templates/:id': 'the standard document templates are installation-wide',
  '/api/v1/admin/archive/erasures/check/:id': 'answers "no such employee" for a person outside the company: no data',
});

/** Write routes not probed: they act on the installation (files, the database itself) rather than on one company's records. */
export const WRITE_SKIP = /\/(backups?|restore|deploy|deployments|rollback|maintenance|shutdown|blue-?green)(\/|$)/;

/** PACK-46: triggers that log every insert, update or delete of a row belonging to a company other than `own`. */
export function armTriggers(db, own) {
  db.exec("CREATE TABLE IF NOT EXISTS scope_probe_ctx (route TEXT); DELETE FROM scope_probe_ctx; INSERT INTO scope_probe_ctx VALUES ('');");
  db.exec('CREATE TABLE IF NOT EXISTS scope_probe_writes (route TEXT, tbl TEXT, op TEXT, row_id INTEGER, company_id INTEGER)');
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'scope_probe_%'").all().map((r) => r.name)
    .filter((t) => db.prepare(`SELECT 1 FROM pragma_table_info('${t}') WHERE name = 'company_id'`).get());
  for (const t of tables) {
    for (const [op, ref] of [['INSERT', 'NEW'], ['UPDATE', 'OLD'], ['DELETE', 'OLD']]) {
      db.exec(`CREATE TEMP TRIGGER IF NOT EXISTS "sp_${t}_${op}" AFTER ${op} ON main."${t}" WHEN ${ref}.company_id IS NOT NULL AND ${ref}.company_id <> ${Number(own)}
        BEGIN INSERT INTO scope_probe_writes VALUES ((SELECT route FROM scope_probe_ctx), '${t}', '${op}', ${ref}.rowid, ${ref}.company_id); END`);
    }
    db.exec(`CREATE TEMP TRIGGER IF NOT EXISTS "sp_${t}_own" AFTER INSERT ON main."${t}" WHEN NEW.company_id = ${Number(own)}
      BEGIN INSERT INTO scope_probe_writes VALUES ((SELECT route FROM scope_probe_ctx), '${t}', 'OWN_INSERT', NEW.rowid, NEW.company_id); END`);
    // a change to an installation-wide row (company_id NULL) is not a leak, but it reaches every company: listed for review
    for (const op of ['UPDATE', 'DELETE']) {
      db.exec(`CREATE TEMP TRIGGER IF NOT EXISTS "sp_${t}_${op}_shared" AFTER ${op} ON main."${t}" WHEN OLD.company_id IS NULL
        BEGIN INSERT INTO scope_probe_writes VALUES ((SELECT route FROM scope_probe_ctx), '${t}', 'SHARED_${op}', OLD.rowid, NULL); END`);
    }
  }
  return tables.length;
}

const hasData = (d) => d != null && !(Array.isArray(d) && d.length === 0) && !(typeof d === 'object' && !Array.isArray(d) && Array.isArray(d.rows) && d.rows.length === 0 && Object.keys(d).length <= 2);

export async function probe(file, { log = console.log, readsOnly = false, only = null } = {}) {
  const { createApp } = await import('../src/server/app.js');
  await import('../src/server/modules/registry.js');
  const { loadConfig } = await import('../src/server/platform/config/index.js');
  const { ROUTE_POLICY } = await import('../src/server/platform/security/route-policy.js');
  const { TEMPLATE_PERMISSIONS } = await import('../src/server/platform/authz/templates.js');
  const { securityOf } = await import('../src/server/platform/security/index.js');
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = OFF');
  const z = Number(db.prepare("INSERT INTO org_companies (code, legal_name, short_name, created_by) VALUES ('SCOPEPROBE', 'Scope Probe', 'Probe', 'scope-probe') RETURNING id").get().id);
  for (const { key } of db.prepare('SELECT DISTINCT key FROM core_feature_flags WHERE company_id IS NULL').all()) db.prepare("INSERT OR IGNORE INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, ?, 'scope probe', 0, 1)").run(key, z);
  const roles = Object.keys(TEMPLATE_PERMISSIONS).filter((c) => !/^X-/.test(c)).join(',');
  const quiet = { info() {}, warn() {}, error() {}, debug() {}, child() { return quiet; } };
  const app = createApp({ config: loadConfig({ NODE_ENV: 'test', DATABASE_PATH: file, AUTH_MODE: 'dev-headers' }), db, logger: quiet });
  securityOf(db).limiter.suspend(true);
  const server = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const H = { 'x-erp-user': 'scope-probe', 'x-erp-roles': roles, 'x-erp-company': String(z) };
  const result = { company: z, detailRoutes: 0, listRoutes: 0, leaks: [], allowed: [] };
  armTriggers(db, z);
  const ctx = db.prepare('UPDATE scope_probe_ctx SET route = ?');
  const gets = ROUTE_POLICY.filter((r) => r.m === 'GET' && r.p.startsWith('/api/v1/') && r.g !== 'public' && (!only || only.test(r.p)));
  result.writeRoutes = 0; result.writeRequests = 0; result.writeStatus = {}; result.writeLeaks = []; result.writeAccepted = []; result.writeDecisive = 0; result.sharedWrites = []; result.writeInconclusive = [];
  result.writes = ROUTE_POLICY.filter((r) => r.m !== 'GET' && r.p.startsWith('/api/v1/') && r.g !== 'public' && r.p.includes(':') && !WRITE_SKIP.test(r.p) && (!only || only.test(r.p)));
  try {
    for (const r of gets.filter((x) => (x.p.match(/:/g) ?? []).length === 1 && /\/:id($|\/)/.test(x.p))) {
      result.detailRoutes += 1;
      for (const n of [1, 2, 3]) {
        const url = r.p.replace(':id', String(n));
        if (/export|pdf|print|download|content/.test(url)) continue;
        ctx.run(`GET ${r.p} ${n}`);
        const res = await fetch(base + url, { headers: H });
        const body = await res.json().catch(() => null);
        if (res.status !== 200 || !hasData(body?.data)) continue;
        // a route that makes the caller's own defaults on first use (the approval matrices) can answer a row it has just made for the
        // probe company: not a leak (D-904). The triggers log every row the request inserted for the probe company.
        if (db.prepare("SELECT 1 FROM scope_probe_writes WHERE route LIKE ? AND op = 'OWN_INSERT' AND row_id = ?").get(`GET ${r.p} %`, Number(body.data?.id))) continue;
        if (ALLOWED[r.p]) { if (!result.allowed.includes(r.p)) result.allowed.push(r.p); continue; }
        result.leaks.push({ kind: 'detail', route: r.p, id: n, sample: JSON.stringify(body.data).slice(0, 200) });
        break;
      }
    }
    for (const r of gets.filter((x) => !x.p.includes(':'))) {
      result.listRoutes += 1;
      const res = await fetch(base + r.p, { headers: H }); if (res.status !== 200) continue;
      const body = await res.json().catch(() => null); const d = body?.data;
      const rows = Array.isArray(d) ? d : Array.isArray(d?.rows) ? d.rows : Array.isArray(d?.items) ? d.items : [];
      const foreign = rows.filter((x) => x && typeof x === 'object' && ((x.companyId != null && x.companyId !== z) || (x.company_id != null && x.company_id !== z)));
      if (foreign.length) result.leaks.push({ kind: 'list', route: r.p, rows: foreign.length, sample: JSON.stringify(foreign[0]).slice(0, 200) });
    }
    if (!readsOnly) await probeWrites({ db, base, H, z, result, log });
  } finally {
    await new Promise((r) => server.close(r));
    db.close();
  }
  delete result.writes;
  log(`Scope probe: ${result.detailRoutes} detail routes x ids 1-3, ${result.listRoutes} list routes as a new company; ${result.allowed.length} allowed installation-wide routes; ${result.leaks.length} leak(s).`);
  if (!readsOnly) log(`Write probe: ${result.writeRoutes} write routes, ${result.writeRequests} requests (status ${JSON.stringify(result.writeStatus)}); ${result.writeDecisive} reached the record lookup, ${result.writeInconclusive.length} stopped at input validation (inconclusive); ${result.writeLeaks.length} write leak(s); ${result.writeAccepted.length} route(s) accepted a write without touching another company's rows (installation-wide or own records; listed in the report for review).`);
  if (!readsOnly) for (const w of result.sharedWrites) log(`  installation-wide row changed (review): ${w.method} ${w.route} -> ${w.op} ${w.table}`);
  for (const l of result.writeLeaks) log(`  WRITE LEAK ${l.method} ${l.route} (id ${l.id}, ${l.status}): ${l.detail}`);
  for (const l of result.leaks) log(`  LEAK ${l.kind} ${l.route}${l.id ? ` (id ${l.id})` : ''}: ${l.sample}`);
  return result;
}

/** PACK-46: the write stage. Deletes go last, so a leaking delete cannot hide a leak of another route on the same row. */
async function probeWrites({ db, base, H, z, result, log }) {
  const armed = armTriggers(db, z);
  const ctx = db.prepare('UPDATE scope_probe_ctx SET route = ?');
  const order = { POST: 0, PUT: 1, PATCH: 1, DELETE: 2 };
  const routes = [...result.writes].sort((a, b) => order[a.m] - order[b.m]);
  log(`Write probe: ${armed} tables with company_id watched, ${routes.length} routes.`);
  const bodies = [{}, { reason: 'Scope probe: this record belongs to another company', comment: 'scope probe', remarks: 'scope probe', version: 1 }];
  for (const r of routes) {
    result.writeRoutes += 1;
    let decisive = false;
    for (const n of [1, 2, 3]) {
      const url = r.p.replace(/:[A-Za-z_]+/g, String(n));
      const tag = `${r.m} ${r.p} ${n}`;
      let leaked = false;
      for (const body of bodies) {
        ctx.run(tag);
        let res = null; let json = null;
        try {
          res = await fetch(base + url, { method: r.m, headers: { ...H, 'content-type': 'application/json', 'idempotency-key': `sp-${result.writeRequests}-${Math.random().toString(36).slice(2)}` }, body: r.m === 'DELETE' ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
          json = await res.json().catch(() => null);
        } catch { result.writeStatus.error = (result.writeStatus.error ?? 0) + 1; }
        result.writeRequests += 1;
        if (res) result.writeStatus[res.status] = (result.writeStatus[res.status] ?? 0) + 1;
        // a 404, 403 or 409 means the request reached the record lookup; a 400 or 422 may have stopped at validation first
        if (res && ![400, 422].includes(res.status)) decisive = true;
        const all = db.prepare('SELECT tbl, op, row_id, company_id FROM scope_probe_writes WHERE route = ?').all(tag);
        const touched = all.filter((t) => !t.op.startsWith('SHARED_') && t.op !== 'OWN_INSERT');
        for (const t of all.filter((x) => x.op.startsWith('SHARED_'))) if (!result.sharedWrites.some((w) => w.route === r.p && w.table === t.tbl)) result.sharedWrites.push({ method: r.m, route: r.p, table: t.tbl, op: t.op.slice(7) });
        const foreignData = res && res.status < 300 && /"company_?[iI]d":\s*(\d+)/g.exec(JSON.stringify(json?.data ?? null));
        if (touched.length) {
          result.writeLeaks.push({ method: r.m, route: r.p, id: n, status: res?.status ?? 'error', detail: `${touched.length} row(s) of another company written: ${touched.slice(0, 3).map((t) => `${t.op} ${t.tbl}#${t.row_id} (company ${t.company_id})`).join(', ')}` });
          leaked = true;
        } else if (foreignData && Number(foreignData[1]) !== z) {
          result.writeLeaks.push({ method: r.m, route: r.p, id: n, status: res.status, detail: `the answer names company ${foreignData[1]}: ${JSON.stringify(json.data).slice(0, 160)}` });
          leaked = true;
        }
        if (!leaked && res && res.status < 300 && !result.writeAccepted.some((a) => a.route === r.p && a.method === r.m)) result.writeAccepted.push({ method: r.m, route: r.p, id: n, status: res.status });
        if (leaked || !res || ![400, 422].includes(res.status) || r.m === 'DELETE') break;
      }
      if (leaked) break;
    }
    if (decisive) result.writeDecisive += 1; else result.writeInconclusive.push(`${r.m} ${r.p}`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const fresh = args.includes('--fresh');
  if (!fresh && !existsSync(source)) { console.log(`Scope probe skipped: no populated database at ${source} (run the E2E suite first).`); process.exit(0); }
  const dir = mkdtempSync(join(tmpdir(), 'scope-probe-'));
  const copy = join(dir, 'probe.sqlite');
  if (fresh) {
    // PACK-46: a freshly migrated database (company 1 and its reference data), so the quick regression probes reads and writes without E2E
    const { migrateUp } = await import('../src/server/platform/db/index.js');
    const db = new DatabaseSync(copy); migrateUp(db); db.close();
  } else {
    const src = new DatabaseSync(source, { readOnly: true });
    src.exec(`VACUUM INTO '${copy.replaceAll("'", "''")}'`);
    src.close();
  }
  let code;
  try {
    const result = await probe(copy, { readsOnly: args.includes('--reads-only'), only: opt('only') ? new RegExp(opt('only')) : null });
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, `${JSON.stringify(result, null, 1)}\n`);
    code = result.leaks.length || result.writeLeaks.length ? 1 : 0;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  process.exit(code);
}
