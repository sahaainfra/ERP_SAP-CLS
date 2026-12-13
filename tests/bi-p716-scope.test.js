import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import '../src/server/modules/registry.js';
import { todayIST } from '../src/shared/dates.js';
import { setupCompany, startApi } from './helpers.js';

// P716–P718 (briefs: reconcile KPI and drilldown totals; no-data versus zero; drilldown/export parity; no cross-scope reporting): what the pages
// now say rests on the server's figures. The health chart's bars each add up to the projects of the matrix ("each bar counts the N projects
// shown"); a project with no approved source has no figure (null) and reads "no certified data", never zero; the export holds the projects of
// the same filters as the page; the alerts' filters are the worklist's; a draft scenario is its author's alone, so it is neither listed for
// nor comparable by another role, and the comparison's export holds the scenarios compared.
const B = '/api/v1/bi';
let seq = 0;
const key = () => ({ 'content-type': 'application/json', 'idempotency-key': `p716-${Date.now().toString(36)}-${(seq += 1)}` });
const as = (roles, user) => ({ roles, user, company: '1' });
const dir = as('DIR', 'p7-dir'); const cfo = as('CFO', 'p7-cfo'); const pcm = as('PCMGR', 'p7-pcm'); const pd = as('PD', 'p7-pd'); const pm = as('PM', 'p7-pm');
const opened = [];
after(async () => { for (const a of opened) await a.close(); });
const shift = (ym, n) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
const monthEnd = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };

