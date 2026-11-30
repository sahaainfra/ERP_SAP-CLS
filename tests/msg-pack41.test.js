import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import '../src/server/modules/registry.js';
import { objectTypes } from '../src/server/platform/objects/index.js';
import { setupCompany, startApi } from './helpers.js';

// PACK-41 (ff.msg.pack41): ERP link cards in chat and an approval decided from a card through the workflow engine.
const M = '/api/v1/msg';
const E = '/api/v1/eng';
const opened = [];
after(async () => { for (const a of opened) await a.close(); });
const key = () => ({ 'content-type': 'application/json', 'idempotency-key': `p41-${Math.random().toString(36).slice(2)}` });
const as = (roles, user, company = '1') => ({ roles, user, company });
const pd = as('PD', 'pd1'); const pm = as('PM', 'pm1'); const se = as('SE', 'se1'); const other = as('PM', 'pm9', '2');

async function setup({ flag = true } = {}) {
  const api = await startApi();
  opened.push(api);
  await setupCompany(api);
  for (const [n, r, c] of [['pd1', ['PD'], 1], ['pm1', ['PM'], 1], ['se1', ['SE'], 1], ['pm9', ['PM'], 2], ['sys1', ['SYSADM'], 1], ['aud1', ['AUD'], 1]]) api.db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, n, `${n.toUpperCase()} Kumar`, JSON.stringify(r), `${n}@example.com`);
  if (flag) api.db.prepare("INSERT INTO core_feature_flags (key, description, default_enabled, enabled, company_id, created_by, source_type) VALUES ('ff.msg.pack41', 'test', 0, 1, 1, 't', 'test')").run();
  const call = (who, method, path, body) => api.call(method, path, { ...who, headers: key(), body });
  // a sample document in approval: the first step is the project manager's
  const d = (await call(pd, 'POST', `${E}/sample-docs`, { title: 'Shuttering plates', amount: '250000.00' })).json.data;
  const s = await call(pd, 'POST', `${E}/sample-docs/${d.id}/submit`, {});
  assert.equal(s.status, 201, JSON.stringify(s.json));
  const conv = (await call(pd, 'POST', `${M}/conversations`, { type: 'GROUP', title: 'Shuttering', members: ['pm1', 'se1'] })).json.data.id;
  const sent = await call(pd, 'POST', `${M}/conversations/${conv}/messages`, { body: 'Please approve the shuttering plates', recordLinks: [{ entity: 'sample_doc', id: String(d.id) }] });
  assert.equal(sent.status, 201, JSON.stringify(sent.json));
  return { api, call, d, wf: s.json.data.workflow, conv, msg: sent.json.data };
}
const cardsOf = async (call, who, conv) => (await call(who, 'GET', `${M}/conversations/${conv}/messages`)).json.data.rows.at(-1).links;

test('PACK-41 BOQ lines, drawings, NCRs and approvals are kinds of record a message can link; each preview follows the reader\'s own permission', async () => {
  for (const type of ['proj_boq_line', 'engg_drawing', 'qa_ncr', 'wf_instance', 'site_dpr', 'proc_purchase_order']) assert.ok(objectTypes.get(type), type);
  const { call, wf } = await setup();
  const sys = as('SYSADM', 'sys1'); const aud = as('AUD', 'aud1');
  // an approval is linked by someone who may view approvals; a member without that right sees a restricted card
  const c2 = (await call(sys, 'POST', `${M}/conversations`, { type: 'GROUP', title: 'Approvals', members: ['aud1', 'se1'] })).json.data.id;
  const sent = await call(sys, 'POST', `${M}/conversations/${c2}/messages`, { body: 'The approval', recordLinks: [{ entity: 'wf_instance', id: String(wf.id) }] });
  assert.equal(sent.status, 201, JSON.stringify(sent.json));
  assert.equal((await cardsOf(call, aud, c2))[0].restricted, false);
  assert.equal((await cardsOf(call, se, c2))[0].restricted, true, 'a site engineer may not open approvals');
  assert.equal((await call(se, 'POST', `${M}/conversations/${c2}/messages`, { body: 'x', recordLinks: [{ entity: 'wf_instance', id: String(wf.id) }] })).status, 422, 'nor link one');
  const types = new Set();
  for (const who of [sys, pm, pd, as('QCMGR', 'qc1'), as('PLNENG', 'pl1')]) for (const r of (await call(who, 'GET', `${M}/record-types`)).json.data.rows) types.add(r.type);
  for (const t of ['wf_instance', 'engg_drawing', 'qa_ncr', 'proj_boq_line']) assert.ok(types.has(t), `${t} is offered to the roles that may view it`);
});

