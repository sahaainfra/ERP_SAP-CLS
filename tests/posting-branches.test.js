import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { ready as qaReady, as, fill, key, U as QU } from './qa-helpers.js';
import { publishEvent } from '../src/server/platform/events/index.js';
import { postingOf } from '../src/server/modules/fin/index.js';
import { EVENTS, definePostingEvent } from '../src/server/modules/fin/posting.js';

// PACK-47: the branches of the posting engine (23.02) the module test does not reach: every refusal of `prepare`, every condition
// operator, the checks of a rule, the failed-posting queue and the replay's validation. Rules are passed as drafts (ruleOverride), so no
// approval chain is needed to try them.
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const U = { ...QU, acc: as('ACCMGR', 'acc1'), cfo: as('CFO', 'cfo1'), se: as('SE', 'se9') };
const F = '/api/v1/fin';

async function world() {
  const r = await qaReady(opened, { users: Object.values(U) }); const d = r.d;
  const call = (who, method, path, body, k = key()) => r.api.call(method, `${F}${path}`, { ...who, headers: k, body });
  assert.equal((await call(U.acc, 'GET', '/journals/options')).status, 200); // makes the company's chart
  d.prepare("INSERT INTO core_company_settings (company_id, legal_name, gstins_json) VALUES (1, 'Main Infra Pvt Ltd', ?) ON CONFLICT(company_id) DO UPDATE SET gstins_json = excluded.gstins_json").run(JSON.stringify([{ gstin: '36AAACM1234F1Z5', stateCode: '36' }]));
  const store = fill(d, 'inv_stores', { company_id: 1, code: 'ST-PB1', name: 'Site store', store_type: 'SITE_STORE', org_project_id: r.A, org_site_id: r.site, requested_by: 'test', store_status: 'ACTIVE' });
  const pe = postingOf(d);
  const rule = (lines, o = {}) => ({ id: null, rule_code: 'T', action: o.action ?? 'POST', reverses_event: o.reverses ?? null, condition_json: JSON.stringify(o.conditions ?? []), lines_json: JSON.stringify(lines), narration_template: o.narration ?? '', voucher_type: 'JV' });
  const two = (amount = 'totalValue', extra = {}) => [{ side: 'DR', account: '130001', amount, dims: { projectId: 'storeProjectId', siteId: 'storeSiteId', nonsense: 'x' }, narration: 'Stock {docNo}' }, { side: 'CR', account: '240002', amount, ...extra }];
  const clean = () => [{ side: 'DR', account: '130001', amount: 'totalValue', dims: { projectId: 'storeProjectId', siteId: 'storeSiteId' } }, { side: 'CR', account: '240002', amount: 'totalValue' }];
  const grn = (o = {}) => ({ type: 'inv.grn.posted', eventId: `ev-${Math.random()}`, companyId: 1, data: { grnId: 77, docNo: 'GRN/77', receivedOn: '2026-06-10', storeId: store, totalValue: 1_000_00, ...o } });
  return { ...r, call, pe, rule, two, clean, grn, store };
}

test('PACK-47 prepare: an unknown event, no date, no document, no rule (with and without rules of the event) are refused with their code', async () => {
  const w = await world(); const P = (e, o) => w.pe.prepare(1, e, o);
  assert.equal(P({ type: 'nope.event', data: {} }).code, 'EVENT_UNKNOWN');
  assert.equal(P(w.grn({ receivedOn: null })).code, 'NO_DATE');
  assert.equal(P(w.grn({ grnId: null })).code, 'NO_DOCUMENT');
  const noneFit = P(w.grn(), { ruleOverride: w.rule(w.two(), { conditions: [{ field: 'docNo', op: 'eq', value: 'OTHER' }] }) });
  assert.equal(noneFit.code, 'NO_RULE'); assert.match(noneFit.message, /1 rule of the event, none whose conditions match/);
  w.d.prepare("UPDATE fin_posting_rules SET status = 'CANCELLED' WHERE event_type = 'inv.grn.posted'").run();
  const none = P(w.grn());
  assert.equal(none.code, 'NO_RULE'); assert.doesNotMatch(none.message, /none whose/);
});

