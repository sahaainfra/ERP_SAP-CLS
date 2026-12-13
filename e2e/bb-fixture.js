// Parts 30.03–30.04 (briefs P749–P750): the synthetic world of the page completion audit and test coverage.
import { expect } from '@playwright/test';
import { company, db, H } from './hse-helpers.js';

// Two companies, each with ff.qa.p3003 and p3004 and one user for each role:
//  - the main company: IT (the release reviewer) has run the static scan of every page, and recorded a manual audit (as the PM) of a page
//    owned by the HR manager, with a failed checklist point and two open defects; IT has asked to reschedule the first defect to a later
//    part, which waits for the page's owner (the independent checker). IT has synchronised the test catalogue and recorded a CI run of two
//    of its tests (one passed, one failed);
//  - the empty company has no scan, no audit and no test catalogue (no data, not zero).
export const BB_ROLES = ['SYSADM', 'ITADM', 'AUD', 'DIR', 'CFO', 'HRMGR', 'ACCMGR', 'PM', 'FINEX', 'SE', 'X-CLI'];
const FLAGS = ['ff.qa.p3003', 'ff.qa.p3004'];

/** @returns {Promise<any>} */
export async function bbWorld(request, tag) {
  const T = tag.toUpperCase(); const low = tag.toLowerCase();
  const c = await company(request, T); const empty = await company(request, `${T}E`);
  const u = (r) => `${low}-${r.toLowerCase()}`;
  const d = db();
  try {
    for (const co of [c, empty]) {
      for (const r of BB_ROLES) d.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(co, `${u(r)}${co === empty ? '-e' : ''}`, u(r), JSON.stringify([r]), `${u(r)}${co === empty ? '-e' : ''}@example.com`);
      for (const f of FLAGS) d.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, ?, 'P749 fixture', 0, 1)").run(f, co);
    }
  } finally {
    d.close();
  }
  let req = request; // the request context of the test that uses the world (one world serves the tests of one size)
  const call = async (role, method, path, data, co = c) => {
    const res = await req.fetch(`/api/v1${path}`, { method, headers: H(role, co, `${u(role)}${co === empty ? '-e' : ''}`), data });
    expect(res.status(), `${role} ${method} ${path}: ${await res.text()}`).toBeLessThan(300);
    return (await res.json()).data;
  };
  // the page audit: the static scan, then a manual audit of an HR page with two open defects, the first asked to move to a later part
  const scan = await call('ITADM', 'POST', '/tst/page-audits/static-scan', {});
  const hr = await call('ITADM', 'GET', '/tst/page-audits?module=hr&pageSize=50');
  const target = hr.rows.find((p) => p.owner === 'HRMGR') ?? hr.rows[0];
  const points = hr.checklist.map((x, i) => ({ code: x.code, result: i === 0 ? 'FAIL' : 'PASS', ...(i === 0 ? { note: 'The table scrolls the page sideways at 360 px' } : {}) }));
  const audit = await call('ITADM', 'POST', '/tst/page-audits', { pageCode: target.code, roleTested: 'PM', checklist: points,
    defects: [{ title: 'The filters overlap the dock on a phone', severity: 'MAJOR', checklist: hr.checklist[0].code }, { title: 'The export has no outcome message', severity: 'MINOR' }], notes: 'Synthetic audit of the P749 fixture' });
  const resched = await call('ITADM', 'POST', `/tst/page-audits/${audit.id}/defects/1/reschedule`, { targetPart: '31.01', reason: 'Needs the new shell dock of part 31.01' });
  // the test catalogue: synchronised, then a CI run of two of its tests (one passed, one failed)
  const synced = await call('ITADM', 'POST', '/tst/tests/sync', {});
  const list = await call('ITADM', 'GET', '/tst/tests?pageSize=2');
  const [pass, fail] = list.tests.rows;
  const run = await call('ITADM', 'POST', '/tst/test-runs', { source: 'CI', suite: 'UNIT_API', commitRef: 'abcdef1', results: [{ file: pass.file, name: pass.name, result: 'PASS', durationMs: 120 }, { file: fail.file, name: fail.name, result: 'FAIL', durationMs: 340 }] });
  return { c, empty, T, low, u, call, scan, target, audit, resched, synced, pass, fail, run, bind: (r) => { req = r; } };
}
