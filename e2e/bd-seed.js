import { DatabaseSync } from 'node:sqlite';
import { api, company } from './cls-page-helpers.js';

const dayIST = (n = 0) => new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
const bant = (b, a, n, t) => ({ budget: { rating: b || null, note: null }, authority: { rating: a || null, note: null }, need: { rating: n || null, note: null }, timeline: { rating: t || null, note: null } });

/** Synthetic business development data for the CLS checks of P263-P270 (part 08.01): two executives (maker and checker), the director, the estimation and the commercial managers; two clients
 * (one active, one a prospect). Leads: one qualified and converted to an opportunity, one waiting for the colleague's review, one draft. Opportunities: the converted one with the go-ahead, in
 * Pre-bid with an expected award date and a follow-up; one identified (a draft); one qualified and sent for the go-ahead. Returns the ids. */
export async function bdSeed(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase();
  const u = Object.fromEntries(['bd1', 'bd2', 'dir', 'est', 'com'].map((k) => [k, `${t}-${k}`]));
  const db = new DatabaseSync('data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 8000;');
  for (const [k, role, name] of [['bd1', 'BD', 'Bina Business'], ['bd2', 'BD', 'Balu Business'], ['dir', 'DIR', 'Dina Director'], ['est', 'EST', 'Esha Estimation'], ['com', 'COMMGR', 'Kavita Commercial']]) db.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, u[k], name, JSON.stringify([role]), `${u[k]}@example.com`);
  const partner = (pc, name, status) => { const id = Number(db.prepare("INSERT INTO mdm_partners (company_id, code, legal_name, name_key, constitution, partner_status, steward_role, created_by, source_type) VALUES (?, ?, ?, ?, 'PRIVATE_LIMITED', ?, 'COMMGR', 'e2e', 'e2e')").run(c, pc, name, name.toLowerCase(), status).lastInsertRowid); db.prepare("INSERT INTO mdm_partner_roles (company_id, partner_id, partner_role) VALUES (?, ?, 'CLIENT')").run(c, id); return id; };
  const nhai = partner(`${code}C1`, 'National Highways Authority', 'ACTIVE'); const pwd = partner(`${code}C2`, 'State PWD Maharashtra', 'PROSPECT');
  db.close();
  const decide = async (roles, user, instanceId) => {
    const tk = (await api(request, c, roles, user, 'get', '/workflow/tasks?mine=assigned')).rows.find((x) => x.instance.id === instanceId);
    await api(request, c, roles, user, 'post', `/workflow/tasks/${tk.id}/act`, { action: 'approve', comment: 'checked it' });
  };
  const lead = (title, extra) => api(request, c, 'BD', u.bd1, 'post', '/bd/leads', { title, source: 'TENDER_PORTAL', sourceRef: null, clientPartnerId: nhai, clientName: null, contactName: 'R. Deshmukh', phone: null, email: null, sector: 'BRIDGES', location: 'Nashik', region: 'WEST', estValue: 50_000_000, qualification: bant('YES', 'YES', 'YES', 'PARTIAL'), ...extra });
  // a lead qualified by the colleague and converted
  const won = await lead('Godavari bridge at Nashik', { submit: true });
  await decide('BD', u.bd2, (await api(request, c, 'BD', u.bd1, 'get', `/bd/leads/${won.id}`)).workflowInstanceId);
  const conv = await api(request, c, 'BD', u.bd1, 'post', `/bd/leads/${won.id}/convert`, {});
  const opp = conv.opportunity.id;
  await api(request, c, 'BD', u.bd1, 'post', `/bd/opportunities/${opp}/submit`, {});
  await decide('BD', u.bd2, (await api(request, c, 'BD', u.bd1, 'get', `/bd/opportunities/${opp}`)).workflowInstanceId);
  const o = await api(request, c, 'BD', u.bd1, 'get', `/bd/opportunities/${opp}`);
  await api(request, c, 'BD', u.bd1, 'post', `/bd/opportunities/${opp}/track`, { stage: 'PRE_BID', expectedTenderDate: dayIST(20), expectedAwardDate: dayIST(90), version: o.rowVersion });
  await api(request, c, 'BD', u.bd1, 'post', '/bd/interactions', { entity: 'OPPORTUNITY', entityId: opp, type: 'MEETING', date: dayIST(-1), participants: ['R. Deshmukh'], notes: 'Site visit with the chief engineer; the bridge is funded.', emailRef: null, nextAction: 'Send the company credentials', nextActionDate: dayIST(3) });
  // a lead waiting for review, a draft lead
  const pending = await lead('Ring road flyover at Pune', { submit: true, estValue: 80_000_000, region: 'WEST', sector: 'ROADS' });
  const draft = await lead('Water treatment plant at Satara', { submit: false, clientPartnerId: null, clientName: 'Satara Municipal Council', sector: 'WATER', estValue: 0, qualification: bant('PARTIAL', '', '', '') });
  // opportunities: one identified (a draft), one qualified and sent for the go-ahead
  const ident = await api(request, c, 'BD', u.bd1, 'post', '/bd/opportunities', { clientPartnerId: pwd, name: 'District hospital at Nagpur', sector: 'BUILDING', location: 'Nagpur', region: 'CENTRAL', estValue: 20_000_000, stage: 'IDENTIFIED', expectedTenderDate: null, expectedAwardDate: dayIST(120), submit: false });
  const sentOpp = await api(request, c, 'BD', u.bd1, 'post', '/bd/opportunities', { clientPartnerId: nhai, name: 'Highway widening Solapur', sector: 'ROADS', location: 'Solapur', region: 'WEST', estValue: 40_000_000, stage: 'QUALIFIED', expectedTenderDate: dayIST(30), expectedAwardDate: dayIST(150), submit: true });
  return { c, u, nhai, pwd, leads: { won: won.id, pending: pending.id, draft: draft.id }, opps: { pre: opp, ident: ident.id, sent: sentOpp.id }, decide };
}