test('PACK-47 prepare: every condition operator, a dotted field, and an unknown operator never matches', async () => {
  const w = await world();
  const fits = (cond, data = {}) => w.pe.prepare(1, w.grn({ challanNo: 'CH-1', nested: { k: 'v' }, ...data }), { ruleOverride: w.rule(w.two(), { conditions: [cond] }) }).ok;
  assert.ok(fits({ field: 'docNo', op: 'eq', value: 'GRN/77' })); assert.ok(!fits({ field: 'docNo', op: 'ne', value: 'GRN/77' }));
  assert.ok(fits({ field: 'docNo', op: 'in', value: 'GRN/1, GRN/77' })); assert.ok(fits({ field: 'docNo', op: 'in', value: ['GRN/77'] })); assert.ok(!fits({ field: 'docNo', op: 'in', value: 'X' }));
  assert.ok(fits({ field: 'totalValue', op: 'gt', value: 999 })); assert.ok(fits({ field: 'totalValue', op: 'gte', value: 1000 })); assert.ok(!fits({ field: 'totalValue', op: 'lt', value: 1000 })); assert.ok(fits({ field: 'totalValue', op: 'lte', value: 1000 }));
  assert.ok(fits({ field: 'invoiceNo', op: 'empty' })); assert.ok(fits({ field: 'challanNo', op: 'notempty' })); assert.ok(!fits({ field: 'challanNo', op: 'empty' }));
  assert.ok(fits({ field: 'nested.k', op: 'eq', value: 'v' })); assert.ok(!fits({ field: 'nested.k.deeper', op: 'eq', value: 'v' }));
  assert.ok(!fits({ field: 'docNo', op: 'like', value: 'GRN' }), 'an unknown operator');
});

test('PACK-47 prepare: missing account, a bad or negative amount, nil lines, an unbalanced rule, a closed period, and a good draft with its dimensions', async () => {
  const w = await world(); const P = (lines, e = w.grn(), o = {}) => w.pe.prepare(1, e, { ruleOverride: w.rule(lines, o) });
  assert.equal(P([{ side: 'DR', account: '999999', amount: 'totalValue' }, { side: 'CR', account: '240002', amount: 'totalValue' }]).code, 'MISSING_ACCOUNT');
  const bad = P(w.two('totalValue * nope')); assert.equal(bad.code, 'AMOUNT'); assert.match(bad.message, /cannot be worked out/);
  assert.match(P(w.two('0 - totalValue')).message, /negative/);
  assert.equal(P(w.two('totalValue * 0')).code, 'NO_LINES');
  assert.equal(P([{ side: 'DR', account: '130001', amount: 'totalValue' }, { side: 'CR', account: '240002', amount: 'totalValue' }]).code, 'DIMENSION', 'inventory needs its project');
  const dims = { projectId: 'storeProjectId', siteId: 'storeSiteId' };
  assert.equal(P([{ side: 'DR', account: '130001', amount: 'totalValue', dims }, { side: 'CR', account: '240002', amount: 'totalValue / 2' }]).code, 'UNBALANCED');
  const good = P(w.two(), w.grn(), { narration: 'Receipt {docNo} {missing}' });
  assert.equal(good.ok, true, JSON.stringify(good)); assert.equal(good.total, 1_000_00);
  assert.equal(good.journal.narration, 'Receipt GRN/77 '); assert.equal(good.journal.lines[0].projectId, w.A); assert.equal(good.journal.lines[0].narration, 'Stock GRN/77');
  assert.equal(good.journal.lines[0].nonsense, undefined, 'only the dimensions of a journal line are kept');
  assert.equal(P(w.two(), w.grn(), {}).journal.narration.startsWith('Goods receipt posted'), true, 'no narration: the event label and reference');
  assert.equal(w.pe.prepare(1, w.grn(), { ruleOverride: w.rule([{ side: 'DR', account: '130001', amount: 'totalValue' }, { side: 'CR', account: '240002', amount: 'totalValue / 2' }]), check: false }).ok, true, 'without the check (a rule test) an unbalanced draft is shown');
  // a store that is not there: the enrichment gives nothing, so the inventory line has no project
  assert.equal(P(w.two(), w.grn({ storeId: 999999 })).code, 'DIMENSION');
});

