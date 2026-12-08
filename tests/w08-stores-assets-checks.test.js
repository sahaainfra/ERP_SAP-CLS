import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAssetAction, checkHireBill, checkLabels, checkLossReport, checkReorderChange, checkRtaAsset, checkRtaMovement, checkSmallAsset } from '../src/client/modules/inv/inv-checks.js';

// Parts 16.07 and on (P471-P480): the checks the reorder, label, returnable asset and small asset pages make before anything is sent follow what the server refuses (inv/validators.js, rta.js, assets.js; parts 16.07-16.09).

test('a reorder change: levels of zero or more, each item once, lead days 0 to 365, a real effective day', () => {
  const l = { itemId: '7', minQty: '10', reorderLevel: '20', reorderQty: '50', maxQty: '100', leadDays: '7' };
  assert.deepEqual(checkReorderChange({ lines: [l], effectiveFrom: '2026-12-08', reason: 'Monsoon' }), {});
  assert.deepEqual(checkReorderChange({ lines: [l, l] }), { 'l.1.itemId': 'itemTwice' });
  assert.deepEqual(checkReorderChange({ lines: [{ ...l, minQty: '-1', leadDays: '366' }] }), { 'l.0.minQty': 'qtyZero', 'l.0.leadDays': 'leadDays' });
  assert.deepEqual(checkReorderChange({ lines: [{ ...l, maxQty: '1.2345', leadDays: '2.5' }] }), { 'l.0.maxQty': 'qtyZero', 'l.0.leadDays': 'leadDays' });
  assert.deepEqual(checkReorderChange({ lines: [{ itemId: '' }] }), { lines: 'reorderSome' });
  assert.deepEqual(checkReorderChange({ lines: [{ itemId: '', minQty: '4' }] }), { 'l.0.itemId': 'item' });
  assert.deepEqual(checkReorderChange({ lines: [l], effectiveFrom: '2026-02-30', reason: 'x'.repeat(501) }), { effectiveFrom: 'date', reason: 'text500' });
  assert.deepEqual(checkReorderChange({ lines: Array.from({ length: 501 }, (_, i) => ({ ...l, itemId: String(i + 1) })) }), { lines: 'lines500' });
});

test('labels: at least one chosen, no more than 200, copies a whole number 1 to 100', () => {
  assert.deepEqual(checkLabels({ picked: [1], copies: '2' }), {});
  assert.deepEqual(checkLabels({ picked: [], copies: '0' }), { picked: 'pickLabel', copies: 'copies' });
  assert.deepEqual(checkLabels({ picked: Array.from({ length: 201 }, (_, i) => i), copies: '1.5' }), { picked: 'lines200', copies: 'copies' });
  assert.deepEqual(checkLabels({ picked: [1], copies: '101' }), { copies: 'copies' });
});

test('a returnable asset: item, weight, rate and value in rupees, life 0 to 600 months', () => {
  const a = { itemId: '7', unitWeight: '12.5', internalRate: '3.50', replacementValue: '1800', lifeMonths: '60' };
  assert.deepEqual(checkRtaAsset(a), {});
  assert.deepEqual(checkRtaAsset({ ...a, itemId: '', unitWeight: '-1', internalRate: '', replacementValue: '1.005', lifeMonths: '601' }), { itemId: 'item', unitWeight: 'qtyZero', internalRate: 'money', replacementValue: 'money', lifeMonths: 'life' });
});

const issue = { type: 'ISSUE', itemId: '7', fromStoreId: '1', workFront: 'Tower B slab', projectId: '4', expectedReturn: '2026-12-20', movementDate: '2026-12-08', qty: '40', ownership: 'OWN' };
test('a returnable asset movement: the stores, the front or subcontractor, the project and return day, a quantity, a day not after today', () => {
  const today = '2026-12-08';
  assert.deepEqual(checkRtaMovement(issue, { today }), {});
  assert.deepEqual(checkRtaMovement({ ...issue, itemId: '', fromStoreId: '', workFront: '', projectId: '', expectedReturn: '' }, { today }), { itemId: 'item', fromStoreId: 'store', workFront: 'frontOrParty', projectId: 'project', expectedReturn: 'expectedReturn' });
  assert.deepEqual(checkRtaMovement({ ...issue, workFront: '', partyId: '9' }, { today }), {});
  assert.deepEqual(checkRtaMovement({ ...issue, expectedReturn: '2026-12-01', qty: '0' }, { today }), { expectedReturn: 'expectedBefore', qty: 'qtyAbove' });
  assert.deepEqual(checkRtaMovement({ ...issue, movementDate: '2026-12-09', expectedReturn: '2026-12-10' }, { today }), { movementDate: 'notFuture' });
  assert.deepEqual(checkRtaMovement({ ...issue, ownership: 'HIRED' }, { today }), { hireId: 'hire' });
  const trf = { type: 'TRANSFER', itemId: '7', fromStoreId: '1', toStoreId: '1', qty: '5', movementDate: today };
  assert.deepEqual(checkRtaMovement(trf, { today }), { toStoreId: 'otherStore' });
  const ret = { type: 'RETURN', itemId: '7', toStoreId: '1', holdingId: '3', qtyGood: '30', qtyRepairable: '5', qtyScrap: '', qtyLost: '1', movementDate: today };
  assert.deepEqual(checkRtaMovement(ret, { today, held: 40 }), {});
  assert.deepEqual(checkRtaMovement({ ...ret, qtyGood: '35' }, { today, held: 40 }), { qtyGood: 'holdOnly' });
  assert.deepEqual(checkRtaMovement({ ...ret, holdingId: '', qtyGood: '', qtyRepairable: '', qtyLost: '' }, { today }), { holdingId: 'holding', qtyGood: 'returnSome' });
  assert.deepEqual(checkRtaMovement({ ...ret, qtyScrap: '-2' }, { today }), { qtyScrap: 'qtyZero' });
  const hin = { type: 'HIRE_IN', itemId: '7', toStoreId: '2', vendorId: '', hireRate: '0', qty: '100', movementDate: today, orderRef: 'x'.repeat(61) };
  assert.deepEqual(checkRtaMovement(hin, { today }), { vendorId: 'hireVendor', hireRate: 'hireRate', orderRef: 'text60' });
  assert.deepEqual(checkRtaMovement({ type: 'HIRE_OUT', itemId: '7', fromStoreId: '2', qty: '1', movementDate: today, reason: 'x'.repeat(501) }, { today }), { hireId: 'hire', reason: 'text500' });
});

