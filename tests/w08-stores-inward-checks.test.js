import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAck, checkGrn, checkGrnAmend, checkInspection, checkInward, checkIssue, checkPass, checkRtv, checkVerify, checkWeighment } from '../src/client/modules/inv/inv-checks.js';

// Parts 16.02 and on (P451-P460): the checks the gate, receipt and issue pages make before anything is sent follow what the server refuses (inv/validators.js, gate.js, grn.js, issue.js; parts 16.02-16.04).

const entry = { siteId: '3', vehicleNo: 'MH12AB1234', driverName: 'Ramesh', driverPhone: '', transporter: '', challanNo: '', challanKg: '', ewayBillNo: '', materialDesc: 'Cement' };

test('a vehicle at the gate: site, vehicle number, driver, phone, challan weight, material', () => {
  assert.deepEqual(checkInward(entry), {});
  assert.deepEqual(checkInward({ ...entry, siteId: '' }), { siteId: 'site' });
  assert.deepEqual(checkInward({ ...entry, siteId: '' }, { editing: true }), {});
  assert.deepEqual(checkInward({ ...entry, vehicleNo: 'MH1' }), { vehicleNo: 'vehicle' });
  assert.deepEqual(checkInward({ ...entry, vehicleNo: 'MH 12/AB' }), { vehicleNo: 'vehicle' });
  assert.deepEqual(checkInward({ ...entry, vehicleNo: 'MH 12 AB 1234' }), {});
  assert.deepEqual(checkInward({ ...entry, driverName: 'R' }), { driverName: 'driver' });
  assert.deepEqual(checkInward({ ...entry, driverPhone: '98765' }), { driverPhone: 'phone' });
  assert.deepEqual(checkInward({ ...entry, driverPhone: '+919876543210' }), {});
  assert.deepEqual(checkInward({ ...entry, challanKg: '0' }), { challanKg: 'weight' });
  assert.deepEqual(checkInward({ ...entry, challanKg: '20000.0005' }), { challanKg: 'weight' });
  assert.deepEqual(checkInward({ ...entry, challanKg: '20000.5' }), {});
  assert.deepEqual(checkInward({ ...entry, materialDesc: 'ab' }), { materialDesc: 'material' });
  assert.deepEqual(checkInward({ ...entry, ewayBillNo: 'x'.repeat(21) }), { ewayBillNo: 'text20' });
});

test('a weighment: gross or tare, the tare under the gross', () => {
  assert.deepEqual(checkWeighment({ grossKg: '', tareKg: '' }), { grossKg: 'grossOrTare' });
  assert.deepEqual(checkWeighment({ grossKg: '28000', tareKg: '' }), {});
  assert.deepEqual(checkWeighment({ grossKg: '', tareKg: '7000' }), {});
  assert.deepEqual(checkWeighment({ grossKg: '28000', tareKg: '28000' }), { tareKg: 'tareBelowGross' });
  assert.deepEqual(checkWeighment({ grossKg: '-1', tareKg: '' }), { grossKg: 'weight' });
  assert.deepEqual(checkWeighment({ grossKg: '28000', tareKg: '7000', deviceRef: 'x'.repeat(61) }), { deviceRef: 'text60' });
});

test('a pass code read at the gate: 6 to 60, and the vehicle when given', () => {
  assert.deepEqual(checkVerify({ code: 'GP:1' }), { code: 'passCode' });
  assert.deepEqual(checkVerify({ code: 'GP:0123456789ABCDEF0123' }), {});
  assert.deepEqual(checkVerify({ code: 'GP:0123456789ABCDEF0123', vehicleNo: 'AB' }), { vehicleNo: 'vehicle' });
});

const pass = { siteId: '3', type: 'RETURNABLE', expectedReturn: '2026-12-15', vendorId: '', vehicleNo: '', driverName: '', destination: 'Workshop', purpose: 'Repair', items: [{ description: 'Bar bender', qty: '1', uom: 'nos' }] };

test('a gate pass: return date not before today, a vendor for a vendor return, destination, purpose, the items', () => {
  const today = '2026-12-08';
  assert.deepEqual(checkPass(pass, { today }), {});
  assert.deepEqual(checkPass({ ...pass, expectedReturn: '' }, { today }), { expectedReturn: 'returnDate' });
  assert.deepEqual(checkPass({ ...pass, expectedReturn: '2026-12-07' }, { today }), { expectedReturn: 'returnPast' });
  assert.deepEqual(checkPass({ ...pass, type: 'NON_RETURNABLE', expectedReturn: '' }, { today }), {});
  assert.deepEqual(checkPass({ ...pass, type: 'VENDOR_RETURN' }, { today }), { vendorId: 'vendor' });
  assert.deepEqual(checkPass({ ...pass, destination: 'W', purpose: 'go' }, { today }), { destination: 'destination', purpose: 'purpose' });
  assert.deepEqual(checkPass({ ...pass, items: [{ description: 'B', qty: '0', uom: '' }] }, { today }), { 'items.0.description': 'passItem', 'items.0.qty': 'qtyAbove', 'items.0.uom': 'uom' });
  assert.deepEqual(checkPass({ ...pass, items: [] }, { today }), { items: 'passItems' });
  assert.deepEqual(checkPass({ ...pass, siteId: '' }, { today, editing: true }), {});
});

const grnLine = { receivedQty: '', acceptedQty: '', challanQty: '', batchNo: '', heatNo: '', mfgDate: '' };

