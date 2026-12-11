import { expect } from '@playwright/test';
import { api, company, db, fill, world } from './hse-helpers.js';

// The synthetic contracts fixture of P594–P599: two projects with a client contract each (one approved, one draft), three obligations
// (overdue, due soon, later), a draft amendment, three bank guarantees (one approved against a set bank limit) and two insurance policies.
// Everything is made through the API as the people who may make it; only the project, client and commercial baseline are written directly.
export const day = (n) => new Date(Date.now() + 5.5 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
const ROLES = [['c1', 'COMMGR'], ['c2', 'COMMGR'], ['pd', 'PD'], ['dr', 'DIR'], ['pm', 'PM'], ['acc', 'ACCMGR'], ['cfo', 'CFO'], ['qce', 'QCE']];

/** Approves every task assigned to the people given, in order, until none is left. */
async function approveAll(request, c, s, people) {
  for (let round = 0; round < 4; round += 1) {
    let acted = 0;
    for (const [k, role] of people) {
      const tasks = (await api(request, c, role, s.u(k), 'get', '/workflow/tasks?mine=assigned')).rows ?? [];
      for (const t of tasks) { await api(request, c, role, s.u(k), 'post', `/workflow/tasks/${t.id}/act`, { action: 'approve', comment: 'Fixture approval' }); acted += 1; }
    }
    if (!acted) return;
  }
}

export async function ctrWorld(request, tag) {
  const c = await company(request, tag.toUpperCase()); const s = world(c, tag, ROLES);
  const d = db(); const T = tag.toUpperCase();
  const B = Number(d.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, ?, 'BUILDING', 'ACTIVE')").run(c, `${T}-B`, 'Bridge B').lastInsertRowid);
  const client = fill(d, 'mdm_partners', { company_id: c, code: `CL-${tag}`, legal_name: 'State Highways Authority', partner_status: 'ACTIVE' });
  for (const [pid, no] of [[s.A, `SHA/${tag}/A`], [B, `SHA/${tag}/B`]]) {
    fill(d, 'proj_projects', { company_id: c, project_id: pid, status: 'APPROVED', client_partner_id: client, contract_type: 'ITEM_RATE', contract_no: no, contract_value: 50_000_000_000, start_date: '2026-04-01', scheduled_completion: '2028-03-31', dlp_months: 24, retention_pct: 50000, mob_advance_pct: 100000 });
    fill(d, 'proj_baseline_packs', { company_id: c, project_id: pid, pack_no: 1, contract_value: 50_000_000_000, status: 'APPROVED', snapshot_hash: 'h', signed_off_at: '2026-03-30', snapshot_json: JSON.stringify({ source: { award: { loaNo: 'LOA/77', loaDate: '2026-03-15' }, tender: { nameOfWork: 'Four-laning of SH-14' } }, clauses: [] }), clauses_json: '[]' });
  }
  d.close();
  const as = (k, role, method, path, body) => api(request, c, role, s.u(k), method, path, body);
  const body = (projectId, contractNo, title, original) => ({ projectId, title, contractNo, contractType: 'ITEM_RATE', original, clientPartnerId: client, loaNo: 'LOA/77', loaDate: '2026-03-15', agreementNo: 'AGR/14', agreementDate: '2026-03-28', startDate: '2026-04-01', completionDate: '2028-03-31', dlpMonths: 24, paymentTerms: { billFrequency: 'MONTHLY', certificationDays: 14, paymentDays: 28 }, retentionPct: 5, retentionCapPct: 5, advanceTerms: { mobilisationPct: 10, machineryPct: 5, interestPct: 0, recoveryStartPct: 0, recoveryEndPct: 0, note: '' }, pvcApplicable: false, pvcRef: null, ldRatePct: 0.5, ldBasis: 'PER_WEEK', ldCapPct: 10, security: { performancePct: 5, validityMonths: 48, form: '' }, disputeResolution: 'Arbitration', scopeSummary: 'Four-laning', bonusClause: null });
  const k1 = await as('c1', 'COMMGR', 'post', '/ctr/contracts', body(s.A, `SHA/${tag}/14`, 'Four-laning of SH-14', 500_000_000));
  for (const [desc, due] of [['Monthly progress report to the engineer', -2], ['Renew the contractor all-risk policy', 5], ['Submit the revised programme', 60]]) await as('c1', 'COMMGR', 'post', `/ctr/contracts/${k1.id}/obligations`, { description: desc, ownerUser: s.u('c1'), dueDate: day(due), recurrence: 'NONE', remindDays: 7 });
  await as('c1', 'COMMGR', 'post', `/ctr/contracts/${k1.id}/submit`);
  await approveAll(request, c, s, [['c2', 'COMMGR'], ['pd', 'PD'], ['dr', 'DIR']]);
  const k2 = await as('c1', 'COMMGR', 'post', '/ctr/contracts', body(B, `SHA/${tag}/22`, 'Bridge over the Krishna', 120_000_000));
  const am = await as('c1', 'COMMGR', 'post', '/ctr/amendments', { contractId: k1.id, kind: 'AMENDMENT', description: 'Additional service road of 4 km', referenceNo: 'SA/1', signedDate: null, valueChange: 50_000_000, newCompletion: '2028-09-30', terms: {} });
  await as('acc', 'ACCMGR', 'put', '/ctr/bank-limits', { bankName: 'State Bank of India', limitKind: 'BG', limit: 100_000_000, validTo: null, marginPct: 10 });
  const bg = (o) => as('c1', 'COMMGR', 'post', '/ctr/bank-guarantees', { projectId: s.A, direction: 'GIVEN', bgType: 'PERFORMANCE', contractId: k1.id, partnerId: client, bankName: 'State Bank of India', amount: 25_000_000, issueDate: day(-10), expiryDate: day(200), claimExpiry: day(380), marginPct: 10, commissionPct: 1.2, linkedRef: null, ...o });
  const pbg = await bg({ bgNo: `PBG-${tag}` });
  await bg({ bgNo: `ABG-${tag}`, bgType: 'ADVANCE', amount: 10_000_000, bankName: 'HDFC Bank', expiryDate: day(45), claimExpiry: day(90) });
  await bg({ bgNo: `RBG-${tag}`, direction: 'RECEIVED', amount: 5_000_000, bankName: 'Axis Bank' });
  await as('c1', 'COMMGR', 'post', `/ctr/bank-guarantees/${pbg.id}/submit`);
  await approveAll(request, c, s, [['acc', 'ACCMGR'], ['cfo', 'CFO']]);
  const ins = (o) => as('c1', 'COMMGR', 'post', '/ctr/insurances', { projectId: s.A, contractId: k1.id, policyType: 'CAR', insurer: 'New India Assurance', sumInsured: 500_000_000, premium: 1_250_000, validFrom: day(-300), validTo: day(40), coverage: 'Contract works', ...o });
  const car = await ins({ policyNo: `CAR-${tag}` });
  await ins({ policyNo: `WC-${tag}`, policyType: 'WORKMEN_COMP', insurer: 'ICICI Lombard', sumInsured: 20_000_000, premium: 150_000, validTo: day(300) });
  await as('c1', 'COMMGR', 'post', `/ctr/insurances/${car.id}/submit`);
  await approveAll(request, c, s, [['acc', 'ACCMGR'], ['cfo', 'CFO'], ['c2', 'COMMGR'], ['pd', 'PD'], ['dr', 'DIR']]);
  const k1v = await as('c1', 'COMMGR', 'get', `/ctr/contracts/${k1.id}`); expect(k1v.status).toBe('APPROVED');
  return { c, s, B, client, k1, k2, am, pbg, car };
}
