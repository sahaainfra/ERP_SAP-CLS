import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAck, checkLetter, checkLetterEdit, checkTimeBar } from '../src/client/modules/engg/checks.js';
import { checkAddLine, checkAdjust, checkChange, checkConfig, checkDept, checkGenerate as checkBudget, checkPhasing, checkRule, checkRun, checkSpread, isMoney } from '../src/client/modules/bud/checks.js';
import { checkActivity, checkBulk, checkGenerate, checkLink, checkProgress, checkSchedule } from '../src/client/modules/plan/checks.js';

// P351-P370: the checks the correspondence, budget and planning pages say before anything is sent mirror the server's (engg/validators.js part 11.05, bud/validators.js parts 12.01 to 12.04,
// plan/validators.js part 13.01). Each returns the field and a key the page words; an empty result means the page sends and the server decides.
test('P352 and P354 a letter registered or drafted', () => {
  const ok = { projectId: '3', party: 'Client engineer', subject: 'Accelerate the deck slab', letterDate: '2026-12-01', responseDue: '2026-12-08' };
  assert.deepEqual(checkLetter(ok), {});
  assert.deepEqual(checkLetter({ projectId: '', party: 'C', subject: 'Ac', letterDate: '01/12/2026', responseDue: 'soon' }), { projectId: 'project', party: 'party', subject: 'subject300', letterDate: 'date', responseDue: 'date' });
  assert.deepEqual(checkLetter({ projectId: '3', party: 'Client engineer', subject: 'Reply on the deck slab' }), {}, 'a draft has no letter date to check');
  assert.deepEqual(checkLetter({ ...ok, projectId: '' }, false), {});
  assert.deepEqual(checkLetter({ ...ok, subject: 'x'.repeat(301) }), { subject: 'subject300' });
});

test('P353 a letter edited and acknowledged', () => {
  assert.deepEqual(checkLetterEdit({ subject: 'Accelerate the deck slab', responseDue: '' }), {});
  assert.deepEqual(checkLetterEdit({ subject: '  ', responseDue: '2026-13' }), { subject: 'subject300', responseDue: 'date' });
  assert.deepEqual(checkAck({ ackBy: 'R. Rao' }), {});
  assert.deepEqual(checkAck({ ackBy: ' R ' }), { ackBy: 'ackBy' });
});

test('P355 a time bar', () => {
  const ok = { projectId: '3', description: 'Notice of delay for the late pier drawings', eventDate: '2026-11-17', limitDays: '28' };
  assert.deepEqual(checkTimeBar(ok), {});
  assert.deepEqual(checkTimeBar({ projectId: '', description: 'Late', eventDate: '', limitDays: '0' }), { projectId: 'project', description: 'tbDescription', eventDate: 'date', limitDays: 'limitDays' });
  assert.deepEqual(checkTimeBar({ ...ok, limitDays: '28.5' }), { limitDays: 'limitDays' });
  assert.deepEqual(checkTimeBar({ ...ok, limitDays: 1001 }), { limitDays: 'limitDays' });
});

test('P357 a budget line added, adjusted and phased', () => {
  assert.deepEqual(checkAddLine({ resourceName: 'Cement', qty: '10', amount: '', reason: 'Missed in the norms' }), {});
  assert.deepEqual(checkAddLine({ resourceName: 'C', qty: '-1', amount: 'x', reason: 'No' }), { resourceName: 'resourceName', qty: 'qty', amount: 'amount', reason: 'reason5' });
  assert.deepEqual(checkAdjust({ qty: '12.5', rate: '410', reason: 'Rate from the new quote' }), {});
  assert.deepEqual(checkAdjust({ qty: '', rate: '-4', reason: '' }), { qty: 'qty', rate: 'rate', reason: 'reason5' });
  assert.deepEqual(checkPhasing({ from: '', to: '' }), {});
  assert.deepEqual(checkPhasing({ from: '2026-04', to: '2027-03' }), {});
  assert.deepEqual(checkPhasing({ from: '2027-03', to: '2026-04' }), { to: 'monthOrder' });
  assert.deepEqual(checkPhasing({ from: '2026-13', to: '' }), { from: 'month' });
});

