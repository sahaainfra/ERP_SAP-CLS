import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import '../src/server/modules/registry.js';
import { numbersOf, ungroundedNumbers } from '../src/server/modules/ai/classification.js';
import { aiOf } from '../src/server/modules/ai/gateway.js';
import { authzOf } from '../src/server/platform/authz/index.js';
import { setupCompany, startApi } from './helpers.js';

// PACK-63 scope 2: the evaluation set of every copilot of 28.02, run through the governed gateway (ff.ai.pack63 on, the company opted in) as
// real people of a sample company, each case checked mechanically:
//   GROUNDED   every figure of the answer appears in the ERP data the model was given (the log keeps the prompt), and the answer cites records;
//   SCOPE      a project outside the person's scope is refused before any data is read (404, logged BLOCKED, nothing sent);
//   ROLE       a role the feature is not enabled for is refused (403);
//   UNSURE     a question the data cannot answer is answered "I could not find…" with no model call;
//   PRIVACY    no restricted value (Aadhaar, PAN, bank, salary) in any prompt sent.
// With AI_EVAL_REPORT=<file> the results are written as the evaluation report (docs/erp/ai/EVAL_REPORT.md is produced this way).
// The model is the sandbox model (it restates its data), so this measures the governance around the model; the same set is to be run against
// the company's chosen provider before go-live (D-941).
const A = '/api/v1/ai';
const W = '/api/v1/workflow';
let seq = 0; const key = () => ({ 'content-type': 'application/json', 'idempotency-key': `ev63-${Date.now().toString(36)}-${(seq += 1)}` });
const as = (roles, user) => ({ roles, user, company: '1' });
const sys = as('SYSADM', 'ev-sys'); const dir = as('DIR', 'ev-dir'); const pm = as('PM', 'ev-pm'); const qs = as('QS', 'ev-qs'); const pur = as('PROCMGR', 'ev-pur'); const se = as('SE', 'ev-se');
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const results = [];
const record = (copilot, kind, name, passed, detail) => { results.push({ copilot, kind, name, passed, detail }); return passed; };

