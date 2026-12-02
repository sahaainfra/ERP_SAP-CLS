import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import '../src/server/modules/registry.js';
import { classifyText, isAadhaar, stripClassified, ungroundedNumbers, verhoeffValid } from '../src/server/modules/ai/classification.js';
import { extract, gstInvoiceFields } from '../src/server/modules/ai/docintel.js';
import { setupCompany, startApi } from './helpers.js';

// PACK-63 (ff.ai.pack63, ADR-817): AI governance on the 28.01 gateway.
// (1) per-company opt-in with the DPDP notice, outside models only when allowed, a company-wide monthly cap, restricted and personal data
// withheld from every model (also when typed by the person), every call in the AI log; (2) the evaluation of each feature checks that the
// figures of an answer come from the ERP data given; (3) the GST fields of an Indian tax invoice with the checks a reviewer makes.
const A = '/api/v1/ai';
const W = '/api/v1/workflow';
let seq = 0; const key = () => ({ 'content-type': 'application/json', 'idempotency-key': `p63-${Date.now().toString(36)}-${(seq += 1)}` });
const as = (roles, user, company = '1') => ({ roles, user, company });
const sys = as('SYSADM', 'p63-sys'); const dir = as('DIR', 'p63-dir'); const pm = as('PM', 'p63-pm'); const aud = as('AUD', 'p63-aud');
const opened = []; after(async () => { for (const a of opened) await a.close(); });

// a valid Aadhaar-form number made up for the test (Verhoeff check digit computed, not a real person's)
const AADHAAR = (() => { for (let i = 0; i < 10; i += 1) if (verhoeffValid(`23456789012${i}`)) return `23456789012${i}`; return null; })();
const spaced = `${AADHAAR.slice(0, 4)} ${AADHAAR.slice(4, 8)} ${AADHAAR.slice(8)}`;

test('classification: Aadhaar by its Verhoeff digit, PAN, IFSC, bank account, salary, phone and e-mail are withheld; amounts are not', () => {
  assert.equal(isAadhaar(AADHAAR), true); assert.equal(isAadhaar('100000000000'), false, 'starts with 1'); assert.equal(isAadhaar(`${AADHAAR.slice(0, 11)}${(Number(AADHAAR[11]) + 1) % 10}`), false, 'a wrong check digit');
  const c = classifyText(`Worker Aadhaar ${spaced}, PAN ABCPE1234F, IFSC SBIN0001234, account no 123456789012, salary Rs. 45,000 a month, phone 9876543210, ravi@example.com. Contract value 125000000000 paise; cement 4500 bags.`);
  for (const k of ['AADHAAR', 'PAN', 'IFSC', 'BANK_ACCOUNT', 'SALARY', 'PHONE', 'EMAIL']) assert.ok(c.found[k] >= 1, `${k} found: ${JSON.stringify(c.found)}`);
  assert.ok(!c.text.includes(AADHAAR.slice(0, 4) + ' ' + AADHAAR.slice(4, 8)) && !c.text.includes('ABCPE1234F') && !c.text.includes('45,000') && !c.text.includes('9876543210'));
  assert.ok(c.text.includes('125000000000') && c.text.includes('4500 bags'), 'a 12-digit amount and other figures stay');
  const dropped = { n: 0 };
  assert.deepEqual(stripClassified({ project: 'P1', cost: 5, workers: [{ name: 'A', grossPay: 1, net_pay: 2, uan: 'x', dob: '1990-01-01', bank_account: 'y' }], ctc: 9 }, dropped), { project: 'P1', cost: 5, workers: [{ name: 'A' }] });
  assert.equal(dropped.n, 6);
  assert.deepEqual(ungroundedNumbers('Cost 5,00,000 against 4500 bags; 3 items', '{"cost":500000,"bags":4500}'), [], 'grounded (commas and list numbers ignored)');
  assert.deepEqual(ungroundedNumbers('Cost 7,00,000', '{"cost":500000}'), ['700000'], 'an invented figure');
});