test('P358 a budget generated', () => {
  assert.deepEqual(checkBudget('4', 'Budget of Beta bridge', { 'MATERIAL|Cement': '410' }), {});
  assert.deepEqual(checkBudget('', 'x'.repeat(201), { 'MATERIAL|Cement': '-1' }), { projectId: 'project', name: 'name200', rates: 'rate' });
  assert.deepEqual(checkBudget('4', '', { 'MATERIAL|Cement': '' }), {}, 'a rate left empty is not applied');
});

test('P360 a change request', () => {
  const ok = { projectId: '4', changeType: 'REVISION', title: 'Cement price rise', justification: 'The supplier raised the price by 8 %', riskId: '', lines: [{ lineId: '12', isNew: false, qtyDelta: '', amountDelta: '20000' }] };
  assert.deepEqual(checkChange(ok), {});
  assert.deepEqual(checkChange({ ...ok, projectId: '', title: 'Ce', justification: 'Price', lines: [{ lineId: '', isNew: false }] }), { projectId: 'project', title: 'title200', justification: 'justification', lines: 'lines' });
  assert.deepEqual(checkChange({ ...ok, changeType: 'DRAWDOWN' }), { riskId: 'risk' });
  assert.deepEqual(checkChange({ ...ok, lines: [{ isNew: true, resourceName: 'X', amountDelta: '5' }] }), { lines: 'resourceName' });
  assert.deepEqual(checkChange({ ...ok, lines: [{ lineId: '12', amountDelta: '1,000' }] }), { lines: 'delta' });
  assert.deepEqual(checkChange({ ...ok, projectId: '' }, false), {}, 'an edit keeps its project');
});

test('P363 a check setting proposed', () => {
  assert.deepEqual(checkConfig({ tolerancePct: '5', effectiveFrom: '2026-12-07', reason: 'Tighten the PO check' }), {});
  assert.deepEqual(checkConfig({ tolerancePct: '', effectiveFrom: '2026-12-07', reason: 'Tighten the PO check' }), {});
  assert.deepEqual(checkConfig({ tolerancePct: '101', effectiveFrom: '', reason: 'No' }), { tolerancePct: 'tolerance', effectiveFrom: 'date', reason: 'reason5' });
});

test('P365 a department budget and its spread', () => {
  const months = Array(12).fill('10000');
  assert.deepEqual(checkDept({ fyId: '1', costCentreId: '2', name: '' }, [{ accountId: '5', months }]), {});
  assert.deepEqual(checkDept({ fyId: '', costCentreId: '', name: 'HR' }, [{ accountId: '', months }]), { fyId: 'fy', costCentreId: 'costCentre', name: 'name200', lines: 'accounts' });
  assert.deepEqual(checkDept({ name: '' }, [{ accountId: '5', months: [...months.slice(0, 11), '10.005'] }], false), { lines: 'money' });
  assert.deepEqual(checkDept({ name: '' }, [{ accountId: '5', months: [...months.slice(0, 11), '-1'] }], false), { lines: 'money' });
  assert.deepEqual(checkDept({ name: '' }, [{ accountId: '5', months: Array(12).fill('') }], false), {}, 'an empty month is zero');
  assert.deepEqual(checkSpread('120000.50'), {});
  assert.deepEqual(checkSpread(''), { total: 'money' });
  assert.equal(isMoney('100000000001'), false);
});

