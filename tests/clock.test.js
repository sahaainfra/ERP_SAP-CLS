import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clockNow, todayIST } from '../src/shared/dates.js';

// Part 166.1 F-09: the weekday and year-end jobs fix the clock with ERP_TEST_NOW; the business date is the one in India.
test('F-09 ERP_TEST_NOW fixes the clock; late evening UTC is already the next day in India; production ignores it', () => {
  const was = { now: process.env.ERP_TEST_NOW, env: process.env.NODE_ENV };
  try {
    process.env.ERP_TEST_NOW = '2026-11-15T06:00:00Z'; assert.equal(todayIST(), '2026-11-15'); assert.equal(new Date(todayIST() + 'T00:00:00Z').getUTCDay(), 0, 'a Sunday');
    process.env.ERP_TEST_NOW = '2027-03-31T19:00:00Z'; assert.equal(todayIST(), '2027-04-01', '19:00 UTC on 31 March is 00:30 on 1 April in India');
    process.env.ERP_TEST_NOW = '2027-03-31T05:00:00Z'; assert.equal(todayIST(), '2027-03-31', 'the last day of the financial year');
    process.env.NODE_ENV = 'production'; assert.ok(Math.abs(clockNow().getTime() - Date.now()) < 5000, 'ignored in production');
  } finally { if (was.now === undefined) delete process.env.ERP_TEST_NOW; else process.env.ERP_TEST_NOW = was.now; if (was.env === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = was.env; }
});

test('SQLite timestamp defaults track the test clock and retain native formatting for explicit dates', async (t) => {
  const { DatabaseSync } = await import('node:sqlite');
  const { useSqliteClock } = await import('./helpers/sqlite_clock.mjs');
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const now = Date.UTC(2027, 2, 31, 19, 0, 0, 125);
  t.mock.timers.enable({ apis: ['Date'], now });
  useSqliteClock(db);
  db.exec("CREATE TABLE events (created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))");
  const insert = db.prepare('INSERT INTO events DEFAULT VALUES RETURNING created_at');
  assert.equal(insert.get().created_at, '2027-03-31T19:00:00.125Z');
  assert.equal(db.prepare("SELECT strftime('%Y-%m-%d', 'now', '-1 day') AS day").get().day, '2027-03-30');
  t.mock.timers.tick(1000);
  assert.equal(insert.get().created_at, '2027-03-31T19:00:01.125Z');
  assert.equal(db.prepare("SELECT strftime('%Y-%m', 'now') AS month").get().month, '2027-03');
  assert.equal(db.prepare("SELECT strftime('%Y-%m', '2026-11-15') AS month").get().month, '2026-11');
  assert.equal(db.prepare("SELECT date('now', '+330 minutes') AS day").get().day, '2027-04-01');
  assert.equal(db.prepare("SELECT date('now', '+5 hours', '+30 minutes') AS day").get().day, '2027-04-01');
  assert.equal(db.prepare("SELECT date('2026-11-15', '+1 day') AS day").get().day, '2026-11-16');
});
