// Part 16.10: custody, reconciliation, wastage, the materials dashboard and the plant register (P481-P490) — the page checks said before anything is sent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkDueDays, checkKeyMaterial, checkMmdPeriod, checkMonth, checkMonths, checkNote, checkReconLines } from '../src/client/modules/inv/inv-checks.js';
import { checkDecision, checkDocument, checkEquipment, checkHire, checkReason, checkRequisition, checkState } from '../src/client/modules/plant/plant-checks.js';

// P481-P490: the checks the custody, reconciliation, materials dashboard and plant pages make before anything is sent follow what the server refuses (inv/assets.js calibration window, mrc.js,
// mmd.js ctx; plant/equipment.js checkFields and submit, alloc.js rcheck and hire, validators.js; parts 16.09-16.11 and 17.01-17.02).

test('the calibration window: blank or a whole number of days 0 to 365', () => {
  assert.deepEqual(checkDueDays(''), {});
  assert.deepEqual(checkDueDays('0'), {});
  assert.deepEqual(checkDueDays('365'), {});
  for (const v of ['366', '-1', '2.5', 'ten']) assert.deepEqual(checkDueDays(v), { days: 'days365' }, v);
});

test('a reconciliation month: a real month that has begun; a range of months in order', () => {
  assert.deepEqual(checkMonth('2026-12', { thisMonth: '2026-12' }), {});
  assert.deepEqual(checkMonth('2027-01', { thisMonth: '2026-12' }), { period: 'monthNotBegun' });
  assert.deepEqual(checkMonth('2026-13', { thisMonth: '2026-12' }), { period: 'month' });
  assert.deepEqual(checkMonths({ from: '', to: '' }), {});
  assert.deepEqual(checkMonths({ from: '2026-05', to: '2026-04' }), { to: 'toBeforeFrom' });
  assert.deepEqual(checkMonths({ from: '2026-5', to: '2026-00' }), { from: 'month', to: 'month' });
});

test('a key material: the item and an allowance of 0 to 100 per cent', () => {
  assert.deepEqual(checkKeyMaterial({ itemId: '4', pct: '5' }), {});
  assert.deepEqual(checkKeyMaterial({ itemId: '', pct: '140' }), { itemId: 'item', defaultWastagePct: 'pct100' });
  assert.deepEqual(checkKeyMaterial({ itemId: '4', pct: '-1' }), { defaultWastagePct: 'pct100' });
});

test('reconciliation lines: a line beyond the allowance has its reason and explanation; a subcontractor\'s wastage who pays and how much; amounts in rupees', () => {
  const lines = [{ id: 1, overAllowed: true }, { id: 2, overAllowed: false }];
  const of = (v) => (l, k) => v[l.id]?.[k] ?? '';
  assert.deepEqual(checkReconLines(lines, of({ 1: { reasonCode: 'SPILLAGE', explanation: 'Torn bags in the rain' } })), {});
  assert.deepEqual(checkReconLines(lines, of({})), { 'lines.0.reasonCode': 'reasonCode', 'lines.0.explanation': 'explain' });
  assert.deepEqual(checkReconLines(lines, of({ 1: { reasonCode: 'SUB_WASTAGE', explanation: 'Subcontractor wasted it' } })), { 'lines.0.recoveryPartyId': 'party', 'lines.0.recoveryAmount': 'recovery' });
  assert.deepEqual(checkReconLines(lines, of({ 1: { reasonCode: 'SUB_WASTAGE', explanation: 'Subcontractor', recoveryPartyId: '9', recoveryAmount: '1200.50' } })), {});
  assert.deepEqual(checkReconLines(lines, of({ 2: { explanation: 'x'.repeat(1001), recoveryAmount: '1.005' }, 1: { reasonCode: 'SPILLAGE', explanation: 'Rain' } })), { 'lines.1.explanation': 'text1000', 'lines.1.recoveryAmount': 'money' });
});

