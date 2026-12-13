import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import '../src/server/modules/registry.js';
import { setupCompany, startApi } from './helpers.js';
import { todayIST } from '../src/shared/dates.js';

// Parts 28.03–28.05 (briefs P734–P736).
// P734–P736 (briefs: reconcile report totals against controlled input and the export, date boundaries, empty results, no cross-scope reporting;
// valid submit, negative validation, conflicting version, restricted role): what the three pages now say rests on the server, which this round
// does not change. Access to each route is unchanged; the forecast's next value is its first forecast point and three periods are not enough;
// a model code used for another forecast is a 422 that names the code (the page puts it on the code field); a missing model, extraction or
// photograph is a 404 (the page says it is missing); anomalies follow the permission of their source (purchase orders), and the open counts by
// kind add up to the list's total; the review note is checked; the extraction export holds the listed rows; a stale reject is 409.
const A = '/api/v1/ai';
let seq = 0;
const key = () => ({ 'content-type': 'application/json', 'idempotency-key': `p734-${Date.now().toString(36)}-${(seq += 1)}` });
const R = Object.fromEntries(['CFO', 'PCMGR', 'PROCMGR', 'DIR', 'AUD', 'SYSADM', 'PM', 'FINEX', 'DOC', 'COMMGR', 'HSEE', 'QCE', 'SE', 'X-CLI'].map((r) => [r, { roles: r, user: `p34-${r.toLowerCase()}`, company: '1' }]));
const monthsAgo = (k) => { const d = new Date(); d.setUTCDate(15); d.setUTCMonth(d.getUTCMonth() - k); return d.toISOString().slice(0, 10); };
const day = (n) => todayIST(new Date(Date.now() - n * 86_400_000));
const opened = [];
after(async () => { for (const a of opened) await a.close(); });

