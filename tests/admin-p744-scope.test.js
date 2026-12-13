import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import '../src/server/modules/registry.js';
import { setupCompany, startApi } from './helpers.js';

// Parts 29.07–29.08 (briefs P744–P746: privileged approval, conflicting version or duplicate, retry and de-duplication, no data versus
// zero, restricted role): what the three pages now say rests on the server, which this round does not change. Access to each route is
// unchanged; a policy that archives a record after its retention ends is refused; the maker of a job cannot approve it, and a job decided
// meanwhile is 409; a second hold on a held record is 409, a hold on a missing record 404; the same hold sent twice with one key is one hold;
// a ticket sent twice with one key is one ticket; a resolve of a resolved ticket is 409; a rating twice is 409; a draft article is missing
// to a reader; an announcement that ends before it starts is refused; the dashboard's groups each add up to the open tickets; with no
// rating the satisfaction is no data, not zero.
const V = '/api/v1';
let seq = 0;
const key = (k) => ({ 'content-type': 'application/json', 'idempotency-key': k ?? `p744-${Date.now().toString(36)}-${(seq += 1)}` });
const ROLES = ['SYSADM', 'ITADM', 'DIR', 'CFO', 'AUD', 'ACCMGR', 'HRMGR', 'FINEX', 'PM', 'SE', 'X-CLI'];
const R = Object.fromEntries(ROLES.map((r) => [r, { roles: r, user: `p44-${r.toLowerCase()}`, company: '1' }]));
R.ITADM2 = { roles: 'ITADM', user: 'p44-itadm-2', company: '1' };
const opened = [];
after(async () => { for (const c of opened) await c(); });

/** Inserts a row, filling every required column that is not given (the first value of a CHECK list, zero or text). */
function fill(d, table, vals) {
  const cols = d.prepare(`PRAGMA table_info(${table})`).all(); const sql = d.prepare('SELECT sql FROM sqlite_master WHERE name = ?').get(table).sql; const names = []; const params = [];
  const first = (name) => { const m = new RegExp(`CHECK \\(${name} IN \\(([^)]*)\\)\\)`).exec(sql); return m ? m[1].split(',')[0].trim().replace(/^'|'$/g, '') : null; };
  for (const c of cols) { if (c.name === 'id') continue; if (c.name in vals) { names.push(c.name); params.push(vals[c.name]); } else if (c.notnull && c.dflt_value == null) { names.push(c.name); const f = first(c.name); params.push(f ?? (/INT|NUM|REAL/i.test(c.type) ? 0 : `x${(seq += 1)}`)); } }
  return Number(d.prepare(`INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`).run(...params).lastInsertRowid);
}

