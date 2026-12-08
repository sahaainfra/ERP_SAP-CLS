import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAlloc, checkDecision, checkLoss, checkMonth, checkNorm, checkPeriod } from '../src/client/modules/site/checks.js';
import { checkMr } from '../src/client/modules/proc/mr-checks.js';
import en from '../src/shared/i18n/locales/en/site.js';
import hi from '../src/shared/i18n/locales/hi/site.js';
import te from '../src/shared/i18n/locales/te/site.js';
import enProc from '../src/shared/i18n/locales/en/proc.js';
import hiProc from '../src/shared/i18n/locales/hi/proc.js';

// Parts 14.05 to 14.07 and 15.01 (progress periods, productivity, project control, material requests).
// P401-P410: the checks the period, norm, loss, allocation, control and material request pages say before anything is sent mirror the server's (site/validators.js parts 14.05 to 14.07, control.js,
// proc/validators.js and mr.js). Each returns the field and a key the page words as site.check.<key> or proc.check.<key>; an empty result means the page sends and the server decides.
const seen = new Set(); const keep = (o) => { Object.values(o).forEach((v) => seen.add(v)); return o; };
const procSeen = new Set(); const keepProc = (o) => { Object.values(o).forEach((v) => procSeen.add(v)); return o; };

test('P401 a period: its end within the week or month, not before the start, not after today', () => {
  const ok = { periodType: 'MONTH', periodEnd: '2026-11-30', actualCost: '420000', adjustments: [] };
  const at = { start: '2026-11-01', today: '2026-12-08' };
  assert.deepEqual(checkPeriod(ok, at), {});
  assert.deepEqual(keep(checkPeriod({ ...ok, periodEnd: '' }, at)), { periodEnd: 'date' });
  assert.deepEqual(keep(checkPeriod({ ...ok, periodEnd: '2026-10-31' }, at)), { periodEnd: 'toBeforeFrom' });
  assert.deepEqual(keep(checkPeriod({ ...ok, periodEnd: '2026-12-09' }, at)), { periodEnd: 'notFuture' });
  assert.deepEqual(checkPeriod({ ...ok, periodEnd: '2026-12-02' }, at), {}, '32 days is a month');
  assert.deepEqual(keep(checkPeriod({ ...ok, periodEnd: '2026-12-03' }, at)), { periodEnd: 'month32' });
  assert.deepEqual(checkPeriod({ ...ok, periodType: 'WEEK', periodEnd: '2026-11-08' }, at), {}, '8 days is a week');
  assert.deepEqual(keep(checkPeriod({ ...ok, periodType: 'WEEK', periodEnd: '2026-11-09' }, at)), { periodEnd: 'week8' });
  assert.deepEqual(checkPeriod({ ...ok, periodEnd: '2026-11-01' }, at), {}, 'a period of one day');
  assert.deepEqual(checkPeriod({ ...ok, periodEnd: '2026-11-30' }, { today: '2026-12-08' }), {}, 'no start known yet: the server decides the length');
});

test('P401 a period: the actual cost of zero or more with 2 decimals, hidden cost not checked', () => {
  const ok = { periodType: 'MONTH', periodEnd: '2026-11-30', actualCost: '', adjustments: [] };
  assert.deepEqual(checkPeriod(ok), {}, 'no cost given');
  assert.deepEqual(checkPeriod({ ...ok, actualCost: '0' }), {});
  assert.deepEqual(keep(checkPeriod({ ...ok, actualCost: '-1' })), { actualCost: 'money' });
  assert.deepEqual(checkPeriod({ ...ok, actualCost: '12.345' }), { actualCost: 'money' });
  assert.deepEqual(checkPeriod({ ...ok, actualCost: '12.345' }, { cost: false }), {}, 'one who may not see the cost sends none');
});

test('P401 a period: each adjustment names an activity once, a quantity other than zero, a reason of 5 to 1000', () => {
  const base = { periodType: 'MONTH', periodEnd: '2026-11-30', actualCost: '' };
  const adj = { activityCode: 'A20', qty: '5', reason: 'The measured sheet shows more' };
  assert.deepEqual(checkPeriod({ ...base, adjustments: [adj, { ...adj, activityCode: 'A10', qty: '-2.5' }] }), {}, 'a quantity may be taken off');
  assert.deepEqual(keep(checkPeriod({ ...base, adjustments: [{ activityCode: '', qty: '0', reason: 'x' }] })), { 'adjustments.0.activityCode': 'activity', 'adjustments.0.qty': 'adjQty', 'adjustments.0.reason': 'reason5' });
  assert.deepEqual(keep(checkPeriod({ ...base, adjustments: [adj, adj] })), { 'adjustments.1.activityCode': 'oncePerActivity' });
  assert.deepEqual(checkPeriod({ ...base, adjustments: [{ ...adj, qty: '1.0005' }] }), { 'adjustments.0.qty': 'adjQty' });
  assert.deepEqual(checkPeriod({ ...base, adjustments: [{ ...adj, qty: '' }] }), { 'adjustments.0.qty': 'adjQty' });
  assert.deepEqual(keep(checkPeriod({ ...base, adjustments: [{ ...adj, reason: 'x'.repeat(1001) }] })), { 'adjustments.0.reason': 'text1000' });
});

