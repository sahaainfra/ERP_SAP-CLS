import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { ready, fill, as } from './qa-helpers.js';
import { alertDatasets, matches } from '../src/server/platform/alerts/index.js';
import { runtimeOf } from '../src/server/platform/runtime/index.js';
import { deadLetterDrill } from '../scripts/dead_letter_drill.mjs';
import { todayIST } from '../src/shared/dates.js';

// PACK-37: the health of background work and the dead-letter drill; the alert datasets the library rules waited for (D-224), each tested
// against the condition of its library rule; quiet days are tested in tests/notifications.test.js. ADR-798.
const opened = []; after(async () => { for (const a of opened) await a.close(); });
const sys = as('SYSADM', 'sys9'); const se = as('SE', 'se9');
const flagOn = (d) => d.prepare("INSERT OR IGNORE INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES ('ff.eng.pack37', 1, 'PACK-37 test', 0, 1)").run();
const plus = (n) => new Date(Date.parse(`${todayIST()}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

test('PACK-37 the dead-letter drill: dead job and dead event, CRITICAL health and an alert row, the cause fixed, retry and re-drive, OK again, audited', async () => {
  const steps = await deadLetterDrill();
  const s = Object.fromEntries(steps.map((x, i) => [i + 1, x]));
  assert.deepEqual([s[1].status, s[1].attempts], ['FAILED', 3]); assert.deepEqual([s[2].status, s[2].attempts], ['DEAD', 3]);
  assert.deepEqual([s[3].status, s[3].deadJobs, s[3].deadEvents], ['CRITICAL', 1, 1]); assert.deepEqual(s[4].rows.sort(), ['EVENT_DEAD', 'JOB_DEAD']);
  assert.deepEqual([s[6].job, s[6].event], ['SUCCEEDED', 'PROCESSED']); assert.deepEqual([s[7].status, s[7].rows], ['OK', 0]);
  assert.deepEqual(s[8].audit, ['core_jobs:retry', 'core_inbox:redrive']);
});

test('PACK-37 GET /core/jobs/health: flag off 404; the operator sees stuck, retrying and dead jobs of the company; SE 403; another company\'s jobs not counted', async () => {
  const r = await ready(opened); const d = r.d; const call = (who, q = '') => r.api.call('GET', `/api/v1/core/jobs/health${q}`, who);
  assert.equal((await call(sys)).status, 404, 'flag off'); flagOn(d);
  const ok = await call(sys); assert.equal(ok.status, 200, JSON.stringify(ok.json)); assert.equal(ok.json.data.status, 'OK');
  const old = new Date(Date.now() - 3_600_000).toISOString(); const recent = new Date().toISOString();
  fill(d, 'core_jobs', { job_id: 'j-stuck', type: 'pack37.stuck', status: 'RUNNING', attempts: 1, max_attempts: 3, run_after: old, started_at: old, heartbeat_at: old, company_id: 1, params_json: '{}', log_json: '[]', created_by: 't' });
  fill(d, 'core_jobs', { job_id: 'j-dead', type: 'pack37.dead', status: 'FAILED', attempts: 3, max_attempts: 3, run_after: old, finished_at: recent, error: 'boom', company_id: 1, params_json: '{}', log_json: '[]', created_by: 't' });
  fill(d, 'core_jobs', { job_id: 'j-retry', type: 'pack37.retry', status: 'QUEUED', attempts: 1, max_attempts: 3, run_after: new Date(Date.now() + 600_000).toISOString(), company_id: 1, params_json: '{}', log_json: '[]', created_by: 't' });
  fill(d, 'core_jobs', { job_id: 'j-other', type: 'pack37.other', status: 'FAILED', attempts: 3, max_attempts: 3, run_after: old, finished_at: recent, error: 'theirs', company_id: 2, params_json: '{}', log_json: '[]', created_by: 't' });
  const h = (await call(sys, '?windowHours=48')).json.data;
  assert.equal(h.status, 'CRITICAL'); assert.deepEqual(h.stuck.map((x) => x.jobId), ['j-stuck']); assert.deepEqual(h.deadJobs.map((x) => x.jobId), ['j-dead']); assert.equal(h.retrying, 1);
  assert.deepEqual(h.failuresByType, [{ type: 'pack37.dead', failed: 1 }]); assert.equal(h.windowHours, 48);
  assert.equal((await call(se)).status, 403); assert.equal((await call(sys, '?windowHours=999')).status, 400);
  // the alert dataset that the library rule jobs.dead_letter reads
  const rows = alertDatasets.get('core.job_health').query(d, { companyId: 1, now: new Date(), today: todayIST() });
  assert.deepEqual(rows.map((x) => x.fields.kind).sort(), ['JOB_DEAD', 'JOB_STUCK']);
  assert.ok(d.prepare("SELECT 1 FROM alr_rules WHERE company_id IS NULL AND code = 'jobs.dead_letter' AND status = 'LIBRARY' AND dataset = 'core.job_health'").get(), 'the library rule');
  await runtimeOf(d).jobs.drain?.(0);
});

test('PACK-37 the datasets the library rules waited for give rows that their rules match (expiries, stock, payables, receivables, claims, budget, NCR, attendance, DPR); nothing with the flag off', async () => {
  const r = await ready(opened); const d = r.d; const today = todayIST(); const ctx = { companyId: 1, now: new Date(), today };
  const rule = (code) => JSON.parse(d.prepare("SELECT condition_json FROM alr_rules WHERE company_id IS NULL AND code = ?").get(code).condition_json);
  const hit = (dataset, ruleCode) => alertDatasets.get(dataset).query(d, ctx).filter((x) => matches(rule(ruleCode), x.fields));
  const pid = d.prepare('SELECT id FROM org_projects WHERE company_id = 1 LIMIT 1').get()?.id ?? fill(d, 'org_projects', { company_id: 1, code: 'P37', name: 'Pack 37', type: 'BUILDING', status: 'ACTIVE' });
  const site = fill(d, 'org_sites', { company_id: 1, org_project_id: pid, code: 'S37', name: 'Site 37', status: 'ACTIVE' });
  const partner = fill(d, 'mdm_partners', { company_id: 1, legal_name: 'Sri Sai Traders', trade_name: 'Sri Sai Traders' });
  fill(d, 'ctr_bank_guarantees', { company_id: 1, bg_no: 'BG-1', direction: 'RECEIVED', org_project_id: pid, partner_id: partner, bank_name: 'SBI', original_paise: 1_000_000, current_paise: 1_000_000, expiry_date: plus(20), status: 'APPROVED', bg_state: 'ACTIVE' });
  fill(d, 'ctr_bank_guarantees', { company_id: 1, bg_no: 'BG-2', direction: 'RECEIVED', org_project_id: pid, partner_id: partner, original_paise: 1, current_paise: 1, expiry_date: plus(200), status: 'APPROVED', bg_state: 'ACTIVE' });
  fill(d, 'ctr_insurances', { company_id: 1, org_project_id: pid, policy_type: 'CAR', policy_no: 'POL-1', valid_from: plus(-300), valid_to: plus(10), status: 'APPROVED', ins_state: 'ACTIVE' });
  const crane = fill(d, 'plt_equipment', { company_id: 1, asset_code: 'CR-1', make: 'ACE', model: 'NX360', reg_no: 'TS09AB1234', equip_state: 'DEPLOYED', status: 'APPROVED', org_project_id: pid, org_site_id: site });
  fill(d, 'plt_documents', { company_id: 1, equipment_id: crane, doc_type: 'FITNESS', doc_number: 'F-1', valid_until: plus(5), doc_status: 'CURRENT', mandatory: 1, is_active: 1 });
  fill(d, 'lab_contractor_compliance', { company_id: 1, contractor_id: partner, clra_licence_no: 'L-1', licence_valid_until: plus(15) });
  const item = fill(d, 'mdm_items', { company_id: 1, code: 'CEM', name: 'Cement', item_type: 'MATERIAL', base_uom: 'bag', item_status: 'ACTIVE' });
  const store = fill(d, 'inv_stores', { company_id: 1, code: 'ST1', name: 'Site store', org_project_id: pid });
  fill(d, 'inv_reorder_params', { company_id: 1, store_id: store, item_id: item, reorder_level: 100_000, reorder_qty: 500_000, effective_from: plus(-10), is_active: 1 });
  fill(d, 'inv_stock_ledger', { company_id: 1, store_id: store, item_id: item, txn_type: 'RECEIPT', txn_date: plus(-5), qty_in: 80_000, qty_out: 0, balance_qty: 80_000, balance_value: 0 });
  fill(d, 'ap_bills', { company_id: 1, org_project_id: pid, partner_id: partner, payee_name: 'Sri Sai Traders', bill_no: 'B-1', due_date: plus(2), net_payable_paise: 50_000, paid_paise: 0, adjusted_paise: 0, status: 'APPROVED' });
  fill(d, 'ap_bills', { company_id: 1, org_project_id: pid, partner_id: partner, payee_name: 'Sri Sai Traders', bill_no: 'B-2', due_date: plus(-4), net_payable_paise: 70_000, paid_paise: 0, adjusted_paise: 0, status: 'APPROVED' });
  fill(d, 'ar_invoices', { company_id: 1, org_project_id: pid, partner_id: partner, invoice_no: 'INV-1', due_date: plus(-9), amount_paise: 100_000, received_paise: 40_000, credited_paise: 0, written_off_paise: 0, status: 'APPROVED' });
  fill(d, 'ctr_claims', { company_id: 1, org_project_id: pid, claim_no: 'CL-1', title: 'Late drawings', event_date: plus(-20), time_bar_date: plus(5), status: 'APPROVED', claim_state: 'PREPARING' });
  const bud = fill(d, 'bud_budgets', { company_id: 1, org_project_id: pid, version_no: 1, status: 'APPROVED' });
  fill(d, 'bud_lines', { company_id: 1, budget_id: bud, amount: 1_000_000 });
  fill(d, 'bud_actuals', { company_id: 1, org_project_id: pid, amount: 1_150_000, status: 'POSTED' });
  const ncr = fill(d, 'qa_ncrs', { company_id: 1, org_project_id: pid, severity: 'MAJOR', status: 'OPEN', description: 'Honeycombing' });
  fill(d, 'qa_capa_actions', { company_id: 1, ncr_id: ncr, capa_type: 'CORRECTIVE', description: 'Repair', owner_user: 'qa1', due_date: plus(-2), status: 'OPEN' });
  const emp = fill(d, 'hr_employees', { company_id: 1, emp_code: 'E37', full_name: 'Ravi Kumar' });
  fill(d, 'att_daily', { company_id: 1, person_type: 'EMPLOYEE', person_id: emp, work_date: plus(-1), daily_site_id: site, status: 'PRESENT', in_time: `${plus(-1)}T03:30:00Z`, out_time: null, late: 0 });
  assert.equal(alertDatasets.get('fin.payable').query(d, ctx).length, 0, 'flag off: nothing');
  flagOn(d);
  assert.deepEqual(hit('fin.bank_guarantee', 'bg.expiry').map((x) => x.fields.bgNo), ['BG-1'], 'expiring within 45 days only');
  assert.deepEqual(hit('fin.insurance', 'insurance.expiry').map((x) => x.fields.policyNo), ['POL-1']);
  assert.deepEqual(hit('plant.certificate', 'equipment.certificate_expiry').map((x) => [x.fields.docType, x.fields.regNo, x.fields.daysToExpiry]), [['FITNESS', 'TS09AB1234', 5]]);
  assert.deepEqual(hit('hse.licence', 'licence.expiry').map((x) => [x.fields.contractor, x.fields.daysToExpiry]), [['Sri Sai Traders', 15]]);
  assert.deepEqual(hit('stores.stock', 'stock.below_reorder').map((x) => [x.fields.balance, x.fields.reorderLevel]), [[80, 100]]);
  assert.deepEqual(hit('fin.payable', 'payment.due').map((x) => x.fields.billNo), ['B-1']); assert.deepEqual(hit('fin.payable', 'payment.overdue').map((x) => [x.fields.billNo, x.fields.daysLate]), [['B-2', 4]]);
  assert.deepEqual(hit('fin.receivable', 'receivable.overdue').map((x) => [x.fields.invoiceNo, x.fields.daysLate, x.fields.balance]), [['INV-1', 9, 600]]);
  assert.deepEqual(hit('contracts.notice', 'claim.notice_deadline').map((x) => [x.fields.claimNo, x.fields.daysToDeadline]), [['CL-1', 5]]);
  assert.deepEqual(hit('fin.budget', 'budget.variance').map((x) => x.fields.variancePct), [15]);
  assert.deepEqual(hit('quality.ncr', 'ncr.overdue').map((x) => [x.fields.lateActions, x.fields.daysLate]), [[1, 2]]);
  assert.deepEqual(hit('hr.attendance', 'attendance.anomaly').map((x) => x.fields.reason), ['no punch out']);
  assert.deepEqual(hit('site.dpr', 'dpr.not_submitted').map((x) => x.fields.site), ['S37 Site 37'], 'no report sent today for the live site');
  // every library rule now has a dataset or an event
  const waiting = d.prepare("SELECT code, dataset FROM alr_rules WHERE company_id IS NULL AND status = 'LIBRARY' AND trigger_type = 'SCHEDULE'").all().filter((x) => !alertDatasets.get(x.dataset)).map((x) => x.code);
  assert.deepEqual(waiting, []);
});