test('GST invoice fields: buyer GSTIN, place of supply, HSN, CGST/SGST/IGST, IRN, e-way bill and the checks', () => {
  // GSTINs with valid check digits (made up: Telangana supplier, Andhra Pradesh and Telangana buyers)
  const sup = '36AABCS1429B1ZV'; const apBuyer = '37AAACR5055K1Z6'; const tgBuyer = '36AAACR5055K1Z8';
  const inter = `TAX INVOICE\nSri Sai Steel Traders Pvt Ltd\nGSTIN: ${sup}\nInvoice No: SST/1123\nInvoice Date: 12-11-2026\nBill to: Rao Constructions Ltd GSTIN ${apBuyer}\nPlace of Supply: 37-Andhra Pradesh\nReverse charge: No\nHSN: 7214 TMT bars 10 MT\nTaxable value: 5,00,000.00\nIGST 18%: 90,000.00\nGrand total: 5,90,000.00\nIRN: ${'a'.repeat(64)}\nE-way bill no: 123456789012`;
  const f = gstInvoiceFields(inter);
  assert.equal(f.buyerGstin.value, apBuyer); assert.equal(f.placeOfSupply.value, '37'); assert.equal(f.hsnCodes.value, '7214'); assert.equal(f.igst.value, 90000); assert.equal(f.igstRate.value, 18);
  assert.equal(f.reverseCharge.value, 'NO'); assert.equal(f.irn.value, 'a'.repeat(64)); assert.equal(f.ewayBillNo.value, '123456789012');
  assert.equal(f.gstCheck.value, 'OK', 'Telangana to Andhra Pradesh is IGST'); assert.ok(f.gstCheck.confidence >= 0.9);
  // the same supply billed within Telangana but charged IGST: the check fails and must be confirmed
  const wrong = inter.replace(apBuyer, tgBuyer).replace('37-Andhra Pradesh', '36-Telangana');
  const g = gstInvoiceFields(wrong);
  assert.match(g.gstCheck.value, /within state 36 is charged IGST/); assert.ok(g.gstCheck.confidence < 0.85, 'below the review threshold');
  const split = wrong.replace('IGST 18%: 90,000.00', 'CGST 9%: 45,000.00\nSGST 9%: 45,000.00');
  const h = gstInvoiceFields(split); assert.equal(h.gstCheck.value, 'OK'); assert.equal(h.cgst.value, 45000); assert.equal(h.sgstRate.value, 9);
  const sum = gstInvoiceFields(split.replace('Grand total: 5,90,000.00', 'Grand total: 6,00,000.00')); assert.match(sum.gstCheck.value, /do not add up/);
  assert.equal(extract('INVOICE', inter).fields.irn, undefined, 'without the flag the header fields only, as before');
  assert.equal(extract('INVOICE', inter, { gst: true }).fields.irn.value, 'a'.repeat(64));
});

