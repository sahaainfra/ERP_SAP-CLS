// PACK-54 (ADR-809): the holidays module on the async data access layer, run on both engines. The SQLite half always runs; the
// PostgreSQL half runs when PG_TEST_URL points at a server (CI's `postgres` job; locally a throwaway container) and is reported as
// skipped otherwise. Each run creates its own PostgreSQL schema from the migrated SQLite schema (scripts/lib/pg_schema.mjs) and drops it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { openDatabase, migrateUp } from '../src/server/platform/db/index.js';
import { asyncDbOf, postgresDriver, postgresPool, toPg } from '../src/server/platform/db/async.js';
import { GENESIS, hashOf, verifyChain } from '../src/server/platform/audit/chain.js';
import { createHolidayService } from '../src/server/modules/core/holidays/service.js';
import { translateSchema } from '../scripts/lib/pg_schema.mjs';

const TABLES = ['org_companies', 'core_holiday_calendars', 'core_holidays', 'core_audit_log', 'core_audit_chain', 'core_outbox'];
const PG_URL = process.env.PG_TEST_URL ?? '';
const admin = { user: 'cal.admin', roles: [], companyId: 1, grants: { perms: ['core.holiday.configure'] } };
const reader = { user: 'site.eng', roles: [], companyId: 1, grants: { perms: [] } };
const other = { user: 'other.co', roles: [], companyId: 2, grants: { perms: ['core.holiday.configure'] } };

const sqliteDb = openDatabase(':memory:');
migrateUp(sqliteDb);
const engines = { sqlite: asyncDbOf(sqliteDb) };
let pgAdmin = null;
const schema = `pack54_${randomBytes(4).toString('hex')}`;

before(async () => {
  for (const id of [1, 2]) sqliteDb.prepare("INSERT OR IGNORE INTO org_companies (id, code, legal_name, short_name) VALUES (?, ?, 'Test company', 'Test')").run(id, `T${id}`);
  if (!PG_URL) return;
  pgAdmin = postgresDriver(await postgresPool(PG_URL, { max: 1 }));
  await pgAdmin.query(`CREATE SCHEMA ${schema}`);
  const pg = postgresDriver(await postgresPool(PG_URL, { schema, max: 8 }));
  const { statements, skipped } = translateSchema(sqliteDb, { tables: TABLES });
  assert.deepEqual(skipped.filter((s) => !s.partial), [], 'every object of these tables translates');
  await pg.tx(async (t) => { for (const s of statements) await t.query(s); });
  for (const id of [1, 2]) await pg.query("INSERT INTO org_companies (id, code, legal_name, short_name) VALUES (?, ?, 'Test company', 'Test')", [id, `T${id}`]);
  engines.postgres = pg;
});
after(async () => {
  if (engines.postgres) await engines.postgres.close();
  if (pgAdmin) { await pgAdmin.query(`DROP SCHEMA ${schema} CASCADE`); await pgAdmin.close(); }
});

