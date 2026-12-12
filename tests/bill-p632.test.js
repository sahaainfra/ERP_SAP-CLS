import { billOf } from '../src/server/modules/bill/index.js';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { U, fill, ready } from './ctr-helpers.js';

const opened = [];
after(async () => { for (const app of opened) await app.close(); });

test('P632 register and legacy CSV respect selection, filters, sort, permissions and flag past row 100', async () => {
  const r = await ready(opened, { baseline: false });
  const ids = [];
  for (let i = 0; i < 105; ++i) {
    const period = new Date(Date.UTC(2015, i, 1)).toISOString().slice(0, 7);
    ids.push(fill(r.d, 'bill_cvr_reports', {
      company_id: 1, org_project_id: r.A, period, as_of: period + '-28', doc_no: 'MONTH-' + period,
      status: i === 104 ? 'CANCELLED' : 'DRAFT', value_lines_json: '[]', expense_lines_json: '[]',
    }));
  }
  const endpoints = ['/bill/reports/export', '/ui/lists/bill.cvr/export'];
  const get = (path, who = U.qs, query = '') => r.api.raw('GET', '/api/v1' + path + '?format=csv' + query, { ...who });
  for (const path of endpoints) {
    const all = await get(path, U.qs, '&sort=period&page=2&pageSize=25');
    assert.equal(all.status, 200, all.buffer.toString().slice(0, 300));
    const csv = all.buffer.toString();
    assert.equal(csv.match(/MONTH-/g)?.length, 104);
    assert.ok(csv.indexOf('MONTH-2015-01') < csv.indexOf('MONTH-2023-08'));
    assert.ok(!csv.includes('MONTH-2023-09'));
    if (path === endpoints[0]) assert.ok(csv.startsWith('\uFEFFCVR,Project,Month,Value,Cost,Margin,Margin %,Budget margin %,Previous month %,Forecast margin %,Approval'));
    const one = await get(path, U.qs, '&filter%5Bstatus%5D=DRAFT&q=2015&ids=' + [ids[0], ids[100]].join(','));
    assert.equal(one.status, 200, one.buffer.toString());
    assert.deepEqual(one.buffer.toString().match(/MONTH-\d+-\d+/g), ['MONTH-2015-01']);
    assert.equal((await get(path, U.pm)).status, 403);
  }
  // PM can read both projects. The QS export assignment only covers project B.
  const { reports } = billOf(r.d).svc;
  const actor = { user: 'survey', companyId: 1, roles: ['PM', 'QS'] };
  assert.equal(reports.list(actor, {}).meta.total, 104);
  const grants = structuredClone(actor.grants);
  const scope = grants.grants.get('bill.report.export').allow;
  scope.company = false;
  scope.projects = new Set([r.B]);
  const restricted = { ...actor, grants };
  assert.equal(reports.exportCsv(restricted).rows, 0);
  r.d.prepare('UPDATE bill_cvr_reports SET org_project_id = ? WHERE id = ?').run(r.B, ids[0]);
  assert.equal(reports.exportCsv(restricted).rows, 1);
  r.d.prepare('UPDATE core_feature_flags SET enabled = 0 WHERE key = ?').run('ff.bill.p2209');
  for (const path of endpoints) assert.equal((await get(path)).status, 404);
});
