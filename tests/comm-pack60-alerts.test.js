// PACK-60, D-047: an alert reaches its people by e-mail through the communication gateway, not only on the page. In a file of its own: the
// notification gateways are registered once per process (registerDefaultGateways), so this test needs a process whose first application is its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../src/server/modules/registry.js';
import { commOf } from '../src/server/platform/comm/index.js';
import { clearSandboxOutbox, sandboxOutbox } from '../src/server/platform/comm/providers.js';
import { runtimeOf } from '../src/server/platform/runtime/index.js';
import { setupCompany, startApi } from './helpers.js';

// ---- through the gateway: sandbox connectors, as the communication tests set them up
const C = '/api/v1/core'; const M = '/api/v1/comm'; const W = '/api/v1/workflow';
const json = { 'content-type': 'application/json' };
const key = (k = 'c') => ({ ...json, 'idempotency-key': `p60-${k}-${Math.random().toString(36).slice(2, 10)}` });
const as = (roles, user, company = '1') => ({ roles, user, company });
const it = as('ITADM', 'it1'); const sys = as('SYSADM', 'sys1');
const WHSEC = 'whsec_0123456789abcdef'; // secret-scan:allow fake credential for the test
async function gateway({ emailProvider = 'sandbox' } = {}) {
  clearSandboxOutbox();
  const api = await startApi(); await setupCompany(api);
  const connector = async (code, type, provider = 'sandbox', config = {}, secrets = {}) => {
    const res = await api.call('POST', `${C}/connectors`, { ...it, headers: key('k'), body: { code, type, name: code, provider, environment: 'development', config, secrets: { webhook_secret: WHSEC, ...secrets }, enabled: true, reason: 'PACK-60 test' } });
    assert.equal(res.status, 201, JSON.stringify(res.json));
    assert.equal((await api.call('POST', `${C}/change-requests/${res.json.data.request.id}/act`, { ...sys, headers: key('a'), body: { action: 'approve', comment: 'ok' } })).status, 200);
  };
  if (emailProvider === 'smtp') await connector('mail.a', 'email', 'smtp', { host: '127.0.0.1', port: '2525', security: 'starttls', fromAddress: 'noreply@example.com' }, { password: 'test-password-not-real' }); // secret-scan:allow (made-up test fixture, not a credential)
  else await connector('mail.a', 'email', 'sandbox', { fromAddress: 'noreply@example.com' });
  await connector('sms.a', 'sms'); await connector('wa.a', 'whatsapp');
  const r = await api.call('POST', `${M}/channels/changes`, { ...it, headers: key('p'), body: { channels: [{ channel: 'EMAIL', primaryConnector: 'mail.a', ratePerMinute: 600, enabled: true }, { channel: 'SMS', primaryConnector: 'sms.a', senderId: 'ERPSMS', dltEntityId: '1101234567890', ratePerMinute: 600, enabled: true }, { channel: 'WHATSAPP', primaryConnector: 'wa.a', ratePerMinute: 600, enabled: true }], dltTemplates: [{ templateCode: 'workflow.task.assigned', dltTemplateId: '1107161234567890123', bodyPattern: 'Approval needed: {#var#} {#var#} {#var#}' }], reason: 'PACK-60 channels' } });
  assert.equal(r.status, 202, JSON.stringify(r.json));
  const task = (await api.call('GET', `${W}/tasks?mine=assigned`, sys)).json.data.rows.find((t) => JSON.stringify(t).includes('COMM_CONFIG'));
  assert.equal((await api.call('POST', `${W}/tasks/${task.id}/act`, { ...sys, headers: key('t'), body: { action: 'approve', comment: 'ok' } })).status, 200);
  api.db.prepare("INSERT OR IGNORE INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.eng.p0407', 1, 'communication gateway', 0, 1)").run();
  return { api, comm: commOf(api.db), runtime: runtimeOf(api.db) };
}

test('D-047: an alert reaches its people by e-mail through the gateway (sandbox connector), not only on the page', async () => {
  const { api } = await gateway();
  const { notificationsOf } = await import('../src/server/platform/notify/index.js');
  api.db.prepare("UPDATE iam_users SET email = 'pm1@example.com' WHERE username = 'pm1'").run();
  if (!api.db.prepare("SELECT 1 FROM iam_users WHERE username = 'pm1'").get()) api.db.prepare("INSERT INTO iam_users (company_id, username, display_name, email, status, roles_json, created_by, source_type) VALUES (1, 'pm1', 'pm1', 'pm1@example.com', 'ACTIVE', '[\"PM\"]', 't', 'test')").run();
  const n = notificationsOf(api.db);
  n.notify({ companyId: 1, templateCode: 'alr.alert', recipients: ['user:pm1'], data: { severity: 'high', title: 'Bank guarantee expires', message: 'BG-12 expires in 7 days' }, category: 'alerts', eventKey: 'pack60:d047' });
  await n.dispatchDue();
  const d = api.db.prepare("SELECT status, last_error FROM ntf_deliveries WHERE user_ref = 'pm1' AND channel = 'EMAIL' ORDER BY id DESC").get();
  assert.ok(d, 'an e-mail delivery is queued for the alert');
  assert.ok(['SENT', 'DELIVERED'].includes(d.status), JSON.stringify(d));
  assert.ok(sandboxOutbox('EMAIL').some((m) => JSON.stringify(m).includes('BG-12')) || api.db.prepare("SELECT 1 FROM comm_messages WHERE channel = 'EMAIL' AND to_address = 'pm1@example.com'").get(), 'it left through a connector');
  await api.close();
});
