import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkCorrection, checkDispatch, checkInspResult, checkInspection, checkPreq, checkRateIndex, checkResponse, checkScoreInput, checkScorePeriod, checkShipment, checkSurvey, checkTrack, checkVendorAction, readIndexLines } from '../src/client/modules/proc/proc-checks.js';
import en from '../src/shared/i18n/locales/en/proc.js';
import hi from '../src/shared/i18n/locales/hi/proc.js';

// Parts 15.07 to 15.10 (inspections, shipments, prequalification, the approved vendor list, scorecards, ranking, rate intelligence and the procurement dashboard).
// P431-P440: the checks these pages make before anything is sent match the server's (proc/validators.js parts 15.07 to 15.09, xpd.js, vnd.js and rti.js). Each check returns the field and a key that
// the page words as proc.check.<key>. An empty result means the page sends the request and the server decides.
const seen = new Set(); const keep = (o) => { Object.values(o).forEach((v) => seen.add(v)); return o; };
const today = '2026-12-08';
const SECTIONS = [{ code: 'FINANCIALS', weight: 25 }, { code: 'EXPERIENCE', weight: 25 }, { code: 'CAPACITY', weight: 20 }, { code: 'CERTIFICATIONS', weight: 15 }, { code: 'REFERENCES', weight: 15 }];
const all = (v) => Object.fromEntries(SECTIONS.map((s) => [s.code, v]));

test('P431 an inspection call: the order, the type, the call date and the lengths of the server', () => {
  assert.deepEqual(checkInspection({ itype: 'FINAL', callDate: '2026-12-20', inspector: 'R. Kulkarni', agency: '', location: 'Works, Pune', scope: '' }, { orderId: '4' }), {});
  assert.deepEqual(checkInspection({ itype: 'TPI', callDate: '2026-11-01' }, { editing: true }), {}, 'a draft keeps its order; a call date may be past');
  assert.deepEqual(keep(checkInspection({ itype: 'OTHER', callDate: '', inspector: 'i'.repeat(81), agency: 'a'.repeat(121), location: 'l'.repeat(161), scope: 's'.repeat(1001) }, { orderId: '' })),
    { poId: 'chooseOrder', itype: 'inspType', callDate: 'date', inspector: 'text80', agency: 'text120', location: 'text160', scope: 'text1000' });
});

test('P431 an inspection result: the date not after today, the result, punch points named when it passed with them, each 3 to 300', () => {
  assert.deepEqual(checkInspResult({ inspectionDate: today, result: 'PASSED' }, [], { today }), {});
  assert.deepEqual(checkInspResult({ inspectionDate: '2026-12-01', result: 'PASSED_WITH_PUNCH' }, ['Paint touch-up on the frame'], { today }), {});
  assert.deepEqual(checkInspResult({ inspectionDate: '2026-12-01', result: 'FAILED' }, [], { today }), {}, 'a failed inspection needs no point');
  assert.deepEqual(keep(checkInspResult({ inspectionDate: '2026-12-09', result: 'PASSED_WITH_PUNCH' }, [], { today })), { inspectionDate: 'dateNotFuture', punchPoints: 'punchNeeded' });
  assert.deepEqual(keep(checkInspResult({ inspectionDate: '08-12-2026', result: '' }, ['ok'], { today })), { inspectionDate: 'date', result: 'inspResult', punchPoints: 'punch300' });
  assert.deepEqual(keep(checkInspResult({ inspectionDate: today, result: 'PASSED' }, Array.from({ length: 201 }, (_, i) => `Point ${i}`), { today })), { punchPoints: 'punch200' });
});

test('P432 a shipment: the order, lengths, the permit of an over-dimensional consignment not before the arrival, each quantity above zero and within the balance', () => {
  const o = { orderId: '4', balance: { 11: 2000, 12: 50 } };
  assert.deepEqual(checkShipment({ transporter: 'VRL Logistics', lrNo: 'LR-1', eta: '2026-12-20', isOdc: false }, { 11: '100', 12: '' }, o), {});
  assert.deepEqual(checkShipment({ eta: '2026-12-20', isOdc: true, odcPermitNo: 'P-9', odcValidTo: '2026-12-20' }, { 12: '50' }, o), {}, 'the whole balance; the permit to the day of arrival');
  assert.deepEqual(keep(checkShipment({ isOdc: true, odcPermitNo: '', odcValidTo: '' }, {}, { orderId: '' })), { poId: 'chooseOrder', odcPermitNo: 'permit', odcValidTo: 'permitTo' });
  assert.deepEqual(keep(checkShipment({ eta: '2026-12-20', isOdc: true, odcPermitNo: 'P-9', odcValidTo: '2026-12-19' }, { 11: '0', 12: '50.001' }, o)), { odcValidTo: 'permitBeforeEta', 'lines.11.qty': 'qtyAbove', 'lines.12.qty': 'qtyBalance' });
  assert.deepEqual(keep(checkShipment({ transporter: 't'.repeat(121), vehicleNo: 'v'.repeat(31), lrNo: 'l'.repeat(61), ewayBillNo: 'e'.repeat(31), eta: '20/12/2026' }, {}, o)), { transporter: 'text120', vehicleNo: 'text30', lrNo: 'text60', ewayBillNo: 'text30', eta: 'date' });
});

