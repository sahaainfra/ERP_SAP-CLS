// PACK-60: outbound e-mail, WhatsApp and text messages. Contract tests against the providers' recorded responses (tests/fixtures/pack60): no message
// leaves this machine. The SMTP server is a local fake that answers with a Postfix session (and STARTTLS with a throwaway certificate when openssl is
// here); SendGrid and the WhatsApp Cloud API are a fetch that answers their documented responses; the webhooks post their documented payloads.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import tls from 'node:tls';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import '../src/server/modules/registry.js';
import { commOf } from '../src/server/platform/comm/index.js';
import { clearSandboxOutbox, parseWebhook, registerCommProviders, sandboxOutbox } from '../src/server/platform/comm/providers.js';
import { buildMessage, encodeHeader, sendMail } from '../src/server/platform/comm/smtp.js';
import { isGsm7, smsParts } from '../src/server/platform/comm/sms.js';
import { runtimeOf } from '../src/server/platform/runtime/index.js';
import { signWebhook } from '../src/server/platform/integrations/webhooks.js';
import { setupCompany, startApi } from './helpers.js';

const FX = (f) => JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures/pack60', f), 'utf8'));
const POSTFIX = FX('smtp-postfix-session.json');
const SENDGRID = FX('sendgrid.json');
const DLR = FX('sms-dlr.json');
const WA = FX('whatsapp-cloud.json');
const dir = mkdtempSync(join(tmpdir(), 'pack60-'));
after(() => rmSync(dir, { recursive: true, force: true }));

