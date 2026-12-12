import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { U as CU, ready, key } from './ctr-helpers.js';

// P618 P619: the deviation statement, extra item and client bill exports are the list as shown (its search), every row of it, not the first
// 100, within the export grant as well as the view grant, behind the part's flag. The director reads these registers but holds no export grant.
const U = { ...CU };
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const raw = async (r, who, path) => { const x = await r.api.raw('GET', `/api/v1${path}`, { ...who }); return { status: x.status, lines: x.buffer.toString('utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/) }; };

test('FR-02 FR-03 BR-01 P618 the extra item export holds every row of the list as shown, past 100, within the export grant and behind the flag', async () => {
  const r = await ready(opened, { baseline: false }); const bc = (who, method, path, body) => r.api.call(method, `/api/v1/bill${path}`, { ...who, headers: key(), body });
  const item = (description, n) => bc(U.qs, 'POST', '/extra-items', { projectId: r.A, kind: 'EXTRA', description, uom: 'sqm', qty: 10 + n, rate: 85, substitutesBoqLineId: null, reason: 'Ordered by the engineer on site', instructionRef: `EI/${n}` });
  for (let n = 1; n <= 104; n += 1) { const c = await item(`Anti-termite treatment ${n}`, n); assert.equal(c.status, 201, JSON.stringify(c.json)); }
  assert.equal((await item('Waterproofing of the sump', 105)).status, 201);
  const all = await raw(r, U.qs, '/ui/lists/bill.extra_items/export?format=csv'); assert.equal(all.status, 200, all.lines.slice(0, 3).join('\n'));
  assert.equal(all.lines.filter((l) => l.includes('Anti-termite treatment')).length, 104, 'every row, not the first 100'); assert.ok(all.lines.some((l) => l.includes('Waterproofing of the sump')));
  const one = await raw(r, U.qs, '/ui/lists/bill.extra_items/export?format=csv&q=Waterproofing'); assert.equal(one.status, 200);
  assert.ok(one.lines.some((l) => l.includes('Waterproofing of the sump'))); assert.ok(!one.lines.some((l) => l.includes('Anti-termite')), 'the search of the list is kept'); assert.ok(one.lines.some((l) => /: 1 row\(s\)/.test(l)));
  assert.equal((await raw(r, U.pm, '/ui/lists/bill.extra_items/export?format=csv')).status, 200, 'the project manager holds both grants');
  assert.equal((await raw(r, U.dir, '/ui/lists/bill.extra_items/export?format=csv')).status, 403, 'the director reads the register but may not export it');
  assert.equal((await bc(U.dir, 'GET', '/extra-items')).status, 200, 'the director still reads the register');
  assert.equal((await raw(r, U.qs, '/ui/lists/bill.deviation_statements/export?format=csv')).status, 200);
  assert.equal((await raw(r, U.dir, '/ui/lists/bill.deviation_statements/export?format=csv')).status, 403);
  assert.equal((await raw(r, U.se, '/ui/lists/bill.deviation_statements/export?format=csv')).status, 403, 'the site engineer may not even view');
  r.d.prepare("UPDATE core_feature_flags SET enabled = 0 WHERE key = 'ff.bill.p2202'").run();
  assert.equal((await raw(r, U.qs, '/ui/lists/bill.extra_items/export?format=csv')).status, 404, 'no export with the flag off');
  assert.equal((await raw(r, U.qs, '/ui/lists/bill.deviation_statements/export?format=csv')).status, 404);
});

test('FR-04 FR-05 BR-02 P619 the client bill export is within the export grant and behind the flag', async () => {
  const r = await ready(opened, { baseline: false });
  const qs = await raw(r, U.qs, '/ui/lists/bill.client_bills/export?format=csv'); assert.equal(qs.status, 200, qs.lines.slice(0, 3).join('\n'));
  assert.equal((await raw(r, U.com, '/ui/lists/bill.client_bills/export?format=csv')).status, 200, 'the commercial manager holds both grants');
  assert.equal((await raw(r, U.dir, '/ui/lists/bill.client_bills/export?format=csv')).status, 403, 'the director reads client bills but may not export them');
  assert.equal((await raw(r, U.qce, '/ui/lists/bill.client_bills/export?format=csv')).status, 403);
  r.d.prepare("UPDATE core_feature_flags SET enabled = 0 WHERE key = 'ff.bill.p2203'").run();
  assert.equal((await raw(r, U.qs, '/ui/lists/bill.client_bills/export?format=csv')).status, 404, 'no export with the flag off');
});
