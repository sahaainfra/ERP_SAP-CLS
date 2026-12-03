import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createParameterRegistry, createParameterStore, coerce, typed } from '../src/server/platform/parameters/index.js';
import { isHoliday, isWorkingDay, holidaysOn } from '../src/server/modules/core/holidays/service.js';
import { GST_STATES, gstinCheckChar, gstinProblem, isCin, isPan, isStateCode, stateName } from '../src/shared/gst.js';
import { todayIST } from '../src/shared/dates.js';
import { admin, startApi } from './helpers.js';

const C = '/api/v1/core';
const key = (n) => ({ 'idempotency-key': `cfg-${n}-${Math.random().toString(36).slice(2, 10)}` });
const sys = admin();
const itadm = { roles: 'ITADM', user: 'ishaan', company: '1' };
const pm = { roles: 'PM', user: 'pooja', company: '1' };
const acc = { roles: 'ACCMGR', user: 'asha', company: '1' };
const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** A real GSTIN: the state code, a PAN, the entity digit, Z and the computed check character. */
const makeGstin = (state, pan, entity = '1') => {
  const base = `${state}${pan}${entity}Z`;
  return base + gstinCheckChar(base);
};
const PAN = 'AAPCS1234F';

// ---- Indian tax identity ----
test('GST states, PAN, CIN and the GSTIN check character', () => {
  assert.equal(GST_STATES.length, 38);
  assert.equal(stateName('27'), 'Maharashtra');
  assert.equal(stateName('99'), 'Centre Jurisdiction');
  assert.equal(isStateCode('25'), false, 'code 25 was merged into 26');
  assert.ok(isPan('AAPCS1234F') && !isPan('aapcs1234f') && !isPan('AAPC1234F5'));
  assert.ok(isCin('U45200MH2010PTC123456') && !isCin('U45200MH2010XYZ12345'));
  const g = makeGstin('27', PAN);
  assert.equal(gstinProblem(g, { pan: PAN }), null);
  assert.equal(gstinProblem('27AAPFU0939F1ZV'), null, 'a widely published sample GSTIN is accepted');
  assert.match(gstinProblem(g.slice(0, 14) + (g[14] === 'A' ? 'B' : 'A')), /check character/);
  assert.match(gstinProblem(makeGstin('27', PAN), { pan: 'ZZZZZ9999Z' }), /not the company PAN/);
  assert.match(gstinProblem('27AAPCS1234F1Z'), /15 characters/);
  assert.match(gstinProblem(makeGstin('00', PAN)), /not a GST state code/);
});

// ---- company settings ----
const settings = (extra = {}) => ({ legalName: 'Sahaa Infra Pvt Ltd', reason: 'initial set-up', ...extra });
const put = (api, body, who = sys) => api.call('PUT', `${C}/company-settings`, { ...who, headers: key('p'), body });

test('FR-01 company settings are saved with their tax identity, audited, and read back', async () => {
  const api = await startApi();
  const empty = await api.call('GET', `${C}/company-settings`, sys);
  assert.deepEqual([empty.json.data.persisted, empty.json.data.currency, empty.json.data.timezone, empty.json.data.fyStartMonth, empty.json.data.numberFormat], [false, 'INR', 'Asia/Kolkata', 4, 'indian']);
  const body = settings({
    tradeName: 'Sahaa Infra',
    address: { line1: '12 Mill Road', city: 'Mumbai', stateCode: '27', pincode: '400001' },
    pan: PAN,
    cin: 'U45200MH2010PTC123456',
    gstins: [{ stateCode: '27', gstin: makeGstin('27', PAN) }, { stateCode: '29', gstin: makeGstin('29', PAN), tradeName: 'Bengaluru unit' }],
    dateFormat: 'DD/MM/YYYY',
    numberFormat: 'international',
  });
  const saved = await put(api, body);
  assert.equal(saved.status, 200);
  assert.deepEqual([saved.json.data.persisted, saved.json.data.version, saved.json.data.gstins.length, saved.json.data.numberFormat], [true, 1, 2, 'international']);
  const again = await api.call('GET', `${C}/company-settings`, acc);
  assert.equal(again.json.data.pan, PAN);
  const audit = api.db.prepare("SELECT * FROM core_audit_log WHERE entity = 'core_company_settings'").all();
  assert.equal(audit.length, 1);
  assert.equal(audit[0].reason, 'initial set-up');
  assert.ok(!audit[0].new_values.includes(PAN), 'the audit row records that a PAN exists, not the number');
  assert.equal(api.db.prepare("SELECT COUNT(*) AS n FROM core_outbox WHERE event_type = 'core.company_settings.changed'").get().n, 1);
  await api.close();
});

