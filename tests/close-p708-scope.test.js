import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { authzOf } from '../src/server/platform/authz/index.js';
import { handoverOf } from '../src/server/modules/close/handover.js';
import { U, attachFile, key, ready } from './qa-helpers.js';

// P706–P708 (briefs: results match the server's filters and the reader's scope; a change made by someone else is caught): a reader whose ho.view
// comes from a role held for one project sees that project's handovers and client assets only, in the register and in its export, and a project
// or handover filter does not widen it; the register's filters are the export's; a checklist item recorded with the version the page opened is
// refused once someone else recorded it. (The browser's development identity has no user id, so a project-scoped grant is checked here on the
// service the pages read.)
const opened = [];
after(async () => { for (const api of opened) { await api.close(); api.db.close(); } });
const C = '/api/v1/close';

test('P708 the handovers, the client asset register and its export stay within the reader\'s projects; P707 a stale item is refused', async () => {
  const r = await ready(opened);
  r.d.prepare("UPDATE core_feature_flags SET default_enabled = 1, enabled = 1 WHERE key IN ('ff.close.p2601', 'ff.close.p2602') AND company_id IS NULL").run();
  const call = (who, method, path, body) => r.api.call(method, `${C}${path}`, { ...who, headers: key(), body });
  const okay = (res, status = 200) => { assert.equal(res.status, status, JSON.stringify(res.json)); return res.json.data; };
  const hA = okay(await call(U.pm, 'POST', '/handovers', { projectId: r.A, title: 'Tower A handover', scopeType: 'PROJECT' }), 201);
  const hB = okay(await call(U.pm, 'POST', '/handovers', { projectId: r.B, title: 'Pump house B handover', scopeType: 'PROJECT' }), 201);
  okay(await call(U.pm, 'POST', `/handovers/${hA.id}/assets`, { tagNo: 'DG-01', description: 'Diesel generator' }), 201);
  okay(await call(U.pm, 'POST', `/handovers/${hA.id}/assets`, { tagNo: 'AHU-01', description: 'Air handling unit' }), 201);
  okay(await call(U.pm, 'POST', `/handovers/${hB.id}/assets`, { tagNo: 'PMP-01', description: 'Fire pump' }), 201);
  // the register's filters are the export's: project B, then the Tower A handover
  assert.deepEqual(okay(await call(U.pm, 'GET', `/client-assets?projectId=${r.B}`)).map((a) => a.tagNo), ['PMP-01']);
  assert.deepEqual(okay(await call(U.pm, 'GET', `/client-assets?handoverId=${hA.id}`)).map((a) => a.tagNo).sort(), ['AHU-01', 'DG-01']);
  const svc = handoverOf(r.d);
  const csv = (actor, q) => svc.assetExport(actor, q).buffer.toString('utf8');
  const pm = authzOf(r.d).enrich({ companyId: 1, user: 'pm1', roles: ['PM'] });
  assert.match(csv(pm, { projectId: r.B }), /PMP-01/); assert.doesNotMatch(csv(pm, { projectId: r.B }), /DG-01/);
  // a document controller of project B only (view, manage, export)
  r.d.prepare("INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, 'doc-b', 'doc-b', '[]', 'doc-b@example.com')").run();
  const userId = r.d.prepare("SELECT id FROM iam_users WHERE company_id = 1 AND username = 'doc-b'").get().id;
  r.d.prepare("INSERT INTO iam_assignments (company_id, user_id, role_id, scope_type, scope_ids_json, status, created_by) VALUES (1, ?, (SELECT id FROM iam_roles WHERE code = 'DOC' AND company_id IS NULL), 'PROJECT', ?, 'ACTIVE', 'test')").run(userId, JSON.stringify([r.B]));
  authzOf(r.d).invalidate();
  const scoped = authzOf(r.d).enrich({ companyId: 1, userId, user: 'doc-b', roles: [] });
  assert.deepEqual(svc.list(scoped, {}).map((h) => h.id), [hB.id], 'the handovers of project B only');
  assert.deepEqual(svc.list(scoped, { projectId: r.A }), [], 'asking for project A does not widen it');
  assert.deepEqual(svc.assetRegister(scoped, {}).map((a) => a.tagNo), ['PMP-01'], 'the register holds project B only');
  assert.deepEqual(svc.assetRegister(scoped, { handoverId: hA.id }), [], 'asking for the Tower A handover does not widen it');
  const out = csv(scoped, {}); assert.match(out, /PMP-01/); assert.doesNotMatch(out, /DG-01|AHU-01/, 'nor does the export');
  assert.throws(() => svc.get(scoped, hA.id), (e) => e.status === 404, 'the other project\'s handover is not found');
  assert.deepEqual(svc.options(scoped).projects.map((p) => p.id), [r.B], 'the filters offer project B only');
  // a reader without ho.export (the QA/QC engineer) is refused the export
  const qce = authzOf(r.d).enrich({ companyId: 1, user: 'qce1', roles: ['QCE'] });
  assert.equal(svc.assetRegister(qce, {}).length, 3);
  assert.throws(() => svc.assetExport(qce, {}), (e) => e.status === 403);
  // P707: the page sends the version it opened; once someone else recorded the item, that version is refused and nothing changes
  const item = hA.checklist.find((i) => i.category === 'WARRANTY');
  okay(await call(U.pm, 'POST', `/handover-items/${item.id}/record`, { status: 'DONE', fileId: attachFile(r, 'ho_checklist_items', item.id), rowVersion: item.version }));
  const stale = await call(U.pm, 'POST', `/handover-items/${item.id}/record`, { status: 'OPEN', rowVersion: item.version });
  assert.equal(stale.status, 409); assert.match(stale.json.error.message, /changed since you opened it/);
  assert.equal(okay(await call(U.pm, 'GET', `/handovers/${hA.id}`)).checklist.find((i) => i.id === item.id).status, 'DONE');
});
