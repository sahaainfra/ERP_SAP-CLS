import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import '../src/server/modules/registry.js';
import { leakageOf } from '../src/server/modules/bi/leakage.js';
import { todayIST } from '../src/shared/dates.js';
import { setupCompany, startApi } from './helpers.js';

// P719–P721 (briefs: reconcile KPI and drilldown totals; no-data versus zero; drilldown/export parity; no added access): what the pages now say
// rests on the server's figures. The leakage tiles add up to the chart by type, the list by project and the worklist the tiles open; a project with
// no finding has no false-positive rate (null, shown as a dash), not 0 %; the findings export holds the findings of the same filters; the inventory's
// status tiles add up to the widgets, its chart by module adds up to the table, a filter narrows both and the export holds what is shown; the page's
// close form checks what the server checks; and the access is the registry's (the role dashboard for everyone, the two others by their grant).
const B = '/api/v1/bi';
let seq = 0;
const key = () => ({ 'content-type': 'application/json', 'idempotency-key': `p719-${Date.now().toString(36)}-${(seq += 1)}` });
const as = (roles, user) => ({ roles, user, company: '1' });
const cfo = as('CFO', 'p9-cfo'); const aud = as('AUD', 'p9-aud'); const pm = as('PM', 'p9-pm'); const dir = as('DIR', 'p9-dir'); const sys = as('SYSADM', 'p9-sys'); const cli = as('X-CLI', 'p9-cli');
const opened = [];
after(async () => { for (const a of opened) await a.close(); });
const ago = (n) => todayIST(new Date(Date.now() - n * 86_400_000));