test('settings are validated field by field with messages a person can act on', async () => {
  const api = await startApi();
  const r = await put(api, settings({ currency: 'rupee', timezone: 'Mars/Base', dateFormat: 'MM-DD', fyStartMonth: 13 }));
  assert.equal(r.status, 400);
  const fields = r.json.error.details.map((d) => d.field);
  for (const f of ['currency', 'timezone', 'dateFormat', 'fyStartMonth']) assert.ok(fields.includes(f), `${f} should be reported: ${fields.join(', ')}`);
  const r2 = await put(api, settings({ pan: 'BADPAN', cin: 'X1', gstins: [{ stateCode: '27', gstin: '27AAAAA0000A1Z5' }, { stateCode: '29', gstin: makeGstin('27', PAN) }] }));
  assert.equal(r2.status, 400);
  const fields2 = r2.json.error.details.map((d) => d.field);
  for (const f of ['pan', 'cin', 'gstins.0.gstin', 'gstins.1.gstin']) assert.ok(fields2.includes(f), `${f} should be reported: ${fields2.join(', ')}`);
  const mismatch = await put(api, settings({ pan: PAN, gstins: [{ stateCode: '27', gstin: makeGstin('27', 'BBBPB9999B') }] }));
  assert.match(mismatch.json.error.details[0].message, /not the company PAN/);
  const twice = await put(api, settings({ gstins: [{ stateCode: '27', gstin: makeGstin('27', PAN) }, { stateCode: '27', gstin: makeGstin('27', PAN) }] }));
  assert.match(twice.json.error.details[0].message, /listed twice/);
  assert.equal((await put(api, { legalName: 'x', reason: 'initial set-up' })).status, 400, 'a legal name needs at least 2 characters');
  assert.equal((await put(api, { legalName: 'Sahaa', reason: 'abc' })).status, 400, 'a reason is required');
  assert.equal((await put(api, settings({ address: { pincode: '12345' } }))).status, 400);
  assert.equal(api.db.prepare('SELECT COUNT(*) AS n FROM core_company_settings').get().n, 0, 'nothing invalid was saved');
  await api.close();
});

test('settings use optimistic locking, and a second save needs the current version', async () => {
  const api = await startApi();
  const first = await put(api, settings());
  assert.equal((await put(api, settings({ legalName: 'Renamed Pvt Ltd' }))).status, 409, 'no version sent for an existing row');
  const ok = await put(api, settings({ legalName: 'Renamed Pvt Ltd', version: first.json.data.version, reason: 'renamed after merger' }));
  assert.equal(ok.json.data.version, 2);
  const stale = await put(api, settings({ legalName: 'Third Name Ltd', version: first.json.data.version, reason: 'a stale edit' }));
  assert.equal(stale.status, 409);
  assert.match(stale.json.error.message, /changed by someone else/);
  assert.equal((await api.call('GET', `${C}/company-settings`, sys)).json.data.legalName, 'Renamed Pvt Ltd');
  await api.close();
});

test('AC-05 who can read and change the settings: the Accounts Manager reads, only the System Administrator changes', async () => {
  const api = await startApi();
  await put(api, settings({ pan: PAN }));
  assert.equal((await api.call('GET', `${C}/company-settings`, acc)).status, 200);
  assert.equal((await api.call('GET', `${C}/company-settings`, pm)).status, 403);
  assert.equal((await api.call('GET', `${C}/company-settings`, itadm)).status, 403);
  assert.equal((await put(api, settings(), acc)).status, 403);
  assert.equal((await put(api, settings(), pm)).status, 403);
  const other = await api.call('GET', `${C}/company-settings`, { ...sys, company: '2' });
  assert.deepEqual([other.json.data.persisted, other.json.data.legalName], [false, ''], 'another company never sees these');
  await api.close();
});

test('every signed-in user can read the display formats, and nothing else about the company', async () => {
  const api = await startApi();
  await put(api, settings({ pan: PAN, dateFormat: 'YYYY-MM-DD', numberFormat: 'international' }));
  const r = await api.call('GET', `${C}/display-settings`, pm);
  assert.deepEqual(r.json.data, { companyId: 1, legalName: 'Sahaa Infra Pvt Ltd', currency: 'INR', timezone: 'Asia/Kolkata', dateFormat: 'YYYY-MM-DD', numberFormat: 'international', fyStartMonth: 4 });
  assert.ok(!JSON.stringify(r.json).includes(PAN));
  assert.equal((await api.call('GET', `${C}/display-settings`, { user: null })).status, 401);
  const none = await api.call('GET', `${C}/display-settings`, { ...pm, company: '' });
  assert.equal(none.status, 200, 'a user with no company still gets the defaults');
  await api.close();
});

// ---- parameters ----
test('FR-05 parameter values are checked against their type and limits', () => {
  const def = (o) => ({ key: 'x.y.z', dataType: 'integer', default: 5, ...o });
  assert.equal(coerce(def({ min: 1, max: 10 }), ' 7 '), '7');
  assert.throws(() => coerce(def({ min: 1, max: 10 }), '11'), /at most 10/);
  assert.throws(() => coerce(def({}), '1.5'), /whole number/);
  assert.equal(coerce(def({ dataType: 'decimal' }), '12.50'), '12.50');
  assert.throws(() => coerce(def({ dataType: 'decimal' }), '1e3'), /decimal/);
  assert.equal(coerce(def({ dataType: 'boolean' }), true), 'true');
  assert.throws(() => coerce(def({ dataType: 'boolean' }), 'yes'), /true or false/);
  assert.equal(coerce(def({ dataType: 'date' }), '2026-02-28'), '2026-02-28');
  assert.throws(() => coerce(def({ dataType: 'date' }), '2026-02-30'), /real date/);
  assert.equal(coerce(def({ dataType: 'json' }), [0, 6]), '[0,6]');
  assert.throws(() => coerce(def({ dataType: 'json' }), '{bad'), /valid JSON/);
  assert.throws(() => coerce(def({ dataType: 'string', allowed: ['a', 'b'] }), 'c'), /one of a, b/);
  assert.equal(typed('integer', '7'), 7);
  assert.equal(typed('decimal', '12.50').toString(), '12.50');
  assert.deepEqual(typed('json', '[0,6]'), [0, 6]);
  assert.throws(() => createParameterRegistry().define({ key: 'bad key', dataType: 'string', default: 'a' }), /module.area.name/);
  assert.throws(() => createParameterRegistry().define({ key: 'a.b.c', dataType: 'integer', default: 'x' }), /whole number/, 'a default must itself be valid');
});

const setParam = (api, body, who = sys) => api.call('POST', `${C}/parameters`, { ...who, headers: key('p'), body: { reason: 'tuning for this company', ...body } });
const resolveParam = (api, q, who = sys) => api.call('GET', `${C}/parameters/resolve?${q}`, who).then((r) => r.json.data);

