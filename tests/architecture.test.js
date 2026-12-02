import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MODULES } from '../src/server/modules/registry.js';
import { ERROR_CODES } from '../src/server/platform/http/errors.js';
import { ROOT } from '../src/server/platform/db/index.js';
import { startApi } from './helpers.js';

let api;
before(async () => {
  api = await startApi();
});
after(() => api.close());

const GUIDE = '/api/v1/core/architecture';

test('AC-06 the architecture guide is for SYSADM and ITADM only', async () => {
  for (const roles of ['SYSADM', 'ITADM']) assert.equal((await api.call('GET', GUIDE, { roles })).status, 200, roles);
  assert.equal((await api.call('GET', GUIDE, { roles: 'PM' })).status, 403);
  assert.equal((await api.call('GET', GUIDE, { user: null })).status, 401);
});

test('the guide serves the markdown, the module map, the error codes and the pagination contract', async () => {
  const d = (await api.call('GET', GUIDE, { roles: 'ITADM' })).json.data;
  assert.match(d.markdown, /^# Architecture and API conventions/);
  assert.deepEqual(d.modules.map((m) => m.code), MODULES.map((m) => m.code));
  assert.ok(d.modules[0].resources.includes('feature-flags'));
  assert.ok(!('mount' in d.modules[0]), 'functions never reach the client');
  assert.deepEqual(d.errorCodes, ERROR_CODES);
  assert.equal(d.pagination.limits.maxPageSize, 200);
  assert.match(d.pagination.response, /meta/);
});

test('AC-01 the folder structure in the guide matches the repository', () => {
  const guide = readFileSync(join(ROOT, 'docs', 'erp', 'ARCHITECTURE.md'), 'utf8');
  for (const dir of readdirSync(join(ROOT, 'src', 'server', 'platform'))) assert.ok(guide.includes(`platform/${dir}`), `guide mentions platform/${dir}`);
  for (const m of MODULES) {
    assert.ok(guide.includes(`modules/${m.code}`), `guide mentions modules/${m.code}`);
    const files = readdirSync(join(ROOT, 'src', 'server', 'modules', m.code));
    assert.ok(files.includes('index.js'), 'a module has an index.js that mounts it');
  }
});

test('BR-01 controllers hold no SQL and no business rules: no database access outside repositories and services', () => {
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
  for (const file of walk(join(ROOT, 'src', 'server', 'modules')).filter((f) => /(controller|routes|validators)\.js$/.test(f))) {
    const text = readFileSync(file, 'utf8');
    assert.ok(!/\.prepare\(|\.exec\(|SELECT |INSERT |UPDATE /.test(text), `${file} must not touch the database`);
  }
});

// Audit AUD-DEF-003: most modules keep SQL in services (there are 11 repository files) and some in the mount file (modules/<m>/index.js: job
// handlers, event consumers, routes declared in place). Moving it is planned work; until then the mount files may not gain database calls.
// Lower a number when SQL moves out; never raise it (put new SQL in a service or repository instead).
// PACK-71 (ADR-825): 440 -> 2. The mount files call their statements by name from modules/<m>/repository.js (mountSql) and the generic record
// reads from platform/db/records.js. The two left in portal are not database calls (a RegExp exec and service.prepare()), counted by the pattern.
const MOUNT_SQL_CEILING = Object.freeze({ portal: 2 });
test('BR-01 the mount file of a module does not gain database calls (audit AUD-DEF-003)', () => {
  const over = [];
  for (const dir of readdirSync(join(ROOT, 'src', 'server', 'modules'))) {
    let text; try { text = readFileSync(join(ROOT, 'src', 'server', 'modules', dir, 'index.js'), 'utf8'); } catch { continue; }
    const n = (text.match(/\.prepare\(|\.exec\(/g) ?? []).length;
    if (n > (MOUNT_SQL_CEILING[dir] ?? 0)) over.push(`modules/${dir}/index.js: ${n} database calls, ceiling ${MOUNT_SQL_CEILING[dir] ?? 0}`);
  }
  assert.deepEqual(over, []);
});

// PACK-71: a mount file names its statements; every name exists in its repository, and no statement there is left unused
test('BR-01 every statement a mount file calls by name exists in its repository.js, and none there is unused (PACK-71)', async () => {
  const problems = [];
  for (const dir of readdirSync(join(ROOT, 'src', 'server', 'modules'))) {
    let idx; try { idx = readFileSync(join(ROOT, 'src', 'server', 'modules', dir, 'index.js'), 'utf8'); } catch { continue; }
    const used = [...idx.matchAll(/mountSql\.(?:get|all|run|iterate|statement)\(db, '([^']+)'/g)].map((m) => m[1]);
    if (!used.length) continue;
    const { mountSql } = await import(`../src/server/modules/${dir}/repository.js`);
    const names = new Set(mountSql.names());
    for (const n of used) if (!names.has(n)) problems.push(`${dir}: index.js calls "${n}", which repository.js does not have`);
    for (const n of names) if (!used.includes(n)) problems.push(`${dir}: repository.js has "${n}", which index.js never calls`);
  }
  assert.deepEqual(problems, []);
});

test('the shared record reads put only plain identifiers into SQL and bind every value (PACK-71)', async () => {
  const { records } = await import('../src/server/platform/db/records.js');
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE t_docs (id INTEGER PRIMARY KEY, company_id INTEGER, org_project_id INTEGER, doc_no TEXT, code TEXT, status TEXT, dpr_id INTEGER, deleted_at TEXT)');
  const ins = db.prepare('INSERT INTO t_docs (id, company_id, org_project_id, doc_no, code, status, dpr_id, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  ins.run(1, 1, 10, 'MB-001', 'X1', 'DRAFT', 7, null); ins.run(2, 1, 10, 'MB-002', 'X2', 'DONE', 7, '2026-12-01'); ins.run(3, 2, 20, 'MB-003', 'Y1', 'DRAFT', 7, null);
  assert.equal(records.byId(db, 't_docs', 3).company_id, 2);
  assert.equal(records.ofCompany(db, 't_docs', 2, 1).doc_no, 'MB-002', 'deleted rows count for ofCompany');
  assert.equal(records.liveOfCompany(db, 't_docs', 2, 1), undefined, 'not for liveOfCompany');
  assert.equal(records.liveOfCompany(db, 't_docs', 3, 1), undefined, 'another company is not found');
  assert.deepEqual({ ...records.liveColumnsOfCompany(db, 't_docs', 'company_id, org_project_id,status', 1, 1) }, { company_id: 1, org_project_id: 10, status: 'DRAFT' });
  assert.deepEqual(records.idsLike(db, 't_docs', 'doc_no', 1, '%MB%', 10).map((r) => r.id), [1]);
  assert.deepEqual(records.idsLikeAny(db, 't_docs', ['doc_no', 'code'], 1, '%X1%', 10).map((r) => r.id), [1]);
  assert.deepEqual(records.idsOfProject(db, 't_docs', 'org_project_id', 1, 10, 10).map((r) => r.id), [1]);
  assert.equal(records.countLive(db, 't_docs', 'dpr_id', 7), 2);
  assert.deepEqual(records.idsLike(db, 't_docs', 'doc_no', 1, "%' OR 1=1 --", 10), [], 'a value is bound, never spliced');
  for (const bad of ['t_docs; DROP TABLE t_docs', 'T_DOCS', 't-docs', '', 'x y']) assert.throws(() => records.byId(db, bad, 1), /Not a table or column name/, bad);
  assert.throws(() => records.idsLike(db, 't_docs', 'doc_no) OR (1', 1, '%', 1), /Not a table or column name/);
  assert.throws(() => records.liveColumnsOfCompany(db, 't_docs', 'id, (SELECT 1)', 1, 1), /Not a table or column name/);
  assert.ok(records.byId(db, 't_docs', 1), 'the table is still there');
});

test('BR-02 no list endpoint can return an unbounded page', async () => {
  const r = await api.call('GET', '/api/v1/core/feature-flags?pageSize=201', { roles: 'SYSADM' });
  assert.equal(r.status, 400);
  const ok = await api.call('GET', '/api/v1/core/feature-flags?pageSize=200', { roles: 'SYSADM' });
  assert.equal(ok.json.meta.pageSize, 200);
});

test('BR-02 no request validator lets a page be larger than 200 rows (audit AUD-DEF-011)', () => {
  const over = [];
  const base = join(ROOT, 'src', 'server', 'modules');
  for (const dir of readdirSync(base)) {
    let files; try { files = readdirSync(join(base, dir)); } catch { continue; }
    for (const f of files.filter((x) => /validators?\.js$/.test(x))) {
      const text = readFileSync(join(base, dir, f), 'utf8');
      for (const m of text.matchAll(/pageSize:\s*z[^,}]*?\.max\((\d+)\)/g)) if (Number(m[1]) > 200) over.push(`${dir}/${f}: pageSize max ${m[1]}`);
    }
  }
  assert.deepEqual(over, []);
});

test('the list endpoint now also sorts and filters through the shared helper, and rejects unknown columns', async () => {
  const sorted = await api.call('GET', '/api/v1/core/feature-flags?sort=-key&pageSize=3', { roles: 'SYSADM' });
  const keys = sorted.json.data.map((r) => r.key);
  assert.deepEqual(keys, [...keys].sort().reverse());
  const filtered = await api.call('GET', '/api/v1/core/feature-flags?filter[environment]=test', { roles: 'SYSADM' });
  assert.ok(filtered.json.data.length > 0 && filtered.json.data.every((r) => r.environment === 'test'));
  assert.equal((await api.call('GET', '/api/v1/core/feature-flags?sort=remarks', { roles: 'SYSADM' })).status, 400);
  assert.equal((await api.call('GET', '/api/v1/core/feature-flags?filter[remarks]=x', { roles: 'SYSADM' })).status, 400);
});

test('service-level guard: calling a service without the permission is refused even without HTTP', async () => {
  const { createFlagService } = await import('../src/server/modules/core/feature-flags/service.js');
  const { memoryDb } = await import('./helpers.js');
  const svc = createFlagService({ db: memoryDb(), environment: 'test' });
  const pm = { user: 'p', roles: ['PM'], companyId: 1 };
  assert.throws(() => svc.list(pm, { page: 1, pageSize: 25, q: '', sort: [], filters: {}, limit: 25, offset: 0 }), { status: 403 });
  assert.throws(() => svc.set(pm, 'ff.prog.p0001', { scope: { level: 'company', companyId: 1 }, enabled: true, reason: 'valid reason' }), { status: 403 });
});