test('the vendor bill: a number up to 40 and an amount in rupees', () => {
  assert.deepEqual(checkHireBill({ no: 'HB-77', amount: '12500.50' }), {});
  assert.deepEqual(checkHireBill({ no: ' ', amount: '' }), { billNo: 'billNo', billAmount: 'money' });
  assert.deepEqual(checkHireBill({ no: '9'.repeat(41), amount: '-1' }), { billNo: 'text40', billAmount: 'money' });
});

test('a small asset: item and store, texts up to 60, value in rupees, inspection days, calibration day when needed', () => {
  const a = { itemId: '7', storeId: '1', serialNo: 'SN-1', value: '4500', inspectionDays: '90', calibrationRequired: false };
  assert.deepEqual(checkSmallAsset(a), {});
  assert.deepEqual(checkSmallAsset({ ...a, itemId: '', storeId: '', make: 'x'.repeat(61), value: '1.234', inspectionDays: '3651' }), { itemId: 'item', storeId: 'store', make: 'text60', value: 'money', inspectionDays: 'days3650' });
  assert.deepEqual(checkSmallAsset({ ...a, calibrationRequired: true }), { calibrationDue: 'calDue' });
  assert.deepEqual(checkSmallAsset({ ...a, calibrationRequired: true, calibrationDue: '2027-02-30' }), { calibrationDue: 'date' });
});

test('actions on a small asset and the loss report', () => {
  assert.deepEqual(checkAssetAction('issue', { custodianId: '' }), { custodianId: 'custodian' });
  assert.deepEqual(checkAssetAction('ack', { otp: '12345' }), { otp: 'otp6' });
  assert.deepEqual(checkAssetAction('ack', { otp: '123456' }), {});
  assert.deepEqual(checkAssetAction('sign', { signedBy: '' }), { signedBy: 'signatureName' });
  assert.deepEqual(checkAssetAction('calibrate', { certificateNo: 'C', lab: 'x'.repeat(121), dueDate: '' }), { certificateNo: 'certificate', lab: 'text120', dueDate: 'date' });
  assert.deepEqual(checkAssetAction('inspect', { nextDays: '-1', note: 'x'.repeat(301) }), { nextDays: 'days3650', note: 'text300' });
  assert.deepEqual(checkAssetAction('repairIn', { cost: '10.555' }), { cost: 'money' });
  assert.deepEqual(checkAssetAction('dispose', { method: 'SALE', amount: 'abc', reason: 'old' }), { reason: 'reason5', amount: 'money' });
  assert.deepEqual(checkAssetAction('loss', { description: 'lost' }), { description: 'lossWhat' });
  assert.deepEqual(checkLossReport({ recoveryFrom: 'NONE', investigation: '' }), {});
  assert.deepEqual(checkLossReport({ recoveryFrom: 'SALARY', recoveryPartyId: '', recoveryAmount: '0' }), { recoveryPartyId: 'recoverWho', recoveryAmount: 'recoverAmount' });
  assert.deepEqual(checkLossReport({ recoveryFrom: 'SUBCONTRACTOR', recoveryPartyId: '3', recoveryAmount: '4600' }, 450000), { recoveryAmount: 'recoverAbove' });
  assert.deepEqual(checkLossReport({ recoveryFrom: 'SALARY', recoveryPartyId: '3', recoveryAmount: '4500', investigation: 'x'.repeat(2001) }, 450000), { investigation: 'text2000' });
});