test('parameters resolve default, then system, company, project and site, the most specific winning', async () => {
  const api = await startApi();
  const today = todayIST();
  const k = 'core.ui.default_page_size';
  assert.deepEqual(await resolveParam(api, `key=${k}`), { key: k, value: '25', source: 'default', effectiveFrom: null });
  assert.equal((await setParam(api, { key: k, value: 50, scopeType: 'system', effectiveFrom: today }, itadm)).status, 201);
  assert.deepEqual(await resolveParam(api, `key=${k}`).then((r) => [r.value, r.source]), ['50', 'system']);
  await setParam(api, { key: k, value: 100, scopeType: 'company', scopeId: 1, effectiveFrom: today });
  assert.deepEqual(await resolveParam(api, `key=${k}`).then((r) => [r.value, r.source]), ['100', 'company']);
  assert.deepEqual(await resolveParam(api, `key=${k}`, { ...sys, company: '2' }).then((r) => [r.value, r.source]), ['50', 'system'], 'another company still sees the system value');
  await api.call('POST', `${C}/parameters`, { ...sys, headers: key('x'), body: { key: 'core.calendar.week_off_days', value: [0], scopeType: 'company', scopeId: 1, effectiveFrom: today, reason: 'company default week' } });
  await api.call('POST', `${C}/parameters`, { ...sys, headers: key('y'), body: { key: 'core.calendar.week_off_days', value: [0, 6], scopeType: 'site', scopeId: 9, effectiveFrom: today, reason: 'site works a five-day week' } });
  assert.equal(await resolveParam(api, 'key=core.calendar.week_off_days&siteId=9').then((r) => r.value), '[0,6]');
  assert.equal(await resolveParam(api, 'key=core.calendar.week_off_days&siteId=10').then((r) => r.value), '[0]');
  await api.close();
});

test('BR-03 a new value starts on its effective date and the old one is kept as history', async () => {
  const api = await startApi();
  const today = todayIST();
  const tomorrow = addDays(today, 1);
  const k = 'core.session.timeout_minutes';
  await setParam(api, { key: k, value: 30, scopeType: 'company', scopeId: 1, effectiveFrom: today });
  const future = await setParam(api, { key: k, value: 45, scopeType: 'company', scopeId: 1, effectiveFrom: tomorrow });
  assert.equal(future.json.data.state, 'future');
  assert.equal(await resolveParam(api, `key=${k}`).then((r) => r.value), '30', 'today the old value still applies');
  assert.equal(await resolveParam(api, `key=${k}&date=${tomorrow}`).then((r) => r.value), '45', 'from the effective date the new value applies');
  const rows = (await api.call('GET', `${C}/parameters?filter[key]=${k}`, sys)).json.data;
  assert.equal(rows.length, 2, 'both rows are kept');
  const old = rows.find((r) => r.value === '30');
  assert.equal(old.effectiveTo, today, 'the old row ends the day before the new one starts');
  assert.deepEqual(rows.map((r) => r.state).sort(), ['current', 'future']);
  // a value inserted between two others is limited by the later one
  const between = await setParam(api, { key: k, value: 40, scopeType: 'company', scopeId: 1, effectiveFrom: addDays(today, 0) === today ? addDays(today, 0) : today }).catch(() => null);
  assert.equal(between.status, 409, 'a value already starts on that date');
  assert.equal((await setParam(api, { key: k, value: 60, scopeType: 'company', scopeId: 1, effectiveFrom: addDays(today, -1) })).status, 422, 'the past is never rewritten');
  const history = api.db.prepare("SELECT action FROM core_audit_log WHERE entity = 'core_parameters'").all();
  assert.equal(history.length, 2);
  await api.close();
});

test('a value inserted between two later ones is closed by the next one', async () => {
  const api = await startApi();
  const today = todayIST();
  const k = 'core.export.max_rows';
  await setParam(api, { key: k, value: 60000, scopeType: 'system', effectiveFrom: addDays(today, 10) }, itadm);
  const mid = await setParam(api, { key: k, value: 70000, scopeType: 'system', effectiveFrom: addDays(today, 3) }, itadm);
  assert.equal(mid.json.data.effectiveTo, addDays(today, 9), 'ends the day before the later value starts');
  assert.equal(await resolveParam(api, `key=${k}&date=${addDays(today, 5)}`).then((r) => r.value), '70000');
  assert.equal(await resolveParam(api, `key=${k}&date=${addDays(today, 12)}`).then((r) => r.value), '60000');
  await api.close();
});