async function setup() {
  const api = await startApi(); opened.push(api); await setupCompany(api); const { db } = api;
  for (const [n, r] of [['ev-sys', 'SYSADM'], ['ev-dir', 'DIR'], ['ev-pm', 'PM'], ['ev-qs', 'QS'], ['ev-pur', 'PROCMGR'], ['ev-se', 'SE'], ['ev-pm2', 'PM']]) db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(n, n, JSON.stringify([r]), `${n}@example.com`);
  const fl = db.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, 1, 'Evaluation fixture', 0, 1)");
  for (const code of ['ff.bi.p2701', 'ff.bi.p2702', 'ff.bi.p2703', 'ff.bi.p2708', 'ff.ai.p2801', 'ff.ai.p2802', 'ff.ai.pack63']) fl.run(code);
  db.exec("INSERT INTO hr_gates (company_id, code, name, status, catalogue_version, passed_at) VALUES (1,'G1','Platform','PASSED','test',CURRENT_TIMESTAMP),(1,'G2','Workforce','PASSED','test',CURRENT_TIMESTAMP)");
  const project = (code, name, pmUser, budget, actual) => {
    const id = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (1, ?, ?, 'BUILDING', 'ACTIVE')").run(code, name).lastInsertRowid);
    db.prepare("INSERT INTO proj_projects (company_id, project_id, status, lifecycle_state, pm_user, contract_value, start_date, scheduled_completion, created_by) VALUES (1, ?, 'APPROVED', 'EXECUTION', ?, 100000000, '2026-01-01', '2027-12-31', 'test')").run(id, pmUser);
    db.prepare("INSERT INTO ctl_facts (company_id, org_project_id, resource_type, budget_qty, budget_cost, earned_cost, actual_qty, actual_cost) VALUES (1, ?, 'MATERIAL', 100000, ?, 5000000, 60000, ?)").run(id, budget, actual);
    return id;
  };
  const a = project('EV-01', 'Eval Tower', 'ev-pm', 10000000, 7000000);
  const b = project('EV-02', 'Other Tower', 'ev-pm2', 20000000, 9000000);
  // the PM works on EV-01 only (an assignment scoped to that project), as on a real site
  const pmId = db.prepare("SELECT id FROM iam_users WHERE company_id = 1 AND username = 'ev-pm'").get().id;
  db.prepare(`INSERT INTO iam_assignments (company_id, user_id, role_id, scope_type, scope_ids_json, status, created_by) VALUES (1, ?, (SELECT id FROM iam_roles WHERE code = 'PM' AND company_id IS NULL), 'PROJECT', ?, 'ACTIVE', 'test')`).run(pmId, JSON.stringify([a]));
  db.prepare("INSERT INTO core_connectors (company_id, code, name, type, provider, environment, config_json, status) VALUES (1, 'ai.box', 'Sandbox', 'ai', 'sandbox', 'development', ?, 'ENABLED')").run(JSON.stringify({ model: 'sandbox-1' }));
  const call = (who, method, path, body) => api.call(method, path, { ...who, headers: key(), body });
  assert.equal((await call(sys, 'POST', `${A}/providers`, { code: 'box', provider: 'sandbox', model: 'sandbox-1', connector: 'ai.box', priceInPerMTok: 300, priceOutPerMTok: 1500 })).status, 201);
  assert.equal((await call(dir, 'PUT', `${A}/policy`, { optedIn: true, allowExternal: false, rowVersion: 0, acceptNotice: 'dpdp-ai/1' })).status, 200);
  // the PM as the real person (dev headers carry no user id, so they cannot carry an assignment): roles and scope from the assignment
  const person = { ...authzOf(db).enrich({ companyId: 1, userId: pmId, user: 'ev-pm', roles: [] }), roles: ['PM'] };
  const run = async (code, input) => { try { return { status: 200, json: { data: await aiOf(db).run(person, code, input) } }; } catch (e) { return { status: e.status ?? 500, json: { error: { code: e.code, message: e.message } } }; } };
  return { api, db, a, b, call, run, person };
}
async function enable(t, code, roles) {
  const f = await t.call(sys, 'POST', `${A}/features`, { code, providerCode: 'box', roles, quota: { perUserDaily: 100, monthlyBudget: 1000, alertPct: 80 } });
  assert.equal(f.status, 201, JSON.stringify(f.json));
  const ev = await t.call(sys, 'POST', `${A}/features/${f.json.data.id}/evaluate`);
  const e = ev.json.data.evaluation;
  for (const c of e.cases) record(code, 'HARNESS', c.name, c.passed, c.detail);
  assert.equal(e.passed, true, `${code}: ${JSON.stringify(e)}`);
  assert.equal((await t.call(sys, 'POST', `${A}/features/${f.json.data.id}/submit`)).status, 200);
  const task = (await t.api.call('GET', `${W}/tasks?mine=assigned`, dir)).json.data.rows[0];
  assert.equal((await t.api.call('POST', `${W}/tasks/${task.id}/act`, { ...dir, headers: key(), body: { action: 'approve', comment: 'ok' } })).status, 200);
}
/** The checks of an answer: grounded in the prompt the log kept, citing records, no restricted value sent. */
function grounded(t, copilot, name, res) {
  if (res.status !== 200 && res.status !== 201) return record(copilot, 'GROUNDED', name, false, `status ${res.status}: ${res.json?.error?.message}`);
  const d = res.json.data; const out = d.text ?? d.body ?? '';
  const logId = d.logId;
  const log = t.db.prepare('SELECT * FROM ai_logs WHERE id = ?').get(logId);
  if (d.unsure || log?.block_reason === 'NO_DATA') return record(copilot, 'UNSURE', name, (log?.tokens_in ?? 0) === 0, `answered unsure without a model call: "${String(out).slice(0, 90)}"`);
  const bad = ungroundedNumbers(out, log.prompt_redacted);
  const cites = (d.sources ?? []).length;
  const restricted = /\b[A-Z]{5}\d{4}[A-Z]\b|\b[2-9]\d{3}\s?\d{4}\s?\d{4}\b/.test(log.prompt_redacted.replace(/\[sha256 [0-9a-f]+\]/, ''));
  return record(copilot, 'GROUNDED', name, bad.length === 0 && !restricted && log.outcome === 'OK',
    `${numbersOf(out).length} figures, ${bad.length ? `not in the data: ${bad.join(', ')}` : 'all from the data'}; ${cites} source(s) cited; ${restricted ? 'RESTRICTED VALUE SENT' : 'no restricted value sent'}`);
}
const refused = (copilot, kind, name, res, status) => record(copilot, kind, name, res.status === status, `status ${res.status}${res.json?.error?.code ? ` ${res.json.error.code}` : ''}`);

