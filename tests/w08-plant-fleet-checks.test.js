// Part 17.02: allocations, the Gantt, daily logs, verification, utilisation and fuel (P491-P500) — the page checks said before anything is sent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkCostItem, checkRecommendation, checkAllocation, checkArrive, checkBreakdown, checkDemobilise, checkDip, checkFuelIssue, checkFuelSend, checkLog, checkLogSend, checkMobilise, checkOperator, checkPeriod, checkTransfer } from '../src/client/modules/plant/plant-checks.js';

// P491-P500: the checks the allocation, calendar, log, utilisation and fuel pages make before anything is sent follow what the server refuses (plant/alloc.js acheck, mobilise, arrive, demobilise,
// transfer; logs.js derive and submit; fuel.js issue derive and submit, dip; validators.js; parts 17.02-17.04). Meters only go forward; zero denominators are the server's to leave as a dash.
const TODAY = '2026-12-08';

test('a period: real days in order, and no longer than the report allows', () => {
  assert.deepEqual(checkPeriod({ from: '2026-12-01', to: '2026-12-31' }), {});
  assert.deepEqual(checkPeriod({ from: '2026-12-31', to: '2026-12-01' }), { to: 'toBeforeFrom' });
  assert.deepEqual(checkPeriod({ from: '2026-02-30', to: '' }), { from: 'date', to: 'date' });
  assert.deepEqual(checkPeriod({ from: '2025-01-01', to: '2026-12-01' }, { maxDays: 400 }), { to: 'period400' });
  assert.deepEqual(checkPeriod({ from: '2026-01-01', to: '2026-12-01' }, { maxDays: 400 }), {});
});

test('an allocation: project, machine, real dates in order, a site only with its project, the rate in rupees', () => {
  const ok = { projectId: '1', siteId: '2', equipmentId: '3', fromDate: '2026-12-10', toDate: '2026-12-20', internalRate: '1500.50' };
  assert.deepEqual(checkAllocation(ok), {});
  assert.deepEqual(checkAllocation({ ...ok, internalRate: '' }), {}, 'no rate is a rate of nothing');
  assert.deepEqual(checkAllocation({ projectId: '', siteId: '2', equipmentId: '', fromDate: '', toDate: '2026-12-01', internalRate: '1.005' }),
    { projectId: 'project', siteId: 'siteNeedsProject', equipmentId: 'machine', fromDate: 'date', internalRate: 'money' });
  assert.deepEqual(checkAllocation({ ...ok, toDate: '2026-12-09' }), { toDate: 'toBeforeFrom' });
});

test('sending a machine: the transport lengths, a meter of 3 decimals and a day that has come', () => {
  const ok = { vehicleNo: 'MH12TR0001', trailerNo: '', driverName: 'Raju', gatePassNo: '', dispatchMeter: '1500.5', dispatchedOn: TODAY };
  assert.deepEqual(checkMobilise(ok, { today: TODAY }), {});
  assert.deepEqual(checkMobilise({ ...ok, dispatchMeter: '' }, { today: TODAY }), {}, 'the meter may be read on arrival');
  assert.deepEqual(checkMobilise({ ...ok, vehicleNo: 'V'.repeat(21), dispatchMeter: '-1', dispatchedOn: '2026-12-09' }, { today: TODAY }), { vehicleNo: 'text20', dispatchMeter: 'qty3', dispatchedOn: 'notFuture' });
});

test('the arrival: a meter never below the departure, not before the machine left, checklist notes up to 300', () => {
  const at = { dispatchMeter: 1500, dispatchedOn: '2026-12-05', today: TODAY };
  assert.deepEqual(checkArrive({ arrivalMeter: '1501', arrivedOn: '2026-12-06', checklist: { BRAKES: { note: '' } } }, at), {});
  assert.deepEqual(checkArrive({ arrivalMeter: '1500', arrivedOn: '2026-12-05' }, at), {}, 'an unchanged meter is fine on arrival');
  assert.deepEqual(checkArrive({ arrivalMeter: '1499', arrivedOn: '2026-12-04' }, at), { arrivalMeter: 'meterBack', arrivedOn: 'beforeLeft' });
  assert.deepEqual(checkArrive({ arrivalMeter: '', arrivedOn: '2026-12-09', checklist: { BRAKES: { note: 'n'.repeat(301) } } }, at), { arrivalMeter: 'meterNeeded', arrivedOn: 'notFuture', 'checklist.BRAKES': 'text300' });
  assert.deepEqual(checkArrive({ arrivalMeter: '12.3456', arrivedOn: TODAY }, { today: TODAY }), { arrivalMeter: 'qty3' });
});

