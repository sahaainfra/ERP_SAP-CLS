// Parts 30.07–30.09 (briefs P753–P755): the synthetic world of the accessibility validation, the operations runbooks and the documentation library.
import { expect } from '@playwright/test';
import { company, db, H } from './hse-helpers.js';

// Two companies, each with ff.qa.p3007, p3008 and p3009 and one user for each role:
//  - the main company:
//    - accessibility: IT has posted an axe sweep at 1280 px (a business page with a serious contrast finding, a console page with a serious
//      finding that IT marked fixed in a commit, a page with a moderate finding only, a clean page), an axe sweep at 360 px (all clean) and a
//      responsive sweep at 360 px (one page scrolls sideways by 24 px); two device journeys by hand (the real Android passes, the real iPhone
//      fails) and two screen-reader sessions (NVDA passes, TalkBack fails). The verdict is blocked by the one business page;
//    - operations: the pipeline has deployed staging (one success, one failure) and production; IT has rolled back test and posted a
//      zero-downtime rehearsal of staging. The runbooks are synced; IT submitted "deploy" and "rollback" and the system administrator approved
//      "rollback". IT is on call at L2 and the site engineer at L1; one page waits for IT's acknowledgement and one found nobody on call (L3);
//    - documentation: IT generated a package of five manuals (the site engineer's and the project manager's role manuals, the site engineer's
//      quick reference card, the security guide and the sandbox exercises) and sent them to their owners; one owner approved one manual and
//      rejected another with a reason. The site engineer reads only the manuals of their role and the exercises.
//  - the empty company: the same flags and users; no sweep, no deployment, no synced runbook, no shift, no package (no data, not zero).
export const BD_ROLES = ['SYSADM', 'ITADM', 'AUD', 'PD', 'DIR', 'CFO', 'HRMGR', 'PM', 'SE', 'X-CLI'];
const FLAGS = ['ff.qa.p3007', 'ff.qa.p3008', 'ff.qa.p3009'];
export const MANUALS = ['role.SE.en', 'role.PM.en', 'quickref.SE.en', 'guide.security.en', 'exercises.sandbox.en'];

const contrast = { rule: 'color-contrast', impact: 'serious', help: 'Elements must meet minimum color contrast ratio thresholds', nodes: 3, targets: ['.kpi-note'] };
const label = { rule: 'label', impact: 'critical', help: 'Form elements must have labels', nodes: 1, targets: ['#sx-q'] };
const region = { rule: 'region', impact: 'moderate', help: 'All page content should be contained by landmarks', nodes: 1, targets: ['.toast'] };