test('PACK-47 prepare: a REVERSE rule needs a posted journal of the event it reverses; the state of supply must be known for a rule that uses it', async () => {
  const w = await world();
  const rev = w.rule([], { action: 'REVERSE', reverses: 'inv.grn.posted', narration: 'Back {docNo}' });
  assert.equal(w.pe.prepare(1, w.grn(), { ruleOverride: rev }).code, 'NOTHING_TO_REVERSE');
  const e = w.grn({ grnId: 501 }); publishEvent(w.d, { type: e.type, entity: 'inv_grns', entityId: 501, actorId: 't', companyId: 1, data: e.data }); await w.drain();
  const log = w.d.prepare("SELECT * FROM fin_posting_log WHERE doc_id = '501'").get(); assert.equal(log.log_status, 'POSTED', log.error ?? '');
  const p = w.pe.prepare(1, w.grn({ grnId: 501 }), { ruleOverride: rev });
  assert.equal(p.ok, true); assert.equal(p.reverse, log.journal_id); assert.equal(p.narration, 'Back GRN/77');
  assert.equal(w.pe.prepare(1, w.grn({ grnId: 501 }), { ruleOverride: w.rule([], { action: 'REVERSE', reverses: 'inv.grn.posted' }) }).narration, 'Reversal of GRN/77');
  // a vendor invoice without the party's GSTIN, a rule that splits by interState
  const inv = { type: 'ap.invoice.matched', eventId: 'x', companyId: 1, data: { invoiceId: 9, invoiceNo: 'DC/9', invoiceDate: '2026-06-20', taxable: 1000, tax: 180, total: 1180, vendorGstin: null } };
  const split = w.rule([{ side: 'DR', account: '240002', amount: 'taxable' }, { side: 'DR', account: '170003', amount: 'tax * interState' }, { side: 'DR', account: '170001', amount: 'tax * (1 - interState)' }, { side: 'CR', account: '220001', amount: 'total' }]);
  assert.equal(w.pe.prepare(1, inv, { ruleOverride: split }).code, 'SUPPLY_UNKNOWN');
  assert.equal(w.pe.prepare(1, { ...inv, data: { ...inv.data, tax: 0, total: 1000 } }, { ruleOverride: w.rule([{ side: 'DR', account: '240002', amount: 'taxable' }, { side: 'CR', account: '220001', amount: 'total' }]) }).ok, true, 'no tax: the state does not matter');
  assert.equal(w.pe.handle({ type: 'inv.grn.posted', companyId: 0, data: {} }), null, 'no company: nothing');
  assert.equal(w.pe.handle({ type: 'nope', companyId: 1, data: {} }), null, 'an event the engine does not post: nothing');
});

test('PACK-47 a rule is checked before it is tried or proposed: event, operators, sides, accounts, lists, dimensions, the reversed event and a back-dated start', async () => {
  const w = await world(); const t = (body) => w.call(U.acc, 'POST', '/posting-rules/test', body);
  const fields = async (body) => (await t(body)).json.error?.details?.map((x) => x.field) ?? [];
  const f1 = await fields({ eventType: 'inv.grn.posted', data: w.grn().data, rule: { conditions: [{ field: 'docNo', op: 'eq', value: 'x' }], lines: [{ side: 'DR', account: '999999', amount: 'totalValue', dims: { colour: 'red' }, each: 'items' }] } });
  for (const f of ['lines', 'lines.0.each', 'lines.0.account', 'lines.0.dims']) assert.ok(f1.includes(f), `${f} in ${f1}`);
  assert.ok((await fields({ eventType: 'inv.grn.posted', data: w.grn().data, rule: { action: 'REVERSE', reversesEvent: 'nope' } })).includes('reversesEvent'));
  assert.equal((await t({ eventType: 'nope.event', data: {}, rule: { lines: [] } })).status >= 400, true);
  const ok = await t({ eventType: 'inv.grn.posted', data: w.grn().data, rule: { lines: w.clean() } });
  assert.equal(ok.status, 200); assert.equal(ok.json.data.ok, true, JSON.stringify(ok.json));
  const propose = (b) => w.call(U.acc, 'POST', '/posting-rules', { eventType: 'inv.grn.posted', name: 'GRN at cost', reason: 'Test of a rule change', lines: w.clean(), ...b });
  const past = await propose({ effectiveFrom: '2020-04-01' });
  assert.equal(past.status, 400); assert.ok(past.json.error.details.some((x) => x.field === 'effectiveFrom'));
  const first = await propose({ effectiveFrom: '2030-04-01', ruleCode: 'PB-1' }); assert.equal(first.status, 201, JSON.stringify(first.json));
  assert.equal((await propose({ effectiveFrom: '2030-04-01', ruleCode: 'PB-1' })).status, 409, 'a second waiting change of the same rule');
  const id = first.json.data.id;
  assert.equal((await w.call(U.acc, 'PATCH', `/posting-rules/${id}`, { version: 99, name: 'GRN at cost again' })).status, 409, 'a stale version');
  const up = await w.call(U.acc, 'PATCH', `/posting-rules/${id}`, { version: first.json.data.rowVersion, lines: [{ side: 'DR', account: '130001', amount: 'totalValue' }] });
  assert.equal(up.status, 400, 'the change is checked too');
  assert.equal((await w.call(U.se, 'POST', '/posting-rules', { eventType: 'inv.grn.posted', name: 'x', reason: 'Not allowed here', effectiveFrom: '2030-04-01', lines: [] })).status, 403);
});