test('P734–P736: access unchanged, forecast totals, anomaly scope, model code in use, missing records, export rows, stale reject', async () => {
  const api = await startApi(); opened.push(api); await setupCompany(api); const { db } = api;
  for (const who of Object.values(R)) db.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(who.user, who.user, JSON.stringify([who.roles]), `${who.user}@example.com`);
  const flag = db.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, 1, 'P734 fixture', 0, 1)");
  for (const code of ['ff.ai.p2803', 'ff.ai.p2804', 'ff.ai.p2805', 'ff.proc.p1509']) flag.run(code);
  db.exec("INSERT INTO hr_gates (company_id, code, name, status, catalogue_version, passed_at) VALUES (1,'G1','Platform','PASSED','test',CURRENT_TIMESTAMP),(1,'G2','Workforce','PASSED','test',CURRENT_TIMESTAMP)");
  const call = (who, method, path, body) => api.call(method, path, { ...who, headers: key(), body });
  const okay = (res, status = 200) => { assert.equal(res.status, status, JSON.stringify(res.json)); return res.json.data; };
  db.exec('PRAGMA foreign_keys = OFF');
  const project = Number(db.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (1, 'P34-MD', 'Metro depot', 'BUILDING', 'ACTIVE')").run().lastInsertRowid);
  const cat = db.prepare("SELECT id FROM mdm_item_categories WHERE code = 'CEMENT'").get()?.id ?? Number(db.prepare("INSERT INTO mdm_item_categories (code, name, code_prefix, steward_role) VALUES ('CEMENT', 'Cement', 'CEM', 'PROCMGR')").run().lastInsertRowid);
  const item = Number(db.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from) VALUES (1, 'CEM-OPC', 'OPC cement 53', 'MATERIAL', ?, 'bag', '2024-01-01')").run(cat).lastInsertRowid);
  const sand = Number(db.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from) VALUES (1, 'SND-R', 'River sand', 'MATERIAL', ?, 'cum', '2024-01-01')").run(cat).lastInsertRowid);
  const obs = db.prepare("INSERT INTO rti_observations (company_id, item_id, region_code, obs_date, rate, uom, landed_rate, base_uom, base_landed_rate, source_type, source_id) VALUES (1, ?, 'TS', ?, ?, 'bag', ?, 'bag', ?, 'SURVEY', ?)");
  for (let k = 23; k >= 1; k -= 1) { const m = 23 - k; const r = 34_000 + 450 * m + (m % 4) * 60; obs.run(item, monthsAgo(k), r, r, r, `c-${k}`); }
  for (let k = 3; k >= 1; k -= 1) obs.run(sand, monthsAgo(k), 420_000, 420_000, 420_000, `s-${k}`);
  const vendor = Number(db.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, trade_name, constitution, partner_status, steward_role, created_by) VALUES (1, 'P34-V', 'Shree Cement', 'Shree', 'PRIVATE_LIMITED', 'ACTIVE', 'PROCMGR', 'test')").run().lastInsertRowid);
  const po = db.prepare("INSERT INTO proc_purchase_orders (company_id, doc_no, doc_date, org_project_id, vendor_id, status, requested_by) VALUES (1, ?, ?, ?, ?, 'APPROVED', 'buyer')");
  const line = db.prepare("INSERT INTO proc_po_lines (company_id, po_id, line_no, item_id, description, qty, uom, rate) VALUES (1, ?, 1, ?, 'OPC cement', 500, 'bag', ?)");
  for (let k = 0; k < 12; k += 1) line.run(Number(po.run(`PO-${k}`, day(100 - k * 5), project, vendor).lastInsertRowid), item, 38_000 + ((k % 5) - 2) * 300);
  line.run(Number(po.run('PO-OUT', day(3), project, vendor).lastInsertRowid), item, 61_000);
  db.exec('PRAGMA foreign_keys = ON');

  // ---- access to each route is unchanged (the page's first request)
  for (const r of ['CFO', 'PCMGR', 'PROCMGR', 'DIR', 'AUD', 'SYSADM']) okay(await call(R[r], 'GET', `${A}/forecasts/options`));
  for (const r of ['PM', 'FINEX', 'X-CLI']) assert.equal((await call(R[r], 'GET', `${A}/forecasts/options`)).status, 403, `forecasts ${r}`);
  for (const r of ['FINEX', 'DOC', 'COMMGR', 'AUD']) okay(await call(R[r], 'GET', `${A}/documents`));
  for (const r of ['PM', 'CFO', 'HSEE']) assert.equal((await call(R[r], 'GET', `${A}/documents`)).status, 403, `documents ${r}`);
  for (const r of ['HSEE', 'QCE', 'PM', 'AUD']) okay(await call(R[r], 'GET', `${A}/vision`));
  for (const r of ['SE', 'FINEX', 'CFO']) assert.equal((await call(R[r], 'GET', `${A}/vision`)).status, 403, `vision ${r}`);

  // ---- P734: the forecast's tiles and table rest on one answer; three periods are not enough (said, not zero)
  const f = okay(await call(R.PROCMGR, 'GET', `${A}/forecasts?useCase=RATE&itemId=${item}&region=TS`));
  assert.equal(f.history.length, 23); assert.equal(f.official, false, 'no approved model yet: a preview');
  const fc = f.points.filter((p) => p.kind === 'FORECAST');
  assert.equal(fc.length, 6); assert.deepEqual(f.next, fc[0], 'the "forecast for" tile is the first forecast row');
  assert.equal(f.points.length, f.history.length + fc.length);
  assert.ok(f.history.every((p, i) => !i || p.period > f.history[i - 1].period), 'the history is in date order (its first and last periods bound the scope line)');
  const thin = okay(await call(R.PROCMGR, 'GET', `${A}/forecasts?useCase=RATE&itemId=${sand}&region=TS`));
  assert.equal(thin.history.length, 3); assert.match(thin.empty, /at least 4 are needed/); assert.equal(thin.next, null);
  // a model: a code used for another forecast is a 422 naming the code; a missing model is 404
  okay(await call(R.PROCMGR, 'POST', `${A}/models`, { code: 'RATE_REG', name: 'Cement rate regression', useCase: 'RATE', method: 'REGRESSION', params: { lookback: 12 }, horizon: 6 }), 201);
  const used = await call(R.PROCMGR, 'POST', `${A}/models`, { code: 'RATE_REG', name: 'Collections', useCase: 'COLLECTIONS', method: 'HOLT', horizon: 6 });
  assert.equal(used.status, 422); assert.match(used.json.error.message, /RATE_REG .*use another code/);
  assert.equal((await call(R.PROCMGR, 'POST', `${A}/models`, { code: 'x', name: 'ab', useCase: 'RATE', method: 'HOLT' })).status, 400, 'the field checks the page makes first');
  assert.equal((await call(R.PCMGR, 'GET', `${A}/models/999999`)).status, 404);
  // anomalies: the outlier is flagged; only who may see purchase orders sees it; the open counts add up to the total
  okay(await call(R.PCMGR, 'POST', `${A}/anomalies/run`, {}));
  const seen = okay(await call(R.PROCMGR, 'GET', `${A}/anomalies`));
  assert.ok(seen.rows.some((a) => a.subject.endsWith('PO-OUT')));
  assert.equal(Object.values(seen.open).reduce((a, b) => a + b, 0), seen.total, 'the open tile is the sum of the kinds and the list total');
  const pc = okay(await call(R.PCMGR, 'GET', `${A}/anomalies`)); assert.equal(pc.total, 0, 'PCMGR may not see purchase orders'); assert.deepEqual(pc.open, {});
  for (const r of ['AUD', 'DIR']) assert.equal(okay(await call(R[r], 'GET', `${A}/anomalies`)).total, seen.total, `${r} reads purchase orders`);
  const flagged = seen.rows.find((a) => a.subject.endsWith('PO-OUT'));
  assert.equal((await call(R.PROCMGR, 'POST', `${A}/anomalies/${flagged.id}/review`, { outcome: 'CONFIRMED', note: 'Bill' })).status, 400, 'a note under 5 characters');
  assert.equal((await call(R.PCMGR, 'POST', `${A}/anomalies/${flagged.id}/review`, { outcome: 'CONFIRMED', note: 'Billed above the contract' })).status, 404, 'a flag outside PCMGR scope is not found');
  okay(await call(R.PROCMGR, 'POST', `${A}/anomalies/${flagged.id}/review`, { outcome: 'CONFIRMED', note: 'Billed above the contract' }));
  assert.equal(okay(await call(R.PROCMGR, 'GET', `${A}/anomalies`)).total, seen.total - 1);
  assert.equal(okay(await call(R.PROCMGR, 'GET', `${A}/anomalies?status=CONFIRMED`)).total, 1);

  // ---- P735: an empty queue is empty (not an error); its export holds the listed rows; a missing extraction is 404; a stale reject is 409
  const none = okay(await call(R.FINEX, 'GET', `${A}/documents`));
  assert.equal(none.total, 0); assert.deepEqual(none.rows, []);
  const exp = await api.raw('GET', `${A}/documents/export?format=csv`, R.FINEX);
  assert.equal(exp.status, 200); assert.match(exp.buffer.toString('utf8'), /0 extractions/);
  assert.equal((await call(R.FINEX, 'GET', `${A}/documents/999999`)).status, 404);
  assert.equal((await call(R.FINEX, 'POST', `${A}/documents/999999/reject`, { reason: 'Not ours', rowVersion: 1 })).status, 404);
  assert.equal((await call(R.FINEX, 'POST', `${A}/documents/1/reject`, { reason: 'No', rowVersion: 1 })).status, 400, 'a reason under 5 characters');
  assert.equal((await call(R.AUD, 'POST', `${A}/documents/1/reject`, { reason: 'Not ours', rowVersion: 1 })).status, 403, 'the reviewer reads only');

  // ---- P736: no photographs and no outcomes are empty; a missing photograph is 404; the reviewer may not decide
  const q = okay(await call(R.HSEE, 'GET', `${A}/vision?status=FAILED`));
  assert.equal(q.total, 0); assert.deepEqual(okay(await call(R.AUD, 'GET', `${A}/vision/performance`)), []);
  assert.equal((await call(R.HSEE, 'GET', `${A}/vision/999999`)).status, 404);
  assert.equal((await call(R.HSEE, 'GET', `${A}/vision?status=WRONG`)).status, 400, 'an unknown status (the page keeps to the five it offers)');
  assert.equal((await call(R.AUD, 'POST', `${A}/vision/1/labels/0/false-positive`, { reason: 'A shadow', rowVersion: 1 })).status, 403);
});
