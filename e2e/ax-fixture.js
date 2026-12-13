// Parts 28.02 and 29.01–29.03 (briefs P737–P740): the synthetic world of the assistant, the Enterprise Control Center, the business connectors
// and the API clients with their webhooks.
import { createServer } from 'node:http';
import { expect } from '@playwright/test';
import { company, db, fill, H } from './hse-helpers.js';

// One company with ff.bi.p2701–p2703, ff.ai.p2801, ff.ai.p2802, ff.admin.p2901–p2903 and ff.plant.p1707, the G1/G2 gates, and:
//  - assistant: the sandbox model "box" and the features ai.assistant and ai.draft_document live for SE and DIR (evaluated by SYSADM, approved
//    by DIR); the project FLY-<tag> the answers cite; PM has no feature (the panel says the assistant is not enabled);
//  - control: one change request raised by SYSADM (ff.ai.p2801 → on) waiting for ITADM;
//  - connectors: a bank connector whose statement server answers with two lines (no payment to match: 0 matched, 2 to reconcile), run once
//    by ACCMGR (PARTIAL); a second bank connector pointing at a closed port, run once (FAILED); a pending account mapping for ACCMGR;
//  - API: a sandbox read client "Partner dashboard" (active), a write client "Fleet tracker feed" waiting for DIR, and a webhook of the
//    sandbox client to a local receiver, pinged once (one delivery DELIVERED).
export const AX_ROLES = ['SYSADM', 'ITADM', 'DIR', 'CFO', 'AUD', 'ACCMGR', 'HRMGR', 'FINEX', 'PLANTMGR', 'SE', 'PM', 'X-CLI'];
const todayIST = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

let servers;
async function connected() {
  if (servers) return servers;
  const today = todayIST(); const dmy = `${today.slice(8, 10)}/${today.slice(5, 7)}/${today.slice(0, 4)}`;
  const bank = createServer((req, res) => { req.resume(); req.on('end', () => {
    res.setHeader('content-type', 'application/json');
    if (req.url === '/statements') return res.end(JSON.stringify({ format: 'CSV', content: ['Txn Date,Narration,Ref No,Debit,Credit,Balance', `${dmy},NEFT SHREE CEMENT,UTR-AX1,"1,18,000.00",,"8,82,000.00"`, `${dmy},BANK CHARGES,,59.00,,"8,81,941.00"`].join('\n') }));
    if (req.url === '/health') return res.end('{"ok":true}');
    res.statusCode = 404; return res.end('{}');
  }); });
  const hooks = { got: [] };
  const rx = createServer((req, res) => { let raw = ''; req.on('data', (c) => { raw += c; }); req.on('end', () => { hooks.got.push({ type: req.headers['x-erp-event'], raw }); res.end('ok'); }); });
  // a port that answers nothing: bound then closed, so a call fails fast with a refused connection
  const gone = createServer(); await new Promise((r) => gone.listen(0, '127.0.0.1', r)); const dead = gone.address().port; await new Promise((r) => gone.close(r));
  for (const s of [bank, rx]) { await new Promise((r) => s.listen(0, '127.0.0.1', r)); s.unref(); }
  servers = { bank: `http://127.0.0.1:${bank.address().port}`, rx: `http://127.0.0.1:${rx.address().port}`, dead: `http://127.0.0.1:${dead}`, hooks };
  return servers;
}

