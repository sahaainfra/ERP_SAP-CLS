import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAdvance, checkCsJustification, checkCsPicks, checkIndex, checkMilestone, checkNegotiation, checkPlan, checkPo, checkPoAmend, checkPvPeriod, checkRc, checkSe, checkSo } from '../src/client/modules/proc/proc-checks.js';
import en from '../src/shared/i18n/locales/en/proc.js';
import hi from '../src/shared/i18n/locales/hi/proc.js';

// Parts 15.04 to 15.07 (comparative statements, purchase orders and amendments, rate contracts, service orders and entry sheets, expediting plans).
// P421-P430: the checks these pages make before anything is sent match the server's (proc/validators.js parts 15.04 to 15.07 and the services). Each check returns the field and a key that the
// page words as proc.check.<key>. An empty result means the page sends the request and the server decides.
const seen = new Set(); const keep = (o) => { Object.values(o).forEach((v) => seen.add(v)); return o; };
const today = '2026-12-08';

test('P421 the award by hand: quantities of zero or more with 3 decimals, at least one vendor given a quantity', () => {
  assert.deepEqual(checkCsPicks({ '1:2': '600', '1:3': '0' }), {});
  assert.deepEqual(checkCsPicks({ '1:2': '300', '1:3': '300.5' }), {}, 'a split award');
  assert.deepEqual(keep(checkCsPicks({ '1:2': '0', '1:3': '0' })), { picks: 'chooseAward' });
  assert.deepEqual(keep(checkCsPicks({ '1:2': '-1', '1:3': '10' })), { 'picks.1:2': 'qtyZero' });
  assert.deepEqual(keep(checkCsPicks({ '1:2': '1.0005' })), { 'picks.1:2': 'qtyZero' });
});

test('P421 the justification: not the L1 needs a reason and 20 characters; never above 2000; a negotiation round names the vendor and 5 to 1000 characters', () => {
  assert.deepEqual(checkCsJustification({ reasonCode: '', justification: '' }), {}, 'the L1 needs none');
  assert.deepEqual(checkCsJustification({ reasonCode: 'DELIVERY', justification: 'Delivers in 7 days against 21 days' }, { nonL1: true }), {});
  assert.deepEqual(keep(checkCsJustification({ reasonCode: '', justification: 'Faster' }, { nonL1: true })), { reasonCode: 'reasonCode', justification: 'justify20' });
  assert.deepEqual(keep(checkCsJustification({ reasonCode: 'OTHER', justification: 'x'.repeat(2001) })), { justification: 'text2000' });
  assert.deepEqual(checkNegotiation({ vendorId: '4', note: 'Asked 2 % off' }), {});
  assert.deepEqual(keep(checkNegotiation({ vendorId: '', note: 'ok' })), { vendorId: 'vendor', note: 'note5' });
  assert.deepEqual(keep(checkNegotiation({ vendorId: '4', note: 'n'.repeat(1001) })), { note: 'text1000' });
});

test('P422 an advance against an order: an amount above zero with 2 decimals and a reason of 5 to 500', () => {
  assert.deepEqual(checkAdvance({ amount: '25000', reason: 'Mobilisation of the batching plant' }), {});
  assert.deepEqual(keep(checkAdvance({ amount: '0', reason: 'ok' })), { amount: 'moneyAbove', reason: 'reason5' });
  assert.deepEqual(keep(checkAdvance({ amount: '10.005', reason: 'r'.repeat(501) })), { amount: 'moneyAbove', reason: 'text500' });
});

