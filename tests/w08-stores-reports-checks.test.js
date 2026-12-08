import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPeriod as procPeriod } from '../src/client/modules/proc/proc-checks.js';
import { checkAdjustment, checkBin, checkDecision, checkMovement, checkPeriod, checkReason, checkReservation, checkStore, checkStoreChange, parseOpeningLines } from '../src/client/modules/inv/inv-checks.js';

// P441-P450: the checks the procurement reports and the stores pages make before anything is sent follow what the server refuses (the ana period 422, inv/validators.js and service.js).

test('a report or ledger period: real days, the end not before the start', () => {
  for (const check of [procPeriod, checkPeriod]) {
    assert.deepEqual(check({}), {});
    assert.deepEqual(check({ from: '2026-01-01', to: '2026-03-31' }), {});
    assert.deepEqual(check({ from: '2026-01-01', to: '2026-01-01' }), {});
    assert.deepEqual(check({ from: '2026-03-31', to: '2026-01-01' }), { to: 'toBeforeFrom' });
    assert.deepEqual(check({ from: '2026-02-30', to: '2026-03-01' }), { from: 'date' });
    assert.deepEqual(check({ from: '2026-01-01', to: '31/03/2026' }), { to: 'date' });
  }
});

test('a reason has 5 to 1000 characters', () => {
  assert.deepEqual(checkReason('  ab  '), { reason: 'reason5' });
  assert.deepEqual(checkReason('Count found short'), {});
  assert.deepEqual(checkReason('x'.repeat(1001)), { reason: 'text1000' });
});

test('a movement: store, item, quantity, a rate for a receipt, a past date, a different receiving store', () => {
  const ok = { kind: 'RECEIPT', storeId: '1', itemId: '2', qty: '100', rate: '400', batchNo: '', date: '2026-12-01', reason: 'Stock taken in at site' };
  assert.deepEqual(checkMovement(ok, { today: '2026-12-08' }), {});
  assert.deepEqual(checkMovement({ ...ok, kind: 'ISSUE', rate: '' }, { today: '2026-12-08' }), {});
  assert.deepEqual(checkMovement({ ...ok, rate: '' }, { today: '2026-12-08' }), { rate: 'rate' });
  assert.deepEqual(checkMovement({ ...ok, qty: '0' }), { qty: 'qtyAbove' });
  assert.deepEqual(checkMovement({ ...ok, qty: '1.2345' }), { qty: 'qtyAbove' });
  assert.deepEqual(checkMovement({ ...ok, date: '2026-12-09' }, { today: '2026-12-08' }), { date: 'notFuture' });
  assert.deepEqual(checkMovement({ ...ok, storeId: '', itemId: '', reason: '' }), { storeId: 'store', itemId: 'item', reason: 'reason5' });
  assert.deepEqual(checkMovement({ ...ok, kind: 'TRANSFER', rate: '', toStoreId: '1' }), { toStoreId: 'otherStore' });
  assert.deepEqual(checkMovement({ ...ok, kind: 'TRANSFER', rate: '', storeId: '', toStoreId: '' }), { fromStoreId: 'store', toStoreId: 'toStore' });
});

test('opening lines are checked line by line and the first wrong one is named', () => {
  assert.deepEqual(parseOpeningLines('  ').found, { paste: 'pasteNone' });
  const p = parseOpeningLines('SS-01, CEM, 100, 400\nSS-01, STL, 2.5, 60000, B1, A-01, TWX');
  assert.equal(p.line, null);
  assert.deepEqual(p.rows[1], { storeCode: 'SS-01', itemCode: 'STL', qty: 2.5, rate: 60000, batchNo: 'B1', binCode: 'A-01', projectCode: 'TWX' });
  const bad = parseOpeningLines('SS-01, CEM, 100, 400\nSS-01, CEM, -1, 400');
  assert.equal(bad.line, 2);
  assert.deepEqual(bad.rows, []);
});

test('a reservation, an adjustment, a bin, a store, a change and a decision', () => {
  assert.deepEqual(checkReservation({ storeId: 1, itemId: 2, qty: '20', sourceId: 'WA-17' }), {});
  assert.deepEqual(checkReservation({ qty: '', sourceId: '' }), { storeId: 'store', itemId: 'item', qty: 'qtyAbove', sourceId: 'sourceNo' });
  const adj = { type: 'COUNT_CORRECTION', storeId: 1, itemId: 2, qtyDelta: '-3', rate: '', reason: 'Count found 3 bags short' };
  assert.deepEqual(checkAdjustment(adj), {});
  assert.deepEqual(checkAdjustment({ ...adj, qtyDelta: '0' }), { 'lines.0.qtyDelta': 'qtyChange' });
  assert.deepEqual(checkAdjustment({ ...adj, type: 'REVALUATION', newRate: '' }), { 'lines.0.newRate': 'rate' });
  assert.deepEqual(checkBin({ code: 'A-01', zone: 'A' }), {});
  assert.deepEqual(checkBin({ code: '-A', rack: 'x'.repeat(31) }), { code: 'binCode', rack: 'text30' });
  assert.deepEqual(checkStore({ code: 'SS-01', name: 'Tower site store', keepers: 'sk' }), {});
  assert.deepEqual(checkStore({ code: 'S', name: 'T' }), { code: 'storeCode', name: 'name120' });
  assert.deepEqual(checkStore({ code: '', name: 'Tower site store' }, { editing: true }), {});
  assert.deepEqual(checkStore({ code: 'SS-01', name: 'Tower', keepers: Array.from({ length: 11 }, (_, i) => `k${i}`).join(',') }), { keepers: 'keepers10' });
  assert.deepEqual(checkStoreChange({ reason: 'Move to FIFO' }), { valuationMethod: 'changeSomething' });
  assert.deepEqual(checkStoreChange({ valuationMethod: 'FIFO', reason: 'Move to FIFO' }), {});
  assert.deepEqual(checkDecision('approve', ''), {});
  assert.deepEqual(checkDecision('return', 'no'), { comment: 'reason5' });
});