/** @returns {Promise<any>} */
export async function axWorld(request, tag) {
  const T = tag.toUpperCase(); const low = tag.toLowerCase(); const c = await company(request, T); const u = (r) => `${low}-${r.toLowerCase()}`;
  const s = await connected();
  const ids = { bankCode: `bank.sbi-${low}`, deadCode: `bank.hdfc-${low}` };
  let d = db();
  try {
    for (const r of AX_ROLES) fill(d, 'iam_users', { company_id: c, username: u(r), display_name: u(r), roles_json: JSON.stringify([r]), email: `${u(r)}@example.com`, status: 'ACTIVE', is_active: 1 });
    for (const key of ['ff.bi.p2701', 'ff.bi.p2702', 'ff.bi.p2703', 'ff.ai.p2801', 'ff.ai.p2802', 'ff.admin.p2901', 'ff.admin.p2902', 'ff.admin.p2903', 'ff.plant.p1707']) d.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, ?, 'P737 fixture', 0, 1)").run(key, c);
    for (const [code, name] of [['G1', 'Platform Gate'], ['G2', 'Workforce Gate']]) d.prepare("INSERT INTO hr_gates (company_id, code, name, status, catalogue_version, passed_at) VALUES (?, ?, ?, 'PASSED', 'e2e', CURRENT_TIMESTAMP)").run(c, code, name);
    ids.project = Number(d.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, 'Flyover package 2', 'BRIDGE', 'ACTIVE')").run(c, `FLY-${T}`).lastInsertRowid);
    d.prepare("INSERT INTO proj_projects (company_id, project_id, status, lifecycle_state, pm_user, contract_value, start_date, scheduled_completion, created_by) VALUES (?, ?, 'APPROVED', 'EXECUTION', ?, 100000000, '2026-01-01', '2027-12-31', 'e2e')").run(c, ids.project, u('PM'));
    d.prepare("INSERT INTO core_connectors (company_id, code, name, type, provider, environment, config_json, status) VALUES (?, ?, 'Sandbox model', 'ai', 'sandbox', 'development', ?, 'ENABLED')").run(c, `ai.box-${low}`, JSON.stringify({ model: 'sandbox-1' }));
    const conn = d.prepare("INSERT INTO core_connectors (company_id, code, name, type, provider, environment, config_json, status) VALUES (?, ?, ?, 'bank', 'bank_http', 'development', ?, 'ENABLED')");
    conn.run(c, ids.bankCode, 'SBI host-to-host', JSON.stringify({ baseUrl: s.bank }));
    conn.run(c, ids.deadCode, 'HDFC host-to-host', JSON.stringify({ baseUrl: s.dead }));
    const gl = fill(d, 'fin_accounts', { company_id: c, code: '1201', name: 'SBI current account', account_type: 'BANK', normal_side: 'DR' });
    ids.bankAccount = fill(d, 'fin_bank_accounts', { company_id: c, code: 'SBI-CA', name: 'SBI current', bank_name: 'SBI', ifsc: 'SBIN0001234', account_no_enc: 'enc', account_last4: '4321', gl_account_id: gl });
  } finally {
    d.close();
  }
  let req = request; // the request context of the test that uses the world (one world serves the tests of one size)
  const call = async (role, method, path, data, ok = true) => {
    const res = await req.fetch(`/api/v1${path}`, { method, headers: H(role, c, u(role)), data });
    if (ok) expect(res.status(), `${role} ${method} ${path}: ${await res.text()}`).toBeLessThan(300);
    return res;
  };
  const json = async (...a) => (await (await call(...a)).json()).data;

  // the assistant (28.02): the sandbox model and the two features for SE and DIR
  await json('SYSADM', 'POST', '/ai/providers', { code: 'box', provider: 'sandbox', model: 'sandbox-1', connector: `ai.box-${low}`, priceInPerMTok: 300, priceOutPerMTok: 1500 });
  for (const code of ['ai.assistant', 'ai.draft_document']) {
    const f = await json('SYSADM', 'POST', '/ai/features', { code, providerCode: 'box', roles: ['SE', 'DIR'], quota: { perUserDaily: 50, monthlyBudget: 1000, alertPct: 80 } });
    const ev = await json('SYSADM', 'POST', `/ai/features/${f.id}/evaluate`);
    expect(ev.evaluation.passed, JSON.stringify(ev.evaluation)).toBe(true);
    await call('SYSADM', 'POST', `/ai/features/${f.id}/submit`);
    const tasks = (await json('DIR', 'GET', '/workflow/tasks?mine=assigned')).rows;
    const task = tasks.find((x) => x.instance?.docId === String(f.id)) ?? tasks[0];
    await call('DIR', 'POST', `/workflow/tasks/${task.id}/act`, { action: 'approve', comment: 'ok' });
  }
  // the control center (29.01): one change waiting for IT
  const areas = await json('SYSADM', 'GET', '/admin/areas');
  ids.flagBefore = areas.FEATURE_FLAG.find((x) => x.key === 'ff.ai.p2801')?.value;
  ids.change = (await json('SYSADM', 'POST', '/admin/changes', { area: 'FEATURE_FLAG', key: 'ff.ai.p2801', value: !ids.flagBefore, reason: 'Pilot the AI gateway at this company' })).id;
  // the connectors (29.02): a partial sync, a failed one and a mapping for the accounts manager
  ids.partial = (await json('ACCMGR', 'POST', `/admin/connectors/${ids.bankCode}/bank-statement`, { bankAccountId: ids.bankAccount, from: `${todayIST().slice(0, 8)}01`, to: todayIST() })).id;
  const failed = await call('ACCMGR', 'POST', `/admin/connectors/${ids.deadCode}/bank-statement`, { bankAccountId: ids.bankAccount, from: `${todayIST().slice(0, 8)}01`, to: todayIST() }, false);
  ids.failedStatus = failed.status();
  ids.mapping = await json('ITADM', 'POST', '/admin/connectors/mappings', { connector: 'ACCOUNTING_EXPORT', entity: 'gl_account', internal: '1201', external: 'SBI Current A/c', reason: 'Tally ledger for the SBI current account' });
  // the API platform (29.03): a sandbox read client, a write client waiting for the director, a webhook pinged once
  const read = await json('ITADM', 'POST', '/admin/api/clients', { name: 'Partner dashboard', role: 'PM', scopes: ['plant:read'], tier: 'STANDARD', environment: 'SANDBOX', reason: 'Read machine positions for the partner dashboard' });
  ids.client = read.id; ids.clientId = read.clientId;
  ids.writer = (await json('ITADM', 'POST', '/admin/api/clients', { name: 'Fleet tracker feed', role: 'PLANTMGR', scopes: ['plant:write'], tier: 'STANDARD', environment: 'SANDBOX', reason: 'Telematics provider sends readings' })).id;
  ids.hook = (await json('ITADM', 'POST', '/admin/api/webhooks', { clientRef: ids.client, url: `${s.rx}/hooks/erp`, events: ['plant.*'] })).id;
  await call('ITADM', 'POST', `/admin/api/webhooks/${ids.hook}/test`, {});
  await expect.poll(async () => (await json('ITADM', 'GET', `/admin/api/deliveries?webhookId=${ids.hook}`)).rows.filter((x) => x.status === 'DELIVERED').length, { timeout: 20_000 }).toBe(1);
  d = db();
  try { ids.runs = d.prepare('SELECT status, COUNT(*) AS n FROM int_sync_runs WHERE company_id = ? GROUP BY status').all(c); } catch { ids.runs = null; } finally { d.close(); }
  return { ...ids, c, T, u, call, json, bind: (r) => { req = r; }, hooks: s.hooks, servers: s };
}