test('P423 a new order from a statement, a rate contract or direct: the source, partial quantities within the contract, the reason, the lines and the terms', () => {
  const terms = { stateCode: '27', advancePct: '10', creditDays: '30' };
  assert.deepEqual(checkPo({ projectId: '1', source: 'CS', csId: '3', vendorId: '2', deliveryDate: '2026-12-20', ...terms }, [], { today }), {});
  assert.deepEqual(keep(checkPo({ projectId: '', source: 'CS', csId: '', vendorId: '', deliveryDate: '2026-12-01', ...terms }, [], { today })), { projectId: 'project', csId: 'chooseCs', vendorId: 'vendor', deliveryDate: 'notPast' });
  const rc = { projectId: '1', source: 'RATE_CONTRACT', rcId: '5', deliveryDate: '2026-12-20', ...terms };
  assert.deepEqual(checkPo({ ...rc, rcQty: { 11: '2500' } }, [], { today, remaining: { 11: 10000 } }), {}, 'a part of what is left on the contract');
  assert.deepEqual(keep(checkPo({ ...rc, rcQty: { 11: '10000.001' } }, [], { today, remaining: { 11: 10000 } })), { 'rc.11.qty': 'qtyBalance' });
  assert.deepEqual(keep(checkPo({ ...rc, rcQty: { 11: '0' } }, [], { today, remaining: { 11: 10000 } })), { 'rc.11.qty': 'qtyAbove' });
  assert.deepEqual(keep(checkPo({ ...rc, rcId: '', rcQty: {} }, [], { today })), { rcId: 'chooseRc' });
  assert.deepEqual(keep(checkPo({ ...rc, rcQty: {} }, [], { today })), { lines: 'lines' });
  const direct = { projectId: '1', source: 'DIRECT', vendorId: '9', directReason: 'Only stockist in the district', ...terms };
  const line = { qty: '100', rate: '65', discountPct: '', dueDate: '2026-12-20' };
  assert.deepEqual(checkPo(direct, [line], { today }), {});
  assert.deepEqual(keep(checkPo({ ...direct, directReason: 'urgent' }, [line], { today })), { directReason: 'reason10' });
  assert.deepEqual(keep(checkPo(direct, [], { today })), { lines: 'lines' });
  assert.deepEqual(keep(checkPo(direct, [{ qty: '0', rate: '-1', discountPct: '101', dueDate: '' }], { today })), { 'lines.0.qty': 'qtyAbove', 'lines.0.rate': 'money', 'lines.0.discountPct': 'pct', 'lines.0.schedule': 'date' });
  assert.deepEqual(keep(checkPo({ ...direct, stateCode: '7', advancePct: '101', creditDays: '366', paymentTerms: 'p'.repeat(501) }, [line], { today })),
    { 'terms.deliveryStateCode': 'stateCode', 'terms.advancePct': 'pct', 'terms.creditDays': 'days365', 'terms.paymentTerms': 'text500' });
  assert.deepEqual(checkPo({ source: 'CS', ...terms }, [], { editing: true, today }), {}, 'editing a draft keeps its source');
  assert.deepEqual(keep(checkPo({ source: 'CS', ...terms, stateCode: '' }, [], { editing: true, today })), { 'terms.deliveryStateCode': 'stateCode' }, 'the place of supply is always needed');
});

test('P424 an amendment: a reason of 5, something changed, a quantity never below what was received', () => {
  const lines = [{ id: 7, receivedQty: 200 }, { id: 8, receivedQty: 0 }];
  assert.deepEqual(checkPoAmend('Rate revised after negotiation', { 7: { rate: '355' } }, lines), {});
  assert.deepEqual(checkPoAmend('Payment terms eased', {}, lines, { termsChanged: true }), {});
  assert.deepEqual(keep(checkPoAmend('ok', {}, lines)), { reason: 'reason5', lines: 'nothingChanged' });
  assert.deepEqual(keep(checkPoAmend('Cut the order', { 7: { qty: '150' } }, lines)), { 'lines.7.qty': 'qtyReceived' }, 'below the 200 received');
  assert.deepEqual(checkPoAmend('Cut the order', { 7: { qty: '200' } }, lines), {}, 'down to what was received');
  assert.deepEqual(keep(checkPoAmend('Many fixes', { 8: { qty: '0', rate: 'x', discountPct: '100.5', dueDate: '20-12-2026' } }, lines)),
    { 'lines.8.qty': 'qtyAbove', 'lines.8.rate': 'money', 'lines.8.discountPct': 'pct', 'lines.8.schedule': 'date' });
});

