// PACK-55 (ADR-810): the SQLite -> PostgreSQL data copy, on the whole migrated schema, with the values most likely to change on the way:
// Telugu and Hindi text, numbers above 2^53, fractions, blobs, NULLs, case-insensitive codes, append-only and archive triggers.
// Runs when PG_TEST_URL is set (CI's postgres job); reported as skipped (NOT EXECUTED) otherwise. Each run uses its own schema and drops it.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { openDatabase, migrateUp } from '../src/server/platform/db/index.js';
import { writeAudit } from '../src/server/platform/audit/index.js';
import { verifyChain } from '../src/server/platform/audit/chain.js';
import { DatabaseSync } from 'node:sqlite';
import { postgresDriver, postgresPool } from '../src/server/platform/db/async.js';
import { rlsStatements } from '../scripts/lib/pg_rls.mjs';

const PG_URL = process.env.PG_TEST_URL ?? '';
const skip = PG_URL ? false : 'PG_TEST_URL is not set: no PostgreSQL server to run on (NOT EXECUTED)';
const schema = `pack55_${randomBytes(4).toString('hex')}`;
const dir = mkdtempSync(join(tmpdir(), 'pack55-'));
let admin = null;
after(async () => {
  rmSync(dir, { recursive: true, force: true });
  if (admin) { await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await admin.close(); }
});

test('a migrated database with awkward values copies to PostgreSQL with every table matching, and behaves the same there', { skip }, async () => {
  const file = join(dir, 'source.sqlite');
  const db = openDatabase(file);
  migrateUp(db);
  db.prepare("INSERT INTO org_companies (id, code, legal_name, short_name) VALUES (501, 'ACME', 'అక్మే నిర్మాణ ప్రైవేట్ లిమిటెడ్', 'एक्मे')").run();
  db.prepare("INSERT INTO org_companies (id, code, legal_name, short_name) VALUES (502, 'Other', 'Other Co', 'Other')").run();
  db.prepare("INSERT INTO core_holiday_calendars (company_id, code, name, remarks) VALUES (501, 'TS', 'తెలంగాణ సెలవులు', NULL)").run();
  db.prepare("INSERT INTO core_holiday_calendars (company_id, code, name) VALUES (502, 'TS', 'Other company')").run();
  for (let i = 0; i < 25; i++) writeAudit(db, { entity: 'core_holiday_calendars', entityId: 1, action: 'update', oldValues: { n: i, big: 9007199254740993n.toString(), f: 0.1 + i }, newValues: { name: `పేరు ${i}` }, actor: 'tester', companyId: 501 });
  db.close();

  admin = postgresDriver(await postgresPool(PG_URL, { max: 1 }));
  const p = spawnSync(process.execPath, ['scripts/pg_migrate_data.mjs', '--from', file, '--to', PG_URL, '--schema', schema, '--replace', '--report', join(dir, 'report.json')], { encoding: 'utf8' });
  assert.equal(p.status, 0, p.stdout + p.stderr);
  const report = JSON.parse(readFileSync(join(dir, 'report.json'), 'utf8'));
  assert.equal(report.summary.matched, report.summary.tables, 'every table: same count and checksum');
  assert.ok(report.summary.tables > 900);
  assert.equal(report.summary.orphanedForeignKeys, 0);

  const pg = postgresDriver(await postgresPool(PG_URL, { schema, max: 2 }));
  try {
    assert.equal((await pg.one('SELECT legal_name FROM org_companies WHERE id = 501')).legal_name, 'అక్మే నిర్మాణ ప్రైవేట్ లిమిటెడ్');
    assert.equal((await pg.one("SELECT id FROM org_companies WHERE code = 'acme'"))?.id, 501, 'codes compare without regard to case, as NOCASE did (D-919)');
    await assert.rejects(pg.query("INSERT INTO org_companies (code, legal_name, short_name) VALUES ('Acme', 'x', 'x')"), /unique|duplicate/i);
    const next = await pg.one("INSERT INTO core_holiday_calendars (company_id, code, name) VALUES (501, 'NEW', 'after the copy') RETURNING id");
    assert.ok(next.id > (await pg.one('SELECT MAX(id) AS m FROM core_holiday_calendars WHERE id <> ?', [next.id])).m, 'identity continues after the copied ids');
    await assert.rejects(pg.query('UPDATE core_audit_log SET reason = ? WHERE id = 1', ['changed']), /append-only/, 'the audit trail stays append-only');
    await assert.rejects(pg.query('DELETE FROM core_audit_chain WHERE seq = 1'), /append-only/);
    const old = (await pg.one('SELECT old_values FROM core_audit_log ORDER BY id DESC LIMIT 1')).old_values;
    assert.equal(JSON.parse(old).big, '9007199254740993');

    // row-level security as defence in depth (not applied by the baseline): a non-owner role sees its own company and shared rows only
    const { statements } = await rlsStatements(pg, schema);
    await pg.query("DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'erp_app') THEN CREATE ROLE erp_app NOLOGIN; END IF; END $$");
    await pg.query(`GRANT USAGE ON SCHEMA ${schema} TO erp_app`);
    await pg.query(`GRANT SELECT, INSERT ON ALL TABLES IN SCHEMA ${schema} TO erp_app`);
    await pg.tx(async (t) => { for (const s of statements) await t.query(s); });
    const seen = await pg.tx(async (t) => {
      await t.query('SET LOCAL ROLE erp_app');
      await t.query("SELECT set_config('erp.company_id', '501', true)");
      return (await t.many('SELECT company_id FROM core_holiday_calendars ORDER BY id')).map((r) => r.company_id);
    });
    assert.deepEqual(seen, [501, 501]);
    await assert.rejects(pg.tx(async (t) => {
      await t.query('SET LOCAL ROLE erp_app');
      await t.query("SELECT set_config('erp.company_id', '501', true)");
      await t.query("INSERT INTO core_holiday_calendars (company_id, code, name) VALUES (502, 'X', 'into another company')");
    }), /row-level security/);
    const none = await pg.tx(async (t) => { await t.query('SET LOCAL ROLE erp_app'); return (await t.one('SELECT COUNT(*) AS n FROM core_holiday_calendars')).n; });
    assert.equal(none, 0, 'with no company set, no company rows (fails closed)');
  } finally {
    await pg.close();
  }

  // D-921: the way back after writes. The row inserted on PostgreSQL above comes back to SQLite with every table equal.
  const back = join(dir, 'back.sqlite');
  const r = spawnSync(process.execPath, ['scripts/pg_to_sqlite.mjs', '--from', PG_URL, '--schema', schema, '--template', file, '--out', back, '--report', join(dir, 'back.json')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const rev = JSON.parse(readFileSync(join(dir, 'back.json'), 'utf8')).summary;
  assert.equal(rev.matched, rev.tables);
  const sq = new DatabaseSync(back, { readOnly: true });
  assert.equal(sq.prepare("SELECT COUNT(*) AS n FROM core_holiday_calendars WHERE code = 'NEW'").get().n, 1, 'the row written on PostgreSQL is back');
  assert.equal(verifyChain(sq).ok, true, 'the audit chain verifies in SQLite again');
  assert.equal(sq.prepare("SELECT legal_name FROM org_companies WHERE id = 501").get().legal_name, 'అక్మే నిర్మాణ ప్రైవేట్ లిమిటెడ్');
  sq.close();
});
