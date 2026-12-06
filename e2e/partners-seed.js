import { gstinCheckChar } from '../src/server/platform/mdm/index.js';
import { api, company, people } from './cls-page-helpers.js';

// Synthetic business partners for the CLS checks of P169 (Business Partners) and P170 (Partner 360): procurement registers them (steward), a second procurement manager and the accounts manager
// approve them (checker), the director rules on a blacklisting, a site engineer has no access.
export const gst = (pan, state = '27') => { const f = `${state}${pan}1Z`; return f + gstinCheckChar(f); };
/** A business date this many days from today in India. */
export const day = (n) => new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
export async function partnersCompany(request, code) {
  const c = await company(request, code);
  const t = code.toLowerCase();
  const u = { proc: `${t}-proc`, proc2: `${t}-proc2`, acc: `${t}-acc`, dir: `${t}-dir`, se: `${t}-se`, est: `${t}-est` };
  people(c, [[u.proc, ['PROCMGR'], 'Pramod Purchase'], [u.proc2, ['PROCMGR'], 'Priya Purchase'], [u.acc, ['ACCMGR'], 'Anita Accounts'], [u.dir, ['DIR'], 'Dina Director'], [u.se, ['SE'], 'Seema Engineer'], [u.est, ['EST'], 'Esha Estimator']]);
  const act = async (roles, user, instanceId) => {
    const task = (await api(request, c, roles, user, 'get', '/workflow/tasks?mine=assigned')).rows.find((x) => x.instance.id === instanceId);
    await api(request, c, roles, user, 'post', `/workflow/tasks/${task.id}/act`, { action: 'approve', comment: 'checked the documents and the portal' });
  };
  /** A vendor body; `pan` decides the GSTIN. */
  const vendor = (over = {}) => {
    const pan = over.pan ?? 'AABCS1234C';
    return { legalName: 'Shree Ganesh Steel Traders Private Limited', tradeName: 'Ganesh Steel', constitution: 'PRIVATE_LIMITED', pan, roles: ['VENDOR'], categories: ['STEEL'], regions: ['MH'], gstins: [{ stateCode: 'MH', gstin: gst(pan) }], addresses: [{ addressType: 'REGISTERED', address: 'Plot 12, MIDC Bhosari', city: 'Pune', stateCode: 'MH', pin: '411026' }], contacts: [{ name: 'Suresh Patil', designation: 'Accounts', email: `accounts.${pan.toLowerCase()}@example.com`, mobile: `98765${pan.slice(5, 9)}1`, isPrimary: true }], bank: { accountNo: `1234${pan.slice(5, 9)}9012`, ifsc: 'SBIN0001234', accountName: 'Shree Ganesh Steel Traders Pvt Ltd' }, tds: [{ section: '194Q' }], ...over };
  };
  /** Registered, approved by the second procurement manager and the accounts manager: active. */
  const active = async (body) => {
    const r = await api(request, c, 'PROCMGR', u.proc, 'post', '/mdm/partners', { ...body, submit: true });
    await act('PROCMGR', u.proc2, r.workflow.id);
    await act('ACCMGR', u.acc, r.workflow.id);
    return r;
  };
  /** Saved as a prospect only. */
  const prospect = (body) => api(request, c, 'PROCMGR', u.proc, 'post', '/mdm/partners', body);
  return { c, u, vendor, active, prospect, act };
}