test('a contribution note: 3 to 1000 characters', () => {
  assert.deepEqual(checkNote('ok!'), {});
  assert.deepEqual(checkNote('  a '), { note: 'note3' });
  assert.deepEqual(checkNote('x'.repeat(1001)), { note: 'text1000' });
});

test('the dashboard period: real days in order; with no end, a start not after today', () => {
  assert.deepEqual(checkMmdPeriod({ from: '2026-12-01', to: '' }, { today: '2026-12-08' }), {});
  assert.deepEqual(checkMmdPeriod({ from: '2026-12-13', to: '' }, { today: '2026-12-08' }), { from: 'fromAfterToday' });
  assert.deepEqual(checkMmdPeriod({ from: '2026-12-13', to: '2026-12-31' }, { today: '2026-12-08' }), {});
  assert.deepEqual(checkMmdPeriod({ from: '2026-12-13', to: '2026-12-09' }, { today: '2026-12-08' }), { to: 'toBeforeFrom' });
  assert.deepEqual(checkMmdPeriod({ from: '2026-02-30', to: '' }, { today: '2026-12-08' }), { from: 'date' });
});

test('a reason and a decision: 5 to 1000 characters; a return or rejection says why', () => {
  assert.deepEqual(checkReason('Wrong machine'), {});
  assert.deepEqual(checkReason('abc'), { reason: 'reason5' });
  assert.deepEqual(checkReason('x'.repeat(1001)), { reason: 'text1000' });
  assert.deepEqual(checkDecision('approve', ''), {});
  assert.deepEqual(checkDecision('return', 'no'), { comment: 'reason5' });
  assert.deepEqual(checkDecision('reject', 'Not in the plan'), {});
});

test('a machine: the class, the owner of a hired machine, the year, rupees and litres, a site only with its project, the lengths', () => {
  const ok = { classItemId: '3', ownership: 'OWNED', year: '2024', purchaseValue: '1850000.50', purchaseDate: '2024-03-01', tankCapacity: '300.125', fuelNorm: '3.5', projectId: '1', siteId: '2', assetCode: 'EX-1' };
  assert.deepEqual(checkEquipment(ok, { thisYear: 2026 }), {});
  assert.deepEqual(checkEquipment({ ...ok, year: '2027' }, { thisYear: 2026 }), {});
  assert.deepEqual(checkEquipment({ ...ok, classItemId: '', ownership: 'HIRED', year: '1949', purchaseValue: '1.005', purchaseDate: '2024-02-30', tankCapacity: '-1', fuelNorm: '1.2345', projectId: '' }, { thisYear: 2026 }),
    { classItemId: 'classItem', ownerPartnerId: 'owner', year: 'year', purchaseValue: 'money', purchaseDate: 'date', tankCapacity: 'qty3', fuelNorm: 'qty3', siteId: 'siteNeedsProject' });
  assert.deepEqual(checkEquipment({ ...ok, year: '2028' }, { thisYear: 2026 }), { year: 'year' });
  assert.deepEqual(checkEquipment({ ...ok, assetCode: 'A'.repeat(41), regNo: 'R'.repeat(21), make: 'm'.repeat(81), gpsDeviceId: 'g'.repeat(61), operatorLicenceClass: 'l'.repeat(41) }, { thisYear: 2026 }),
    { assetCode: 'text40', regNo: 'text20', make: 'text80', gpsDeviceId: 'text60', operatorLicenceClass: 'text40' });
  assert.deepEqual(checkEquipment({ ...ok, assetCode: 'EX/01 #2' }, { thisYear: 2026 }), {}, 'any characters the server accepts');
});

