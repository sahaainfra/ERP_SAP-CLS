import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAccept, checkAmend, checkAnswer, checkConsolidate, checkDecision, checkFulfil, checkParam, checkPr, checkProposal, checkQuestion, checkQuote, checkRfq, checkRun } from '../src/client/modules/proc/proc-checks.js';
import en from '../src/shared/i18n/locales/en/proc.js';
import hi from '../src/shared/i18n/locales/hi/proc.js';

// Parts 15.01 to 15.03 (material requests, requisitions, consolidation, MRP, proposals, heat-map, item parameters, RFQs and quotations).
// P411-P420: the checks these pages make before anything is sent match the server's (proc/validators.js, pr.js, rfq.js, item-params.js). Each check returns the field and a key that the
// page words as proc.check.<key>. An empty result means the page sends the request and the server decides.
const seen = new Set(); const keep = (o) => { Object.values(o).forEach((v) => seen.add(v)); return o; };
const today = '2026-12-08';

test('P411 a request met from stock: one line or more, above zero, not above what is open, a store for a transfer', () => {
  const lines = [{ id: 1, openQty: 40 }, { id: 2, openQty: 10 }];
  assert.deepEqual(checkFulfil({ 1: { qty: '40', mode: 'ISSUE' } }, lines), {});
  assert.deepEqual(checkFulfil({ 1: { qty: '12.5', mode: 'ISSUE' } }, lines), {}, 'a part is allowed');
  assert.deepEqual(keep(checkFulfil({}, lines)), { fulfil: 'fulfilNone' });
  assert.deepEqual(keep(checkFulfil({ 1: { qty: '', mode: 'ISSUE' } }, lines)), { fulfil: 'fulfilNone' }, 'a blank quantity is not a line');
  assert.deepEqual(keep(checkFulfil({ 1: { qty: '0', mode: 'ISSUE' } }, lines)), { 'fulfil.1.qty': 'qtyAbove' });
  assert.deepEqual(keep(checkFulfil({ 1: { qty: '40.001', mode: 'ISSUE' } }, lines)), { 'fulfil.1.qty': 'qtyOpen' });
  assert.deepEqual(keep(checkFulfil({ 2: { qty: '5', mode: 'TRANSFER', storeCode: '' } }, lines)), { 'fulfil.2.storeCode': 'store' });
  assert.deepEqual(checkFulfil({ 2: { qty: '5', mode: 'TRANSFER', storeCode: 'S1' } }, lines), {});
});

test('P412 a direct requisition: project, date not past, a reason of 10, 1 to 300 lines with quantity, unit, the service and a rate', () => {
  const f = { projectId: '7', requiredBy: today, directReason: 'Scaffold hire for the facade', purpose: '' };
  const line = { itemId: '', serviceDesc: 'Scaffold hire', qty: '1', uom: 'LS', estRate: '' };
  assert.deepEqual(checkPr(f, [line], { today }), {});
  assert.deepEqual(checkPr({ ...f, directReason: '' }, [line], { today, direct: false }), {}, 'from a request: no reason needed');
  assert.deepEqual(keep(checkPr({ ...f, projectId: '', requiredBy: '' }, [line], { today })), { projectId: 'project', requiredBy: 'date' });
  assert.deepEqual(keep(checkPr(f, [line], { today: '2026-12-09' })), { requiredBy: 'notPast' });
  assert.deepEqual(keep(checkPr({ ...f, directReason: 'too short' }, [line], { today })), { directReason: 'reason10' });
  assert.deepEqual(checkPr({ ...f, directReason: '0123456789' }, [line], { today }), {}, '10 characters is enough');
  assert.deepEqual(keep(checkPr({ ...f, isEmergency: true, emergencyReason: 'now' }, [line], { today })), { emergencyReason: 'reason10' });
  assert.deepEqual(keep(checkPr({ ...f, purpose: 'p'.repeat(501) }, [line], { today })), { purpose: 'text500' });
  assert.deepEqual(keep(checkPr(f, [], { today })), { lines: 'lines' });
  assert.equal(keep(checkPr(f, Array.from({ length: 301 }, () => line), { today })).lines, 'lines300');
  assert.deepEqual(checkPr(f, Array.from({ length: 300 }, () => line), { today }), {});
  assert.deepEqual(keep(checkPr(f, [{ ...line, serviceDesc: 'x' }, { ...line, qty: '0' }, { ...line, uom: ' ' }, { ...line, estRate: '-1' }, { ...line, estRate: '1.005' }], { today })),
    { 'lines.0.serviceDesc': 'service', 'lines.1.qty': 'qtyAbove', 'lines.2.uom': 'uom', 'lines.3.estRate': 'money', 'lines.4.estRate': 'money' });
  assert.deepEqual(checkPr(f, [{ ...line, itemId: '9', serviceDesc: '' }], { today }), {}, 'an item needs no service text');
});

