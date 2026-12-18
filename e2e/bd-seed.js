import { DatabaseSync } from 'node:sqlite';
import { expect } from '@playwright/test';
import { api, company, seedApi } from './cls-page-helpers.js';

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
    const tk = (await seedApi(request, c, roles, user, 'get', '/workflow/tasks?mine=assigned')).rows.find((x) => x.instance.id === instanceId);
    await seedApi(request, c, roles, user, 'post', `/workflow/tasks/${tk.id}/act`, { action: 'approve', comment: 'checked it' });
  };
  const lead = (title, extra) => seedApi(request, c, 'BD', u.bd1, 'post', '/bd/leads', { title, source: 'TENDER_PORTAL', sourceRef: null, clientPartnerId: nhai, clientName: null, contactName: 'R. Deshmukh', phone: null, email: null, sector: 'BRIDGES', location: 'Nashik', region: 'WEST', estValue: 50_000_000, qualification: bant('YES', 'YES', 'YES', 'PARTIAL'), ...extra });
  // a lead qualified by the colleague and converted
  const won = await lead('Godavari bridge at Nashik', { submit: true });
  await decide('BD', u.bd2, (await seedApi(request, c, 'BD', u.bd1, 'get', `/bd/leads/${won.id}`)).workflowInstanceId);
  const conv = await seedApi(request, c, 'BD', u.bd1, 'post', `/bd/leads/${won.id}/convert`, {});
  const opp = conv.opportunity.id;
  await seedApi(request, c, 'BD', u.bd1, 'post', `/bd/opportunities/${opp}/submit`, {});
  await decide('BD', u.bd2, (await seedApi(request, c, 'BD', u.bd1, 'get', `/bd/opportunities/${opp}`)).workflowInstanceId);
  const o = await seedApi(request, c, 'BD', u.bd1, 'get', `/bd/opportunities/${opp}`);
  await seedApi(request, c, 'BD', u.bd1, 'post', `/bd/opportunities/${opp}/track`, { stage: 'PRE_BID', expectedTenderDate: dayIST(20), expectedAwardDate: dayIST(90), version: o.rowVersion });
  await seedApi(request, c, 'BD', u.bd1, 'post', '/bd/interactions', { entity: 'OPPORTUNITY', entityId: opp, type: 'MEETING', date: dayIST(-1), participants: ['R. Deshmukh'], notes: 'Site visit with the chief engineer; the bridge is funded.', emailRef: null, nextAction: 'Send the company credentials', nextActionDate: dayIST(3) });
  // a lead waiting for review, a draft lead
  const pending = await lead('Ring road flyover at Pune', { submit: true, estValue: 80_000_000, region: 'WEST', sector: 'ROADS' });
  const draft = await lead('Water treatment plant at Satara', { submit: false, clientPartnerId: null, clientName: 'Satara Municipal Council', sector: 'WATER', estValue: 0, qualification: bant('PARTIAL', '', '', '') });
  // opportunities: one identified (a draft), one qualified and sent for the go-ahead
  const ident = await seedApi(request, c, 'BD', u.bd1, 'post', '/bd/opportunities', { clientPartnerId: pwd, name: 'District hospital at Nagpur', sector: 'BUILDING', location: 'Nagpur', region: 'CENTRAL', estValue: 20_000_000, stage: 'IDENTIFIED', expectedTenderDate: null, expectedAwardDate: dayIST(120), submit: false });
  const sentOpp = await seedApi(request, c, 'BD', u.bd1, 'post', '/bd/opportunities', { clientPartnerId: nhai, name: 'Highway widening Solapur', sector: 'ROADS', location: 'Solapur', region: 'WEST', estValue: 40_000_000, stage: 'QUALIFIED', expectedTenderDate: dayIST(30), expectedAwardDate: dayIST(150), submit: true });
  return { c, u, nhai, pwd, leads: { won: won.id, pending: pending.id, draft: draft.id }, opps: { pre: opp, ident: ident.id, sent: sentOpp.id }, decide };
}

/** Synthetic tender data for the CLS checks of P271-P280 (part 08.02, 08.03), on top of `bdSeed`: a second estimation manager (the colleague who approves). Tenders: one registered from the
 * converted opportunity with an approved bid decision (Bid, the pre-bid in 5 days, the submission in 12); one registered with a draft decision of the estimation manager (scores 4, 4, 4, 4, 2);
 * one sent for registration; one draft. Credentials: a completion certificate in force linked to the first tender, an expired work order. Contacts on the first client. Returns the ids. */