test('parameter writes are refused for unknown keys, wrong scopes, bad values, and people without the right', async () => {
  const api = await startApi();
  const today = todayIST();
  const base = { key: 'core.session.timeout_minutes', value: 20, scopeType: 'company', scopeId: 1, effectiveFrom: today };
  assert.equal((await setParam(api, { ...base, key: 'core.nope.nothing' })).status, 404);
  assert.equal((await setParam(api, { ...base, scopeType: 'site', scopeId: 4 })).status, 422, 'this parameter is not set per site');
  const range = await setParam(api, { ...base, value: 2 });
  assert.equal(range.status, 400);
  assert.match(range.json.error.details[0].message, /at least 5/);
  assert.equal((await setParam(api, { ...base, scopeId: 2 })).status, 403, 'only your own company');
  assert.equal((await setParam(api, { ...base, scopeType: 'system', scopeId: null })).status, 403, 'the System Administrator cannot change the whole installation');
  assert.equal((await setParam(api, base, itadm)).status, 403, 'the IT Administrator does not change company values');
  assert.equal((await setParam(api, base, pm)).status, 403);
  assert.equal((await api.call('GET', `${C}/parameters`, pm)).status, 403);
  assert.equal((await api.call('GET', `${C}/parameters/definitions`, acc)).status, 200);
  for (const key of ['comm.cost.email_paise', 'comm.cost.sms_part_paise', 'comm.cost.whatsapp_paise']) {
    assert.equal((await setParam(api, { ...base, key }, pm)).status, 403);
    assert.equal((await setParam(api, { ...base, key, scopeId: 2 })).status, 403);
    assert.equal((await setParam(api, { ...base, key }, sys)).status, 201);
  }
  const defs = (await api.call('GET', `${C}/parameters/definitions`, sys)).json.data;
  assert.deepEqual(defs.map((d) => d.key), ['admin.backup.keep_daily', 'admin.backup.keep_monthly', 'admin.backup.keep_weekly', 'admin.backup.keep_yearly', 'admin.dr.drill_interval_days', 'admin.dr.rpo_minutes', 'admin.dr.rto_minutes', 'ai.anomaly.lookback_days', 'ai.anomaly.min_history', 'ai.anomaly.z_threshold', 'ai.cv.blur_faces', 'ai.cv.detector', 'ai.docintel.confirm_below', 'ai.docintel.near_dup_bits', 'att.anomaly.repeat_days', 'att.anomaly.repeat_threshold', 'att.anomaly.sla_hours', 'att.punch.bind_device', 'att.punch.duplicate_window_minutes', 'att.punch.face_match_enabled', 'att.punch.face_match_threshold', 'att.punch.fence_tolerance_m', 'att.punch.flag_accuracy_m', 'att.punch.late_sync_minutes', 'att.punch.location_retention_months', 'att.punch.max_offline_age_hours', 'att.punch.max_skew_seconds', 'att.punch.max_speed_kmph', 'att.punch.mock_action', 'att.punch.reject_accuracy_m', 'att.punch.require_location', 'att.punch.selfie_roles', 'bd.followup.remind_days', 'bd.go_ahead.director_above_minor', 'bd.lead.min_score', 'bd.lost_reasons', 'bd.regions', 'bd.stage_probability', 'bill.cert.diff_pct', 'bill.client.cess_pct', 'bill.client.gst_pct', 'bill.client.gst_tds_pct', 'bill.client.secured_advance_pct', 'bill.client.tds_pct', 'bill.deviation.threshold_pct', 'bill.invoice.basis', 'bill.invoice.einvoice', 'bill.invoice.sac', 'bill.mb.client_check_required', 'bill.mb.lines_per_page', 'bill.qty.alert_pct', 'bill.sub.back_to_back', 'bill.sub.cess_pct', 'bill.sub.compliance_gate', 'bill.vinv.abs_tol_paise', 'bill.vinv.cfo_threshold_paise', 'bill.vinv.qty_tol_pct', 'bill.vinv.rate_tol_pct', 'bud.default_cost_codes', 'bud.target_margin_pct', 'col.comment.edit_window_minutes', 'col.comment.max_length', 'col.reactions.enabled', 'comm.cost.email_paise', 'comm.cost.sms_part_paise', 'comm.cost.whatsapp_paise', 'comm.max_attempts', 'comm.otp.max_attempts', 'comm.otp.max_per_hour', 'comm.otp.resend_seconds', 'comm.retention_days', 'core.audit.retention_months', 'core.calendar.week_off_days', 'core.export.max_rows', 'core.session.timeout_minutes', 'core.ui.default_page_size', 'ctr.claim.alert_days', 'ctr.claim.default_time_bar_days', 'ctr.claim.escalate_days', 'ctr.contract.require_baseline', 'ctr.ld.part_period', 'ctr.limit.alert_pct', 'ctr.limit.block_over', 'ctr.obligation.overdue_escalate_days', 'ctr.security.alert_days', 'ctr.sub.due_days', 'ctr.sub.hold_enabled', 'ctr.sub.mandatory_items', 'ctr.sub.rating_weights', 'ctr.sub.shortfall_pct', 'ctr.variation.provisional_billing', 'eng.delegation.approval_days', 'eng.pcs.exception_valid_days', 'eng.pcs.observe_days', 'eng.pcs.pass_sample_percent', 'eng.pcs.regularise_hours', 'eng.workflow.default_sla_hours', 'eng.workflow.escalation_hours', 'eng.workflow.working_day_end_hour', 'eng.workflow.working_day_start_hour', 'engg.po_mar_control', 'engg.progress_weights', 'engg.time_bar_alert_days', 'est.bid.discount_director_pct', 'est.unbalanced.band_points', 'est.unbalanced.client_band_pct', 'exp.advance.max_instalments', 'exp.advance.salary_cfo_above_minor', 'exp.advance.salary_max_minor', 'exp.claim.max_age_days', 'exp.duplicate.mode', 'exp.receipt.threshold_minor', 'fin.ap.default_credit_days', 'fin.ap.direct_cfo_limit', 'fin.ap.msme_days_agreed_max', 'fin.ap.msme_days_no_agreement', 'fin.ap.tds_goods_purchase', 'fin.ap.tds_no_pan_pct', 'fin.ar.cn_cfo_limit', 'fin.ar.default_credit_days', 'fin.ar.dso_days', 'fin.ar.irn_window_days', 'fin.fa.capitalise_above', 'fin.fa.default_equipment_class', 'fin.fa.default_small_asset_class', 'fin.fa.disposal_dir_above', 'fin.gl.retained_earnings', 'fin.gst_recon.amount_tolerance', 'fin.gst_recon.date_days', 'fin.imprest.cm_limit', 'fin.imprest.photo_above', 'fin.itc.blocked_account_codes', 'fin.itc.unpaid_days', 'fin.journal.cfo_limit', 'fin.pmt.accmgr_limit', 'fin.pmt.cfo_limit', 'fin.pmt.duplicate_days', 'fin.pmt.imps_max', 'fin.pmt.name_match_pct', 'fin.pmt.rtgs_min', 'fin.recon.date_window_days', 'gis.tile_attribution', 'gis.tile_url', 'golive.cutover.window_minutes', 'golive.hypercare.weeks', 'golive.training.course_codes', 'golive.training.min_pct', 'hd.sla.high_hours', 'hd.sla.low_hours', 'hd.sla.medium_hours', 'hd.sla.urgent_hours', 'hr.candidate.retention_months', 'hr.deployment.grantable_roles', 'hr.deployment.notice_days', 'hr.employee.expiry_warning_days', 'hr.employee.min_age', 'hr.employee.senior_level', 'hr.exit.clearance_departments', 'hr.exit.notice_days', 'hr.exit.notice_days_probation', 'hr.fnf.gratuity_min_years', 'hr.grievance.sla_days', 'hr.offer.breakup', 'hr.offer.validity_days', 'hr.onboarding.checklist', 'hr.onboarding.require_clearance', 'hr.transfer.handover_checklist', 'hse.camp.bed_rent_per_day_rupees', 'hse.camp.meal_rate_rupees', 'hse.contractor.weight_incident', 'hse.contractor.weight_violation', 'hse.equipment.expiry_warn_days', 'hse.esg.consent_warn_days', 'hse.esg.limit_dust_pm10', 'hse.esg.limit_noise_day', 'hse.esg.limit_noise_night', 'hse.esg.limit_turbidity', 'hse.incident.auto_suspend_permits', 'hse.induction.attendance_mode', 'hse.induction.default_validity_days', 'hse.induction.expiry_warn_days', 'hse.jsa.require_for_wa', 'hse.kpi.rate_base', 'hse.kpi.talks_per_week', 'hse.kpi.target_induction_pct', 'hse.kpi.target_inspection_pct', 'hse.kpi.target_ltifr', 'hse.kpi.target_observation_closure_pct', 'hse.kpi.target_ppe_pct', 'hse.kpi.target_talks_pct', 'hse.kpi.target_trir', 'hse.kpi.trend_months', 'hse.kpi.window_days', 'hse.observation.sla_hours_critical', 'hse.observation.sla_hours_high', 'hse.observation.sla_hours_low', 'hse.observation.sla_hours_medium', 'hse.patrol.grace_min', 'hse.patrol.max_distance_m', 'hse.permit.gas_test_max_age_min', 'hse.permit.max_extensions', 'hse.permit.require_register_for_wa', 'hse.permit.stop_warning_minutes', 'hse.visitor.max_hours', 'hse.visitor.require_briefing', 'iam.dormant.action', 'iam.dormant.days', 'iam.elevation.max_hours', 'inv.ageing.nonmoving_days', 'inv.ageing.slow_days', 'inv.asset.ack_minutes', 'inv.asset.capitalise_threshold', 'inv.asset.due_days', 'inv.count.freeze', 'inv.count.tolerance_pct', 'inv.expiry.alert_days', 'inv.gate.pass_validity_days', 'inv.gate.weight_tolerance_pct', 'inv.grn.excess_tolerance_pct', 'inv.issue.ack_minutes', 'inv.issue.wa_tolerance_pct', 'inv.mmd.inspection_days', 'inv.mmd.non_moving_days', 'inv.mmd.target_non_moving_pct', 'inv.mmd.target_turns', 'inv.mrc.min_explanation', 'inv.mrc.tolerance_pct', 'inv.reorder.history_days', 'inv.reorder.safety_days', 'inv.rta.bill_tolerance_pct', 'inv.rta.damage_pct', 'inv.rta.idle_days', 'inv.transfer.eway_threshold', 'inv.transfer.transit_alert_days', 'lab.deploy.clearance_mode', 'lab.licence.alert_days', 'lab.worker.trades', 'mdm.partner.bank_cooling_off_days', 'mdm.partner.blocking_documents', 'mdm.partner.expiry_warning_days', 'msg.deleted_content_retention_days', 'msg.edit_window_minutes', 'msg.group_max_members', 'msg.retention_days.department', 'msg.retention_days.direct', 'msg.retention_days.group', 'msg.retention_days.project', 'msg.retention_days.record', 'msg.retention_days.site', 'msg.retention_days.team', 'mto.bbs.bend_deductions', 'mto.bbs.shape_codes', 'mto.bbs.steel_items', 'ntf.delivery.max_attempts', 'ntf.digest.daily_hour', 'ntf.realtime.retention_hours', 'off.clock.max_drift_seconds', 'off.command.max_age_days', 'off.data.max_age_hours', 'off.sync.batch_max', 'ops.oncall.ack_minutes', 'pay.payslip.async_count', 'pay.run.async_employees', 'plant.alloc.hours_per_day', 'plant.cert.alert_days', 'plant.cert.block_on_expiry', 'plant.dash.target_utilisation_pct', 'plant.fleet.life_years', 'plant.fleet.max_age_years', 'plant.fleet.min_utilisation_pct', 'plant.fleet.repair_ratio_pct', 'plant.fleet.salvage_pct', 'plant.fleet.telematics_tolerance_pct', 'plant.fuel.daily_capacity_pct', 'plant.fuel.log_mismatch_pct', 'plant.fuel.min_interval_minutes', 'plant.fuel.norm_tolerance_pct', 'plant.fuel.tank_tolerance_min', 'plant.fuel.tank_tolerance_pct', 'plant.hire.days_per_month', 'plant.hire.expiry_days', 'plant.hire.owned_life_hours', 'plant.hire.plant_mgr_limit', 'plant.log.available_hours_per_day', 'plant.log.charge_idle', 'plant.log.meter_gap', 'plant.log.meter_tolerance_pct', 'plant.log.require_photo', 'plant.log.shift_hours', 'plant.maint.block_on_overdue', 'plant.maint.external_limit', 'plant.maint.labour_rate', 'plant.maint.warn_pct', 'plant.rp.horizon_weeks', 'plant.rp.lead_days_labour', 'plant.rp.lead_days_plant', 'plant.rp.stale_minutes', 'proc.ana.target_cycle_days', 'proc.ana.target_emergency_pct', 'proc.ana.target_savings_pct', 'proc.ana.target_single_source_pct', 'proc.cs.band_dir_minor', 'proc.cs.band_pd_minor', 'proc.cs.min_justification', 'proc.mrp.default_lead_days', 'proc.mrp.long_lead_days', 'proc.mrp.weekly_enabled', 'proc.po.ack_days', 'proc.po.band_dir_minor', 'proc.po.band_pd_minor', 'proc.po.band_pm_minor', 'proc.po.qty_tolerance_pct', 'proc.po.variance_pct', 'proc.pr.band_pd_minor', 'proc.pr.band_procmgr_minor', 'proc.pr.duplicate_days', 'proc.pr.regularise_hours', 'proc.rc.band_dir_minor', 'proc.rc.calloff_pm_minor', 'proc.rc.expiry_days', 'proc.rc.pv_min_change_bp', 'proc.rfq.gst_recoverable', 'proc.rfq.max_reminders', 'proc.rfq.min_vendors', 'proc.rfq.remind_days', 'proc.rfq.threshold_minor', 'proc.rfq.token_grace_days', 'proc.rti.min_obs', 'proc.rti.outlier_pct', 'proc.rti.window_days', 'proc.stock.check_central', 'proc.vnd.avl_rfq_threshold', 'proc.vnd.conditional_at', 'proc.vnd.qualify_at', 'proc.vnd.rating_a', 'proc.vnd.rating_b', 'proc.vnd.rating_c', 'proc.vnd.reeval_days', 'proc.vnd.suspend_below', 'proc.vnd.w_delivery', 'proc.vnd.w_invoice', 'proc.vnd.w_price', 'proc.vnd.w_quality', 'proc.vnd.w_response', 'proc.vnd.w_safety', 'proc.xpd.inspection_alert_days', 'proj.folder_template', 'proj.lifecycle_checklists', 'proj.numbering_templates', 'proj.rag_thresholds', 'proj.settings_defaults', 'qa.concrete.individual_drop_mpa', 'qa.concrete.margin_mpa', 'qa.concrete.sd_high', 'qa.concrete.sd_low', 'qa.concrete.sd_mid', 'qa.inspection.pass_pct', 'qa.kpi.cube_fail_pct', 'qa.kpi.first_time_ir_pct', 'qa.kpi.snag_closure_pct', 'qa.kpi.test_compliance_pct', 'qa.kpi.window_days', 'qa.lab.calibration_alert_days', 'qa.ncr.repeat_days', 'qa.ncr.repeat_threshold', 'qa.pour.required_irs', 'rmc.batch.allow_shortfall', 'rmc.consumption.tolerance_pct', 'rmc.cost.allow_open_month', 'rmc.cost.budget_alert_pct', 'rmc.cost.overhead_pct', 'rmc.cost.power_rate_paise', 'rmc.cost.power_share_pct', 'rmc.cost.require_rate', 'rmc.eway.required', 'rmc.mix.consultant_approval', 'rmc.mix.entrapped_air_pct', 'rmc.mix.max_wc', 'rmc.mix.min_trials', 'rmc.mix.volume_tolerance_pct', 'rmc.plant.shift_hours', 'rmc.requisition.tolerance_pct', 'rmc.scale.block_overdue', 'rmc.scale.warn_days', 'rmc.silo.low_pct', 'rmc.slump.tolerance_mm', 'site.control.material_cost_at', 'site.control.recon_tolerance_minor', 'site.dpr.cutoff_time', 'site.dpr.distribution_roles', 'site.dpr.labour_tolerance_pct', 'site.dpr.qty_tolerance_pct', 'site.hindrance.delay_threshold_days', 'site.hindrance.escalate_days', 'site.instruction.notice_days', 'site.instruction.remind_days', 'site.productivity.alert_days', 'site.productivity.alert_pct', 'site.productivity.hours_per_day', 'site.productivity.outlier_factor', 'site.progress.mb_override', 'site.progress.spi_alert', 'site.weather.connector', 'site.weather.pour_rain_mm', 'site.weather.pour_temp_max', 'site.weather.pour_temp_min', 'site.weather.shutdown_delay_hours', 'tdr.bid_score_threshold', 'tdr.bid_weights', 'tdr.capacity_factor', 'tdr.eligibility_checklist', 'tdr.emd.expiry_warning_days', 'tdr.emd.refund_followup_days', 'tdr.profile.commitments_minor', 'tdr.profile.max_turnover_minor', 'tdr.reminder_offsets_days', 'tdr.submission_checklist', 'tsk.dependency_block', 'tsk.escalate_level1_days', 'tsk.escalate_level2_days', 'tst.integration.latency_target_ms', 'tst.integration.pending_alert_minutes', 'tst.perf.punch_burst_per_min', 'tst.perf.slo_list_ms', 'tst.perf.slo_realtime_ms', 'tst.perf.slo_record_ms', 'tst.perf.slo_report_ms', 'tst.perf.slo_save_ms', 'tst.perf.soak_growth_pct', 'tst.recon.payroll_post_days', 'tst.recon.qty_tolerance_milli', 'tst.recon.tolerance_paise', 'tst.recon.trace_target_bp', 'ui.approval.sla_hours', 'ui.device.image_max_px', 'ui.device.image_quality', 'ui.device.low_bandwidth_image_px', 'ui.device.low_bandwidth_quality', 'ui.locale.number_style', 'ui.locale.time_format', 'ui.search.min_query_length', 'ui.search.results_per_group', 'ui.search.retention_days', 'ui.widget.timeliness_target']);
  await api.close();
});

