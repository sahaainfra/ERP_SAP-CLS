import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import '../src/server/modules/registry.js';
import { migrateDown, migrateUp } from '../src/server/platform/db/index.js';
import { memoryDb, setupCompany, startApi, testConfig } from './helpers.js';

// PACK-70 (ADR-824): the feature-flag catalogue and the go-live matrix. D-956: eight flags the code reads had no default row, so neither a
// change nor a change request could switch them on (the service answers "not defined"); migration 487 seeds them OFF. The go-live matrix
// (ff.core.pack70) compares the catalogue with what the company has on, with the gaps, and lists the flags to make into code.
const F = '/api/v1/core/feature-flags';
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const as = (roles, user, company = '1') => ({ roles, user, company });
let n = 0; const key = () => ({ 'content-type': 'application/json', 'idempotency-key': `p70-${Date.now()}-${(n += 1)}` });
const CAT = JSON.parse(readFileSync(new URL('../src/server/modules/core/feature-flags/catalogue.json', import.meta.url), 'utf8')).flags;
const SEEDED = ['ff.pay.pack59', 'ff.core.pack60', 'ff.ai.pack63', 'ff.admin.pack64', 'ff.field.pack66', 'ff.hr.pack68', 'ff.bud.pack69', 'ff.close.pack69', 'ff.core.pack70'];

