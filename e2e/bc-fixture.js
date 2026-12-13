// Parts 30.05–30.06 (briefs P751–P752): the synthetic world of the security findings and the performance test results.
import { expect } from '@playwright/test';
import { company, db, H } from './hse-helpers.js';

// Two companies, each with ff.qa.p3005 and p3006 and one user for each role:
//  - the main company: the auditor (the independent tester) has recorded four findings: a critical and a high from the penetration test,
//    a medium from the mobile review, a low from a review. IT has marked the high fixed in a commit (it waits for the auditor's re-test)
//    and asked the director to accept the medium's risk until a review date (it waits for the director). IT has reviewed two controls
//    (DPDP-01 passes; PATH-EXPORT has a gap, which raises a review finding) and posted a DAST scan with one low finding.
//    IT has recorded three performance runs: a load run that passes, a load run where the list journey misses its SLO, and a soak whose
//    memory stays flat, each with its commit, environment and machine;
//  - the empty company has no finding, no scan, no review and no performance run (no data, not zero).
export const BC_ROLES = ['SYSADM', 'ITADM', 'AUD', 'DIR', 'CFO', 'HRMGR', 'PM', 'SE', 'X-CLI'];
const FLAGS = ['ff.qa.p3005', 'ff.qa.p3006'];

const journeys = (slow = false) => [
  { model: 'USERS', journey: 'Employee list', sloKind: 'LIST', requests: 1200, errors: 0, p50: 120, p95: slow ? 640 : 310, p99: slow ? 900 : 420, max: slow ? 1200 : 600, throughputRps: 40 },
  { model: 'USERS', journey: 'Employee record', sloKind: 'RECORD', requests: 900, errors: 0, p50: 80, p95: 190, p99: 260, max: 400, throughputRps: 30 },
  { model: 'DPR_BURST', journey: 'Save a DPR', sloKind: 'SAVE', requests: 200, errors: 0, p50: 300, p95: 520, p99: 700, max: 900, throughputRps: 6.7 },
  { model: 'MONTH_END', journey: 'Trial balance', sloKind: 'REPORT', requests: 40, errors: 0, p50: 900, p95: 1800, p99: 2400, max: 2900, throughputRps: 1.2 },
];

/** @returns {Promise<any>} */
export async function bcWorld(request, tag) {
  const T = tag.toUpperCase(); const low = tag.toLowerCase();
  const c = await company(request, T); const empty = await company(request, `${T}E`);
  const u = (r) => `${low}-${r.toLowerCase()}`;
  const d = db();
  try {
    for (const co of [c, empty]) {
      for (const r of BC_ROLES) d.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(co, `${u(r)}${co === empty ? '-e' : ''}`, u(r), JSON.stringify([r]), `${u(r)}${co === empty ? '-e' : ''}@example.com`);
      for (const f of FLAGS) d.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, ?, 'P751 fixture', 0, 1)").run(f, co);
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
  // the findings: the auditor records, IT fixes one and asks the director about another
  const S = '/tst/security';
  const critical = await call('AUD', 'POST', `${S}/findings`, { source: 'PENTEST', severity: 'CRITICAL', title: `${T} SQL injection in the report filter`, endpoint: 'GET /api/v1/bi/reports', cwe: 'CWE-89', description: 'A crafted filter value reaches the query.' });
  const high = await call('AUD', 'POST', `${S}/findings`, { source: 'PENTEST', severity: 'HIGH', title: `${T} Another employee's record by its id`, endpoint: 'GET /api/v1/hr/employees/:id', cwe: 'CWE-639' });
  const medium = await call('AUD', 'POST', `${S}/findings`, { source: 'MOBILE', severity: 'MEDIUM', title: `${T} The offline cache survives sign-out`, endpoint: 'PWA cache' });
  const lowF = await call('AUD', 'POST', `${S}/findings`, { source: 'REVIEW', severity: 'LOW', title: `${T} Verbose error text on upload`, endpoint: 'POST /api/v1/files' });
  await call('ITADM', 'POST', `${S}/findings/${high.id}/fix`, { fixedIn: 'abcdef1', note: 'Record rule added' });
  const risk = await call('ITADM', 'POST', `${S}/findings/${medium.id}/risk`, { decision: 'ACCEPT', reason: 'The cache holds no personal data until the next release', until: '2027-03-31' });
  await call('ITADM', 'POST', `${S}/reviews`, { controlCode: 'DPDP-01', status: 'PASS', evidence: 'Notice shown in three languages before onboarding' });
  await call('ITADM', 'POST', `${S}/reviews`, { controlCode: 'PATH-EXPORT', status: 'GAP', evidence: 'One export does not neutralise formulas in CSV', severity: 'MEDIUM' });
  const dast = await call('ITADM', 'POST', `${S}/scans/results`, { kind: 'DAST', checked: 412, findings: [{ severity: 'LOW', title: `${T} Missing cache header on a static file`, endpoint: 'GET /assets/app.js', rule: 'cache-control' }] });
  // the performance runs: a load run that passes, one that misses the list SLO, and a flat soak
  const at = (h) => new Date(Date.UTC(2026, 11, 1, h, 0, 0)).toISOString();
  const env = { tool: 'NODE', environment: 'staging', machine: '4 vCPU · 8 GB · Node 24' };
  const pass = await call('ITADM', 'POST', '/tst/perf/runs', { profile: 'LOAD', ...env, startedAt: at(3), finishedAt: at(4), users: 1000, commitRef: 'abcdef1', memory: { startMb: 180, endMb: 190, maxMb: 210, samples: [] }, results: journeys() });
  const fail = await call('ITADM', 'POST', '/tst/perf/runs', { profile: 'LOAD', ...env, startedAt: at(5), finishedAt: at(6), users: 1000, commitRef: 'abc1234', memory: { startMb: 180, endMb: 200, maxMb: 230, samples: [] }, results: journeys(true) });
  const samples = Array.from({ length: 24 }, (_, i) => ({ t: i * 600, rssMb: 200 + (i % 3) }));
  const soak = await call('ITADM', 'POST', '/tst/perf/runs', { profile: 'SOAK', ...env, startedAt: at(7), finishedAt: at(11), users: 200, commitRef: 'abc1234', memory: { startMb: 200, endMb: 202, maxMb: 205, samples }, results: journeys() });
  return { c, empty, T, low, u, call, critical, high, medium, lowF, risk, dast, pass, fail, soak, bind: (r) => { req = r; } };
}
