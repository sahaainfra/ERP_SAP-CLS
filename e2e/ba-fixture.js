// Parts 30.01–30.02 (briefs P747–P748): the synthetic world of the integration matrix and reconciliation health.
import { expect } from '@playwright/test';
import { company, db, H } from './hse-helpers.js';
import { buildThreads } from '../tests/tst-fixtures.js';

// Two companies, each with ff.qa.p3001 and p3002 and one user for each role:
//  - the main company has every business thread built end to end (tests/tst-fixtures.js: all threads green; the receivable the fixture never
//    posts is a Critical sub-ledger difference). IT (the release reviewer) has run one integration check (ITR-000001, green) and one latency
//    probe, and the CFO has run one reconciliation (RCN-000001);
//  - the empty company has no business record, no check and no reconciliation (no data, not zero).
export const BA_ROLES = ['SYSADM', 'ITADM', 'SUPADM', 'AUD', 'DIR', 'CFO', 'HRMGR', 'PM', 'SE', 'X-CLI'];
const FLAGS = ['ff.qa.p3001', 'ff.qa.p3002'];

/** @returns {Promise<any>} */
export async function baWorld(request, tag) {
  const T = tag.toUpperCase(); const low = tag.toLowerCase();
  const c = await company(request, T); const empty = await company(request, `${T}E`);
  const u = (r) => `${low}-${r.toLowerCase()}`;
  const d = db();
  try {
    for (const co of [c, empty]) {
      for (const r of BA_ROLES) d.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(co, `${u(r)}${co === empty ? '-e' : ''}`, u(r), JSON.stringify([r]), `${u(r)}${co === empty ? '-e' : ''}@example.com`);
      for (const f of FLAGS) d.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, ?, 'P747 fixture', 0, 1)").run(f, co);
    }
    buildThreads(d, c);
  } finally {
    d.close();
  }
  let req = request; // the request context of the test that uses the world (one world serves the tests of one size)
  const call = async (role, method, path, data, co = c) => {
    const res = await req.fetch(`/api/v1${path}`, { method, headers: H(role, co, `${u(role)}${co === empty ? '-e' : ''}`), data });
    expect(res.status(), `${role} ${method} ${path}: ${await res.text()}`).toBeLessThan(300);
    return (await res.json()).data;
  };
  const until = async (role, path, done) => { let r; await expect.poll(async () => { r = await call(role, 'GET', path); return done(r); }, { timeout: 90_000, intervals: [500, 1000, 2000] }).toBe(true); return r; };
  const check = await call('ITADM', 'POST', '/tst/integration/runs', {});
  const run = await until('ITADM', `/tst/integration/runs/${check.id}`, (r) => ['DONE', 'FAILED'].includes(r.status));
  const sent = await call('ITADM', 'POST', '/tst/integration/probes', {});
  const probe = await until('ITADM', `/tst/integration/probes/${sent.id}`, (r) => r.status !== 'SENT');
  const rec = await call('CFO', 'POST', '/tst/reconciliation/runs', {});
  const recon = await until('CFO', `/tst/reconciliation/runs/${rec.id}`, (r) => ['DONE', 'FAILED'].includes(r.status));
  return { c, empty, T, low, u, call, run, probe, recon, bind: (r) => { req = r; } };
}
