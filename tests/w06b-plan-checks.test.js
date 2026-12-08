import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkBaseline, checkCapacity, checkConstraint, checkGanttActivity, checkGanttLink, checkImportFile, checkNear, checkQualityLimits, checkRecord, checkWeekly, checkWindow } from '../src/client/modules/plan/checks.js';

// P371-P380: the checks the planning pages say before anything is sent mirror the server's (plan/validators.js parts 13.02 to 13.04). Each returns the field and a key the page words; an empty
// result means the page sends and the server decides (the CPM pass, loops, the calendar and its holidays, the critical path, readiness, PPC and who may act).
test('P371 the near-critical threshold', () => {
  assert.deepEqual(checkNear('5'), {});
  assert.deepEqual(checkNear('0'), {});
  assert.deepEqual(checkNear('100'), {});
  for (const bad of ['', '-1', '101', '2.5', 'ten']) assert.deepEqual(checkNear(bad), { near: 'near' }, bad);
});

test('P372 a Gantt activity added or edited and a link', () => {
  assert.deepEqual(checkGanttActivity({ name: 'Pour the raft', type: 'TASK', duration: '4' }), {});
  assert.deepEqual(checkGanttActivity({ name: 'Handover', type: 'MILESTONE', duration: '' }), {}, 'a milestone has no duration to check');
  assert.deepEqual(checkGanttActivity({ name: 'P', type: 'TASK', duration: '5001' }), { name: 'activityName', duration: 'ganttDuration' });
  assert.deepEqual(checkGanttActivity({ name: 'Pour', type: 'TASK', duration: '' }), { duration: 'ganttDuration' }, 'a new task needs its days');
  assert.deepEqual(checkGanttActivity({ name: 'Pour', type: 'TASK', duration: '1.5' }), { duration: 'ganttDuration' });
  assert.deepEqual(checkGanttActivity({ name: '', type: 'TASK', duration: '', start: '2026-12-10', finish: '2026-12-08' }, { edit: true }), { finish: 'finishBeforeStart' }, 'an edit leaves an empty name alone, not a finish before its start');
  assert.deepEqual(checkGanttActivity({ name: 'Pour', type: 'TASK', duration: '3', start: '10/12/2026' }, { edit: true }), { start: 'date' });
  assert.deepEqual(checkGanttLink({ otherId: '12', lag: '-2' }), {});
  assert.deepEqual(checkGanttLink({ otherId: '', lag: '1000' }), { otherId: 'pred', lag: 'ganttLag' });
  assert.deepEqual(checkGanttLink({ otherId: '3', lag: '' }), {}, 'no lag is no lag');
});

test('P373 the histogram window and availability', () => {
  assert.deepEqual(checkWindow('', ''), {});
  assert.deepEqual(checkWindow('2026-12-01', '2026-12-31'), {});
  assert.deepEqual(checkWindow('2026-12-31', '2026-12-01'), { to: 'toBeforeFrom' });
  assert.deepEqual(checkWindow('31-12-2026', 'x'), { from: 'date', to: 'date' });
  const ok = { itemId: '', trade: 'Mason', qtyPerDay: '12.5', from: '2026-12-01', to: '2026-12-31', reason: 'Two gangs from the new contractor' };
  assert.deepEqual(checkCapacity(ok), {});
  assert.deepEqual(checkCapacity({ ...ok, trade: '', itemId: '7' }), {}, 'an item instead of a trade');
  assert.deepEqual(checkCapacity({ ...ok, trade: ' ', qtyPerDay: '0', to: '2026-11-01', reason: 'why' }), { trade: 'itemOrTrade', qtyPerDay: 'qtyAbove', to: 'toBeforeFrom', reason: 'reason' });
  assert.deepEqual(checkCapacity({ ...ok, qtyPerDay: '1.2345' }), { qtyPerDay: 'qtyAbove' }, 'three decimals at most');
  assert.deepEqual(checkCapacity({ ...ok, from: '', to: '' }), { from: 'date', to: 'date' });
});

