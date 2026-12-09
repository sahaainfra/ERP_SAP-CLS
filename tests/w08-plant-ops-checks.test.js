// Part 17.04-17.07: fuel stores, reports and anomalies, maintenance, job cards, hire and the fleet tower (P501-P510) — the page checks said before anything is sent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAgreement, checkBill, checkExplain, checkJob, checkJobDone, checkPeriod, checkPlan, checkReceipt, checkSpare, checkSpareReturn, checkTank, checkWarranty } from '../src/client/modules/plant/plant-checks.js';

// P501-P510: the checks the fuel, maintenance and hire pages and the fleet tower say before anything is sent mirror the plant server (part 17.04 fuel, 17.05 maintenance, 17.06 hire, 17.07 fleet;
// plant/validators.js). Each returns the field and a key the page words as plant check.<key>; an empty result means the page sends and the server decides. Meters only go forward, a zero denominator
// is never divided by, and a missing reading is said rather than guessed.
test('P501 a tank and fuel received into it (part 17.04)', () => {
  const tank = { code: 'T1', name: 'Site tank', type: 'STATIC', capacity: '5000', openingLitres: '1000', openingRate: '92.50', projectId: '4', siteId: '' };
  assert.deepEqual(checkTank(tank), {});
  assert.deepEqual(checkTank({ ...tank, code: '', name: ' ', capacity: '0' }), { code: 'codeNeeded', name: 'nameNeeded', capacity: 'capacityNeeded' });
  assert.deepEqual(checkTank({ ...tank, code: 'x'.repeat(31), openingLitres: '6000' }), { code: 'text30', openingLitres: 'openingOver' });
  assert.deepEqual(checkTank({ ...tank, type: 'CARD', capacity: '0', openingLitres: '0' }), {}, 'a fuel card holds no stock');
  assert.deepEqual(checkTank({ ...tank, siteId: '7', projectId: '' }), { siteId: 'siteNeedsProject' });
  const today = '2026-12-09'; const r = { source: 'PUMP', litres: '500', receiptDate: today, billNo: 'HP/2211', rate: '92', pettyRef: '' };
  assert.deepEqual(checkReceipt(r, { today, room: 4000 }), {});
  assert.deepEqual(checkReceipt({ ...r, litres: '0', billNo: '', rate: '' }, { today }), { litres: 'litres', billNo: 'billNeeded', rate: 'rateNeeded' });
  assert.deepEqual(checkReceipt(r, { today, room: 400 }), { litres: 'noRoom' }, 'no more than the room left today');
  assert.deepEqual(checkReceipt({ ...r, receiptDate: '2026-12-01' }, { today, room: 400 }), {}, 'the room is today\'s; an earlier day is the server\'s to judge');
  assert.deepEqual(checkReceipt({ ...r, receiptDate: '2026-12-10' }, { today }), { receiptDate: 'notFuture' });
  assert.deepEqual(checkReceipt({ ...r, receiptDate: '2026-11-01' }, { today, openingDate: '2026-11-15' }), { receiptDate: 'beforeOpening' });
  assert.deepEqual(checkReceipt({ ...r, source: 'GRN', grnNo: '', billNo: '', rate: '' }, { today }), { grnNo: 'grnNeeded' });
});

test('P502 a report period: real days in order and within what the server reports on', () => {
  assert.deepEqual(checkPeriod({ from: '2026-11-01', to: '2026-12-01' }, { maxDays: 92 }), {});
  assert.deepEqual(checkPeriod({ from: '2026-01-01', to: '2026-12-01' }, { maxDays: 92 }), { to: 'period92' });
  assert.deepEqual(checkPeriod({ from: '2026-01-01', to: '2026-12-01' }, { maxDays: 400 }), {});
  assert.deepEqual(checkPeriod({ from: '2026-12-02', to: '2026-12-01' }), { to: 'toBeforeFrom' });
  assert.deepEqual(checkPeriod({ from: '2026-02-30', to: '' }), { from: 'date', to: 'date' });
});

test('P503 explaining a fuel anomaly', () => {
  assert.deepEqual(checkExplain({ reasonCode: 'LEAK', explanation: 'Hose leak fixed' }), {});
  assert.deepEqual(checkExplain({ reasonCode: '', explanation: 'abc' }), { reasonCode: 'reasonCode', explanation: 'explain5' });
  assert.deepEqual(checkExplain({ reasonCode: 'OTHER', explanation: 'short one' }), { explanation: 'explain15' });
  assert.deepEqual(checkExplain({ reasonCode: 'LEAK', explanation: 'x'.repeat(501) }), { explanation: 'text500' });
});

test('P505 a preventive maintenance plan (part 17.05)', () => {
  const p = { code: 'OIL', task: 'Engine oil change', target: 'class', classItemId: '3', equipmentId: '', interval: '250', warnBefore: '30' };
  assert.deepEqual(checkPlan(p), {});
  assert.deepEqual(checkPlan({ ...p, code: '', task: 'ab', classItemId: '', interval: '0', warnBefore: '-1' }), { code: 'codeNeeded', task: 'task3', classItemId: 'classItem', interval: 'intervalNeeded', warnBefore: 'qty3' });
  assert.deepEqual(checkPlan({ ...p, target: 'machine', equipmentId: '' }), { equipmentId: 'machine' });
  assert.deepEqual(checkPlan({ ...p, interval: '0.0001' }), { interval: 'qty3' });
});

