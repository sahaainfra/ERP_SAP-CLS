import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import '../src/server/modules/registry.js';
import { setupCompany, startApi } from './helpers.js';

// Parts 29.04–29.06 (briefs P741–P743: privileged approval, conflicting version or duplicate, no data versus zero, restricted role): what the
// three pages now say rests on the server, which this round does not change. Access to each route is unchanged; a batch with no rows or no
// title makes nothing; a stale save is 409 and keeps the batch as it was; a batch with rows in error cannot be submitted; the preparer cannot
// decide their own batch; the migration figures add up to the objects; a duplicate object code is refused; a cut-over that ends before it
// starts is refused; a second production restore while one is open is refused; the maker cannot approve their own restore.
const V = '/api/v1';
let seq = 0;
const key = () => ({ 'content-type': 'application/json', 'idempotency-key': `p741-${Date.now().toString(36)}-${(seq += 1)}` });
const ROLES = ['SYSADM', 'ITADM', 'DIR', 'CFO', 'AUD', 'ACCMGR', 'HRMGR', 'FINEX', 'PM', 'SE', 'X-CLI'];
const R = Object.fromEntries(ROLES.map((r) => [r, { roles: r, user: `p41-${r.toLowerCase()}`, company: '1' }]));
R.HRMGR2 = { roles: 'HRMGR', user: 'p41-hrmgr-2', company: '1' };
R.ITADM2 = { roles: 'ITADM', user: 'p41-itadm-2', company: '1' };
const opened = [];
after(async () => { for (const c of opened) await c(); });

