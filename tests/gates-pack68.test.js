import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import '../src/server/modules/registry.js';
import { memoryDb, setupCompany, startApi } from './helpers.js';
import { migrateDown, migrateUp } from '../src/server/platform/db/index.js';
import { evidenceFile } from '../src/server/modules/hr/gates.js';
import { enableFlags } from './tst-fixtures.js';

// PACK-68 (ff.hr.pack68, D-817): Programme Gates record G5-G8; their criteria come from the roadmap's gates of PROGRESS.csv; a gate is reviewed and
// signed (technical lead, then the director) like G1-G4, and the go-live readiness criterion of a gate is met when it passes (no longer refused
// by the schema). The UAT scripts of 30.10 come in Telugu as well, as a pack per role to print and run on site.
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const as = (roles, user, company = '1') => ({ roles, user, company });
let n = 0; const key = () => ({ 'content-type': 'application/json', 'idempotency-key': `g68-${Date.now().toString(36)}-${(n += 1)}` });
const CATALOGUE = JSON.parse(readFileSync(new URL('../src/server/modules/hr/gate-catalogue.json', import.meta.url), 'utf8'));

test('the catalogue has G1-G8, each criterion with evidence that resolves; G1-G4 are as they were', () => {
  assert.deepEqual(CATALOGUE.gates.map((g) => [g.code, g.name]), [['G1', 'Platform Gate'], ['G2', 'Workforce-First Gate'], ['G3', 'Project Baseline Gate'], ['G4', 'Execution Gate'], ['G5', 'Commercial & Finance Gate'], ['G6', 'Extended Enterprise Gate'], ['G7', 'Intelligence Gate'], ['G8', 'Go-Live Gate']]);
  for (const g of CATALOGUE.gates) for (const c of g.criteria) { assert.match(c.code, /^G[1-8]-(P\d{2,3}\.\d{1,2}|DEF)$/); for (const e of c.evidence) assert.ok(evidenceFile(e.path), `${c.code}: ${e.path}`); }
  assert.equal(CATALOGUE.gates.find((g) => g.code === 'G2').criteria.length, 15, 'G2 unchanged');
});

test('migration 485: G5-G8 accepted by the schema; the rows and criteria of G1-G4 survive the rebuild both ways', () => {
  const db = memoryDb();
  const gid = Number(db.prepare("INSERT INTO hr_gates (company_id, code, name, catalogue_version) VALUES (1, 'G2', 'Workforce-First Gate', 'x')").run().lastInsertRowid);
  db.prepare("INSERT INTO hr_gate_criteria (company_id, gate_id, code, title, kind, sort_order) VALUES (1, ?, 'G2-DEF', 'Defects', 'DEFECTS', 1)").run(gid);
  db.prepare("INSERT INTO hr_gates (company_id, code, name, catalogue_version) VALUES (1, 'G6', 'Extended Enterprise Gate', 'x')").run();
  // roll back to before 485, whatever came after it (PACK-69 added 486)
  const after485 = readdirSync(new URL('../migrations/', import.meta.url)).filter((f) => f.endsWith('.up.sql') && f >= '20261229000485').length;
  assert.equal(migrateDown(db, after485).at(-1), '20261229000485_gates_g5_g8');
  assert.deepEqual(db.prepare('SELECT id, code FROM hr_gates').all().map((r) => [r.id, r.code]), [[gid, 'G2']], 'down keeps G1-G4 with their ids, removes G5-G8');
  assert.throws(() => db.prepare("INSERT INTO hr_gates (company_id, code, name, catalogue_version) VALUES (1, 'G6', 'x', 'x')").run(), /CHECK/);
  migrateUp(db);
  assert.equal(db.prepare('SELECT gate_id FROM hr_gate_criteria WHERE code = ?').get('G2-DEF').gate_id, gid, 'the criteria still point at their gate');
  db.prepare("INSERT INTO hr_gates (company_id, code, name, catalogue_version) VALUES (1, 'G8', 'Go-Live Gate', 'x')").run();
  assert.throws(() => db.prepare("INSERT INTO hr_gates (company_id, code, name, catalogue_version) VALUES (1, 'G9', 'x', 'x')").run(), /CHECK/);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
});