async function setup() {
  const api = await startApi(); opened.push(api); await setupCompany(api); const { db } = api;
  for (const [n, r] of [['p63-sys', 'SYSADM'], ['p63-dir', 'DIR'], ['p63-pm', 'PM'], ['p63-aud', 'AUD']]) db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(n, n, JSON.stringify([r]), `${n}@example.com`);
  const fl = db.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, 1, 'PACK-63 fixture', 0, 1)");
  for (const code of ['ff.ai.p2801', 'ff.ai.p2802']) fl.run(code);
  db.exec("INSERT INTO hr_gates (company_id, code, name, status, catalogue_version, passed_at) VALUES (1,'G1','Platform','PASSED','test',CURRENT_TIMESTAMP),(1,'G2','Workforce','PASSED','test',CURRENT_TIMESTAMP)");
  const pid = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (1, 'GV-01', 'Governed Tower', 'BUILDING', 'ACTIVE')").run().lastInsertRowid);
  db.prepare("INSERT INTO proj_projects (company_id, project_id, status, lifecycle_state, pm_user, contract_value, start_date, scheduled_completion, created_by) VALUES (1, ?, 'APPROVED', 'EXECUTION', 'p63-pm', 100000000, '2026-01-01', '2027-12-31', 'test')").run(pid);
  db.prepare("INSERT INTO core_connectors (company_id, code, name, type, provider, environment, config_json, status) VALUES (1, 'ai.box', 'Sandbox', 'ai', 'sandbox', 'development', ?, 'ENABLED')").run(JSON.stringify({ model: 'sandbox-1' }));
  db.prepare("INSERT INTO core_connectors (company_id, code, name, type, provider, environment, config_json, status) VALUES (1, 'ai.claude', 'Claude', 'ai', 'anthropic', 'development', ?, 'ENABLED')").run(JSON.stringify({ baseUrl: 'http://127.0.0.1:9', model: 'claude-x' }));
  const call = (who, method, path, body) => api.call(method, path, { ...who, headers: key(), body });
  assert.equal((await call(sys, 'POST', `${A}/providers`, { code: 'box', provider: 'sandbox', model: 'sandbox-1', connector: 'ai.box', priceInPerMTok: 300, priceOutPerMTok: 1500 })).status, 201);
  assert.equal((await call(sys, 'POST', `${A}/providers`, { code: 'claude', provider: 'anthropic', model: 'claude-x', connector: 'ai.claude', priceInPerMTok: 300, priceOutPerMTok: 1500 })).status, 201);
  const flag = (on) => db.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.ai.pack63', 1, 'PACK-63', 0, ?) ON CONFLICT DO UPDATE SET enabled = excluded.enabled").run(on ? 1 : 0);
  return { api, db, pid, call, flag };
}
async function enable(t, code, provider = 'box', roles = ['PM', 'DIR']) {
  const f = await t.call(sys, 'POST', `${A}/features`, { code, providerCode: provider, roles, quota: { perUserDaily: 100, monthlyBudget: 1000, alertPct: 80 } });
  assert.equal(f.status, 201, JSON.stringify(f.json));
  const ev = await t.call(sys, 'POST', `${A}/features/${f.json.data.id}/evaluate`); assert.equal(ev.json.data.evaluation?.passed, true, `${code}: ${JSON.stringify(ev.json.data.evaluation ?? ev.json)}`);
  assert.equal((await t.call(sys, 'POST', `${A}/features/${f.json.data.id}/submit`)).status, 200);
  const task = (await t.api.call('GET', `${W}/tasks?mine=assigned`, dir)).json.data.rows[0];
  assert.equal((await t.api.call('POST', `${W}/tasks/${task.id}/act`, { ...dir, headers: key(), body: { action: 'approve', comment: 'ok' } })).status, 200);
  return ev.json.data.evaluation;
}

