import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { authzOf } from '../src/server/platform/authz/index.js';
import { commissioningOf } from '../src/server/modules/close/commissioning.js';
import { U, key, ready } from './qa-helpers.js';

// P704 (brief: nothing reports across scopes): a reader whose tnc.view comes from a role held for one project sees that project's systems, test
// packs and totals only: the other project's packs are not in the report, its system is "not found", and a project filter does not widen it.
// (The browser's development identity has no user id, so a project-scoped grant is checked here on the service the report reads.)
const opened = [];
after(async () => { for (const api of opened) { await api.close(); api.db.close(); } });
const C = '/api/v1/close/commissioning';

test('P704 test packs and the register stay within the reader\'s projects', async () => {
  const r = await ready(opened);
  r.d.prepare("UPDATE core_feature_flags SET default_enabled = 1, enabled = 1 WHERE key = 'ff.close.p2601' AND company_id IS NULL").run();
  const call = (who, method, path, body) => r.api.call(method, `${C}${path}`, { ...who, headers: key(), body });
  const okay = (res, status = 200) => { assert.equal(res.status, status, JSON.stringify(res.json)); return res.json.data; };
  const sysA = okay(await call(U.qce, 'POST', '/systems', { projectId: r.A, code: 'SYS-A', name: 'System of A' }), 201);
  const sysB = okay(await call(U.qce, 'POST', '/systems', { projectId: r.B, code: 'SYS-B', name: 'System of B' }), 201);
  const packA = okay(await call(U.qce, 'POST', `/systems/${sysA.id}/test-packs`, { packType: 'HYDROTEST', procedureRef: 'PRC-A' }), 201);
  const packB = okay(await call(U.qce, 'POST', `/systems/${sysB.id}/test-packs`, { packType: 'LOOP_CHECK', procedureRef: 'PRC-B' }), 201);
  // a company-wide reader sees both projects
  assert.deepEqual(okay(await call(U.qce, 'GET', '/test-packs')).map((p) => p.id).sort(), [packA.id, packB.id].sort());
  // a site engineer of project B only
  r.d.prepare("INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, 'se-b', 'se-b', '[]', 'se-b@example.com')").run();
  const userId = r.d.prepare("SELECT id FROM iam_users WHERE company_id = 1 AND username = 'se-b'").get().id;
  r.d.prepare("INSERT INTO iam_assignments (company_id, user_id, role_id, scope_type, scope_ids_json, status, created_by) VALUES (1, ?, (SELECT id FROM iam_roles WHERE code = 'SE' AND company_id IS NULL), 'PROJECT', ?, 'ACTIVE', 'test')").run(userId, JSON.stringify([r.B]));
  authzOf(r.d).invalidate();
  const scoped = authzOf(r.d).enrich({ companyId: 1, userId, user: 'se-b', roles: [] });
  const svc = commissioningOf(r.d);
  assert.deepEqual(svc.packs.list(scoped, {}).map((p) => p.id), [packB.id], 'the report holds project B only');
  assert.deepEqual(svc.packs.list(scoped, { projectId: r.A }), [], 'asking for project A does not widen it');
  assert.deepEqual(svc.systems.list(scoped, {}).map((s) => s.code), ['SYS-B']);
  assert.throws(() => svc.systems.get(scoped, sysA.id), (e) => e.status === 404, 'the other project\'s system is not found');
  assert.equal(svc.systems.get(scoped, sysB.id).can.manage, false, 'a site engineer reads');
  assert.deepEqual(svc.options(scoped).projects.map((p) => p.id), [r.B], 'the report\'s project filter offers project B only');
});
