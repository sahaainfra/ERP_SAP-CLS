import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkContingency, checkMeetingEdit, checkNewIssue, checkNewMeeting, checkNewRisk, checkPeriod, checkProgress, checkReading, checkRiskEdit, checkRiskSettings, checkWhy10 } from '../src/client/modules/proj/checks.js';

// P321-P330: the checks the meeting, risk, issue and progress pages say before anything is sent mirror the server's (proj/validators.js parts 10.05 to 10.07).
// Each returns the field and a key the page words; an empty result means the page sends and the server decides.

test('P321 a new meeting', () => {
  assert.deepEqual(checkNewMeeting({ projectId: '4', title: 'Weekly progress meeting 13', meetingDate: '2026-12-07', chairUser: 'pm', minuteTaker: 'se' }), {});
  assert.deepEqual(checkNewMeeting({ projectId: '', title: ' ', meetingDate: '07/12/2026', chairUser: '', minuteTaker: '' }), { projectId: 'project', title: 'title200', meetingDate: 'date', chairUser: 'person', minuteTaker: 'person' });
});

test('P322 the minutes saved', () => {
  const ok = { title: 'Weekly progress meeting 12', meetingDate: '2026-12-07', chairUser: 'pm', minuteTaker: 'se', attendees: [{ kind: 'EXTERNAL', name: 'R. Kulkarni' }], agenda: [{ title: 'Look-ahead' }], decisions: [{ text: 'Second excavator' }], actions: [{ description: 'Mobilise', ownerUser: 'plan', dueDate: '2026-12-10' }] };
  assert.deepEqual(checkMeetingEdit(ok), {});
  assert.deepEqual(checkMeetingEdit({ ...ok, attendees: [{ kind: 'INTERNAL', name: '' }, { kind: 'EXTERNAL', name: ' ' }], agenda: [{ title: '' }], decisions: [{ text: '' }], actions: [{ description: 'Mobilise', ownerUser: '', dueDate: '' }] }),
    { 'attendees.0.name': 'person', 'attendees.1.name': 'nameGiven', 'agenda.0.title': 'agendaItem', 'decisions.0.text': 'decisionText', 'actions.0.ownerUser': 'actionOwner', 'actions.0.dueDate': 'date' });
  assert.deepEqual(checkMeetingEdit({ ...ok, title: '', meetingDate: '' }), { title: 'title200', meetingDate: 'date' });
});

test('P324 the thresholds, the pool and a review month', () => {
  assert.deepEqual(checkRiskSettings({ pool: '10000000', medium: '5', high: '10', critical: '15' }), {});
  assert.deepEqual(checkRiskSettings({ pool: '1,00,000', medium: '1', high: '30', critical: 'x' }), { pool: 'money', medium: 'medium', high: 'high', critical: 'critical' });
  assert.deepEqual(checkRiskSettings({ pool: '0', medium: '10', high: '8', critical: '8' }), { high: 'levelsOrder' });
  assert.deepEqual(checkRiskSettings({ pool: '0', medium: '5', high: '12', critical: '12' }), { critical: 'levelsOrder' });
  assert.deepEqual(checkPeriod('2026-11'), {});
  assert.deepEqual(checkPeriod('2026-13'), { period: 'month' });
  assert.deepEqual(checkPeriod(''), { period: 'month' });
});

test('P325 a new risk', () => {
  assert.deepEqual(checkNewRisk({ projectId: '4', title: 'Scaffold collapse', ownerUser: 'se', mostLikely: '2000000', actionText: '', actionDue: '' }), {});
  assert.deepEqual(checkNewRisk({ projectId: '', title: 'ab', ownerUser: '', mostLikely: '20 lakh', actionText: 'Inspect', actionDue: '' }), { projectId: 'project', title: 'title3', ownerUser: 'person', exposureCost: 'money', actionDue: 'date' });
});

test('P326 a risk saved, contingency, a reading and a closure', () => {
  const ok = { title: 'Monsoon delays', ownerUser: 'se', exposureCost: { min: '0', mostLikely: '5000000', max: '9000000' }, exposureDays: { min: '0', mostLikely: '20', max: '40' }, actions: [{ description: 'Rain covers', ownerUser: 'plan', dueDate: '2026-12-17' }], triggers: [{ name: 'Rainfall', threshold: '100' }] };
  assert.deepEqual(checkRiskEdit(ok), {});
  assert.deepEqual(checkRiskEdit({ ...ok, title: 'x', exposureCost: { ...ok.exposureCost, max: '-1' }, exposureDays: { ...ok.exposureDays, max: '2.5' }, actions: [{ description: '', ownerUser: 'plan', dueDate: '2026-12-17' }], triggers: [{ name: '', threshold: '1.5' }] }),
    { title: 'title3', 'exposureCost.max': 'money', 'exposureDays.max': 'days', 'actions.0.description': 'actionTitle', 'triggers.0.name': 'indicator', 'triggers.0.threshold': 'whole' });
  assert.deepEqual(checkContingency({ amount: '2000000', reason: 'Monsoon reserve' }), {});
  assert.deepEqual(checkContingency({ amount: '', reason: 'abc' }), { amount: 'money', reason: 'reason5' });
  assert.deepEqual(checkReading('120'), {});
  assert.deepEqual(checkReading('-3'), {});
  assert.deepEqual(checkReading('12.5'), { value: 'whole' });
  assert.deepEqual(checkWhy10('Cast already'), {});
  assert.deepEqual(checkWhy10('done'), { reason: 'reason10' });
});

test('P327 a new issue and P328 its resolution', () => {
  assert.deepEqual(checkNewIssue({ projectId: '4', title: 'Tower crane breakdown', ownerUser: 'se', dueDate: '2026-12-14', impactCost: '150000', impactTime: '4' }), {});
  assert.deepEqual(checkNewIssue({ projectId: '', title: 'TC', ownerUser: '', dueDate: '14-12-2026', impactCost: 'one lakh', impactTime: '-2' }), { projectId: 'project', title: 'title3', ownerUser: 'person', dueDate: 'date', impactCost: 'money', impactTime: 'days' });
  assert.deepEqual(checkWhy10('Fixed', 'resolution'), { resolution: 'reason10' });
});

test('P330 progress by location', () => {
  assert.deepEqual(checkProgress({ locationId: '3', activity: 'Earthwork', pct: '62.5', asOf: '2026-12-07' }), {});
  assert.deepEqual(checkProgress({ locationId: '', activity: 'E', pct: '120', asOf: '' }), { locationId: 'location', activity: 'activity', pct: 'pct', asOf: 'date' });
  assert.deepEqual(checkProgress({ locationId: '3', activity: 'Earthwork', pct: 'half', asOf: '2026-12-07' }), { pct: 'pct' });
});