test('P426 a rate contract: title, vendor, validity, ceiling, the index formula with a linked line, rates; an index value and a variation period', () => {
  const f = { title: 'Steel TMT 2027', vendorId: '2', validFrom: '2026-12-08', validTo: '2027-12-07', ceilingValue: '600000', paymentTerms: '', terms: '', pvOn: false };
  const l = { rate: '60', ceilingQty: '10000', pvLinked: false };
  assert.deepEqual(checkRc(f, [l]), {});
  assert.deepEqual(keep(checkRc({ ...f, title: 'TM', vendorId: '', validTo: '2026-12-07', ceilingValue: '-1' }, [l])), { title: 'title3', vendorId: 'vendor', validTo: 'toBeforeFrom', ceilingValue: 'money' });
  assert.deepEqual(checkRc({ ...f, vendorId: '' }, [l], { editing: true }), {}, 'the vendor of a draft does not change');
  assert.deepEqual(keep(checkRc(f, [])), { lines: 'lines' });
  assert.deepEqual(keep(checkRc(f, [{ rate: '', ceilingQty: '-2' }])), { 'lines.0.rate': 'money', 'lines.0.ceilingQty': 'qtyZero' });
  const pv = { ...f, pvOn: true, indexCode: 'WPI-STL', basePeriod: '2026-04', baseIndex: '152.3', linkedPct: '80' };
  assert.deepEqual(checkRc(pv, [{ ...l, pvLinked: true }]), {});
  assert.deepEqual(keep(checkRc(pv, [l])), { lines: 'pvLines' });
  assert.deepEqual(keep(checkRc({ ...pv, indexCode: 'W', basePeriod: '2026-4', baseIndex: '0', linkedPct: '120' }, [{ ...l, pvLinked: true }])),
    { 'pv.indexCode': 'indexCode', 'pv.basePeriod': 'month', 'pv.baseIndex': 'positive', 'pv.linkedPct': 'pct' });
  assert.deepEqual(keep(checkRc({ ...f, paymentTerms: 'p'.repeat(501), terms: 't'.repeat(5001) }, [l])), { paymentTerms: 'text500', terms: 'text5000' });
  assert.deepEqual(checkIndex({ period: '2026-11', value: '158.25' }), {});
  assert.deepEqual(keep(checkIndex({ period: 'Nov', value: '0' })), { period: 'month', value: 'positive' });
  assert.deepEqual(checkPvPeriod('2026-11'), {});
  assert.deepEqual(keep(checkPvPeriod('')), { period: 'month' });
});

test('P427 a service order: project, vendor, title, scope of 10, the end not before the start, each line described with a quantity and a rate', () => {
  const f = { projectId: '1', vendorId: '3', title: 'Site security', scope: 'Round the clock guarding of the site', deliverables: '', paymentTerms: '', startDate: '2026-12-08', endDate: '2027-12-07' };
  const l = { description: 'Guards', qty: '12', rate: '40000' };
  assert.deepEqual(checkSo(f, [l]), {});
  assert.deepEqual(keep(checkSo({ ...f, projectId: '', vendorId: '', title: 'Se', scope: 'Guards', endDate: '2026-12-07' }, [l])), { projectId: 'project', vendorId: 'vendor', title: 'title3', scope: 'scope10', endDate: 'endBeforeStart' });
  assert.deepEqual(checkSo({ ...f, projectId: '', vendorId: '' }, [l], { editing: true }), {});
  assert.deepEqual(keep(checkSo({ ...f, scope: 's'.repeat(3001), deliverables: 'd'.repeat(2001) }, [l])), { scope: 'text3000', deliverables: 'text2000' });
  assert.deepEqual(keep(checkSo(f, [{ description: 'G', qty: '-1', rate: '' }])), { 'lines.0.description': 'describe2', 'lines.0.qty': 'qtyZero', 'lines.0.rate': 'money' });
  assert.deepEqual(keep(checkSo(f, [])), { lines: 'lines' });
});