test('the parameter store caches resolved values and drops the cache the moment a value is set', async () => {
  const api = await startApi();
  const reg = createParameterRegistry();
  reg.define({ key: 'test.area.limit', dataType: 'integer', default: 1 });
  const store = createParameterStore(api.db, reg);
  const ctx = { companyId: 1, date: '2026-10-15' };
  assert.equal(store.get('test.area.limit', ctx), 1);
  assert.equal(store.get('test.area.limit', ctx), 1);
  assert.equal(store.cacheSize(), 1, 'the second read came from the cache');
  api.db.prepare("INSERT INTO core_parameters (key, value, data_type, scope_type, scope_id, effective_from, company_id) VALUES ('test.area.limit', '9', 'integer', 'company', 1, '2026-01-01', 1)").run();
  assert.equal(store.get('test.area.limit', ctx), 1, 'still cached until invalidated');
  store.invalidate();
  assert.equal(store.get('test.area.limit', ctx), 9);
  assert.throws(() => store.get('test.area.unknown', ctx), /Unknown parameter/);
  await api.close();
});

// ---- holidays ----
const mkCal = (api, body, who = sys) => api.call('POST', `${C}/holiday-calendars`, { ...who, headers: key('c'), body: { reason: 'set up the calendar', ...body } });
const addHol = (api, calId, body, who = sys) => api.call('POST', `${C}/holiday-calendars/${calId}/holidays`, { ...who, headers: key('h'), body });

