// Parts 23.14–23.15 (briefs P676–P680): the synthetic world of the period close, statements, finance dashboard, year end and inter-company pages.
import { expect } from '@playwright/test';
import { H, api, company, db, fill, iso, world } from './hse-helpers.js';
import { lastMonth } from './fa-fixture.js';

// The synthetic world of P676–P680: a group of two companies, each with the 2026-27 financial year:
//  - the parent (Tower A) with its books: 2025-26 (capital ₹1 crore, ₹40 lakh billed and collected and ₹25 lakh of cost on Tower A, paid) and 2026-27 (more capital, and
//    in each of the last two months the billing and the cost of Tower A); the financial year 2025-26 with each module of its twelve months closed by the
//    CFO in the period control of 01.03, its balances not yet carried forward;
//  - the close of the month before last: its checklist done with the evidence, the other modules locked, sent by the accounts manager and approved by
//    the CFO (every module closed); a reopen of it asked for by the accounts manager, waiting for the CFO;
//  - the close of last month started by the accounts manager: the depreciation done, the bank reconciliation done by the accounts executive, the payroll
//    started; the rest open;
//  - a finance maker who holds the accounts manager's and the accounts executive's roles, for the closing entries of the year;
//  - the subsidiary (with its own accounts manager and a cost centre), kept by the parent's CFO as a 100 % subsidiary, and three charges of the parent to
//    it: one posted (approved by a second accounts manager and accepted by the subsidiary), one waiting for the subsidiary, one a draft.
// The months are counted back from today; like the other finance worlds, they are taken to fall in 2026-27. Everything the people do goes through the API
// as the people who may do it; the journals of the books, the users and the cost centre are rows put in the database.
export const CL_ROLES = [['acc', 'ACCMGR'], ['acc2', 'ACCMGR'], ['cfo', 'CFO'], ['dir', 'DIR'], ['aud', 'AUD'], ['fin', 'FINEX'], ['se', 'SE']];
const KEY = { ACCMGR: 'acc', CFO: 'cfo', DIR: 'dir', AUD: 'aud', FINEX: 'fin', SE: 'se' };
export const userOf = (w, role) => w.s.u(KEY[role]);
/** The month `n` months before this one in India. */
export const monthsAgo = (n) => { const d = new Date(`${iso(0).slice(0, 7)}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - n); return d.toISOString().slice(0, 7); };
const done = (note) => ({ note });
const ORDER = ['STORES', 'PAYROLL', 'DEPRECIATION', 'REVREC', 'ACCRUALS', 'BANK_RECON', 'GST_RECON', 'SUBLEDGER', 'MODULE_LOCKS', 'TB_REVIEW'];

/** @returns {Promise<any>} */
export async function clWorld(request, tag) {
  const c = await company(request, tag.toUpperCase());
  const s = world(c, tag, CL_ROLES); const T = s.T;
  const as = (role, method, path, body, user) => api(request, c, role, user ?? s.u(KEY[role]), method, path, body);
  const sys = (method, path, body, co = c) => api(request, co, 'SYSADM', 'e2e-setup', method, path, body);
  await as('FINEX', 'get', '/fin/journals/options');
  const last = lastMonth(); const before = monthsAgo(2);
  // the year before, with its books, every module of its months closed
  const fy0 = await sys('post', '/core/financial-years', { startDate: '2025-04-01' });
  const d = db();
  try {
    // the finance maker of the year end: no default role both edits the periods and makes journals (see the README of P676–P680)
    d.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, `${tag}-maker`, `${tag}-maker`, JSON.stringify(['ACCMGR', 'FINEX']), `${tag}-maker@example.com`);
    const acct = (code) => d.prepare('SELECT id FROM fin_accounts WHERE company_id = ? AND code = ?').get(c, code).id;
    let n = 0;
    const jv = (date, lines) => { n += 1; const j = fill(d, 'fin_journals', { company_id: c, doc_no: `JV/${T}/${n}`, voucher_no: `JV/${T}/${n}`, voucher_type: 'JV', voucher_date: date, kind: 'MANUAL', narration: 'e2e', total_paise: lines.reduce((a, l) => a + l[1], 0), status: 'APPROVED' }); lines.forEach(([code, dr, cr, project], k) => fill(d, 'fin_journal_lines', { company_id: c, journal_id: j, line_no: k + 1, account_id: acct(code), debit_paise: dr, credit_paise: cr, project_id: project ?? null })); };
    jv('2025-06-10', [['150002', 1_000_000_000, 0], ['310001', 0, 1_000_000_000]]);
    jv('2025-09-15', [['140001', 400_000_000, 0, s.A], ['410001', 0, 400_000_000, s.A]]);
    jv('2025-11-20', [['510001', 250_000_000, 0, s.A], ['220001', 0, 250_000_000, s.A]]);
    // the year's bill collected and its supplier paid, so no balance that needs a project is carried forward (the carry forward keeps no project: README)
    jv('2026-01-20', [['150002', 400_000_000, 0], ['140001', 0, 400_000_000, s.A]]);
    jv('2026-02-10', [['220001', 250_000_000, 0, s.A], ['150002', 0, 250_000_000]]);
    jv('2026-04-15', [['150002', 500_000_000, 0], ['310001', 0, 500_000_000]]);
    for (const [m, billed, cost] of [[before, 500_000_000, 200_000_000], [last, 300_000_000, 120_000_000]]) {
      jv(`${m}-12`, [['140001', billed, 0, s.A], ['410001', 0, billed, s.A]]);
      jv(`${m}-20`, [['510001', cost, 0, s.A], ['150002', 0, cost, s.A]]);
    }
  } finally { d.close(); }
  for (const p of (await as('CFO', 'get', `/core/financial-years/${fy0.id}`)).periods) {
    let version = p.version;
    for (const module of ['finance', 'payroll', 'procurement', 'inventory', 'plant', 'projects']) version = (await as('CFO', 'post', `/core/periods/${p.id}/status`, { module, status: 'Closed', reason: 'Closed before the close checklist (e2e)', version })).version;
  }
  // the month before last: closed through its checklist, then a reopen asked for
  const task = async (role, docType, user) => { const tasks = await as(role, 'get', '/workflow/tasks?mine=assigned', undefined, user); const x = tasks.rows.find((r) => r.instance?.docType === docType); expect(x, `${role} ${docType}`).toBeTruthy(); return x; };
  let closed = await as('ACCMGR', 'post', '/fin/periods', { period: before });
  await as('ACCMGR', 'post', `/fin/periods/${closed.id}/locks`, { modules: ['inventory', 'payroll', 'procurement', 'plant', 'projects'] });
  for (const code of ORDER) {
    const t = closed.tasks.find((x) => x.code === code);
    closed = await as('ACCMGR', 'post', `/fin/periods/${closed.id}/tasks/${t.id}/complete`, done(`Reviewed for ${before}: ${code.toLowerCase().replace('_', ' ')} in order`));
  }
  await as('ACCMGR', 'post', `/fin/periods/${closed.id}/submit`, {});
  await as('CFO', 'post', `/workflow/tasks/${(await task('CFO', 'FIN_PERIOD_CLOSE')).id}/act`, { action: 'approve', comment: 'Fixture approval' });
  closed = await as('ACCMGR', 'get', `/fin/periods/${closed.id}`);
  expect(closed.closeState).toBe('CLOSED');
  const reopen = await as('ACCMGR', 'post', `/fin/periods/${closed.id}/reopen`, { reason: `A supplier credit note of ${before} arrived late`, modules: ['finance'] });
  // last month: started, two tasks done, the payroll started
  let open = await as('ACCMGR', 'post', '/fin/periods', { period: last });
  const tid = (code) => open.tasks.find((x) => x.code === code).id;
  open = await as('ACCMGR', 'post', `/fin/periods/${open.id}/tasks/${tid('DEPRECIATION')}/complete`, done('No asset in use this month'));
  open = await as('FINEX', 'post', `/fin/periods/${open.id}/tasks/${tid('BANK_RECON')}/complete`, done(`Bank statement of ${last} agreed`));
  open = await as('ACCMGR', 'patch', `/fin/periods/${open.id}/tasks/${tid('PAYROLL')}`, { started: true });
  // the subsidiary and three charges to it
  const sub = await company(request, `${T}S`); const sacc = `${tag}-sacc`;
  const ds = db(); let cc;
  try {
    ds.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(sub, sacc, sacc, JSON.stringify(['ACCMGR']), `${sacc}@example.com`);
    cc = fill(ds, 'org_cost_centres', { company_id: sub, code: `${T}CC`, name: 'Head office', type: 'COST', status: 'ACTIVE' });
  } finally { ds.close(); }
  await api(request, sub, 'FINEX', `${tag}-sfin`, 'get', '/fin/journals/options');
  await as('CFO', 'post', '/fin/ic-relationships', { counterpartCompanyId: sub, type: 'SUBSIDIARY', holdingPct: 100 });
  const options = await as('ACCMGR', 'get', '/fin/journals/options');
  const income = options.accounts.find((a) => a.code === '420001').id;
  const charge = async (amount, description, upTo) => {
    const x = await as('ACCMGR', 'post', '/fin/ic-transactions', { counterpartCompanyId: sub, type: 'CHARGE', date: iso(0), amount, accountId: income, description });
    if (upTo === 'DRAFT') return x;
    await as('ACCMGR', 'post', `/fin/ic-transactions/${x.id}/submit`, {});
    await as('ACCMGR', 'post', `/workflow/tasks/${(await task('ACCMGR', 'FIN_IC_TRANSACTION', s.u('acc2'))).id}/act`, { action: 'approve', comment: 'Fixture approval' }, s.u('acc2'));
    if (upTo === 'AWAITING_COUNTERPART') return as('ACCMGR', 'get', `/fin/ic-transactions/${x.id}`);
    const so = await api(request, sub, 'ACCMGR', sacc, 'get', '/fin/journals/options');
    await api(request, sub, 'ACCMGR', sacc, 'post', `/fin/ic-transactions/${x.id}/accept`, { accountId: so.accounts.find((a) => a.code === '560005').id, dimensions: { costCentreId: cc } });
    return as('ACCMGR', 'get', `/fin/ic-transactions/${x.id}`);
  };
  const posted = await charge(125000, `Head office services for ${last}`, 'POSTED');
  const waiting = await charge(80000, 'Site supervision by the group engineers', 'AWAITING_COUNTERPART');
  const draft = await charge(45000, 'Shared accounting software licence', 'DRAFT');
  expect([posted.state, waiting.state, draft.state]).toEqual(['POSTED', 'AWAITING_COUNTERPART', 'DRAFT']);
  return { tag, c, s, sub, sacc, cc, maker: `${tag}-maker`, last, before, fy0, closed, reopen, open, posted, waiting, draft };
}

/** The headers of a person of the world, for a check through the API. */
export const headersOf = (w, role, co = w.c, user = userOf(w, role)) => H(role, co, user);
