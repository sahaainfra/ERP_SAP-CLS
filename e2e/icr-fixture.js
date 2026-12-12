// Part 23.15 (briefs P681–P682): the synthetic world of the inter-company reconciliation and the consolidated statements.
import { expect } from '@playwright/test';
import { api, company, db, fill, iso, world } from './hse-helpers.js';
import { lastMonth } from './fa-fixture.js';

// The synthetic world of P681–P682: a group of two companies, each with the 2026-27 financial year:
//  - the parent (Tower A) with its books: ₹1 crore of capital in April, and last month ₹50 lakh billed and ₹20 lakh of cost on Tower A;
//  - the subsidiary (with its own accounts manager and a cost centre), kept by the parent's CFO as a 100 % subsidiary;
//  - three charges of the parent to it, dated today: ₹1,25,000 posted (approved by a second accounts manager and accepted by the subsidiary), ₹80,000
//    waiting for the subsidiary, ₹45,000 a draft;
//  - one line on the parent's inter-company receivable that came from no transaction (₹10,000 today, against the bank).
// So last month's consolidation matches and can be finalised; this month's has the waiting charge and the one-sided line, so it cannot.
// Everything the people do goes through the API as the people who may do it; the journals, the users and the cost centre are rows put in the database.
export const ICR_ROLES = [['acc', 'ACCMGR'], ['acc2', 'ACCMGR'], ['cfo', 'CFO'], ['dir', 'DIR'], ['aud', 'AUD'], ['fin', 'FINEX'], ['se', 'SE']];
const KEY = { ACCMGR: 'acc', CFO: 'cfo', DIR: 'dir', AUD: 'aud', FINEX: 'fin', SE: 'se' };
export const userOf = (w, role) => w.s.u(KEY[role]);

/** @returns {Promise<any>} */
export async function icrWorld(request, tag) {
  const c = await company(request, tag.toUpperCase());
  const s = world(c, tag, ICR_ROLES); const T = s.T;
  const as = (role, method, path, body, user) => api(request, c, role, user ?? s.u(KEY[role]), method, path, body);
  await as('FINEX', 'get', '/fin/journals/options');
  const last = lastMonth();
  let n = 0;
  const journals = (co, rows) => {
    const d = db();
    try {
      const acct = (code) => d.prepare('SELECT id FROM fin_accounts WHERE company_id = ? AND code = ?').get(co, code).id;
      for (const [date, lines] of rows) {
        n += 1;
        const j = fill(d, 'fin_journals', { company_id: co, doc_no: `JV/${T}/${n}`, voucher_no: `JV/${T}/${n}`, voucher_type: 'JV', voucher_date: date, kind: 'MANUAL', narration: 'e2e', total_paise: lines.reduce((a, l) => a + l[1], 0), status: 'APPROVED' });
        lines.forEach(([code, dr, cr, project], k) => fill(d, 'fin_journal_lines', { company_id: co, journal_id: j, line_no: k + 1, account_id: acct(code), debit_paise: dr, credit_paise: cr, project_id: project ?? null }));
      }
    } finally { d.close(); }
  };
  journals(c, [
    ['2026-04-15', [['150002', 1_000_000_000, 0], ['310001', 0, 1_000_000_000]]],
    [`${last}-12`, [['140001', 500_000_000, 0, s.A], ['410001', 0, 500_000_000, s.A]]],
    [`${last}-20`, [['510001', 200_000_000, 0, s.A], ['150002', 0, 200_000_000, s.A]]],
  ]);
  // the subsidiary and the relationship
  const sub = await company(request, `${T}S`); const sacc = `${tag}-sacc`;
  const ds = db(); let cc;
  try {
    ds.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(sub, sacc, sacc, JSON.stringify(['ACCMGR']), `${sacc}@example.com`);
    cc = fill(ds, 'org_cost_centres', { company_id: sub, code: `${T}CC`, name: 'Head office', type: 'COST', status: 'ACTIVE' });
  } finally { ds.close(); }
  await api(request, sub, 'FINEX', `${tag}-sfin`, 'get', '/fin/journals/options');
  await as('CFO', 'post', '/fin/ic-relationships', { counterpartCompanyId: sub, type: 'SUBSIDIARY', holdingPct: 100 });
  // three charges of the parent, dated today
  const task = async (role, docType, user) => { const tasks = await as(role, 'get', '/workflow/tasks?mine=assigned', undefined, user); const x = tasks.rows.find((r) => r.instance?.docType === docType); expect(x, `${role} ${docType}`).toBeTruthy(); return x; };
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
  // a one-sided line on the parent's inter-company receivable
  journals(c, [[iso(0), [['160090', 1_000_000, 0], ['150002', 0, 1_000_000]]]]);
  return { tag, c, s, sub, sacc, cc, last, posted, waiting, draft };
}
