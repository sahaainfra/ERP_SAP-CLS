import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkCalendar, checkDelay, checkFragnet } from '../src/client/modules/plan/checks.js';
import { checkClose, checkDailyLines, checkDecision, checkDpr, checkFront, checkWa, checkWindow } from '../src/client/modules/site/checks.js';

// P381-P390: the checks the delay, time impact, calendar and site execution pages say before anything is sent mirror the server's (plan/validators.js part 13.05 and 13.01, site/validators.js
// parts 14.01 and 14.02). Each returns the field and a key the page words; an empty result means the page sends and the server decides.
test('P381 a delay recorded or edited', () => {
  const ok = { projectId: '4', title: 'Footing levels changed', startDate: '2026-12-01', endDate: '2026-12-05', description: '', mitigation: '', concurrency: '' };
  assert.deepEqual(checkDelay(ok), {});
  assert.deepEqual(checkDelay({ ...ok, projectId: '', title: 'ab', startDate: '1/12/2026', endDate: '' }), { projectId: 'project', title: 'delayTitle', startDate: 'date', endDate: 'date' });
  assert.deepEqual(checkDelay({ ...ok, endDate: '2026-11-30' }), { endDate: 'toBeforeFrom' });
  assert.deepEqual(checkDelay({ ...ok, projectId: '' }, { edit: true }), {}, 'an edit keeps its project');
  assert.deepEqual(checkDelay({ ...ok, description: 'x'.repeat(4001), mitigation: 'x'.repeat(2001), concurrency: 'x'.repeat(2001) }), { description: 'text4000', mitigation: 'text2000', concurrency: 'text2000' });
  assert.deepEqual(checkDelay({ ...ok, startDate: '2026-12-05', endDate: '2026-12-05' }), {}, 'a one-day delay');
});

test('P382 a fragnet before preview or save', () => {
  const ok = { dataDate: '2026-12-07', acts: [{ code: 'F10', name: 'Redesign footing', duration: '6' }], links: [{ pred: 'A10', succ: 'F10', lag: '0' }] };
  assert.deepEqual(checkFragnet(ok), {});
  assert.deepEqual(checkFragnet({ dataDate: '', acts: [], links: [] }), { dataDate: 'date', acts: 'fragOne', links: 'linkOne' });
  assert.deepEqual(checkFragnet({ ...ok, acts: [{ code: 'F 10', name: 'R', duration: '2.5' }] }), { 'acts.0.code': 'fragCode', 'acts.0.name': 'activityName', 'acts.0.duration': 'genDuration' });
  assert.deepEqual(checkFragnet({ ...ok, acts: [...ok.acts, { code: 'F10', name: 'Again', duration: '1' }] }), { 'acts.1.code': 'fragCodeTwice' });
  assert.deepEqual(checkFragnet({ ...ok, links: [{ pred: 'A10', succ: '', lag: '1000' }] }), { 'links.0.succ': 'fragCode', 'links.0.lag': 'ganttLag' });
  assert.deepEqual(checkFragnet({ ...ok, links: [...ok.links, { pred: '', succ: '', lag: '' }] }), {}, 'an empty link row is left out');
  assert.deepEqual(checkFragnet({ ...ok, links: [{ pred: 'A10', succ: 'F10', lag: '-5' }] }), {}, 'a lead is a negative lag');
});

test('P384 a calendar drafted', () => {
  const ok = { code: 'SIX', name: 'Six-day week', hoursPerDay: '8', week: [true, true, true, true, true, true, false], reason: 'Site works six days', exceptions: [{ date: '2026-12-25', note: 'Christmas' }] };
  assert.deepEqual(checkCalendar(ok), {});
  assert.deepEqual(checkCalendar({ ...ok, code: '', name: 'Ab', hoursPerDay: '25', week: Array(7).fill(false), reason: 'no' }), { code: 'code30', name: 'name120', hoursPerDay: 'hours', week: 'workDay', reason: 'reason' });
  assert.deepEqual(checkCalendar({ ...ok, exceptions: [{ date: '25-12-2026', note: 'x'.repeat(121) }] }), { 'exceptions.0.date': 'date', 'exceptions.0.note': 'text120' });
  assert.deepEqual(checkCalendar({ ...ok, hoursPerDay: '7.5' }), { hoursPerDay: 'hours' }, 'whole hours only');
});

test('P385 a work front added', () => {
  assert.deepEqual(checkFront({ code: 'FA', name: 'Zone A pit' }), {});
  assert.deepEqual(checkFront({ code: '', name: 'Z' }), { code: 'code30', name: 'name120' });
  assert.deepEqual(checkFront({ code: 'x'.repeat(31), name: 'x'.repeat(121) }), { code: 'code30', name: 'name120' });
});