test('FR-06 holiday calendars per company, state and site, with holidays added, edited and deleted', async () => {
  const api = await startApi();
  const all = (await mkCal(api, { code: 'IN-ALL', name: 'Company holidays' })).json.data;
  const mh = (await mkCal(api, { code: 'MH', name: 'Maharashtra', stateCode: '27' })).json.data;
  assert.equal((await mkCal(api, { code: 'MH', name: 'Again' })).status, 409);
  assert.equal((await mkCal(api, { code: 'XX', name: 'Bad state', stateCode: '25' })).status, 422);
  const h = await addHol(api, all.id, { date: '2026-01-26', name: 'Republic Day', type: 'national' });
  assert.equal(h.status, 201);
  assert.equal((await addHol(api, all.id, { date: '2026-01-26', name: 'Duplicate' })).status, 409);
  assert.equal((await addHol(api, all.id, { date: '2026-02-30', name: 'Not a day' })).status, 400);
  const edit = await api.call('PATCH', `${C}/holidays/${h.json.data.id}`, { ...sys, headers: key(1), body: { name: 'Republic Day (India)', version: h.json.data.version } });
  assert.equal(edit.json.data.name, 'Republic Day (India)');
  assert.equal((await api.call('PATCH', `${C}/holidays/${h.json.data.id}`, { ...sys, headers: key(2), body: { name: 'Stale', version: h.json.data.version } })).status, 409);
  const list = await api.call('GET', `${C}/holiday-calendars`, pm);
  assert.deepEqual(list.json.data.map((c) => [c.code, c.holidayCount]), [['IN-ALL', 1], ['MH', 0]], 'anyone signed in can read the calendars');
  assert.equal((await api.call('DELETE', `${C}/holidays/${h.json.data.id}`, sys)).status, 200);
  assert.equal((await addHol(api, all.id, { date: '2026-01-26', name: 'Republic Day again' })).status, 201, 'a deleted holiday frees its date');
  assert.equal((await api.call('GET', `${C}/holiday-calendars/${all.id}?from=2026-01-01&to=2026-12-31`, pm)).json.data.holidays.length, 1);
  assert.equal(mh.stateCode, '27');
  assert.equal((await mkCal(api, { code: 'NOPE', name: 'Not allowed' }, pm)).status, 403);
  assert.equal((await addHol(api, all.id, { date: '2026-03-01', name: 'Nope' }, pm)).status, 403);
  await api.close();
});

