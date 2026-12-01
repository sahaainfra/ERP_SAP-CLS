// PACK-58: staging holds anonymised data only. scripts/anonymise_db.mjs on a migrated database with people in it (synthetic, made here).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDatabase, migrateUp } from '../src/server/platform/db/index.js';
import { writeAudit } from '../src/server/platform/audit/index.js';
import { anonymise, PATTERNS, verhoeffValid } from '../scripts/anonymise_db.mjs';

const dir = mkdtempSync(join(tmpdir(), 'anon-'));
after(() => rmSync(dir, { recursive: true, force: true }));

// synthetic people: names and numbers invented for the test, numbers in valid formats so the scanner would see them if they survived
const PEOPLE = [
  { user: 'ravi.teja', name: 'Ravi Teja Kondapalli', first: 'Ravi', email: 'ravi.teja@sahaa-test.in', mobile: '9849012345', pan: 'BQTPK4321M' },
  { user: 'lakshmi.p', name: 'Lakshmi Prasanna Gudla', first: 'Lakshmi', email: 'lakshmi.p@sahaa-test.in', mobile: '7702098765', pan: 'CXZPG8765Q' },
];
const AADHAAR = '234123412346'; // passes the Verhoeff check (the scanner's own test below)

function seed(file) {
  const db = openDatabase(file);
  migrateUp(db);
  db.exec('PRAGMA foreign_keys = OFF');
  db.prepare("INSERT INTO org_companies (id, code, legal_name, short_name) VALUES (71, 'ANT', 'Anon Test Infra', 'ANT')").run();
  PEOPLE.forEach((p, i) => {
    db.prepare('INSERT INTO iam_users (company_id, username, display_name, email, mobile) VALUES (71, ?, ?, ?, ?)').run(p.user, p.name, p.email, p.mobile);
    db.prepare("INSERT INTO hr_employees (company_id, emp_code, first_name, full_name, gender, dob, mobile, email, employment_type, doj, current_address, created_by) VALUES (71, ?, ?, ?, 'FEMALE', '1988-07-14', ?, ?, 'PERMANENT', '2024-04-01', '12-3-45, Ameerpet, Hyderabad 500016', ?)")
      .run(`E${i + 1}`, p.first, p.name, p.mobile, p.email, PEOPLE[0].user);
    db.prepare("INSERT INTO hr_employee_banks (company_id, employee_id, account_enc, account_hash, account_last4, ifsc, account_name) VALUES (71, ?, 'enc:abc', 'hash:abc', '4321', 'SBIN0001234', ?)").run(i + 1, p.name);
  });
  db.prepare("INSERT INTO msg_messages (company_id, conversation_id, sender_ref, kind, body) VALUES (71, 1, ?, 'TEXT', ?)").run(PEOPLE[1].user, `Call ${PEOPLE[0].name} on ${PEOPLE[0].mobile} about Aadhaar ${AADHAAR}`);
  // a copy of a name inside a JSON snapshot of another table, which no column rule names
  db.prepare("INSERT INTO core_settings_snapshots_test (id, payload) VALUES (1, ?)").run(JSON.stringify({ approver: PEOPLE[1].name, email: PEOPLE[1].email }));
  writeAudit(db, { entity: 'hr_employees', entityId: 1, action: 'update', oldValues: { mobile: PEOPLE[0].mobile }, newValues: { full_name: PEOPLE[0].name }, actor: PEOPLE[0].user, companyId: 71 });
  db.close();
}

test('Verhoeff: the Aadhaar checksum the scanner relies on', () => {
  assert.equal(verhoeffValid(AADHAAR), true);
  assert.equal(verhoeffValid('234123412345'), false);
  assert.equal(PATTERNS.aadhaar(`id ${AADHAAR}.`), 1);
  assert.equal(PATTERNS.aadhaar(`hash a${AADHAAR}f`), 0, 'not inside a hex token');
  assert.equal(PATTERNS.mobile('call 9849012345 now'), 1);
  assert.equal(PATTERNS.mobile('PO/2026/9849012345'), 0, 'not inside a document number');
  assert.equal(PATTERNS.email('x@sahaa-test.in and y@example.invalid'), 1);
  assert.equal(PATTERNS.pan('PAN BQTPK4321M'), 1);
});

test('the copy holds no person, contact, statutory or bank detail, no session and no audit row; the manifest says so', () => {
  const src = join(dir, 'prod-copy.sqlite');
  // a table the rules do not know, holding a JSON copy of a name: the sweep must still catch it
  const pre = new DatabaseSync(src); pre.exec('CREATE TABLE core_settings_snapshots_test (id INTEGER PRIMARY KEY, payload TEXT)'); pre.close();
  seed(src);
  const before = readFileSync(src);
  const out = join(dir, 'staging-seed.sqlite');
  const m = anonymise(src, out);
  assert.deepEqual(readFileSync(src), before, 'the source is not touched');
  assert.equal(m.anonymised, true, JSON.stringify(m.residual));
  assert.equal(m.residual.total, 0);
  assert.ok(m.swept >= 1, 'the JSON copy was swept');
  assert.equal(m.cleared.core_audit_log, 1);

  const d = new DatabaseSync(out, { readOnly: true });
  const text = d.prepare("SELECT group_concat(full_name || first_name || mobile || email || dob || current_address || created_by, '|') AS s FROM hr_employees").get().s;
  for (const p of PEOPLE) for (const v of [p.name, p.first, p.email, p.mobile, p.user]) assert.ok(!text.includes(v), `${v} gone from hr_employees`);
  assert.match(text, /Person \d+/);
  assert.match(text, /user\d+@example\.invalid/);
  assert.match(text, /1990-01-01/);
  const users = d.prepare('SELECT username, display_name, email FROM iam_users ORDER BY id').all();
  assert.deepEqual(users.map((u) => u.username), ['user1', 'user2']);
  assert.equal(d.prepare('SELECT created_by FROM hr_employees WHERE emp_code = ?').get('E2').created_by, 'user1', 'the same alias everywhere');
  assert.equal(d.prepare('SELECT sender_ref FROM msg_messages').get().sender_ref, 'user2');
  assert.equal(d.prepare('SELECT body FROM msg_messages').get().body, 'Redacted');
  const bank = d.prepare('SELECT account_name, ifsc, account_last4 FROM hr_employee_banks WHERE employee_id = 1').get();
  assert.ok(!Object.values(bank).some((v) => ['SBIN0001234', '4321', PEOPLE[0].name].includes(v)), JSON.stringify(bank));
  const snap = d.prepare('SELECT payload FROM core_settings_snapshots_test').get().payload;
  assert.ok(!snap.includes(PEOPLE[1].name) && !snap.includes(PEOPLE[1].email), snap);
  assert.equal(d.prepare('SELECT COUNT(*) AS n FROM core_audit_log').get().n, 0);
  assert.ok(d.prepare("SELECT 1 FROM sqlite_master WHERE type = 'trigger' AND name = 'trg_core_audit_log_no_update'").get(), 'the audit triggers are back');
  assert.ok(d.prepare('SELECT COUNT(*) AS n FROM core_schema_migrations').get().n > 400, 'still a migrated ERP database');
  d.close();
  const manifest = JSON.parse(readFileSync(`${out}.anonymised.json`, 'utf8'));
  assert.equal(manifest.sha256.length, 64);
  assert.ok(!JSON.stringify(manifest).includes(PEOPLE[0].name), 'the manifest names columns and counts, never values');
  assert.throws(() => anonymise(src, out), /exists/);
});