test('PACK-47 the failed-posting queue and the replay: only a failed posting is re-posted or resolved; a resolution names a real journal; a replay needs a known event and an ordered range', async () => {
  const w = await world();
  w.d.prepare("UPDATE fin_posting_rules SET status = 'CANCELLED' WHERE event_type = 'inv.grn.posted'").run();
  const e = w.grn({ grnId: 601 }); publishEvent(w.d, { type: e.type, entity: 'inv_grns', entityId: 601, actorId: 't', companyId: 1, data: e.data }); await w.drain();
  const failed = w.d.prepare("SELECT * FROM fin_posting_log WHERE doc_id = '601'").get(); assert.equal(failed.log_status, 'FAILED'); assert.equal(failed.error_code, 'NO_RULE');
  const res = (b) => w.call(U.acc, 'POST', `/postings/${failed.id}/resolve`, b);
  assert.equal((await res({ outcome: 'RESOLVED', journalId: 999999, note: 'Posted by hand' })).status, 400, 'no such approved journal');
  assert.equal((await w.call(U.acc, 'POST', '/postings/999999/repost', {})).status, 404);
  assert.equal((await res({ outcome: 'IGNORED', note: 'Duplicate of a manual entry' })).status, 200);
  assert.equal((await w.call(U.acc, 'POST', `/postings/${failed.id}/repost`, {})).status, 409, 'an ignored posting is not failed any more');
  assert.equal((await res({ outcome: 'IGNORED', note: 'Again please' })).status, 409);
  const rp = (b) => w.call(U.acc, 'POST', '/replays', b);
  assert.equal((await rp({ eventTypes: ['nope.event'], from: '2026-06-01', to: '2026-06-30' })).status, 400);
  assert.equal((await rp({ eventTypes: ['inv.grn.posted'], from: '2026-06-30', to: '2026-06-01' })).status, 400);
  assert.equal(w.pe.dryRun(1, { eventTypes: ['inv.grn.posted'], from: '2026-06-01', to: '2026-06-30' }).wouldPost, 0, 'an ignored posting is not replayed');
  const rec = (await w.call(U.acc, 'GET', '/reconciliation')).json.data; assert.deepEqual(rec.failed, {}, 'nothing left failed'); assert.ok(Array.isArray(rec.rows));
});

test('PACK-47 a REVERSE rule in force reverses the posted journal once; a second cancellation finds it already reversed', async () => {
  const w = await world();
  const g = w.grn({ grnId: 701, docNo: 'GRN/701' }); publishEvent(w.d, { type: g.type, entity: 'inv_grns', entityId: 701, actorId: 't', companyId: 1, data: g.data }); await w.drain();
  const posted = w.d.prepare("SELECT * FROM fin_posting_log WHERE doc_id = '701' AND event_type = 'inv.grn.posted'").get(); assert.equal(posted.log_status, 'POSTED', posted.error ?? '');
  w.d.prepare("INSERT INTO fin_posting_rules (company_id, doc_no, rule_code, event_type, name, action, reverses_event, priority, condition_json, lines_json, narration_template, voucher_type, rule_version, effective_from, status, change_reason, requested_by, created_by, source_type) VALUES (1, 'PRL/T1', 'PB-REV', 'inv.adjustment.posted', 'Undo the receipt', 'REVERSE', 'inv.grn.posted', 1, '[]', '[]', 'Undo {docNo}', 'JV', 1, '2026-01-01', 'APPROVED', 'test', 't', 't', 'fin_posting_rules')").run();
  const adj = (eventId) => w.pe.handle({ type: 'inv.adjustment.posted', eventId, companyId: 1, data: { adjustmentId: 701, docNo: 'GRN/701', postedOn: '2026-06-15', value: 1_000_00 } });
  const first = adj('rev-1'); assert.equal(first.log_status, 'POSTED', first.error ?? ''); assert.ok(first.journal_id);
  assert.equal(w.d.prepare('SELECT reversed_by_id AS r FROM fin_journals WHERE id = ?').get(posted.journal_id).r, first.journal_id, 'the receipt journal is marked reversed by the new one');
  const second = adj('rev-2'); assert.equal(second.error_code, 'ALREADY_REVERSED');
  assert.equal(adj('rev-1').id, first.id, 'the same event again is the same log row');
});