test('P716–P718 health adds up to the matrix, missing data is not zero, the export follows the filters, a draft scenario stays its author\'s', async () => {
  const api = await startApi(); opened.push(api); await setupCompany(api); const { db } = api;
  for (const [n, r] of [['p7-dir', 'DIR'], ['p7-cfo', 'CFO'], ['p7-pcm', 'PCMGR'], ['p7-pd', 'PD'], ['p7-pm', 'PM']]) db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(n, n, JSON.stringify([r]), `${n}@example.com`);
  const flag = db.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, 1, 'P716 fixture', 0, 1)");
  for (const code of ['ff.bi.p2701', 'ff.bi.p2702', 'ff.bi.p2703', 'ff.bi.p2704', 'ff.bi.p2711', 'ff.site.p1405', 'ff.fin.p2311', 'ff.fin.p2312']) flag.run(code);
  db.exec("INSERT INTO hr_gates (company_id, code, name, status, catalogue_version, passed_at) VALUES (1,'G1','Platform','PASSED','test',CURRENT_TIMESTAMP),(1,'G2','Workforce','PASSED','test',CURRENT_TIMESTAMP)");
  const project = (code, sector) => { const id = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (1, ?, ?, 'ROAD', 'ACTIVE')").run(code, `${code} works`).lastInsertRowid); db.prepare("INSERT INTO proj_projects (company_id, project_id, status, lifecycle_state, sector, pm_user) VALUES (1, ?, 'APPROVED', 'EXECUTION', ?, 'p7-pm')").run(id, sector); return id; };
  const A = project('P7-A', 'ROADS'); const Bp = project('P7-B', 'BUILDINGS'); project('P7-N', 'BUILDINGS');
  const last = shift(todayIST().slice(0, 7), -1);
  for (const [doc, id, spi, cpi, eac] of [['P7-1', A, 8200, 9400, 48_500_000_000], ['P7-2', Bp, 9800, 9900, 21_000_000_000]]) {
    const p = Number(db.prepare("INSERT INTO prs_periods (company_id, doc_no, org_project_id, period_type, period_start, period_end, status) VALUES (1, ?, ?, 'MONTH', ?, ?, 'APPROVED')").run(doc, id, `${last}-01`, monthEnd(last)).lastInsertRowid);
    db.prepare('INSERT INTO prs_evm (company_id, org_project_id, period_id, period_end, spi, cpi) VALUES (1, ?, ?, ?, ?, ?)').run(id, p, monthEnd(last), spi, cpi);
    db.prepare("INSERT INTO fc_forecasts (company_id, doc_no, org_project_id, period, version_no, eac_total_paise, status) VALUES (1, ?, ?, ?, 1, ?, 'APPROVED')").run(`FC-${doc}`, id, last, eac);
  }
  const call = (who, method, path, body) => api.call(method, B + path, { ...who, headers: key(), body });
  const okay = (res, status = 200) => { assert.equal(res.status, status, JSON.stringify(res.json)); return res.json.data; };
  for (const code of ['spi', 'cpi', 'eac']) { const r = okay(await call(pcm, 'POST', '/metrics/certifications', { code, certify: true, reason: 'Checked against the approved source' }), 201); okay(await call(cfo, 'POST', `/metrics/certifications/${r.id}/act`, { action: 'approve', version: r.version })); }

  // P716: every dimension's bar adds up to the matrix; the EAC tile is the sum of the projects shown; the project with no source has nulls
  const all = okay(await call(dir, 'GET', '/control-tower'));
  assert.equal(all.matrix.total, 3);
  for (const [dim, counts] of Object.entries(all.dimensions)) assert.equal(Object.values(counts).reduce((a, b) => a + b, 0), all.matrix.total, dim);
  const eac = all.tiles.find((x) => x.key === 'eac');
  assert.equal(eac.value, all.matrix.rows.reduce((a, r) => a + (r.metrics.eac?.value ?? 0), 0)); assert.equal(eac.projects, 2, 'only the projects with a figure count');
  const n = all.matrix.rows.find((r) => r.code === 'P7-N');
  assert.equal(n.metrics.eac, null, 'no source: no figure, not zero'); assert.equal(n.metrics.spi, null); assert.equal(n.health.overall, 'NONE');
  // a filter narrows the tiles, the health and the export alike
  const built = okay(await call(dir, 'GET', '/control-tower?sector=BUILDINGS'));
  assert.equal(built.matrix.total, 2); for (const counts of Object.values(built.dimensions)) assert.equal(Object.values(counts).reduce((a, b) => a + b, 0), 2);
  assert.equal(built.tiles.find((x) => x.key === 'eac').value, 210_000_000);
  const csv = await api.raw('GET', `${B}/control-tower/export?sector=BUILDINGS&format=csv`, dir);
  assert.equal(csv.status, 200); assert.equal(csv.headers.get('x-export-rows'), '2', 'the export holds the projects of the same filters');
  // no added access: the project manager holds no control tower, alerts or scenarios
  assert.equal((await call(pm, 'GET', '/control-tower')).status, 403); assert.equal((await call(pm, 'GET', '/exec-alerts')).status, 403); assert.equal((await call(pm, 'GET', '/scenarios/drivers')).status, 403);

  // P718: a draft is its author's alone; another role neither lists it nor compares it; the comparison's export holds the scenarios compared
  const drivers = [{ type: 'WAGE_RATE', pct: 8 }];
  const s1 = okay(await call(cfo, 'POST', '/scenarios', { name: 'Wages up', projectId: A, drivers, save: true }), 201);
  const s2 = okay(await call(cfo, 'POST', '/scenarios', { name: 'Wages up more', projectId: A, drivers: [{ type: 'WAGE_RATE', pct: 12 }], save: true }), 201);
  const draft = okay(await call(cfo, 'POST', '/scenarios', { name: 'Private draft', projectId: A, drivers, save: false }), 201);
  assert.deepEqual(okay(await call(pd, 'GET', '/scenarios')).rows.map((r) => r.id).sort(), [s1.id, s2.id].sort(), 'the draft is not listed for the project director');
  assert.equal((await call(pd, 'GET', `/scenarios/compare?ids=${s1.id},${draft.id}`)).status, 404, 'nor compared');
  const cmp = okay(await call(pd, 'GET', `/scenarios/compare?ids=${s1.id},${s2.id}`));
  assert.equal(cmp.scenarios.length, 2); assert.equal(cmp.sameProject, true);
  const out = await api.raw('GET', `${B}/scenarios/compare/export?ids=${s1.id},${s2.id}&format=csv`, pd);
  assert.equal(out.status, 200);
  const text = out.buffer.toString('utf8');
  for (const s of [s1, s2]) assert.ok(text.includes(s.docNo), `the export holds ${s.docNo}`);
});
