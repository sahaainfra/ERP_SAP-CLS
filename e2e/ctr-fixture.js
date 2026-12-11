import { expect } from '@playwright/test';
import { api, company, db, fill, world } from './hse-helpers.js';

// The synthetic contracts fixture of P594–P599: two projects with a client contract each (one approved, one draft), three obligations
// (overdue, due soon, later), a draft amendment, three bank guarantees (one approved against a set bank limit) and two insurance policies.
// Everything is made through the API as the people who may make it; only the project, client and commercial baseline are written directly.
export const day = (n) => new Date(Date.now() + 5.5 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
const ROLES = [['c1', 'COMMGR'], ['c2', 'COMMGR'], ['pd', 'PD'], ['dr', 'DIR'], ['pm', 'PM'], ['acc', 'ACCMGR'], ['cfo', 'CFO'], ['qce', 'QCE'], ['sb', 'SUBCO']];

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

/** The month before this one (YYYY-MM), the month a compliance record is opened for. */
export const lastMonth = () => { const d = new Date(Date.now() + 5.5 * 3600_000); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); };

/**
 * The P600–P609 additions on top of ctrWorld: a subcontractor with two issued work orders on project A against the client BOQ (one with a
 * positive margin, one priced above the client rate), last month's compliance opened, committed manpower, a client change request, a claim
 * whose event was 20 days ago, a site event and a dispute referral. Everything except the subcontractor and the client BOQ goes through the API.
 */
export async function ctrSubWorld(request, tag) {
  const w = await ctrWorld(request, tag); const { c, s, k1 } = w; const d = db();
  const sub = fill(d, 'mdm_partners', { company_id: c, code: `SB-${tag}`, legal_name: 'Shree Earthworks', partner_status: 'ACTIVE' }); fill(d, 'mdm_partner_roles', { company_id: c, partner_id: sub, partner_role: 'SUBCONTRACTOR' });
  const ver = fill(d, 'proj_boq_versions', { company_id: c, org_project_id: s.A, vtype: 'CONTRACT', version_no: 1, name: 'Contract BOQ', status: 'APPROVED' });
  const line = fill(d, 'proj_boq_lines', { company_id: c, version_id: ver, line_kind: 'ITEM', item_code: '1.1', description: 'Earthwork in embankment', uom: 'cum', qty: 1_000_000, rate: 10_000_000, amount: 0 });
  d.close();
  const as = (k, role, method, path, b) => api(request, c, role, s.u(k), method, path, b);
  const wo = async (woNo, rate) => {
    const x = await as('c1', 'COMMGR', 'post', '/ctr/work-orders', { projectId: s.A, woNo, woType: 'ITEM_RATE', contractId: k1.id, subcontractorId: sub, selectionKind: 'NEGOTIATED', justification: 'Only local party with the plant on site', title: 'Earthwork in embankment', startDate: day(-40), endDate: day(180), retentionPct: 5, sdPct: 0, advancePct: 0, advanceRecoveryPct: 0, tdsSection: null, gstMode: 'FORWARD', gstPct: 18, paymentDays: 30, ldPct: 0, ldCapPct: 0, safetyPenalty: 0, items: [{ itemKind: 'BOQ', boqLineId: line, clientBoqLineId: line, description: 'Earthwork in embankment', uom: 'cum', qty: 100, rate }], freeIssue: [] });
    await as('c1', 'COMMGR', 'post', `/ctr/work-orders/${x.id}/submit`); await approveAll(request, c, s, [['c2', 'COMMGR'], ['pd', 'PD'], ['dr', 'DIR']]); return x;
  };
  const wo1 = await wo(`WO-${tag}-1`, 800); const wo2 = await wo(`WO-${tag}-2`, 1200);
  const opened = await as('sb', 'SUBCO', 'post', '/ctr/sub-compliance/open', { period: lastMonth() });
  await as('sb', 'SUBCO', 'put', '/ctr/sub-manpower', { subcontractorId: sub, projectId: s.A, tradeCode: 'MASON', committed: 20, fromDate: day(-30) });
  const cr = await as('pm', 'PM', 'post', '/ctr/change-requests', { projectId: s.A, kind: 'CLIENT', contractId: k1.id, originType: 'CLIENT_INSTRUCTION', originRef: `EI/${tag}`, title: 'Additional embankment on the service road', description: 'The engineer instructs additional embankment and a drain on the service road.' });
  const claim = await as('c1', 'COMMGR', 'post', '/ctr/claims', { projectId: s.A, contractId: k1.id, claimType: 'BOTH', title: 'Delay in handing over the site', eventDate: day(-20), clauseRefs: '8.4, 20.1', entitlement: 'The client handed over the site late; clause 8.4 gives the extension and 20.1 the cost.', delayId: null, eventIds: [] });
  await as('c1', 'COMMGR', 'post', '/ctr/claim-events', { projectId: s.A, eventKind: 'SUSPENSION', eventDate: day(-1), description: 'The engineer suspended the work on the bridge for 12 days' });
  const dispute = await as('c1', 'COMMGR', 'post', '/ctr/disputes', { projectId: s.A, contractId: k1.id, claimId: claim.id, title: 'Balance of the site handover claim', forum: 'DAB', stage: 'Referral to the board', amountInDispute: 14_000_000, counsel: 'Adv. Rao', nextHearing: day(30) });
  return { ...w, sub, line, wo1, wo2, compliance: opened.ids?.[0], cr, claim, dispute };
}
