import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkBidPrice, checkEmd, checkInstrument, checkOutcome, checkRefund, checkResults, checkRound, checkUpload } from '../src/client/modules/bd/checks.js';
import { checkHeader, checkItems } from '../src/client/modules/est/checks.js';

// P281-P290: the checks said on the EMD, submission, results, award and estimate pages before anything is sent mirror the server's (award-validators.js, award.js, est/validators.js, estimate.js).
test('P282 EMD request, instrument and refund', () => {
  assert.deepEqual(checkEmd({ mode: 'EXEMPT', exemptionReason: 'MSME' }), { exemptionReason: 'exemption' });
  assert.deepEqual(checkEmd({ mode: 'BG', neededBy: '2026-12-20' }, { deadline: '2026-12-19' }), { neededBy: 'neededBy' });
  assert.deepEqual(checkEmd({ mode: 'BG', neededBy: '2026-12-19' }, { deadline: '2026-12-19' }), {});
  assert.deepEqual(checkInstrument({ instrumentNo: 'BG', issueDate: '2026-12-08' }, { mode: 'BG', today: '2026-12-07' }), { instrumentNo: 'instrument', issueDate: 'issued', validUntil: 'bgValid' });
  assert.deepEqual(checkInstrument({ instrumentNo: 'BG/1', issueDate: '2026-12-07', validUntil: '2026-12-01' }, { mode: 'BG', today: '2026-12-07' }), { validUntil: 'bgValid' });
  assert.deepEqual(checkInstrument({ instrumentNo: 'UTR123', issueDate: '2026-12-07' }, { mode: 'ONLINE', today: '2026-12-07' }), {});
  assert.deepEqual(checkRefund({ action: 'REFUNDED', reference: ' ', date: '2026-12-09' }, { today: '2026-12-07' }), { reference: 'refundRef', date: 'notFuture' });
  assert.deepEqual(checkRefund({ action: 'FORFEITED', reference: '', date: '2026-12-07' }, { today: '2026-12-07' }), {});
});

test('P283 price and upload', () => {
  assert.deepEqual(checkBidPrice({ estimate: '100', bidAmount: '95', adjustmentReason: 'cheaper' }), { adjustmentReason: 'adjustment' });
  assert.deepEqual(checkBidPrice({ estimate: '-1', bidAmount: '95' }), { estimate: 'amount' });
  assert.deepEqual(checkBidPrice({ estimate: '100', bidAmount: '100', adjustmentReason: '' }), {});
  assert.deepEqual(checkUpload({ submittedAt: '2026-12-19T15:30', portalRef: 'A' }, { deadline: '2026-12-19T15:00', now: '2026-12-20T10:00' }), { submittedAt: 'uploadLate', portalRef: 'ack' });
  assert.deepEqual(checkUpload({ submittedAt: '', portalRef: 'ACK/1' }, {}), { submittedAt: 'uploadAt' });
  assert.deepEqual(checkUpload({ submittedAt: '2026-12-07T09:00', portalRef: 'ACK/1' }, { deadline: '2026-12-19T15:00', now: '2026-12-07T10:00' }), {});
});

test('P284 opening results', () => {
  const row = (name, isUs, quoted, qualified = true) => ({ name, isUs, quoted, qualified });
  assert.deepEqual(checkResults([row('Us', true, '100'), row('Ashoka', false, ''), row('', false, '')], '2026-12-07', { today: '2026-12-07' }), { 'bidders.1.quoted': 'price' });
  assert.deepEqual(checkResults([row('Us', false, '100'), row('Ashoka', false, '90')], '2026-12-08', { today: '2026-12-07' }), { openedOn: 'notFuture', bidders: 'oneUs' });
  assert.deepEqual(checkResults([row('Us', true, '100'), row('ashoka ', false, '90'), row('Ashoka', false, '95')], '2026-12-07', { today: '2026-12-07' }), { bidders: 'twice' });
  assert.deepEqual(checkResults([row('Us', true, '100'), row('A', false, '-5'), row('Dilip', false, '', false)], '2026-12-07', { today: '2026-12-07' }), { 'bidders.1.name': 'bidderName', 'bidders.1.quoted': 'amount' });
});

test('P286 negotiation round and outcome', () => {
  assert.deepEqual(checkRound({ heldOn: '2026-12-07', ourOffer: '-1', clientCounter: '', notes: 'ok' }, { today: '2026-12-07' }), { ourOffer: 'amount', notes: 'discussed' });
  assert.deepEqual(checkOutcome({ outcome: 'WON', loaNo: '', loaDate: '2026-12-09', awardedValue: '0' }, { today: '2026-12-07' }), { loaNo: 'loaNo', loaDate: 'loaDate', awardedValue: 'awardValue' });
  assert.deepEqual(checkOutcome({ outcome: 'WON', loaNo: 'LOA/1', loaDate: '2026-12-07', awardedValue: '1000' }, { today: '2026-12-07' }), {});
  assert.deepEqual(checkOutcome({ outcome: 'LOST', lossReasonCode: '' }), { lossReasonCode: 'lossCode' });
  assert.deepEqual(checkOutcome({ outcome: 'LOST', lossReasonCode: 'PRICE' }), {});
});

test('P290, P289 estimate header and items', () => {
  assert.deepEqual(checkHeader({ for: 'TENDER', tenderId: '', title: 'ab', basisDate: '2026-12-08', region: 'M1', hoOverheadPct: '-1', contingencyPct: '0', escalationPct: '', gstPct: '18' }, { today: '2026-12-07' }),
    { tenderId: 'tender', title: 'title', basisDate: 'basis', region: 'region', hoOverheadPct: 'percent', escalationPct: 'percent' });
  assert.deepEqual(checkHeader({ for: 'PROJECT', projectId: null, title: '', basisDate: '2026-12-07', region: 'MH', hoOverheadPct: '2', contingencyPct: '1', escalationPct: '1.5', gstPct: '18' }, { today: '2026-12-07' }), { projectId: 'project' });
  const item = (o) => ({ sectionCode: 'A', itemNo: 'A.1', description: 'Excavation', uom: 'CUM', qty: '10', mode: 'RATE', costRate: '380', analysisId: '', markupPct: '15', ...o });
  assert.deepEqual(checkItems([item(), item({ itemNo: 'a.1 ', qty: '-1', costRate: 'x' }), item({ itemNo: 'A.3', mode: 'ANALYSIS', description: '', markupPct: '' })]),
    { 'items.1.itemNo': 'itemTwice', 'items.1.qty': 'qty', 'items.1.costRate': 'rate', 'items.2.description': 'description', 'items.2.analysisId': 'analysis', 'items.2.markupPct': 'percent' });
  assert.deepEqual(checkItems([item({ markupPct: '150' })]), {});
});