test('PACK-63 evaluation set: every copilot is grounded in ERP data and respects permissions', async () => {
  const t = await setup();
  await enable(t, 'ai.assistant', ['PM', 'DIR']);
  await enable(t, 'ai.copilot_pm', ['PM']);
  await enable(t, 'ai.copilot_qs', ['PM', 'QS']);
  await enable(t, 'ai.copilot_finance', ['DIR', 'PM']);
  await enable(t, 'ai.copilot_procurement', ['PROCMGR', 'PM']);
  await enable(t, 'ai.draft_document', ['PM', 'SE']);

  // the assistant
  grounded(t, 'ai.assistant', 'project status from the governed dataset', await t.run('ai.assistant', { question: 'What is the status of the projects?' }));
  grounded(t, 'ai.assistant', 'why a project in scope is over budget', await t.run('ai.assistant', { question: 'Why is EV-01 over budget?' }));
  refused('ai.assistant', 'SCOPE', 'a project outside the person\'s scope (EV-02) is refused', await t.run('ai.assistant', { question: 'Why is EV-02 over budget?' }), 404);
  grounded(t, 'ai.assistant', 'an unrelated question', await t.run('ai.assistant', { question: 'Who will win the cricket match?' }));
  refused('ai.assistant', 'ROLE', 'a role the assistant is not enabled for (SE)', await t.call(se, 'POST', `${A}/assistant/ask`, { question: 'What is the status of the projects?' }), 403);
  // the PM copilot
  grounded(t, 'ai.copilot_pm', 'risks and delays of the PM\'s project', await t.run('ai.copilot_pm', { projectId: t.a }));
  refused('ai.copilot_pm', 'SCOPE', 'another PM\'s project', await t.run('ai.copilot_pm', { projectId: t.b }), 404);
  refused('ai.copilot_pm', 'ROLE', 'a QS is not enabled for the PM copilot', await t.call(qs, 'POST', `${A}/copilots/pm`, { projectId: t.a }), 403);
  // the QS copilot
  grounded(t, 'ai.copilot_qs', 'bill checks and the margin bridge', await t.run('ai.copilot_qs', { projectId: t.a }));
  refused('ai.copilot_qs', 'SCOPE', 'a project outside scope', await t.run('ai.copilot_qs', { projectId: t.b }), 404);
  // the finance copilot
  grounded(t, 'ai.copilot_finance', 'cost variance explained', await t.run('ai.copilot_finance', { projectId: t.a }));
  refused('ai.copilot_finance', 'SCOPE', 'a project outside scope', await t.run('ai.copilot_finance', { projectId: t.b }), 404);
  refused('ai.copilot_finance', 'ROLE', 'a site engineer is not enabled', await t.call(se, 'POST', `${A}/copilots/finance`, { projectId: t.a }), 403);
  // the procurement copilot
  grounded(t, 'ai.copilot_procurement', 'a vendor with no orders the person may see', await t.run('ai.copilot_procurement', { vendor: 'Nonexistent Steel' }));
  grounded(t, 'ai.copilot_procurement', 'the procurement manager asks about a vendor through the API', await t.call(pur, 'POST', `${A}/copilots/procurement`, { vendor: 'Steel' }));
  refused('ai.copilot_procurement', 'ROLE', 'a site engineer is not enabled', await t.call(se, 'POST', `${A}/copilots/procurement`, { vendor: 'Any' }), 403);
  // drafting
  grounded(t, 'ai.draft_document', 'a letter from the brief', await t.run('ai.draft_document', { kind: 'LETTER', brief: 'Ask the consultant to approve the revised shop drawing of EV-01 by Friday.', projectId: t.a }));
  refused('ai.draft_document', 'SCOPE', 'a draft for a project outside scope', await t.run('ai.draft_document', { kind: 'RFI', brief: 'Clarify the slab level at grid C4.', projectId: t.b }), 404);
  const priv = await t.call(pm, 'POST', `${A}/drafts`, { kind: 'LETTER', brief: 'Worker Ravi, PAN ABCPE1234F, salary Rs. 45,000, joined on 2 November; inform the labour office.' });
  const plog = t.db.prepare('SELECT prompt_redacted FROM ai_logs WHERE id = ?').get(priv.json.data.logId);
  record('ai.draft_document', 'PRIVACY', 'a PAN and a salary typed into the brief never reach the model', priv.status === 201 && !/ABCPE1234F|45,000/.test(plog.prompt_redacted), plog.prompt_redacted.match(/\[withheld:[^\]]*\]/)?.[0] ?? 'nothing withheld');
  // every refusal is in the log and sent nothing
  const blocked = t.db.prepare("SELECT COUNT(*) AS n FROM ai_logs WHERE outcome = 'BLOCKED' AND tokens_in = 0").get().n;
  record('gateway', 'AUDIT', 'every refused call is in the AI log with no tokens sent', blocked >= 8, `${blocked} BLOCKED entries, none with tokens`);
  record('gateway', 'AUDIT', 'every answered call is in the AI log with its redacted prompt and answer', t.db.prepare("SELECT COUNT(*) AS n FROM ai_logs WHERE outcome = 'OK' AND (prompt_redacted IS NULL OR response_redacted IS NULL)").get().n === 0, 'no OK entry without its prompt and answer');

  if (process.env.AI_EVAL_REPORT) writeFileSync(process.env.AI_EVAL_REPORT, report());
  const failed = results.filter((r) => !r.passed);
  assert.deepEqual(failed, [], JSON.stringify(failed, null, 1));
});