test('P367 an allocation rule and a run', () => {
  const ok = { fyId: '1', name: 'Head office by contract value', basis: 'REVENUE', costCentreIds: [3], projectIds: '', reason: 'Share head office cost', fixed: [] };
  assert.deepEqual(checkRule(ok), {});
  assert.deepEqual(checkRule({ ...ok, name: 'HO', costCentreIds: [], reason: 'x', projectIds: '4, x' }), { name: 'ruleName', costCentreIds: 'pool', reason: 'reason5', projectIds: 'projectIds' });
  assert.deepEqual(checkRule({ ...ok, projectIds: '4, 7' }), {});
  assert.deepEqual(checkRule({ ...ok, basis: 'FIXED_PCT', fixed: [{ projectId: '4', pct: '60' }, { projectId: '7', pct: '40' }] }), {});
  assert.deepEqual(checkRule({ ...ok, basis: 'FIXED_PCT', fixed: [{ projectId: '', pct: '60' }] }), { fixed: 'fixedProject' });
  assert.deepEqual(checkRule({ ...ok, basis: 'FIXED_PCT', fixed: [{ projectId: '4', pct: '0' }] }), { fixed: 'pct' });
  assert.deepEqual(checkRule({ ...ok, basis: 'FIXED_PCT', fixed: [{ projectId: '4', pct: '33.33333' }] }), { fixed: 'pct' });
  assert.deepEqual(checkRun({ ruleId: '2', fromPeriodNo: 1, toPeriodNo: 12 }), {});
  assert.deepEqual(checkRun({ ruleId: '', fromPeriodNo: 6, toPeriodNo: 3 }), { ruleId: 'rule', toPeriodNo: 'periodOrder' });
});

test('P368 a schedule', () => {
  assert.deepEqual(checkSchedule({ projectId: '4', name: 'Tower A working schedule', calendarId: '2', startDate: '2026-04-06' }), {});
  assert.deepEqual(checkSchedule({ projectId: '', name: 'TA', calendarId: '', startDate: '' }), { projectId: 'project', name: 'name200', calendarId: 'calendar', startDate: 'date' });
});

test('P369 an activity, a link, progress and a bulk edit', () => {
  assert.deepEqual(checkActivity({ name: 'Podium slab', type: 'TASK', duration: '7' }), {});
  assert.deepEqual(checkActivity({ name: 'Handover', type: 'MILESTONE', duration: '' }), {});
  assert.deepEqual(checkActivity({ name: 'P', type: 'TASK', duration: '2.5' }), { name: 'activityName', duration: 'duration' });
  assert.deepEqual(checkLink({ predId: '9', lag: '-2' }), {});
  assert.deepEqual(checkLink({ predId: '', lag: '3651' }), { predId: 'pred', lag: 'lag' });
  assert.deepEqual(checkProgress('2026-05-01', { 7: { actualStart: '2026-04-06', pct: '40.25', rem: '3' } }), {});
  assert.deepEqual(checkProgress('', {}), { dataDate: 'date' });
  assert.deepEqual(checkProgress('2026-05-01', { 7: { pct: '100.5' } }), { rows: 'pct', row: '7' });
  assert.deepEqual(checkProgress('2026-05-01', { 8: { rem: '1.5' } }), { rows: 'remaining', row: '8' });
  assert.deepEqual(checkProgress('2026-05-01', { 9: { actualStart: '2026-04-10', actualFinish: '2026-04-08' } }), { rows: 'finishBeforeStart', row: '9' });
  assert.deepEqual(checkProgress('2026-05-01', { 9: { actualStart: '2026-04-10', actualFinish: '2026-05-08' } }), { rows: 'afterDataDate', row: '9' });
  assert.deepEqual(checkBulk({ duration: '10' }), {});
  assert.deepEqual(checkBulk({ duration: '', responsible: '' }), { set: 'bulkEmpty' });
  assert.deepEqual(checkBulk({ duration: '-1' }), { duration: 'duration' });
});

test('P370 generating activities', () => {
  const ok = { mode: 'TEMPLATE', templateId: '1', wbsIds: [], locationIds: [5, 6], duration: '5', prefix: 'TA-' };
  assert.deepEqual(checkGenerate(ok, 'LOCATION'), {});
  assert.deepEqual(checkGenerate({ ...ok, templateId: '', locationIds: [], prefix: 'TOO LONG PREFIX' }, 'LOCATION'), { templateId: 'template', prefix: 'prefix', locationIds: 'targets' });
  assert.deepEqual(checkGenerate({ ...ok }, 'WBS'), { wbsIds: 'targets' });
  assert.deepEqual(checkGenerate({ mode: 'BOQ', templateId: '', wbsIds: [3], locationIds: [], duration: '3651', prefix: '' }, null), { duration: 'genDuration' });
});