test('PACK-41 the card carries Approve and Reject only for the person whose step it is; deciding goes through the engine and writes a line in the conversation', async () => {
  const { api, call, conv, msg, wf } = await setup();
  const forPm = await cardsOf(call, pm, conv);
  assert.ok(forPm.find((c) => c.entity === 'sample_doc').approval?.taskId, 'the project manager may decide the first step');
  for (const who of [pd, se]) assert.ok((await cardsOf(call, who, conv)).every((c) => !c.approval), `${who.user} has no step to decide`);
  // validation, a stranger, another company
  assert.equal((await call(pm, 'POST', `${M}/messages/${msg.id}/approval`, { entity: 'sample_doc', id: String(wf.docId), action: 'reject', comment: 'no' })).status, 400, 'a reason of at least 5 characters to reject');
  assert.equal((await call(se, 'POST', `${M}/messages/${msg.id}/approval`, { entity: 'sample_doc', id: String(wf.docId), action: 'approve' })).status, 422, 'not their step');
  assert.equal((await call(other, 'POST', `${M}/messages/${msg.id}/approval`, { entity: 'sample_doc', id: String(wf.docId), action: 'approve' })).status, 404, 'another company: not found');
  assert.equal((await call(pm, 'POST', `${M}/messages/${msg.id}/approval`, { entity: 'sample_doc', id: '99999', action: 'approve' })).status, 422, 'a record the message does not link');
  // the decision
  const k = key();
  const first = await api.call('POST', `${M}/messages/${msg.id}/approval`, { ...pm, headers: k, body: { entity: 'sample_doc', id: String(wf.docId), action: 'approve' } });
  assert.equal(first.status, 200, JSON.stringify(first.json));
  const replay = await api.call('POST', `${M}/messages/${msg.id}/approval`, { ...pm, headers: k, body: { entity: 'sample_doc', id: String(wf.docId), action: 'approve' } });
  assert.equal(replay.status, 200, 'the same key replays the answer');
  const inst = api.db.prepare('SELECT current_step, status FROM wf_instances WHERE id = ?').get(wf.id);
  assert.equal(inst.current_step, 'FINANCE', 'the engine moved the approval on, once');
  assert.equal(api.db.prepare("SELECT COUNT(*) AS n FROM wf_history WHERE instance_id = ? AND event = 'APPROVED' AND actor = 'pm1'").get(wf.id).n, 1);
  const lines = (await call(pd, 'GET', `${M}/conversations/${conv}/messages`)).json.data.rows.filter((m) => m.kind === 'SYSTEM');
  assert.match(lines.at(-1).body, /PM1 Kumar approved .* \(step MANAGER\) from this conversation/);
  assert.ok((await cardsOf(call, pm, conv)).every((c) => !c.approval), 'the step is decided: no buttons any more');
});

test('PACK-41 with the flag off the new kinds are not linkable and the card has no buttons', async () => {
  const { call, conv, msg, wf } = await setup({ flag: false });
  const forPm = await cardsOf(call, pm, conv);
  assert.equal(forPm[0].restricted, false, 'the sample document was linkable before');
  assert.ok(!(await call(pd, 'GET', `${M}/record-types`)).json.data.rows.some((r) => r.type === 'wf_instance'), 'the new kinds are not offered');
  assert.ok(forPm.every((c) => !c.approval));
  assert.equal((await call(pm, 'POST', `${M}/messages/${msg.id}/approval`, { entity: 'sample_doc', id: String(wf.docId), action: 'approve' })).status, 404);
});
