import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAssumptions, checkDiscount, checkReview } from '../src/client/modules/est/checks.js';
import { checkAmend, checkChange, checkClauses, checkFromAward, checkMeeting, checkMilestone, checkMove, checkNode, wizardProblems } from '../src/client/modules/proj/checks.js';

// P301-P310: the checks the estimate review, the bid price and the project master pages say before anything is sent mirror the server's (est/validators.js, proj/validators.js, project.js, baseline.js,
// structure.js). Each returns the field and a key the page words; an empty result means the page sends and the server decides.

test('P302 the discount and its reason', () => {
  assert.deepEqual(checkDiscount({ discountPct: '0', discountReason: '' }), {});
  assert.deepEqual(checkDiscount({ discountPct: '2.5', discountReason: 'Strategic client, repeat work' }), {});
  assert.deepEqual(checkDiscount({ discountPct: '2.5', discountReason: 'cheap' }), { discountReason: 'discountReason' });
  assert.deepEqual(checkDiscount({ discountPct: '' }), { discountPct: 'discount' });
  assert.deepEqual(checkDiscount({ discountPct: '100.01' }), { discountPct: 'discount' });
  assert.deepEqual(checkDiscount({ discountPct: '-1' }), { discountPct: 'discount' });
  assert.deepEqual(checkDiscount({ discountPct: '1.234' }), { discountPct: 'discount' });
  assert.deepEqual(checkDiscount({ discountPct: '100', discountReason: 'Full write-off agreed' }), {});
});

test('P301 a review note, a return and an approval', () => {
  assert.deepEqual(checkReview({ verdict: 'NOTE', comments: 'ok', checked: [], items: 3 }), { comments: 'comments' });
  assert.deepEqual(checkReview({ verdict: 'RETURN', comments: 'Rates of steel are stale', checked: [], items: 3 }), {});
  assert.deepEqual(checkReview({ verdict: 'APPROVE', comments: '', checked: ['a', 'b'], items: 3 }), { checked: 'checklist' });
  assert.deepEqual(checkReview({ verdict: 'APPROVE', comments: '', checked: ['a', 'b', 'c'], items: 3 }), {});
});

test('P301 the register of assumptions', () => {
  assert.deepEqual(checkAssumptions([{ text: 'Water and power by client' }, { text: 'ab' }, { text: ' ' }]), { 'lines.1.text': 'assumption', 'lines.2.text': 'assumption' });
  assert.deepEqual(checkAssumptions([{ text: 'x'.repeat(1001) }]), { 'lines.0.text': 'assumption' });
  assert.deepEqual(checkAssumptions([]), {});
});

test('P306, P308 key clauses: half a clause is said, an empty one is left out', () => {
  assert.deepEqual(checkClauses([{ title: '', summary: '' }, { title: 'LD', summary: '' }, { title: '', summary: 'Paid in 30 days' }, { title: 'Payment', summary: '30 days' }]), { 'clauses.1.summary': 'clauseSummary', 'clauses.2.title': 'clauseTitle' });
});

test('P306 project from award', () => {
  const ok = { code: 'PRJ1', name: 'Tower A', startDate: '2026-12-01', dlpMonths: '12', retentionPct: '5', mobAdvancePct: '10', siteCode: '', lat: '', lng: '', radius: '' };
  assert.deepEqual(checkFromAward(ok), {});
  assert.deepEqual(checkFromAward({ ...ok, code: 'P', name: 'AB', dlpMonths: '121', retentionPct: '101', mobAdvancePct: 'x' }), { 'basics.code': 'code', 'basics.name': 'name', 'contract.dlpMonths': 'dlp', 'contract.retentionPct': 'pct', 'contract.mobAdvancePct': 'pct' });
  assert.deepEqual(checkFromAward({ ...ok, siteCode: 'S1', lat: '17.4', lng: '' }), { 'sites.0.longitude': 'position' });
  assert.deepEqual(checkFromAward({ ...ok, siteCode: 'S1', lat: '17.4', lng: '78.5', radius: '5' }), { 'sites.0.geofenceRadiusM': 'radius' });
  assert.deepEqual(checkFromAward({ ...ok, siteCode: 'S1', lat: '91', lng: '78.5', radius: '100' }), { 'sites.0.latitude': 'lat' });
  assert.deepEqual(checkFromAward(ok, [{ title: 'LD', summary: '' }]), { 'clauses.0.summary': 'clauseSummary' });
});