test('P428 a service entry sheet: the order, the period inside it and in order, at least one line certified above zero', () => {
  const o = { soId: 4, start: '2026-10-09', end: '2027-10-08' };
  assert.deepEqual(checkSe({ periodFrom: '2026-11-08', periodTo: '2026-12-07' }, { 21: { qty: '1', note: '' } }, o), {});
  assert.deepEqual(checkSe({ periodFrom: '2026-11-08', periodTo: '2026-12-07' }, { 21: { qty: '0.5', note: '' }, 22: { qty: '', note: '' } }, o), {}, 'a part of a month; a blank line is skipped');
  assert.deepEqual(keep(checkSe({ periodFrom: '2026-11-08', periodTo: '2026-12-07' }, {}, { ...o, soId: null })), { soId: 'chooseOrder' });
  assert.deepEqual(keep(checkSe({ periodFrom: '2026-12-07', periodTo: '2026-11-08' }, { 21: { qty: '1' } }, o)), { periodTo: 'toBeforeFrom' });
  assert.deepEqual(keep(checkSe({ periodFrom: '2026-10-01', periodTo: '2026-10-31' }, { 21: { qty: '1' } }, o)), { periodFrom: 'periodInside' });
  assert.deepEqual(keep(checkSe({ periodFrom: '2026-11-08', periodTo: '2026-12-07' }, { 21: { qty: '' } }, o)), { lines: 'certifyOne' });
  assert.deepEqual(keep(checkSe({ periodFrom: '2026-11-08', periodTo: '2026-12-07' }, { 21: { qty: '0', note: 'n'.repeat(301) } }, o)), { 'lines.21.qty': 'qtyAbove', 'lines.21.note': 'text300' });
  assert.deepEqual(keep(checkSe({ periodFrom: '', periodTo: '2026-12-07' }, { 21: { qty: '1' } }, o)), { periodFrom: 'date' });
});

test('P430 an expediting plan: the order, the date required on site, transit 0 to 365, the expediter up to 60; a milestone actual date never in the future', () => {
  assert.deepEqual(checkPlan({ requiredOnSite: '2027-03-08', transitDays: '7', expediter: 'R. Kulkarni' }, { orderId: '9' }), {});
  assert.deepEqual(keep(checkPlan({ requiredOnSite: '', transitDays: '366', expediter: 'e'.repeat(61) }, { orderId: '' })), { poId: 'chooseOrder', requiredOnSite: 'date', transitDays: 'days365', expediter: 'text60' });
  assert.deepEqual(checkPlan({ requiredOnSite: '2027-03-08', transitDays: 0, expediter: '' }, { editing: true }), {}, 'a draft keeps its order; zero days in transit');
  assert.deepEqual(checkMilestone({ forecastDate: '2027-01-15', actualDate: today, remarks: '' }, { today }), {});
  assert.deepEqual(checkMilestone({ forecastDate: null, actualDate: null, remarks: null }, { today }), {}, 'nothing given yet');
  assert.deepEqual(keep(checkMilestone({ forecastDate: '15/01/2027', actualDate: '2026-12-09', remarks: 'r'.repeat(501) }, { today })), { forecastDate: 'date', actualDate: 'notFuture', remarks: 'text500' });
});

test('P421-P430 every key the checks give, and the page wording, exists in English and Hindi', () => {
  assert.ok(seen.size > 35, `${seen.size} keys seen`);
  for (const k of seen) for (const [lang, d] of [['en', en], ['hi', hi]]) assert.ok(d[`check.${k}`], `${lang} check.${k}`);
  for (const k of ['cls.sendAsk', 'cls.certifyAsk', 'cls.resendAsk', 'cls.advanceAsk', 'cls.amendSendAsk', 'cls.pvAsk', 'cls.total', 'cls.shown', 'cls.left', 'cls.none', 's.line', 'e.certify', 'o.lateBy', 'o.onTrack'])
    for (const [lang, d] of [['en', en], ['hi', hi]]) assert.ok(d[k], `${lang} ${k}`);
});