/** A local SMTP server answering with the recorded Postfix session; `rcpt(address)` picks the reply to RCPT TO. Records what the client said. */
function fakePostfix({ tlsOptions = null, rcpt = () => POSTFIX.rcptTo } = {}) {
  const heard = []; let message = '';
  const server = net.createServer((raw) => {
    let sock = raw; let inData = false; let buf = '';
    const send = (lines) => sock.write(`${[].concat(lines).join('\r\n')}\r\n`);
    const onLine = (line) => {
      if (inData) { if (line === '.') { inData = false; send(POSTFIX.queued); } else message += `${line}\r\n`; return; }
      heard.push(line.startsWith('AUTH PLAIN') ? 'AUTH PLAIN <credentials>' : line);
      if (/^EHLO/i.test(line)) send(sock === raw && tlsOptions ? POSTFIX.ehloBeforeTls : tlsOptions ? POSTFIX.ehloAfterTls : [...POSTFIX.ehloAfterTls.slice(0, -1).filter((l) => !/STARTTLS/.test(l)), POSTFIX.ehloAfterTls.at(-1)]);
      else if (/^STARTTLS/i.test(line)) {
        send(POSTFIX.starttls);
        raw.removeAllListeners('data');
        sock = new tls.TLSSocket(raw, { isServer: true, ...tlsOptions });
        sock.on('data', onData);
      } else if (/^AUTH/i.test(line)) send(POSTFIX.auth);
      else if (/^MAIL FROM/i.test(line)) send(POSTFIX.mailFrom);
      else if (/^RCPT TO/i.test(line)) send(rcpt(/<([^>]+)>/.exec(line)[1]));
      else if (/^DATA/i.test(line)) { inData = true; send(POSTFIX.data); } else if (/^QUIT/i.test(line)) { send(POSTFIX.quit); sock.end(); }
    };
    const onData = (d) => { buf += d.toString('utf8'); let i; while ((i = buf.indexOf('\r\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 2); onLine(line); } };
    raw.on('data', onData);
    send(POSTFIX.greeting);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ port: server.address().port, heard, message: () => message, close: () => new Promise((r) => server.close(r)) })));
}

/** A throwaway self-signed certificate for the STARTTLS test (null when openssl is not here). */
function testCertificate() {
  try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost', '-keyout', join(dir, 'k.pem'), '-out', join(dir, 'c.pem')], { stdio: 'ignore' });
    return { key: readFileSync(join(dir, 'k.pem')), cert: readFileSync(join(dir, 'c.pem')) };
  } catch { return null; }
}

const decodeWords = (h) => h.replace(/=\?UTF-8\?B\?([^?]+)\?=\s*/g, (_, b) => Buffer.from(b, 'base64').toString('utf8'));

test('SMTP contract (Postfix session): the dialogue, the message as sent (Telugu subject and text intact), a dot-line escaped', async (t) => {
  const pf = await fakePostfix(); t.after(() => pf.close());
  const out = await sendMail({ host: '127.0.0.1', port: pf.port, security: 'none', username: 'erp-mailer', password: 'test-password-not-real' }, // secret-scan:allow (made-up test fixture, not a credential)
    { from: 'noreply@example.com', fromName: 'నిర్మాణ ERP', to: ['meera@example.com', 'ravi@example.com'], subject: 'జీతం స్లిప్ అక్టోబర్ 2026', text: 'నమస్కారం,\n.\nమీ జీతం స్లిప్ సిద్ధంగా ఉంది.' });
  assert.equal(out.response, POSTFIX.queued);
  assert.match(out.messageId, /@example\.com$/);
  assert.deepEqual(pf.heard.map((l) => l.split(/[ :]/)[0]), ['EHLO', 'AUTH', 'MAIL', 'RCPT', 'RCPT', 'DATA', 'QUIT']);
  assert.deepEqual(pf.heard.filter((l) => /^RCPT/.test(l)), ['RCPT TO:<meera@example.com>', 'RCPT TO:<ravi@example.com>']);
  const [head, body] = pf.message().split('\r\n\r\n');
  assert.equal(decodeWords(/^Subject: ([\s\S]*?)\r\n[A-Z]/m.exec(head)[1]), 'జీతం స్లిప్ అక్టోబర్ 2026');
  assert.match(head, /Content-Type: text\/plain; charset=utf-8/);
  assert.equal(Buffer.from(body.replace(/\r\n/g, ''), 'base64').toString('utf8'), 'నమస్కారం,\n.\nమీ జీతం స్లిప్ సిద్ధంగా ఉంది.');
  await pf.close();
});

test('SMTP contract: an unknown address (550) is final, greylisting (450) is tried again, a server without STARTTLS is never used in the clear', async (t) => {
  const pf = await fakePostfix({ rcpt: (a) => (a === 'nobody@example.com' ? POSTFIX.rcptUnknown : a === 'later@example.com' ? POSTFIX.rcptGreylisted : POSTFIX.rcptTo) }); t.after(() => pf.close());
  const send = (to, security = 'none') => sendMail({ host: '127.0.0.1', port: pf.port, security }, { from: 'noreply@example.com', to: [to], subject: 'x', text: 'y' });
  await assert.rejects(send('nobody@example.com'), (e) => e.code === 550 && e.retryable === false && /User unknown/.test(e.message));
  await assert.rejects(send('later@example.com'), (e) => e.code === 450 && e.retryable === true);
  await assert.rejects(send('meera@example.com', 'starttls'), /does not offer STARTTLS/);
  await assert.rejects(sendMail({ host: '127.0.0.1', port: 1, security: 'none', timeoutMs: 2000 }, { from: 'a@example.com', to: ['b@example.com'], subject: 's', text: 't' }), (e) => e.retryable === true);
  await pf.close();
});

test('SMTP contract: STARTTLS upgrades the connection before signing in (a throwaway certificate)', async (t) => {
  const cert = testCertificate();
  if (!cert) { t.skip('openssl is not installed here: STARTTLS NOT EXECUTED'); return; }
  const pf = await fakePostfix({ tlsOptions: cert }); t.after(() => pf.close());
  const out = await sendMail({ host: '127.0.0.1', port: pf.port, security: 'starttls', username: 'erp-mailer', password: 'test-password-not-real', rejectUnauthorized: false }, { from: 'noreply@example.com', to: ['meera@example.com'], subject: 'Hello', text: 'Over TLS' }); // secret-scan:allow (made-up test fixture, not a credential)
  assert.equal(out.response, POSTFIX.queued);
  assert.deepEqual(pf.heard.map((l) => l.split(/[ :]/)[0]), ['EHLO', 'STARTTLS', 'EHLO', 'AUTH', 'MAIL', 'RCPT', 'DATA', 'QUIT'], 'credentials only after TLS');
  await pf.close();
});

test('headers: ASCII stays plain, anything else becomes RFC 2047 words; the message has the parts a mail server expects', () => {
  assert.equal(encodeHeader('Payslip October'), 'Payslip October');
  assert.equal(decodeWords(encodeHeader('जीतं स्लिप — తెలుగు')), 'जीतं स्लिप — తెలుగు');
  const m = buildMessage({ from: 'a@example.com', to: ['b@example.com'], subject: 'S', text: 'T', messageId: 'id@example.com', date: new Date('2026-12-01T00:00:00Z') });
  for (const h of ['From: <a@example.com>', 'To: <b@example.com>', 'Message-ID: <id@example.com>', 'MIME-Version: 1.0', 'Content-Transfer-Encoding: base64', 'Date: Tue, 01 Dec 2026 00:00:00 +0000']) assert.ok(m.includes(h), h);
});

test('SendGrid contract: the id is the X-Message-Id header of the 202 (the body is empty); the event webhook maps to statuses and opt-outs', async () => {
  const reg = new Map(); registerCommProviders({ register: (p) => reg.set(`${p.type}/${p.provider}`, p) });
  const fetch = async () => new Response(SENDGRID.send.body, { status: SENDGRID.send.status, headers: SENDGRID.send.headers });
  const sg = reg.get('email/sendgrid');
  const ctx = { config: { baseUrl: 'https://api.sendgrid.test', fromAddress: 'noreply@example.com' }, secrets: { api_key: 'SG.test-not-real' }, fetch, signal: undefined, correlationId: 'c1' }; // secret-scan:allow (made-up test fixture, not a credential)
  const out = await sg.operations.send.run(ctx, { to: ['meera@example.com'], subject: 'S', text: 'T' });
  assert.equal(out.data.messageId, 'kRnQ3yVHSZ2l0Z6sN7k1Rg', 'the header id, which the events report (D-937: it was a made-up id)');
  const ev = parseWebhook('email', SENDGRID.events);
  const st = (id) => ev.filter((e) => e.kind === 'status' && e.providerMsgId === id).map((e) => e.status);
  assert.deepEqual(st('kRnQ3yVHSZ2l0Z6sN7k1Rg'), ['delivered', 'read'], 'processed changes nothing; delivered then opened');
  assert.deepEqual(st('Zb7Lq0aPTe2l9mD3c5v8Xw'), ['failed']);
  assert.match(ev.find((e) => e.providerMsgId === 'Zb7Lq0aPTe2l9mD3c5v8Xw').error, /does not exist/);
  assert.deepEqual(ev.filter((e) => e.kind === 'optout').map((e) => e.from), ['ravi@example.com', 'spam@example.com']);
});

test('WhatsApp Cloud API contract: the wamid of the send answer, the status webhook', async () => {
  const reg = new Map(); registerCommProviders({ register: (p) => reg.set(`${p.type}/${p.provider}`, p) });
  let sent = null;
  const fetch = async (url, init) => { sent = { url, body: JSON.parse(init.body) }; return new Response(JSON.stringify(WA.send.body), { status: 200, headers: { 'content-type': 'application/json' } }); };
  const wa = reg.get('whatsapp/cloud_api');
  const out = await wa.operations.send.run({ config: { baseUrl: 'https://graph.facebook.test/v19.0', phoneNumberId: '106540352242922', businessAccountId: '102290129340398' }, secrets: { api_key: 'EAAtest' }, fetch, correlationId: 'c' },
    { to: '+919812345678', template: { name: 'payslip_ready', language: 'te', params: ['అక్టోబర్ 2026'] } });
  assert.equal(out.data.messageId, WA.send.body.messages[0].id);
  assert.equal(sent.body.template.language.code, 'te', 'the Telugu template is asked for in Telugu');
  assert.equal(sent.body.to, '919812345678');
  assert.deepEqual(parseWebhook('whatsapp', WA.statusWebhook).map((e) => [e.providerMsgId, e.status]), [[WA.send.body.messages[0].id, 'delivered']]);
});

test('SMS: Telugu goes as Unicode, 70 characters a part; the DLT provider is told; delivery receipts map to statuses', async () => {
  assert.equal(isGsm7('Your OTP is 123456'), true);
  assert.deepEqual(smsParts('A'.repeat(160)), { encoding: 'GSM7', units: 160, parts: 1 });
  assert.deepEqual(smsParts('A'.repeat(161)), { encoding: 'GSM7', units: 161, parts: 2 });
  const te = 'మీ జీతం స్లిప్ సిద్ధంగా ఉంది. ERP లో చూడండి.';
  assert.equal(smsParts(te).encoding, 'UCS2');
  assert.equal(smsParts(te.repeat(3)).parts, Math.ceil(te.repeat(3).length / 67));
  const reg = new Map(); registerCommProviders({ register: (p) => reg.set(`${p.type}/${p.provider}`, p) });
  let body = null;
  const fetch = async (url, init) => { body = JSON.parse(init.body); return new Response(JSON.stringify({ message_id: 'msg-0001' }), { status: 200, headers: { 'content-type': 'application/json' } }); };
  await reg.get('sms/http_sms').operations.send.run({ config: { baseUrl: 'https://sms.example.test' }, secrets: { api_key: 'k' }, fetch, correlationId: 'c' }, { to: '+919812345678', message: te, senderId: 'ERPSMS', dltTemplateId: '1107161234567890123' });
  assert.equal(body.unicode, true);
  const d = parseWebhook('sms', DLR.delivered);
  assert.deepEqual(d.map((e) => [e.providerMsgId, e.status]), [[DLR.delivered.msgid, 'delivered']]);
  const b = parseWebhook('sms', DLR.batch);
  assert.deepEqual(b.map((e) => [e.providerMsgId, e.status]), [['msg-0001', 'failed'], ['msg-0002', 'failed'], ['msg-0003', 'failed']], 'SUBMITTED changes nothing');
  assert.match(b[2].error, /REJECTD \(DLT-TEMPLATE-MISMATCH\)/);
});

// ---- through the gateway: sandbox connectors, as the communication tests set them up
const C = '/api/v1/core'; const M = '/api/v1/comm'; const W = '/api/v1/workflow';
const json = { 'content-type': 'application/json' };
const key = (k = 'c') => ({ ...json, 'idempotency-key': `p60-${k}-${Math.random().toString(36).slice(2, 10)}` });
const as = (roles, user, company = '1') => ({ roles, user, company });
const it = as('ITADM', 'it1'); const sys = as('SYSADM', 'sys1'); const pm = as('PM', 'pm1');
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
const setParam = (db, k, v) => db.prepare("INSERT INTO core_parameters (company_id, key, value, data_type, scope_type, scope_id, effective_from, created_by, source_type) VALUES (1, ?, ?, 'integer', 'company', 1, '2020-01-01', 't', 'test')").run(k, String(v));

test('cost per company: each message sent is costed at the company\'s price (a Telugu SMS by its Unicode parts); the report (ff.core.pack60): 404 off, 403, 400, another company sees nothing', async () => {
  const { api, comm } = await gateway();
  setParam(api.db, 'comm.cost.sms_part_paise', 18); setParam(api.db, 'comm.cost.email_paise', 2); setParam(api.db, 'comm.cost.whatsapp_paise', 80);
  const te = 'జీతం స్లిప్ అక్టోబర్ 2026 ఆమోదం కోసం వేచి ఉంది, దయచేసి చూడండి';
  const s1 = await comm.sendNow({ companyId: 1, channel: 'SMS', to: '+919812345678', templateCode: 'workflow.task.assigned', data: { docLabel: te, docRef: 'PSL-10', link: 'https://x.test/a' }, purpose: 'TRANSACTIONAL' });
  assert.equal(s1.status, 'SENT', JSON.stringify(s1.row));
  const smsText = sandboxOutbox('SMS').at(-1).message;
  assert.ok(smsText.includes(te), smsText);
  const s2 = await comm.sendNow({ companyId: 1, channel: 'EMAIL', to: 'meera@example.com', subject: 'Hello', body: 'Body', purpose: 'TRANSACTIONAL' });
  assert.equal(s2.status, 'SENT', JSON.stringify(s2.row));
  const parts = smsParts(smsText).parts;
  assert.ok(parts >= 2, `a Telugu text of ${smsText.length} characters is more than one Unicode part`);
  const cost = api.db.prepare('SELECT channel, units, cost_paise FROM comm_message_costs ORDER BY message_id').all().map((r) => [r.channel, r.units, r.cost_paise]);
  assert.deepEqual(cost, [['SMS', parts, parts * 18], ['EMAIL', 1, 2]]);
  assert.equal((await api.call('GET', `${M}/costs`, it)).status, 404, 'flag off');
  api.db.prepare("INSERT OR IGNORE INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.core.pack60', 1, 'PACK-60 test', 0, 1)").run();
  const rep = (await api.call('GET', `${M}/costs`, it)).json.data;
  assert.equal(rep.totals.costPaise, parts * 18 + 2); assert.equal(rep.totals.cost, ((parts * 18 + 2) / 100).toFixed(2));
  assert.deepEqual(rep.rows.map((r) => r.channel).sort(), ['EMAIL', 'SMS']);
  assert.equal((await api.call('GET', `${M}/costs`, pm)).status, 403);
  assert.equal((await api.call('GET', `${M}/costs?from=yesterday`, it)).status, 400);
  assert.equal((await api.call('GET', `${M}/costs?extra=1`, it)).status, 400);
  api.db.prepare("INSERT OR IGNORE INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.core.pack60', 2, 'PACK-60 test', 0, 1)").run();
  const other = await api.call('GET', `${M}/costs`, as('ITADM', 'it2', '2'));
  assert.equal(other.status, 200); assert.equal(other.json.data.totals.messages, 0, 'another company sees none of these');
  await api.close();
});

test('webhooks through the hub: SendGrid events move the e-mail to delivered and opt an unsubscribing address out; an SMS receipt marks it failed', async () => {
  const { api, comm, runtime } = await gateway();
  const mail = await comm.sendNow({ companyId: 1, channel: 'EMAIL', to: 'meera@example.com', subject: 'Hello', body: 'Body', purpose: 'TRANSACTIONAL' });
  const sms = await comm.sendNow({ companyId: 1, channel: 'SMS', to: '+919812345678', templateCode: 'workflow.task.assigned', data: { docLabel: 'Bill', docRef: 'B-1', link: 'https://x.test/a' }, purpose: 'TRANSACTIONAL' });
  // the sandbox gave its own ids; the recorded events are re-addressed to them
  const events = SENDGRID.events.map((e) => (e.email === 'meera@example.com' ? { ...e, sg_message_id: `${mail.row.provider_msg_id}.recvd-x` } : e));
  const hook = (code, payload) => { const raw = JSON.stringify(payload); const ts = String(Math.floor(Date.now() / 1000)); return fetch(`${api.base}${C}/webhooks/${code}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-timestamp': ts, 'x-signature': `sha256=${signWebhook(WHSEC, ts, Buffer.from(raw))}`, 'x-delivery-id': `d-${Math.random()}` }, body: raw }); };
  assert.equal((await hook('mail.a', events)).status, 200);
  assert.equal((await hook('sms.a', { ...DLR.batch.data[0], message_id: sms.row.provider_msg_id })).status, 200);
  for (let i = 0; i < 5; i += 1) runtime.bus.drain();
  assert.equal(api.db.prepare('SELECT status FROM comm_messages WHERE id = ?').get(mail.id).status, 'READ', 'delivered, then opened');
  const failed = api.db.prepare('SELECT status, last_error FROM comm_messages WHERE id = ?').get(sms.id);
  assert.equal(failed.status, 'FAILED'); assert.match(failed.last_error, /UNDELIV/);
  assert.equal(api.db.prepare("SELECT status FROM comm_consents WHERE address = 'ravi@example.com' AND channel = 'EMAIL'").get()?.status, 'OPT_OUT', 'an unsubscribe opts the address out');
  const blocked = await comm.sendNow({ companyId: 1, channel: 'EMAIL', to: 'ravi@example.com', subject: 'Offer', body: 'A newsletter', purpose: 'COMMERCIAL' });
  assert.equal(blocked.status, 'BLOCKED', 'and nothing more goes to it');
  await api.close();
});

test('a sandbox installation (ERP_SANDBOX=true) never sends: a real provider is refused with the reason, the sandbox connector still works', async () => {
  const { api, comm } = await gateway({ emailProvider: 'smtp' });
  const before = process.env.ERP_SANDBOX;
  process.env.ERP_SANDBOX = 'true';
  try {
    const out = await comm.sendNow({ companyId: 1, channel: 'EMAIL', to: 'meera@example.com', subject: 'Hello', body: 'Body', purpose: 'TRANSACTIONAL' });
    assert.notEqual(out.status, 'SENT');
    const logged = api.db.prepare("SELECT error FROM core_integration_logs WHERE error LIKE '%sandbox installation%' ORDER BY id DESC").get();
    assert.ok(logged, 'the refusal is in the integration log');
    const sms = await comm.sendNow({ companyId: 1, channel: 'SMS', to: '+919812345678', templateCode: 'workflow.task.assigned', data: { docLabel: 'Bill', docRef: 'B-1', link: 'https://x.test/a' }, purpose: 'TRANSACTIONAL' });
    assert.equal(sms.status, 'SENT', 'the sandbox SMS connector is allowed');
  } finally {
    if (before === undefined) delete process.env.ERP_SANDBOX; else process.env.ERP_SANDBOX = before;
  }
  await api.close();
});
