// Part 27/28 (briefs P731–P733): the synthetic world of report subscriptions, report usage and AI features.
import { expect } from '@playwright/test';
import { company, db, fill, H } from './hse-helpers.js';

// One company with the p2701–p2703 and p2708 BI flags, ff.ai.p2801 and the G1/G2 gates, and:
//  - two projects: HWY (Highway package 7, in Setup) and BLD (Depot building, in Execution);
//  - the project director's saved builder report "Projects in setup" (code, project, lifecycle; lifecycle state Setup) — the report owner;
//  - the project director's subscription "Weekly setup report" (that saved report, weekly, CSV, in-app);
//  - the project controls manager's subscription "Daily status" (Project Status, daily, XLSX, email) — the scoped consumer; it never sees
//    the director's saved report or subscription;
//  - scheduled runs of the director's subscription: today READY, FAILED and SKIPPED; 40 days ago READY (outside 30 days, inside 90);
//  - four finished exports by the project director: Project Status CSV ×2 and XLSX ×1, the builder CSV ×1 (the audit trail of exports);
//  - HWY's material cost facts; an AI sandbox provider, the variance narrative live for PM and DIR (the administrator prepares it, the director approves it);
//  - AI log rows with fixed costs: today an answered call (₹12.50, 1,200 tokens) and a blocked one; yesterday an error; 40 days ago an
//    answered call (₹8.00, 600 tokens). Last 30 days: 3 calls, ₹12.50; last 90 days: 4 calls, ₹20.50.
export const BS_ROLES = ['PD', 'PCMGR', 'DIR', 'PM', 'AUD', 'SE', 'X-CLI', 'SYSADM', 'ITADM', 'CFO'];
const DAY = 86_400_000;
const at = (n, hour = 6) => new Date(Date.now() - n * DAY).toISOString().slice(0, 11) + `${String(hour).padStart(2, '0')}:30:00.000Z`;

