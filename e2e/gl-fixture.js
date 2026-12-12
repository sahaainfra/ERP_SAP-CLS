import { api, company, world } from './hse-helpers.js';

// The synthetic general ledger of P641–P645: a company with the 2026-27 financial year and one project (Tower A), and in it two posted journals
// (₹25,000.75 generator hire on 15 June and ₹12,000 site security on 10 July, overheads on the project against the bank), one draft (₹5,000 on
// 1 August, not posted) and one active monthly recurring template (₹18,000 site office rent). Everything is made through the API as the people who
// may make it: the finance maker (FINEX) prepares and sends, the accounts manager approves (the maker never approves).
export const GL_ROLES = [['fin', 'FINEX'], ['acc', 'ACCMGR'], ['cfo', 'CFO'], ['aud', 'AUD'], ['dir', 'DIR'], ['qs', 'QS']];

async function approveAll(request, c, s) {
  for (let round = 0; round < 3; round += 1) {
    const tasks = (await api(request, c, 'ACCMGR', s.u('acc'), 'get', '/workflow/tasks?mine=assigned')).rows ?? [];
    for (const t of tasks) await api(request, c, 'ACCMGR', s.u('acc'), 'post', `/workflow/tasks/${t.id}/act`, { action: 'approve', comment: 'Fixture approval' });
    if (!tasks.length) return;
  }
}

/** @returns {Promise<{ tag: string, c: number, s: any, overheads: number, bank: number, j1: any, j2: any, j3: any, rc: any }>} */
export async function glWorld(request, tag) {
  const c = await company(request, tag.toUpperCase());
  const s = world(c, tag, GL_ROLES);
  const as = (method, path, body) => api(request, c, 'FINEX', s.u('fin'), method, path, body);
  const opt = await as('get', '/fin/journals/options');
  const acct = (code) => opt.accounts.find((a) => a.code === code).id;
  const overheads = acct('560004'); const bank = acct('150002');
  const jn = (date, narration, amount) => ({ voucherType: 'JV', voucherDate: date, narration, lines: [{ accountId: overheads, debit: amount, projectId: s.A }, { accountId: bank, credit: amount }] });
  const j1 = await as('post', '/fin/journals', jn('2026-06-15', 'Generator hire for June', 25000.75)); await as('post', `/fin/journals/${j1.id}/submit`);
  const j2 = await as('post', '/fin/journals', jn('2026-07-10', 'Site security for July', 12000)); await as('post', `/fin/journals/${j2.id}/submit`);
  await approveAll(request, c, s);
  const j3 = await as('post', '/fin/journals', jn('2026-08-01', 'Hoarding repairs (draft)', 5000));
  const rc = await as('post', '/fin/recurring-journals', { name: 'Site office rent', voucherType: 'JV', frequency: 'MONTHLY', nextRunOn: '2027-01-05', narration: 'Rent of the site office', lines: [{ accountId: overheads, debit: 18000, projectId: s.A }, { accountId: bank, credit: 18000 }] });
  return { tag, c, s, overheads, bank, j1, j2, j3, rc };
}