test('a date is a holiday if a company-wide calendar, its state calendar or its site calendar says so', async () => {
  const api = await startApi();
  const company = (await mkCal(api, { code: 'IN-ALL', name: 'Company' })).json.data;
  const mh = (await mkCal(api, { code: 'MH', name: 'Maharashtra', stateCode: '27' })).json.data;
  const site = (await mkCal(api, { code: 'SITE-9', name: 'Site 9', siteId: 9 })).json.data;
  await addHol(api, company.id, { date: '2026-08-15', name: 'Independence Day', type: 'national' });
  await addHol(api, mh.id, { date: '2026-05-01', name: 'Maharashtra Day', type: 'state' });
  await addHol(api, site.id, { date: '2026-06-10', name: 'Site shutdown', type: 'site' });
  const check = (q) => api.call('GET', `${C}/holidays/check?${q}`, pm).then((r) => r.json.data);
  assert.equal((await check('date=2026-08-15')).isHoliday, true, 'company-wide applies everywhere');
  assert.equal((await check('date=2026-05-01')).isHoliday, false, 'a state holiday needs the state');
  assert.deepEqual((await check('date=2026-05-01&stateCode=27')).matches.map((m) => m.name), ['Maharashtra Day']);
  assert.equal((await check('date=2026-05-01&stateCode=29')).isHoliday, false);
  assert.equal((await check('date=2026-06-10&siteId=9')).isHoliday, true);
  assert.equal((await check('date=2026-06-10&siteId=8')).isHoliday, false);
  assert.equal(isHoliday(api.db, { companyId: 1, date: '2026-08-15' }), true);
  assert.equal(holidaysOn(api.db, { companyId: 2, date: '2026-08-15' }).length, 0, 'another company has none');
  await api.close();
});

