import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { fill, ready, U } from './rmc-helpers.js';

const opened = [];
after(async () => { for (const app of opened) await app.close(); });

test('mix and requisition export counts, selection and scope match their sorted registers', async () => {
  const r = await ready(opened);
  const org = { company_id: 1, org_project_id: r.A, org_site_id: r.site };
  const plant = fill(r.d, 'bp_plants', { ...org, code: 'FIX', name: 'Fixture', doc_no: 'PL-FIX', status: 'APPROVED' });
  for (const [route, code, table] of [['mix-designs', 'mix_designs', 'bp_mix_designs'], ['requisitions', 'requisitions', 'bp_requisitions']]) {
    const ids = [];
    for (let i = 0; i < 103; i++) {
      const no = 'FIX-' + String(i).padStart(3, '0');
      const data = route === 'mix-designs' ? { plant_id: plant, code: no, version_no: 2, slump_mm: 100 } : { required_at: '2026-12-11T10:00', qty_milli: (i + 1) * 1000 };
      ids.push(fill(r.d, table, { ...org, ...data, doc_no: no, grade: i === 102 ? 'M30' : 'M25', status: 'APPROVED' }));
    }
    const query = 'q=FIX&filter[grade]=M25&sort=docNo';
    const list = await r.call(U.plm, 'GET', '/' + route + '?' + query + '&page=2&pageSize=100');
    assert.equal(list.json.meta.total, 102);
    assert.deepEqual(list.json.data.map(row => row.docNo), ['FIX-100','FIX-101']);
    for (const url of ['/api/v1/rmc/' + route + '/export?', '/api/v1/ui/lists/rmc.' + code + '/export?format=csv&']) {
      const all = await r.api.raw('GET', url + query, U.plm);
      assert.equal(all.status, 200, all.buffer.toString().slice(0, 200));
      assert.equal(Number(all.headers.get('x-export-rows')), 102);
      assert.match(all.buffer.toString(), /FIX-101/);
      assert.doesNotMatch(all.buffer.toString(), /FIX-102/);
      const selected = await r.api.raw('GET', url + query + '&ids=' + ids.slice(-2).join(','), U.plm);
      assert.equal(Number(selected.headers.get('x-export-rows')), 1);
      assert.match(selected.buffer.toString(), /FIX-101/);
      assert.equal((await r.api.raw('GET', url + query, U.qce)).status, 403);
      const other = await r.api.raw('GET', url + query, U.plmX);
      assert.doesNotMatch(other.buffer.toString(), /FIX-101/);
    }
    const logs = r.d.prepare("SELECT reason FROM core_audit_log WHERE actor=? AND entity=? AND action='export' ORDER BY id").all(U.plm.user, table);
    assert.deepEqual(logs.map(entry => entry.reason), ['102 row(s)', '1 row(s)']);
  }
  r.d.prepare("UPDATE core_feature_flags SET enabled=0 WHERE key='ff.rmc.p2001'").run();
  for (const code of ['mix_designs','requisitions']) {
    assert.equal((await r.api.raw('GET', '/api/v1/ui/lists/rmc.' + code + '/export?format=xlsx', U.plm)).status, 404);
  }
});

test('company-wide QA view with project-only export grants exports only the assigned project', async () => {
  const { authzOf } = await import('../src/server/platform/authz/index.js');
  const { rmcOf } = await import('../src/server/modules/rmc/index.js');
  const r = await ready(opened);
  const authz = authzOf(r.d);
  authz.seed();
  const user = Number(r.d.prepare("INSERT INTO iam_users (company_id, username, display_name, roles_json) VALUES (1,'rmc-scope','Scoped dispatcher','[]')").run().lastInsertRowid);
  const grant = r.d.prepare("INSERT INTO iam_assignments (company_id,user_id,role_id,scope_type,scope_ids_json,status,created_by) SELECT 1,?,id,?,?,'ACTIVE','test' FROM iam_roles WHERE code=?");
  grant.run(user, 'COMPANY', '[]', 'QCE');
  grant.run(user, 'PROJECT', JSON.stringify([r.A]), 'PLANTMGR');
  authz.invalidate();
  const siteB = Number(r.d.prepare("INSERT INTO org_sites (company_id,org_project_id,code,name) VALUES (1,?,'S-B','Site B')").run(r.B).lastInsertRowid);
  for (const [project, site, suffix] of [[r.A, r.site, 'ALLOWED'], [r.B, siteB, 'OUTSIDE']]) {
    const org = { company_id: 1, org_project_id: project, org_site_id: site };
    const plant = fill(r.d, 'bp_plants', { ...org, code: suffix, doc_no: suffix, name: suffix, status: 'APPROVED' });
    fill(r.d, 'bp_mix_designs', { ...org, doc_no: suffix, code: suffix, plant_id: plant, version_no: 1, grade: 'M25' });
    fill(r.d, 'bp_requisitions', { ...org, doc_no: suffix, grade: 'M25', qty_milli: 10000, required_at: '2026-12-11T10:00' });
  }
  const actor = { companyId: 1, user: 'rmc-scope', userId: user, roles: [] };
  const { svc } = rmcOf(r.d);
  for (const register of [svc.mixes, svc.requisitions]) {
    assert.equal(register.list(actor, {}).meta.total, 2);
    const csv = register.exportCsv(actor).buffer.toString();
    assert.match(csv, /ALLOWED/);
    assert.doesNotMatch(csv, /OUTSIDE/);
  }
});
