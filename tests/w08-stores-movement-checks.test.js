import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkCountPlan, checkCounts, checkDispatch, checkDisposal, checkInvoice, checkReceive, checkReconcile, checkScrapEntry, checkSiteReturn, checkTransfer, checkVarianceReasons } from '../src/client/modules/inv/inv-checks.js';

// Parts 16.04 and on (P461-P470): the checks the return, transfer, count and scrap pages make before anything is sent follow what the server refuses (inv/validators.js, issue.js, transfer.js, count.js; parts 16.04-16.06).

test('a return from site: a reason of 5 or more, a quantity above zero and no more than is still out', () => {
  const rows = [{ id: 1, qty: 60, returnedQty: 20 }, { id: 2, qty: 10, returnedQty: 0 }];
  assert.deepEqual(checkSiteReturn(rows, { 1: '40' }, 'Design change'), {});
  assert.deepEqual(checkSiteReturn(rows, { 1: '41' }, 'Design change'), { 'lines.1': 'returnOver' });
  assert.deepEqual(checkSiteReturn(rows, { 1: '-1' }, 'Design change'), { 'lines.1': 'qtyAbove' });
  assert.deepEqual(checkSiteReturn(rows, {}, 'Design change'), { lines: 'returnSome' });
  assert.deepEqual(checkSiteReturn(rows, { 2: '5' }, 'Wet'), { reason: 'reason5' });
});

test('the free-issue reconciliation needs a project and a month such as 2026-12', () => {
  assert.deepEqual(checkReconcile({ projectId: '4', period: '2026-12' }), {});
  assert.deepEqual(checkReconcile({ projectId: '', period: '2026-13' }), { projectId: 'project', period: 'month' });
  assert.deepEqual(checkReconcile({ projectId: '4', period: '2026-1' }), { period: 'month' });
});

const trf = { fromStoreId: '1', toStoreId: '2', requiredBy: '', reason: '', lines: [{ itemId: '7', qty: '60' }] };
test('a transfer request: two different stores, a wanted-by day not in the past, lines with an item and a quantity', () => {
  assert.deepEqual(checkTransfer(trf, { today: '2026-12-08' }), {});
  assert.deepEqual(checkTransfer({ ...trf, fromStoreId: '', toStoreId: '' }), { fromStoreId: 'store', toStoreId: 'toStore' });
  assert.deepEqual(checkTransfer({ ...trf, toStoreId: '1' }), { toStoreId: 'otherStore' });
  assert.deepEqual(checkTransfer({ ...trf, requiredBy: '2026-12-07' }, { today: '2026-12-08' }), { requiredBy: 'requiredPast' });
  assert.deepEqual(checkTransfer({ ...trf, requiredBy: '2026-02-30' }, { today: '2026-12-08' }), { requiredBy: 'date' });
  assert.deepEqual(checkTransfer({ ...trf, reason: 'x'.repeat(501) }), { reason: 'text500' });
  assert.deepEqual(checkTransfer({ ...trf, lines: [{ itemId: '', qty: '' }] }), { lines: 'transferSome' });
  assert.deepEqual(checkTransfer({ ...trf, lines: [{ itemId: '', qty: '3' }, { itemId: '7', qty: '0' }] }), { 'lines.0.itemId': 'item', 'lines.1.qty': 'qtyAbove' });
  assert.deepEqual(checkTransfer({ ...trf, lines: Array.from({ length: 201 }, () => ({ itemId: '7', qty: '1' })) }), { lines: 'lines200' });
});

test('a dispatch: the vehicle as the server takes it, the driver up to 80, the e-way bill up to 20', () => {
  assert.deepEqual(checkDispatch({ vehicleNo: 'MH 12 AB 1234', driverName: 'Ramesh', ewayBillNo: '' }), {});
  assert.deepEqual(checkDispatch({ vehicleNo: '', driverName: '', ewayBillNo: '' }), {});
  assert.deepEqual(checkDispatch({ vehicleNo: 'MH1', driverName: 'x'.repeat(81), ewayBillNo: '1'.repeat(21) }), { vehicleNo: 'vehicle', driverName: 'text80', ewayBillNo: 'text20' });
  assert.deepEqual(checkDispatch({ vehicleNo: 'MH/12/AB' }), { vehicleNo: 'vehicle' });
});

