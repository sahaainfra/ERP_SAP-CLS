// Part 30.10 (brief P756): the synthetic world of Go-Live Readiness.
import { expect } from '@playwright/test';
import { company, db, H } from './hse-helpers.js';

// Two companies, each with ff.qa.p3010 (and ff.admin.p2906, the backups the cut-over's rollback point uses) and one user for each role:
//  - the main company:
//    - the board evaluated from the records; the programme manager confirmed the support model with its evidence; the communication plan
//      (optional) is still open;
//    - the programme manager generated the UAT scripts; the auditor (a UAT participant) failed one with an S2 defect; IT passed another;
//    - the programme manager planned and started a dry run of the cut-over; IT froze the legacy system; the business check (the programme
//      manager's step) is running;
//    - the programme manager recorded a NO-GO meeting; a second programme manager approved the first step; it waits for the CFO.
//  - the empty company: the same flags and users; nothing generated, run or decided (no data, not zero).
export const BE_ROLES = ['PCMGR', 'ITADM', 'AUD', 'CFO', 'DIR', 'PM', 'SE', 'X-CLI'];
const FLAGS = ['ff.qa.p3010', 'ff.admin.p2906'];

/** @returns {Promise<any>} */
export async function beWorld(request, tag) {
  const T = tag.toUpperCase(); const low = tag.toLowerCase();
  const c = await company(request, T); const empty = await company(request, `${T}E`);
  const u = (r) => `${low}-${r.toLowerCase()}`;
  const pm2 = `${low}-pcmgr2`;
  const d = db();
  try {
    for (const co of [c, empty]) {
      for (const r of BE_ROLES) d.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(co, `${u(r)}${co === empty ? '-e' : ''}`, u(r), JSON.stringify([r]), `${u(r)}${co === empty ? '-e' : ''}@example.com`);
      for (const f of FLAGS) d.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, ?, 'P756 fixture', 0, 1)").run(f, co);
    }
    d.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, pm2, pm2, JSON.stringify(['PCMGR']), `${pm2}@example.com`);
  } finally {
    d.close();
  }
  let req = request; // the request context of the test that uses the world
  const call = async (role, method, path, data, co = c, user = null) => {
    const res = await req.fetch(`/api/v1${path}`, { method, headers: H(role, co, user ?? `${u(role)}${co === empty ? '-e' : ''}`), data });
    expect(res.status(), `${role} ${method} ${path}: ${await res.text()}`).toBeLessThan(300);
    return (await res.json()).data;
  };
  const G = '/tst/golive';
  // the board, evaluated; the support model confirmed with its evidence
  let o = await call('PCMGR', 'GET', G);
  const support = o.checklist.items.find((i) => i.criterion === 'SUPPORT_MODEL');
  await call('PCMGR', 'POST', `${G}/checklist/${support.id}`, { status: 'MET', evidence: [`docs/erp/runbooks/support-model-${low}.md`], version: support.version });
  // UAT: the scripts from the build; the auditor fails one (S2), IT passes another of the same module
  await call('PCMGR', 'POST', `${G}/uat/scripts/generate`, {});
  o = await call('PCMGR', 'GET', `${G}?module=site&pageSize=5`);
  const [failed, passed] = o.uat.scripts.rows;
  const run = await call('AUD', 'POST', `${G}/uat/scripts/${failed.id}/run`, { result: 'FAIL', defect: { title: `${T} The DPR photo is not attached on 2G`, severity: 'S2' } });
  await call('ITADM', 'POST', `${G}/uat/scripts/${passed.id}/run`, { result: 'PASS' });
  // the dry run: started (its automatic steps run), IT froze the legacy system; the business check waits for the programme manager
  const dry = await call('PCMGR', 'POST', `${G}/cutover/runs`, { kind: 'DRY_RUN' });
  const started = await call('PCMGR', 'POST', `${G}/cutover/runs/${dry.id}/start`, {});
  const freeze = started.steps.find((s) => s.code === 'FREEZE_LEGACY');
  await call('ITADM', 'POST', `${G}/cutover/steps/${freeze.id}/complete`, { result: 'DONE', detail: 'Legacy frozen; final extracts taken.' });
  // the go/no-go meeting: NO-GO, approved by a second programme manager; it waits for the CFO
  const decision = await call('PCMGR', 'POST', `${G}/decisions`, { meetingAt: new Date().toISOString(), attendees: ['Programme manager', 'CFO', 'Director', 'IT lead'], recommendation: 'NO_GO', minutes: `${T}: gates G5 to G7 are not passed and UAT is not signed for every module; meet again in two weeks.` });
  await call('PCMGR', 'POST', `${G}/requests/${decision.requestId}/act`, { action: 'approve' }, c, pm2);
  return { c, empty, T, low, u, pm2, call, failed, passed, defect: run.defect, dry, decision, bind: (r) => { req = r; } };
}