export async function tdrSeed(request, code) {
  const g = await bdSeed(request, code);
  const { c, u } = g;
  u.est2 = `${code.toLowerCase()}-est2`;
  const db = new DatabaseSync('data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 8000;');
  db.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, u.est2, 'Ehsan Estimation', JSON.stringify(['EST']), `${u.est2}@example.com`);
  db.close();
  const base = { portal: 'CPPP', portalName: null, location: 'Nashik', region: 'WEST', bidType: 'ITEM_RATE', periodMonths: 24, publishDate: dayIST(-3) };
  const tender = (extra) => api(request, c, 'BD', u.bd1, 'post', '/bd/tenders', { ...base, ...extra });
  const register = async (id) => g.decide('EST', u.est2, (await api(request, c, 'BD', u.bd1, 'get', `/bd/tenders/${id}`)).workflowInstanceId);
  const scores = (a, b, cc, d, e) => Object.fromEntries([['STRATEGIC_FIT', a], ['MARGIN', b], ['RISK', cc], ['CAPACITY', d], ['COMPETITION', e]].map(([k, s]) => [k, { score: s, note: null }]));
  const bid = await tender({ clientPartnerId: g.nhai, opportunityId: g.opps.pre, referenceNo: `NHAI/${code}/PKG-1`, nameOfWork: 'Godavari bridge at Nashik, package 1', estCost: 500_000_000, emd: 10_000_000, tenderFee: 25_000, prebidDate: dayIST(5), submissionAt: `${dayIST(12)}T15:00`, openingAt: `${dayIST(12)}T16:00`, submit: true });
  await register(bid.id);
  const dec = await api(request, c, 'EST', u.est, 'post', '/bd/bid-decisions', { tenderId: bid.id, scores: scores(4, 4, 4, 4, 4), decision: 'BID', reasons: null, submit: true });
  const di = (await api(request, c, 'EST', u.est, 'get', `/bd/bid-decisions/${dec.id}`)).workflowInstanceId;
  await g.decide('EST', u.est2, di); await g.decide('DIR', u.dir, di);
  const open = await tender({ clientPartnerId: g.nhai, referenceNo: `NHAI/${code}/PKG-2`, nameOfWork: 'Highway widening Solapur, package 2', location: 'Solapur', estCost: 400_000_000, emd: 8_000_000, tenderFee: 20_000, prebidDate: dayIST(8), submissionAt: `${dayIST(20)}T15:00`, openingAt: `${dayIST(20)}T16:00`, submit: true });
  await register(open.id);
  const draftDec = await api(request, c, 'EST', u.est, 'post', '/bd/bid-decisions', { tenderId: open.id, scores: scores(4, 4, 4, 4, 2), decision: 'BID', reasons: null, submit: false });
  const sent = await tender({ clientPartnerId: g.pwd, referenceNo: `PWD/${code}/H-7`, nameOfWork: 'District hospital at Nagpur, civil works', location: 'Nagpur', region: 'CENTRAL', estCost: 200_000_000, emd: 4_000_000, tenderFee: 10_000, submissionAt: `${dayIST(30)}T15:00`, submit: true });
  const draft = await tender({ clientPartnerId: g.pwd, referenceNo: null, nameOfWork: 'Water treatment plant at Satara', location: 'Satara', estCost: 0, emd: 0, tenderFee: 0, submit: false });
  const cert = await api(request, c, 'EST', u.est, 'post', '/bd/credentials', { type: 'COMPLETION_CERTIFICATE', title: 'Bhima bridge completion certificate', clientName: 'National Highways Authority', sector: 'BRIDGES', value: 420_000_000, completionDate: '2024-03-31', validUntil: null, tags: ['bridge', 'NH'] });
  const old = await api(request, c, 'EST', u.est, 'post', '/bd/credentials', { type: 'WORK_ORDER', title: 'Pune ring road work order', clientName: 'State PWD Maharashtra', sector: 'ROADS', value: 150_000_000, completionDate: null, validUntil: dayIST(-10), tags: [] });
  await api(request, c, 'EST', u.est, 'post', `/bd/tenders/${bid.id}/credentials`, { credentialId: cert.id, purpose: 'Similar work' });
  const boss = await api(request, c, 'BD', u.bd1, 'post', `/bd/clients/${g.nhai}/contacts`, { name: 'R. Deshmukh', designation: 'Chief Engineer', email: null, mobile: '+91 98220 11111', influenceRole: 'DECISION_MAKER', influenceLevel: 5, stance: 'SUPPORTER', reportsToId: null });
  const eng = await api(request, c, 'BD', u.bd1, 'post', `/bd/clients/${g.nhai}/contacts`, { name: 'S. Kulkarni', designation: 'Executive Engineer', email: null, mobile: null, influenceRole: 'INFLUENCER', influenceLevel: 3, stance: 'NEUTRAL', reportsToId: boss.id });
  return { ...g, tenders: { bid: bid.id, open: open.id, sent: sent.id, draft: draft.id }, decisions: { approved: dec.id, draft: draftDec.id }, creds: { cert: cert.id, old: old.id }, contacts: { boss: boss.id, eng: eng.id } };
}