/** @returns {Promise<any>} */
export async function bdWorld(request, tag, { manuals = true } = {}) {
  const T = tag.toUpperCase(); const low = tag.toLowerCase();
  const c = await company(request, T); const empty = await company(request, `${T}E`);
  const u = (r) => `${low}-${r.toLowerCase()}`;
  const d = db();
  try {
    for (const co of [c, empty]) {
      for (const r of BD_ROLES) d.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(co, `${u(r)}${co === empty ? '-e' : ''}`, u(r), JSON.stringify([r]), `${u(r)}${co === empty ? '-e' : ''}@example.com`);
      for (const f of FLAGS) d.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, ?, 'P753 fixture', 0, 1)").run(f, co);
    }
  } finally {
    d.close();
  }
  let req = request; // the request context of the test that uses the world
  const call = async (role, method, path, data, co = c, user = null) => {
    const res = await req.fetch(`/api/v1${path}`, { method, headers: H(role, co, user ?? `${u(role)}${co === empty ? '-e' : ''}`), data });
    expect(res.status(), `${role} ${method} ${path}: ${await res.text()}`).toBeLessThan(300);
    return (await res.json()).data;
  };

  // ---- 30.07 accessibility: two axe sweeps, a responsive sweep, device journeys and screen-reader sessions by hand
  const A = '/tst/a11y';
  await call('ITADM', 'POST', `${A}/runs`, { kind: 'AXE', width: 1280, height: 800, theme: 'light', language: 'en', network: 'FAST', final: true, results: [
    { route: '/site/dprs', violations: [contrast], loadMs: 900 },
    { route: '/admin/security-findings', violations: [label], loadMs: 700 },
    { route: '/hr/employees', violations: [region], loadMs: 800 },
    { route: '/inv/scrap', violations: [], loadMs: 600 },
  ] });
  await call('ITADM', 'POST', `${A}/runs`, { kind: 'AXE', width: 360, height: 740, theme: 'light', language: 'en', network: 'FAST', final: true, results: ['/site/dprs', '/hr/employees', '/inv/scrap'].map((route) => ({ route, violations: [], loadMs: 1100 })) });
  await call('ITADM', 'POST', `${A}/runs`, { kind: 'RESPONSIVE', width: 360, height: 740, theme: 'light', language: 'en', network: 'FAST', final: true, results: [{ route: '/inv/scrap', overflowPx: 24 }, { route: '/site/dprs', overflowPx: 0 }] });
  await call('ITADM', 'POST', `${A}/manual`, { kind: 'DEVICE', deviceCode: 'android-real', language: 'hi', network: 'SLOW_3G', journey: `${T} Record a DPR offline and sync`, result: 'PASS' });
  await call('ITADM', 'POST', `${A}/manual`, { kind: 'DEVICE', deviceCode: 'iphone-real', language: 'en', network: 'FAST_3G', journey: `${T} Approve a purchase order`, result: 'FAIL', notes: 'The approve button sits under the Safari toolbar.' });
  await call('ITADM', 'POST', `${A}/manual`, { kind: 'SCREEN_READER', assistiveTech: 'NVDA', language: 'en', journey: `${T} Field home read in order`, result: 'PASS' });
  await call('ITADM', 'POST', `${A}/manual`, { kind: 'SCREEN_READER', assistiveTech: 'TalkBack', language: 'te', journey: `${T} Telugu DPR form`, result: 'FAIL', notes: 'The quantity field is read as "edit box" without its label.' });
  const rows = (await call('ITADM', 'GET', `${A}?issue=ALL&pageSize=100`)).results.rows;
  const blocker = rows.find((x) => x.route === '/site/dprs' && x.kind === 'AXE' && x.width === 1280);
  const consoleIssue = rows.find((x) => x.route === '/admin/security-findings');
  const overflow = rows.find((x) => x.route === '/inv/scrap' && x.kind === 'RESPONSIVE');
  await call('ITADM', 'POST', `${A}/results/${consoleIssue.id}/fix`, { fixedIn: 'abcdef1' });

  // ---- 30.08 operations: deploys through the pipeline, a rollback, a rehearsal, runbooks, the rota and two pages
  const O = '/tst/ops'; const pipe = 'pipeline:release';
  const at = (day, h) => new Date(Date.UTC(2026, 11, day, h, 0, 0)).toISOString();
  const deploy = (b) => call('ITADM', 'POST', `${O}/deployments`, { method: 'BLUE_GREEN', version: '0.1.0', commitRef: 'abcdef1', artifactSha256: 'c'.repeat(64), ...b }, c, pipe);
  await deploy({ environment: 'staging', kind: 'DEPLOY', buildId: 'b-2026.12.01-1', pipelineRun: 'ci-4812', status: 'SUCCEEDED', startedAt: at(1, 4), finishedAt: at(1, 4).replace(':00:00', ':01:35'), slot: 'green' });
  await deploy({ environment: 'staging', kind: 'DEPLOY', buildId: 'b-2026.12.02-1', pipelineRun: 'ci-4820', status: 'FAILED', startedAt: at(2, 4), finishedAt: at(2, 4).replace(':00:00', ':03:10'), slot: 'blue', reason: 'Migration step timed out' });
  await deploy({ environment: 'production', kind: 'DEPLOY', buildId: 'b-2026.12.01-1', pipelineRun: 'ci-4813', status: 'SUCCEEDED', startedAt: at(3, 20), finishedAt: at(3, 20).replace(':00:00', ':02:05'), slot: 'blue' });
  await call('ITADM', 'POST', `${O}/deployments`, { environment: 'test', kind: 'ROLLBACK', method: 'BLUE_GREEN', buildId: 'b-2026.11.28-2', status: 'ROLLED_BACK', startedAt: at(4, 9), finishedAt: at(4, 9).replace(':00:00', ':00:40'), reason: 'Smoke test failed after the switch' });
  await call('ITADM', 'POST', `${O}/rehearsals`, { environment: 'staging', kind: 'ZERO_DOWNTIME', ok: true, requests: 1200, failed: 0, steps: [{ name: 'Start green', ok: true, ms: 9000, detail: 'healthy' }, { name: 'Switch traffic', ok: true, ms: 400, detail: '0 dropped' }] });
  await call('ITADM', 'POST', `${O}/runbooks/sync`, {});
  for (const code of ['deploy', 'rollback']) await call('ITADM', 'POST', `${O}/runbooks/${code}/submit`, { reason: 'Rehearsed in staging; ready for approval' });
  const rbRollback = (await call('SYSADM', 'GET', `${O}/runbooks/rollback`)).requestId;
  await call('SYSADM', 'POST', `${O}/runbook-requests/${rbRollback}/act`, { action: 'approve' });
  const from = new Date(Date.now() - 3_600_000).toISOString(); const to = new Date(Date.now() + 8 * 3_600_000).toISOString();
  const l2 = await call('ITADM', 'POST', `${O}/oncall`, { username: u('ITADM'), level: 'L2', fromAt: from, toAt: to });
  const l1 = await call('ITADM', 'POST', `${O}/oncall`, { username: u('SE'), level: 'L1', fromAt: from, toAt: to });
  const pg = db(); let pageSent; let pageUncovered;
  try {
    const ins = pg.prepare("INSERT INTO ops_pages (company_id, alert_id, rule_code, severity, message, username, support_level, status, paged_at, created_by, source_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'system', 'core_alerts')");
    const base = 900000 + Math.floor(Math.random() * 90000);
    pageSent = Number(ins.run(c, base, 'api.error_rate', 'critical', `${T} API error rate above 5 % for 10 minutes`, u('ITADM'), 'L2', 'SENT', new Date(Date.now() - 4 * 60_000).toISOString()).lastInsertRowid);
    pageUncovered = Number(ins.run(c, base + 1, 'db.disk', 'critical', `${T} Database disk above 90 %`, null, 'L3', 'UNCOVERED', new Date(Date.now() - 30 * 60_000).toISOString()).lastInsertRowid);
  } finally {
    pg.close();
  }

  // ---- 30.09 documentation: a package of five manuals, sent to their owners; one approved, one rejected with a reason
  let manualsOf = null;
  if (manuals) {
    await call('ITADM', 'POST', '/tst/manuals/packages', { only: MANUALS });
    await expect.poll(async () => (await call('ITADM', 'GET', '/tst/manuals')).package?.status ?? 'none', { timeout: 180_000, intervals: [1000] }).toMatch(/READY|APPROVED/);
    await call('ITADM', 'POST', '/tst/manuals/submissions', { reason: 'Manuals of the build for the owner\'s approval' });
    manualsOf = Object.fromEntries((await call('ITADM', 'GET', '/tst/manuals?pageSize=100')).rows.map((m) => [m.code, m]));
    const pm = manualsOf['role.PM.en']; const se = manualsOf['role.SE.en'];
    if (BD_ROLES.includes(pm.owner)) await call(pm.owner, 'POST', '/tst/manuals/decisions', { ids: [pm.id], action: 'approve' });
    if (BD_ROLES.includes(se.owner)) await call(se.owner, 'POST', '/tst/manuals/decisions', { ids: [se.id], action: 'reject', comment: 'The DPR steps are in the wrong order' });
    manualsOf = Object.fromEntries((await call('ITADM', 'GET', '/tst/manuals?pageSize=100')).rows.map((m) => [m.code, m]));
  }
  return { c, empty, T, low, u, call, blocker, consoleIssue, overflow, l1, l2, pageSent, pageUncovered, manuals: manualsOf, bind: (r) => { req = r; } };
}