test('the catalogue check passes: every flag read is catalogued, seeded and consistent (scripts/flag_catalogue.mjs --check)', () => {
  const r = spawnSync(process.execPath, ['scripts/flag_catalogue.mjs', '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr); assert.match(r.stdout, /Flag check OK: \d+ flags/);
  for (const [k, e] of Object.entries(CAT)) {
    assert.ok(['ON', 'PILOT', 'OFF'].includes(e.goLive), k);
    if (e.goLive === 'ON') for (const d of e.dependsOn) assert.equal(CAT[d].goLive, 'ON', `${k} ON needs ${d} ON`);
  }
  assert.equal(CAT['ff.close.pack69'].part, 'PACK-69'); assert.ok(CAT['ff.close.pack69'].dependsOn.includes('ff.close.p2604'), 'a pack flag depends on its part flags read beside it');
  assert.equal(CAT['ff.ui.p16602'].part, '166.2', 'parts 166.x are mapped');
});

test('migration 487 seeds the default rows OFF, and down removes them with their overrides', () => {
  const db = memoryDb();
  const rows = () => db.prepare(`SELECT key, default_enabled, enabled, environment, company_id FROM core_feature_flags WHERE key IN (${SEEDED.map(() => '?').join(',')}) ORDER BY key`).all(...SEEDED);
  assert.equal(rows().length, SEEDED.length); assert.ok(rows().every((r) => r.default_enabled === 0 && r.enabled === 0 && r.environment == null && r.company_id == null));
  db.prepare("INSERT INTO core_feature_flags (key, company_id, enabled) VALUES ('ff.hr.pack68', 1, 1)").run();
  const after487 = readdirSync(new URL('../migrations/', import.meta.url)).filter((f) => f.endsWith('.up.sql') && f >= '20261229000487').length;
  assert.equal(migrateDown(db, after487).at(-1), '20261229000487_core_flags_pack70');
  assert.equal(rows().length, 0);
  migrateUp(db); assert.equal(rows().length, SEEDED.length);
});

async function production() {
  const api = await startApi({}, { config: { ...testConfig(), environment: 'production' } }); opened.push(api); await setupCompany(api);
  for (const [u, r] of [['sys70', 'SYSADM'], ['it70', 'ITADM'], ['se70', 'SE']]) api.db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(u, u, JSON.stringify([r]), `${u}@example.com`);
  return api;
}

test('D-956: a flag seeded by 487 can now be switched on in production through the maker-checker', async () => {
  const api = await production();
  const req = await api.call('PATCH', `${F}/ff.close.pack69`, { ...as('SYSADM', 'sys70'), headers: key(), body: { scope: { level: 'company', companyId: 1 }, enabled: true, reason: 'Closeout financial links for the pilot company' } });
  assert.equal(req.status, 202, JSON.stringify(req.json));
  const ok = await api.call('POST', `${F}/changes/${req.json.data.request.id}/decide`, { ...as('ITADM', 'it70'), headers: key(), body: { decision: 'APPROVE' } });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal(api.db.prepare("SELECT enabled FROM core_feature_flags WHERE key = 'ff.close.pack69' AND company_id = 1").get().enabled, 1);
});

test('the go-live matrix: ENABLE, DISABLE and DEPENDENCY gaps, PILOT left to the company, the flags to make into code; rights and the flag', async () => {
  const api = await production(); const d = api.db; const sys = as('SYSADM', 'sys70');
  const get = (who, q = '') => api.call('GET', `${F}/go-live${q}`, who);
  assert.equal((await get(sys)).status, 404, 'flag off');
  const set = (k, company, on, at = null) => d.prepare('INSERT INTO core_feature_flags (key, company_id, enabled, changed_at) VALUES (?, ?, ?, ?)').run(k, company, on ? 1 : 0, at);
  set('ff.core.pack70', 1, true);
  const off = Object.keys(CAT).find((k) => CAT[k].goLive === 'OFF' && !CAT[k].removable);
  const withDeps = Object.keys(CAT).find((k) => CAT[k].goLive === 'ON' && CAT[k].dependsOn.length > 0);
  const pilot = Object.keys(CAT).find((k) => CAT[k].goLive === 'PILOT' && CAT[k].dependsOn.length === 0 && k !== 'ff.core.pack70');
  set(off, 1, true); set(withDeps, 1, true); set(pilot, 1, true);
  // ON for every company of the installation for more than 60 days: a candidate to become code; another, switched on last week, is not yet
  const ons = Object.keys(CAT).filter((k) => CAT[k].goLive === 'ON' && CAT[k].dependsOn.length === 0).slice(0, 2);
  const companies = d.prepare('SELECT id FROM org_companies WHERE deleted_at IS NULL AND is_active = 1').all().map((r) => r.id);
  const old = new Date(Date.now() - 90 * 86_400_000).toISOString(); const recent = new Date(Date.now() - 7 * 86_400_000).toISOString();
  for (const c of companies) { set(ons[0], c, true, old); set(ons[1], c, true, recent); }
  d.prepare('UPDATE core_feature_flags SET created_at = ? WHERE key = ?').run(old, ons[0]); d.prepare('UPDATE core_feature_flags SET created_at = ? WHERE key = ?').run(old, ons[1]);
  const r = await get(sys); assert.equal(r.status, 200, JSON.stringify(r.json)); const m = r.json.data;
  const row = (k) => m.rows.find((x) => x.key === k);
  assert.equal(m.environment, 'production');
  assert.equal(row('ff.ui.p0302').gap, CAT['ff.ui.p0302'].goLive === 'ON' ? 'ENABLE' : null, 'ON at go-live, off for the company');
  assert.equal(row(off).gap, 'DISABLE'); assert.equal(row(pilot).gap, null, 'PILOT is the company\'s choice');
  assert.equal(row(withDeps).gap, 'DEPENDENCY'); assert.deepEqual(row(withDeps).dependenciesOff, CAT[withDeps].dependsOn);
  assert.equal(row(ons[0]).gap, null);
  assert.deepEqual(m.retireCandidates.map((x) => x.key), [ons[0]]); assert.equal(m.retireCandidates[0].companies, companies.length);
  assert.equal(m.summary.ready, false); assert.equal(m.summary.flags, Object.values(CAT).filter((e) => !e.removable).length);
  assert.ok(m.rows.every((x) => !CAT[x.key].removable), 'removable flags are not in the matrix');
  // rights: without core.flag.view 403; another company's id 404; an unknown parameter 400
  assert.equal((await get(as('SE', 'se70'))).status, 403);
  assert.equal((await get(sys, '?company_id=2')).status, 404);
  assert.equal((await get(sys, '?company_id=1')).status, 200);
  assert.equal((await get(sys, '?other=1')).status, 400);
  assert.equal((await get(as('SYSADM', 'sys70', '2'))).status, 404, 'another company: its flag is off');
});
