import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkComment, checkDeliverable, checkHold, checkResubmit, checkRfi, checkRfiAnswer, checkSubResponse, checkSubmittal, checkVdr } from '../src/client/modules/engg/checks.js';

// P341-P350: the checks the RFI, submittal, deliverable and vendor document pages say before anything is sent mirror the server's (engg/validators.js parts 11.02 to 11.04; engg/submittals.js for the
// comments of codes B, C and D). Each returns the field and a key the page words; an empty result means the page sends and the server decides.
test('P342 and P343 an RFI and its question', () => {
  const ok = { projectId: '4', subject: 'Sleeve clashes with beam B12', question: 'Where do the bars of beam B12 go?', requiredBy: '2026-12-20' };
  assert.deepEqual(checkRfi(ok), {});
  assert.deepEqual(checkRfi({ projectId: '', subject: 'Sl', question: 'Where?', requiredBy: '20/12/2026' }), { projectId: 'project', subject: 'subject', question: 'question', requiredBy: 'date' });
  assert.deepEqual(checkRfi({ ...ok, projectId: '' }, false), {});
});

test('P342 an RFI response', () => {
  assert.deepEqual(checkRfiAnswer({ text: 'Move the sleeve 300 mm', costImpact: '25000.50', timeImpactDays: '4' }), {});
  assert.deepEqual(checkRfiAnswer({ text: 'Move the sleeve', costImpact: '', timeImpactDays: '' }), {});
  assert.deepEqual(checkRfiAnswer({ text: 'Move', costImpact: '25,000', timeImpactDays: '2.5' }), { text: 'answer', costImpact: 'money', timeImpactDays: 'days' });
  assert.deepEqual(checkRfiAnswer({ text: 'Move the sleeve', costImpact: '25000.505', timeImpactDays: '3651' }), { costImpact: 'money', timeImpactDays: 'days' });
});

test('P344 a new submittal and P345 its response and resubmission', () => {
  const ok = { projectId: '4', title: 'OPC 53 grade cement', needDate: '2027-02-01', leadTimeDays: '21', reviewDays: '14' };
  assert.deepEqual(checkSubmittal(ok), {});
  assert.deepEqual(checkSubmittal({ projectId: '', title: 'OP', needDate: '1 Feb', leadTimeDays: '-1', reviewDays: '366' }), { projectId: 'project', title: 'title', needDate: 'date', leadTimeDays: 'leadDays', reviewDays: 'reviewDays' });
  assert.deepEqual(checkSubResponse({ code: 'A', text: '' }), {});
  for (const code of ['B', 'C', 'D']) assert.deepEqual(checkSubResponse({ code, text: ' ' }), { text: 'commentWhy' });
  assert.deepEqual(checkSubResponse({ code: 'C', text: 'Add the test certificate' }), {});
  assert.deepEqual(checkResubmit('Certificate added'), {});
  assert.deepEqual(checkResubmit('done'), { changeNote: 'changeNote' });
});

test('P348 a new deliverable and P349 its comments and holds', () => {
  const ok = { projectId: '4', deliverableNo: 'STR-001', title: 'Pier cap calculation', weight: '100', planIfr: '2026-12-01', planIfa: '', planIfc: '', planAsbuilt: '' };
  assert.deepEqual(checkDeliverable(ok), {});
  assert.deepEqual(checkDeliverable({ ...ok, projectId: '', deliverableNo: 'S', title: 'Pi', weight: '0', planIfa: '12/2026' }), { projectId: 'project', deliverableNo: 'deliverableNo', title: 'title', weight: 'weight', planIfa: 'date' });
  assert.deepEqual(checkDeliverable({ ...ok, weight: '12.5' }), { weight: 'weight' });
  assert.deepEqual(checkComment({ revision: 'A', comment: 'Show the load path' }), {});
  assert.deepEqual(checkComment({ revision: '', comment: 'Load' }), { revision: 'revision', comment: 'comment' });
  assert.deepEqual(checkHold({ description: 'Bearing vendor data' }), {});
  assert.deepEqual(checkHold({ description: 'Data' }), { description: 'holdWhy' });
});

test('P350 a vendor document requirement', () => {
  const ok = { projectId: '4', poRef: 'PO-2001', vendor: 'Kirloskar Pumps', title: 'GA drawing of the pump', dueDate: '2026-12-21' };
  assert.deepEqual(checkVdr(ok), {});
  assert.deepEqual(checkVdr({ projectId: '', poRef: ' ', vendor: 'K', title: 'GA', dueDate: '' }), { projectId: 'project', poRef: 'po', vendor: 'vendor', title: 'title', dueDate: 'date' });
});