test('P305 the wizard steps say what each still needs, in order', () => {
  const f = { basics: { code: 'X', name: '', clientPartnerId: null }, contract: { contractType: 'LUMP_SUM', contractValue: '', startDate: '2026-12-10', scheduledCompletion: '2026-12-01', dlpMonths: '12', retentionPct: '5', mobAdvancePct: '0' },
    sites: [{ code: '', name: 'Main', geofenceType: 'CIRCLE', latitude: '17.4', longitude: '', geofenceRadiusM: '5' }], team: { pmUser: '', directorUser: 'dir' }, milestones: [{ code: 'M1', name: 'Start', plannedDate: '' }] };
  assert.deepEqual(wizardProblems('basics', f), [['wz-code', 'code'], ['wz-name', 'name'], ['wz-client', 'client']]);
  assert.deepEqual(wizardProblems('contract', f), [['wz-cvalue', 'value'], ['wz-end', 'datesOrder']]);
  assert.deepEqual(wizardProblems('sites', f), [['wz-site-code-0', 'siteCode:1'], ['wz-site-lng-0', 'siteLng:1'], ['wz-site-radius-0', 'siteRadius:1']]);
  assert.deepEqual(wizardProblems('sites', { ...f, sites: [] }), [['wz-site-add', 'sites']]);
  assert.deepEqual(wizardProblems('team', f), [['wz-pm', 'pm']]);
  assert.deepEqual(wizardProblems('planning', f), [['wz-ms-code-0', 'milestone:1']]);
  assert.deepEqual(wizardProblems('contract', { ...f, contract: { ...f.contract, contractType: 'COST_PLUS', scheduledCompletion: '2027-12-01' } }), []);
});

test('P304 milestones, amendments and moves', () => {
  assert.deepEqual(checkMilestone({ code: '', name: '', plannedDate: '2026-1-1' }), { code: 'msCode', name: 'msName', plannedDate: 'date' });
  assert.deepEqual(checkMilestone({ code: 'M1', name: 'Slab', plannedDate: '2027-01-15' }), {});
  assert.deepEqual(checkAmend({ reason: 'abc' }), { contractValue: 'amendNothing', reason: 'reason5' });
  assert.deepEqual(checkAmend({ contractValue: '12,00,000', reason: 'Variation order 4' }), { contractValue: 'money' });
  assert.deepEqual(checkAmend({ retentionPct: '150', dlpMonths: '200', reason: 'Client letter 12' }), { retentionPct: 'pct', dlpMonths: 'dlp' });
  assert.deepEqual(checkAmend({ revisedCompletion: '2027-06-30', reason: 'Extension of time' }), {});
  assert.deepEqual(checkMove({ picks: [1], items: 2, approval: true, reason: 'short' }), { checklist: 'checklist', reason: 'reason10' });
  assert.deepEqual(checkMove({ picks: [1, 2], items: 2, approval: false, reason: '' }), {});
});

test('P310 a WBS node and a change request', () => {
  assert.deepEqual(checkNode({ code: '', name: 'Substructure', weight: '' }, { isNew: true }), {});
  assert.deepEqual(checkNode({ code: '', name: 'Substructure', weight: '' }, { isNew: false }), { weight: 'weight' });
  assert.deepEqual(checkNode({ code: 'x'.repeat(41), name: ' ', weight: '33.33333' }, { isNew: true }), { name: 'nodeName', code: 'code40', weight: 'weight' });
  assert.deepEqual(checkNode({ code: 'A', name: 'A', weight: '100.0000' }, { isNew: false }), {});
  assert.deepEqual(checkNode({ code: 'A', name: 'A', weight: '100.5' }, { isNew: false }), { weight: 'weight' });
  assert.deepEqual(checkChange('why', [{ op: 'add', name: '', weight: '120' }, { op: 'move', id: '' }, { op: 'weights', id: '4', weight: '' }, { op: 'deactivate', id: '7' }]),
    { reason: 'reason5', 'ops.0.name': 'nodeName', 'ops.0.weight': 'weight', 'ops.1.id': 'node', 'ops.2.weight': 'weight' });
  assert.deepEqual(checkChange('Client added a basement', [{ op: 'add', name: 'Basement', weight: '' }]), {});
});

test('P308 a handover meeting', () => {
  const m = { meetingDate: '2026-12-05', attendees: [{ name: '' }], actions: [{ title: 'Hand over drawings', owner: '', dueDate: '' }, { title: '', owner: '', dueDate: '' }], questions: [] };
  assert.deepEqual(checkMeeting(m), { 'attendees.0.name': 'attendee', 'actions.0.owner': 'actionOwner', 'actions.0.dueDate': 'date' });
  assert.deepEqual(checkMeeting({ ...m, meetingDate: '', attendees: [{ name: 'PM' }], actions: [] }), { meetingDate: 'date' });
  assert.deepEqual(checkMeeting({ ...m, attendees: [{ name: 'PM' }], actions: [{ title: 'Drawings', owner: 'pm', dueDate: '2026-12-20' }] }), {});
});