test('P506 a job card, its spares, the work closed and a warranty claim', () => {
  const j = { equipmentId: '9', type: 'BREAKDOWN', pm: [], complaint: 'Hydraulic leak', diagnosis: '', mechanic: '', externalRef: '', labourHrs: '', externalCost: '' };
  assert.deepEqual(checkJob(j), {});
  assert.deepEqual(checkJob({ ...j, equipmentId: '', complaint: 'ab' }), { equipmentId: 'machine', complaint: 'complaint3' });
  assert.deepEqual(checkJob({ ...j, type: 'PREVENTIVE', complaint: '' }, { dueCount: 2 }), { pmStatusIds: 'pickService' });
  assert.deepEqual(checkJob({ ...j, type: 'PREVENTIVE', complaint: '' }, { dueCount: 0 }), {}, 'nothing due, nothing to tick');
  assert.deepEqual(checkJob({ ...j, labourHrs: '-2', externalCost: '1.005', mechanic: 'x'.repeat(81) }), { labourHrs: 'qty3', externalCost: 'money', mechanic: 'text80' });
  const now = '2026-12-09T12:00';
  assert.deepEqual(checkJobDone({ workDone: 'Seal replaced', meterAtService: '1250', labourHrs: '4', downtimeStart: '2026-12-08T09:00', downtimeEnd: '2026-12-08T13:00' }, { now }), {});
  assert.deepEqual(checkJobDone({ workDone: 'done', meterAtService: '', labourHrs: '', downtimeStart: '2026-12-08T13:00', downtimeEnd: '2026-12-08T09:00' }, { now }), { workDone: 'workDone5', downtimeEnd: 'downtimeOrder' });
  assert.deepEqual(checkJobDone({ workDone: 'Seal replaced', downtimeStart: '2026-12-10T09:00', downtimeEnd: '' }, { now }), { downtimeStart: 'notFuture' });
  assert.deepEqual(checkJobDone({ workDone: 'Seal replaced', meterAtService: '-1' }, { now }), { meterAtService: 'qty3' }, 'a meter is never below zero');
  assert.deepEqual(checkSpare({ itemId: '1', storeId: '2', qty: '3' }), {});
  assert.deepEqual(checkSpare({ itemId: '', storeId: '', qty: '0' }), { itemId: 'item', storeId: 'store', qty: 'qtyNeeded' });
  assert.deepEqual(checkSpareReturn({ qty: '2', reason: 'Not used' }, { max: 2 }), {});
  assert.deepEqual(checkSpareReturn({ qty: '3', reason: 'no' }, { max: 2 }), { qty: 'overIssued', reason: 'reason3' });
  assert.deepEqual(checkSpareReturn({ qty: '', reason: 'Not used' }, { max: 0 }), { qty: 'qtyNeeded' });
  assert.deepEqual(checkWarranty({ claimRef: 'WC/1', claimAmount: '2500' }), {});
  assert.deepEqual(checkWarranty({ claimRef: 'W', claimAmount: '' }), { claimRef: 'claimRef', claimAmount: 'amountNeeded' });
  assert.deepEqual(checkWarranty({ claimRef: 'WC/1', claimAmount: '-5' }), { claimAmount: 'money' });
});

test('P507 a hire agreement (part 17.06)', () => {
  const a = { direction: 'OUT', equipmentId: '9', partnerId: '5', rate: '1000', minGuarantee: '100', mobCharge: '', demobCharge: '', gstPct: '18', from: '2026-12-01', to: '2027-01-08' };
  assert.deepEqual(checkAgreement(a), {});
  assert.deepEqual(checkAgreement({ ...a, equipmentId: '', partnerId: '', rate: '0', gstPct: '120', to: '2026-11-01' }), { equipmentId: 'machine', partnerId: 'partner', rate: 'rateNeeded', gstPct: 'pct100', to: 'toBeforeFrom' });
  assert.deepEqual(checkAgreement({ ...a, direction: 'INTERNAL', partnerId: '', gstPct: '999' }), {}, 'internal hire has no party and no GST');
  assert.deepEqual(checkAgreement({ ...a, rate: '10.005', minGuarantee: '-1', mobCharge: 'x' }), { rate: 'money', minGuarantee: 'qty3', mobCharge: 'money' });
});

test('P508 a hire bill for a period that has ended', () => {
  const today = '2026-12-09'; const b = { agreementId: '3', periodFrom: '2026-11-29', periodTo: '2026-12-04', disputeHrs: '', disputeReason: '' };
  assert.deepEqual(checkBill(b, { today }), {});
  assert.deepEqual(checkBill({ ...b, agreementId: '', periodTo: '2026-12-10' }, { today }), { agreementId: 'agreement', periodTo: 'periodNotEnded' });
  assert.deepEqual(checkBill({ ...b, periodTo: '2026-11-01' }, { today }), { periodTo: 'toBeforeFrom' });
  assert.deepEqual(checkBill({ ...b, disputeHrs: '-4' }, { today }), { disputeReason: 'disputeReason' });
  assert.deepEqual(checkBill({ ...b, disputeHrs: '0' }, { today }), {}, 'no dispute, no reason');
  assert.deepEqual(checkBill({ ...b, disputeHrs: '1.0001', disputeReason: 'Idle hours' }, { today }), { disputeHrs: 'disputeHrs' });
  assert.deepEqual(checkBill({ ...b, periodTo: '2026-12-10' }), {}, 'without today the server judges the period');
});

test('P509-P510 the comparison and the tower take periods of up to 800 days', () => {
  assert.deepEqual(checkPeriod({ from: '2026-06-13', to: '2026-12-09' }, { maxDays: 800 }), {});
  assert.deepEqual(checkPeriod({ from: '2024-01-01', to: '2026-12-09' }, { maxDays: 800 }), { to: 'period800' });
});
