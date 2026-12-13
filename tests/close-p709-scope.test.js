import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { authzOf } from '../src/server/platform/authz/index.js';
import { dlpOf } from '../src/server/modules/close/dlp.js';
import { closureOf } from '../src/server/modules/close/closure.js';
import { dlpTotals } from '../src/client/modules/close/dlpTotals.js';
import { fill, key, ready } from './qa-helpers.js';

// P709–P712 (briefs: report totals reconcile with the input and the export; no cross-scope reporting): the overview's totals for the rows it
// shows follow the server's rule, so with no filter they are the server's and with a project filter they add up to that project's periods; a
// reader whose dlp.view comes from a role held for one project sees that project's periods and complaints only, in the list and in the export,
// and a project filter does not widen it; the complaints' filters are the export's; a reader without dlp.export or cls.export is refused the
// export. (The browser's development identity has no user id, so a project-scoped grant is checked here on the service the pages read.)
const opened = [];
after(async () => { for (const api of opened) { await api.close(); api.db.close(); } });
const D = '/api/v1/close/dlp';

test('P709–P712 totals reconcile with the rows shown; periods, complaints and their export stay within the reader\'s projects and filters', async () => {
  const r = await ready(opened);
  r.d.prepare("UPDATE core_feature_flags SET default_enabled = 1, enabled = 1 WHERE key IN ('ff.close.p2603', 'ff.close.p2604') AND company_id IS NULL").run();
  const call = (who, method, path, body) => r.api.call(method, `${D}${path}`, { ...who, headers: key(), body });
  const okay = (res, status = 200) => { assert.equal(res.status, status, JSON.stringify(res.json)); return res.json.data; };
  const handover = (project, effective, months) => fill(r.d, 'ho_handovers', { company_id: 1, org_project_id: project, doc_no: `HO/P709/${project}/${effective}`, title: `Handover ${effective}`, scope_type: 'PROJECT', status: 'ISSUED', effective_on: effective, dlp_months: months });
  const U = { pm: { roles: 'PM', user: 'pm1', company: '1' } };
  const pA = okay(await call(U.pm, 'POST', '/periods', { handoverId: handover(r.A, '2026-06-01', 24) }), 201);
  const pA2 = okay(await call(U.pm, 'POST', '/periods', { handoverId: handover(r.A, '2025-10-01', 12) }), 201);
  const pB = okay(await call(U.pm, 'POST', '/periods', { handoverId: handover(r.B, '2026-07-01', 24) }), 201);
  for (const [p, d, text] of [[pA, '2026-07-10', 'Seepage at the podium'], [pA, '2026-08-10', 'Cracked lobby tile'], [pA2, '2026-03-01', 'Loose handrail'], [pB, '2026-08-01', 'Pump room door']]) okay(await call(U.pm, 'POST', `/periods/${p.id}/complaints`, { reportedOn: d, reportedBy: 'Client FM', description: text }), 201);
  const svc = dlpOf(r.d);
  const pm = authzOf(r.d).enrich({ companyId: 1, user: 'pm1', roles: ['PM'] });
  // P709: the page's rule over every period gives the server's totals; over one project's periods, the sums of those rows
  const dash = svc.periods.dashboard(pm);
  assert.deepEqual(dlpTotals(dash.periods), dash.totals, 'the page and the server count alike');
  const onlyA = dash.periods.filter((p) => p.projectId === r.A);
  const tA = dlpTotals(onlyA);
  assert.equal(tA.active, 2); assert.equal(tA.ended, 1, 'the period of 2025-10-01 for 12 months has ended');
  assert.equal(tA.openComplaints, onlyA.reduce((n, p) => n + p.complaints.open, 0)); assert.equal(tA.openComplaints, 3);
  assert.deepEqual(dlpTotals(svc.periods.list(pm, { projectId: r.A })), tA, 'the server\'s own project filter gives the same totals');
  // P711: the complaints' filters are the export's
  const csv = (actor, q) => svc.complaints.exportCsv(actor, q).buffer.toString('utf8');
  assert.deepEqual(svc.complaints.list(pm, { projectId: r.B }).map((c) => c.description), ['Pump room door']);
  assert.match(csv(pm, { projectId: r.B }), /Pump room door/); assert.doesNotMatch(csv(pm, { projectId: r.B }), /Seepage|handrail|lobby/);
  assert.equal(csv(pm, { status: 'OPEN', projectId: r.A }).trim().split('\n').length, 1 + 3, 'a header and the three open complaints of project A');
  // a QA/QC engineer of project B only (view, no export)
  r.d.prepare("INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, 'qce-b', 'qce-b', '[]', 'qce-b@example.com')").run();
  const userId = r.d.prepare("SELECT id FROM iam_users WHERE company_id = 1 AND username = 'qce-b'").get().id;
  r.d.prepare("INSERT INTO iam_assignments (company_id, user_id, role_id, scope_type, scope_ids_json, status, created_by) VALUES (1, ?, (SELECT id FROM iam_roles WHERE code = 'QCE' AND company_id IS NULL), 'PROJECT', ?, 'ACTIVE', 'test')").run(userId, JSON.stringify([r.B]));
  authzOf(r.d).invalidate();
  const scoped = authzOf(r.d).enrich({ companyId: 1, userId, user: 'qce-b', roles: [] });
  const mine = svc.periods.dashboard(scoped);
  assert.deepEqual(mine.periods.map((p) => p.id), [pB.id], 'the overview holds project B only');
  assert.deepEqual(mine.totals, dlpTotals(mine.periods)); assert.equal(mine.totals.openComplaints, 1, 'and its totals count project B only');
  assert.deepEqual(svc.complaints.list(scoped, { projectId: r.A }), [], 'asking for project A does not widen the complaints');
  assert.throws(() => svc.periods.get(scoped, pA.id), (e) => e.status === 404, 'the other project\'s period is not found');
  assert.throws(() => svc.complaints.exportCsv(scoped, {}), (e) => e.status === 403, 'no dlp.export, no export');
  // P712: the closeouts' export needs cls.export (the accounts manager reads only)
  const cls = closureOf(r.d);
  const acc = authzOf(r.d).enrich({ companyId: 1, user: 'acc1', roles: ['ACCMGR'] });
  assert.ok(Array.isArray(cls.list(acc, {})));
  assert.throws(() => cls.exportCsv(acc), (e) => e.status === 403);
  assert.deepEqual(cls.options(acc).projects, [], 'nor may it start one: no project is offered');
});
