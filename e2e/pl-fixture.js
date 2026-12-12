import { expect } from '@playwright/test';
import { api, db, fill, iso } from './hse-helpers.js';
import { faWorld, userOf } from './fa-fixture.js';

export { userOf };

// The synthetic world of P671–P675, on top of e2e/fa-fixture.js (two towers with their contracts, budgets, cost facts and last month's books; Tower A's
// revenue recognised and waiting; Tower A's forecast of last month a draft of the quantity surveyor), with
//  - the forecast reports: Tower A's forecast of last month sent by the quantity surveyor and approved by the project controls manager, the PM and the
//    project director, so the EAC trend and the forecast variance have a row;
//  - the project P&L: last month's snapshot of Tower A made by the accounts manager (a draft); Tower B without a snapshot;
//  - the treasury: an HDFC current account on 150002 with ₹1 crore of capital and ₹30 lakh received on Tower A this month, and ₹12 lakh paid on Tower A;
//    this week's 13-week cash forecast prepared by the accounts manager (a draft); nothing published yet.
// Everything the people do goes through the API as the people who may do it; the bank account and its journals are rows put in the database.
/** @returns {Promise<any>} */
export async function plWorld(request, tag) {
  const w = await faWorld(request, tag); const { c, s } = w; const T = s.T;
  const as = (role, method, path, body) => api(request, c, role, userOf(w, role), method, path, body);
  // the forecast of Tower A: sent, then approved by each step
  await as('QS', 'post', `/fin/cost-forecasts/${w.forecast.id}/submit`, {});
  for (const role of ['PCMGR', 'PM', 'PD']) {
    const tasks = await as(role, 'get', '/workflow/tasks?mine=assigned'); const x = tasks.rows.find((r) => r.instance?.docType === 'FIN_COST_FORECAST');
    expect(x, `${role} FIN_COST_FORECAST`).toBeTruthy();
    await as(role, 'post', `/workflow/tasks/${x.id}/act`, { action: 'approve', comment: 'Fixture approval' });
  }
  expect((await as('QS', 'get', `/fin/cost-forecasts/${w.forecast.id}`)).status).toBe('APPROVED');
  // the bank and this month's money
  const d = db();
  try {
    const acct = (code) => d.prepare('SELECT id FROM fin_accounts WHERE company_id = ? AND code = ?').get(c, code).id;
    fill(d, 'fin_bank_accounts', { company_id: c, code: `${T}-HDFC`, name: 'HDFC current', bank_name: 'HDFC Bank', ifsc: 'HDFC0000001', account_no_enc: 'x', account_last4: '4321', gl_account_id: acct('150002') });
    let n = 0;
    const jv = (date, lines) => { n += 1; const j = fill(d, 'fin_journals', { company_id: c, doc_no: `JV/${T}/B${n}`, voucher_no: `JV/${T}/B${n}`, voucher_type: 'JV', voucher_date: date, kind: 'MANUAL', narration: 'e2e bank', total_paise: lines.reduce((a, l) => a + l[1], 0), status: 'APPROVED' }); lines.forEach(([code, dr, cr, project], k) => fill(d, 'fin_journal_lines', { company_id: c, journal_id: j, line_no: k + 1, account_id: acct(code), debit_paise: dr, credit_paise: cr, project_id: project ?? null })); };
    const first = `${iso(0).slice(0, 7)}-01`;
    jv(first, [['150002', 1_000_000_000, 0], ['310001', 0, 1_000_000_000]]);
    jv(first, [['150002', 300_000_000, 0, s.A], ['140001', 0, 300_000_000, s.A]]);
    jv(first, [['510001', 120_000_000, 0, s.A], ['150002', 0, 120_000_000, s.A]]);
  } finally { d.close(); }
  const snapshot = await as('ACCMGR', 'post', '/fin/pl-snapshots', { projectId: s.A, period: w.period });
  const cash = await as('ACCMGR', 'post', '/fin/cash-forecasts', { weekStart: iso(0) });
  return { ...w, snapshot, cash };
}
