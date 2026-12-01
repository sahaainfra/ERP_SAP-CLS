import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import '../src/server/modules/registry.js';
import { applyTypeRetention } from '../src/server/modules/msg/retention.js';
import { CATALOGUE } from '../src/shared/i18n/locales/index.js';
import { todayIST } from '../src/shared/dates.js';
import { setupCompany, startApi } from './helpers.js';

// PACK-43 (ff.msg.pack43): retention by kind of conversation (a legal hold keeps everything), the export of a conversation for a dispute with its hash, and the decision on encryption.
const M = '/api/v1/msg';
const opened = [];
after(async () => { for (const a of opened) await a.close(); });
const key = () => ({ 'content-type': 'application/json', 'idempotency-key': `p43-${Math.random().toString(36).slice(2)}` });
const as = (roles, user, company = '1') => ({ roles, user, company });
const pd = as('PD', 'pd1'); const pm = as('PM', 'pm1'); const aud = as('AUD', 'aud1'); const other = as('AUD', 'aud9', '2');

async function setup({ flag = true } = {}) {
  const api = await startApi();
  opened.push(api);
  await setupCompany(api);
  for (const [n, r, c] of [['pd1', ['PD'], 1], ['pm1', ['PM'], 1], ['aud1', ['AUD'], 1], ['aud9', ['AUD'], 2]]) api.db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, n, `${n.toUpperCase()} Kumar`, JSON.stringify(r), `${n}@example.com`);
  if (flag) api.db.prepare("INSERT INTO core_feature_flags (key, description, default_enabled, enabled, company_id, created_by, source_type) VALUES ('ff.msg.pack43', 'test', 0, 1, 1, 't', 'test')").run();
  const call = (who, method, path, body) => api.call(method, `${M}${path}`, { ...who, headers: key(), body });
  return { api, call };
}
const ago = (days) => new Date(Date.now() - days * 86_400_000).toISOString();

test('PACK-43 each kind of conversation keeps its messages for its own days; a held conversation keeps everything; with the flag off nothing changes', async () => {
  for (const flag of [true, false]) {
    const { api, call } = await setup({ flag });
    const direct = (await call(pd, 'POST', '/conversations', { type: 'DIRECT', members: ['pm1'] })).json.data.id;
    const group = (await call(pd, 'POST', '/conversations', { type: 'GROUP', title: 'Claims', members: ['pm1', 'aud1'] })).json.data.id;
    const held = (await call(pd, 'POST', '/conversations', { type: 'DIRECT', members: ['aud1'] })).json.data.id;
    for (const c of [direct, group, held]) { await call(pd, 'POST', `/conversations/${c}/messages`, { body: 'old words' }); await call(pd, 'POST', `/conversations/${c}/messages`, { body: 'new words' }); }
    api.db.prepare("UPDATE msg_messages SET created_at = ? WHERE body = 'old words'").run(ago(100));
    // direct chats keep 90 days; groups keep 365
    for (const [k, v] of [['msg.retention_days.direct', 90], ['msg.retention_days.group', 365]]) {
      const r = await api.call('POST', '/api/v1/core/parameters', { ...as('SYSADM', 'sys1'), headers: key(), body: { key: k, value: v, scopeType: 'company', scopeId: 1, effectiveFrom: todayIST(), reason: 'PACK-43 test' } });
      assert.ok(r.status < 300, JSON.stringify(r.json));
    }
    assert.equal((await call(aud, 'POST', `/conversations/${held}/hold`, { reason: 'Arbitration with the supplier' })).status, 201);
    const out = applyTypeRetention(api.db, 1);
    const status = (c, body) => api.db.prepare('SELECT status, body FROM msg_messages WHERE conversation_id = ? AND created_at < ? ORDER BY id').get(c, ago(50)) ?? api.db.prepare('SELECT status, body FROM msg_messages WHERE conversation_id = ? AND body = ?').get(c, body);
    if (flag) {
      assert.deepEqual(out, { DIRECT: 1 });
      assert.deepEqual({ ...status(direct) }, { status: 'DELETED', body: '' }, 'a direct chat older than 90 days is removed');
      assert.equal(status(group).status, 'ACTIVE', 'a group keeps a year');
      assert.equal(status(held).status, 'ACTIVE', 'a held conversation keeps everything');
      assert.equal(api.db.prepare("SELECT COUNT(*) AS n FROM msg_messages WHERE body = 'new words'").get().n, 3);
      assert.deepEqual((await call(pd, 'GET', '/retention')).json.data.byKind.DIRECT, 90);
    } else {
      assert.deepEqual(out, {});
      assert.equal(status(direct).status, 'ACTIVE');
      assert.equal((await call(pd, 'GET', '/retention')).json.data.byKind, null);
    }
  }
});

test('PACK-43 a conversation is exported for a dispute as one JSON file with its hash, audited; only with msg.compliance.export, in the company, and with the flag', async () => {
  const { api, call } = await setup();
  const c = (await call(pd, 'POST', '/conversations', { type: 'GROUP', title: 'Bridge claim', members: ['pm1'] })).json.data.id;
  const m1 = (await call(pd, 'POST', `/conversations/${c}/messages`, { body: 'The pour was delayed by rain' })).json.data;
  await call(pm, 'POST', `/messages/${m1.id}/reactions`, { emoji: '👍' });
  await call(pm, 'POST', `/conversations/${c}/messages`, { body: 'Noted; record it in the DPR' });
  const r = await api.call('GET', `${M}/conversations/${c}/dispute-export`, aud);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const raw = await (await fetch(`${api.base}${M}/conversations/${c}/dispute-export`, { headers: { 'x-erp-user': 'aud1', 'x-erp-roles': 'AUD', 'x-erp-company': '1' } })).text();
  const doc = JSON.parse(raw);
  assert.equal(doc.kind, 'erp.msg.dispute-export');
  assert.deepEqual(doc.messages.map((m) => m.body), ['The pour was delayed by rain', 'Noted; record it in the DPR']);
  assert.equal(doc.reactions.length, 1);
  assert.deepEqual(doc.members.map((m) => m.user).sort(), ['pd1', 'pm1']);
  const audit = api.db.prepare("SELECT new_values FROM core_audit_log WHERE entity = 'msg_conversations' AND action = 'dispute_export' ORDER BY id DESC").get();
  const sha = JSON.parse(audit.new_values).sha256;
  assert.equal(createHash('sha256').update(raw).digest('hex'), sha, 'the hash in the audit trail is the hash of the file given out');
  assert.equal((await api.call('GET', `${M}/conversations/${c}/dispute-export`, pd)).status, 403, 'a member without the permission');
  assert.equal((await api.call('GET', `${M}/conversations/${c}/dispute-export`, other)).status, 404, 'another company');
  const off = await setup({ flag: false });
  const c2 = (await off.call(pd, 'POST', '/conversations', { type: 'GROUP', title: 'x', members: ['pm1'] })).json.data.id;
  assert.equal((await off.api.call('GET', `${M}/conversations/${c2}/dispute-export`, aud)).status, 404, 'flag off');
});

test('PACK-43 the decision on encryption is recorded; the connection banner is in the catalogue in three languages', () => {
  const adr = readFileSync(join(import.meta.dirname, '../docs/erp/DECISIONS.md'), 'utf8');
  assert.match(adr, /ADR-800/);
  assert.match(adr, /encrypt(ed|ion) at rest/i);
  for (const lang of ['en', 'hi', 'te']) for (const k of ['connection.offline_one', 'connection.offline_other', 'connection.reconnecting', 'connection.back']) assert.ok(CATALOGUE[lang].plat[k], `${lang}.${k}`);
});