test('PACK-47 the rule test by outbox event and by rule id; posting detail, summary, export and re-post of all failures; rule history, withdraw and cancel; a replay made and shown', async () => {
  const w = await world();
  const e = w.grn({ grnId: 801, docNo: 'GRN/801' }); const ev = publishEvent(w.d, { type: e.type, entity: 'inv_grns', entityId: 801, actorId: 't', companyId: 1, data: e.data }); await w.drain();
  const outboxId = w.d.prepare("SELECT id FROM core_outbox WHERE event_type = 'inv.grn.posted' ORDER BY id DESC").get().id;
  const t = (b) => w.call(U.acc, 'POST', '/posting-rules/test', b);
  const byOutbox = await t({ outboxId }); assert.equal(byOutbox.status, 200); assert.equal(byOutbox.json.data.ok, true, JSON.stringify(byOutbox.json));
  assert.equal((await t({ outboxId: 99999999 })).status, 404);
  const std = w.d.prepare("SELECT id FROM fin_posting_rules WHERE company_id IS NULL AND event_type = 'inv.grn.posted' AND status = 'APPROVED'").get().id;
  const byRule = await t({ ruleId: std, eventType: 'inv.grn.posted', data: w.grn({ grnId: 802 }).data }); assert.equal(byRule.json.data.ok, true, JSON.stringify(byRule.json));
  assert.equal((await t({ ruleId: 99999999, eventType: 'inv.grn.posted', data: {} })).status, 404);
  const nothing = await t({ eventType: 'inv.grn.posted', data: w.grn({ grnId: 803 }).data, rule: { action: 'REVERSE', reversesEvent: 'inv.grn.posted' } });
  assert.equal(nothing.json.data.ok, false); assert.equal(nothing.json.data.code, 'NOTHING_TO_REVERSE');
  const stdView = (await w.call(U.acc, 'GET', `/posting-rules/${std}`)).json.data; assert.equal(stdView.standard, true); assert.equal(stdView.can.edit, false);
  assert.equal((await w.call(U.acc, 'GET', '/posting-rules/99999999')).status, 404);
  // the posting views
  const log = w.d.prepare('SELECT id FROM fin_posting_log WHERE event_id = ?').get(ev.eventId).id;
  const detail = (await w.call(U.acc, 'GET', `/postings/${log}`)).json.data; assert.equal(detail.status, 'POSTED'); assert.ok(detail.journal?.voucher_no); assert.ok(detail.rule?.ruleCode);
  assert.equal((await w.call(U.acc, 'GET', '/postings/summary')).status, 200);
  const csv = await w.api.raw('GET', `${F}/postings/export`, U.acc); assert.equal(csv.status, 200); assert.match(String(csv.headers.get('content-type')), /csv/);
  w.d.prepare("UPDATE fin_posting_rules SET status = 'CANCELLED' WHERE event_type = 'inv.grn.posted'").run();
  for (const id of [811, 812]) { const x = w.grn({ grnId: id }); publishEvent(w.d, { type: x.type, entity: 'inv_grns', entityId: id, actorId: 't', companyId: 1, data: x.data }); } await w.drain();
  const all = await w.call(U.acc, 'POST', '/postings/repost-all', { errorCode: 'NO_RULE' }); assert.equal(all.status, 200, JSON.stringify(all.json));
  const failedDetail = (await w.call(U.acc, 'GET', `/postings/${w.d.prepare("SELECT id FROM fin_posting_log WHERE doc_id = '811'").get().id}`)).json.data; assert.equal(failedDetail.journal, null);
  // a draft rule: history, withdraw is only for a submitted one, cancel ends it
  const draft = (await w.call(U.acc, 'POST', '/posting-rules', { eventType: 'inv.grn.posted', name: 'GRN at cost', reason: 'Test of a rule change', effectiveFrom: '2030-04-01', lines: w.clean() })).json.data;
  assert.equal((await w.call(U.acc, 'GET', `/posting-rules/${draft.id}/history`)).status, 200);
  assert.ok((await w.call(U.acc, 'POST', `/posting-rules/${draft.id}/withdraw`, { reason: 'Not submitted yet' })).status >= 400);
  const cancelled = await w.call(U.acc, 'POST', `/posting-rules/${draft.id}/cancel`, { reason: 'No longer needed' }); assert.equal(cancelled.status, 200, JSON.stringify(cancelled.json)); assert.equal(cancelled.json.data.status, 'CANCELLED');
  // a replay: made with its dry run, listed and shown
  const legacy = { ...w.grn({ grnId: 821 }) }; w.d.prepare("INSERT INTO core_outbox (event_type, aggregate_id, payload) VALUES ('inv.grn.posted', '821', ?)").run(JSON.stringify({ companyId: 1, data: legacy.data }));
  const run = await w.call(U.acc, 'POST', '/replays', { eventTypes: ['inv.grn.posted', 'nope.event'], from: '2026-06-01', to: '2026-06-30' }); assert.equal(run.status, 201, JSON.stringify(run.json));
  assert.ok(run.json.data.dryRun.events >= 1);
  assert.equal((await w.call(U.acc, 'GET', '/replays')).json.data.rows.length >= 1, true);
  const shown = (await w.call(U.acc, 'GET', `/replays/${run.json.data.id}`)).json.data; assert.ok(Array.isArray(shown.dryRun.items));
  assert.equal((await w.call(U.acc, 'GET', `/replays/${run.json.data.id}/history`)).status, 200);
  // the events changed after the dry run: submitting is refused until it is run again
  const y = w.grn({ grnId: 831 }); publishEvent(w.d, { type: y.type, entity: 'inv_grns', entityId: 831, actorId: 't', companyId: 1, data: y.data }); await w.drain();
  assert.equal((await w.call(U.acc, 'POST', `/replays/${run.json.data.id}/submit`, {})).status, 409);
});

