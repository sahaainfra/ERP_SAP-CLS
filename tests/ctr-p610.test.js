import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { U as CU, as, key, ready, approvedContract, fill } from './ctr-helpers.js';

// P612 P614 P615: the LD exposure CSV keeps the project the page shows; the Measurement Book export is the list as shown (search, filters)
// within the export grant as well as the view grant, behind the flag; the MB abstract's project list needs only the view grant.
const U = { ...CU, mse: as('SE', 'mse1') };
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const day = (n) => new Date(Date.now() + 5.5 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
const raw = async (r, who, path) => { const x = await r.api.raw('GET', `/api/v1${path}`, { ...who }); return { status: x.status, lines: x.buffer.toString('utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/), name: /filename="([^"]+)"/.exec(x.headers.get('content-disposition') ?? '')?.[1] }; };

test('FR-05 P612 the LD exposure CSV keeps the project of the page; every project without one', async () => {
  const r = await ready(opened); const k = await approvedContract(r, { contractNo: 'SHA/2026/LD' });
  r.d.prepare("UPDATE ctr_contracts SET completion_date = ?, ld_rate_bp = 5, ld_basis = 'PER_DAY', ld_cap_bp = 1000 WHERE id = ?").run(day(-30), k.id);
  const all = await raw(r, U.com, '/ctr/ld-exposure/export'); assert.equal(all.status, 200); assert.equal(all.lines[0], 'Contract,Project,Completion,EOT days,Delay days,LD,Cap,Capped,Deducted,Exposure'); assert.equal(all.lines.length, 2); assert.match(all.lines[1], /^SHA\/2026\/LD,/);
  const a = await raw(r, U.com, `/ctr/ld-exposure/export?projectId=${r.A}`); assert.deepEqual(a.lines, all.lines, 'the project of the contract: the same row');
  const b = await raw(r, U.com, `/ctr/ld-exposure/export?projectId=${r.B}`); assert.equal(b.status, 200); assert.equal(b.lines.length, 1, 'another project: the header only');
  assert.equal((await raw(r, U.com, '/ctr/ld-exposure/export?projectId=abc')).status, 400, 'a project that is not an id is refused');
  assert.equal((await raw(r, U.xcli, '/ctr/ld-exposure/export')).status, 403);
  assert.deepEqual((await r.call(U.com, 'GET', `/ld-exposure?projectId=${r.B}`)).json.data.rows, [], 'the page reads the same project');
});

test('FR-05 P614 P615 the Measurement Book export is the list as shown within the export grant; the abstract lists projects to who may only view', async () => {
  const r = await ready(opened, { baseline: false }); const bc = (who, method, path, body) => r.api.call(method, `/api/v1/bill${path}`, { ...who, headers: key(), body });
  const ver = fill(r.d, 'proj_boq_versions', { company_id: 1, org_project_id: r.A, vtype: 'CONTRACT', version_no: 1, name: 'Contract BOQ', status: 'APPROVED', frozen_at: '2026-03-30' });
  const item = fill(r.d, 'proj_boq_lines', { company_id: 1, version_id: ver, line_kind: 'ITEM', item_code: '2.1', description: 'RCC M25 in footings', uom: 'cum', qty: 100_000, rate: 60_000_000, amount: 0 });
  const loc = fill(r.d, 'proj_locations', { company_id: 1, project_id: r.A, loc_type: 'BLOCK', code: 'B1', name: 'Block 1' });
  for (const description of ['Footing F1 to F6', 'Footing F7 to F8']) { const c = await bc(U.mse, 'POST', '/mb-entries', { projectId: r.A, boqLineId: item, locationId: loc, description, template: 'VOLUME', nos: 2, length: 2.5, breadth: 2.5, depth: 0.6, deduction: 0, measuredOn: day(-1) }); assert.equal(c.status, 201, JSON.stringify(c.json)); }
  const all = await raw(r, U.qs, '/ui/lists/bill.mb_entries/export?format=csv'); assert.equal(all.status, 200, all.lines.join('\n')); assert.ok(all.lines.some((l) => l.includes('Footing F1 to F6')) && all.lines.some((l) => l.includes('Footing F7 to F8')));
  const one = await raw(r, U.qs, '/ui/lists/bill.mb_entries/export?format=csv&q=F7'); assert.equal(one.status, 200); assert.ok(one.lines.some((l) => l.includes('Footing F7 to F8'))); assert.ok(!one.lines.some((l) => l.includes('Footing F1 to F6')), 'the search of the list is kept'); assert.ok(one.lines.some((l) => /: 1 row\(s\)/.test(l)));
  assert.equal((await raw(r, U.mse, '/ui/lists/bill.mb_entries/export?format=csv')).status, 403, 'the site engineer sees the book but holds no export grant');
  assert.equal((await raw(r, U.pm, '/ui/lists/bill.mb_entries/export?format=csv')).status, 200, 'the project manager holds both grants');
  // the abstract: its projects need only the view grant (the project manager); who may not view is refused
  for (const who of [U.pm, U.qs]) { const p = await bc(who, 'GET', '/mb-abstract/projects'); assert.equal(p.status, 200, `${who.roles}`); assert.ok(p.json.data.some((x) => x.id === r.A), `${who.roles} sees project A`); }
  assert.equal((await bc(U.pm, 'GET', '/mb-entries/options')).status, 403, 'the options of the record form stay with who may record');
  assert.equal((await bc(U.xcli, 'GET', '/mb-abstract/projects')).status, 403);
  r.d.prepare("UPDATE core_feature_flags SET enabled = 0 WHERE key = 'ff.bill.p2201'").run();
  assert.equal((await bc(U.qs, 'GET', '/mb-abstract/projects')).status, 404); assert.equal((await raw(r, U.qs, '/ui/lists/bill.mb_entries/export?format=csv')).status, 404, 'no export with the flag off');
});