test('P375 a planning file read', () => {
  assert.deepEqual(checkImportFile({ scheduleId: 4, file: { name: 'tower.xml' } }), {});
  assert.deepEqual(checkImportFile({ scheduleId: null, file: null }), { scheduleId: 'schedule', file: 'file' });
  assert.deepEqual(checkImportFile({ scheduleId: 4, file: { name: `${'x'.repeat(201)}.xer` } }), { file: 'fileName' });
});

test('P376 a baseline created, edited and revised', () => {
  const ok = { scheduleId: 3, name: 'Contract programme', reason: 'Agreed at the kick-off', changeSummary: '', referenceNo: 'LOA-12' };
  assert.deepEqual(checkBaseline(ok), {});
  assert.deepEqual(checkBaseline({ ...ok, scheduleId: null, name: 'CP', reason: 'ok' }), { scheduleId: 'schedule', name: 'name200', reason: 'reason' });
  assert.deepEqual(checkBaseline({ ...ok, changeSummary: 'x'.repeat(2001), referenceNo: 'x'.repeat(81) }), { changeSummary: 'text2000', referenceNo: 'text80' });
  assert.deepEqual(checkBaseline({ revisionType: 'EOT', name: '', reason: 'Extension of 30 days awarded' }, { amend: true }), {}, 'a revision may keep the name');
  assert.deepEqual(checkBaseline({ revisionType: '', name: '', reason: '' }, { amend: true }), { revisionType: 'revision', reason: 'reason' });
  assert.deepEqual(checkBaseline({ name: 'Contract programme', reason: '' }, { edit: true }), {}, 'an edit need not repeat the reason');
});

test('P377 the quality limits', () => {
  assert.deepEqual(checkQualityLimits({ highFloat: '44', longDuration: '44', tolerance: '5' }), {});
  assert.deepEqual(checkQualityLimits({ highFloat: '1', longDuration: '2000', tolerance: '0.5' }), {});
  assert.deepEqual(checkQualityLimits({ highFloat: '0', longDuration: '2001', tolerance: '101' }), { highFloat: 'limitDays', longDuration: 'limitDays', tolerance: 'tolerance' });
  assert.deepEqual(checkQualityLimits({ highFloat: '4.5', longDuration: '', tolerance: '' }), { highFloat: 'limitDays', longDuration: 'limitDays', tolerance: 'tolerance' });
});

test('P378 and P379 a constraint', () => {
  const ok = { activityId: '9', type: 'PERMIT', description: 'Hot work permit', owner: 'se', dueDate: '2026-12-12' };
  assert.deepEqual(checkConstraint(ok), {});
  assert.deepEqual(checkConstraint({ ...ok, owner: '', dueDate: '' }), {}, 'owner and due date are optional');
  assert.deepEqual(checkConstraint({ activityId: '', type: '', description: 'ab', owner: 'x'.repeat(61), dueDate: '12/12' }), { activityId: 'activity', type: 'conType', description: 'description500', owner: 'text60', dueDate: 'date' });
  assert.deepEqual(checkConstraint({ ...ok, activityId: '' }, { edit: true }), {}, 'an edit keeps its activity');
});

test('P380 a weekly plan and its record', () => {
  const ok = { scheduleId: 2, weekStart: '2026-12-07', note: '', items: [{ activityId: 5, committedQty: '50' }, { activityId: 6, committedQty: '0.125' }] };
  assert.deepEqual(checkWeekly(ok), {});
  assert.deepEqual(checkWeekly({ ...ok, scheduleId: null, weekStart: '', items: [] }), { scheduleId: 'schedule', weekStart: 'date', items: 'commitOne' });
  assert.deepEqual(checkWeekly({ ...ok, items: [{ activityId: 5, committedQty: '50' }, { activityId: 6, committedQty: '0' }] }), { items: 'qtyAbove', row: '1' }, 'the first wrong row is named');
  assert.deepEqual(checkWeekly({ ...ok, note: 'x'.repeat(1001) }), { note: 'text1000' });
  assert.deepEqual(checkRecord({ 11: { completedQty: '50' }, 12: { completedQty: '' } }), {});
  assert.deepEqual(checkRecord({ 11: { completedQty: '-1' } }), { items: 'qty', row: '11' });
  assert.deepEqual(checkRecord({ 11: { completedQty: '2.0001' } }), { items: 'qty', row: '11' });
});