/** The same story on an engine; returns what each step answered, with ids and times taken out so the engines can be compared. */
async function story(adb) {
  const svc = createHolidayService({ db: null, adb });
  const out = [];
  const keep = (label, v) => { out.push([label, JSON.parse(JSON.stringify(v, (k, x) => (['id', 'calendarId'].includes(k) ? '#' : x)))]); return v; };
  const status = async (label, p) => { try { keep(label, await p); } catch (e) { keep(label, { status: e.status ?? e.statusCode ?? 'error', message: e.message }); } };

  const all = keep('create company calendar', await svc.createCalendar(admin, { code: 'IN-ALL', name: 'Company holidays', reason: 'set up' }, 'c1'));
  const ts = keep('create state calendar', await svc.createCalendar(admin, { code: 'TS', name: 'Telangana', stateCode: '36' }, 'c2'));
  await status('same code again', svc.createCalendar(admin, { code: 'IN-ALL', name: 'Again' }, 'c3'));
  await status('not a state code', svc.createCalendar(admin, { code: 'XX', name: 'Nowhere', stateCode: '00' }, 'c4'));
  await status('a reader cannot create', svc.createCalendar(reader, { code: 'R', name: 'Reader' }, 'c5'));
  const rd = keep('add holiday', await svc.addHoliday(admin, all.id, { date: '2027-01-26', name: 'Republic Day', type: 'national' }, 'h1'));
  await status('same date again', svc.addHoliday(admin, all.id, { date: '2027-01-26', name: 'Twice', type: 'national' }, 'h2'));
  await status('not a real date', svc.addHoliday(admin, all.id, { date: '2027-02-30', name: 'Bad', type: 'national' }, 'h3'));
  await status('another company cannot add to it', svc.addHoliday(other, all.id, { date: '2027-03-01', name: 'Theirs', type: 'company' }, 'h4'));
  keep('add state holiday', await svc.addHoliday(admin, ts.id, { date: '2027-06-02', name: 'Telangana Formation Day', type: 'state' }, 'h5'));
  const edited = keep('edit holiday', await svc.updateHoliday(admin, rd.id, { name: 'Republic Day (India)', version: rd.version }, 'h6'));
  await status('stale version', svc.updateHoliday(admin, rd.id, { name: 'Stale', version: rd.version }, 'h7'));
  keep('delete holiday', await svc.deleteHoliday(admin, edited.id, 'h8'));
  keep('re-add on the freed date', await svc.addHoliday(admin, all.id, { date: '2027-01-26', name: 'Republic Day', type: 'national' }, 'h9'));
  keep('import', await svc.importHolidays(admin, all.id, [
    { date: '2027-01-26', name: 'Republic Day', type: 'national' },
    { date: '2027-08-15', name: 'Independence Day', type: 'national' },
    { date: '2027-10-02', name: 'Gandhi Jayanti', type: 'national' },
  ], 'i1'));
  keep('import again with one change', await svc.importHolidays(admin, all.id, [
    { date: '2027-08-15', name: 'Independence Day', type: 'national' },
    { date: '2027-10-02', name: 'Gandhi Jayanti (India)', type: 'national' },
  ], 'i2'));
  await status('import into a missing calendar', svc.importHolidays(admin, 999999, [{ date: '2027-11-01', name: 'X', type: 'company' }], 'i3'));
  keep('calendars', await svc.listCalendars(reader));
  keep('calendar with holidays', await svc.getCalendar(reader, all.id, { from: '2027-01-01', to: '2027-12-31' }));
  keep('between, no state', await svc.between(reader, { from: '2027-01-01', to: '2027-12-31' }));
  keep('between, Telangana', await svc.between(reader, { from: '2027-01-01', to: '2027-12-31', stateCode: '36' }));
  keep('check a state holiday without the state', await svc.check(reader, { date: '2027-06-02' }));
  keep('check with the state', await svc.check(reader, { date: '2027-06-02', stateCode: '36' }));
  keep('another company sees none', await svc.listCalendars(other));
  keep('close the state calendar', await svc.updateCalendar(admin, ts.id, { isActive: false, version: ts.version }, 'c6'));
  keep('calendars after', (await svc.listCalendars(reader)).map((c) => c.code));
  return out;
}

/** The hash chain checked through the layer (verifyChain does it on SQLite only). */
async function verifyChainAsync(adb) {
  let prev = GENESIS;
  const links = await adb.many('SELECT * FROM core_audit_chain ORDER BY seq');
  for (const [i, link] of links.entries()) {
    assert.equal(link.seq, i + 1, 'no gaps in the sequence');
    assert.equal(link.prev_hash, prev);
    const row = await adb.one('SELECT * FROM core_audit_log WHERE id = ?', [link.audit_id]);
    assert.equal(hashOf(prev, row, link), link.hash, `entry ${link.seq} hashes the same`);
    prev = link.hash;
  }
  return links.length;
}

