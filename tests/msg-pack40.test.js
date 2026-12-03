import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import '../src/server/modules/registry.js';
import { createOutbox, BACKOFF_MS } from '../src/client/platform/messages/outbox.js';
import { setupCompany, startApi } from './helpers.js';

// PACK-40 (ff.msg.pack40): the outbox of the chat and the server's one-message-per-client-id rule. A send that failed for want of a network is kept with its client id and sent
// again; a send that reached the server but whose answer was lost is not doubled; a refusal is not retried; messages keep the order they were written in.
const M = '/api/v1/msg';
const opened = [];
after(async () => { for (const a of opened) await a.close(); });
const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const netError = () => Object.assign(new Error('Failed to fetch'), { status: 0 });

async function setup() {
  const api = await startApi();
  opened.push(api);
  await setupCompany(api);
  for (const [n, r] of [['pd1', ['PD']], ['pm1', ['PM']], ['se1', ['SE']]]) api.db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(n, `${n.toUpperCase()} Kumar`, JSON.stringify(r), `${n}@example.com`);
  const call = (user, roles, method, path, body, idem) => api.call(method, `${M}${path}`, { user, roles, company: '1', headers: { 'content-type': 'application/json', 'idempotency-key': idem ?? `t-${Math.random().toString(36).slice(2)}` }, body });
  const conv = (await call('pd1', 'PD', 'POST', '/conversations', { type: 'DIRECT', members: ['pm1'] })).json.data.id;
  // the browser's sender: POST with an idempotency key made from the client id
  const sender = (user, roles) => async (convId, body) => { const r = await call(user, roles, 'POST', `/conversations/${convId}/messages`, body, `msg-${body.clientId}`); if (r.status >= 300) throw Object.assign(new Error(r.json?.error?.message ?? 'refused'), { status: r.status }); return r.json.data; };
  return { api, call, conv, sender };
}

test('PACK-40 a send that fails for want of a network waits with its client id and goes once the connection returns; the order of writing is kept', async () => {
  const { api, conv, sender } = await setup();
  let online = false; let clock = 0;
  const real = sender('pd1', 'PD');
  const box = createOutbox({ user: 'pd1', storage: memory(), now: () => clock, send: (c, b) => (online ? real(c, b) : Promise.reject(netError())) });
  assert.equal(await box.enqueue(conv, { body: 'First, written offline' }), null);
  assert.equal(await box.enqueue(conv, { body: 'Second, written offline' }), null);
  const waiting = box.pending(conv);
  assert.deepEqual(waiting.map((i) => [i.state, i.attempts, i.nextAt]), [['WAITING', 1, BACKOFF_MS[0]], ['WAITING', 1, BACKOFF_MS[0]]]);
  await box.flush(); // not due yet: nothing is tried
  assert.equal(box.pending(conv)[0].attempts, 1);
  clock = BACKOFF_MS[0]; await box.flush(); // due, still offline: the back-off grows
  assert.deepEqual(box.pending(conv).map((i) => i.nextAt), [BACKOFF_MS[0] + BACKOFF_MS[1], BACKOFF_MS[0] + BACKOFF_MS[1]]);
  online = true;
  await box.flush({ force: true }); // the reconnect sends everything at once
  assert.equal(box.pending(conv).length, 0);
  const rows = api.db.prepare('SELECT body, client_id FROM msg_messages WHERE conversation_id = ? ORDER BY id').all(conv);
  assert.deepEqual(rows.map((r) => r.body), ['First, written offline', 'Second, written offline']);
  assert.deepEqual(rows.map((r) => r.client_id), waiting.map((i) => i.clientId), 'the client ids made when the messages were written');
});

