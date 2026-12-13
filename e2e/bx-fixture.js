// Part 27 (briefs P722–P725): the synthetic world of the variance explainer, the monthly close, daily execution intelligence and the morning report.
import { expect } from '@playwright/test';
import { company, db, fill, H } from './hse-helpers.js';
import { todayIST } from '../src/shared/dates.js';

// One company (the shape of e2e/bi-explain.spec.js, bi-monthly-close.spec.js, bi-execution.spec.js and bi-morning-report.spec.js), with the
// p2701–p2708 flags on and two projects:
//  - HWY (Highway package 7, project manager PM, two sites) has the records every page reads:
//    - the control facts of material, labour and plant against budget, an unbudgeted variation and their posted actuals, and two approved CVRs
//      (September and October) for the margin bridge;
//    - last month: a DPR, a store, the attendance lock, an approved CVR, an approved cost forecast (Materials and Labour), the financial close and
//      the material reconciliation, so every mandatory step of the monthly close passes;
//    - today: two approved DPRs (Km 12 camp ahead of plan, Km 18 camp behind it) on a contract BOQ, captured by the director;
//    - the day before yesterday: a DPR, attendance, a receivable due yesterday and a first-aid incident (yesterday's morning report).
//  - BLD (Depot building, one site) has no records: no variance, no close step done, no work done. That is no data, not a value of zero.
export const BX_ROLES = ['DIR', 'CFO', 'PD', 'PM', 'PCMGR', 'QS', 'PROCMGR', 'AUD', 'SE', 'SYSADM', 'X-CLI'];
const monthEnd = (p) => { const [y, m] = p.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** @returns {Promise<any>} */
export async function bxWorld(request, tag) {
  const T = tag.toUpperCase(); const low = tag.toLowerCase(); const c = await company(request, T); const u = (r) => `${low}-${r.toLowerCase()}`;
  const as = async (role, method, path, body) => { const res = await request[method](`/api/v1${path}`, { headers: H(role, c, u(role)), data: body }); expect(res.status(), `${method} ${path}: ${await res.text()}`).toBeLessThan(300); return (await res.json()).data; };
  const today = todayIST(); const reportDate = addDays(today, -1); const dataDate = addDays(today, -2);
  const [y, m] = today.slice(0, 7).split('-').map(Number);
  const period = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7); const from = `${period}-01`; const to = monthEnd(period);
  const d = db(); const ids = { today, reportDate, dataDate, period };
  try {
    for (const r of BX_ROLES) fill(d, 'iam_users', { company_id: c, username: u(r), display_name: u(r), roles_json: JSON.stringify([r]), email: `${u(r)}@example.com`, status: 'ACTIVE', is_active: 1 });
    for (const key of ['ff.bi.p2701', 'ff.bi.p2702', 'ff.bi.p2703', 'ff.bi.p2704', 'ff.bi.p2705', 'ff.bi.p2706', 'ff.bi.p2707', 'ff.bi.p2708']) d.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, ?, 'P722 fixture', 0, 1)").run(key, c);
    for (const [code, name] of [['G1', 'Platform Gate'], ['G2', 'Workforce Gate']]) d.prepare("INSERT INTO hr_gates (company_id, code, name, status, catalogue_version, passed_at) VALUES (?, ?, ?, 'PASSED', 'e2e', CURRENT_TIMESTAMP)").run(c, code, name);
    const project = (k, name, type) => {
      const id = fill(d, 'org_projects', { company_id: c, code: `${T}${k}`, name, type, status: 'ACTIVE' });
      d.prepare("INSERT INTO proj_projects (company_id, project_id, pm_user, contract_value, start_date, scheduled_completion, created_by) VALUES (?, ?, ?, 100000000, '2026-01-01', '2027-12-31', 'e2e')").run(c, id, u('PM'));
      return id;
    };
    ids.hwy = project('HWY', 'Highway package 7', 'ROAD'); ids.bld = project('BLD', 'Depot building', 'BUILDING');
    const site = (pid, code, name) => fill(d, 'org_sites', { company_id: c, org_project_id: pid, code: `${T}${code}`, name, status: 'ACTIVE' });
    ids.s1 = site(ids.hwy, 'S1', 'Km 12 camp'); ids.s2 = site(ids.hwy, 'S2', 'Km 18 camp'); ids.s3 = site(ids.bld, 'S3', 'Depot yard');

    // ---- P722: the control facts (14.07), their actuals and two approved CVRs (22.09) of HWY
    const wbs = (code, name) => Number(d.prepare('INSERT INTO proj_wbs (company_id, project_id, code, name, level, created_by) VALUES (?, ?, ?, ?, 1, ?)').run(c, ids.hwy, code, name, 'e2e').lastInsertRowid);
    const w1 = wbs('1', 'Earthworks'); const w2 = wbs('2', 'Pavement');
    const [c1, c2, c3] = d.prepare('SELECT id FROM fin_cost_codes ORDER BY id LIMIT 3').all().map((x) => x.id);
    const fact = d.prepare('INSERT INTO ctl_facts (company_id, org_project_id, wbs_id, cost_code_id, resource_type, budget_qty, budget_cost, planned_cost, earned_cost, actual_qty, actual_cost) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    fact.run(c, ids.hwy, w1, c1, 'MATERIAL', 600_000, 60_000_000, 35_000_000, 30_000_000, 200_000, 13_000_000);
    fact.run(c, ids.hwy, w2, c2, 'LABOUR', 400_000, 40_000_000, 20_000_000, 8_000_000, 100_000, 12_000_000);
    fact.run(c, ids.hwy, w2, c3, 'EQUIPMENT', 100_000, 10_000_000, 3_000_000, 2_000_000, 30_000, 3_600_000);
    fact.run(c, ids.hwy, w1, c2, 'OTHER', 0, 0, 0, 0, 1_000, 2_500_000);
    const actual = d.prepare("INSERT INTO bud_actuals (company_id, org_project_id, wbs_id, cost_code_id, resource_type, doc_ref, vendor_name, description, qty, amount, actual_date, status, src_type, src_id, src_line_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'POSTED', ?, ?, '1')");
    actual.run(c, ids.hwy, w1, c1, 'MATERIAL', `${T}-GRN1`, 'Shree Aggregates', 'Granular sub-base', 200_000, 13_000_000, today, 'GRN_DIRECT', `${T}-GRN1`);
    actual.run(c, ids.hwy, w2, c2, 'LABOUR', `${T}-WR1`, 'Labour gangs', 'Wage run', 100_000, 12_000_000, today, 'WAGE', `${T}-WR1`);
    actual.run(c, ids.hwy, w2, c3, 'EQUIPMENT', `${T}-PL1`, 'Paver hire', 'Paver log', 30_000, 3_600_000, today, 'PLANT_LOG', `${T}-PL1`);
    actual.run(c, ids.hwy, w1, c2, 'OTHER', `${T}-VO1`, 'Shree Traders', 'Extra dewatering', 1_000, 2_500_000, today, 'AP_BILL', `${T}-VO1`);
    const cvr = d.prepare("INSERT INTO bill_cvr_reports (company_id, doc_no, org_project_id, period, as_of, status, value_paise, cost_paise, margin_paise, margin_bp, value_lines_json, expense_lines_json) VALUES (?, ?, ?, ?, ?, 'APPROVED', ?, ?, ?, ?, ?, ?)");
    const lines = (o) => JSON.stringify(Object.entries(o).map(([key, [label, amount]]) => ({ key, label, amount })));
    cvr.run(c, `${T}-CVR1`, ids.hwy, '2026-09', '2026-09-30', 10_000_000, 8_500_000, 1_500_000, 1500, lines({ CERTIFIED: ['Certified work', 9_000_000], WIP: ['Work in progress', 1_000_000] }), lines({ MATERIAL: ['Material', 5_000_000], LABOUR: ['Labour', 3_500_000] }));
    cvr.run(c, `${T}-CVR2`, ids.hwy, '2026-10', '2026-10-31', 13_000_000, 11_800_000, 1_200_000, 923, lines({ CERTIFIED: ['Certified work', 11_500_000], WIP: ['Work in progress', 1_200_000], VARIATION: ['Approved variations', 300_000] }), lines({ MATERIAL: ['Material', 7_000_000], LABOUR: ['Labour', 4_000_000], PLANT: ['Plant', 800_000] }));

    // ---- P723: last month of HWY, every mandatory step of the close done
    d.prepare("INSERT INTO site_dprs (company_id, doc_no, org_project_id, dpr_site_id, dpr_date, supervisor, status) VALUES (?, ?, ?, ?, ?, 'sup', 'APPROVED')").run(c, `${T}-DPRM`, ids.hwy, ids.s1, `${period}-10`);
    d.prepare("INSERT INTO inv_stores (company_id, code, name, store_type, org_project_id, org_site_id, store_status, requested_by) VALUES (?, ?, 'Km 12 store', 'SITE_STORE', ?, ?, 'ACTIVE', 'e2e')").run(c, `${T}-ST`, ids.hwy, ids.s1);
    d.prepare("INSERT INTO att_period_locks (company_id, period_start, period_end, status, locked_at, locked_by) VALUES (?, ?, ?, 'LOCKED', CURRENT_TIMESTAMP, 'hr')").run(c, from, to);
    d.prepare("INSERT INTO bill_cvr_reports (company_id, doc_no, org_project_id, period, as_of, status, margin_paise, margin_bp) VALUES (?, ?, ?, ?, ?, 'APPROVED', 1500000000, 1250)").run(c, `${T}-CVRM`, ids.hwy, period, to);
    const head = (code, name) => Number(d.prepare('INSERT INTO fin_cost_heads (company_id, code, name) VALUES (?, ?, ?)').run(c, code, name).lastInsertRowid);
    const code = (cc, name, h) => Number(d.prepare('INSERT INTO fin_cost_codes (company_id, code, name, cost_head_id) VALUES (?, ?, ?, ?)').run(c, cc, name, h).lastInsertRowid);
    const k1 = code(`${T}-MAT-01`, 'Aggregates and bitumen', head('MAT', 'Materials')); const k2 = code(`${T}-LAB-01`, 'Labour gangs', head('LAB', 'Labour'));
    const fc = Number(d.prepare("INSERT INTO fc_forecasts (company_id, doc_no, org_project_id, period, version_no, eac_total_paise, status) VALUES (?, ?, ?, ?, 1, 0, 'APPROVED')").run(c, `${T}-FC`, ids.hwy, period).lastInsertRowid);
    const fl = d.prepare('INSERT INTO fc_forecast_lines (company_id, forecast_id, cost_code_id, line_label, budget_paise, committed_paise, actual_paise, eac_paise) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
    fl.run(c, fc, k1, 'Materials', 150_000_000, 80_000_000, 60_000_000, 156_000_000); fl.run(c, fc, k2, 'Labour', 30_000_000, 0, 12_000_000, 31_000_000);
    const cp = d.prepare('SELECT id FROM core_periods WHERE company_id = ? AND start_date = ?').get(c, from);
    d.prepare("INSERT INTO close_periods (company_id, doc_no, period_id, period, status, close_state) VALUES (?, ?, ?, ?, 'APPROVED', 'CLOSED')").run(c, `${T}-CL`, cp.id, period);
    d.prepare("INSERT INTO mrc_reconciliations (company_id, doc_no, org_project_id, org_site_id, period, period_start, period_end, requested_by, status) VALUES (?, ?, ?, ?, ?, ?, ?, 'stores', 'APPROVED')").run(c, `${T}-MRC`, ids.hwy, ids.s1, period, from, to);

    // ---- P724: today's approved DPRs of HWY on a contract BOQ (Km 12 ahead of plan, Km 18 behind it)
    const version = Number(d.prepare("INSERT INTO proj_boq_versions (company_id, doc_no, org_project_id, vtype, version_no, name, status) VALUES (?, ?, ?, 'CONTRACT', 1, 'Contract BOQ', 'APPROVED')").run(c, `${T}-BOQ`, ids.hwy).lastInsertRowid);
    const line = (cd, desc, uom, qty, rate) => Number(d.prepare("INSERT INTO proj_boq_lines (company_id, version_id, line_kind, item_code, description, uom, qty, rate, amount) VALUES (?, ?, 'ITEM', ?, ?, ?, ?, ?, 0)").run(c, version, cd, desc, uom, qty, rate).lastInsertRowid);
    const gsb = line('2.1', 'Granular sub-base', 'm3', 2_000_000, 65_000_000); const dbm = line('4.2', 'Dense bituminous macadam', 't', 200_000_000, 725_000);
    const calendar = Number(d.prepare("INSERT INTO plan_calendars (company_id, code, name) VALUES (?, ?, 'Six-day week')").run(c, `${T}-CAL`).lastInsertRowid);
    const schedule = Number(d.prepare("INSERT INTO plan_schedules (company_id, doc_no, doc_date, org_project_id, name, calendar_id, start_date) VALUES (?, ?, ?, ?, 'Master', ?, ?)").run(c, `${T}-SCH`, today, ids.hwy, calendar, today).lastInsertRowid);
    const activity = (cd, boq, qty) => { const id = Number(d.prepare('INSERT INTO plan_activities (company_id, schedule_id, code, name) VALUES (?, ?, ?, ?)').run(c, schedule, cd, `${cd} works`).lastInsertRowid); d.prepare('INSERT INTO plan_activity_boq (company_id, activity_id, boq_line_id, qty) VALUES (?, ?, ?, ?)').run(c, id, boq, qty); return id; };
    const a1 = activity('GSB', gsb, 2_000_000); const a2 = activity('DBM', dbm, 200_000_000);
    let wa = 0;
    const dpr = (siteId, date, items, labour, hours) => {
      const id = Number(d.prepare("INSERT INTO site_dprs (company_id, doc_no, org_project_id, dpr_site_id, dpr_date, supervisor, status, submitted_at) VALUES (?, ?, ?, ?, ?, 'sup', 'APPROVED', ?)").run(c, `${T}-DPR${siteId}-${date}`, ids.hwy, siteId, date, `${date}T12:00:00Z`).lastInsertRowid);
      for (const [act, qty, planned] of items) {
        wa += 1;
        const w = Number(d.prepare("INSERT INTO site_work_authorisations (company_id, wa_no, org_project_id, wa_site_id, plan_date, activity_id, planned_qty, start_time, end_time, supervisor, status) VALUES (?, ?, ?, ?, ?, ?, 1000, '08:00', '18:00', 'sup', 'APPROVED')").run(c, `${T}-WA${wa}`, ids.hwy, siteId, date, act).lastInsertRowid);
        d.prepare('INSERT INTO site_dpr_work (company_id, dpr_id, wa_id, activity_id, qty, planned_qty) VALUES (?, ?, ?, ?, ?, ?)').run(c, id, w, act, qty, planned);
      }
      if (labour) d.prepare("INSERT INTO site_dpr_labour (company_id, dpr_id, category, trade_code, headcount, man_days) VALUES (?, ?, 'CONTRACT', 'MASON', ?, ?)").run(c, id, labour, labour * 1000);
      if (hours) d.prepare("INSERT INTO site_dpr_equipment (company_id, dpr_id, equipment_key, label, hours_worked) VALUES (?, ?, 'PV-01', 'Paver', ?)").run(c, id, hours);
    };
    dpr(ids.s1, today, [[a1, 42_500, 40_000], [a2, 3_200_000, 3_000_000]], 18, 7500);
    dpr(ids.s2, today, [[a1, 10_000, 20_000]], 9, 4000);

    // ---- P725: the day before yesterday (the data of yesterday's morning report)
    dpr(ids.s1, dataDate, [], 0, 0);
    for (const [person, s, status, minutes] of [[1, ids.s1, 'PRESENT', 480], [2, ids.s1, 'PRESENT', 540], [3, ids.s2, 'ABSENT', 0]]) d.prepare('INSERT INTO att_daily (company_id, person_id, work_date, daily_site_id, status, worked_minutes, computed_at) VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)').run(c, person, dataDate, s, status, minutes);
    const client = Number(d.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, name_key, constitution, partner_status, steward_role, created_by, source_type) VALUES (?, ?, 'National Highways Authority', 'national highways authority', 'PRIVATE_LIMITED', 'ACTIVE', 'COMMGR', 'e2e', 'e2e')").run(c, `${T}-CL`).lastInsertRowid);
    d.prepare("INSERT INTO ar_invoices (company_id, doc_no, invoice_no, inv_source, org_project_id, partner_id, invoice_date, due_date, amount_paise, received_paise, status) VALUES (?, ?, 'INV/26/118', 'OTHER_INCOME', ?, ?, ?, ?, 4250000000, 0, 'APPROVED')").run(c, `${T}-AR1`, ids.hwy, client, addDays(reportDate, -30), reportDate);
    d.prepare("INSERT INTO hse_incidents (company_id, doc_no, org_project_id, org_site_id, incident_type, classification, severity, occurred_at, description, reported_by, incident_status) VALUES (?, ?, ?, ?, 'INJURY', 'FIRST_AID', 'LOW', ?, 'Cut on hand', 'e2e', 'REPORTED')").run(c, `${T}-INC1`, ids.hwy, ids.s2, `${dataDate}T10:00`);
  } finally { d.close(); }
  // today's snapshot of approved DPRs, captured by the director
  const run = await request.post('/api/v1/bi/execution/captures', { headers: H('DIR', c, u('DIR')), data: { date: today } });
  expect(run.status(), await run.text()).toBe(202);
  await expect.poll(async () => (await (await request.get(`/api/v1/bi/execution?date=${today}`, { headers: H('DIR', c, u('DIR')) })).json()).data?.tiles?.sitesReporting ?? 0, { timeout: 30_000 }).toBe(2);
  return { tag, T, c, u, as, ...ids };
}
