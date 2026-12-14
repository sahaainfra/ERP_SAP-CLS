// Synthetic data for briefs P759–P761, the three pages opened from a link before anybody is signed in. Each builder goes through the
// real API, so the token, its hash and its audit are made the way production makes them; only the clock of a lapsed link is moved in
// the run's throw-away database.
// - P759 `/accept-invite` (part 02.03): the sign-in server (AUTH_MODE=iam, port 3101). The invitation is sent by the HR manager of the
//   size's company (`hr-d`, `hr-m`): HRMGR and SYSADM hold `iam.user.manage`; ITADM does not (it may only view and suspend).
// - P760 `/offer-response` (part 07.02) and P761 `/approve-link` (part 04.03): the development-header server (port 3100), each size in
//   its own company.
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { expect } from '@playwright/test';
import { api, company, people } from './cls-page-helpers.js';
import { hrCompany } from './hr-seed.js';
import { PASSWORD } from './iam-fixture-password.js';

export const IAM = 'http://localhost:3101';
export const DEV = 'http://localhost:3100';
const letter = (info) => ({ desktop: 'D', tablet: 'T', mobile: 'M' })[info.project.name] ?? 'X';
const suffix = (info) => (info.project.name === 'mobile' ? 'm' : 'd');
const dayIST = (n) => new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
const sha = (t) => createHash('sha256').update(String(t)).digest('hex');
const run = (file, statement, ...args) => { const d = new DatabaseSync(file); d.exec('PRAGMA busy_timeout = 8000;'); try { return d.prepare(statement).run(...args); } finally { d.close(); } };

// ---------------------------------------------------------------- P759: invitations (sign-in server)
const iamCall = (request, path, { token, data, method = 'POST' } = {}) => request.fetch(`${IAM}/api/v1${path}`, {
  method, data, headers: { 'x-token-delivery': 'body', 'content-type': 'application/json', 'idempotency-key': `p759-${Math.random().toString(36).slice(2, 12)}`, ...(token ? { authorization: `Bearer ${token}` } : {}) },
});
const tokens = new Map();
async function hrToken(request, info) {
  const username = `hr-${suffix(info)}`;
  if (tokens.has(username)) return tokens.get(username);
  let res;
  for (let i = 0; i < 15; i += 1) { // sign-in is limited per address; the specs before this one may have used it up
    res = await iamCall(request, '/iam/auth/login', { data: { username, password: PASSWORD, deviceId: `device-${username}-p759`, deviceName: 'E2E' } });
    if (res.status() !== 429) break;
    await new Promise((r) => { setTimeout(r, 5000); });
  }
  expect(res.status(), await res.text()).toBe(200);
  const token = (await res.json()).data.accessToken;
  tokens.set(username, token);
  return token;
}
/** A person invited by HR: returns the link's path (`/accept-invite?token=…`) and the username. `name` makes the username unique to the size and the run. */
export async function invitation(request, info, name) {
  const token = await hrToken(request, info);
  const username = `p759.${name}.${info.project.name}.${Date.now().toString(36)}`;
  const res = await iamCall(request, '/iam/users', { token, data: { username, displayName: 'Meera Kulkarni', email: `${username}@example.com`, invite: true } });
  expect(res.status(), await res.text()).toBeLessThan(300);
  const data = (await res.json()).data;
  const link = new URL(data.inviteResult.devLink);
  return { path: `${link.pathname}${link.search}`, username, id: data.id, token: link.searchParams.get('token') };
}
/** HR takes the invitation back before it is used (the person is to have no access after all). */
export async function revokeInvitation(request, info, id) {
  const res = await iamCall(request, `/iam/users/${id}/invitation`, { token: await hrToken(request, info), method: 'DELETE' });
  expect(res.status(), await res.text()).toBe(200);
}
/** The invitation's link lapses: its end is moved into the past, as seven days would. */
export const lapseInvitation = (username) => run('data/e2e-iam.sqlite', "UPDATE iam_invitations SET expires_at = '2020-01-01T00:00:00.000Z' WHERE user_id = (SELECT id FROM iam_users WHERE username = ?)", username);