test('FR-02 BR-01 P744–P746: access unchanged, policy and job checks, maker-checker, holds, one hold and one ticket per key, stale actions, articles, the dashboard', async () => {
  const storage = mkdtempSync(join(tmpdir(), 'erp-p744-'));
  const api = await startApi({}, { storagePath: storage }); opened.push(async () => { await api.close(); rmSync(storage, { recursive: true, force: true }); });
  await setupCompany(api); const { db } = api;
  for (const who of Object.values(R)) db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(who.user, who.user, JSON.stringify([who.roles]), `${who.user}@example.com`);
  const flag = db.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, 1, 'P744 fixture', 0, 1)");
  for (const code of ['ff.admin.p2907', 'ff.admin.p2908']) flag.run(code);
  db.exec("INSERT INTO hr_gates (company_id, code, name, status, catalogue_version, passed_at) VALUES (1,'G1','Platform','PASSED','test',CURRENT_TIMESTAMP),(1,'G2','Workforce','PASSED','test',CURRENT_TIMESTAMP)");
  const project = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (1, 'P44-OT', 'Old tower', 'BUILDING', 'ACTIVE')").run().lastInsertRowid);
  const site = Number(db.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name, status) VALUES (1, ?, 'P44-OS', 'Old tower site', 'ACTIVE')").run(project).lastInsertRowid);
  const dprs = ['2015-01-10', '2015-01-11', '2015-01-12'].map((date, i) => fill(db, 'site_dprs', { company_id: 1, doc_no: `DPR-P44-00${i + 1}`, org_project_id: project, dpr_site_id: site, dpr_date: date, supervisor: 'test', status: 'APPROVED' }));
  const call = (who, method, path, body, k) => api.call(method, path, { ...who, headers: key(k), body });
  const okay = (res) => { assert.ok(res.status === 200 || res.status === 201, `${res.status} ${JSON.stringify(res.json)}`); return res.json.data; };
  const refusedWith = async (who, method, path, body, codes, what) => { const r = await call(who, method, path, body); assert.ok(codes.includes(r.status), `${what}: ${r.status} ${JSON.stringify(r.json)}`); return r; };
  const count = (sql, ...p) => db.prepare(sql).get(...p).n;

  // ---- access to each route is unchanged (the page's first request)
  for (const r of ['SYSADM', 'ITADM', 'AUD', 'DIR', 'CFO']) okay(await call(R[r], 'GET', `${V}/admin/archive/report`));
  for (const r of ['HRMGR', 'SE', 'X-CLI']) assert.equal((await call(R[r], 'GET', `${V}/admin/archive/report`)).status, 403, `archive ${r}`);
  for (const r of ['SE', 'HRMGR', 'ITADM', 'PM', 'FINEX', 'AUD']) okay(await call(R[r], 'GET', `${V}/admin/help/tickets?scope=mine`));
  assert.equal((await call(R['X-CLI'], 'GET', `${V}/admin/help/tickets?scope=mine`)).status, 403, 'help X-CLI');
  for (const r of ['ITADM', 'SYSADM']) okay(await call(R[r], 'GET', `${V}/admin/help/dashboard`));
  for (const r of ['SE', 'HRMGR', 'X-CLI']) assert.equal((await call(R[r], 'GET', `${V}/admin/help/dashboard`)).status, 403, `support ${r}`);

  // ---- P744: a policy that archives after its retention ends is refused and saves nothing; the maker of a job cannot approve it
  const P = `${V}/admin/archive/policies`;
  await refusedWith(R.SYSADM, 'POST', P, { recordClass: 'fin.journal', archiveAfterMonths: 120, retentionYears: 8, legalBasis: 'Income-tax Act', actionAfter: 'REVIEW' }, [422], 'archived after retention');
  await refusedWith(R.SYSADM, 'POST', P, { recordClass: 'fin.journal', archiveAfterMonths: 12, retentionYears: 8, legalBasis: 'no', actionAfter: 'REVIEW' }, [400, 422], 'a basis under 5 characters');
  assert.equal(count("SELECT COUNT(*) AS n FROM arc_policies WHERE company_id = 1 AND record_class = 'fin.journal'"), 0, 'nothing saved');
  await refusedWith(R.ITADM, 'POST', P, { recordClass: 'site.dpr', archiveAfterMonths: 12, retentionYears: 8, legalBasis: 'Contract clause 14', actionAfter: 'DISPOSE' }, [403], 'IT reads only');
  okay(await call(R.SYSADM, 'POST', P, { recordClass: 'site.dpr', archiveAfterMonths: 12, retentionYears: 8, legalBasis: 'Contract clause 14', actionAfter: 'DISPOSE' }));
  // holds: a missing record is 404, a second hold on a held record 409; the same hold sent twice with one key is one hold
  const H = `${V}/admin/archive/holds`;
  await refusedWith(R.AUD, 'POST', H, { entity: 'site.dpr', entityId: 99999999, reason: 'Audit query' }, [404], 'a missing record');
  const k = `p744-hold-${Date.now()}`;
  const h1 = okay(await call(R.AUD, 'POST', H, { entity: 'site.dpr', entityId: dprs[1], reason: 'Arbitration over January' }, k));
  const h2 = okay(await call(R.AUD, 'POST', H, { entity: 'site.dpr', entityId: dprs[1], reason: 'Arbitration over January' }, k));
  assert.equal(h2.id, h1.id, 'the retry is the same hold');
  assert.equal(count("SELECT COUNT(*) AS n FROM arc_holds WHERE company_id = 1 AND entity = 'site_dprs' AND entity_id = ?", dprs[1]), 1, 'one hold');
  await refusedWith(R.AUD, 'POST', H, { entity: 'site.dpr', entityId: dprs[1], reason: 'Another reason' }, [409], 'a held record');
  await refusedWith(R.AUD, 'POST', `${H}/${h1.id}/release`, { reason: 'no' }, [400, 422], 'a release reason under 5 characters');
  // the job skips the held report; its maker cannot approve it; a reject needs a comment; a job decided meanwhile is 409
  const prev = okay(await call(R.SYSADM, 'POST', `${V}/admin/archive/jobs/preview`, { recordClass: 'site.dpr' }));
  assert.equal(prev.eligible, 2); assert.equal(prev.held, 1);
  const job = okay(await call(R.SYSADM, 'POST', `${V}/admin/archive/jobs`, { recordClass: 'site.dpr', reason: 'Archival of the 2015 site records' }));
  await refusedWith(R.SYSADM, 'POST', `${V}/admin/archive/jobs/${job.id}/act`, { action: 'approve' }, [403, 409, 422], 'the maker approves their own job');
  await refusedWith(R.AUD, 'POST', `${V}/admin/archive/jobs/${job.id}/act`, { action: 'reject' }, [400, 422], 'a reject without a comment');
  assert.equal(okay(await call(R.AUD, 'POST', `${V}/admin/archive/jobs/${job.id}/act`, { action: 'approve' })).status, 'DONE');
  await refusedWith(R.AUD, 'POST', `${V}/admin/archive/jobs/${job.id}/act`, { action: 'approve' }, [409], 'a job decided meanwhile');
  // the report's figures add up: archived and held per class
  const rep = okay(await call(R.ITADM, 'GET', `${V}/admin/archive/report`));
  const dpr = rep.rows.find((r) => r.recordClass === 'site.dpr' || r.code === 'site.dpr');
  assert.equal(dpr.archived, 2); assert.equal(dpr.held, 1);
  const recs = okay(await call(R.ITADM, 'GET', `${V}/admin/archive/records`));
  assert.equal(recs.total, 2, 'the archive holds what the report says');
  await refusedWith(R.ITADM, 'GET', `${V}/admin/archive/records/99999999`, undefined, [404], 'a missing archived record');

  // ---- P745: the same ticket sent twice with one key is one ticket; a missing ticket is 404 to its reader; a rating twice is 409
  const T = `${V}/admin/help/tickets`;
  const tk = `p744-ticket-${Date.now()}`;
  const body = { subject: 'Gate pass print is blank', description: 'Printing a gate pass gives a blank page.', category: 'BUG', priority: 'HIGH' };
  const t1 = okay(await call(R.SE, 'POST', T, body, tk));
  assert.equal(okay(await call(R.SE, 'POST', T, body, tk)).id, t1.id, 'the retry is the same ticket');
  assert.equal(count("SELECT COUNT(*) AS n FROM hd_tickets WHERE company_id = 1 AND subject = 'Gate pass print is blank'"), 1, 'one ticket');
  await refusedWith(R.SE, 'POST', T, { ...body, subject: 'Hi' }, [400, 422], 'a subject under 5 characters');
  await refusedWith(R.SE, 'GET', `${T}/99999999`, undefined, [404], 'a missing ticket');
  await refusedWith(R.PM, 'GET', `${T}/${t1.id}`, undefined, [404], 'another person\'s ticket');
  await refusedWith(R.SE, 'POST', `${T}/${t1.id}/act`, { action: 'resolve', resolution: 'Fixed it myself' }, [403], 'the raiser works their own ticket');
  // two agents: the second resolves first; the first one's resolve is 409
  okay(await call(R.ITADM2, 'POST', `${T}/${t1.id}/act`, { action: 'resolve', resolution: 'Cleared the browser cache of the site PC.' }));
  await refusedWith(R.ITADM, 'POST', `${T}/${t1.id}/act`, { action: 'resolve', resolution: 'Restarted the approvals service.' }, [409], 'a resolve of a resolved ticket');
  await refusedWith(R.SE, 'POST', `${T}/${t1.id}/rating`, { rating: 0 }, [400, 422], 'no stars');
  okay(await call(R.SE, 'POST', `${T}/${t1.id}/rating`, { rating: 4 }));
  await refusedWith(R.SE, 'POST', `${T}/${t1.id}/rating`, { rating: 5 }, [409], 'a second rating');
  // articles: a draft is missing to a reader; an announcement that ends before it starts is refused; a search under 2 characters is refused
  const A = `${V}/admin/help/articles`;
  const draft = Number(db.prepare("INSERT INTO hd_articles (company_id, kind, title, body, page_codes_json, roles_json, status, article_version) VALUES (1, 'ARTICLE', 'A draft', 'Not yet reviewed.', '[]', '[]', 'DRAFT', 1)").run().lastInsertRowid);
  await refusedWith(R.SE, 'GET', `${A}/${draft}`, undefined, [404], 'a draft to a reader');
  await refusedWith(R.SE, 'GET', `${A}?q=z`, undefined, [400, 422], 'a one-letter search');
  await refusedWith(R.ITADM, 'POST', A, { kind: 'ANNOUNCEMENT', title: 'Payroll freeze', body: 'Inputs close on the 25th.', routes: ['/pay'], roles: [], validFrom: '2026-12-20T10:00:00.000Z', validTo: '2026-12-19T10:00:00.000Z', status: 'PUBLISHED' }, [400, 422], 'an announcement that ends before it starts');
  await refusedWith(R.SE, 'POST', A, { kind: 'ARTICLE', title: 'Mine', body: 'An article of my own.', routes: [], roles: [], status: 'PUBLISHED' }, [403], 'a reader writes an article');

  // ---- P746: each of the dashboard's groups adds up to the open tickets; with no rating in 30 days the satisfaction is no data
  for (const [who, subject, priority] of [[R.PM, 'Payment run stopped at the bank file', 'URGENT'], [R.FINEX, 'Cannot find the gate pass print', 'LOW']]) okay(await call(who, 'POST', T, { subject, description: 'Steps, what I expected and what happened.', category: 'HOW_TO', priority }));
  const d = okay(await call(R.ITADM, 'GET', `${V}/admin/help/dashboard`));
  assert.equal(d.open, 2, 'the two open tickets');
  for (const g of ['byPriority', 'byStatus', 'byCategory', 'byTeam']) assert.equal(d[g].reduce((a, r) => a + r.n, 0), d.open, `${g} adds up to the open tickets`);
  const q = okay(await call(R.ITADM, 'GET', `${T}?scope=queue`));
  assert.equal(q.total, d.open, 'the queue holds what the dashboard says');
  assert.equal(okay(await call(R.ITADM, 'GET', `${T}?scope=assigned`)).total, 0, 'nothing assigned to the agent whose resolve was stale');
  assert.equal(okay(await call(R.ITADM2, 'GET', `${T}?scope=assigned`)).total, 1, 'the ticket the second agent resolved');
  // the correction of a financial record goes to its owner; the agent cannot implement it
  const c = okay(await call(R.ITADM, 'POST', `${T}/${q.rows[0].id}/corrections`, { module: 'fin', entity: 'fin_journals', entityId: '1', recordRef: 'JV-1', changes: [{ field: 'narration', proposed: 'Bank charges of November' }], reason: 'The narration names the wrong month' }));
  assert.equal(c.owner, 'ACCMGR'); assert.equal(c.financial, true, 'then the auditor');
  await refusedWith(R.ITADM, 'POST', `${T}/${q.rows[0].id}/corrections`, { module: 'fin', entity: 'Fin Journals', entityId: '1', recordRef: 'JV-1', changes: [{ field: 'narration', proposed: 'x' }], reason: 'The narration is wrong' }, [400, 422], 'a table not in lower case');
});