test('PACK-47 an event registered by another module: its own document id and enrichment, a line per item of a list, and a register call made twice', () => {
  definePostingEvent('pack47.test.run', { label: 'Test run', docType: 'pay_runs', idField: 'runId', refField: 'runNo', date: (d) => d.on, amounts: ['net'], itemAmounts: { costs: ['cost'] }, docId: (d) => d.runId ? `RUN-${d.runId}` : null, enrich: (_db, _c, d) => { if (d.boom) throw new Error('no master'); return { site: 'S1' }; } });
  definePostingEvent('pack47.test.run', { label: 'replaced?' });
  assert.equal(EVENTS['pack47.test.run'].label, 'Test run', 'a second registration changes nothing');
  return (async () => {
    const w = await world();
    const rule = w.rule([{ side: 'DR', account: '510001', amount: 'cost', each: 'costs', dims: { projectId: 'projectId', siteId: 'siteId' } }, { side: 'CR', account: '240002', amount: 'net' }, { side: 'CR', account: '240002', amount: 'cost', each: 'missing' }], { narration: 'Run {runNo} at {site}' });
    const e = (data) => ({ type: 'pack47.test.run', eventId: 'r', companyId: 1, data: { runId: 5, runNo: 'R/5', on: '2026-06-30', net: '300', ...data } });
    const p = w.pe.prepare(1, e({ costs: [{ cost: '100', projectId: w.A, siteId: w.site }, { cost: '200', projectId: w.A, siteId: w.site }, { cost: '0', projectId: w.A }] }), { ruleOverride: rule, check: false });
    assert.equal(p.ok, true, JSON.stringify(p)); assert.equal(p.docId, 'RUN-5'); assert.equal(p.journal.narration, 'Run R/5 at S1');
    assert.deepEqual(p.journal.lines.filter((l) => l.debit).map((l) => l.debit), ['100.00', '200.00'], 'a line per item, nil items left out');
    assert.equal(w.pe.prepare(1, e({ costs: 'not a list', boom: true }), { ruleOverride: rule, check: false }).code, 'NO_LINES', 'a list that is not a list repeats nothing; a failed enrichment leaves its fields empty');
    assert.equal(w.pe.prepare(1, e({ runId: null }), { ruleOverride: rule }).code, 'NO_DOCUMENT');
  })();
});