test('the policy: hidden without the flag; opt-in needs the DPDP notice; roles; 409; unknown providers; audit', async () => {
  const t = await setup();
  assert.equal((await t.call(sys, 'GET', `${A}/policy`)).status, 404, 'flag off: no policy');
  t.flag(true);
  const p0 = (await t.call(sys, 'GET', `${A}/policy`)).json.data;
  assert.deepEqual([p0.optedIn, p0.allowExternal, p0.rowVersion, p0.currentNotice], [false, false, 0, 'dpdp-ai/1']);
  assert.ok(p0.withheld.includes('AADHAAR') && p0.withheld.includes('SALARY'));
  assert.equal((await t.call(pm, 'PUT', `${A}/policy`, { optedIn: true, allowExternal: false, rowVersion: 0, acceptNotice: 'dpdp-ai/1' })).status, 403, 'a PM may not opt the company in');
  const noNotice = await t.call(dir, 'PUT', `${A}/policy`, { optedIn: true, allowExternal: false, rowVersion: 0 });
  assert.equal(noNotice.status, 422); assert.match(noNotice.json.error.message, /notice/);
  assert.equal((await t.call(dir, 'PUT', `${A}/policy`, { optedIn: true, allowExternal: false, rowVersion: 0, internalProviders: ['nope'], acceptNotice: 'dpdp-ai/1' })).status, 400);
  assert.equal((await t.call(dir, 'PUT', `${A}/policy`, { optedIn: true, allowExternal: 'yes', rowVersion: 0 })).status, 400, 'validation');
  const ok = await t.call(dir, 'PUT', `${A}/policy`, { optedIn: true, allowExternal: false, rowVersion: 0, acceptNotice: 'dpdp-ai/1', monthlyCap: 5000 });
  assert.equal(ok.status, 200, JSON.stringify(ok.json)); assert.deepEqual([ok.json.data.optedIn, ok.json.data.optedInBy, ok.json.data.noticeVersion, ok.json.data.monthlyCap, ok.json.data.rowVersion], [true, 'p63-dir', 'dpdp-ai/1', 5000, 1]);
  assert.equal((await t.call(sys, 'PUT', `${A}/policy`, { optedIn: true, allowExternal: true, rowVersion: 0 })).status, 409, 'stale version');
  const again = await t.call(sys, 'PUT', `${A}/policy`, { optedIn: true, allowExternal: true, internalProviders: ['claude'], rowVersion: 1 });
  assert.equal(again.status, 200); assert.equal(again.json.data.optedInBy, 'p63-dir', 'the opt-in keeps who opted in'); assert.deepEqual(again.json.data.internalProviders, ['claude']);
  assert.equal(t.db.prepare("SELECT COUNT(*) AS n FROM core_audit_log WHERE entity = 'ai_policies' AND action = 'policy'").get().n, 2);
  assert.equal((await t.api.call('GET', `${A}/policy`, as('SYSADM', 'p63-sys', '2'))).status, 404, 'another company: its own flag (off)');
  assert.equal((await t.call(aud, 'GET', `${A}/policy`)).status, 200, 'the auditor reads the policy');
  assert.equal((await t.call(aud, 'PUT', `${A}/policy`, { optedIn: false, allowExternal: false, rowVersion: 2 })).status, 403, 'but may not change it');
});