test('P413 consolidation: 1 to 50 requests', () => {
  assert.deepEqual(checkConsolidate([1]), {});
  assert.deepEqual(keep(checkConsolidate([])), { mrIds: 'chooseMr' });
  assert.deepEqual(checkConsolidate(Array.from({ length: 50 }, (_, i) => i)), {});
  assert.deepEqual(keep(checkConsolidate(Array.from({ length: 51 }, (_, i) => i))), { mrIds: 'mr50' });
});

test('P414 an MRP run: project, 1 to 52 weeks, a buffer of 0 to 60 days', () => {
  const f = { projectId: '7', horizonWeeks: '8', bufferDays: '7' };
  assert.deepEqual(checkRun(f), {});
  assert.deepEqual(checkRun({ ...f, horizonWeeks: '52', bufferDays: '0' }), {});
  assert.deepEqual(keep(checkRun({ projectId: '', horizonWeeks: '0', bufferDays: '61' })), { projectId: 'project', horizonWeeks: 'weeks52', bufferDays: 'days60' });
  assert.deepEqual(keep(checkRun({ ...f, horizonWeeks: '53' })), { horizonWeeks: 'weeks52' });
  assert.deepEqual(keep(checkRun({ ...f, horizonWeeks: '2.5', bufferDays: '' })), { horizonWeeks: 'weeks52', bufferDays: 'days60' });
});

test('P415 a proposal changed and accepted', () => {
  const f = { qty: '120', requiredBy: today, note: '' };
  assert.deepEqual(checkProposal(f), {});
  assert.deepEqual(keep(checkProposal({ qty: '0', requiredBy: '08/12/2026', note: 'n'.repeat(301) })), { qty: 'qtyAbove', requiredBy: 'date', note: 'text300' });
  assert.deepEqual(checkProposal({ ...f, requiredBy: '2020-01-01' }), {}, 'a past date is the server’s to judge');
  assert.deepEqual(checkAccept([1]), {});
  assert.deepEqual(keep(checkAccept([])), { ids: 'chooseProposal' });
  assert.deepEqual(keep(checkAccept(Array.from({ length: 101 }, (_, i) => i))), { ids: 'proposal100' });
});

test('P417 item planning parameters: the item, lead time 0 to 730, quantities of zero or more, the start date, a note', () => {
  const f = { itemId: '3', leadTimeDays: '45', moq: '10', packSize: '', safetyStock: '0', effectiveFrom: today, capacityNote: '' };
  assert.deepEqual(checkParam(f), {});
  assert.deepEqual(checkParam({ ...f, itemId: '' }, { editing: true }), {}, 'an edit keeps its item');
  assert.deepEqual(keep(checkParam({ ...f, itemId: '' })), { itemId: 'item' });
  assert.deepEqual(keep(checkParam({ ...f, leadTimeDays: '731' })), { leadTimeDays: 'lead730' });
  assert.deepEqual(checkParam({ ...f, leadTimeDays: '730' }), {});
  assert.deepEqual(keep(checkParam({ ...f, leadTimeDays: '1.5', moq: '-1', packSize: '0.0001', effectiveFrom: '', capacityNote: 'c'.repeat(501) })),
    { leadTimeDays: 'lead730', moq: 'qtyZero', packSize: 'qtyZero', effectiveFrom: 'date', capacityNote: 'text500' });
});