/** @returns {Promise<any>} */
export async function bsWorld(request, tag) {
  const T = tag.toUpperCase(); const low = tag.toLowerCase(); const c = await company(request, T); const u = (r) => `${low}-${r.toLowerCase()}`;
  const ids = {};
  let d = db();
  try {
    for (const r of BS_ROLES) fill(d, 'iam_users', { company_id: c, username: u(r), display_name: u(r), roles_json: JSON.stringify([r]), email: `${u(r)}@example.com`, status: 'ACTIVE', is_active: 1 });
    for (const key of ['ff.bi.p2701', 'ff.bi.p2702', 'ff.bi.p2703', 'ff.bi.p2708', 'ff.ai.p2801']) d.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, ?, 'P731 fixture', 0, 1)").run(key, c);
    for (const [code, name] of [['G1', 'Platform Gate'], ['G2', 'Workforce Gate']]) d.prepare("INSERT INTO hr_gates (company_id, code, name, status, catalogue_version, passed_at) VALUES (?, ?, ?, 'PASSED', 'e2e', CURRENT_TIMESTAMP)").run(c, code, name);
    d.prepare("INSERT INTO core_connectors (company_id, code, name, type, provider, environment, config_json, status) VALUES (?, ?, 'Sandbox model', 'ai', 'sandbox', 'development', ?, 'ENABLED')").run(c, `ai.sandbox-${low}`, JSON.stringify({ model: 'sandbox-1' }));
  } finally { d.close(); }
  const once = () => ({ 'idempotency-key': `${T}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}` });
  // a test's request context ends with the test: a world shared by tests is bound to the current one (bind)
  let req = request;
  const raw = (roles, user, method, path, body) => req[method](`/api/v1${path}`, { headers: { ...H(roles, c, user), ...once() }, data: body });
  const call = async (roles, user, method, path, body) => {
    let res = await raw(roles, user, method, path, body);
    // exports share a rate limit per address: wait the time the server names, once
    if (res.status() === 429) { const s = Number(/Wait (\d+) seconds/.exec(await res.text())?.[1] ?? 30); await new Promise((r) => setTimeout(r, (s + 1) * 1000)); res = await raw(roles, user, method, path, body); }
    expect(res.status(), `${method} ${path}: ${await res.text()}`).toBeLessThan(300);
    const text = await res.text();
    return text.startsWith('{') ? JSON.parse(text).data : text;
  };
  // the projects (HWY in Setup, BLD in Execution); the report reads the lifecycle from the project register
  d = db();
  try {
    const project = (k, name, state) => {
      const id = fill(d, 'org_projects', { company_id: c, code: `${T}${k}`, name, type: 'ROAD', status: 'ACTIVE' });
      d.prepare("INSERT INTO proj_projects (company_id, project_id, pm_user, contract_value, start_date, scheduled_completion, lifecycle_state, created_by) VALUES (?, ?, ?, 100000000, '2026-01-01', '2027-12-31', ?, 'e2e')").run(c, id, u('PM'), state);
      return id;
    };
    ids.hwy = project('HWY', 'Highway package 7', 'SETUP'); ids.bld = project('BLD', 'Depot building', 'EXECUTION');
    // the cost facts the variance narrative explains (its evaluation reads them)
    d.prepare("INSERT INTO ctl_facts (company_id, org_project_id, resource_type, budget_qty, budget_cost, earned_cost, actual_qty, actual_cost) VALUES (?, ?, 'MATERIAL', 100000, 10000000, 5000000, 60000, 7000000)").run(c, ids.hwy);
  } finally { d.close(); }
  // the director's saved builder report and the two subscriptions
  ids.saved = await call('PD', u('PD'), 'post', '/bi/custom-reports', { name: 'Projects in setup', fields: ['code', 'name', 'stateLabel'], state: 'SETUP', groupBy: '', shared: false, roles: [] });
  ids.weekly = await call('PD', u('PD'), 'post', '/bi/subscriptions', { name: 'Weekly setup report', savedReportId: ids.saved.id, frequency: 'WEEKLY', format: 'csv', channel: 'IN_APP' });
  ids.daily = await call('PCMGR', u('PCMGR'), 'post', '/bi/subscriptions', { name: 'Daily status', frequency: 'DAILY', format: 'xlsx', channel: 'EMAIL' });
  // four finished exports (the audit trail the usage page counts)
  for (const q of ['format=csv', 'format=csv', 'format=xlsx']) await call('PD', u('PD'), 'get', `/bi/reports/project-status/export?${q}`);
  await call('PD', u('PD'), 'get', '/bi/datasets/project-status/export?format=csv&fields=code,name');
  // the AI provider and the live variance narrative (SYSADM prepares and sends, DIR approves)
  await call('SYSADM', u('SYSADM'), 'post', '/ai/providers', { code: 'sandbox', provider: 'sandbox', model: 'sandbox-1', connector: `ai.sandbox-${low}`, priceInPerMTok: 300, priceOutPerMTok: 1500 });
  const draft = await call('SYSADM', u('SYSADM'), 'post', '/ai/features', { code: 'ai.variance_narrative', providerCode: 'sandbox', roles: [] });
  const edited = await call('SYSADM', u('SYSADM'), 'patch', `/ai/features/${draft.id}`, { roles: ['PM', 'DIR'], rowVersion: draft.rowVersion });
  await call('SYSADM', u('SYSADM'), 'post', `/ai/features/${edited.id}/evaluate`, {});
  await call('SYSADM', u('SYSADM'), 'post', `/ai/features/${edited.id}/submit`, {});
  const tasks = await call('DIR', u('DIR'), 'get', '/workflow/tasks?mine=assigned');
  const task = tasks.rows.find((x) => x.instance?.docType === 'AI_FEATURE') ?? tasks.rows[0];
  await call('DIR', u('DIR'), 'post', `/workflow/tasks/${task.id}/act`, { action: 'approve', comment: 'Evaluation passed' });
  ids.feature = edited.id;
  d = db();
  try {
    const users = Object.fromEntries(d.prepare('SELECT username, id FROM iam_users WHERE company_id = ?').all(c).map((x) => [x.username, x.id]));
    const run = d.prepare("INSERT INTO rpt_runs (company_id, subscription_id, subscription_version, report_name, channel, scheduled_at, status, detail) VALUES (?, ?, 1, 'Weekly setup report', 'IN_APP', ?, ?, ?)");
    run.run(c, ids.weekly.id, at(0, 2), 'READY', null);
    run.run(c, ids.weekly.id, at(0, 3), 'FAILED', 'The export is unavailable. See My Exports.');
    run.run(c, ids.weekly.id, at(0, 4), 'SKIPPED', 'Subscription or report access changed before delivery.');
    run.run(c, ids.weekly.id, at(40), 'READY', null);
    const log = d.prepare(`INSERT INTO ai_logs (company_id, feature_code, feature_version, provider_code, model, user_id, user_name, request_ref, prompt_version, context_refs_json, prompt_redacted, response_redacted,
      tokens_in, tokens_out, cost, outcome, block_reason, latency_ms, redactions, created_at, project_id) VALUES (?, 'ai.variance_narrative', 1, 'sandbox', 'sandbox-1', ?, ?, ?, 'v1', ?, ?, ?, ?, ?, ?, ?, ?, 120, ?, ?, ?)`);
    const ref = JSON.stringify([{ id: `project:${ids.hwy}`, label: 'Highway package 7' }]);
    log.run(c, users[u('PM')], u('PM'), `${T}-R1`, ref, '<data>cost variance of Highway package 7</data>', 'Material cost is 8 % over budget.', 1000, 200, 1250, 'OK', null, 0, at(0, 5), ids.hwy);
    log.run(c, users[u('PM')], u('PM'), `${T}-R2`, ref, null, null, 0, 0, 0, 'BLOCKED', 'AI is switched off', 0, at(0, 6), ids.hwy);
    log.run(c, users[u('DIR')], u('DIR'), `${T}-R3`, '[]', null, null, 0, 0, 0, 'ERROR', 'Provider timed out', 0, at(1), null);
    log.run(c, users[u('SYSADM')], u('SYSADM'), `${T}-R4`, '[]', '<data>old call</data>', 'Older answer.', 500, 100, 800, 'OK', null, 0, at(40), null);
  } finally { d.close(); }
  return { tag, T, c, u, call, raw, bind: (r) => { req = r; }, ...ids };
}