const results = {};
for (const engine of ['sqlite', 'postgres']) {
  const skip = engine === 'postgres' && !PG_URL ? 'PG_TEST_URL is not set: no PostgreSQL server to run on (NOT EXECUTED)' : false;

  test(`${engine}: the holiday story`, { skip }, async () => {
    results[engine] = await story(engines[engine]);
    const byLabel = Object.fromEntries(results[engine]);
    assert.equal(byLabel['same code again'].status, 409);
    assert.equal(byLabel['not a state code'].status, 422);
    assert.equal(byLabel['a reader cannot create'].status, 403);
    assert.equal(byLabel['same date again'].status, 409);
    assert.equal(byLabel['not a real date'].status, 400);
    assert.equal(byLabel['another company cannot add to it'].status, 404);
    assert.equal(byLabel['stale version'].status, 409);
    assert.deepEqual(byLabel.import, { added: 2, updated: 0, unchanged: 1 });
    assert.deepEqual(byLabel['import again with one change'], { added: 0, updated: 1, unchanged: 1 });
    assert.equal(byLabel['check a state holiday without the state'].isHoliday, false);
    assert.equal(byLabel['check with the state'].isHoliday, true);
    assert.deepEqual(byLabel['another company sees none'], []);
    assert.deepEqual(byLabel['calendars after'], ['IN-ALL']);
    assert.ok(await verifyChainAsync(engines[engine]) >= 9, 'every change is in the audit chain');
    const events = await engines[engine].many("SELECT event_type FROM core_outbox WHERE event_type LIKE 'core.holiday_calendar.%' ORDER BY id");
    assert.deepEqual(events.map((e) => e.event_type), ['core.holiday_calendar.created', 'core.holiday_calendar.created', 'core.holiday_calendar.imported', 'core.holiday_calendar.imported']);
  });

  test(`${engine}: a failed transaction leaves nothing; a failed savepoint only its own part`, { skip }, async () => {
    const adb = engines[engine];
    const count = async () => (await adb.one("SELECT COUNT(*) AS n FROM core_holiday_calendars WHERE code LIKE 'TX-%'")).n;
    await assert.rejects(adb.tx(async (t) => {
      await t.query("INSERT INTO core_holiday_calendars (company_id, code, name) VALUES (1, 'TX-1', 'gone')");
      throw new Error('stop');
    }), /stop/);
    assert.equal(await count(), 0);
    await adb.tx(async (t) => {
      await t.query("INSERT INTO core_holiday_calendars (company_id, code, name) VALUES (1, 'TX-2', 'kept')");
      await assert.rejects(t.tx(async (s) => { await s.query("INSERT INTO core_holiday_calendars (company_id, code, name) VALUES (1, 'TX-3', 'gone')"); throw new Error('inner'); }), /inner/);
    });
    assert.equal(await count(), 1, 'the outer insert committed, the savepoint rolled back');
    await assert.rejects(adb.query("INSERT INTO core_holiday_calendars (company_id, code, name) VALUES (1, 'TX-2', 'duplicate')"), /UNIQUE|unique|duplicate/);
  });

  test(`${engine}: forty changes at once keep the audit chain whole and each transaction separate`, { skip }, async () => {
    const adb = engines[engine];
    const svc = createHolidayService({ db: null, adb });
    const cal = await svc.createCalendar(admin, { code: 'LOAD', name: 'Load' }, 'l0');
    const days = Array.from({ length: 40 }, (_, i) => new Date(Date.UTC(2028, 0, 1 + i)).toISOString().slice(0, 10));
    // half of them fail inside their transaction (a duplicate date added twice at once): the failures must not undo the others
    const settled = await Promise.allSettled([...days, ...days.slice(0, 5)].map((d, i) => svc.addHoliday(admin, cal.id, { date: d, name: `Day ${i}`, type: 'company' }, `l${i}`)));
    assert.equal(settled.filter((s) => s.status === 'fulfilled').length, 40);
    assert.equal(settled.filter((s) => s.status === 'rejected').length, 5);
    assert.equal((await adb.one('SELECT COUNT(*) AS n FROM core_holidays WHERE calendar_id = ?', [cal.id])).n, 40);
    await verifyChainAsync(adb);
    if (engine === 'sqlite') assert.equal(verifyChain(sqliteDb).ok, true, 'the SQLite verifier agrees');
  });
}

test('both engines answer the story the same way', { skip: PG_URL ? false : 'PG_TEST_URL is not set (NOT EXECUTED)' }, () => {
  assert.ok(results.sqlite && results.postgres, 'both stories ran');
  assert.deepEqual(results.postgres, results.sqlite);
});

test('placeholders are numbered for PostgreSQL, but not inside quoted text', () => {
  assert.equal(toPg("SELECT * FROM t WHERE a = ? AND b = '?' AND c IN (?, ?)"), "SELECT * FROM t WHERE a = $1 AND b = '?' AND c IN ($2, $3)");
});

test('DB_ENGINE: sqlite by default; postgres is refused with the reason until the application is on the layer', async () => {
  const { loadConfig } = await import('../src/server/platform/config/index.js');
  const base = { NODE_ENV: 'test', DATABASE_PATH: ':memory:' };
  assert.equal(loadConfig(base).dbEngine, 'sqlite');
  assert.throws(() => loadConfig({ ...base, DB_ENGINE: 'postgres', DATABASE_URL: 'postgres://u:p@localhost:5432/erp' }), /DB_ENGINE=postgres is not available yet/);
  assert.throws(() => loadConfig({ ...base, DATABASE_URL: 'mysql://x' }), /postgres:\/\/ connection string/);
});
