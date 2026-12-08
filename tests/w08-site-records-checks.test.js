import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkClosing, checkDiary, checkHindrance, checkInstruction, checkRange, checkVisitor, checkWeather } from '../src/client/modules/site/checks.js';
import en from '../src/shared/i18n/locales/en/site.js';
import hi from '../src/shared/i18n/locales/hi/site.js';
import te from '../src/shared/i18n/locales/te/site.js';

// Parts 14.02 to 14.05 (DPR reports, site conditions, instructions, progress).
// P391-P400: the checks the DPR report, compliance, weather, hindrance, diary, visitor and instruction pages say before anything is sent mirror the server's (site/validators.js parts 14.02 to 14.05,
// dpr-reports.js). Each returns the field and a key the page words as site.check.<key>; an empty result means the page sends and the server decides.
const seen = new Set(); const keep = (o) => { Object.values(o).forEach((v) => seen.add(v)); return o; };

test('P391/P392 a report window of at most 93 days', () => {
  assert.deepEqual(keep(checkRange({ from: '2026-12-01', to: '2026-12-07' })), {});
  assert.deepEqual(keep(checkRange({ from: '', to: '7/12/2026' })), { from: 'date', to: 'date' });
  assert.deepEqual(keep(checkRange({ from: '2026-12-07', to: '2026-12-01' })), { to: 'toBeforeFrom' });
  assert.deepEqual(checkRange({ from: '2026-09-01', to: '2026-12-02' }), {}, '93 days is allowed');
  assert.deepEqual(keep(checkRange({ from: '2026-09-01', to: '2026-12-03' })), { to: 'range93' });
  assert.deepEqual(checkRange({ from: '2026-12-01', to: '2026-12-01' }), {}, 'one day');
});

test('P393 a weather record', () => {
  const ok = { siteId: 3, date: '2026-12-07', rainfallMm: '12', tempMin: '18', tempMax: '31', humidityPct: '70', windKmh: '9.5', hoursLost: '2.5', shutdown: false, shutdownReason: '', notes: '' };
  assert.deepEqual(checkWeather(ok), {});
  assert.deepEqual(checkWeather({ ...ok, rainfallMm: '', tempMin: '', tempMax: '', humidityPct: '', windKmh: '', hoursLost: '' }), {}, 'all readings may be left out');
  assert.deepEqual(keep(checkWeather({ ...ok, siteId: null, date: '' })), { siteId: 'site', date: 'date' });
  assert.deepEqual(checkWeather({ ...ok, siteId: null, date: '' }, { editing: true }), {}, 'an edit keeps its site and day');
  assert.deepEqual(keep(checkWeather({ ...ok, rainfallMm: '2001', tempMin: '-81', tempMax: '71', humidityPct: '50.5', windKmh: '501', hoursLost: '25' })), { rainfallMm: 'rainMm', tempMin: 'temp', tempMax: 'temp', humidityPct: 'pct', windKmh: 'wind', hoursLost: 'hours24' });
  assert.deepEqual(keep(checkWeather({ ...ok, tempMin: '32' })), { tempMin: 'tempOrder' });
  assert.deepEqual(keep(checkWeather({ ...ok, shutdown: true, shutdownReason: 'rain' })), { shutdownReason: 'reason5' });
  assert.deepEqual(checkWeather({ ...ok, shutdown: true, shutdownReason: 'Heavy rain' }), {});
  assert.deepEqual(keep(checkWeather({ ...ok, notes: 'x'.repeat(1001) })), { notes: 'text1000' });
});