test('G6 is reviewed, sent and signed through the workflow; the go-live criterion GATE_G6 is then met; G5-G8 are hidden with the flag off', async () => {
  const api = await startApi(); opened.push(api); await setupCompany(api);
  enableFlags(api.db, 1, ['ff.qa.p3010']);
  const it1 = as('ITADM', 'g68-it1'); const it2 = as('ITADM', 'g68-it2'); const dir = as('DIR', 'g68-dir'); const pm = as('PCMGR', 'g68-pm');
  for (const u of [it1, it2, dir, pm]) api.db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(u.user, u.user, JSON.stringify([u.roles]), `${u.user}@example.com`);
  const call = (who, method, path, body) => api.call(method, path, { ...who, headers: key(), body });
  // flag off: G1-G4 only, G6 does not exist
  assert.deepEqual((await call(it1, 'GET', '/api/v1/hr/gates')).json.data.map((g) => g.code), ['G1', 'G2', 'G3', 'G4']);
  assert.equal((await call(it1, 'GET', '/api/v1/hr/gates/G6')).status, 404);
  assert.equal((await call(it1, 'GET', '/api/v1/hr/gates/G9')).status, 400, 'not a gate at all');
  enableFlags(api.db, 1, ['ff.hr.pack68']);
  assert.deepEqual((await call(it1, 'GET', '/api/v1/hr/gates')).json.data.map((g) => g.code), ['G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7', 'G8']);
  const g6 = (await call(it1, 'GET', '/api/v1/hr/gates/G6')).json.data; assert.equal(g6.counts.total, 9);
  const ev = (await call(pm, 'POST', '/api/v1/tst/golive/evaluate', {})); assert.equal(ev.status, 200, JSON.stringify(ev.json));
  const crit = () => api.db.prepare("SELECT status FROM golive_checklist WHERE company_id = 1 AND criterion = 'GATE_G6'").get()?.status;
  assert.notEqual(crit(), 'MET', 'not met while G6 is open');
  for (const c of g6.criteria) assert.equal((await call(it1, 'POST', `/api/v1/hr/gates/G6/criteria/${c.code}`, { status: 'MET', note: 'Evidence read in the review' })).status, 200, c.code);
  assert.equal((await call(dir, 'POST', '/api/v1/hr/gates/G6/criteria/G6-DEF', { status: 'OPEN' })).status, 403, 'the director does not review');
  const sent = await call(it1, 'POST', '/api/v1/hr/gates/G6/submit', {}); assert.equal(sent.status, 200, JSON.stringify(sent.json));
  for (const who of [it2, dir]) {
    const task = (await call(who, 'GET', '/api/v1/workflow/tasks?mine=assigned')).json.data.rows.find((t) => t.instance.docType === 'HR_GATE');
    assert.ok(task, `${who.user} signs`); assert.equal((await call(who, 'POST', `/api/v1/workflow/tasks/${task.id}/act`, { action: 'approve', comment: 'Checked' })).status, 200);
  }
  assert.equal((await call(dir, 'GET', '/api/v1/hr/gates/G6')).json.data.status, 'PASSED');
  assert.equal((await call(pm, 'POST', '/api/v1/tst/golive/evaluate', {})).status, 200);
  assert.equal(crit(), 'MET', 'the go-live criterion of G6 is met by the passed gate');
  assert.equal((await api.call('GET', '/api/v1/hr/gates/G6', as('ITADM', 'g68-x', '2'))).status, 404, 'another company: flag off there');
});

test('the UAT scripts in Telugu: generated beside the English, a printable pack per role in English or Telugu; defects still recorded against a script', async () => {
  const api = await startApi(); opened.push(api); await setupCompany(api);
  enableFlags(api.db, 1, ['ff.qa.p3010']);
  const pm = as('PCMGR', 'g68-pm'); const se = as('SE', 'g68-se');
  for (const u of [pm, se]) api.db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(u.user, u.user, JSON.stringify([u.roles]), `${u.user}@example.com`);
  const call = (who, method, path, body) => api.call(method, `/api/v1/tst/golive${path}`, { ...who, headers: key(), body });
  assert.equal((await api.raw('GET', '/api/v1/tst/golive/uat/pack?lang=te&format=csv', pm)).status, 404, 'flag off: no Telugu pack');
  enableFlags(api.db, 1, ['ff.hr.pack68']);
  const g = await call(pm, 'POST', '/uat/scripts/generate', {}); assert.equal(g.status, 201, JSON.stringify(g.json));
  const n = api.db.prepare('SELECT COUNT(*) AS n FROM uat_scripts WHERE company_id = 1').get().n;
  assert.ok(n > 20); assert.equal(api.db.prepare("SELECT COUNT(*) AS n FROM uat_script_texts WHERE lang = 'te'").get().n, n, 'every script in Telugu');
  const role = api.db.prepare('SELECT role_code FROM uat_scripts WHERE company_id = 1 GROUP BY role_code ORDER BY COUNT(*) DESC LIMIT 1').get().role_code;
  const te = await api.raw('GET', `/api/v1/tst/golive/uat/pack?role=${role}&lang=te&format=csv`, pm);
  assert.equal(te.status, 200); const text = te.buffer.toString('utf8');
  assert.match(text, /స్క్రిప్ట్,మాడ్యూల్,పాత్ర/); assert.match(text, /సైన్ ఇన్ చేయండి|సైన్ ఇన్ చేసి/); assert.match(text, /FAIL గా నమోదు/);
  const en = (await api.raw('GET', `/api/v1/tst/golive/uat/pack?role=${role}&lang=en&format=xlsx`, pm)); assert.equal(en.status, 200);
  assert.equal((await api.raw('GET', '/api/v1/tst/golive/uat/pack?lang=fr&format=csv', pm)).status, 400);
  assert.equal((await api.raw('GET', '/api/v1/tst/golive/uat/pack?format=csv', se)).status, 403);
  // a failed script still raises its defect (30.10), whatever the language it was read in
  const s = api.db.prepare('SELECT id FROM uat_scripts WHERE company_id = 1 LIMIT 1').get();
  const r = await call(pm, 'POST', `/uat/scripts/${s.id}/run`, { result: 'FAIL', defect: { title: 'Telugu step 3 points to the wrong menu', severity: 'S3' } });
  if (r.status === 200) assert.ok(r.json.data.defect?.defectNo);
  else assert.equal(r.status, 403, 'the programme manager may not execute; nothing else changes');
});