test('P719–P721 leakage tiles reconcile and no data is not zero; the inventory adds up and its export follows the filters; access is unchanged', async () => {
  const api = await startApi(); opened.push(api); await setupCompany(api); const { db } = api;
  for (const [n, r] of [['p9-cfo', 'CFO'], ['p9-aud', 'AUD'], ['p9-pm', 'PM'], ['p9-dir', 'DIR'], ['p9-sys', 'SYSADM'], ['p9-cli', 'X-CLI']]) db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(n, n, JSON.stringify([r]), `${n}@example.com`);
  const flag = db.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, 1, 'P719 fixture', 0, 1)");
  for (const code of ['ff.bi.p2701', 'ff.bi.p2702', 'ff.bi.p2703', 'ff.bi.p2709', 'ff.bi.p2710']) flag.run(code);
  db.exec("INSERT INTO hr_gates (company_id, code, name, status, catalogue_version, passed_at) VALUES (1,'G1','Platform','PASSED','test',CURRENT_TIMESTAMP),(1,'G2','Workforce','PASSED','test',CURRENT_TIMESTAMP)");
  const P = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (1, 'P9-P', 'Highway', 'ROAD', 'ACTIVE')").run().lastInsertRowid);
  const Q = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (1, 'P9-Q', 'Depot', 'BUILDING', 'ACTIVE')").run().lastInsertRowid);
  const site = Number(db.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name, status) VALUES (1, ?, 'P9-S1', 'Camp', 'ACTIVE')").run(P).lastInsertRowid);
  db.prepare("INSERT INTO proj_projects (company_id, project_id, pm_user, contract_value, start_date, scheduled_completion, created_by) VALUES (1, ?, 'p9-pm', 100000000, '2026-01-01', '2027-12-31', 'test')").run(P);
  db.exec('PRAGMA foreign_keys = OFF');
  try {
    const bill = db.prepare("INSERT INTO ap_bills (company_id, doc_no, bill_source, org_project_id, org_site_id, partner_id, payee_name, bill_no, bill_date, due_date, total_paise, status) VALUES (1, ?, 'DIRECT', ?, ?, 9001, 'Shree Cement', 'INV-77', ?, ?, 11800000, 'APPROVED')");
    bill.run('P9-APB-1', P, site, ago(10), ago(-20)); bill.run('P9-APB-2', P, site, ago(8), ago(-22));
    const po = db.prepare("INSERT INTO proc_purchase_orders (company_id, doc_no, doc_date, org_project_id, po_site_id, vendor_id, total_amount, status, requested_by) VALUES (1, ?, ?, ?, ?, ?, ?, 'APPROVED', 'buyer')");
    po.run('P9-PO-1', ago(9), P, site, 7001, 20_000_000); po.run('P9-PO-2', ago(7), P, site, 7001, 20_000_000); po.run('P9-PO-3', ago(5), P, site, 7001, 20_000_000);
    const big = Number(po.run('P9-PO-4', ago(2), P, site, 7002, 90_000_000).lastInsertRowid);
    db.prepare("INSERT INTO proc_po_lines (company_id, po_id, line_no, description, qty, uom, rate, benchmark_rate) VALUES (1, ?, 1, 'OPC cement', 100000, 'bag', 45000, 38000)").run(big);
  } finally { db.exec('PRAGMA foreign_keys = ON'); }
  leakageOf(db).run(1, 'test');
  const call = (who, method, path, body) => api.call(method, B + path, { ...who, headers: key(), body });
  const okay = (res, status = 200) => { assert.equal(res.status, status, JSON.stringify(res.json)); return res.json.data; };
  const money = (rows) => Math.round(rows.reduce((a, r) => a + r.valueAtRisk * 100, 0));

  // P721: the tiles are the sum of the chart by type, of the list by project and of the worklist they open
  const tower = okay(await call(cfo, 'GET', '/leakage'));
  assert.ok(tower.tiles.open >= 3, JSON.stringify(tower.tiles));
  assert.equal(money(tower.byRule), Math.round(tower.tiles.valueAtRisk * 100));
  assert.equal(tower.byRule.reduce((a, r) => a + r.count, 0), tower.tiles.open);
  assert.equal(money(tower.byProject), Math.round(tower.tiles.valueAtRisk * 100));
  const active = okay(await call(cfo, 'GET', '/findings?status=ACTIVE&pageSize=100'));
  assert.equal(active.total, tower.tiles.open); assert.equal(Math.round(active.valueAtRisk * 100), Math.round(tower.tiles.valueAtRisk * 100));
  // the project filter: the same figures for P; Q has no finding at all, so there is no rate (null), not 0 %
  const onP = okay(await call(cfo, 'GET', `/leakage?projectId=${P}`));
  assert.equal(onP.tiles.open, tower.tiles.open); assert.equal(onP.tiles.valueAtRisk, tower.tiles.valueAtRisk);
  const onQ = okay(await call(cfo, 'GET', `/leakage?projectId=${Q}`));
  assert.deepEqual([onQ.tiles.open, onQ.tiles.closed, onQ.tiles.pendingFalsePositive, onQ.tiles.falsePositiveRate, onQ.byRule.length], [0, 0, 0, null, 0]);
  assert.equal(onQ.projects.some((p) => p.id === Q), false, 'a project with no finding is not offered in the filter (the page names it)');
  // the export holds the findings of the same filters (one rule)
  const rule = tower.byRule[0].code;
  const listed = okay(await call(cfo, 'GET', `/findings?status=ACTIVE&ruleCode=${rule}&pageSize=100`));
  const csv = await api.raw('GET', `${B}/findings/export?status=ACTIVE&ruleCode=${rule}&format=csv`, cfo);
  assert.equal(csv.status, 200); const text = csv.buffer.toString('utf8');
  for (const f of listed.rows) assert.ok(text.includes(f.docNo), f.docNo);
  for (const f of active.rows.filter((x) => x.ruleCode !== rule)) assert.equal(text.includes(f.docNo), false, f.docNo);
  // the close form checks what the server checks: an outcome, the loss of a confirmed loss, 10 characters for a false positive; a stale version is 409
  const f = active.rows[0];
  const one = okay(await call(cfo, 'GET', `/findings/${f.id}`));
  const fieldsOf = (res) => (res.json.error?.details ?? res.json.error?.errors ?? []).map((x) => x.field);
  const noLoss = await call(cfo, 'POST', `/findings/${f.id}/close`, { outcome: 'CONFIRMED_LOSS', resolution: 'Paid twice', rowVersion: one.rowVersion });
  assert.equal(noLoss.status, 400); assert.ok(fieldsOf(noLoss).includes('lossAmount'), JSON.stringify(noLoss.json));
  const shortFp = await call(cfo, 'POST', `/findings/${f.id}/close`, { outcome: 'FALSE_POSITIVE', resolution: 'Not real', rowVersion: one.rowVersion });
  assert.equal(shortFp.status, 400); assert.ok(fieldsOf(shortFp).includes('resolution'), JSON.stringify(shortFp.json));
  assert.equal((await call(cfo, 'POST', `/findings/${f.id}/close`, { outcome: 'PREVENTED', resolution: 'Held before payment', rowVersion: one.rowVersion + 5 })).status, 409);
  assert.equal((await call(cfo, 'GET', '/findings/999999')).status, 404);

  // P720: the status tiles add up to the widgets, the chart by module to the table; a filter narrows both; the export holds the widgets shown
  const inv = okay(await call(dir, 'GET', '/dashboard-inventory'));
  const T = inv.totals;
  assert.equal(T.ok + T.review + T.retired + T.noProvider, T.widgets);
  assert.equal(inv.byModule.reduce((a, m) => a + m.count, 0), inv.widgets.length); assert.equal(inv.widgets.length, T.widgets);
  assert.equal(inv.roles.filter((r) => r.visible >= 2).length, T.rolesCovered);
  const review = okay(await call(dir, 'GET', '/dashboard-inventory?status=REVIEW'));
  assert.equal(review.totals.widgets, T.review); assert.ok(review.widgets.every((w) => w.status === 'REVIEW'));
  assert.equal(review.byModule.reduce((a, m) => a + m.count, 0), T.review);
  const none = okay(await call(dir, 'GET', '/dashboard-inventory?module=zz'));
  assert.deepEqual([none.totals.widgets, none.byModule.length], [0, 0]);
  const out = await api.raw('GET', `${B}/dashboard-inventory/export?status=REVIEW&format=csv`, dir);
  assert.equal(out.status, 200);
  const lines = out.buffer.toString('utf8').trim().split(/\r?\n/).filter((l) => review.widgets.some((w) => l.startsWith(w.code) || l.startsWith(`"${w.code}"`)));
  assert.equal(lines.length, review.widgets.length);
  const scan = okay(await call(sys, 'POST', '/dashboard-inventory/scans', {}), 201);
  assert.equal(typeof scan.files, 'number');

  // no added access: the role dashboard is everyone's own (the client too); the inventory and the tower follow their grants
  for (const who of [pm, cli, cfo]) assert.equal((await call(who, 'GET', '/role-dashboard')).status, 200);
  for (const who of [pm, cfo, cli]) assert.equal((await call(who, 'GET', '/dashboard-inventory')).status, 403);
  for (const who of [pm, dir, sys, cli]) assert.equal((await call(who, 'GET', '/leakage')).status, 403);
  assert.equal((await call(aud, 'GET', '/leakage')).status, 200);
  assert.equal((await call(pm, 'GET', '/role-dashboard')).json.data.roles[0].role, 'PM');
});
