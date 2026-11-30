/* eslint-disable no-unused-vars -- the 14.02 test fixture is copied whole so the PACK-34 test runs on the same world */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import '../src/server/modules/registry.js';
import { setupCompany, startApi } from './helpers.js';
import { runtimeOf } from '../src/server/platform/runtime/index.js';
import { protocolOf } from '../src/server/platform/protocol/index.js';
import { todayIST } from '../src/shared/dates.js';
import { isoOf, ordOf } from '../src/server/modules/plan/cpm.js';
import { pdfText, squash } from './helpers/pdf-text.mjs';

// Part 14.02: the Daily Progress Report.
// T-01 the prefill matches the work authorisations and the attendance, and a labour line off the attendance beyond the tolerance is flagged and needs a reason.
// T-02 an offline DPR with a photo syncs once (a replay makes no second report) and its late submission is judged by the time it was sent on the phone.
// Also: BR-01 (one report a site and day, the quantity against the work authorisation), the chain (CM or PM; an amendment to the PM; the sender never decides), the lock and the amendment that replaces it and
// re-books the quantities, the supervisors' reports consolidated into the site's, the missing days, the compliance, the reports, the PDF, roles, isolation, 409, idempotent replay and the flag.
const S = '/api/v1/site'; const P = '/api/v1/plan'; const W = '/api/v1/workflow'; const O = '/api/v1/off';
const opened = []; after(async () => { for (const a of opened) await a.close(); });
let seq = 0; const key = () => ({ 'content-type': 'application/json', 'idempotency-key': `dpr-${Date.now().toString(36)}-${(seq += 1)}-${Math.random().toString(36).slice(2, 8)}` });
const as = (roles, user, company = '1') => ({ roles, user, company });
const se = as('SE', 'dse1'); const se2 = as('SE', 'dse2'); const cm = as('CM', 'dcm1'); const cm2 = as('CM', 'dcm2'); const pm = as('PM', 'dpm1'); const sk = as('SK', 'dsk1'); const wsup = as('WSUP', 'dsup1'); const csup = as('CSUP', 'dcsup1');
const plan1 = as('PLAN', 'dplan1'); const pcm = as('PCMGR', 'dpcm1'); const aud = as('AUD', 'daud1'); const qs = as('QS', 'dqs1'); const qce = as('QCE', 'dqce1'); const other = as('SE', 'dse9', '2');
const day = (n) => isoOf(ordOf(todayIST()) - n); const Y = day(1); const Y2 = day(2); const Y3 = day(3); const TODAY = todayIST();
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