/** Synthetic award data for the CLS checks of P281-P290 (part 08.03, 09.01), on top of `tdrSeed`: the accounts manager and the CFO. The tender in Bid is made ready (capacity, eligibility) and: its EMD (bank guarantee) approved
 * by the estimation colleague, accounts and the CFO and its instrument recorded; its tender fee approved and paid online; the submission (checklist, the estimate by hand, a bid below it with the reason) approved by
 * the colleague and the director and recorded on the portal; three bidders at the opening (us L1); a negotiation round and a draft award (won). The registered tender with the draft decision has a draft EMD and a fee approved whose instrument is not recorded yet. Estimates: one of the
 * first tender with three items priced at a cost rate, one empty draft of the second. Returns the ids. */
export async function awdSeed(request, code) {
  const g = await tdrSeed(request, code);
  const { c, u } = g;
  const t = code.toLowerCase();
  Object.assign(u, { acc: `${t}-acc`, cfo: `${t}-cfo`, qs: `${t}-qs` });
  const db = new DatabaseSync('data/e2e.sqlite');
  db.exec('PRAGMA busy_timeout = 8000;');
  for (const [k, role, name] of [['acc', 'ACCMGR', 'Anil Accounts'], ['cfo', 'CFO', 'Farah Finance'], ['qs', 'QS', 'Qadir Surveyor']]) db.prepare('INSERT OR IGNORE INTO iam_users (company_id, username, display_name, roles_json, email) VALUES (?, ?, ?, ?, ?)').run(c, u[k], name, JSON.stringify([role]), `${u[k]}@example.com`);
  db.close();
  const E = (m, p, d) => api(request, c, 'EST', u.est, m, p, d);
  const id = g.tenders.bid;
  let tn = await E('get', `/bd/tenders/${id}`);
  await E('post', `/bd/tenders/${id}/track`, { bcTurnover: 4_000_000_000, bcCommitments: 1_000_000_000, version: tn.rowVersion });
  tn = await E('get', `/bd/tenders/${id}`);
  for (const e of tn.eligibility.rows.filter((r) => r.result !== 'PASS')) await E('patch', `/bd/eligibility/${e.id}`, e.auto ? { requirement: 100_000_000, our: 200_000_000, version: e.rowVersion } : { result: 'PASS', version: e.rowVersion });
  await E('post', `/bd/tenders/${id}/ready`, {});
  const chain = async (wi, steps) => { for (const [roles, user] of steps) await g.decide(roles, user, wi); };
  const emd = await E('post', '/bd/emd', { tenderId: id, kind: 'EMD', mode: 'BG', payee: 'NHAI, PIU Nashik', neededBy: dayIST(8), submit: true });
  await chain(emd.workflowInstanceId, [['EST', u.est2], ['ACCMGR', u.acc], ['CFO', u.cfo]]);
  await api(request, c, 'ACCMGR', u.acc, 'post', `/bd/emd/${emd.id}/issue`, { instrumentNo: 'BG/SBI/0091', bank: 'State Bank of India', issueDate: dayIST(0), validUntil: dayIST(200) });
  const fee = await E('post', '/bd/emd', { tenderId: id, kind: 'FEE', mode: 'ONLINE', submit: true });
  await chain(fee.workflowInstanceId, [['EST', u.est2], ['ACCMGR', u.acc], ['CFO', u.cfo]]);
  await api(request, c, 'ACCMGR', u.acc, 'post', `/bd/emd/${fee.id}/issue`, { instrumentNo: 'UTR778812345', bank: 'State Bank of India', issueDate: dayIST(0) });
  const openFee = await E('post', '/bd/emd', { tenderId: g.tenders.open, kind: 'FEE', mode: 'ONLINE', submit: true });
  await chain(openFee.workflowInstanceId, [['EST', u.est2], ['ACCMGR', u.acc], ['CFO', u.cfo]]);
  const draftEmd = await E('post', '/bd/emd', { tenderId: g.tenders.open, kind: 'EMD', mode: 'BG', payee: null, neededBy: null, submit: false });
  const sub = await E('post', '/bd/submissions', { tenderId: id });
  const s0 = await E('get', `/bd/tenders/${id}/submission`);
  await E('patch', `/bd/submissions/${sub.id}`, { items: s0.items.map((i) => ({ code: i.code, done: true, note: null })), version: s0.rowVersion });
  const s1 = await E('get', `/bd/tenders/${id}/submission`);
  await E('patch', `/bd/submissions/${sub.id}`, { estimate: 498_000_000, estimateRef: 'EST-MANUAL-1', bidAmount: 495_000_000, adjustmentReason: 'Steel prices eased since the estimate', version: s1.rowVersion });
  const expired = await api(request, c, 'EST', u.est, 'post', `/bd/tenders/${id}/credentials`, { credentialId: g.creds.old, purpose: 'Similar work' }, false);
  expect(expired.status()).toBe(422);
  expect((await expired.json()).error).toMatchObject({ code: 'BUSINESS_RULE', message: expect.stringContaining('expired on') });
  const sent = await E('post', `/bd/submissions/${sub.id}/submit`, {});
  await chain(sent.workflowInstanceId ?? (await E('get', `/bd/tenders/${id}/submission`)).workflowInstanceId, [['EST', u.est2], ['DIR', u.dir]]);
  await E('post', `/bd/submissions/${sub.id}/record`, { submittedAt: `${dayIST(-1)}T11:30`, portalRef: 'CPPP/ACK/55102' });
  await E('put', `/bd/tenders/${id}/results`, { openedOn: dayIST(0), bidders: [{ name: 'Us', isUs: true, qualified: true, quoted: 495_000_000, note: null }, { name: 'Ashoka Buildcon', isUs: false, qualified: true, quoted: 502_000_000, note: null }, { name: 'Dilip Buildcon', isUs: false, qualified: true, quoted: 515_000_000, note: null }] });
  await E('post', `/bd/tenders/${id}/negotiations`, { heldOn: dayIST(0), ourOffer: 493_000_000, clientCounter: 490_000_000, notes: 'The client asked for a rebate; offered 0.4%' });
  const award = await E('post', '/bd/awards', { tenderId: id, outcome: 'WON', loaNo: 'NHAI/LOA/118', loaDate: dayIST(0), awardedValue: 493_000_000, submit: false });
  // estimates (part 09.01)
  const e1 = await E('post', '/est/estimates', { tenderId: id, title: 'Godavari bridge, package 1', basisDate: dayIST(-5), region: 'MH', hoOverheadPct: '2', contingencyPct: '1', escalationPct: '1.5', gstPct: '18' });
  const ev = await E('get', `/est/estimates/${e1.id}`);
  const row = (s, sn, no, d, uom, q, cr, cost, mk) => ({ sectionCode: s, sectionName: sn, itemNo: no, description: d, uom, qty: q, clientRate: cr, workItemId: null, mode: 'RATE', analysisId: null, costRate: cost, markupPct: mk, notes: null, components: [] });
  await E('put', `/est/estimates/${e1.id}/items`, { items: [row('A', 'Earthwork', 'A.1', 'Excavation in foundations', 'CUM', '1200', '450', '380', '15'), row('B', 'Concrete', 'B.1', 'RCC M35 in piers', 'CUM', '850', '9800', '8200', '12'), row('B', 'Concrete', 'B.2', 'Reinforcement Fe 500D', 'MT', '140', '78000', '68000', '10')], version: ev.rowVersion });
  const e2 = await E('post', '/est/estimates', { tenderId: g.tenders.open, title: 'Highway widening Solapur, package 2', basisDate: dayIST(0), region: 'MH', hoOverheadPct: '0', contingencyPct: '0', escalationPct: '0', gstPct: '18' });
  return { ...g, emd: { bg: emd.id, fee: fee.id, openFee: openFee.id, draft: draftEmd.id }, submission: sub.id, award: award.id, estimates: { priced: e1.id, empty: e2.id } };
}