test('P432 a dispatch needs the arrival not before it and the LR on the shipment; a tracking event needs a place, note or arrival', () => {
  assert.deepEqual(checkDispatch({ dispatchedOn: today, eta: '2026-12-15' }), {});
  assert.deepEqual(checkDispatch({ dispatchedOn: today, eta: today }), {}, 'it may arrive the same day');
  assert.deepEqual(keep(checkDispatch({ dispatchedOn: today, eta: '' }, { hasLr: false })), { eta: 'etaNeeded', lrNo: 'lrNeeded' });
  assert.deepEqual(keep(checkDispatch({ dispatchedOn: today, eta: '2026-12-07' })), { eta: 'etaBeforeDispatch' });
  assert.deepEqual(checkTrack({ location: 'Nashik', note: '', eta: '' }), {});
  assert.deepEqual(checkTrack({ location: '', note: '', eta: '2026-12-20' }), {});
  assert.deepEqual(keep(checkTrack({ location: '', note: '', eta: '' })), { location: 'trackSomething' });
  assert.deepEqual(keep(checkTrack({ location: 'l'.repeat(121), note: 'n'.repeat(301), eta: 'soon' })), { location: 'text120', note: 'text300', eta: 'date' });
});

test('P433 a prequalification: saving needs the vendor and a category; sending needs every section, a validity after today and a strategic visit report', () => {
  const f = { partnerId: '3', categoryIds: [1], regions: 'WEST, NORTH', strategic: false, validUntil: '2027-12-08', visitDate: '', visitNotes: '', conditions: '', scores: all('80'), notes: {} };
  assert.deepEqual(checkPreq(f, SECTIONS, { send: true, today }), {});
  assert.deepEqual(checkPreq({ ...f, scores: { FINANCIALS: '70' }, validUntil: '' }, SECTIONS, { today }), {}, 'a draft may be partly scored and without validity');
  assert.deepEqual(keep(checkPreq({ ...f, partnerId: '', categoryIds: [] }, SECTIONS, { today })), { partnerId: 'vendor', categoryIds: 'category' });
  assert.deepEqual(keep(checkPreq({ ...f, scores: { ...all('80'), CAPACITY: '', REFERENCES: '101' }, validUntil: today }, SECTIONS, { send: true, today })), { 'scores.CAPACITY': 'scoreAll', 'scores.REFERENCES': 'score100', validUntil: 'validFuture' });
  assert.deepEqual(keep(checkPreq({ ...f, validUntil: '', strategic: true }, SECTIONS, { send: true, today })), { validUntil: 'validNeeded', visitNotes: 'visitReport' });
  assert.deepEqual(keep(checkPreq({ ...f, regions: Array.from({ length: 21 }, (_, i) => `R${i}`).join(','), visitDate: '2026-12-09', categoryIds: Array.from({ length: 31 }, (_, i) => i + 1) }, SECTIONS, { today })), { regions: 'regions20', visitDate: 'dateNotFuture', categoryIds: 'category30' });
  assert.deepEqual(keep(checkPreq({ ...f, notes: { FINANCIALS: 'n'.repeat(501) }, visitNotes: 'v'.repeat(2001), conditions: 'c'.repeat(1001) }, SECTIONS, { today })), { 'notes.FINANCIALS': 'text500', visitNotes: 'text2000', conditions: 'text1000' });
  assert.deepEqual(checkPreq({ ...f, partnerId: '' }, SECTIONS, { editing: true, today }), {}, 'a draft keeps its vendor');
});