test('PACK-47 enrichment of a subcontractor bill and a client invoice; the company\'s own state from a GSTIN without a state code; a company rule replaces the standard one of the same code', async () => {
  const w = await world();
  w.d.prepare("UPDATE core_company_settings SET gstins_json = ? WHERE company_id = 1").run(JSON.stringify([{ gstin: '36AAACM1234F1Z5' }]));
  const sub = Number(w.d.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, constitution, partner_status, steward_role, created_by) VALUES (1, 'S1', 'Kaveri Builders', 'PARTNERSHIP', 'ACTIVE', 'PROCMGR', 't')").run().lastInsertRowid);
  w.d.prepare("INSERT INTO mdm_partner_gstins (company_id, partner_id, gstin, state_code, gstin_status, created_by) VALUES (1, ?, '29AABCK1234E1Z2', '29', 'ACTIVE', 't')").run(sub);
  const bill = { type: 'bill.sub.approved', eventId: 'b', companyId: 1, data: { billId: 3, billNo: 'SB/3', periodTo: '2026-06-30', subcontractorId: sub, gross: 1000, gst: 180, net: 1180 } };
  const split = w.rule([{ side: 'DR', account: '510001', amount: 'gross' }, { side: 'DR', account: '170003', amount: 'gst * interState' }, { side: 'DR', account: '170001', amount: 'gst * (1 - interState)' }, { side: 'CR', account: '220001', amount: 'net' }]);
  const p = w.pe.prepare(1, bill, { ruleOverride: split, check: false }); assert.equal(p.ok, true, JSON.stringify(p));
  assert.ok(p.journal.lines.some((l) => l.accountId === w.d.prepare("SELECT id FROM fin_accounts WHERE company_id = 1 AND code = '170003'").get().id), 'Karnataka to Telangana: IGST');
  const noSub = w.pe.prepare(1, { ...bill, data: { ...bill.data, subcontractorId: null } }, { ruleOverride: split }); assert.equal(noSub.code, 'SUPPLY_UNKNOWN');
  const inv = { type: 'bill.invoice.issued', eventId: 'i', companyId: 1, data: { invoiceId: 4, invoiceNo: 'TI/4', invoiceDate: '2026-06-30', contractId: 99999, taxable: 1000, total: 1000 } };
  const cl = w.pe.prepare(1, inv, { ruleOverride: w.rule([{ side: 'DR', account: '240002', amount: 'total' }, { side: 'CR', account: '240002', amount: 'taxable' }], { conditions: [{ field: 'clientId', op: 'empty' }] }), check: false });
  assert.equal(cl.ok, true, 'a contract that is not there gives no client');
  // the company's own version of a standard rule code is the one in force
  const std = w.d.prepare("SELECT * FROM fin_posting_rules WHERE company_id IS NULL AND event_type = 'inv.grn.posted' AND status = 'APPROVED'").get();
  w.d.prepare("INSERT INTO fin_posting_rules (company_id, doc_no, rule_code, event_type, name, action, priority, condition_json, lines_json, narration_template, voucher_type, rule_version, effective_from, status, change_reason, requested_by, created_by, source_type) VALUES (1, 'PRL/OWN', ?, 'inv.grn.posted', 'Own', 'POST', 1, '[]', ?, 'Own {docNo}', 'JV', 9, '2026-01-01', 'APPROVED', 't', 't', 't', 'fin_posting_rules')").run(std.rule_code, JSON.stringify(w.clean()));
  assert.equal(w.pe.prepare(1, w.grn()).journal.narration, 'Own GRN/77');
  w.d.prepare('DELETE FROM core_company_settings WHERE company_id = 1').run();
  assert.equal(w.pe.prepare(1, { ...bill, data: { ...bill.data, gst: 180 } }, { ruleOverride: split }).code, 'SUPPLY_UNKNOWN', 'no own GSTIN at all');
});