async function boot() {
  const api = await startApi(); opened.push(api); await setupCompany(api); const d = api.db;
  for (const [n, r] of [['dse1', ['SE']], ['dse2', ['SE']], ['dcm1', ['CM']], ['dcm2', ['CM']], ['dpm1', ['PM']], ['dsk1', ['SK']], ['dsup1', ['WSUP']], ['dcsup1', ['CSUP']], ['dplan1', ['PLAN']], ['dpcm1', ['PCMGR']], ['daud1', ['AUD']], ['dqs1', ['QS']], ['dqce1', ['QCE']]]) d.prepare('INSERT INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (1, ?, ?, ?, ?)').run(n, n, JSON.stringify(r), `${n}@example.com`);
  const pid = Number(d.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (1, 'DPR', 'Report Tower', 'BUILDING', 'ACTIVE')").run().lastInsertRowid);
  const site = Number(d.prepare("INSERT INTO org_sites (company_id, org_project_id, code, name, status) VALUES (1, ?, 'DPR-S1', 'Tower site', 'ACTIVE')").run(pid).lastInsertRowid);
  const w = Number(d.prepare("INSERT INTO proj_wbs (company_id, project_id, code, name, level, created_by) VALUES (1, ?, '1', 'Substructure', 1, 't')").run(pid).lastInsertRowid);
  const zone = Number(d.prepare("INSERT INTO proj_locations (company_id, project_id, loc_type, code, name, created_by) VALUES (1, ?, 'ZONE', 'ZA', 'Zone A', 't')").run(pid).lastInsertRowid);
  const crew = Number(d.prepare("INSERT INTO hr_crews (company_id, crew_site_id, code, name, trade) VALUES (1, ?, 'DPR-M1', 'Masons one', 'Mason')").run(site).lastInsertRowid);
  const cat = Number(d.prepare("INSERT INTO mdm_item_categories (company_id, code, name, code_prefix, item_types_json, attribute_template_json, steward_role, category_status) VALUES (1, 'DP', 'DPR test', 'DPT', '[]', '[]', 'EST', 'ACTIVE')").run().lastInsertRowid);
  const cement = Number(d.prepare("INSERT INTO mdm_items (company_id, code, name, item_type, category_id, base_uom, effective_from, item_status) VALUES (1, 'MAT-CEM', 'Cement', 'MATERIAL', ?, 'BAG', '2026-01-01', 'ACTIVE')").run(cat).lastInsertRowid);
  const contractor = Number(d.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, name_key, constitution, partner_status, steward_role, created_by, source_type) VALUES (1, 'ACE', 'Ace Labour', 'ace labour', 'PRIVATE_LIMITED', 'ACTIVE', 'COMMGR', 't', 'test')").run().lastInsertRowid);
  const worker = (code, trade) => { const id = Number(d.prepare("INSERT INTO lab_workers (company_id, doc_no, doc_date, worker_code, name, dob, gender, trade_code, skill_category, contractor_id, status, created_by, source_type) VALUES (1, ?, '2026-01-01', ?, ?, '1990-01-01', 'MALE', ?, 'SKILLED', ?, 'APPROVED', 't', 'test')").run(`LW/${code}`, code, `Worker ${code}`, trade, contractor).lastInsertRowid); d.prepare('UPDATE lab_workers SET root_id = id WHERE id = ?').run(id); return id; };
  const workers = [worker('W1', 'Mason'), worker('W2', 'Mason'), worker('W3', 'Mason'), worker('W4', 'Mason')];
  const desig = Number(d.prepare("INSERT INTO org_designations (company_id, code, name) VALUES (1, 'SE1', 'Site Engineer')").run().lastInsertRowid);
  const emp = Number(d.prepare("INSERT INTO hr_employees (company_id, emp_code, first_name, full_name, name_key, gender, dob, mobile, employment_type, doj, designation_id, created_by, source_type) VALUES (1, 'E1', 'Ravi', 'Ravi Kumar', 'ravi kumar', 'MALE', '1990-01-01', '9000000001', 'PERMANENT', '2026-01-01', ?, 't', 'test')").run(desig).lastInsertRowid);
  const att = (type, id, date, status) => d.prepare("INSERT INTO att_daily (company_id, person_type, person_id, work_date, daily_site_id, status, worked_minutes, paid_day, computed_at, period_start, created_by, source_type) VALUES (1, ?, ?, ?, ?, ?, 480, 1, ?, ?, 't', 'test')").run(type, id, date, site, status, new Date().toISOString(), `${date.slice(0, 8)}01`);
  const call = (who, method, path, body, k = key()) => api.call(method, `${S}${path}`, { ...who, headers: k, body });
  const dpr = (who, method, path, body, k) => call(who, method, `/dprs${path}`, body, k);
  const pcall = (who, method, path, body) => api.call(method, `${P}${path}`, { ...who, headers: key(), body });
  const taskOf = async (who, instanceId) => (await api.call('GET', `${W}/tasks?mine=assigned`, who)).json.data.rows.find((x) => x.instance.id === instanceId);
  const act = async (who, instanceId, action = 'approve') => { const task = await taskOf(who, instanceId); assert.ok(task, `${who.user} has the task of instance ${instanceId}`); return api.call('POST', `${W}/tasks/${task.id}/act`, { ...who, headers: key(), body: { action, comment: 'checked' } }); };
  const cal = await pcall(plan1, 'POST', '/calendars', { code: 'SIX', name: 'Six-day week', workWeek: '1111110', reason: 'The site works Monday to Saturday' }); assert.equal((await pcall(pcm, 'POST', `/calendars/${cal.json.data.id}/activate`)).status, 200);
  const sch = await pcall(plan1, 'POST', '/schedules', { projectId: pid, name: 'Tower schedule', calendarId: cal.json.data.id, startDate: '2026-04-06' }); const sid = sch.json.data.id;
  assert.equal((await pcall(plan1, 'POST', `/schedules/${sid}/import`, { rows: [{ code: 'A10', name: 'Excavation', duration: 5 }, { code: 'A20', name: 'Raft concrete', duration: 3, predecessors: 'A10' }] })).status, 201); await pcall(plan1, 'POST', `/schedules/${sid}/calculate`);
  const a = Object.fromEntries(d.prepare('SELECT id, code FROM plan_activities WHERE schedule_id = ?').all(sid).map((x) => [x.code, x.id]));
  d.prepare("UPDATE plan_activities SET qty = 100000, uom = 'm3', location_id = ?, wbs_id = ? WHERE id = ?").run(zone, w, a.A10); d.prepare("UPDATE plan_activities SET qty = 50000, uom = 'm3', location_id = ?, wbs_id = ? WHERE id = ?").run(zone, w, a.A20);
  d.prepare("INSERT INTO plan_activity_resources (company_id, schedule_id, activity_id, resource_type, item_id, res_key, label, uom, basis, qty_total, qty_per_day) VALUES (1, ?, ?, 'MATERIAL', ?, ?, 'Cement', 'BAG', 'TOTAL', 200000, 40000)").run(sid, a.A10, cement, `item:${cement}`);
  protocolOf(d).ensure(1, 'CP-SITE-02'); d.prepare("UPDATE pcs_control_points SET mode = 'WARN' WHERE company_id = 1 AND code = 'CP-SITE-02'").run();
  /** A work authorisation of a day, approved by the construction manager and the project manager (it is outside the weekly plan). */
  const mkWa = async (date, { activity = 'A10', qty = 10, supervisor, emergency = false } = {}) => {
    const body = { siteId: site, planDate: date, activityId: a[activity], plannedQty: qty, startTime: '08:00', endTime: '17:00', crews: [{ crewId: crew }], ...(supervisor ? { supervisor } : {}), ...(emergency ? { emergency: true, emergencyReason: 'The pump failed and the pit floods' } : {}) };
    const c = await call(se, 'POST', '/work-authorisations', body); assert.equal(c.status, 201, JSON.stringify(c.json)); if (emergency) return c.json.data;
    const sub = await call(se, 'POST', `/work-authorisations/${c.json.data.id}/submit`); assert.equal(sub.status, 202, JSON.stringify(sub.json)); const inst = sub.json.data.workflowInstanceId;
    assert.equal((await act(cm, inst)).status, 200); assert.equal((await act(pm, inst)).status, 200); return (await call(se, 'GET', `/work-authorisations/${c.json.data.id}`)).json.data;
  };
  const drain = () => runtimeOf(api.db).bus.drain();
  return { api, d, call, dpr, act, taskOf, pcall, mkWa, att, drain, pid, site, zone, crew, cement, contractor, workers, emp, a, sid };
}
/** Attendance of the day Y: three masons present and one on a half day (3.5 man-days) and one site engineer. */
const attendYesterday = (t, date = Y) => { for (const w of t.workers.slice(0, 3)) t.att('WORKER', w, date, 'PRESENT'); t.att('WORKER', t.workers[3], date, 'HALF_DAY'); t.att('EMPLOYEE', t.emp, date, 'PRESENT'); };
const setCutoff = (t, hhmm) => t.d.prepare("INSERT INTO core_parameters (company_id, key, value, data_type, scope_type, scope_id, effective_from, created_by, source_type) VALUES (1, 'site.dpr.cutoff_time', ?, 'string', 'company', 1, '2020-01-01', 't', 'test')").run(hhmm);

// PACK-34 (ff.site.pack34): the report is shared from the phone as a PDF (English or Hindi, drawn by the shaped renderer) and as a message (also Telugu).
test('PACK-34 share: a PDF in English or Hindi, a message in Telugu; flag off 404; no print right 403; another company 404; Telugu PDF refused', async () => {
  const t = await boot(); attendYesterday(t); await t.mkWa(Y);
  const made = await t.dpr(se, 'POST', '', { siteId: t.site, dprDate: Y, usePrefill: true, weatherCode: 'CLOUDY' }); assert.equal(made.status, 201, JSON.stringify(made.json)); const id = made.json.data.id;
  const raw = (who, path) => t.api.raw('GET', `${S}/dprs/${id}${path}`, { ...who });
  assert.equal((await raw(se, '/share-pdf?lang=en')).status, 404, 'flag off');
  t.d.prepare("INSERT OR IGNORE INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.site.pack34', 1, 'test', 0, 1)").run();
  for (const lang of ['en', 'hi']) { const p = await raw(se, `/share-pdf?lang=${lang}`); assert.equal(p.status, 200, `PDF ${lang}`); assert.equal(String(p.headers['content-type'] ?? p.headers.get?.('content-type')), 'application/pdf'); const b = p.buffer; assert.equal(b.subarray(0, 5).toString(), '%PDF-'); }
  assert.equal((await raw(se, '/share-pdf?lang=te')).status, 400, 'a Telugu PDF needs a shaping engine (D-893): shared as a message instead');
  const te = await t.dpr(se, 'GET', `/${id}/share-text?lang=te`); assert.equal(te.status, 200, JSON.stringify(te.json)); assert.match(te.json.data.text, /రోజువారీ పురోగతి నివేదిక/); assert.match(te.json.data.text, /కార్మికులు/);
  const en = await t.dpr(se, 'GET', `/${id}/share-text`); assert.match(en.json.data.text, /^Daily progress report /); assert.match(en.json.data.text, /Labour: \d+ Headcount/);
  assert.equal((await t.dpr(other, 'GET', `/${id}/share-text?lang=te`)).status, 404, 'another company');
  assert.equal((await t.dpr(as('EMP', 'demp9'), 'GET', `/${id}/share-text`)).status, 403);
  assert.equal(t.d.prepare("SELECT COUNT(*) AS n FROM core_audit_log WHERE entity = 'site_dprs' AND entity_id = ? AND action IN ('share_pdf', 'share_text')").get(String(id)).n, 4);
});

// PACK-36 (ff.core.pack36): the report prints on A4 with the letterhead, Telugu included (the PDF D-893 could not give)
test('PACK-36 DPR on A4: Telugu with the letterhead and the sections; flag off 404; no print right 403; another company 404; a bad language 400', async () => {
  const t = await boot(); attendYesterday(t); await t.mkWa(Y);
  const made = await t.dpr(se, 'POST', '', { siteId: t.site, dprDate: Y, usePrefill: true, weatherCode: 'CLOUDY' }); assert.equal(made.status, 201, JSON.stringify(made.json)); const id = made.json.data.id;
  const raw = (who, q = '') => t.api.raw('GET', `${S}/dprs/${id}/print-a4${q}`, { ...who });
  assert.equal((await raw(se)).status, 404, 'flag off');
  t.d.prepare("INSERT OR IGNORE INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.core.pack36', 1, 'PACK-36 test', 0, 1)").run();
  const te = await raw(se, '?lang=te'); assert.equal(te.status, 200); assert.equal(te.buffer.subarray(0, 5).toString(), '%PDF-');
  const x = await pdfText(te.buffer);
  for (const w of ['రోజువారీ పురోగతి నివేదిక', 'కార్మికులు', 'చేసిన పని', 'ఆమోదించబడలేదు']) assert.ok(x.all.includes(squash(w)), w);
  assert.ok(x.all.includes(squash(made.json.data.docNo)));
  assert.equal((await raw(se, '?lang=xx')).status, 400);
  assert.equal((await raw(as('EMP', 'demp9'))).status, 403);
  assert.equal((await raw(other)).status, 404, 'another company');
  assert.equal(t.d.prepare("SELECT COUNT(*) AS n FROM core_audit_log WHERE entity = 'site_dprs' AND entity_id = ? AND action = 'print'").get(String(id)).n, 1);
});
