// Part 27 (briefs P716–P718): the synthetic world of the control tower, the executive alerts and the scenarios.
import { expect } from '@playwright/test';
import { api, company, db, fill, H } from './hse-helpers.js';
import { todayIST } from '../src/shared/dates.js';

// The synthetic world of P716–P718, one company with three projects (the shape of e2e/bi-control-tower.spec.js):
//  - RING (Outer ring road, sector ROADS, South region): SPI 0.82 and CPI 0.94 in the last month's approved progress period, an approved forecast
//    with EAC Rs 485 crore (it was Rs 440 crore the month before), gross margin 15 % — red on time and cost.
//  - TWR (Hospital tower, sector BUILDINGS, no region): SPI 0.98, CPI 0.99, EAC Rs 210 crore, margin 18 % — green.
//  - NEW (Depot, sector BUILDINGS): no progress, forecast or P&L yet — missing data, not zero.
//  SPI, CPI, EAC, gross margin and revenue to date are certified (the project controls manager asks, the CFO approves). The early-warning checks
//  run as the background job and raise two alerts (RING: SPI low and EAC growth), owned by the project manager.
//  For the scenarios: the RING forecast has lines (steel with 40 t to go at Rs 60,000 a tonne, labour, concrete), and the CFO saves two scenarios
//  on RING (steel +10 %; wages +8 %) and keeps one as a draft.
export const BI_ROLES = ['DIR', 'CFO', 'PD', 'PCMGR', 'PM', 'X-CLI', 'SYSADM'];
const monthEnd = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const shift = (ym, n) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };

/** @returns {Promise<any>} */
export async function biWorld(request, tag, { scenarios = false } = {}) {
  const T = tag.toUpperCase(); const low = tag.toLowerCase(); const c = await company(request, T); const u = (r) => `${low}-${r.toLowerCase()}`;
  const as = (role, method, path, body) => api(request, c, role, u(role), method, path, body);
  const today = todayIST(); const last = shift(today.slice(0, 7), -1); const prior = shift(today.slice(0, 7), -2);
  const d = db(); const ids = {};
  try {
    for (const r of BI_ROLES) fill(d, 'iam_users', { company_id: c, username: u(r), display_name: u(r), roles_json: JSON.stringify([r]), email: `${u(r)}@example.com`, status: 'ACTIVE', is_active: 1 });
    for (const key of ['ff.bi.p2701', 'ff.bi.p2702', 'ff.bi.p2703', 'ff.bi.p2704', 'ff.bi.p2711', 'ff.site.p1405', 'ff.fin.p2311', 'ff.fin.p2312']) d.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, ?, 'P716 fixture', 0, 1)").run(key, c);
    for (const [code, name] of [['G1', 'Platform Gate'], ['G2', 'Workforce Gate']]) d.prepare("INSERT INTO hr_gates (company_id, code, name, status, catalogue_version, passed_at) VALUES (?, ?, ?, 'PASSED', 'e2e', CURRENT_TIMESTAMP)").run(c, code, name);
    ids.region = fill(d, 'org_branches', { company_id: c, kind: 'REGION', code: `${T}S`, name: 'South region' });
    const project = (k, name, sector, branch) => {
      const id = fill(d, 'org_projects', { company_id: c, code: `${T}${k}`, name, type: 'ROAD', status: 'ACTIVE', ...(branch ? { branch_id: branch } : {}) });
      fill(d, 'proj_projects', { company_id: c, project_id: id, status: 'APPROVED', lifecycle_state: 'EXECUTION', sector, pm_user: u('PM') });
      return id;
    };
    ids.ring = project('RING', 'Outer ring road', 'ROADS', ids.region); ids.tower = project('TWR', 'Hospital tower', 'BUILDINGS', null); ids.depot = project('NEW', 'Depot', 'BUILDINGS', null);
    for (const [k, id, spi, cpi] of [['1', ids.ring, 8200, 9400], ['2', ids.tower, 9800, 9900]]) {
      const period = fill(d, 'prs_periods', { company_id: c, doc_no: `${T}-PR-${k}`, org_project_id: id, period_type: 'MONTH', period_start: `${last}-01`, period_end: monthEnd(last), status: 'APPROVED' });
      fill(d, 'prs_evm', { company_id: c, org_project_id: id, period_id: period, period_end: monthEnd(last), spi, cpi });
    }
    ids.forecastRing = fill(d, 'fc_forecasts', { company_id: c, doc_no: `${T}-FC-1`, org_project_id: ids.ring, period: last, version_no: 1, eac_total_paise: 48_500_000_000, contract_revenue_paise: 57_000_000_000, status: 'APPROVED' });
    fill(d, 'fc_forecasts', { company_id: c, doc_no: `${T}-FC-2`, org_project_id: ids.tower, period: last, version_no: 1, eac_total_paise: 21_000_000_000, status: 'APPROVED' });
    for (const [k, id, rev, gp, cum] of [['1', ids.ring, 1_200_000_000, 180_000_000, 18_400_000_000], ['2', ids.tower, 900_000_000, 162_000_000, 7_600_000_000]]) {
      fill(d, 'pl_snapshots', { company_id: c, doc_no: `${T}-PL-${k}`, org_project_id: id, period: last, revenue_paise: rev, gross_profit_paise: gp, revenue_cum_paise: cum, status: 'APPROVED', frozen_at: `${today}T00:00:00Z` });
    }
    const refresh = (metric) => fill(d, 'bi_domain_refreshes', { company_id: c, metric_code: metric, dataset_version: 1, period: last, captured_at: `${last}-02T00:30:00Z`, row_count: 1, created_by: 'e2e' });
    fill(d, 'bi_domain_observations', { company_id: c, refresh_id: refresh('spi'), project_id: ids.ring, value_scaled: 8600, source_period: monthEnd(prior), source_version: 1, created_by: 'e2e', source_type: 'prs_periods', source_id: '0' });
    fill(d, 'bi_domain_observations', { company_id: c, refresh_id: refresh('eac'), project_id: ids.ring, value_scaled: 44_000_000_000, source_period: prior, source_version: 1, created_by: 'e2e', source_type: 'fc_forecasts', source_id: '0' });
    if (scenarios) {
      const code = (k, n) => { const h = fill(d, 'fin_cost_heads', { company_id: c, code: `${T}-H-${k}`, name: n }); return fill(d, 'fin_cost_codes', { company_id: c, code: `${T}-${k}-01`, name: n, cost_head_id: h }); };
      const line = (cc, label, budget, bq, actual, aq, method, rq, rate, etc, eac) => fill(d, 'fc_forecast_lines', { company_id: c, forecast_id: ids.forecastRing, cost_code_id: cc, line_label: label, budget_paise: budget, budget_qty_milli: bq, actual_paise: actual, actual_qty_milli: aq, etc_method: method, remaining_qty_milli: rq, rate_x100: rate, etc_paise: etc, eac_paise: eac });
      line(code('STL', 'Steel'), 'TMT steel', 60000000, 100000, 36000000, 60000, 'BOTTOM_UP', 40000, 6000000, 24000000, 60000000);
      line(code('LAB', 'Labour'), 'Labour gangs', 30000000, 0, 15000000, 0, 'REMAINING_BUDGET', null, null, 15000000, 30000000);
      line(code('CON', 'Concrete'), 'Ready-mix concrete', 10000000, 0, 5000000, 0, 'REMAINING_BUDGET', null, null, 5000000, 10000000);
    }
  } finally { d.close(); }
  // certify the metrics behind the tiles: the project controls manager asks, the CFO approves (27.03)
  for (const code of ['spi', 'cpi', 'eac', 'gross-margin', 'revenue-to-date']) {
    const asked = await as('PCMGR', 'post', '/bi/metrics/certifications', { code, certify: true, reason: 'Checked against the approved source' });
    await as('CFO', 'post', `/bi/metrics/certifications/${asked.id}/act`, { action: 'approve', version: asked.version });
  }
  // the early-warning checks run as a background job
  const queued = await request.post('/api/v1/bi/exec-alerts/evaluations', { headers: H('DIR', c, u('DIR')), data: {} });
  expect(queued.status(), await queued.text()).toBe(202);
  await expect.poll(async () => (await (await request.get('/api/v1/bi/exec-alerts?status=ACTIVE', { headers: H('DIR', c, u('DIR')) })).json()).data.total, { timeout: 20_000 }).toBe(2);
  if (scenarios) {
    const save = (name, drivers, saved = true) => as('CFO', 'post', '/bi/scenarios', { name, projectId: ids.ring, overheadPerDay: 0, drivers, save: saved });
    ids.scnSteel = (await save('Steel up ten', [{ type: 'MATERIAL_PRICE', match: 'steel', pct: 10 }])).id;
    ids.scnWage = (await save('Wages up eight', [{ type: 'WAGE_RATE', pct: 8 }])).id;
    ids.scnDraft = (await save('Draft squeeze', [{ type: 'MATERIAL_PRICE', match: 'steel', pct: 5 }], false)).id;
  }
  return { tag, T, c, u, as, today, last, ...ids };
}
