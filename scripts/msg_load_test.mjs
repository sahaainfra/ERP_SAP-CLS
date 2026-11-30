#!/usr/bin/env node
// PACK-40: load test of chat delivery on one host.
//   node scripts/msg_load_test.mjs [--users 500] [--rate 50] [--seconds 20] [--conversations 25] [--json out.json]
// Starts the application in this process on an in-memory database (dev-header identities, feature flag ff.eng.p0406 on), makes `users` people in `conversations` group
// conversations, connects one Socket.IO client per person (websocket) to the conversation room `conv:<id>`, and sends `rate` messages a second, spread over the
// conversations, for `seconds`. Delivery latency is measured from the moment the send is started to the moment each member's socket receives the event
// `msg.message.created` (the screen then fetches the message through the API). Reports p50, p95, p99, the events lost, and the send latency of the API.
// Target of PACK-40: 500 users, 50 messages/s, p95 delivery < 500 ms. The client and the server share this machine, so the result is an upper bound for one host.
import { io as connect } from 'socket.io-client';
import { writeFileSync } from 'node:fs';
import http from 'node:http';
import '../src/server/modules/registry.js';
import { setupCompany, startApi } from '../tests/helpers.js';

const arg = (name, def) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : def; };
const USERS = Number(arg('users', 500));
const RATE = Number(arg('rate', 50));
const SECONDS = Number(arg('seconds', 20));
const CONVS = Math.max(1, Math.min(Number(arg('conversations', 25)), USERS));
const OUT = arg('json', null);
const pct = (a, p) => (a.length ? a[Math.min(a.length - 1, Math.floor((p / 100) * a.length))] : null);

const api = await startApi();
await setupCompany(api);
// ff.eng.p0406 (the real-time layer) is on in the test environment by its seed
const names = Array.from({ length: USERS }, (_, i) => `load${String(i).padStart(4, '0')}`);
const ins = api.db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)');
for (const n of names) ins.run(n, `Load ${n}`, JSON.stringify(['SE']), `${n}@example.com`);
// every person sends from an address of their own on the loopback (phones on mobile data, as on site), as scripts/load_test.mjs does, so the per-address limits of the
// server (02.07) act as they would in production rather than on one generator's address
const agents = new Map();
const agentFor = (user) => { let a = agents.get(user); if (!a) { const n = agents.size + 1; a = new http.Agent({ keepAlive: true, localAddress: `127.${10 + Math.floor(n / 62500)}.${Math.floor(n / 250) % 250}.${(n % 250) + 1}`, maxSockets: 2 }); agents.set(user, a); } return a; };
const statuses = {};
const call = (user, method, path, body, idem) => new Promise((resolve) => {
  const text = body ? JSON.stringify(body) : undefined;
  const req = http.request(`${api.base}/api/v1/msg${path}`, { method, agent: agentFor(user), headers: { 'content-type': 'application/json', 'x-erp-user': user, 'x-erp-roles': 'SE', 'x-erp-company': '1', 'idempotency-key': idem ?? `ld-${Math.random().toString(36).slice(2)}`, ...(text ? { 'content-length': Buffer.byteLength(text) } : {}) } }, (res) => {
    const chunks = []; res.on('data', (c) => chunks.push(c));
    res.on('end', () => { let json = null; try { json = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { /* not JSON */ } resolve({ status: res.statusCode, json }); });
  });
  req.on('error', () => resolve({ status: 0, json: null }));
  if (text) req.write(text); req.end();
});
// conversations: people split evenly; the first person of each group makes it
const groups = Array.from({ length: CONVS }, () => []);
names.forEach((n, i) => groups[i % CONVS].push(n));
const convs = [];
for (const [g, members] of groups.entries()) {
  const r = await call(members[0], 'POST', '/conversations', { type: 'GROUP', title: `Load ${g}`, members: members.slice(1) });
  if (r.status >= 300) throw new Error(`conversation ${g}: ${r.status} ${JSON.stringify(r.json)}`);
  convs.push({ id: r.json.data.id, members });
}
// sockets
const sent = new Map(); // messageId -> started (ms)
const pendingByConv = new Map(); // convId -> list of { started } waiting for their id
const latencies = [];
let received = 0;
const sockets = [];
const t0 = Date.now();
for (const c of convs) {
  for (const user of c.members) {
    const s = await new Promise((resolve, reject) => {
      const x = connect(api.base, { transports: ['websocket'], forceNew: true, reconnection: false, extraHeaders: { 'x-erp-user': user, 'x-erp-roles': 'SE', 'x-erp-company': '1' } });
      x.on('connect', () => resolve(x)); x.on('connect_error', reject);
    });
    const ack = await new Promise((resolve) => s.emit('join', { room: `conv:${c.id}` }, resolve));
    if (!ack?.ok) throw new Error(`join conv:${c.id} as ${user}: ${JSON.stringify(ack)}`);
    s.on('event', (ev) => {
      if (ev.type !== 'msg.message.created') return;
      const started = sent.get(ev.data?.messageId);
      if (started != null) { latencies.push(Date.now() - started); received += 1; }
    });
    sockets.push(s);
  }
}
const connectMs = Date.now() - t0;
// the load: RATE sends a second, round-robin over the conversations, each from a member
const total = RATE * SECONDS;
const sendLat = [];
let failed = 0; let expected = 0;
const inflight = [];
const start = Date.now();
for (let i = 0; i < total; i += 1) {
  const due = start + (i * 1000) / RATE;
  const wait = due - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  const c = convs[i % convs.length];
  const from = c.members[i % c.members.length];
  const began = Date.now();
  inflight.push(call(from, 'POST', `/conversations/${c.id}/messages`, { body: `load ${i}`, clientId: `load-${i}-xxxxxx` }).then((r) => {
    sendLat.push(Date.now() - began);
    if (r.status !== 201) { failed += 1; statuses[r.status] = (statuses[r.status] ?? 0) + 1; return; }
    sent.set(r.json.data.id, began);
    expected += c.members.length;
  }));
  void pendingByConv;
}
await Promise.all(inflight);
const elapsed = (Date.now() - start) / 1000;
await new Promise((r) => setTimeout(r, 2000)); // late events
for (const s of sockets) s.disconnect();
await api.close();
latencies.sort((a, b) => a - b); sendLat.sort((a, b) => a - b);
const result = {
  users: USERS, conversations: CONVS, rateTarget: RATE, seconds: SECONDS, messages: total, failedSends: failed, achievedRate: Number((total / elapsed).toFixed(1)),
  socketsConnected: sockets.length, connectSeconds: Number((connectMs / 1000).toFixed(1)),
  deliveries: { expected, received, lost: expected - received, p50: pct(latencies, 50), p95: pct(latencies, 95), p99: pct(latencies, 99), max: latencies.at(-1) ?? null },
  sendApiMs: { p50: pct(sendLat, 50), p95: pct(sendLat, 95) }, failedStatuses: statuses,
  target: 'p95 delivery < 500 ms', pass: pct(latencies, 95) != null && pct(latencies, 95) < 500 && expected === received && failed === 0,
  node: process.version, cpus: (await import('node:os')).cpus().length,
};
console.log(JSON.stringify(result, null, 2));
if (OUT) writeFileSync(OUT, JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);