test('sending a machine for approval also needs a road vehicle\'s registration, a lifting machine\'s capacity and a fuel norm', () => {
  const ok = { classItemId: '3', ownership: 'OWNED', fuelType: 'DIESEL', fuelNorm: '3.5' };
  assert.deepEqual(checkEquipment(ok, { submit: true }), {});
  assert.deepEqual(checkEquipment({ ...ok, fuelNorm: '' }), {}, 'a draft may wait for the norm');
  assert.deepEqual(checkEquipment({ ...ok, fuelNorm: '0', roadVehicle: true, lifting: true }, { submit: true }), { regNo: 'regNoRoad', capacity: 'capacityLifting', fuelNorm: 'fuelNormNeeded' });
  assert.deepEqual(checkEquipment({ ...ok, fuelType: 'ELECTRIC', fuelNorm: '' }, { submit: true }), {});
});

test('a change of status: the new status, a deployed machine\'s project, a site only with its project, a note up to 500', () => {
  assert.deepEqual(checkState({ state: 'DEPLOYED', projectId: '1', siteId: '2', note: '' }), {});
  assert.deepEqual(checkState({ state: '', projectId: '', siteId: '', note: '' }), { state: 'newState' });
  assert.deepEqual(checkState({ state: 'DEPLOYED', projectId: '', siteId: '2', note: 'x'.repeat(501) }), { projectId: 'deployProject', siteId: 'siteNeedsProject', note: 'text500' });
  assert.deepEqual(checkState({ state: 'IDLE', projectId: '', siteId: '', note: '' }), {});
});

test('a certificate: real dates, the end not before the start, the number and issuer lengths', () => {
  assert.deepEqual(checkDocument({ validFrom: '2026-01-01', validUntil: '2027-01-01', number: 'INS-1', issuer: 'Insurer' }), {});
  assert.deepEqual(checkDocument({ validFrom: '2026-05-01', validUntil: '2026-04-01' }), { validUntil: 'untilBeforeFrom' });
  assert.deepEqual(checkDocument({ validFrom: '2026-02-30', validUntil: '' }), { validFrom: 'date' });
  assert.deepEqual(checkDocument({ number: 'n'.repeat(61), issuer: 'i'.repeat(121) }), { number: 'text60', issuer: 'text120' });
});

test('a requisition: project, class, a whole quantity 1 to 1000, real dates in order, a purpose of 3 to 300, the capacity length, a site only with its project', () => {
  const ok = { projectId: '1', siteId: '', classItemId: '3', qty: '2', fromDate: '2026-12-10', toDate: '2026-12-31', purpose: 'Basement', capacity: '20 t' };
  assert.deepEqual(checkRequisition(ok), {});
  assert.deepEqual(checkRequisition({ ...ok, projectId: '', siteId: '4', classItemId: '', qty: '1.5', fromDate: '', toDate: '2026-02-30', purpose: 'ab', capacity: 'c'.repeat(81) }),
    { projectId: 'project', siteId: 'siteNeedsProject', classItemId: 'classItem', qty: 'qty1000', fromDate: 'date', toDate: 'date', purpose: 'purpose3', capacity: 'text80' });
  assert.deepEqual(checkRequisition({ ...ok, qty: '1001', toDate: '2026-12-01', purpose: 'p'.repeat(301) }), { qty: 'qty1000', toDate: 'toBeforeFrom', purpose: 'text300' });
  assert.deepEqual(checkRequisition({ ...ok, qty: '0' }), { qty: 'qty1000' });
});

test('a hire against a requisition: a whole number up to what is still open, and why', () => {
  assert.deepEqual(checkHire({ qty: '1', reason: 'Own fleet busy' }, { open: 2 }), {});
  assert.deepEqual(checkHire({ qty: '0', reason: 'No hire after all' }, { open: 2 }), {});
  assert.deepEqual(checkHire({ qty: '3', reason: 'ab' }, { open: 2 }), { qty: 'hireQty', reason: 'reason5' });
  assert.deepEqual(checkHire({ qty: '1.5', reason: 'r'.repeat(501) }, { open: 2 }), { qty: 'hireQty', reason: 'text500' });
});