test('P386 a work authorisation raised, edited and closed', () => {
  const ok = { activityId: '7', plannedQty: '10', startTime: '08:00', endTime: '17:00', crewIds: [3], emergency: false, emergencyReason: '', permitRequired: false, permitRef: '', supervisor: '', budgetAmount: '', holdPoints: '' };
  assert.deepEqual(checkWa(ok, { siteId: 2, date: '2026-12-08' }), {});
  assert.deepEqual(checkWa({ ...ok, activityId: '', plannedQty: '0', crewIds: [] }, { siteId: null, date: '' }), { siteId: 'site', planDate: 'date', activityId: 'activity', plannedQty: 'qtyAbove', crews: 'crew' });
  assert.deepEqual(checkWa({ ...ok, startTime: '17:00', endTime: '08:00' }, { siteId: 2, date: '2026-12-08' }), { endTime: 'endBeforeStart' });
  assert.deepEqual(checkWa({ ...ok, startTime: '8am', endTime: '25:00' }, { siteId: 2, date: '2026-12-08' }), { startTime: 'time', endTime: 'time' });
  assert.deepEqual(checkWa({ ...ok, emergency: true, emergencyReason: 'leak', permitRequired: true }, { siteId: 2, date: '2026-12-08' }), { emergencyReason: 'reason5', permitRef: 'permit' });
  assert.deepEqual(checkWa({ ...ok, plannedQty: '1.2345', budgetAmount: '10.555', supervisor: 'x'.repeat(81), holdPoints: 'x'.repeat(501) }, { siteId: 2, date: '2026-12-08' }), { plannedQty: 'qtyAbove', budgetAmount: 'money', supervisor: 'text80', holdPoints: 'text500' });
  assert.deepEqual(checkWa({ ...ok }, { editing: true }), {}, 'an edit keeps its site and day');
  assert.deepEqual(checkClose({ qty: '9.5', res: { 4: '50', 5: '' }, beyond: false, why: '' }), {});
  assert.deepEqual(checkClose({ qty: '-1', res: { 4: 'lots' }, beyond: true, why: 'more' }), { actualQty: 'qty', 'res-4': 'qty', varianceReason: 'reason5' });
  assert.deepEqual(checkClose({ qty: '', res: {}, beyond: true, why: 'Wastage at the pump' }), {}, 'no quantity yet is the DPR quantity');
});

test('P387 the lines and the time window of a daily plan', () => {
  assert.deepEqual(checkDailyLines([{ activityId: '7', plannedQty: '12' }]), {});
  assert.deepEqual(checkDailyLines([{ activityId: '', plannedQty: '' }, { activityId: '7', plannedQty: '0' }]), { 'lines.0.activityId': 'activity', 'lines.0.plannedQty': 'qtyAbove', 'lines.1.plannedQty': 'qtyAbove' });
  assert.deepEqual(checkWindow({ startTime: '07:30', endTime: '18:00' }), {});
  assert.deepEqual(checkWindow({ startTime: '18:00', endTime: '07:30' }), { endTime: 'endBeforeStart' });
  assert.deepEqual(checkWindow({ startTime: '', endTime: '' }), { startTime: 'time', endTime: 'time' });
});

test('P388 and P390 a decision on a WA or a report', () => {
  assert.deepEqual(checkDecision('approve', ''), {});
  assert.deepEqual(checkDecision('return', 'no'), { comment: 'reason5' });
  assert.deepEqual(checkDecision('reject', '  ab  '), { comment: 'reason5' });
  assert.deepEqual(checkDecision('return', 'Quantity looks high'), {});
});

test('P389 the numbers of a progress report', () => {
  const ok = { work: [{ qty: '8' }], labour: [{ headcount: '3', manDays: '3', otHours: '' }], materials: [{ qty: '0' }], equipment: [{ hoursWorked: '8', hoursIdle: '', hoursBreakdown: '0' }], rainMm: '', summary: '' };
  assert.deepEqual(checkDpr(ok), {});
  assert.deepEqual(checkDpr({ ...ok, work: [{ qty: '' }], labour: [{ headcount: '2.5', manDays: '-1', otHours: 'x' }], materials: [{ qty: '-2' }] }), { 'work.0.qty': 'qty', 'labour.0.headcount': 'headcount', 'labour.0.manDays': 'qty', 'labour.0.otHours': 'qty', 'materials.0.qty': 'qty' });
  assert.deepEqual(checkDpr({ ...ok, equipment: [{ hoursWorked: '25', hoursIdle: '-1', hoursBreakdown: '' }], rainMm: '12.5', summary: 'x'.repeat(4001) }), { 'equipment.0.hoursWorked': 'hours24', 'equipment.0.hoursIdle': 'hours24', rainMm: 'rain', summary: 'text4000' });
  assert.deepEqual(checkDpr({ ...ok, labour: [{ headcount: '5001', manDays: '1', otHours: '0' }] }), { 'labour.0.headcount': 'headcount' });
  assert.deepEqual(checkDpr({ ...ok, rainMm: '0' }), {}, 'a dry day');
});