test('P394 a hindrance raised, sent and closed', () => {
  const ok = { siteId: 3, title: 'East plot not handed over', startDate: '2026-12-01', endDate: '', description: '', responsibleName: '', text: '' };
  assert.deepEqual(checkHindrance(ok), {});
  assert.deepEqual(keep(checkHindrance({ ...ok, siteId: null, title: 'ab', startDate: '' })), { siteId: 'site', title: 'title200', startDate: 'date' });
  assert.deepEqual(checkHindrance({ ...ok, endDate: '2026-11-30' }), { endDate: 'toBeforeFrom' });
  assert.deepEqual(keep(checkHindrance(ok, { sending: true })), { description: 'describe5' }, 'sending needs a description');
  assert.deepEqual(checkHindrance({ ...ok, description: 'Plot occupied by the client' }, { sending: true }), {});
  assert.deepEqual(keep(checkHindrance({ ...ok, description: 'x'.repeat(4001), responsibleName: 'x'.repeat(121), text: 'x'.repeat(501) })), { description: 'text4000', responsibleName: 'text120', text: 'text500' });
  const close = { startDate: '2026-12-01', endDate: '2026-12-05', today: '2026-12-07', notes: 'Plot handed over' };
  assert.deepEqual(checkClosing(close), {});
  assert.deepEqual(keep(checkClosing({ ...close, endDate: '', notes: 'ok' })), { endDate: 'date', closureNotes: 'reason5' });
  assert.deepEqual(checkClosing({ ...close, endDate: '2026-11-30' }), { endDate: 'toBeforeFrom' });
  assert.deepEqual(keep(checkClosing({ ...close, endDate: '2026-12-08' })), { endDate: 'notFuture' });
  assert.deepEqual(keep(checkClosing({ ...close, notes: 'x'.repeat(2001) })), { closureNotes: 'text2000' });
  assert.deepEqual(checkClosing({ notes: 'Complied in full' }, { dated: false }), {}, 'an instruction is closed without a date');
});

test('P395 a diary note', () => {
  assert.deepEqual(checkDiary({ siteId: 3, date: '2026-12-07', text: 'Pour of raft started' }), {});
  assert.deepEqual(keep(checkDiary({ siteId: null, date: '', text: 'ok' })), { siteId: 'site', date: 'date', text: 'note3' });
  assert.deepEqual(checkDiary({ text: 'x'.repeat(4001) }, { editing: true }), { text: 'text4000' });
});

test('P396 a visit', () => {
  const ok = { siteId: 3, date: '2026-12-07', visitorName: 'R. Deshmukh', purpose: 'Inspection of the raft', timeIn: '10:00', timeOut: '11:30', organisation: '', instructions: '' };
  assert.deepEqual(checkVisitor(ok), {});
  assert.deepEqual(checkVisitor({ ...ok, timeIn: '', timeOut: '' }), {}, 'times may be left out');
  assert.deepEqual(keep(checkVisitor({ ...ok, visitorName: 'R', purpose: 'ok' })), { visitorName: 'name120', purpose: 'purpose500' });
  assert.deepEqual(keep(checkVisitor({ ...ok, timeIn: '25:00' })), { timeIn: 'time' });
  assert.deepEqual(keep(checkVisitor({ ...ok, timeOut: '09:00' })), { timeOut: 'endBeforeStart' });
  assert.deepEqual(keep(checkVisitor({ ...ok, organisation: 'x'.repeat(161), instructions: 'x'.repeat(2001) })), { organisation: 'text160', instructions: 'text2000' });
});

test('P397/P398 an instruction issued, registered or edited', () => {
  const ok = { type: 'ISI', siteId: 3, date: '2026-12-07', fromParty: 'Project manager', subject: 'Shift the shuttering', dueDate: '', description: '', subs: [], crews: [5], person: '', backcharge: false };
  assert.deepEqual(checkInstruction(ok), {});
  assert.deepEqual(keep(checkInstruction({ ...ok, siteId: null, date: '', fromParty: 'P', subject: 'ab' })), { siteId: 'site', date: 'date', fromParty: 'from160', subject: 'subject200' });
  assert.deepEqual(keep(checkInstruction({ ...ok, dueDate: '2026-12-06' })), { dueDate: 'dueBeforeDate' });
  assert.deepEqual(keep(checkInstruction({ ...ok, crews: [] })), { parties: 'recipients' });
  assert.deepEqual(checkInstruction({ ...ok, crews: [] }, { keepParties: true }), {}, 'an edit keeps the recipients the server holds');
  assert.deepEqual(checkInstruction({ ...ok, type: 'EI', crews: [] }), {}, 'a received instruction names no recipients');
  assert.deepEqual(keep(checkInstruction({ ...ok, backcharge: true, backchargePartnerId: '', backchargeAmount: '12.345' })), { backchargePartnerId: 'chargeTo', backchargeAmount: 'money' });
  assert.deepEqual(checkInstruction({ ...ok, backcharge: true, backchargePartnerId: '7', backchargeAmount: '1500' }), {});
});

test('P391-P400 every key the checks give is worded in English, Hindi and Telugu', () => {
  for (const k of [...seen, 'year']) for (const [lang, d] of [['en', en], ['hi', hi], ['te', te]]) assert.ok(d[`check.${k}`], `${lang} check.${k}`);
});