// ---------------------------------------------------------------- P760: offers (development-header server)
/** A company whose HR can make offers: a headcount plan and an approved requisition with room for every offer the size needs. */
export async function offerCompany(request, info, code = `OF${letter(info)}`) {
  const h = await hrCompany(request, `${code}${Date.now().toString(36).slice(-4).toUpperCase()}`);
  const { c, u } = h;
  await api(request, c, 'HRMGR', u.hr, 'put', '/hr/plans', { departmentId: h.dept.eng, designationId: h.desig, approvedPositions: 40, validFrom: '2026-04-01', reason: 'Approved headcount of the year' });
  const r = await api(request, c, 'CM', u.cm, 'post', '/hr/requisitions', { departmentId: h.dept.eng, designationId: h.desig, positions: 30, reason: 'NEW', employmentType: 'PERMANENT', locationType: 'HO', ctcMin: '600000', ctcMax: '900000', requiredBy: dayIST(30), justification: 'A new package of work needs more site engineers', submit: true });
  const req = await api(request, c, 'CM', u.cm, 'get', `/hr/requisitions/${r.id}`);
  await h.act('PM', u.pm, req.instanceId);
  await h.act('HRMGR', u.hr2, req.instanceId);
  return { ...h, req: r.id, n: 0 };
}
/** A candidate selected after an interview, offered, approved by the second HR manager and sent: returns the link's path and the ids. */
export async function offer(request, h, { name = 'Ramesh Patil', ctc = '800000' } = {}) {
  const { c, u } = h;
  h.n += 1;
  const x = await api(request, c, 'HRMGR', u.hr, 'post', '/hr/candidates', { fullName: name, mobile: `98765${String(20000 + h.n).slice(-5)}`, source: 'REFERRAL', requisitionId: h.req, expectedCtc: '850000', currentCtc: '700000', noticeDays: 30 });
  for (const stage of ['SCREENED', 'INTERVIEW', 'SELECTED']) {
    if (stage === 'SELECTED') {
      const iv = await api(request, c, 'HRMGR', u.hr, 'post', `/hr/candidates/${x.id}/interviews`, { scheduledAt: `${dayIST(2)}T10:30`, panel: [u.cm] });
      await api(request, c, 'CM', u.cm, 'post', `/hr/interviews/${iv.id}/feedback`, { scores: { technical: 4, communication: 4 }, recommendation: 'PASS' });
    }
    const cur = await api(request, c, 'HRMGR', u.hr, 'get', `/hr/candidates/${x.id}`);
    await api(request, c, 'HRMGR', u.hr, 'post', `/hr/candidates/${x.id}/stage`, { stage, version: cur.rowVersion });
  }
  const o = await api(request, c, 'HRMGR', u.hr, 'post', '/hr/offers', { candidateId: x.id, designationId: h.desig, ctcAnnual: ctc, dojProposed: dayIST(20), submit: true });
  const full = await api(request, c, 'HRMGR', u.hr, 'get', `/hr/offers/${o.id}`);
  await h.act('HRMGR', u.hr2, full.instanceId);
  const sent = await api(request, c, 'HRMGR', u.hr, 'post', `/hr/offers/${o.id}/send`, {});
  const link = new URL(sent.link);
  return { path: `${link.pathname}${link.search}`, token: link.searchParams.get('token'), offer: o.id, candidate: x.id };
}
/** The offer was open until yesterday. */
export const lapseOffer = (id) => run('data/e2e.sqlite', 'UPDATE hr_offers SET valid_until = ? WHERE id = ?', dayIST(-1), id);

// ---------------------------------------------------------------- P761: secure approval links (development-header server)
/** A company with a maker (PD), the approver of the first step (PM), the finance step (ACCMGR) and an unrelated requester (another PD). */
export async function linkCompany(request, info, code = `AL${letter(info)}`) {
  const c = await company(request, `${code}${Date.now().toString(36).slice(-4).toUpperCase()}`);
  const t = code.toLowerCase();
  const u = { maker: `${t}-maker`, approver: `${t}-approver`, finance: `${t}-finance`, other: `${t}-other` };
  people(c, [[u.maker, ['PD'], 'Prakash Desai'], [u.approver, ['PM'], 'Pavan Manager'], [u.finance, ['ACCMGR'], 'Farida Accounts'], [u.other, ['PD'], 'Omkar Patil']]);
  return { c, u };
}
/** A document raised by the maker and waiting for the approver, and a link the approver made for their own task. */
export async function approvalLink(request, h, title, amount) {
  const { c, u } = h;
  const d = await api(request, c, 'PD', u.maker, 'post', '/eng/sample-docs', { title, amount });
  const wf = (await api(request, c, 'PD', u.maker, 'post', `/eng/sample-docs/${d.id}/submit`, {})).workflow;
  const task = (await api(request, c, 'PM', u.approver, 'get', '/workflow/tasks?mine=assigned')).rows.find((x) => x.instance.id === wf.id);
  const link = await api(request, c, 'PM', u.approver, 'post', `/workflow/tasks/${task.id}/links`, {});
  return { path: link.url, token: link.token, instance: wf.id, task: task.id, reauthRequired: link.reauthRequired };
}
/** The link's minutes have run out. */
export const lapseLink = (token) => run('data/e2e.sqlite', "UPDATE wf_link_tokens SET expires_at = '2020-01-01T00:00:00.000Z' WHERE id = (SELECT MAX(id) FROM wf_link_tokens WHERE status = 'ISSUED' AND token_hash = ?)", sha(token));
/** The development identity the browser sends (port 3100): who is "signed in" when a link above the threshold is confirmed. */
export const identify = (context, h, who, roles) => context.addInitScript((v) => localStorage.setItem('erp.dev.identity', JSON.stringify(v)), { user: who, roles, company: String(h.c) });