test('a goods receipt: the store, a counted line, accepted not above received, the manufacture date', () => {
  const today = '2026-12-08';
  const f = { storeId: '4', challanNo: '', invoiceNo: '', lines: [{ ...grnLine, receivedQty: '100', acceptedQty: '90' }, { ...grnLine }] };
  assert.deepEqual(checkGrn(f, { today }), {});
  assert.deepEqual(checkGrn({ ...f, storeId: '' }, { today }), { storeId: 'store' });
  assert.deepEqual(checkGrn({ ...f, storeId: '' }, { today, offline: true }), {});
  assert.deepEqual(checkGrn({ ...f, lines: [{ ...grnLine }] }, { today }), { lines: 'receivedSome' });
  assert.deepEqual(checkGrn({ ...f, lines: [{ ...grnLine, receivedQty: '100', acceptedQty: '101' }] }, { today }), { 'lines.0.acceptedQty': 'acceptedOver' });
  assert.deepEqual(checkGrn({ ...f, lines: [{ ...grnLine, receivedQty: '0' }] }, { today }), { 'lines.0.receivedQty': 'qtyAbove' });
  assert.deepEqual(checkGrn({ ...f, lines: [{ ...grnLine, receivedQty: '', acceptedQty: '5' }] }, { today }), { 'lines.0.receivedQty': 'qtyAbove' });
  assert.deepEqual(checkGrn({ ...f, lines: [{ ...grnLine, receivedQty: '10', mfgDate: '2026-12-09' }] }, { today }), { 'lines.0.mfgDate': 'notFuture' });
  assert.deepEqual(checkGrn({ ...f, lines: [{ ...grnLine, receivedQty: '10.0001' }] }, { today }), { 'lines.0.receivedQty': 'qtyAbove' });
});

test('quality control: passed and failed together not above what waits, at least one given', () => {
  const rows = [{ id: 7, awaitingQc: 90 }, { id: 8, awaitingQc: 0 }];
  assert.deepEqual(checkInspection(rows, {}), { results: 'inspectSome' });
  assert.deepEqual(checkInspection(rows, { 7: { p: '50', f: '40' } }), {});
  assert.deepEqual(checkInspection(rows, { 7: { p: '50', f: '41' } }), { 'results.7': 'inspectOver' });
  assert.deepEqual(checkInspection(rows, { 7: { p: '-1' } }), { 'results.7': 'qtyZero' });
});

test('a return to the vendor: a line chosen, no more than returnable, a reason', () => {
  const rows = [{ id: 7, returnableQty: 50 }];
  assert.deepEqual(checkRtv(rows, { 7: '50' }, 'Damaged bags'), {});
  assert.deepEqual(checkRtv(rows, {}, 'Damaged bags'), { lines: 'returnSome' });
  assert.deepEqual(checkRtv(rows, { 7: '51' }, 'Damaged bags'), { 'lines.7': 'returnOver' });
  assert.deepEqual(checkRtv(rows, { 7: '5' }, 'bad'), { reason: 'reason5' });
});

const issue = { waId: '2', storeId: '4', type: 'OWN_CREW', toKind: 'PERSON', toId: '', toName: 'Mason gang A', receiverUser: '', lines: [{ qty: '20', batchNo: '', chargeRate: '' }, { qty: '', batchNo: '', chargeRate: '' }] };

test('a material issue: work authorisation, store, who receives it, a line, a chargeable rate', () => {
  assert.deepEqual(checkIssue(issue), {});
  assert.deepEqual(checkIssue({ ...issue, waId: '', storeId: '', lines: [] }), { waId: 'wa', storeId: 'store' });
  assert.deepEqual(checkIssue({ ...issue, toName: ' ' }), { toName: 'receiverWho' });
  assert.deepEqual(checkIssue({ ...issue, toKind: 'CREW' }), { toId: 'crew' });
  assert.deepEqual(checkIssue({ ...issue, type: 'SUBCO_FREE', toKind: 'SUBCONTRACTOR' }), { toId: 'subcontractor' });
  assert.deepEqual(checkIssue({ ...issue, lines: [{ qty: '', batchNo: '' }] }), { lines: 'issueSome' });
  assert.deepEqual(checkIssue({ ...issue, lines: [{ qty: '-2', batchNo: '' }] }), { 'lines.0.qty': 'qtyAbove' });
  assert.deepEqual(checkIssue({ ...issue, type: 'SUBCO_CHARGEABLE', toKind: 'SUBCONTRACTOR', toId: '9', lines: [{ qty: '2', batchNo: '', chargeRate: '1.234' }] }), { 'lines.0.chargeRate': 'rate' });
});

test('the receiver acknowledges with six digits, or a name and the signature photo; an amended receipt names the invoice', () => {
  assert.deepEqual(checkAck('OTP', { otp: '12345' }), { otp: 'otp6' });
  assert.deepEqual(checkAck('OTP', { otp: '135790' }), {});
  assert.deepEqual(checkAck('SIGNATURE', { name: 'R', file: null }), { receiverName: 'signatureName', signatureFileId: 'signatureFile' });
  assert.deepEqual(checkAck('SIGNATURE', { name: 'Ramesh', file: {} }), {});
  assert.deepEqual(checkGrnAmend({ invoiceNo: '', reason: 'wrong number' }), { invoiceNo: 'invoiceNo' });
  assert.deepEqual(checkGrnAmend({ invoiceNo: 'INV-9', reason: 'bad' }), { reason: 'reason5' });
});