test('PACK-40 a send whose answer was lost is sent again and not doubled (same client id); a refusal is kept with why and not retried', async () => {
  const { api, conv, sender } = await setup();
  const real = sender('pd1', 'PD');
  let loseAnswer = true;
  const box = createOutbox({ user: 'pd1', storage: memory(), send: async (c, b) => { const out = await real(c, b); if (loseAnswer) { loseAnswer = false; throw netError(); } return out; } });
  assert.equal(await box.enqueue(conv, { body: 'Concrete arrives at 6' }), null, 'the server has it, the browser does not know');
  const out = await box.flush({ force: true });
  void out;
  assert.equal(box.pending(conv).length, 0);
  assert.equal(api.db.prepare("SELECT COUNT(*) AS n FROM msg_messages WHERE conversation_id = ? AND body = 'Concrete arrives at 6'").get(conv).n, 1, 'one message, not two');
  // the same client id under a different idempotency key (another tab after a reload) is still one message: the server's own rule
  const item = api.db.prepare("SELECT client_id FROM msg_messages WHERE body = 'Concrete arrives at 6'").get();
  const again = await api.call('POST', `${M}/conversations/${conv}/messages`, { user: 'pd1', roles: 'PD', company: '1', headers: { 'content-type': 'application/json', 'idempotency-key': 'another-tab-0001' }, body: { body: 'Concrete arrives at 6', clientId: item.client_id } });
  assert.equal(again.status, 201);
  assert.equal(again.json.data.replayed, true);
  assert.equal(api.db.prepare("SELECT COUNT(*) AS n FROM msg_messages WHERE body = 'Concrete arrives at 6'").get().n, 1);
  // a stranger's send is refused by the server (404, not a member): kept as REFUSED with the reason, not retried
  const stranger = createOutbox({ user: 'se1', storage: memory(), send: sender('se1', 'SE') });
  assert.equal(await stranger.enqueue(conv, { body: 'let me in' }), null);
  const [refused] = stranger.pending(conv);
  assert.equal(refused.state, 'REFUSED');
  assert.match(refused.error, /conversation/i);
  await stranger.flush({ force: true });
  assert.equal(stranger.pending(conv)[0].attempts, 1, 'a refusal is not sent again by itself');
  assert.equal(api.db.prepare("SELECT COUNT(*) AS n FROM msg_messages WHERE body = 'let me in'").get().n, 0);
});

test('PACK-40 the server orders messages by its own sequence, and a reader who hides read receipts is not shown as having read', async () => {
  const { api, call, conv } = await setup();
  for (const [i, who] of [[1, 'pd1'], [2, 'pm1'], [3, 'pd1']]) await call(who, who === 'pd1' ? 'PD' : 'PM', 'POST', `/conversations/${conv}/messages`, { body: `m${i}`, clientId: `order-test-${i}xxx` });
  const list = (await call('pd1', 'PD', 'GET', `/conversations/${conv}/messages`)).json.data.rows;
  assert.deepEqual(list.map((m) => m.body), ['m1', 'm2', 'm3']);
  assert.ok(list.every((m, i) => i === 0 || m.id > list[i - 1].id), 'ids rise: the server sequence');
  await call('pm1', 'PM', 'PUT', '/me/settings', { shareReadReceipts: false });
  await call('pm1', 'PM', 'POST', `/conversations/${conv}/read`, {});
  const receipts = (await call('pd1', 'PD', 'GET', `/messages/${list[2].id}/receipts`)).json.data;
  const pm = (receipts.rows ?? receipts.recipients ?? []).find((r) => (r.username ?? r.user) === 'pm1');
  assert.ok(pm, JSON.stringify(receipts));
  assert.ok(!pm.readAt, 'the read time is hidden by the reader\'s setting');
  void api;
});

test('reconnect clears the memory fallback after browser storage recovers', async () => {
  const storage = memory();
  const persist = storage.setItem;
  storage.setItem = () => { throw new Error('Storage full'); };
  let online = false;
  const delivered = [];
  const box = createOutbox({ user: 'pm1', storage, send: async (_conv, body) => {
    if (!online) throw netError();
    delivered.push(body.clientId);
  } });
  await box.enqueue(1, { body: 'Queued offline' });
  const [queued] = box.pending(1);
  assert.equal(queued.state, 'WAITING');
  storage.setItem = persist;
  online = true;
  await box.flush({ force: true });
  assert.deepEqual(box.pending(1), []);
  await box.flush({ force: true });
  assert.deepEqual(delivered, [queued.clientId]);
});