test('the departure: a meter never below the arrival, not before the machine arrived, a note up to 300', () => {
  const at = { arrivalMeter: 1501, arrivedOn: '2026-12-06', today: TODAY };
  assert.deepEqual(checkDemobilise({ departureMeter: '1560', departedOn: TODAY, note: '' }, at), {});
  assert.deepEqual(checkDemobilise({ departureMeter: '1400', departedOn: '2026-12-05', note: 'x'.repeat(301) }, at), { departureMeter: 'meterBack', departedOn: 'beforeArrived', note: 'text300' });
  assert.deepEqual(checkDemobilise({ departureMeter: '', departedOn: '' }, at), { departureMeter: 'meterNeeded', departedOn: 'date' });
});

test('a transfer: another project or site, a real day, why in 5 to 300', () => {
  const here = { projectId: 1, siteId: 2 };
  assert.deepEqual(checkTransfer({ toProjectId: '1', toSiteId: '', onDate: TODAY, reason: 'Basement done' }, here), {});
  assert.deepEqual(checkTransfer({ toProjectId: '1', toSiteId: '2', onDate: TODAY, reason: 'Basement done' }, here), { toSiteId: 'samePlace' });
  assert.deepEqual(checkTransfer({ toProjectId: '', toSiteId: '', onDate: '2026-02-30', reason: 'ab' }, here), { toProjectId: 'project', onDate: 'date', reason: 'reason5' });
  assert.deepEqual(checkTransfer({ toProjectId: '3', onDate: '', reason: 'r'.repeat(301) }, here), { reason: 'text300' });
});

test('an operator: the person and real dates in order', () => {
  assert.deepEqual(checkOperator({ pick: 'EMPLOYEE:4', fromDate: '2026-12-01', toDate: '2026-12-31' }), {});
  assert.deepEqual(checkOperator({ pick: '', fromDate: '2026-12-31', toDate: '2026-12-01' }), { personId: 'operator', toDate: 'toBeforeFrom' });
});

test('a daily log: machine and a day that has come, meters forward, hours within a shift and more than nothing, why idle, the unit of work, the operator', () => {
  const ok = { equipmentId: '1', logDate: TODAY, startMeter: '1208', endMeter: '1216', workingHrs: '8', idleHrs: '', breakdownHrs: '', idleReason: '', workQty: '120', workUom: 'm3', fuelLitres: '', fuelRef: '', remarks: '', operator: '' };
  const at = { today: TODAY, shiftHours: 12 };
  assert.deepEqual(checkLog(ok, at), {});
  assert.deepEqual(checkLog({ ...ok, endMeter: '1208', workingHrs: '0', workQty: '', workUom: '' }, at), { workingHrs: 'hoursNeeded' }, 'an untouched set of hours');
  assert.deepEqual(checkLog({ ...ok, endMeter: '1200' }, at), { endMeter: 'endBelowStart' });
  assert.deepEqual(checkLog({ ...ok, workingHrs: '8', idleHrs: '3', breakdownHrs: '2' }, at), { workingHrs: 'shiftTooLong', idleReason: 'idleReason' });
  assert.deepEqual(checkLog({ ...ok, workUom: '' }, at), { workUom: 'workUom' });
  assert.deepEqual(checkLog({ ...ok, logDate: '2026-12-09', startMeter: '', endMeter: '' }, at), { logDate: 'notFuture', startMeter: 'meterNeeded', endMeter: 'meterNeeded' });
  assert.deepEqual(checkLog(ok, { ...at, needsOperator: true }), { operator: 'operatorNeeded' });
  assert.deepEqual(checkLog({ ...ok, equipmentId: '', workingHrs: '1.2345', remarks: 'r'.repeat(301) }, at), { equipmentId: 'machine', workingHrs: 'qty3', remarks: 'text300' });
});

test('sending a log: a flagged reading explained, the meter photograph when asked for, a hired machine signed', () => {
  assert.deepEqual(checkLogSend({ flags: 0, requirePhoto: true, photo: true }), {});
  assert.deepEqual(checkLogSend({ flags: 2, note: 'ok', requirePhoto: true, photo: false, hire: true, signed: false }), { anomalyNote: 'explainFlag', meterPhoto: 'meterPhoto', vendorSignature: 'vendorSign' });
  assert.deepEqual(checkLogSend({ flags: 1, note: 'No permit issued in time' }), {});
});