test('P405 a norm: the project and activity (new only), an output above zero, the date, a note up to 500', () => {
  const ok = { projectId: '3', activityCode: 'A10', outputPerUnit: '1.5', effectiveFrom: '2026-11-08', note: '' };
  assert.deepEqual(checkNorm(ok), {});
  assert.deepEqual(keep(checkNorm({ ...ok, projectId: '', activityCode: '' })), { projectId: 'project', activityCode: 'activity' });
  assert.deepEqual(checkNorm({ ...ok, projectId: '', activityCode: '' }, { editing: true }), {}, 'an edit keeps the project and activity');
  for (const v of ['', '0', '-1', '1.2345', '10000001', 'x']) assert.deepEqual(keep(checkNorm({ ...ok, outputPerUnit: v })), { outputPerUnit: 'output' }, v);
  assert.deepEqual(checkNorm({ ...ok, outputPerUnit: '10000000' }), {}, 'the largest output');
  assert.deepEqual(keep(checkNorm({ ...ok, effectiveFrom: '' })), { effectiveFrom: 'date' });
  assert.deepEqual(keep(checkNorm({ ...ok, note: 'n'.repeat(501) })), { note: 'text500' });
});

test('P404 lost hours: the site, a day not after today, the reason, hours above 0 up to 240', () => {
  const ok = { siteId: '4', date: '2026-12-06', reasonCode: 'MATERIAL_SHORTAGE', hoursLost: '4', note: '' };
  assert.deepEqual(checkLoss(ok, { today: '2026-12-08' }), {});
  assert.deepEqual(keep(checkLoss({ ...ok, siteId: '', date: '' })), { siteId: 'site', date: 'date' });
  assert.deepEqual(keep(checkLoss({ ...ok, date: '2026-12-09' }, { today: '2026-12-08' })), { date: 'notFuture' });
  assert.deepEqual(keep(checkLoss({ ...ok, reasonCode: '' })), { reasonCode: 'lossReason' });
  for (const v of ['', '0', '240.5', '1.0001']) assert.deepEqual(keep(checkLoss({ ...ok, hoursLost: v })), { hoursLost: 'hours240' }, v);
  assert.deepEqual(checkLoss({ ...ok, hoursLost: '240' }), {}, 'ten days of a crew');
  assert.deepEqual(keep(checkLoss({ ...ok, note: 'n'.repeat(501) })), { note: 'text500' });
});

test('P409 an allocation proposed: what the cost came without is chosen', () => {
  assert.deepEqual(keep(checkAlloc({ wbsId: '', costCodeId: '' }, 'NO_WBS_NO_COST_CODE')), { wbsId: 'wbs', costCodeId: 'costCode' });
  assert.deepEqual(checkAlloc({ wbsId: '', costCodeId: '7' }, 'NO_WBS'), { wbsId: 'wbs' });
  assert.deepEqual(checkAlloc({ wbsId: '5', costCodeId: '' }, 'NO_WBS'), {}, 'the cost code is not asked when the cost has one');
  assert.deepEqual(checkAlloc({ wbsId: '', costCodeId: '' }, 'NO_COST_CODE'), { costCodeId: 'costCode' });
  assert.deepEqual(checkAlloc({ wbsId: '5', costCodeId: '7', note: 'n'.repeat(501) }, 'NO_WBS_NO_COST_CODE'), { note: 'text500' });
  assert.deepEqual(checkDecision('return', 'no'), { comment: 'reason5' }, 'a return says why');
  assert.deepEqual(checkDecision('approve', ''), {});
});

test('P407/P408 a control month as YYYY-MM or none', () => {
  assert.deepEqual(checkMonth(''), {}, 'the project to date');
  assert.deepEqual(checkMonth('2026-11'), {});
  for (const v of ['2026-13', '2026-1', 'Nov 2026', '2026-11-01']) assert.deepEqual(keep(checkMonth(v)), { period: 'month' }, v);
});

test('P410 a material request: the site, a date not before today, lines with a quantity above zero', () => {
  const f = { projectId: '3', siteId: '4', requiredBy: '2026-12-11', purpose: '' }; const line = { itemId: 9, qty: '40', uom: 'bag' };
  assert.deepEqual(checkMr(f, [line], { today: '2026-12-08' }), {});
  assert.deepEqual(checkMr(f, [line], { today: '2026-12-11' }), {}, 'needed today');
  assert.deepEqual(keepProc(checkMr({ ...f, projectId: '', siteId: '', requiredBy: '' }, [line])), { projectId: 'project', siteId: 'site', requiredBy: 'date' });
  assert.deepEqual(keepProc(checkMr(f, [line], { today: '2026-12-12' })), { requiredBy: 'notPast' });
  assert.deepEqual(keepProc(checkMr(f, [])), { lines: 'lines' });
  assert.deepEqual(keepProc(checkMr(f, Array.from({ length: 201 }, () => line))).lines, 'lines200');
  assert.deepEqual(keepProc(checkMr(f, [{ ...line, qty: '' }, { ...line, qty: '0' }, { ...line, qty: '1.0005' }, { ...line, uom: '' }])), { 'lines.0.qty': 'qtyAbove', 'lines.1.qty': 'qtyAbove', 'lines.2.qty': 'qtyAbove', 'lines.3.uom': 'uom' });
  assert.deepEqual(keepProc(checkMr({ ...f, purpose: 'p'.repeat(501) }, [line])), { purpose: 'text500' });
});

test('P401-P410 every key the checks give is worded in English, Hindi and Telugu (site) and English and Hindi (procurement)', () => {
  for (const k of seen) for (const [lang, d] of [['en', en], ['hi', hi], ['te', te]]) assert.ok(d[`check.${k}`], `${lang} check.${k}`);
  for (const k of procSeen) for (const [lang, d] of [['en', enProc], ['hi', hiProc]]) assert.ok(d[`check.${k}`], `${lang} proc check.${k}`);
  for (const k of ['cls.working', 'cls.fixFirst', 'cls.correlationId', 'mrn.sendAsk']) for (const [lang, d] of [['en', enProc], ['hi', hiProc]]) assert.ok(d[k], `${lang} proc ${k}`);
});