test('P435 a scorecard period, an input of 0 to 100, an action with a title, a due date for a corrective action request and an answer', () => {
  for (const p of ['2026-Q3', '2026-09', ' 2026-Q1 ']) assert.deepEqual(checkScorePeriod(p), {}, p);
  for (const p of ['2026-Q5', '2026-13', '26-Q3', '']) assert.deepEqual(keep(checkScorePeriod(p)), { period: 'period' }, p);
  assert.deepEqual(checkScoreInput({ period: '2026-Q3', value: '90', note: '' }), {});
  assert.deepEqual(checkScoreInput({ period: '2026-Q3', value: '0', note: '' }), {}, 'zero is a value');
  assert.deepEqual(keep(checkScoreInput({ period: 'Q3', value: '', note: 'n'.repeat(501) })), { period: 'period', value: 'score100', note: 'text500' });
  assert.deepEqual(keep(checkScoreInput({ period: '2026-09', value: '100.5' })), { value: 'score100' });
  assert.deepEqual(checkVendorAction({ kind: 'CAR', title: 'Improve dispatch planning', dueDate: '2026-12-31' }, { today }), {});
  assert.deepEqual(checkVendorAction({ kind: 'REVIEW', title: 'Quarterly review', dueDate: '' }, { today }), {}, 'a review needs no due date');
  assert.deepEqual(keep(checkVendorAction({ kind: 'CAR', title: 'ab', dueDate: '', owner: 'o'.repeat(61), detail: 'd'.repeat(2001) }, { today })), { title: 'title3', dueDate: 'carDue', owner: 'text60', detail: 'text2000' });
  assert.deepEqual(keep(checkVendorAction({ kind: 'DEVELOPMENT', title: 'Train the welders', dueDate: '2026-12-07' }, { today })), { dueDate: 'dueNotPast' });
  assert.deepEqual(checkResponse('Done'), {});
  assert.deepEqual(keep(checkResponse('ok')), { response: 'response3' });
});

test('P437-P439 a survey, a correction, an index and pasted index lines', () => {
  assert.deepEqual(checkSurvey({ itemId: '5', uom: 'bag', rate: '399.5', date: today, region: 'WEST', spec: '', note: '' }, { today }), {});
  assert.deepEqual(keep(checkSurvey({ itemId: '', uom: '', rate: '0', date: '2026-12-09', region: 'r'.repeat(31), spec: 's'.repeat(81), note: 'n'.repeat(501) }, { today })), { itemId: 'item', uom: 'uom', rate: 'moneyAbove', date: 'dateNotFuture', region: 'text30', spec: 'text80', note: 'text500' });
  assert.deepEqual(keep(checkSurvey({ itemId: '5', uom: 'bag', rate: '1.005', date: 'today' }, { today })), { rate: 'moneyAbove', date: 'date' });
  assert.deepEqual(checkCorrection({ rate: '399', reason: 'Keyed the price of a different grade' }), {});
  assert.deepEqual(keep(checkCorrection({ rate: '', reason: 'typo' })), { rate: 'moneyAbove', reason: 'reason5' });
  assert.deepEqual(checkRateIndex({ group: 'CEMENT', region: '', period: '2026-12', value: '118.5' }, { today }), {});
  assert.deepEqual(keep(checkRateIndex({ group: 'C', region: 'r'.repeat(31), period: '2027-01', value: '0' }, { today })), { group: 'group40', region: 'text30', period: 'monthNotFuture', value: 'positive' });
  assert.deepEqual(keep(checkRateIndex({ group: 'STEEL', period: '2026-9', value: '1' }, { today })), { period: 'month' });
  const ok = readIndexLines('STEEL, WEST, 2026-11, 103.5\n\nCEMENT, , 2026-12, 118', { today });
  assert.deepEqual(ok, { rows: [{ group: 'STEEL', region: 'WEST', period: '2026-11', value: 103.5 }, { group: 'CEMENT', region: undefined, period: '2026-12', value: 118 }], found: {}, line: null });
  const bad = readIndexLines('STEEL, WEST, 2026-11, 103.5\nSTEEL, WEST, 2027-01, 104', { today });
  assert.equal(bad.line, 2); keep(bad.found);
  assert.deepEqual(keep(readIndexLines('  \n', { today }).found), { paste: 'pasteNone' });
  assert.deepEqual(keep(readIndexLines(Array.from({ length: 501 }, () => 'STEEL, WEST, 2026-11, 1').join('\n'), { today }).found), { paste: 'paste500' });
});

test('P431-P440 every key the checks give, and the page wording, exists in English and Hindi', () => {
  assert.ok(seen.size > 40, `${seen.size} keys seen`);
  for (const k of seen) for (const [lang, d] of [['en', en], ['hi', hi]]) assert.ok(d[`check.${k}`], `${lang} check.${k}`);
  for (const k of ['x.irnAsk', 'x.punchHelp', 'x.deliverAsk', 'x.toShip', 'v.suspSendAsk', 'v.closeActionAsk', 'v.notMeasured', 'v.measuredOf', 'v.weighted', 'v.rated', 'i.correctAsk', 'i.uploadAsk', 'i.pasteHelp', 'i.overrun', 'i.saving', 'i.nothingToBuy', 'n.listedOf', 'n.notWorkedOut', 'n.chartNone', 'n.chartsExact'])
    for (const [lang, d] of [['en', en], ['hi', hi]]) assert.ok(d[k], `${lang} ${k}`);
  assert.match(en['check.pasteLine'], /\{n\}/); assert.match(hi['check.pasteLine'], /\{n\}/);
});