test('a working day is neither a weekly off nor a holiday, with the week-off parameter per company and site', async () => {
  const api = await startApi();
  const reg = createParameterRegistry();
  reg.define({ key: 'core.calendar.week_off_days', dataType: 'json', default: [0], scopes: ['system', 'company', 'site'] });
  const store = createParameterStore(api.db, reg);
  const company = (await mkCal(api, { code: 'IN-ALL', name: 'Company' })).json.data;
  await addHol(api, company.id, { date: '2026-10-21', name: 'A Wednesday holiday' });
  const wd = (date, siteId) => isWorkingDay(api.db, store, { companyId: 1, date, siteId });
  assert.equal(wd('2026-10-19'), true, 'Monday');
  assert.equal(wd('2026-10-18'), false, 'Sunday is the default weekly off');
  assert.equal(wd('2026-10-24'), true, 'Saturday works by default');
  assert.equal(wd('2026-10-21'), false, 'a holiday');
  api.db.prepare("INSERT INTO core_parameters (key, value, data_type, scope_type, scope_id, effective_from, company_id) VALUES ('core.calendar.week_off_days', '[0,6]', 'json', 'site', 9, '2026-01-01', 1)").run();
  store.invalidate();
  assert.equal(wd('2026-10-24', 9), false, 'this site is off on Saturdays');
  assert.equal(wd('2026-10-24', 10), true);
  await api.close();
});

test('FR-06 import is all or nothing: every bad row is listed and nothing is saved; a good file adds and updates', async () => {
  const api = await startApi();
  const cal = (await mkCal(api, { code: 'IN-ALL', name: 'Company' })).json.data;
  const imp = (rows, who = sys) => api.call('POST', `${C}/holiday-calendars/${cal.id}/import`, { ...who, headers: key('i'), body: { rows } });
  const bad = await imp([
    { date: '2026-01-26', name: 'Republic Day', type: 'national' },
    { date: '26/01/2026', name: 'Wrong format', type: 'national' },
    { date: '2026-03-04', name: '', type: 'company' },
    { date: '2026-04-14', name: 'Ambedkar Jayanti', type: 'festival' },
    { date: '2026-01-26', name: 'Same day twice', type: 'national' },
  ]);
  assert.equal(bad.status, 400);
  assert.match(bad.json.error.message, /4 problem\(s\); nothing was imported/);
  assert.deepEqual(bad.json.error.details.map((d) => d.field), ['rows.1', 'rows.2', 'rows.3', 'rows.4']);
  assert.match(bad.json.error.details[0].message, /^Row 2: /);
  assert.equal(api.db.prepare('SELECT COUNT(*) AS n FROM core_holidays').get().n, 0);
  const good = await imp([
    { date: '2026-01-26', name: 'Republic Day', type: 'national' },
    { date: '2026-08-15', name: 'Independence Day', type: 'national' },
    { date: '2026-10-02', name: 'Gandhi Jayanti', type: 'national' },
  ]);
  assert.deepEqual(good.json.data, { added: 3, updated: 0, unchanged: 0 });
  const second = await imp([
    { date: '2026-01-26', name: 'Republic Day', type: 'national' },
    { date: '2026-08-15', name: 'Independence Day (India)', type: 'national' },
    { date: '2026-11-08', name: 'Diwali', type: 'optional' },
  ]);
  assert.deepEqual(second.json.data, { added: 1, updated: 1, unchanged: 1 });
  assert.equal((await imp([])).status, 400);
  assert.equal((await imp(Array.from({ length: 401 }, (_, i) => ({ date: '2026-01-01', name: `n${i}`, type: 'company' })))).status, 400);
  assert.equal((await imp([{ date: '2026-01-26', name: 'x y', type: 'company' }], pm)).status, 403);
  const counts = [good.json.data, second.json.data];
  const audits = api.db.prepare("SELECT actor, new_values FROM core_audit_log WHERE entity = 'core_holiday_calendars' AND entity_id = ? AND action = 'import' ORDER BY id").all(String(cal.id));
  assert.deepEqual(audits.map((row) => JSON.parse(row.new_values)), counts);
  const events = api.db.prepare("SELECT payload FROM core_outbox WHERE event_type = 'core.holiday_calendar.imported' ORDER BY id").all().map((row) => JSON.parse(row.payload));
  assert.deepEqual(events.map((event) => event.data), counts);
  for (const event of events) {
    assert.equal(event.companyId, Number(sys.company));
    assert.equal(event.entityId, String(cal.id));
    assert.equal(event.actorId, sys.user);
  }
  assert.ok(audits.every((row) => row.actor === sys.user));
  await api.close();
});

// ---- the module's public API ----
test('the core module exposes period control, numbering, holidays and parameters to other modules', async () => {
  const api = await import('../src/server/modules/core/api.js');
  for (const name of ['assertPeriodOpen', 'findFinancialYear', 'issueNumber', 'previewNumber', 'cancelNumber', 'holidaysOn', 'isHoliday', 'isWorkingDay', 'createParameterStore', 'defineParameter', 'parameterRegistry']) {
    assert.ok(api[name], `${name} is exported`);
  }
  assert.deepEqual([...api.PERIOD_MODULES], ['finance', 'payroll', 'procurement', 'inventory', 'plant', 'projects']);
});