test('PACK-47 a proposal with the defaults (no code, priority or voucher type), a reversal rule, an update that changes nothing, re-post of every failure, and the reconciliation', async () => {
  const w = await world();
  const a = await w.call(U.acc, 'POST', '/posting-rules', { eventType: 'inv.grn.posted', name: 'Default code', reason: 'Defaults are used', effectiveFrom: '2030-04-01', lines: w.clean() });
  assert.equal(a.status, 201, JSON.stringify(a.json)); assert.match(a.json.data.ruleCode, /^R-/); assert.equal(a.json.data.priority, 100); assert.equal(a.json.data.voucherType, 'JV');
  const same = await w.call(U.acc, 'PATCH', `/posting-rules/${a.json.data.id}`, { version: a.json.data.rowVersion }); assert.equal(same.status, 200, JSON.stringify(same.json)); assert.equal(same.json.data.name, 'Default code');
  const rev = await w.call(U.acc, 'POST', '/posting-rules', { eventType: 'inv.adjustment.posted', action: 'REVERSE', reversesEvent: 'inv.grn.posted', name: 'Undo', reason: 'Reversal rule', effectiveFrom: '2030-04-01' });
  assert.equal(rev.status, 201, JSON.stringify(rev.json)); assert.equal(rev.json.data.action, 'REVERSE');
  w.d.prepare("UPDATE fin_posting_rules SET status = 'CANCELLED' WHERE event_type = 'inv.grn.posted' AND company_id IS NULL").run();
  const x = w.grn({ grnId: 901 }); publishEvent(w.d, { type: x.type, entity: 'inv_grns', entityId: 901, actorId: 't', companyId: 1, data: x.data }); await w.drain();
  const all = await w.call(U.acc, 'POST', '/postings/repost-all', {}); assert.equal(all.status, 200, JSON.stringify(all.json));
  assert.throws(() => w.pe.rules.list({ companyId: 1, user: 'se9', roles: ['SE'] }, {}), /permission fin.posting_rule.view/);
  const rec = (await w.call(U.acc, 'GET', '/reconciliation?asOf=2026-06-30')).json.data; assert.ok(rec.rows.some((r) => r.code === 'AP'));
});

test('PACK-47 submitting a draft checks it again; a cancelled rule is not changed; the consumer ignores an event with no company; a replay leaves out events outside its dates', async () => {
  const w = await world();
  const mk = async (name) => (await w.call(U.acc, 'POST', '/posting-rules', { eventType: 'inv.grn.posted', name, reason: 'Checked at submit', effectiveFrom: '2030-04-01', lines: w.clean() })).json.data;
  const good = await mk('Good draft'); assert.equal((await w.call(U.acc, 'POST', `/posting-rules/${good.id}/submit`, {})).status, 202);
  const broken = await mk('Broken draft');
  w.d.prepare("UPDATE fin_posting_rules SET lines_json = ? WHERE id = ?").run(JSON.stringify([{ side: 'XX', account: '999999', amount: 'totalValue' }]), broken.id);
  const sub = await w.call(U.acc, 'POST', `/posting-rules/${broken.id}/submit`, {});
  assert.equal(sub.status, 400); for (const f of ['lines', 'lines.0.side', 'lines.0.account']) assert.ok(sub.json.error.details.some((d) => d.field === f), f);
  await w.call(U.acc, 'POST', `/posting-rules/${broken.id}/cancel`, { reason: 'Broken on purpose' });
  assert.equal((await w.call(U.acc, 'PATCH', `/posting-rules/${broken.id}`, { version: 99 })).status, 409);
  assert.equal(w.pe.onEvent(null), null); assert.equal(w.pe.onEvent({ type: 'inv.grn.posted' }), null);
  const late = w.grn({ grnId: 951, receivedOn: '2026-09-15' }); publishEvent(w.d, { type: late.type, entity: 'inv_grns', entityId: 951, actorId: 't', companyId: 1, data: late.data });
  w.d.prepare("DELETE FROM fin_posting_log WHERE doc_id = '951'").run();
  const dry = w.pe.dryRun(1, { eventTypes: ['inv.grn.posted'], from: '2026-06-01', to: '2026-06-30' });
  assert.ok(!dry.items.some((i) => i.ref === late.data.docNo && i.date === '2026-09-15'), 'outside the dates');
});
