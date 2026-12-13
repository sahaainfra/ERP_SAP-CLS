import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkBoqLine, checkBoqVersion, checkComm, checkImport, checkLocation, checkNorms, checkQty, checkSplits, checkStakeholder, checkTeam, checkWorkPackage } from '../src/client/modules/proj/checks.js';

// Parts 10.03–10.05 (briefs P311–P320).
// P311-P320: the checks the locations, work package, BOQ, team and stakeholder pages say before anything is sent mirror the server's (proj/validators.js parts 10.03 to 10.05, boq.js and team.js).
// Each returns the field and a key the page words; an empty result means the page sends and the server decides.

test('P311 a location', () => {
  assert.deepEqual(checkLocation({ code: 'TW-A', name: 'Tower A', chainageFrom: '', chainageTo: '' }), {});
  assert.deepEqual(checkLocation({ code: ' ', name: '', chainageFrom: '', chainageTo: '' }), { code: 'codeGiven', name: 'nameGiven' });
  assert.deepEqual(checkLocation({ code: 'x'.repeat(41), name: 'Long', chainageFrom: '1.5', chainageTo: '-3' }), { code: 'code40', chainageFrom: 'metres', chainageTo: 'metres' });
  assert.deepEqual(checkLocation({ code: 'CH', name: 'km 5 to 0', chainageFrom: '5000', chainageTo: '0' }), { chainageTo: 'chainageOrder' });
  assert.deepEqual(checkLocation({ code: 'CH', name: 'km 0 to 5', chainageFrom: '0', chainageTo: '5000' }), {});
});

test('P313 a work package', () => {
  assert.deepEqual(checkWorkPackage({ code: 'WP-1', name: 'Finishes', wbsIds: [1, 2] }), {});
  assert.deepEqual(checkWorkPackage({ code: '', name: ' ', wbsIds: Array.from({ length: 501 }, (_, i) => i + 1) }), { code: 'codeGiven', name: 'nameGiven', wbsIds: 'tooMany' });
});

test('P314 a new BOQ version', () => {
  assert.deepEqual(checkBoqVersion({ projectId: '', name: '', from: 'AWARD' }), { projectId: 'project', name: 'nameGiven' });
  assert.deepEqual(checkBoqVersion({ projectId: '4', name: 'Contract BOQ', from: 'VERSION', sourceVersionId: '' }), { sourceVersionId: 'sourceVersion' });
  assert.deepEqual(checkBoqVersion({ projectId: '4', name: 'Contract BOQ', from: 'VERSION', sourceVersionId: '9' }), {});
});

test('P315 a BOQ line and a change of quantity', () => {
  assert.deepEqual(checkBoqLine({ kind: 'ITEM', itemCode: 'NS-1', description: 'Dewatering', uom: 'LS', qty: '1', rate: '50000' }), {});
  assert.deepEqual(checkBoqLine({ kind: 'ITEM', itemCode: '', description: '', uom: 'x'.repeat(21), qty: 'ten', rate: '1,000' }), { itemCode: 'itemCode', description: 'description', uom: 'uom', qty: 'number', rate: 'number' });
  assert.deepEqual(checkBoqLine({ kind: 'BILL', itemCode: 'B1', description: 'Bill 1', qty: 'ignored' }), {});
  assert.deepEqual(checkQty('1250.5'), {});
  assert.deepEqual(checkQty('-4'), { qty: 'number' });
  assert.deepEqual(checkQty(''), { qty: 'number' });
});

test('P316 the first step of the import', () => {
  assert.deepEqual(checkImport({ projectId: '', rows: 0, name: '' }), { projectId: 'project', text: 'rows' });
  assert.deepEqual(checkImport({ projectId: '4', rows: 4, name: 'x'.repeat(201) }), { name: 'name200' });
  assert.deepEqual(checkImport({ projectId: '4', rows: 4, name: 'Client BOQ' }), {});
});

test('P317 splits and norms', () => {
  assert.deepEqual(checkSplits([{ wbsId: '1', qty: '60' }, { wbsId: '2', qty: '35' }], { qty: '95' }), {});
  assert.deepEqual(checkSplits([{ wbsId: '1', qty: '60' }, { wbsId: '2', qty: '30' }], { qty: '95' }), { sum: 'splitSum' });
  assert.deepEqual(checkSplits([{ wbsId: '', qty: 'x' }], { qty: '95', frozen: true, reason: 'no' }), { 'splits.0.wbsId': 'node', 'splits.0.qty': 'number', sum: 'splitSum', reason: 'reason5' });
  assert.deepEqual(checkSplits([], { qty: '95' }), {});
  assert.deepEqual(checkNorms([{ description: 'Excavator 1.0 cum', uom: 'HR', qtyPerUnit: '0.05', wastagePct: '' }]), {});
  assert.deepEqual(checkNorms([{ description: '', uom: '', qtyPerUnit: '', wastagePct: '2%' }], { frozen: true, reason: '' }), { 'norms.0.description': 'description', 'norms.0.uom': 'uom', 'norms.0.qtyPerUnit': 'number', 'norms.0.wastagePct': 'number', reason: 'reason5' });
});

test('P319 a team request', () => {
  const ok = { username: 'qs1', projectRole: 'QS', fromDate: '2026-12-07', toDate: '', reason: 'The quantity surveyor' };
  assert.deepEqual(checkTeam(ok), {});
  assert.deepEqual(checkTeam({ username: '', projectRole: '', fromDate: '', toDate: '', reason: 'why' }), { username: 'person', projectRole: 'role', fromDate: 'date', reason: 'reason5' });
  assert.deepEqual(checkTeam({ ...ok, toDate: '2026-12-01' }), { toDate: 'datesOrder' });
});

test('P320 a stakeholder and a line of the communication matrix', () => {
  assert.deepEqual(checkStakeholder({ organisation: 'Public Works Department', name: 'A. Joshi', email: 'a.joshi@pwd.example', phone: '' }), {});
  assert.deepEqual(checkStakeholder({ organisation: '', name: '', email: 'not-an-email', phone: '9'.repeat(31) }), { organisation: 'organisation', name: 'nameGiven', email: 'email', phone: 'phone' });
  assert.deepEqual(checkComm({ info: 'Weekly progress report', audience: '' }), {});
  assert.deepEqual(checkComm({ info: ' ', audience: 'x'.repeat(161) }), { info: 'info', audience: 'audience' });
});
