// Part 23.15 and 06.05 (briefs P683–P684): the synthetic world of the JV partner statement and the item category mapping.
import { api, company, db, fill, world } from './hse-helpers.js';
import { lastMonth } from './fa-fixture.js';

// The synthetic world of P683–P684, one company with the 2026-27 financial year:
//  - Tower A, run as a joint venture: last month ₹50 lakh billed and ₹20 lakh of cost on it, and a partner, Larsen Infra, with 26 % (kept by the accounts
//    manager), so the company's own share is 74 %;
//  - Tower B, with nothing posted and no partner;
//  - the item categories of a new company, every one mapped, and three more: Paint under Civil (no mapping of its own, so it uses Civil's), Hired transport
//    (no mapping at all, so the mapping is incomplete), and Tools with a change of its mapping waiting for the CFO.
// The journals, the users, the second project and the categories are rows put in the database; the partner and the waiting change go through the API.
export const JVM_ROLES = [['acc', 'ACCMGR'], ['cfo', 'CFO'], ['dir', 'DIR'], ['aud', 'AUD'], ['fin', 'FINEX'], ['pm', 'PM'], ['se', 'SE']];
const KEY = { ACCMGR: 'acc', CFO: 'cfo', DIR: 'dir', AUD: 'aud', FINEX: 'fin', PM: 'pm', SE: 'se' };
export const userOf = (w, role) => w.s.u(KEY[role]);

/** @returns {Promise<any>} */
export async function jvmWorld(request, tag) {
  const c = await company(request, tag.toUpperCase());
  const s = world(c, tag, JVM_ROLES); const T = s.T;
  const as = (role, method, path, body) => api(request, c, role, s.u(KEY[role]), method, path, body);
  await as('FINEX', 'get', '/fin/journals/options');
  const last = lastMonth();
  const d = db(); let B; let paint; let transport;
  try {
    B = Number(d.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, 'Tower B', 'BUILDING', 'ACTIVE')").run(c, `${T}-B`).lastInsertRowid);
    const acct = (code) => d.prepare('SELECT id FROM fin_accounts WHERE company_id = ? AND code = ?').get(c, code).id;
    [[`${last}-12`, [['140001', 500_000_000, 0], ['410001', 0, 500_000_000]]], [`${last}-20`, [['510001', 200_000_000, 0], ['150002', 0, 200_000_000]]]].forEach(([date, lines], n) => {
      const j = fill(d, 'fin_journals', { company_id: c, doc_no: `JV/${T}/${n + 1}`, voucher_no: `JV/${T}/${n + 1}`, voucher_type: 'JV', voucher_date: date, kind: 'MANUAL', narration: 'e2e', total_paise: lines.reduce((a, l) => a + l[1], 0), status: 'APPROVED' });
      lines.forEach(([code, dr, cr], k) => fill(d, 'fin_journal_lines', { company_id: c, journal_id: j, line_no: k + 1, account_id: acct(code), debit_paise: dr, credit_paise: cr, project_id: s.A }));
    });
    const civil = d.prepare("SELECT id FROM mdm_item_categories WHERE company_id = ? AND code = 'CIVIL'").get(c).id;
    paint = fill(d, 'mdm_item_categories', { company_id: c, parent_id: civil, code: 'PAINT', name: 'Paint', code_prefix: 'PNT', steward_role: 'PROCMGR', category_status: 'ACTIVE' });
    transport = fill(d, 'mdm_item_categories', { company_id: c, parent_id: null, code: 'TRANSPORT', name: 'Hired transport', code_prefix: 'TRN', steward_role: 'PROCMGR', category_status: 'ACTIVE' });
  } finally { d.close(); }
  await as('ACCMGR', 'post', '/fin/jv-shares', { projectId: s.A, partnerName: 'Larsen Infra', sharePct: 26, role: 'MEMBER' });
  // the waiting change of Tools: its consumption account stays 560004, its cost code changes
  const m = await as('ACCMGR', 'get', '/fin/category-mappings');
  const tools = m.rows.find((r) => r.code === 'TOOLS');
  const other = (await as('ACCMGR', 'get', '/fin/cost-heads')).codes.find((x) => x.code === 'MAT-OTH');
  const waiting = await as('ACCMGR', 'post', '/fin/category-mappings', { rows: [{ categoryId: tools.categoryId, inventoryAccountId: null, expenseAccountId: tools.mapping.expense.id, costCodeId: other.id }], reason: 'Small tools booked with other materials' });
  return { tag, c, s, A: s.A, B, last, paint, transport, tools: tools.categoryId, waiting, civil: m.rows.find((r) => r.code === 'CIVIL') };
}
