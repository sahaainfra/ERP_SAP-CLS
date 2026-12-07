import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkCapacity, checkContact, checkCredential, checkDecision, checkTender, monthOf, scoreOf } from '../src/client/modules/bd/checks.js';

// P271-P280: the checks the tender, bid / no-bid, client contact and credential pages make before sending follow the server's rules (src/server/modules/bd/tender.js, tender-validators.js,
// crm-validators.js, award-validators.js), and the calendar's month in the address drops what is not a month.
const tender = { clientPartnerId: 4, referenceNo: 'NHAI/PKG-3', nameOfWork: 'Four-laning of NH-48', estCost: '500000000', emd: '10000000', tenderFee: '25000', periodMonths: '24', publishDate: '2027-01-01', prebidDate: '2027-01-08', submissionAt: '2027-01-20T15:00', openingAt: '2027-01-20T16:00' };

test('a tender: the authority, the name of work, the amounts, the period, the dates in order, the amendment reason; sent for registration, reference, deadline and cost', () => {
  assert.deepEqual(checkTender(tender), {});
  assert.deepEqual(checkTender(tender, { submit: true }), {});
  assert.deepEqual(checkTender({ ...tender, clientPartnerId: '', nameOfWork: 'Road', estCost: '-1', emd: 'x', periodMonths: '0' }), { clientPartnerId: 'authority', nameOfWork: 'nameOfWork', estCost: 'amount', emd: 'amount', periodMonths: 'months' });
  assert.deepEqual(checkTender({ ...tender, periodMonths: '12.5' }), { periodMonths: 'months' });
  assert.deepEqual(checkTender({ ...tender, periodMonths: '241' }), { periodMonths: 'months' });
  // the dates: pre-bid before publication, submission before pre-bid, opening before submission (the same day, earlier hour)
  assert.deepEqual(checkTender({ ...tender, prebidDate: '2026-12-31' }), { prebidDate: 'dateOrder' });
  assert.deepEqual(checkTender({ ...tender, submissionAt: '2027-01-05T15:00' }), { submissionAt: 'dateOrder' });
  assert.deepEqual(checkTender({ ...tender, openingAt: '2027-01-20T14:00' }), { openingAt: 'dateOrder' });
  assert.deepEqual(checkTender({ ...tender, prebidDate: '', submissionAt: '' , openingAt: '' }), {});
  assert.deepEqual(checkTender({ ...tender, referenceNo: ' ', submissionAt: '', openingAt: '', estCost: '0' }, { submit: true }), { referenceNo: 'reference', submissionAt: 'submission', estCost: 'cost' });
  assert.deepEqual(checkTender({ ...tender, referenceNo: '', submissionAt: '', estCost: '' }), {});
  assert.deepEqual(checkTender(tender, { amend: true, reason: 'abcd' }), { reason: 'reason' });
  assert.deepEqual(checkCapacity({ bcTurnover: '', bcCommitments: '300' }), {});
  assert.deepEqual(checkCapacity({ bcTurnover: '-5', bcCommitments: 'abc' }), { bcTurnover: 'amount', bcCommitments: 'amount' });
});

test('a bid / no-bid evaluation: every criterion scored 1 to 5, a decision against the recommendation says why in 10 characters, the score as the server works it out', () => {
  const keys = ['STRATEGIC_FIT', 'MARGIN', 'RISK', 'CAPACITY', 'COMPETITION'];
  const weights = { STRATEGIC_FIT: 25, MARGIN: 25, RISK: 20, CAPACITY: 15, COMPETITION: 15 };
  const of = (...s) => ({ scores: Object.fromEntries(keys.map((k, i) => [k, { score: String(s[i] ?? ''), note: '' }])), decision: 'BID', reasons: '' });
  assert.equal(scoreOf(of(4, 4, 4, 4, 4).scores, weights, keys), 80);
  assert.equal(scoreOf(of(4, 4, 4, 4, 2).scores, weights, keys), 74);
  assert.equal(scoreOf(of(4, 4, 4, 4).scores, weights, keys), null);
  const opts = { keys, weights, threshold: 60 };
  assert.deepEqual(checkDecision(of(4, 4, 4, 4, 4), opts), {});
  assert.deepEqual(checkDecision(of(4, '', 9, 4, 4), opts), { 'scores.MARGIN': 'score', 'scores.RISK': 'score' });
  assert.deepEqual(checkDecision({ ...of(2, 2, 2, 2, 2), decision: 'BID', reasons: 'Strategic' }, opts), { reasons: 'against' });
  assert.deepEqual(checkDecision({ ...of(2, 2, 2, 2, 2), decision: 'BID', reasons: 'A strategic client: we bid to enter the state.' }, opts), {});
  assert.deepEqual(checkDecision({ ...of(5, 5, 5, 5, 5), decision: 'NO_BID' }, opts), { reasons: 'against' });
  assert.deepEqual(checkDecision(of(4, 4, 4, 4, 4), { ...opts, amend: true, reason: 'no' }), { reason: 'reason' });
});

test('a contact, a credential and the calendar month', () => {
  const c = { name: 'R. Deshmukh', mobile: '', email: '', influenceLevel: 3 };
  assert.deepEqual(checkContact(c), {});
  assert.deepEqual(checkContact({ name: 'R', mobile: 'call', email: 'x@', influenceLevel: '6' }), { name: 'contactName', mobile: 'phone', email: 'email', influenceLevel: 'level' });
  assert.deepEqual(checkContact({ ...c, influenceLevel: '2.5' }), { influenceLevel: 'level' });
  const cr = { title: 'Bhima bridge', value: '', completionDate: '2024-03-31', validUntil: '2029-03-31', tags: 'bridge, NH' };
  assert.deepEqual(checkCredential(cr), {});
  assert.deepEqual(checkCredential({ ...cr, title: 'WO', value: '-1', validUntil: '2024-01-01', tags: 'x'.repeat(41) }), { title: 'credTitle', value: 'amount', validUntil: 'validity', tags: 'tags' });
  assert.deepEqual(checkCredential({ ...cr, tags: Array.from({ length: 21 }, (_, i) => `t${i}`).join(',') }), { tags: 'tags' });
  assert.equal(monthOf('?month=2027-02'), '2027-02');
  assert.equal(monthOf('?month=2027-13'), '');
  assert.equal(monthOf('?month=Feb'), '');
  assert.equal(monthOf(''), '');
});