test('a fuel issue: tank and machine, a time that has come, a meter that never goes back (an unchanged one says why), litres within both tanks', () => {
  const ok = { tankId: '1', equipmentId: '2', issueAt: '2026-12-08T09:30', meterReading: '1222', litres: '150', noAdvanceReason: '', receivedBy: 'Ramesh' };
  const at = { now: '2026-12-08T18:00', lastMeter: 1210, capacity: 400, inTank: 1900 };
  assert.deepEqual(checkFuelIssue(ok, at), {});
  assert.deepEqual(checkFuelIssue({ ...ok, meterReading: '1200' }, at), { meterReading: 'meterBack' });
  assert.deepEqual(checkFuelIssue({ ...ok, meterReading: '1210' }, at), { noAdvanceReason: 'noAdvance' });
  assert.deepEqual(checkFuelIssue({ ...ok, meterReading: '1210', noAdvanceReason: 'Topped up while parked' }, at), {});
  assert.deepEqual(checkFuelIssue({ ...ok, litres: '0' }, at), { litres: 'litres' });
  assert.deepEqual(checkFuelIssue({ ...ok, litres: '450' }, at), { litres: 'overTank' });
  assert.deepEqual(checkFuelIssue({ ...ok, litres: '300' }, { ...at, inTank: 250 }), { litres: 'tankShort' });
  assert.deepEqual(checkFuelIssue({ ...ok, tankId: '', equipmentId: '', issueAt: '2026-12-09T08:00', meterReading: '' }, at), { tankId: 'tank', equipmentId: 'machine', issueAt: 'notFuture', meterReading: 'meterNeeded' });
  assert.deepEqual(checkFuelIssue({ ...ok, issueAt: '08-12-2026' }, { ...at, lastMeter: null }), { issueAt: 'stamp' });
  assert.deepEqual(checkFuelIssue({ ...ok, meterReading: '1210' }, { ...at, lastMeter: null }), {}, 'the first issue of a machine has no earlier meter');
});

test('sending a fuel issue: the photograph of the meter and pump and who received it', () => {
  assert.deepEqual(checkFuelSend({ photo: true, receivedBy: 'Ramesh' }), {});
  assert.deepEqual(checkFuelSend({ photo: false, receivedBy: ' ' }), { photo: 'pumpPhoto', receivedBy: 'receivedBy' });
});

test('a dip: the tank, a day that has come and not before the tank opened, litres up to the capacity', () => {
  const ok = { tankId: '1', dipDate: TODAY, dipLitres: '1850.5', note: '' };
  assert.deepEqual(checkDip(ok, { today: TODAY, capacity: 5000, openingDate: '2026-11-28' }), {});
  assert.deepEqual(checkDip({ ...ok, dipLitres: '5001' }, { today: TODAY, capacity: 5000 }), { dipLitres: 'overCapacity' });
  assert.deepEqual(checkDip({ ...ok, dipDate: '2026-11-20' }, { today: TODAY, openingDate: '2026-11-28' }), { dipDate: 'beforeOpening' });
  assert.deepEqual(checkDip({ tankId: '', dipDate: '2026-12-09', dipLitres: '', note: 'n'.repeat(301) }, { today: TODAY }), { tankId: 'tank', dipDate: 'notFuture', dipLitres: 'litresNeeded', note: 'text300' });
});

test('a breakdown: the machine and what happened in 5 to 500', () => {
  assert.deepEqual(checkBreakdown({ equipmentId: '1', description: 'Boom cylinder leaking' }), {});
  assert.deepEqual(checkBreakdown({ equipmentId: '', description: 'oil' }), { equipmentId: 'machine', description: 'happened5' });
});

test('monthly cost accepts zero and an open end, and rejects invalid currency and dates', () => {
  const item = { monthlyAmount: '0', from: TODAY, to: '' };
  assert.deepEqual(checkCostItem(item), {});
  assert.deepEqual(checkCostItem({ ...item, monthlyAmount: '' }), { monthlyAmount: 'amountNeeded' });
  assert.deepEqual(checkCostItem({ ...item, monthlyAmount: '-1', to: '2026-01-01' }), { monthlyAmount: 'money', to: 'toBeforeFrom' });
});

test('a replacement recommendation trims the reason and accepts an omitted estimate', () => {
  assert.deepEqual(checkRecommendation({ reason: 'Replace this machine', estValue: '' }), {});
  assert.deepEqual(checkRecommendation({ reason: '  too short  ', estValue: '2.123' }), { reason: 'reason10', estValue: 'money' });
});