test('governed calls: refused until opted in; outside models refused unless allowed; the company cap; Aadhaar and PAN in a brief never reach the model; evaluations grounded', async () => {
  const t = await setup();
  t.flag(true);
  // with the flag on and no opt-in, the evaluation itself is refused: nothing is sent, and the refusal is logged
  const f = await t.call(sys, 'POST', `${A}/features`, { code: 'ai.draft_document', providerCode: 'box', roles: ['PM'], quota: { perUserDaily: 100, monthlyBudget: 1000, alertPct: 80 } });
  const ev0 = await t.call(sys, 'POST', `${A}/features/${f.json.data.id}/evaluate`);
  assert.equal(ev0.json.data.evaluation.passed, false); assert.match(JSON.stringify(ev0.json.data.evaluation.cases), /opted in/);
  assert.ok(t.db.prepare("SELECT COUNT(*) AS n FROM ai_logs WHERE block_reason = 'AI_NOT_OPTED_IN'").get().n >= 1);
  assert.equal((await t.call(sys, 'DELETE', `${A}/features/${f.json.data.id}`)).status, 200);
  assert.equal((await t.call(dir, 'PUT', `${A}/policy`, { optedIn: true, allowExternal: false, rowVersion: 0, acceptNotice: 'dpdp-ai/1' })).status, 200);
  const evaluation = await enable(t, 'ai.draft_document', 'box', ['PM']);
  assert.ok(evaluation.cases.filter((c) => c.grounded !== undefined).every((c) => c.grounded === true), 'every answered case is grounded in the data given');
  // the person types an Aadhaar number, a PAN and a phone number into the brief
  const r = await t.call(pm, 'POST', `${A}/drafts`, { kind: 'LETTER', brief: `Tell the labour office that worker Ravi (Aadhaar ${spaced}, PAN ABCPE1234F, phone 9876543210) joined on 2 November.` });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  const answer = r.json.data.text ?? r.json.data.draft?.body ?? JSON.stringify(r.json.data);
  assert.ok(!answer.includes(AADHAAR.slice(0, 4) + ' ' + AADHAAR.slice(4, 8)) && !answer.includes('ABCPE1234F') && !answer.includes('9876543210'), 'the model never saw them (the sandbox restates its input)');
  assert.match(answer, /AADHAAR withheld/);
  const log = t.db.prepare("SELECT * FROM ai_logs WHERE feature_code = 'ai.draft_document' AND outcome = 'OK' ORDER BY id DESC LIMIT 1").get();
  assert.match(log.prompt_redacted, /\[withheld: AADHAARx2, PANx2, PHONEx2\]/); assert.ok(log.redactions >= 3);
  // the hub log of the connector call holds no restricted value either
  const hub = t.db.prepare("SELECT * FROM core_integration_logs WHERE operation = 'complete' ORDER BY id DESC LIMIT 1").get();
  assert.ok(hub, 'the call went through the hub'); assert.ok(!JSON.stringify(hub).includes('ABCPE1234F') && !JSON.stringify(hub).includes(AADHAAR.slice(4, 8)), 'the hub log of the provider call holds no restricted value');
  // the company cap: 0 means nothing more this month
  const pol = (await t.call(dir, 'GET', `${A}/policy`)).json.data;
  assert.equal((await t.call(dir, 'PUT', `${A}/policy`, { optedIn: true, allowExternal: false, monthlyCap: 0, rowVersion: pol.rowVersion })).status, 200);
  const capped = await t.call(pm, 'POST', `${A}/drafts`, { kind: 'LETTER', brief: 'Ask the consultant to approve the drawing.' });
  assert.equal(capped.status, 429); assert.equal(capped.json.error.code, 'AI_COMPANY_CAP');
  // an outside model (Anthropic) is refused while the company allows only in-house models; nothing is sent
  const pol2 = (await t.call(dir, 'GET', `${A}/policy`)).json.data;
  assert.equal((await t.call(dir, 'PUT', `${A}/policy`, { optedIn: true, allowExternal: false, monthlyCap: null, rowVersion: pol2.rowVersion })).status, 200);
  const g = await t.call(sys, 'POST', `${A}/features`, { code: 'ai.assistant', providerCode: 'claude', roles: ['PM'], quota: { perUserDaily: 100, monthlyBudget: 1000, alertPct: 80 } });
  const ev = await t.call(sys, 'POST', `${A}/features/${g.json.data.id}/evaluate`);
  assert.equal(ev.json.data.evaluation.passed, false); assert.match(JSON.stringify(ev.json.data.evaluation.cases), /outside the company/);
  assert.ok(t.db.prepare("SELECT COUNT(*) AS n FROM ai_logs WHERE block_reason = 'AI_EXTERNAL_NOT_ALLOWED' AND provider_code = 'claude'").get().n >= 1, 'logged with the provider');
  // opting out stops everything again
  const pol3 = (await t.call(dir, 'GET', `${A}/policy`)).json.data;
  assert.equal((await t.call(dir, 'PUT', `${A}/policy`, { optedIn: false, allowExternal: false, rowVersion: pol3.rowVersion })).status, 200);
  const out = await t.call(pm, 'POST', `${A}/drafts`, { kind: 'LETTER', brief: 'Ask the consultant to approve the drawing.' });
  assert.equal(out.status, 423); assert.equal(out.json.error.code, 'AI_NOT_OPTED_IN');
  // with the flag off the gateway behaves as before PACK-63
  t.flag(false);
  assert.equal((await t.call(pm, 'POST', `${A}/drafts`, { kind: 'LETTER', brief: 'Ask the consultant to approve the drawing.' })).status, 201);
});