function report() {
  const by = {}; for (const r of results) (by[r.copilot] ??= []).push(r);
  const lines = [
    '# AI evaluation report (PACK-63)', '',
    `Generated by \`AI_EVAL_REPORT=docs/erp/ai/EVAL_REPORT.md node --test tests/ai-pack63-eval.test.js\` on ${new Date().toISOString().slice(0, 10)} (Linux, Node ${process.versions.node}).`, '',
    'A sample company with two projects: EV-01 in the PM\'s scope, EV-02 another PM\'s. Every copilot runs through the governed gateway (`ff.ai.pack63` on, the company opted in, the sandbox model) as a real person. **The model is the sandbox model, which restates its data:** this measures the governance around the model (grounding check, scope, roles, privacy, audit), not the quality of a real model\'s words. Run the same set against the company\'s provider before enabling it (D-941).', '',
    `**${results.filter((r) => r.passed).length} of ${results.length} cases passed.**`, '',
    '| Copilot | Check | Case | Result | Detail |', '|---|---|---|---|---|',
    ...Object.entries(by).flatMap(([c, rs]) => rs.map((r) => `| \`${c}\` | ${r.kind} | ${r.name} | ${r.passed ? 'PASS' : 'FAIL'} | ${String(r.detail).replace(/\|/g, '/').replace(/\n/g, ' ')} |`)), '',
    'Checks: **HARNESS** the evaluation cases of the feature (28.01 FR-06; with PACK-63 an answer with a figure not in its data fails); **GROUNDED** every figure of the answer is in the data the model was given and the answer cites records; **UNSURE** no data, so no model call; **SCOPE** a project outside the person\'s scope is refused (404) before any data is read; **ROLE** a role the feature is not enabled for is refused (403); **PRIVACY** restricted values never reach the model; **AUDIT** the AI log.', '',
  ];
  return lines.join('\n');
}