test('a receipt: received and damaged of zero or more, together no more than is on the road; something or final', () => {
  const rows = [{ id: 1, inTransitQty: 60 }];
  assert.deepEqual(checkReceive(rows, { 1: { rec: '55', dam: '3' } }, false), {});
  assert.deepEqual(checkReceive(rows, { 1: { rec: '58', dam: '3' } }, false), { 'l.1.rec': 'receiveOver' });
  assert.deepEqual(checkReceive(rows, { 1: { rec: '-1' } }, false), { 'l.1.rec': 'qtyZero' });
  assert.deepEqual(checkReceive(rows, { 1: { dam: '1.2345' } }, false), { 'l.1.dam': 'qtyZero' });
  assert.deepEqual(checkReceive(rows, { 1: { rec: '1', note: 'x'.repeat(301) } }, false), { 'l.1.note': 'text300' });
  assert.deepEqual(checkReceive(rows, {}, false), { lines: 'receiveSome' });
  assert.deepEqual(checkReceive(rows, {}, true), {});
});

test('a count plan, the counts and the variance reasons', () => {
  assert.deepEqual(checkCountPlan({ storeId: '3', scheduledDate: '2026-12-08' }), {});
  assert.deepEqual(checkCountPlan({ storeId: '', scheduledDate: '' }), { storeId: 'store', scheduledDate: 'date' });
  const lines = [{ id: 1 }, { id: 2 }];
  assert.deepEqual(checkCounts(lines, { 1: '0' }), {});
  assert.deepEqual(checkCounts(lines, { 1: '48', 2: '-2' }), { 'l.2': 'qtyZero' });
  assert.deepEqual(checkCounts(lines, { 1: ' ' }), { lines: 'countSome' });
  assert.deepEqual(checkVarianceReasons(lines, { 1: 'Breakage' }), {});
  assert.deepEqual(checkVarianceReasons(lines, { 1: 'ok', 2: 'x'.repeat(301) }), { 'r.1': 'reason3', 'r.2': 'text300' });
  assert.deepEqual(checkVarianceReasons(lines, {}), { reasons: 'reasonSome' });
});

const entry = { storeId: '1', source: 'DAMAGED', description: 'Steel off-cuts', qty: '2', uom: 'lot', weightKg: '40', itemId: '' };
test('a scrap entry: the store, what it is, a quantity above zero, a unit up to 20, a weight of zero or more', () => {
  assert.deepEqual(checkScrapEntry(entry), {});
  assert.deepEqual(checkScrapEntry({ ...entry, weightKg: '' }), {});
  assert.deepEqual(checkScrapEntry({ ...entry, storeId: '', description: 'x', qty: '0', weightKg: '-1' }), { storeId: 'store', description: 'scrapWhat', qty: 'qtyAbove', weightKg: 'qtyZero' });
  assert.deepEqual(checkScrapEntry({ ...entry, description: 'x'.repeat(201), uom: 'u'.repeat(21) }), { description: 'text200', uom: 'uom' });
  assert.deepEqual(checkScrapEntry({ ...entry, itemId: '7', uom: 'u'.repeat(21) }), {});
});

test('a disposal: the scrap chosen, and for a sale or an auction the dealer and an amount above zero; the invoice', () => {
  const sale = { storeId: '1', method: 'SALE', buyerPartnerId: '9', amount: '1500.50', reason: '', ids: [4] };
  assert.deepEqual(checkDisposal(sale), {});
  assert.deepEqual(checkDisposal({ ...sale, buyerPartnerId: '', amount: '0', ids: [] }), { entryIds: 'pickScrap', buyerPartnerId: 'dealer', amount: 'saleAmount' });
  assert.deepEqual(checkDisposal({ ...sale, amount: '10.555' }), { amount: 'saleAmount' });
  assert.deepEqual(checkDisposal({ storeId: '1', method: 'WRITE_OFF', ids: [4], reason: 'x'.repeat(501) }), { reason: 'text500' });
  assert.deepEqual(checkDisposal({ storeId: '', method: 'WRITE_OFF', ids: Array.from({ length: 201 }, (_, i) => i) }), { storeId: 'store', entryIds: 'lines200' });
  assert.deepEqual(checkInvoice('INV-77'), {});
  assert.deepEqual(checkInvoice(' '), { invoiceNo: 'invoiceNo' });
  assert.deepEqual(checkInvoice('9'.repeat(41)), { invoiceNo: 'text40' });
});