test('FR-02 BR-01 P741–P743: access unchanged, empty and stale saves, rows in error, maker-checker, figures, duplicates, the freeze, one restore at a time', async () => {
  const storage = mkdtempSync(join(tmpdir(), 'erp-p741-'));
  const api = await startApi({}, { storagePath: storage }); opened.push(async () => { await api.close(); rmSync(storage, { recursive: true, force: true }); });
  await setupCompany(api); const { db } = api;
  for (const who of Object.values(R)) db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(who.user, who.user, JSON.stringify([who.roles]), `${who.user}@example.com`);
  const flag = db.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, 1, 'P741 fixture', 0, 1)");
  for (const code of ['ff.admin.p2904', 'ff.admin.p2905', 'ff.admin.p2906']) flag.run(code);
  db.exec("INSERT INTO hr_gates (company_id, code, name, status, catalogue_version, passed_at) VALUES (1,'G1','Platform','PASSED','test',CURRENT_TIMESTAMP),(1,'G2','Workforce','PASSED','test',CURRENT_TIMESTAMP)");
  const call = (who, method, path, body) => api.call(method, path, { ...who, headers: key(), body });
  const okay = (res) => { assert.ok(res.status === 200 || res.status === 201, `${res.status} ${JSON.stringify(res.json)}`); return res.json.data; };
  const refusedWith = async (who, method, path, body, codes, what) => { const r = await call(who, method, path, body); assert.ok(codes.includes(r.status), `${what}: ${r.status} ${JSON.stringify(r.json)}`); return r; };

  // ---- access to each route is unchanged (the page's first request)
  for (const r of ['SYSADM', 'ITADM', 'DIR', 'CFO', 'AUD', 'ACCMGR', 'HRMGR', 'PM', 'SE']) okay(await call(R[r], 'GET', `${V}/admin/bulk/packs`));
  for (const r of ['FINEX', 'X-CLI']) assert.equal((await call(R[r], 'GET', `${V}/admin/bulk/packs`)).status, 403, `bulk ${r}`);
  for (const r of ['SYSADM', 'ITADM', 'DIR', 'CFO', 'AUD', 'ACCMGR', 'HRMGR', 'FINEX']) okay(await call(R[r], 'GET', `${V}/admin/migration`));
  for (const r of ['SE', 'PM', 'X-CLI']) assert.equal((await call(R[r], 'GET', `${V}/admin/migration`)).status, 403, `migration ${r}`);
  for (const r of ['SYSADM', 'ITADM', 'DIR', 'CFO', 'AUD']) okay(await call(R[r], 'GET', `${V}/admin/backups/status`));
  for (const r of ['PM', 'HRMGR', 'SE', 'X-CLI']) assert.equal((await call(R[r], 'GET', `${V}/admin/backups/status`)).status, 403, `backups ${r}`);
  // only IT publishes a pack, takes a backup or plans the migration
  assert.equal(okay(await call(R.ITADM, 'GET', `${V}/admin/bulk/packs`)).canManage, true);
  assert.equal(okay(await call(R.HRMGR, 'GET', `${V}/admin/bulk/packs`)).canManage, false);
  assert.equal(okay(await call(R.AUD, 'GET', `${V}/admin/backups/status`)).canRun, false);

  // ---- P741: an empty batch makes nothing; a stale save is 409; rows in error cannot be submitted; the preparer cannot decide their own
  const B = `${V}/admin/bulk/batches`;
  const none = okay(await call(R.HRMGR, 'GET', B)).total;
  await refusedWith(R.HRMGR, 'POST', B, { templateCode: 'ORG_DESIGNATION', title: '', rows: [] }, [400, 422], 'an untouched batch');
  assert.equal(okay(await call(R.HRMGR, 'GET', B)).total, none, 'nothing is made');
  const row = (code, level = '3') => ({ code, name: `Role ${code}`, grade: 'G3', level });
  const draft = okay(await call(R.HRMGR, 'POST', B, { templateCode: 'ORG_DESIGNATION', packCode: 'masters', title: 'Designations for the new region', rows: [row('P41-SE'), row('bad code!'), row('P41-PM', '99')] }));
  assert.equal(draft.errors, 2, 'the two rows in error are counted');
  await refusedWith(R.HRMGR, 'POST', `${B}/${draft.id}/submit`, { reason: 'The region opens next month', version: draft.rowVersion }, [422], 'rows in error');
  const saved = okay(await call(R.HRMGR, 'PUT', `${B}/${draft.id}`, { templateCode: 'ORG_DESIGNATION', title: 'Designations (first edit)', rows: [row('P41-SE')], version: draft.rowVersion }));
  await refusedWith(R.HRMGR, 'PUT', `${B}/${draft.id}`, { templateCode: 'ORG_DESIGNATION', title: 'Designations (stale edit)', rows: [row('P41-QS')], version: draft.rowVersion }, [409], 'a stale save');
  assert.equal(okay(await call(R.HRMGR, 'GET', `${B}/${draft.id}`)).title, 'Designations (first edit)', 'the stale save changed nothing');
  await refusedWith(R.HRMGR, 'POST', `${B}/${draft.id}/submit`, { reason: 'No' }, [400, 422], 'a reason under 5 characters');
  const sent = okay(await call(R.HRMGR, 'POST', `${B}/${draft.id}/submit`, { reason: 'The region opens next month', version: saved.rowVersion }));
  assert.equal(sent.status, 'SUBMITTED');
  await refusedWith(R.HRMGR, 'PUT', `${B}/${draft.id}`, { templateCode: 'ORG_DESIGNATION', title: 'Designations (after submit)', rows: [row('P41-SE')] }, [409], 'a submitted batch is locked');
  await refusedWith(R.HRMGR, 'POST', `${B}/${draft.id}/act`, { action: 'approve' }, [403, 409, 422], 'the preparer decides their own batch');
  const waiting = okay(await call(R.HRMGR2, 'GET', `${B}?scope=approve`));
  assert.ok(waiting.rows.find((b) => b.id === draft.id)?.canApprove, 'the independent checker may decide');
  assert.equal(okay(await call(R.HRMGR2, 'POST', `${B}/${draft.id}/act`, { action: 'return', comment: 'Add the grade of the site engineer' })).status, 'RETURNED');
  // no data versus zero: a status with no batch is an empty list, not an error
  const imported = okay(await call(R.HRMGR, 'GET', `${B}?status=IMPORTED`)); assert.deepEqual([imported.rows.length, imported.total], [0, 0]);
  const all = okay(await call(R.AUD, 'GET', `${B}?scope=all`)); assert.equal(all.canViewAll, true); assert.ok(all.total >= 1);

  // ---- P742: the figures add up; a duplicate code and a freeze ending before it starts are refused; the owner signs off
  const M = `${V}/admin/migration`;
  okay(await call(R.ITADM, 'POST', `${M}/objects`, { code: 'DES-P41', name: 'Designations', kind: 'TEMPLATE:ORG_DESIGNATION', phase: 'MASTERS', sequence: 1, ownerRole: 'HRMGR' }));
  await refusedWith(R.ITADM, 'POST', `${M}/objects`, { code: 'DES-P41', name: 'Designations again', kind: 'TEMPLATE:ORG_DESIGNATION', phase: 'MASTERS', sequence: 2, ownerRole: 'HRMGR' }, [409, 422], 'a duplicate code');
  await refusedWith(R.FINEX, 'POST', `${M}/objects`, { code: 'DES-P42', name: 'Designations', kind: 'TEMPLATE:ORG_DESIGNATION', phase: 'MASTERS', sequence: 3, ownerRole: 'HRMGR' }, [403], 'a viewer plans');
  const board = okay(await call(R.ITADM, 'GET', M));
  assert.equal(board.totals.objects, board.rows.length, 'the objects figure counts the rows of the board');
  assert.deepEqual([board.totals.signedOff, board.totals.loaded], [0, 0], 'nothing signed or loaded yet: zero, from the rows');
  assert.equal(board.cutover, null, 'no cut-over is planned: said as not planned, not zero');
  await refusedWith(R.ITADM, 'POST', `${M}/cutovers`, { name: 'Go-live', freezeFrom: '2027-01-10T12:00:00.000Z', freezeTo: '2027-01-10T06:00:00.000Z', rollbackPoint: 'The full backup of Friday' }, [400, 422], 'a freeze that ends before it starts');
  const cut = okay(await call(R.ITADM, 'POST', `${M}/cutovers`, { name: 'Go-live', freezeFrom: '2027-01-10T12:00:00.000Z', freezeTo: '2027-01-11T06:00:00.000Z', rollbackPoint: 'The full backup of Friday' }));
  await refusedWith(R.ITADM, 'POST', `${M}/cutovers`, { name: 'Go-live twice', freezeFrom: '2027-01-12T12:00:00.000Z', freezeTo: '2027-01-13T06:00:00.000Z', rollbackPoint: 'The full backup of Friday' }, [409], 'a second cut-over');
  okay(await call(R.ITADM, 'POST', `${M}/cutovers/${cut.id}/status`, { status: 'CLOSED' }));
  await refusedWith(R.ITADM, 'POST', `${M}/cutovers/${cut.id}/status`, { status: 'FROZEN' }, [409], 'a closed cut-over reopened');

  // ---- P743: one production restore at a time; the maker cannot approve their own; a refusal needs a holder of the right
  const K = `${V}/admin/backups`;
  const backup = okay(await call(R.ITADM, 'POST', K, { type: 'FULL' }));
  assert.equal(backup.status, 'VERIFIED');
  await refusedWith(R.AUD, 'POST', K, { type: 'FULL' }, [403], 'the auditor takes a backup');
  assert.equal(okay(await call(R.ITADM, 'POST', `${K}/tests`, { backupId: backup.id, kind: 'TEST' })).status, 'PASSED', 'a restore needs a passed test in isolation');
  await refusedWith(R.ITADM, 'POST', `${K}/restores`, { backupId: backup.id, incidentRef: 'I', incident: 'The disk failed' }, [400, 422], 'an incident reference too short');
  const asked = okay(await call(R.ITADM, 'POST', `${K}/restores`, { backupId: backup.id, incidentRef: 'INC-P41', incident: 'The database disk failed during the night' }));
  await refusedWith(R.ITADM, 'POST', `${K}/restores`, { backupId: backup.id, incidentRef: 'INC-P41-2', incident: 'The database disk failed again' }, [409], 'a second restore while one is open');
  await refusedWith(R.ITADM, 'POST', `${K}/restores/${asked.id}/act`, { action: 'approve' }, [403, 409, 422], 'the maker approves their own restore');
  await refusedWith(R.AUD, 'POST', `${K}/restores/${asked.id}/act`, { action: 'reject', comment: 'Not now please' }, [403], 'the auditor decides');
  okay(await call(R.ITADM2, 'POST', `${K}/restores/${asked.id}/act`, { action: 'reject', comment: 'Restore the snapshot of the morning' }));
  okay(await call(R.ITADM, 'POST', `${K}/restores`, { backupId: backup.id, incidentRef: 'INC-P41-3', incident: 'The ledger tables were damaged' }));
});
