import { expect } from '@playwright/test';
import { H, api, company, db, fill, iso, world } from './hse-helpers.js';

// The synthetic world of P666–P670: a company with the 2026-27 financial year and two projects (Tower A and Tower B), each with an approved main contract, in it
//  - the fixed assets: an excavator (₹42,00,000, earthmoving) capitalised from its capex bill by the accounts manager and approved by the CFO, in use on Tower A;
//    a concrete mixer (₹6,50,000) capitalised by the finance executive and waiting for the CFO; a third capex bill (a tower crane, ₹85,00,000) not yet
//    capitalised; last month's depreciation not yet run;
//  - revenue recognition: Tower A (contract ₹10 crore, budget ₹8 crore, cost ₹2 crore and billing ₹3 crore last month) recognised by the project controls
//    manager for last month and waiting for the accounts manager; Tower B (contract ₹5 crore, budget ₹4 crore, cost ₹1 crore) not yet recognised;
//  - cost forecasts: the cost facts of both towers (budget, commitments, last month's actuals); Tower A's forecast of last month prepared by the quantity
//    surveyor (a draft); Tower B without a forecast.
// Everything the people do goes through the API as the people who may do it; the masters, the bills, the journals and the cost facts are rows put in the database.
export const FA_ROLES = [['acc', 'ACCMGR'], ['cfo', 'CFO'], ['fin', 'FINEX'], ['aud', 'AUD'], ['pcm', 'PCMGR'], ['qs', 'QS'], ['pm', 'PM'], ['pd', 'PD'], ['se', 'SE']];
const KEY = { ACCMGR: 'acc', CFO: 'cfo', FINEX: 'fin', AUD: 'aud', PCMGR: 'pcm', QS: 'qs', PM: 'pm', PD: 'pd', SE: 'se' };
export const userOf = (w, role) => w.s.u(KEY[role]);
/** The month before this one in India, as the finance pages default to it. */
export const lastMonth = () => { const d = new Date(`${iso(0).slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); };

/** @returns {Promise<any>} */
export async function faWorld(request, tag) {
  const c = await company(request, tag.toUpperCase());
  const s = world(c, tag, FA_ROLES); const T = s.T;
  const as = (role, method, path, body) => api(request, c, role, userOf({ s }, role), method, path, body);
  await as('FINEX', 'get', '/fin/journals/options');
  const period = lastMonth(); const pd = (day) => `${period}-${day}`; const d = db(); const bills = [];
  let B;
  try {
    B = Number(d.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, 'Tower B', 'BUILDING', 'ACTIVE')").run(c, `${T}-B`).lastInsertRowid);
    const acct = (code) => d.prepare('SELECT id FROM fin_accounts WHERE company_id = ? AND code = ?').get(c, code).id;
    const v = fill(d, 'mdm_partners', { company_id: c, code: `${T}-DE`, legal_name: 'Deccan Earthmovers', constitution: 'PRIVATE_LIMITED', pan: 'AABCD1111A', partner_status: 'ACTIVE', steward_role: 'PROCMGR', created_by: 'e2e' });
    const bill = (no, desc, gross, project) => bills.push(fill(d, 'ap_bills', { company_id: c, doc_no: `AP/${T}/${bills.length + 1}`, bill_source: 'DIRECT', partner_id: v, payee_name: 'Deccan Earthmovers', bill_no: no, bill_date: '2026-06-01', due_date: '2026-07-01', org_project_id: project, expense_account_id: acct('110001'), description: desc, gross_paise: gross * 100, gst_input_paise: Math.round(gross * 18), total_paise: Math.round(gross * 118), net_payable_paise: Math.round(gross * 118), status: 'APPROVED' }));
    bill('DE-4471', 'Excavator Tata Hitachi EX200 with breaker', 4_200_000, s.A); bill('DE-4480', 'Concrete mixer 10/7 with hopper', 650_000, s.A); bill('DE-4502', 'Tower crane Potain MC 85', 8_500_000, B);
    // the contracts, budgets and last month's books of both towers
    let n = 0;
    const jv = (project, lines) => { n += 1; const j = fill(d, 'fin_journals', { company_id: c, doc_no: `JV/${T}/${n}`, voucher_no: `JV/${T}/${n}`, voucher_type: 'JV', voucher_date: pd('10'), kind: 'MANUAL', narration: 'e2e', total_paise: lines[0][1], status: 'APPROVED' }); lines.forEach(([code, dr, cr], k) => fill(d, 'fin_journal_lines', { company_id: c, journal_id: j, line_no: k + 1, account_id: acct(code), debit_paise: dr, credit_paise: cr, project_id: project })); };
    for (const [project, k, contract, budget, cost, billed] of [[s.A, 'A', 1_000_000_000, 800_000_000, 200_000_000, 300_000_000], [B, 'B', 500_000_000, 400_000_000, 100_000_000, 0]]) {
      fill(d, 'ctr_contracts', { company_id: c, org_project_id: project, doc_no: `K/${T}/${k}`, contract_no: `K-${T}-${k}`, title: `Main works, Tower ${k}`, contract_type: 'ITEM_RATE', original_paise: contract, revised_paise: contract, status: 'APPROVED', contract_state: 'ACTIVE' });
      fill(d, 'bud_budgets', { company_id: c, doc_no: `BUD/${T}/${k}`, org_project_id: project, version_no: 1, status: 'APPROVED', total_amount: budget / 100, direct_total: budget / 100 });
      jv(project, [['510001', cost, 0], ['220001', 0, cost]]); if (billed) jv(project, [['140001', billed, 0], ['410001', 0, billed]]);
      // the cost facts of 14.07 the forecast starts from: the budget and commitments, and last month's actuals
      const wbs = fill(d, 'proj_wbs', { company_id: c, project_id: project, code: '1.1', name: 'Foundations' }); const cc = fill(d, 'fin_cost_codes', { company_id: c, code: `CONC-${T}-${k}`, name: 'Concrete' });
      const fact = (x) => fill(d, 'ctl_facts', { company_id: c, org_project_id: project, wbs_id: wbs, cost_code_id: cc, period_key: x.period ?? '', budget_cost: x.budget ?? 0, budget_qty: x.bqty ?? 0, committed_cost: x.committed ?? 0, actual_cost: x.actual ?? 0, actual_qty: x.aqty ?? 0, earned_cost: x.earned ?? 0, planned_qty: 0, planned_cost: 0, certified_value: 0, billed_value: 0 });
      fact({ budget: budget / 8, bqty: 1_000_000, committed: budget / 40, earned: budget / 27 }); fact({ period, actual: budget / 20, aqty: 300_000 });
    }
  } finally { d.close(); }
  const task = async (role, docType) => { const tasks = await as(role, 'get', '/workflow/tasks?mine=assigned'); const x = tasks.rows.find((r) => r.instance?.docType === docType); expect(x, `${role} ${docType}`).toBeTruthy(); return x; };
  // the excavator: capitalised by the accounts manager, approved by the CFO; the mixer: capitalised by the finance executive, waiting
  const excavator = await as('ACCMGR', 'post', '/fin/assets', { source: 'AP_BILL', billId: bills[0], classCode: 'EARTHMOVING', capDate: '2026-06-05', projectId: s.A, custodian: 'Ravi Kumar (plant in-charge)' });
  await as('ACCMGR', 'post', `/fin/assets/${excavator.id}/submit`, {});
  await as('CFO', 'post', `/workflow/tasks/${(await task('CFO', 'FIN_FA_ASSET')).id}/act`, { action: 'approve', comment: 'Fixture approval' });
  const mixer = await as('FINEX', 'post', '/fin/assets', { source: 'AP_BILL', billId: bills[1], classCode: 'PM_CONSTRUCTION', capDate: '2026-06-10', projectId: s.A });
  await as('FINEX', 'post', `/fin/assets/${mixer.id}/submit`, {});
  const assets = (await (await request.get('/api/v1/fin/assets', { headers: H('ACCMGR', c, userOf({ s }, 'ACCMGR')) })).json()).data;
  expect(assets.find((x) => x.id === excavator.id)?.state).toBe('IN_USE');
  // Tower A recognised for last month by the project controls manager, waiting for the accounts manager
  const recognition = await as('PCMGR', 'post', '/fin/revenue-recognition', { projectId: s.A, period, method: 'COST_TO_COST' });
  await as('PCMGR', 'post', `/fin/revenue-recognition/${recognition.id}/submit`, {});
  // Tower A's forecast of last month, prepared by the quantity surveyor
  const forecast = await as('QS', 'post', '/fin/cost-forecasts', { projectId: s.A, period });
  return { tag, c, s, B, bills, excavator: assets.find((x) => x.id === excavator.id), mixer: assets.find((x) => x.id === mixer.id), recognition, forecast, period };
}
