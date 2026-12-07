import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bdFiltersOf, checkAward, checkInteraction, checkLead, checkOpportunity, checkPeriod, checkTrack } from '../src/client/modules/bd/checks.js';

// P263-P270: the checks the business development pages make before sending follow the server's rules (src/server/modules/bd/crm-validators.js and crm.js), and the filters they keep in the
// address drop what is not one of the choices.
const lead = { title: 'Godavari bridge', clientPartnerId: 4, clientName: '', phone: '', email: '', estValue: '', qualification: { budget: { rating: 'YES' }, authority: { rating: 'YES' }, need: { rating: 'NO' }, timeline: { rating: 'PARTIAL' } } };

test('a lead: the title, the client, the phone, the e-mail, the amount, the amendment reason and, sent for review, the four ratings', () => {
  assert.deepEqual(checkLead(lead), {});
  assert.deepEqual(checkLead({ ...lead, title: 'Hi', clientPartnerId: '', phone: 'call me', email: 'x@', estValue: '-1' }), { title: 'title', clientName: 'clientName', phone: 'phone', email: 'email', estValue: 'amount' });
  assert.deepEqual(checkLead({ ...lead, clientPartnerId: '', clientName: 'Satara Municipal Council', phone: '+91 98220 12345', email: 'a@b.in', estValue: '0' }), {});
  assert.deepEqual(checkLead(lead, { amend: true, reason: 'abcd' }), { reason: 'reason' });
  assert.deepEqual(checkLead(lead, { amend: true, reason: 'abcde' }), {});
  assert.deepEqual(checkLead({ ...lead, qualification: { ...lead.qualification, need: { rating: '' } } }, { submit: true }), { qualification: 'ratings' });
  assert.deepEqual(checkLead({ ...lead, qualification: { ...lead.qualification, need: { rating: '' } } }), {});
});

test('an opportunity, a move, a direct award: the client, the name, the amount, the probability from 0 to 100, the award not before the tender', () => {
  const o = { clientPartnerId: 4, name: 'Ring road', estValue: '1000', probability: '', expectedTenderDate: '2027-01-10', expectedAwardDate: '2027-03-01' };
  assert.deepEqual(checkOpportunity(o), {});
  assert.deepEqual(checkOpportunity({ ...o, clientPartnerId: '', name: 'AB', estValue: 'x', probability: '101', expectedAwardDate: '2027-01-01' }), { clientPartnerId: 'client', name: 'name', estValue: 'amount', probability: 'probability', expectedAwardDate: 'awardBeforeTender' });
  assert.deepEqual(checkOpportunity({ ...o, probability: '12.5' }), { probability: 'probability' });
  assert.deepEqual(checkOpportunity({ ...o, probability: '0' }), {});
  assert.deepEqual(checkTrack({ probability: '150', expectedTenderDate: '2027-02-01', expectedAwardDate: '2027-01-01' }), { probability: 'probability', expectedAwardDate: 'awardBeforeTender' });
  assert.deepEqual(checkTrack({ probability: '', expectedTenderDate: '', expectedAwardDate: '2027-01-01' }), {});
  assert.deepEqual(checkAward({ reason: 'abc', awardValue: '' }), { reason: 'reason', awardValue: 'amount' });
  assert.deepEqual(checkAward({ reason: 'Nominated work', awardValue: '50000' }), {});
});

test('an interaction: what happened, the date not after today, a next action\'s date only with the action and not before the interaction', () => {
  const today = '2026-12-07';
  assert.deepEqual(checkInteraction({ date: today, notes: 'Met the engineer', nextAction: '', nextActionDate: '' }, today), {});
  assert.deepEqual(checkInteraction({ date: '2026-12-08', notes: 'Hi', nextAction: '', nextActionDate: '2026-12-01' }, today), { date: 'date', notes: 'notes', nextAction: 'nextAction', nextActionDate: 'nextDate' });
});

test('the filters in the address: unknown choices dropped, a period checked', () => {
  const S = ['ROADS', 'WATER']; const R = ['WEST'];
  assert.deepEqual(bdFiltersOf('?sector=ROADS&region=MOON&owner=bd1&from=2027-01-01&to=bad', { sectors: S, regions: R, period: true }), { sector: 'ROADS', region: '', owner: 'bd1', from: '2027-01-01', to: '' });
  assert.deepEqual(bdFiltersOf('?sector=ROADS&from=2027-01-01', { sectors: S, regions: R }), { sector: 'ROADS', region: '', owner: '' });
  assert.deepEqual(checkPeriod({ from: '2027-02-01', to: '2027-01-01' }), { to: 'period' });
  assert.deepEqual(checkPeriod({ from: '2027-01-01', to: '2027-01-01' }), {});
});
