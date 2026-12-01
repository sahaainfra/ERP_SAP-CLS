import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../src/server/modules/registry.js';
import { runChecks } from '../src/server/platform/integrity/index.js';
import { installIntegrityTriggers, installedTriggers, removeIntegrityTriggers } from '../src/server/platform/integrity/triggers.js';
import { armTriggers, WRITE_SKIP } from '../scripts/scope_probe.mjs';
import { memoryDb } from './helpers.js';

// PACK-46 (D-003): company and project integrity. The integrity suite finds a row that points at another company's project; the
// operator-installed triggers refuse one; the write stage of the scope probe sees a write to another company's row.
function seeded() {
  const db = memoryDb();
  db.prepare("INSERT INTO org_companies (id, code, legal_name, short_name, created_by) VALUES (2, 'OTHER', 'Other Infra Pvt Ltd', 'Other', 't')").run();
  for (const [id, c] of [[101, 1], [201, 2]]) db.prepare("INSERT INTO org_projects (id, company_id, code, name, type, created_by) VALUES (?, ?, ?, 'Tower', 'BUILDING', 't')").run(id, c, `P${id}`);
  // a business table with a project and a company, and one whose company has no foreign key
  db.exec('CREATE TABLE t46_lines (id INTEGER PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES org_companies(id), project_id INTEGER, note TEXT)');
  db.exec('CREATE TABLE t46_loose (id INTEGER PRIMARY KEY, company_id INTEGER, note TEXT)');
  return db;
}
const check = (db) => runChecks(db, { only: ['cross_company_references'] }).results[0];

test('PACK-46 the integrity suite reports a row pointing at another company\'s project or at no company', () => {
  const db = seeded();
  db.prepare('INSERT INTO t46_lines (company_id, project_id) VALUES (1, 101)').run();
  db.prepare('INSERT INTO t46_loose (company_id) VALUES (1)').run();
  assert.equal(check(db).status, 'pass');
  db.prepare('INSERT INTO t46_lines (company_id, project_id) VALUES (1, 201)').run();
  db.prepare('INSERT INTO t46_loose (company_id) VALUES (99)').run();
  const r = check(db);
  assert.equal(r.status, 'fail'); assert.equal(r.severity, 'Critical'); assert.equal(r.failures, 2);
  assert.deepEqual(r.samples.map((s) => s.problem).sort(), ['no such company', 'project of another company']);
});

test('PACK-46 the installed triggers refuse a cross-company project and an unknown company; removing them is the rollback', () => {
  const db = seeded();
  const n = installIntegrityTriggers(db);
  assert.ok(n > 100, `${n} triggers`);
  assert.equal(installIntegrityTriggers(db), n, 'installing twice changes nothing');
  db.prepare('INSERT INTO t46_lines (company_id, project_id) VALUES (1, 101)').run();
  db.prepare('INSERT INTO t46_lines (company_id, project_id) VALUES (1, NULL)').run();
  assert.throws(() => db.prepare('INSERT INTO t46_lines (company_id, project_id) VALUES (1, 201)').run(), /another company/);
  assert.throws(() => db.prepare('INSERT INTO t46_lines (company_id, project_id) VALUES (1, 999)').run(), /does not exist/);
  assert.throws(() => db.prepare('UPDATE t46_lines SET project_id = 201 WHERE project_id = 101').run(), /another company/);
  assert.throws(() => db.prepare('UPDATE t46_lines SET company_id = 2 WHERE project_id = 101').run(), /another company/, 'moving the row to the other company leaves its project behind');
  assert.throws(() => db.prepare('INSERT INTO t46_loose (company_id) VALUES (99)').run(), /no such company/);
  db.prepare('UPDATE t46_lines SET note = ? WHERE project_id = 101').run('fine');
  assert.equal(check(db).status, 'pass');
  assert.equal(removeIntegrityTriggers(db), n);
  assert.equal(installedTriggers(db).length, 0);
  db.prepare('INSERT INTO t46_lines (company_id, project_id) VALUES (1, 201)').run();
});

test('PACK-46 the write probe records any write to a row of another company, and none to the probing company\'s own rows', () => {
  const db = seeded();
  assert.ok(armTriggers(db, 2) > 100);
  db.prepare("UPDATE scope_probe_ctx SET route = 'POST /x 1'").run();
  db.prepare('INSERT INTO t46_lines (company_id, project_id) VALUES (2, 201)').run();
  db.prepare("UPDATE t46_lines SET note = 'own' WHERE company_id = 2").run();
  assert.deepEqual(db.prepare('SELECT DISTINCT op FROM scope_probe_writes').all().map((r) => r.op), ['OWN_INSERT'], 'own rows are not leaks; an own insert is noted so a detail answer of a row the request just made is not one either (D-904)');
  db.exec('DELETE FROM scope_probe_writes');
  db.prepare('INSERT INTO t46_lines (company_id, project_id) VALUES (1, 101)').run();
  db.prepare("UPDATE t46_lines SET note = 'theirs' WHERE company_id = 1").run();
  db.prepare('DELETE FROM t46_lines WHERE company_id = 1').run();
  assert.deepEqual(db.prepare('SELECT route, tbl, op, company_id FROM scope_probe_writes ORDER BY rowid').all().map((r) => ({ ...r })), ['INSERT', 'UPDATE', 'DELETE'].map((op) => ({ route: 'POST /x 1', tbl: 't46_lines', op, company_id: 1 })));
  db.prepare("INSERT INTO t46_loose (company_id, note) VALUES (NULL, 'shared')").run();
  db.prepare("UPDATE t46_loose SET note = 'changed' WHERE company_id IS NULL").run();
  assert.equal(db.prepare("SELECT op FROM scope_probe_writes WHERE tbl = 't46_loose'").get().op, 'SHARED_UPDATE', 'a change to an installation-wide row is listed apart');
  assert.ok(WRITE_SKIP.test('/api/v1/admin/backups/:id/restore') && !WRITE_SKIP.test('/api/v1/fin/journals/:id/post'));
});
