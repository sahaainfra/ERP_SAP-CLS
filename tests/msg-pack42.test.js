import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import '../src/server/modules/registry.js';
import { COMPRESS_ABOVE, compressible, fitWithin, voiceExtension, voiceMime } from '../src/client/platform/messages/media.js';
import { CATALOGUE } from '../src/shared/i18n/locales/index.js';
import { setupCompany, startApi } from './helpers.js';

// PACK-42 (ff.msg.pack42): chat pushes in the person's language with a link to the conversation; voice notes limited to one Opus/AAC recording of at most 5 MB; search in chat
// stays within the conversations the person is in; photographs are made smaller before upload.
const M = '/api/v1/msg';
const opened = [];
after(async () => { for (const a of opened) await a.close(); });
const key = () => ({ 'content-type': 'application/json', 'idempotency-key': `p42-${Math.random().toString(36).slice(2)}` });
const as = (roles, user) => ({ roles, user, company: '1' });
const pd = as('PD', 'pd1'); const pm = as('PM', 'pm1');

async function setup({ flag = true } = {}) {
  const api = await startApi();
  opened.push(api);
  await setupCompany(api);
  for (const [n, r] of [['pd1', ['PD']], ['pm1', ['PM']], ['se1', ['SE']]]) api.db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(n, `${n.toUpperCase()} Kumar`, JSON.stringify(r), `${n}@example.com`);
  if (flag) api.db.prepare("INSERT INTO core_feature_flags (key, description, default_enabled, enabled, company_id, created_by, source_type) VALUES ('ff.msg.pack42', 'test', 0, 1, 1, 't', 'test')").run();
  // pm1 reads the screens in Telugu and has a phone subscribed to pushes
  api.db.prepare("INSERT INTO ui_user_preferences (company_id, user_ref, theme, density, language, table_settings_json) VALUES (1, 'pm1', 'light', 'comfortable', 'te', '{}')").run();
  api.db.prepare("INSERT INTO ui_push_subscriptions (company_id, user_ref, endpoint, p256dh, auth, failure_count) VALUES (1, 'pm1', 'https://push.example/1', 'k', 'a', 0)").run();
  const call = (who, method, path, body) => api.call(method, `${M}${path}`, { ...who, headers: key(), body });
  const conv = (await call(pd, 'POST', '/conversations', { type: 'GROUP', title: 'Slab', members: ['pm1'] })).json.data.id;
  const file = (by, mime, size) => Number(api.db.prepare("INSERT INTO core_files (company_id, storage_key, original_name, extension, mime, category, size_bytes, sha256, scan_status, linked_entity, linked_id, created_by, source_type) VALUES (1, ?, 'note', 'webm', ?, 'document', ?, 'h', 'CLEAN', 'msg_conversation', ?, ?, 'test')").run(`k/${Math.random()}`, mime, size, conv, by).lastInsertRowid);
  return { api, call, conv, file };
}

test('PACK-42 a mention goes as a push in the reader\'s language and opens the conversation; with the flag off only the in-app notice is made', async () => {
  for (const flag of [true, false]) {
    const { api, call, conv } = await setup({ flag });
    assert.equal((await call(pd, 'POST', `/conversations/${conv}/messages`, { body: 'Check the cube test @pm1' })).status, 201);
    const n = api.db.prepare("SELECT id, title, link FROM ntf_notifications WHERE user_ref = 'pm1' AND template_code = 'msg.mention'").get();
    assert.ok(n, 'the mention is notified');
    assert.match(n.title, /ప్రస్తావించారు/, 'the in-app title in Telugu');
    assert.equal(n.link, `/collab/messages?c=${conv}`, 'the deep link to the conversation');
    const push = api.db.prepare("SELECT subject, body, status FROM ntf_deliveries WHERE notification_id = ? AND channel = 'PUSH'").get(n.id);
    if (flag) {
      assert.ok(push, 'a push is queued');
      assert.match(push.subject, /ప్రస్తావించారు/);
      assert.match(push.body, /cube test/);
    } else assert.equal(push, undefined, 'no push with the flag off');
  }
});

test('PACK-42 a voice note is one audio recording of at most 5 MB (with the flag); the duration rule stays', async () => {
  const { call, conv, file } = await setup();
  const ok = await call(pd, 'POST', `/conversations/${conv}/messages`, { kind: 'VOICE', attachments: [file('pd1', 'audio/webm', 200_000)], voice: { durationMs: 12_000, waveform: [10, 20] } });
  assert.equal(ok.status, 201, JSON.stringify(ok.json));
  const big = await call(pd, 'POST', `/conversations/${conv}/messages`, { kind: 'VOICE', attachments: [file('pd1', 'audio/webm', 6 * 1024 * 1024)], voice: { durationMs: 12_000 } });
  assert.equal(big.status, 422); assert.match(big.json.error.message, /5 MB/);
  const notAudio = await call(pd, 'POST', `/conversations/${conv}/messages`, { kind: 'VOICE', attachments: [file('pd1', 'application/pdf', 1000)], voice: { durationMs: 1000 } });
  assert.equal(notAudio.status, 422);
  const long = await call(pd, 'POST', `/conversations/${conv}/messages`, { kind: 'VOICE', attachments: [file('pd1', 'audio/ogg', 1000)], voice: { durationMs: 301_000 } });
  assert.equal(long.status, 422, 'longer than the company allows');
});

test('PACK-42 search in chat finds only messages of conversations the person is in', async () => {
  const { call, conv } = await setup();
  const other = (await call(pd, 'POST', '/conversations', { type: 'GROUP', title: 'Private', members: ['se1'] })).json.data.id;
  await call(pd, 'POST', `/conversations/${conv}/messages`, { body: 'Shuttering oil for the slab' });
  await call(pd, 'POST', `/conversations/${other}/messages`, { body: 'Shuttering oil price is private' });
  const forPm = (await call(pm, 'GET', '/search?q=Shuttering')).json.data;
  assert.deepEqual(forPm.rows.map((r) => r.conversationId), [conv], 'only the conversation pm1 is in');
  assert.equal((await call(pm, 'GET', `/search?q=Shuttering&conversationId=${other}`)).json.data.rows.length, 0, 'naming a conversation one is not in finds nothing');
});

test('PACK-42 photographs are drawn at most 1920 px on the long edge; small pictures and other files go as they are; voice notes record Opus where possible', () => {
  assert.deepEqual(fitWithin(4000, 3000), { width: 1920, height: 1440, scaled: true });
  assert.deepEqual(fitWithin(1080, 1920), { width: 1080, height: 1920, scaled: false });
  assert.equal(compressible({ type: 'image/jpeg', size: COMPRESS_ABOVE + 1 }), true);
  assert.equal(compressible({ type: 'image/jpeg', size: 1000 }), false);
  assert.equal(compressible({ type: 'image/gif', size: 5_000_000 }), false, 'an animation is kept');
  assert.equal(compressible({ type: 'application/pdf', size: 5_000_000 }), false);
  assert.equal(voiceMime((t) => t === 'audio/webm;codecs=opus'), 'audio/webm;codecs=opus');
  assert.equal(voiceMime((t) => t === 'audio/mp4'), 'audio/mp4', 'an iPhone records AAC');
  assert.equal(voiceExtension('audio/ogg'), 'ogg');
  for (const lang of ['en', 'hi', 'te']) assert.ok(CATALOGUE[lang].plat['upload.progress'].includes('{pct}'), lang);
});
