import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { U, ready, fill, workerOf, attachFile } from './hse-helpers.js';
import { hseOf } from '../src/server/modules/hse/index.js';

// Part 19.06: posts and checkpoints, patrol scans and missed checkpoints (T-01), guard rosters with the agency licence, visitors (host approval or pre-registration, overstay), security incidents and the shift handover log.
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const today = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10); const period = today.slice(0, 7);
const plusDay = (n) => new Date(Date.now() + 5.5 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
const partner = (r, name = 'Safe Guards Agency') => Number(r.d.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, partner_status, steward_role, created_by) VALUES (1, ?, ?, ?, 'PRIVATE_LIMITED', 'ACTIVE', 'PROCMGR', 'test')").run(`A${Math.random().toString(36).slice(2, 7)}`, name, name).lastInsertRowid);
const guard = (r, name, agency, licence = plusDay(300)) => { const w = workerOf(r, name); r.d.prepare('UPDATE lab_workers SET contractor_id = ? WHERE id = ?').run(agency, w.id); if (!r.d.prepare('SELECT 1 FROM lab_contractor_compliance WHERE contractor_id = ?').get(agency)) fill(r.d, 'lab_contractor_compliance', { company_id: 1, contractor_id: agency, licence_valid_until: licence }); return w; };
const post = async (r, o = {}) => { const c = await r.call(U.secmgr, 'POST', '/security-posts', { projectId: r.A, siteId: r.site, code: `P${Math.random().toString(36).slice(2, 5)}`, name: 'Main gate', requiredGuards: 1, ...o }); assert.equal(c.status, 201, JSON.stringify(c.json)); return c.json.data; };

test('FR-01 FR-04 posts and checkpoints; a patrol scan by badge and QR tag; the distance from the checkpoint; the compliance by checkpoint and day (T-01)', async () => {
  const r = await ready(opened); const ag = partner(r); const g = guard(r, 'Guard Ganesh', ag); const p = await post(r, { agencyId: ag }); assert.equal((await r.call(U.se, 'POST', '/security-posts', { projectId: r.A, siteId: r.site, code: 'X', name: 'No' })).status, 403); assert.equal((await r.call(U.secmgr, 'POST', '/security-posts', { projectId: r.A, siteId: r.site, code: p.code, name: 'Dup' })).status, 409);
  const cp = await r.call(U.secsup, 'POST', '/checkpoints', { siteId: r.site, postId: p.id, code: 'CP-1', name: 'North fence', lat: 19.076, lng: 72.8777, intervalMin: 60, activeFrom: '00:00', activeTo: '23:59' }); assert.equal(cp.status, 201, JSON.stringify(cp.json)); assert.match(cp.json.data.token, /^CP:/); assert.match(cp.json.data.qrSvg, /<svg/);
  r.d.exec("CREATE TEMP TRIGGER fail_scan_event BEFORE INSERT ON core_outbox WHEN NEW.event_type = 'hse.patrol.scanned' BEGIN SELECT RAISE(ABORT, 'Test interruption'); END");
  try {
    const interrupted = await r.call(U.guard, 'POST', '/patrol/scan', { token: cp.json.data.token, badge: g.badge });
    assert.equal(interrupted.status, 500);
    assert.equal(r.d.prepare('SELECT COUNT(*) AS n FROM scy_patrol_scans WHERE checkpoint_id=?').get(cp.json.data.id).n, 0);
  } finally { r.d.exec('DROP TRIGGER fail_scan_event'); }
  const near = await r.call(U.guard, 'POST', '/patrol/scan', { token: cp.json.data.token, badge: g.badge, lat: 19.07601, lng: 72.87771 }); assert.equal(near.status, 201, JSON.stringify(near.json)); assert.deepEqual([near.json.data.offSite, near.json.data.guardCode, near.json.data.distanceM < 50], [false, g.code, true]);
  const far = await r.call(U.guard, 'POST', '/patrol/scan', { token: cp.json.data.token, badge: g.badge, lat: 19.08, lng: 72.88 }); assert.equal(far.json.data.offSite, true); assert.equal((await r.call(U.guard, 'POST', '/patrol/scan', { token: 'CP:nothing', badge: g.badge })).status, 400); assert.equal((await r.call(U.guard, 'POST', '/patrol/scan', { token: cp.json.data.token, badge: 'LAB:nobody' })).status, 400); assert.equal((await r.call(U.xsub, 'POST', '/patrol/scan', { token: cp.json.data.token, badge: g.badge })).status, 403);
  for (const path of ['/patrol/compliance/sites', '/rosters/board/sites']) {
    const sites = await r.call(U.guard, 'GET', path);
    assert.equal(sites.status, 200);
    assert.ok(sites.json.data.some(s => s.id === r.site));
    assert.ok(!(await r.call(U.hseoX, 'GET', path)).json.data.some(s => s.id === r.site));
    assert.equal((await r.call(U.xsub, 'GET', path)).status, 403);
  }
  const rep = (await r.call(U.secsup, 'GET', `/patrol/compliance?siteId=${r.site}&from=${plusDay(-1)}&to=${plusDay(-1)}`)).json.data.rows[0]; assert.deepEqual([rep.expected, rep.scanned, rep.missed, rep.compliancePct], [24, 0, 24, 0], 'yesterday: 24 hourly slots, none scanned');
  const td = (await r.call(U.secsup, 'GET', `/patrol/compliance?siteId=${r.site}`)).json.data; assert.equal(td.rows[0].scanned, 2); assert.equal((await r.call(U.pm, 'GET', `/patrol/compliance?siteId=${r.site}`)).status, 200); assert.equal((await r.call(U.hseoX, 'GET', `/patrol/compliance?siteId=${r.site}`)).status, 404); await r.drain(); assert.equal(r.events('hse.patrol.scanned').length, 2);
});

test('FR-04 a checkpoint not scanned in its slot is reported missed once; a scanned slot is not', async () => {
  const r = await ready(opened); const p = await post(r); const ag = partner(r); const g = guard(r, 'Guard Hari', ag); const now = new Date(Date.now() + 5.5 * 3600_000); const hh = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; const nowMin = now.getUTCHours() * 60 + now.getUTCMinutes();
  if (nowMin < 150 || nowMin > 1300) return; // the window below needs a few hours either side of now
  const from = nowMin - 125; const cp = (await r.call(U.secsup, 'POST', '/checkpoints', { siteId: r.site, postId: p.id, code: 'CP-M', name: 'Store yard', intervalMin: 30, activeFrom: hh(from), activeTo: hh(nowMin + 100) })).json.data; const svc = hseOf(r.d).svc;
  const first = svc.patrol.sweep(1); assert.equal(first.missed, 1); assert.equal(svc.patrol.sweep(1).missed, 0, 'once per slot'); await r.drain(); assert.equal(r.events('hse.patrol.missed').length, 1);
  const cp2 = (await r.call(U.secsup, 'POST', '/checkpoints', { siteId: r.site, postId: p.id, code: 'CP-S', name: 'Gate 2', intervalMin: 30, activeFrom: hh(from), activeTo: hh(nowMin + 100) })).json.data; const slotK = Math.floor((nowMin - 10 - from) / 30) - 1; const slotStart = from + slotK * 30; const at = new Date(Date.parse(`${today}T${hh(slotStart + 5)}:00Z`) - 5.5 * 3600_000).toISOString();
  r.d.prepare("INSERT INTO scy_patrol_scans (company_id, checkpoint_id, org_site_id, guard_id, scanned_at, off_site) VALUES (1, ?, ?, ?, ?, 0)").run(cp2.id, r.site, g.id, at); const second = svc.patrol.sweep(1); assert.equal(second.missed, 0, 'scanned in the slot: nothing to report'); void cp;
});

test('FR-02 the guard roster: guards of an agency with a licence in force; no guard on two posts in one shift; the security manager approves; the board shows who is present from the attendance', async () => {
  const r = await ready(opened); const ag = partner(r); const g1 = guard(r, 'Guard One', ag); const g2 = guard(r, 'Guard Two', ag); const p1 = await post(r, { agencyId: ag }); const p2 = await post(r, { name: 'Back gate', agencyId: ag }); const d = `${period}-${today.slice(8)}`;
  const body = (a) => ({ projectId: r.A, siteId: r.site, period, assignments: a }); const asg = (post, g, o = {}) => ({ date: d, postId: post.id, shift: 'DAY', guardId: g.id, reliever: false, ...o });
  assert.equal((await r.call(U.se, 'POST', '/rosters', body([asg(p1, g1)]))).status, 403); const dbl = await r.call(U.secsup, 'POST', '/rosters', body([asg(p1, g1), asg(p2, g1)])); assert.equal(dbl.status, 201); const s1 = await r.call(U.secsup, 'POST', `/rosters/${dbl.json.data.id}/submit`); assert.equal(s1.status, 400); assert.match(JSON.stringify(s1.json), /is on two posts/);
  await r.call(U.secsup, 'PATCH', `/rosters/${dbl.json.data.id}`, { assignments: [asg(p1, g1), asg(p2, g2), asg(p1, g2, { shift: 'NIGHT', reliever: true })] }); r.d.prepare('UPDATE lab_contractor_compliance SET licence_valid_until = ? WHERE contractor_id = ?').run(plusDay(-3), ag); const s2 = await r.call(U.secsup, 'POST', `/rosters/${dbl.json.data.id}/submit`); assert.equal(s2.status, 400); assert.match(JSON.stringify(s2.json), /no licence in force/);
  r.d.prepare('UPDATE lab_contractor_compliance SET licence_valid_until = ? WHERE contractor_id = ?').run(plusDay(300), ag); const ok = await r.call(U.secsup, 'POST', `/rosters/${dbl.json.data.id}/submit`); assert.equal(ok.status, 202, JSON.stringify(ok.json)); assert.equal((await r.call(U.secsup, 'POST', '/rosters', body([asg(p1, g1)]))).status, 409, 'one roster per site and month');
  assert.equal((await r.tasksOf(U.secsup)).length, 0); assert.equal((await r.act(U.secmgr, r.wf('scy_rosters', dbl.json.data.id))).status, 200); const full = (await r.call(U.pm, 'GET', `/rosters/${dbl.json.data.id}`)).json.data; assert.deepEqual([full.status, full.relievers, full.assignmentCount], ['APPROVED', 1, 3]); assert.ok(full.gapCount > 0, 'uncovered slots are listed');
  fill(r.d, 'att_daily', { company_id: 1, person_type: 'WORKER', person_id: g1.id, work_date: today, daily_site_id: r.site, status: 'PRESENT', computed_at: '2026-01-01T00:00:00Z' }); const b = (await r.call(U.secsup, 'GET', `/rosters/board?siteId=${r.site}&date=${today}`)).json.data; const day1 = b.posts.find((x) => x.postId === p1.id).shifts[0]; assert.deepEqual([b.approved, day1.guards.length, day1.guards[0].present, day1.gap], [true, 1, true, 0]); const day2 = b.posts.find((x) => x.postId === p2.id).shifts[0]; assert.equal(day2.guards[0].present, false, 'rostered but not present');
  const pdf = await r.api.raw('GET', `/api/v1/hse/rosters/${dbl.json.data.id}/print`, { ...U.secmgr }); assert.equal(pdf.status, 200);
});

test('FR-03 BR-01 visitors: a host pre-registers (approved at once) or the guard registers at the gate (waits for the host); no entry without approval; the ID is masked; the badge is a QR; overstay is told once', async () => {
  const r = await ready(opened); const body = (o = {}) => ({ projectId: r.A, siteId: r.site, name: 'Anil Sharma', phone: '9810000000', organisation: 'Client Co', idType: 'AADHAAR', idRef: '123456789012', hostUser: 'se1', purpose: 'Review of the slab work', ...o });
  const g = await r.call(U.guard, 'POST', '/visitors', body()); assert.equal(g.status, 201, JSON.stringify(g.json)); assert.deepEqual([g.json.data.state, g.json.data.idRef, g.json.data.preRegistered, g.json.data.badge], ['AWAITING_HOST', 'XXXXXXXX9012', false, null]); assert.equal(JSON.stringify(g.json).includes('123456789012'), false, 'the full ID is never kept or shown');
  const early = await r.call(U.guard, 'POST', '/visitors/check-in', { visitorId: g.json.data.id }); assert.equal(early.status, 422); assert.match(JSON.stringify(early.json), /host has not approved/);
  assert.equal((await r.call(U.guard, 'POST', `/visitors/${g.json.data.id}/approve`)).status, 403, 'the guard who registered does not approve'); assert.equal((await r.call(U.csup, 'POST', `/visitors/${g.json.data.id}/approve`)).status, 403, 'another host does not approve it'); const ok = await r.call(U.se, 'POST', `/visitors/${g.json.data.id}/approve`); assert.equal(ok.status, 200, JSON.stringify(ok.json)); assert.deepEqual([ok.json.data.state, ok.json.data.decidedBy], ['APPROVED', 'se1']); assert.match(ok.json.data.badge, /^VIS:/);
  const svg = await r.api.raw('GET', `/api/v1/hse/visitors/${g.json.data.id}/badge`, { ...U.guard }); assert.equal(svg.status, 200); assert.match(svg.buffer.toString('utf8'), /<svg/);
  const inn = await r.call(U.guard, 'POST', '/visitors/check-in', { badge: ok.json.data.badge, safetyBriefed: true }); assert.equal(inn.status, 200, JSON.stringify(inn.json)); assert.deepEqual([inn.json.data.state, inn.json.data.safetyBriefed], ['CHECKED_IN', true]); assert.equal((await r.call(U.guard, 'POST', '/visitors/check-in', { badge: ok.json.data.badge })).status, 422, 'already inside');
  const svc = hseOf(r.d).svc; assert.equal(svc.visitors.sweep(1).told, 0); r.d.prepare('UPDATE scy_visitors SET check_in = ? WHERE id = ?').run(new Date(Date.now() - 9 * 3_600_000).toISOString(), g.json.data.id); assert.equal(svc.visitors.sweep(1).told, 1); assert.equal(svc.visitors.sweep(1).told, 0, 'once'); assert.equal((await r.call(U.guard, 'GET', `/visitors/${g.json.data.id}`)).json.data.overstay, true);
  const out = await r.call(U.guard, 'POST', '/visitors/check-out', { badge: ok.json.data.badge }); assert.equal(out.json.data.state, 'CHECKED_OUT'); await r.drain(); assert.deepEqual([r.events('hse.visitor.checked_in').length, r.events('hse.visitor.checked_out').length, r.events('hse.visitor.overstay').length], [1, 1, 1]);
  const maker = await r.call(U.secmgr, 'POST', '/visitors', body({ name: 'Separate approver' }));
  assert.equal(maker.status, 201);
  assert.equal(maker.json.data.can.approve, false);
  assert.equal(maker.json.data.can.decline, false);
  assert.equal((await r.call(U.secmgr, 'POST', '/visitors/' + maker.json.data.id + '/approve')).status, 403);
  const pre = await r.call(U.se, 'POST', '/visitors', body({ name: 'Priya Rao', hostUser: 'se1' })); assert.deepEqual([pre.json.data.state, pre.json.data.preRegistered], ['APPROVED', true], 'the host pre-registers'); const dec = await r.call(U.guard, 'POST', '/visitors', body({ name: 'Unknown Caller' })); assert.equal((await r.call(U.se, 'POST', `/visitors/${dec.json.data.id}/decline`, { reason: 'Not expected today' })).json.data.state, 'DECLINED'); assert.equal((await r.call(U.guard, 'POST', '/visitors/check-in', { visitorId: dec.json.data.id })).status, 422);
  const fut = await r.call(U.se, 'POST', '/visitors', body({ name: 'Later Visitor', expectedOn: plusDay(3) })); assert.equal((await r.call(U.guard, 'POST', '/visitors/check-in', { visitorId: fut.json.data.id })).status, 422); assert.equal((await r.call(U.guard, 'POST', '/visitors', body({ hostUser: 'ghost' }))).status, 400);
  r.setParam('hse.visitor.require_briefing', 'true', 'boolean'); assert.equal((await r.call(U.guard, 'POST', '/visitors/check-in', { visitorId: pre.json.data.id })).status, 400, 'briefing first'); assert.equal((await r.call(U.guard, 'POST', '/visitors/check-in', { visitorId: pre.json.data.id, safetyBriefed: true })).status, 200);
  assert.equal((await r.call(U.guard, 'GET', '/visitors?filter[state]=CHECKED_IN')).json.data.length, 1); const csv = await r.api.raw('GET', '/api/v1/hse/visitors/export', { ...U.secmgr }); assert.equal(csv.status, 200); assert.equal((await r.call(U.guard, 'GET', `/gate-movements?siteId=${r.site}`)).status, 200);
  const old = await r.call(U.se, 'POST', '/visitors', body({ name: 'Never Came' })); r.d.prepare('UPDATE scy_visitors SET expected_on = ? WHERE id = ?').run(plusDay(-2), old.json.data.id); assert.equal(svc.visitors.sweep(1).noShow >= 1, true);
});

test('FR-05 security incidents are investigated and closed by the security manager; the HSE side is told of a theft; the shift handover log is acknowledged by the next guard', async () => {
  const r = await ready(opened); const ag = partner(r); const g1 = guard(r, 'Guard Out', ag); const g2 = guard(r, 'Guard In', ag); const p = await post(r, { agencyId: ag });
  const body = { projectId: r.A, siteId: r.site, postId: p.id, incidentType: 'THEFT', occurredAt: new Date(Date.now() + 5.5 * 3600_000 - 3_600_000).toISOString().slice(0, 16), description: 'Ten bags of cement missing from the open yard', actionTaken: 'Stock count done; the gate log checked', lossEstimate: 4000 }; const c = await r.call(U.guard, 'POST', '/security-incidents', body); assert.equal(c.status, 201, JSON.stringify(c.json));
  assert.equal((await r.call(U.guard, 'POST', `/security-incidents/${c.json.data.id}/submit`)).status, 403); const s0 = await r.call(U.secsup, 'POST', `/security-incidents/${c.json.data.id}/submit`); assert.equal(s0.status, 400); assert.match(JSON.stringify(s0.json), /investigation/);
  await r.call(U.secsup, 'PATCH', `/security-incidents/${c.json.data.id}`, { investigation: 'Gate log shows an unscheduled truck at 02:10. Statement taken from the night guard.' }); assert.equal((await r.call(U.secsup, 'POST', `/security-incidents/${c.json.data.id}/submit`)).status, 202); assert.equal((await r.act(U.secmgr, r.wf('scy_incidents', c.json.data.id))).status, 200); assert.equal((await r.call(U.pm, 'GET', `/security-incidents/${c.json.data.id}`)).json.data.status, 'APPROVED'); await r.drain(); assert.deepEqual([r.events('hse.security_incident.reported').length, r.events('hse.security_incident.closed').length], [1, 1]);
  assert.equal((await r.call(U.guard, 'POST', '/security-incidents', { ...body, occurredAt: '2099-01-01T00:00' })).status, 400); assert.equal((await r.call(U.hseoX, 'GET', `/security-incidents/${c.json.data.id}`)).status, 404);
  const h = await r.call(U.guard, 'POST', '/handovers', { siteId: r.site, postId: p.id, shift: 'DAY', fromBadge: g1.badge, toGuardId: g2.id, notes: 'Quiet shift', items: [{ item: 'Keys of the store', status: 'OK' }, { item: 'Torch battery', status: 'ISSUE', note: 'Low' }] }); assert.equal(h.status, 201, JSON.stringify(h.json)); assert.equal(h.json.data.issues, 1); assert.equal((await r.call(U.guard, 'POST', `/handovers/${h.json.data.id}/acknowledge`)).status, 403, 'the incoming guard acknowledges, not the author');
  const ack = await r.call(U.secsup, 'POST', `/handovers/${h.json.data.id}/acknowledge`); assert.equal(ack.status, 200); assert.equal((await r.call(U.secsup, 'POST', `/handovers/${h.json.data.id}/acknowledge`)).status, 409); assert.equal((await r.call(U.secsup, 'GET', `/handovers?siteId=${r.site}`)).json.data.length, 1);
  for (const [who, path, want] of [[U.guard, '/visitors', 200], [U.se, '/visitors', 200], [U.pm, '/security-incidents', 200], [U.dir, '/security-incidents', 200], [U.secsup, '/rosters', 200], [U.prm, '/visitors', 403], [U.xcli, '/security-posts', 403], [U.hrm, '/handovers', 403]]) assert.equal((await r.call(who, 'GET', path)).status, want, `${who.roles} ${path}`);
  r.d.prepare("UPDATE core_feature_flags SET enabled = 0 WHERE key = 'ff.hse.p1906'").run(); assert.equal((await r.call(U.guard, 'GET', '/visitors')).status, 404); void attachFile;
});

test('P572 visitor exports match paginated, filtered and selected register rows', async () => {
  const r = await ready(opened);
  const ids = [];
  for (let i = 0; i < 105; i++) {
    ids.push(fill(r.d, 'scy_visitors', {
      company_id: 1, doc_no: 'VIS-P572-' + String(i).padStart(3, '0'), org_project_id: r.A,
      org_site_id: r.site, visitor_name: 'Fixture visitor', host_user: 'se1', purpose: 'Site review',
      expected_on: plusDay(0), visit_status: i === 104 ? 'APPROVED' : 'AWAITING_HOST',
      badge_token: 'VIS:p572-' + i, created_by: 'guard1',
    }));
  }
  const filters = 'filter[state]=AWAITING_HOST&q=Fixture&sort=docNo';
  const page = await r.call(U.hsee, 'GET', '/visitors?' + filters + '&page=2&pageSize=100');
  assert.equal(page.json.meta.total, 104);
  assert.deepEqual(page.json.data.map(x => x.id), ids.slice(100, 104));
  assert.equal(page.json.data[0].expected, plusDay(0));
  assert.ok(page.json.data[0].site);
  for (const path of ['/api/v1/hse/visitors/export?', '/api/v1/ui/lists/hse.visitors/export?format=csv&']) {
    const all = await r.api.raw('GET', path + filters, U.secsup);
    assert.equal(all.status, 200, all.buffer.toString().slice(0, 200));
    assert.equal(all.headers.get('x-export-rows'), '104');
    assert.match(all.buffer.toString(), /VIS-P572-103/);
    const selected = await r.api.raw('GET', path + filters + '&ids=' + ids.slice(-2).join(','), U.secsup);
    assert.equal(selected.headers.get('x-export-rows'), '1');
    assert.match(selected.buffer.toString(), /VIS-P572-103/);
    assert.doesNotMatch(selected.buffer.toString(), /VIS-P572-104|VIS:p572/);
    assert.equal((await r.api.raw('GET', path + filters, U.csup)).status, 403);
  }
  const { authzOf } = await import('../src/server/platform/authz/index.js');
  const authz = authzOf(r.d);
  authz.seed();
  const user = fill(r.d, 'iam_users', { company_id: 1, username: 'visitor-review', display_name: 'Reviewer', roles_json: '[]' });
  const grant = r.d.prepare("INSERT INTO iam_assignments (company_id,user_id,role_id,scope_type,scope_ids_json,status,created_by) SELECT 1,?,id,?,?,'ACTIVE','test' FROM iam_roles WHERE code=?");
  grant.run(user, 'COMPANY', '[]', 'CSUP');
  grant.run(user, 'PROJECT', JSON.stringify([r.B]), 'SECSUP');
  authz.invalidate();
  const actor = { companyId: 1, userId: user, user: 'visitor-review', roles: [] };
  const svc = hseOf(r.d).svc;
  assert.equal(svc.visitors.list(actor, {}).meta.total, 105);
  assert.equal(svc.exportVisitors(actor).rows, 0);
  const siteB = fill(r.d, 'org_sites', { company_id: 1, org_project_id: r.B, code: 'B572', name: 'Second site' });
  r.d.prepare('UPDATE scy_visitors SET org_project_id=?, org_site_id=? WHERE id=?').run(r.B, siteB, ids[0]);
  assert.equal(svc.exportVisitors(actor).rows, 1);
  assert.match(svc.exportVisitors(actor).buffer.toString(), /VIS-P572-000/);
});

test('Security register returns the filtered site code on later pages and hides other projects', async () => {
  const r = await ready(opened);
  const site = r.d.prepare('SELECT code FROM org_sites WHERE id = ?').get(r.site).code;
  for (let i = 0; i < 13; i++) {
    fill(r.d, 'scy_incidents', { company_id: 1, org_project_id: r.A, org_site_id: r.site,
      doc_no: 'INC-P576-' + String(i).padStart(2, '0'), incident_type: i === 12 ? 'OTHER' : 'THEFT',
      description: 'Missing gate supplies', occurred_at: '2026-10-01T09:30', status: 'DRAFT' });
  }
  const filter = new URLSearchParams({ q: 'gate supplies', sort: 'docNo', 'filter[type]': 'THEFT', 'filter[site]': site, pageSize: '10', page: '2' });
  const page = await r.call(U.hsee, 'GET', '/security-incidents?' + filter);
  assert.equal(page.json.meta.total, 12);
  assert.deepEqual(page.json.data.map(row => [row.docNo, row.site]), [['INC-P576-10', site], ['INC-P576-11', site]]);
  assert.equal((await r.call(U.hseoX, 'GET', '/security-incidents?' + filter)).json.meta.total, 0);
  assert.equal((await r.call(U.hsee, 'GET', '/security-incidents/options')).status, 403);
});