test('P419 an RFQ: title, due date not past, validity, lines with a partial quantity but never more than is left, vendors, justification', () => {
  const f = { projectId: '7', title: 'Cement for the tower', dueDate: '2026-12-15', validityDays: '30', justification: '' };
  const at = { today, balance: { 11: 1000 }, vendors: 2 };
  assert.deepEqual(checkRfq(f, { 11: '1000' }, at), {});
  assert.deepEqual(checkRfq(f, { 11: '600' }, at), {}, 'a partial quantity');
  assert.deepEqual(keep(checkRfq(f, { 11: '1000.5' }, at)), { 'lines.11.qty': 'qtyBalance' });
  assert.deepEqual(checkRfq(f, { 11: '5000' }, { today }), {}, 'no balance known: the server decides');
  assert.deepEqual(keep(checkRfq(f, { 11: '0' }, at)), { 'lines.11.qty': 'qtyAbove' });
  assert.deepEqual(keep(checkRfq(f, {}, at)), { lines: 'rfqLines' });
  assert.deepEqual(keep(checkRfq({ ...f, projectId: '', title: 'Ce', dueDate: '2026-12-07', validityDays: '366' }, { 11: '1' }, at)),
    { projectId: 'project', title: 'title3', dueDate: 'dueNotPast', 'terms.validityDays': 'validity365' });
  assert.deepEqual(checkRfq({ ...f, dueDate: today, validityDays: '' }, { 11: '1' }, at), {}, 'due today, no validity');
  assert.deepEqual(keep(checkRfq(f, { 11: '1' }, { ...at, vendors: 51 })), { vendors: 'vendors50' });
  assert.deepEqual(keep(checkRfq({ ...f, justification: 'only one vendor' }, { 11: '1' }, at)), { justification: 'justify20' });
  assert.deepEqual(keep(checkRfq({ ...f, justification: 'j'.repeat(1001) }, { 11: '1' }, at)), { justification: 'text1000' });
});

test('P418 the RFQ page: a question, an answer, a decision, an amended due date', () => {
  assert.deepEqual(checkQuestion('Is OPC 53 acceptable?'), {});
  assert.deepEqual(keep(checkQuestion('why')), { question: 'question5' });
  assert.deepEqual(keep(checkQuestion('q'.repeat(1001))), { question: 'text1000' });
  assert.deepEqual(checkAnswer('Yes'), {});
  assert.deepEqual(keep(checkAnswer('y')), { answer: 'answer2' });
  assert.deepEqual(keep(checkAnswer('a'.repeat(2001))), { answer: 'text2000' });
  assert.deepEqual(checkDecision('approve', ''), {});
  assert.deepEqual(keep(checkDecision('return', 'no')), { comment: 'reason5' });
  assert.deepEqual(checkDecision('reject', 'Rates are stale'), {});
  assert.deepEqual(checkAmend('2026-12-20', { today }), {});
  assert.deepEqual(keep(checkAmend('2026-12-01', { today })), { dueDate: 'dueNotPast' });
  assert.deepEqual(keep(checkAmend('', { today })), { dueDate: 'date' });
});

test('P420 a quotation keyed in: RFQ, vendor, validity, delivery, an offered line, rates, percentages and charges', () => {
  const f = { rfqId: '5', vendorId: '2', validUntil: '2026-12-31', deliveryDays: '10', deviations: '' };
  const row = { rate: '360', offeredQty: '500', discountPct: '2', gstRate: '28', freight: '1000', loading: '', otherCharges: '' };
  assert.deepEqual(checkQuote(f, [row], { today }), {});
  assert.deepEqual(checkQuote(f, [row, { rate: '' }], { today }), {}, 'a line not quoted is skipped');
  assert.deepEqual(keep(checkQuote({ rfqId: '', vendorId: '', validUntil: '2026-12-07', deliveryDays: '1001', deviations: 'd'.repeat(1001) }, [row], { today })),
    { rfqId: 'rfq', vendorId: 'vendor', validUntil: 'validNotPast', deliveryDays: 'days1000', deviations: 'text1000' });
  assert.deepEqual(keep(checkQuote(f, [{ rate: '' }], { today })), { lines: 'quoteLine' });
  assert.deepEqual(keep(checkQuote(f, [{ ...row, offeredQty: '0' }], { today })), { lines: 'quoteLine' });
  assert.deepEqual(keep(checkQuote(f, [row, { ...row, rate: '1.005', offeredQty: '-1', discountPct: '101', gstRate: 'x', freight: '-5' }], { today })),
    { 'lines.1.rate': 'money', 'lines.1.offeredQty': 'qtyZero', 'lines.1.discountPct': 'pct', 'lines.1.gstRate': 'pct', 'lines.1.freight': 'money' });
});

test('P411-P420 every key the checks give, and the page wording, exists in English and Hindi', () => {
  assert.ok(seen.size > 30, `${seen.size} keys seen`);
  for (const k of seen) for (const [lang, d] of [['en', en], ['hi', hi]]) assert.ok(d[`check.${k}`], `${lang} check.${k}`);
  for (const k of ['cls.related', 'cls.readAt', 'cls.fileReady', 'mr.sendAsk', 'pr.sendNewAsk', 'con.createAsk', 'prop.acceptAsk', 'param.sendAsk', 'rfq.issueAsk', 'qe.recordAsk', 'hm.weekNet'])
    for (const [lang, d] of [['en', en], ['hi', hi]]) assert.ok(d[k], `${lang} ${k}`);
});
