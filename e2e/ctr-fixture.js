import { expect } from '@playwright/test';
import { api, company, db, fill, world } from './hse-helpers.js';

// The synthetic contracts fixture of P594–P599: two projects with a client contract each (one approved, one draft), three obligations
// (overdue, due soon, later), a draft amendment, three bank guarantees (one approved against a set bank limit) and two insurance policies.
// Everything is made through the API as the people who may make it; only the project, client and commercial baseline are written directly.
export const day = (n) => new Date(Date.now() + 5.5 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
const ROLES = [['c1', 'COMMGR'], ['c2', 'COMMGR'], ['pd', 'PD'], ['dr', 'DIR'], ['pm', 'PM'], ['acc', 'ACCMGR'], ['cfo', 'CFO'], ['qce', 'QCE'], ['sb', 'SUBCO'], ['qs', 'QS']];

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
  for (const [code, name, due] of [['M1', 'Embankment to subgrade, km 0 to 10', -10], ['M2', 'Bituminous surfacing, km 0 to 10', 90]]) await as('c1', 'COMMGR', 'post', `/ctr/contracts/${k1.id}/milestones`, { code, name, dueDate: day(due) });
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
  const carv = await as('c1', 'COMMGR', 'get', `/ctr/insurances/${car.id}`); expect(carv.status).toBe('APPROVED'); expect(carv.can.renew).toBe(true);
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

/**
 * The P610–P612 additions on top of ctrWorld: contract k1 runs 100 days beyond its completion with liquidated damages of 0.05% a day capped
 * at 10% and the PVC clause; the QS enters two months of a material index with their documents and sets the formula; the commercial manager
 * computes one escalation that is approved by the QS, another commercial manager and the project director, and leaves a second as a draft.
 */
export async function ctrPvcWorld(request, tag) {
  const w = await ctrWorld(request, tag); const { c, s, k1 } = w; const d = db();
  d.prepare("UPDATE ctr_contracts SET pvc_applicable = 1, completion_date = ?, ld_rate_bp = 5, ld_basis = 'PER_DAY', ld_cap_bp = 1000 WHERE id = ?").run(day(-100), k1.id); d.close();
  const as = (k, role, method, path, b) => api(request, c, role, s.u(k), method, path, b);
  for (const [period, value] of [['2026-04', 100], ['2026-09', 110]]) await as('qs', 'QS', 'put', '/ctr/pvc-indices', { indexCode: 'WPI-MAT', period, value, source: 'MANUAL', documentRef: 'Office of the Economic Adviser press release', notifiedOn: null });
  const formula = await as('qs', 'QS', 'put', '/ctr/pvc-formulas', { contractId: k1.id, baseMonth: '2026-04', components: [{ code: 'M', label: 'Materials', indexCode: 'WPI-MAT', coefficientPct: 40, baseValue: null }], exclusions: [], thresholdPct: 0, capPct: 0, clauseRef: '13.8', reason: null });
  const formulaId = formula.id ?? (await as('qs', 'QS', 'get', '/ctr/pvc-formulas'))[0].id;
  const esc = (billRef) => as('c1', 'COMMGR', 'post', '/ctr/escalations', { projectId: s.A, formulaId, billRef, period: '2026-09', rValue: 10_000_000, exclusions: [] });
  const es1 = await esc('RA-07'); await as('c1', 'COMMGR', 'post', `/ctr/escalations/${es1.id}/submit`); await approveAll(request, c, s, [['qs', 'QS'], ['c2', 'COMMGR'], ['pd', 'PD']]);
  const es2 = await esc('RA-08');
  return { ...w, formulaId, es1, es2 };
}

/**
 * The P613–P615 measurement book: project A with a frozen contract BOQ of two items and a location; the site engineer records two entries,
 * the first sent, checked by the QS and certified by the project manager, the second left as a draft.
 */
export async function mbWorld(request, tag) {
  const c = await company(request, tag.toUpperCase()); const s = world(c, tag, [['se', 'SE'], ['qs', 'QS'], ['pm', 'PM'], ['cm', 'COMMGR'], ['xc', 'X-CON'], ['qce', 'QCE']]); const d = db();
  const ver = fill(d, 'proj_boq_versions', { company_id: c, org_project_id: s.A, vtype: 'CONTRACT', version_no: 1, name: 'Contract BOQ', status: 'APPROVED', frozen_at: '2026-03-30' });
  const l1 = fill(d, 'proj_boq_lines', { company_id: c, version_id: ver, line_kind: 'ITEM', item_code: '2.1', description: 'RCC M25 in footings', uom: 'cum', qty: 100_000, rate: 60_000_000, amount: 0 });
  fill(d, 'proj_boq_lines', { company_id: c, version_id: ver, line_kind: 'ITEM', item_code: '2.2', description: 'Reinforcement steel', uom: 'MT', qty: 20_000, rate: 7_000_000, amount: 0 });
  const loc = fill(d, 'proj_locations', { company_id: c, project_id: s.A, loc_type: 'BLOCK', code: 'B1', name: 'Block 1' }); d.close();
  const as = (k, role, method, path, b) => api(request, c, role, s.u(k), method, path, b);
  const entry = (description, nos) => as('se', 'SE', 'post', '/bill/mb-entries', { projectId: s.A, boqLineId: l1, locationId: loc, waId: null, activityId: null, irId: null, dprWorkId: null, drawingRef: 'S-101 grid A1-A6', description, template: 'VOLUME', nos, length: 2.5, breadth: 2.5, depth: 0.6, deduction: 0, qty: null, measuredOn: day(-3) });
  const e1 = await entry('Footing F1 to F6', 6); await as('se', 'SE', 'post', `/bill/mb-entries/${e1.id}/submit`);
  await as('qs', 'QS', 'post', `/bill/mb-entries/${e1.id}/check`, { checkedQty: 22.5, checkPct: 100, checkerName: 'R. Mehta', checkerOrg: 'Consultant', checkedOn: day(-2), signatureRef: 'SIG-1', note: null });
  await approveAll(request, c, s, [['qs', 'QS'], ['pm', 'PM']]);
  const e2 = await entry('Footing F7 to F8', 2);
  return { c, s, l1, loc, e1, e2 };
}

/**
 * P616–P620 quantity reconciliation and the client RA bill: project A with a frozen contract BOQ of three items, an approved item-rate
 * contract and certified measurements of this month: 2.1 at 95 of 100 cum (approaching its limit), 2.2 at 65 of 50 MT (30 % beyond, past
 * the 25 % allowance, so it can go on a deviation statement) and 2.3 at 20 of 200 sqm. The QS makes a deviation statement for 2.2, an
 * extra item and a draft RA bill through the API. Project B has no BOQ (the no-data state). Readers: SE (reconciliation only), PM
 * (reads, approves, forecasts and exports), DIR (reads deviation statements and client bills, no export); QCE has no access.
 */
export async function billQtyWorld(request, tag) {
  const c = await company(request, tag.toUpperCase()); const s = world(c, tag, [['qs', 'QS'], ['pm', 'PM'], ['se', 'SE'], ['dr', 'DIR'], ['cm', 'COMMGR'], ['qce', 'QCE']]); const d = db();
  const B = Number(d.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, ?, 'BUILDING', 'ACTIVE')").run(c, `${tag.toUpperCase()}-B`, 'Bridge B').lastInsertRowid);
  const ver = fill(d, 'proj_boq_versions', { company_id: c, org_project_id: s.A, vtype: 'CONTRACT', version_no: 1, name: 'Contract BOQ', status: 'APPROVED', frozen_at: '2026-03-30' });
  const line = (code, description, uom, qty, rate) => fill(d, 'proj_boq_lines', { company_id: c, version_id: ver, line_kind: 'ITEM', item_code: code, description, uom, qty, rate, amount: 0 });
  const l1 = line('2.1', 'RCC M25 in footings', 'cum', 100_000, 60_000_000); const l2 = line('2.2', 'Reinforcement steel', 'MT', 50_000, 600_000_000); const l3 = line('2.3', 'Formwork to footings', 'sqm', 200_000, 5_000_000);
  const loc = fill(d, 'proj_locations', { company_id: c, project_id: s.A, loc_type: 'BLOCK', code: 'B1', name: 'Block 1' });
  const k = fill(d, 'ctr_contracts', { company_id: c, contract_no: `SHA/${tag}`, org_project_id: s.A, title: 'Four-laning', contract_type: 'ITEM_RATE', original_paise: 100_000_000_000, revised_paise: 100_000_000_000, retention_bp: 500, retention_cap_bp: 500, advance_terms_json: '{}', pvc_applicable: 0, status: 'APPROVED', contract_state: 'ACTIVE' });
  const today = day(0);
  [[l1, 95_000, 1], [l2, 65_000, 2], [l3, 20_000, 3]].forEach(([boq, q, n]) => fill(d, 'bill_mb_entries', { company_id: c, org_project_id: s.A, boq_line_id: boq, location_id: loc, description: `Certified measurement ${n}`, template: 'QTY', qty_th: q, measured_by: s.u('qs'), measured_on: today, status: 'APPROVED', check_status: 'NOT_CHECKED', certified_qty_th: q, certified_on: today, bill_period: today.slice(0, 7), mb_book: 1, mb_page: 1, mb_line: n }));
  d.close();
  const as = (who, role, method, path, b) => api(request, c, role, s.u(who), method, path, b);
  const ds = await as('qs', 'QS', 'post', '/bill/deviation-statements', { projectId: s.A, period: today.slice(0, 7), notes: null, items: [{ boqLineId: l2, reason: 'Extra reinforcement for the revised footing design' }] });
  const xi = await as('qs', 'QS', 'post', '/bill/extra-items', { projectId: s.A, kind: 'EXTRA', description: 'Anti-termite treatment below footings', uom: 'sqm', qty: 120, rate: 85, substitutesBoqLineId: null, reason: 'Instructed by the engineer after the soil report', instructionRef: 'EI/07' });
  const cb = await as('qs', 'QS', 'post', '/bill/client-bills', { projectId: s.A, contractId: k, billType: 'RA', periodFrom: `${today.slice(0, 8)}01`, periodTo: today, supply: 'intra', gstPct: null, manual: [], ldAmount: 0, notes: null });
  return { c, s, B, k, l1, l2, l3, loc, ds, xi, cb };
}

// P621–P625: two client RA bills sent to the client on one contract (RA-1 certified by the client with 2 cum short and approved, RA-2 still waiting),
// a draft tax invoice on the certification, the company's own GSTIN, and project B with nothing billed. The bills are written as approved and
// sent (the measurement and approval path is P616–P620's); the certification and the invoice are made through the API by the QS.
export async function certWorld(request, tag) {
  const c = await company(request, tag.toUpperCase()); const s = world(c, tag, [['qs', 'QS'], ['qs2', 'QS'], ['acc', 'ACCMGR'], ['cfo', 'CFO'], ['pm', 'PM'], ['dr', 'DIR'], ['cm', 'COMMGR'], ['pd', 'PD'], ['qce', 'QCE']]); const d = db();
  const B = Number(d.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, ?, 'BUILDING', 'ACTIVE')").run(c, `${tag.toUpperCase()}-B`, 'Bridge B').lastInsertRowid);
  const own = JSON.stringify([{ stateCode: '27', gstin: '27AAACC1234A1Z5', tradeName: 'CLS Mumbai' }]); if (d.prepare('SELECT 1 FROM core_company_settings WHERE company_id = ?').get(c)) d.prepare('UPDATE core_company_settings SET gstins_json = ? WHERE company_id = ?').run(own, c); else fill(d, 'core_company_settings', { company_id: c, legal_name: 'CLS', gstins_json: own });
  const k = fill(d, 'ctr_contracts', { company_id: c, contract_no: `SHA/${tag}`, org_project_id: s.A, title: 'Four-laning', contract_type: 'ITEM_RATE', original_paise: 100_000_000, revised_paise: 100_000_000, retention_bp: 500, payment_terms_json: JSON.stringify({ paymentDays: 28 }), status: 'APPROVED', contract_state: 'ACTIVE' });
  const today = day(0); const ded = (g) => [{ kind: 'RETENTION', label: 'Retention', basis: g, pct: 5, amount: g * 5 / 100, note: '5%', calc: 'est.percent_amount v1' }, { kind: 'TDS', label: 'Income-tax TDS', basis: g, pct: 2, amount: g * 2 / 100, note: '2%', calc: 'est.percent_amount v1' }];
  // amounts in paise: RCC at Rs 6,000 a cum and steel at Rs 60,000 a MT; RA-2 carries RA-1's quantities and amounts as previous
  const prev = { rcc: 0, steel: 0, gross: 0 };
  const raBill = (seq, from, to, rcc, steel) => { const r = rcc * 600_000; const st = steel * 6_000_000; const gp = r + st; const id = fill(d, 'bill_client_bills', { company_id: c, bill_no: `SHA/${tag}/RA-${seq}`, org_project_id: s.A, contract_id: k, seq_no: seq, period_from: from, period_to: to, status: 'APPROVED', client_state: 'SENT', sent_on: to, gross_paise: gp, prev_gross_paise: prev.gross, cum_gross_paise: prev.gross + gp, taxable_paise: gp, gst_pct_bp: 1800, supply: 'intra', gst_paise: gp * 18 / 100, gst_json: JSON.stringify({ cgst: gp * 9 / 100, sgst: gp * 9 / 100, igst: 0, total: gp * 18 / 100 }), deductions_json: JSON.stringify(ded(gp)), deductions_paise: gp * 7 / 100, net_paise: gp * 111 / 100, escalation_paise: 0 });
    fill(d, 'bill_client_bill_items', { company_id: c, bill_id: id, line_no: 1, item_kind: 'BOQ', item_code: '2.1', description: 'RCC M25 in footings', uom: 'cum', rate_x4: 60_000_000, this_qty_th: rcc * 1000, cum_qty_th: (prev.rcc + rcc) * 1000, this_amount_paise: r, cum_amount_paise: (prev.rcc + rcc) * 600_000 });
    fill(d, 'bill_client_bill_items', { company_id: c, bill_id: id, line_no: 2, item_kind: 'BOQ', item_code: '2.2', description: 'Reinforcement steel', uom: 'MT', rate_x4: 600_000_000, this_qty_th: steel * 1000, cum_qty_th: (prev.steel + steel) * 1000, this_amount_paise: st, cum_amount_paise: (prev.steel + steel) * 6_000_000 });
    prev.rcc += rcc; prev.steel += steel; prev.gross += gp; return id; };
  const b1 = raBill(1, `${today.slice(0, 8)}01`, today, 20, 5); const b2 = raBill(2, today, today, 10, 2);
  d.close();
  const as = (who, role, method, path, b) => api(request, c, role, s.u(who), method, path, b);
  const ce = await as('qs', 'QS', 'post', '/bill/certifications', { billId: b1, siteId: null, certNo: `CERT/${tag}/1`, certDate: today, fileRef: 'Client letter 14', notes: null, items: [{ lineNo: 1, certifiedQty: 18, reason: 'Two cubic metres rejected for honeycombing', carryForward: true }], escalation: null, escalationReason: null, deductions: [] });
  await as('qs', 'QS', 'post', `/bill/certifications/${ce.id}/submit`);
  for (const task of (await as('qs2', 'QS', 'get', '/workflow/tasks?mine=assigned')).rows) await as('qs2', 'QS', 'post', `/workflow/tasks/${task.id}/act`, { action: 'approve', comment: 'ok' });
  const ti = await as('qs', 'QS', 'post', '/bill/tax-invoices', { certificationId: ce.id, billId: null, gstinFrom: '27AAACC1234A1Z5', gstinTo: '27AAAGS9999B1ZX', sacCode: null, description: null, siteId: null });
  return { c, s, B, k, b1, b2, ce, ti };
}

// P626–P630: a subcontractor with three live work orders on project A (WO-1 has an approved bill SB-1 from a signed and verified measurement and a
// second measurement still recorded; WO-2 has a verified measurement ready to bill; WO-3 is unmeasured), and a cement vendor with an order, the
// goods received and accepted (100 bags), one invoice approved (50 bags) and one blocked at the rate (10 bags above the order rate). Project B has
// nothing. Measurements, bills and invoices go through the API as the people who may make them; only the masters are written directly.
export async function subWorld(request, tag) {
  const c = await company(request, tag.toUpperCase()); const s = world(c, tag, [['se', 'SE'], ['sub', 'SUBCO'], ['qs', 'QS'], ['qs2', 'QS'], ['pm', 'PM'], ['dr', 'DIR'], ['pd', 'PD'], ['fin', 'FINEX'], ['acc', 'ACCMGR'], ['cfo', 'CFO'], ['qce', 'QCE'], ['cm', 'COMMGR']]); const d = db();
  const B = Number(d.prepare("INSERT INTO org_projects (company_id, code, name, type, status) VALUES (?, ?, ?, 'BUILDING', 'ACTIVE')").run(c, `${tag.toUpperCase()}-B`, 'Bridge B').lastInsertRowid);
  const sub = fill(d, 'mdm_partners', { company_id: c, code: `SB-${tag}`, legal_name: 'Shree Earthworks', constitution: 'PARTNERSHIP', partner_status: 'ACTIVE' }); fill(d, 'mdm_partner_roles', { company_id: c, partner_id: sub, partner_role: 'SUBCONTRACTOR' });
  const wo = (n, title) => { const id = fill(d, 'ctr_work_orders', { company_id: c, wo_no: `WO-${tag}-${n}`, org_project_id: s.A, subcontractor_id: sub, wo_type: 'ITEM_RATE', title, status: 'APPROVED', wo_state: 'ACCEPTED', value_paise: 8_000_000, retention_bp: 500, sd_bp: 250, advance_bp: 0, advance_recovery_bp: 0, tds_section: '194C', gst_mode: 'FORWARD', gst_bp: 1800, payment_days: 30 });
    const item = fill(d, 'ctr_wo_items', { company_id: c, wo_id: id, line_no: 1, item_kind: 'CUSTOM', description: `${title} item`, uom: 'cum', qty_th: 100_000, rate_x4: 8_000_000, amount_paise: 8_000_000 }); return { id, item }; };
  const w1 = wo(1, 'Earthwork'); const w2 = wo(2, 'Filling'); const w3 = wo(3, 'Trimming');
  const vendor = fill(d, 'mdm_partners', { company_id: c, code: `V-${tag}`, legal_name: 'Ultra Cement Ltd', constitution: 'PUBLIC_LIMITED', partner_status: 'ACTIVE' }); const itemId = fill(d, 'mdm_items', { company_id: c, code: `CEM-${tag}`, name: 'Cement 53 grade', category_id: d.prepare("SELECT id FROM mdm_item_categories WHERE code = 'CEMENT' AND company_id IS NULL").get().id }); const store = fill(d, 'inv_stores', { company_id: c, org_project_id: s.A, code: `ST-${tag}`, name: 'Main store' });
  const po = fill(d, 'proc_purchase_orders', { company_id: c, vendor_id: vendor, org_project_id: s.A, status: 'APPROVED', credit_days: 30, requested_by: 'buyer1' }); const pl = fill(d, 'proc_po_lines', { company_id: c, po_id: po, line_no: 1, item_id: itemId, qty: 200_000, uom: 'bag', rate: 40_000, gst_pct: 180_000 });
  const grn = fill(d, 'inv_grns', { company_id: c, po_id: po, vendor_id: vendor, store_id: store, org_project_id: s.A, received_date: day(0), status: 'APPROVED', requested_by: 'storeman' }); fill(d, 'inv_grn_lines', { company_id: c, grn_id: grn, line_no: 1, po_line_id: pl, item_id: itemId, uom: 'bag', received_qty: 100_000, accepted_qty: 100_000 });
  d.close();
  const as = (who, role, method, path, b) => api(request, c, role, s.u(who), method, path, b); const today = day(0);
  const measure = async (w, qty, text) => as('se', 'SE', 'post', '/bill/sub-measurements', { woId: w.id, woItemId: w.item, locationId: null, description: text, template: 'QTY', qty, deduction: 0, measuredOn: today });
  const signVerify = async (m) => { await as('sub', 'SUBCO', 'post', `/bill/sub-measurements/${m.id}/sign`, { signer: 'R. Patel', signedOn: today, signatureRef: 'SIG-1', method: 'MANUAL' }); return as('qs', 'QS', 'post', `/bill/sub-measurements/${m.id}/verify`); };
  const m1 = await measure(w1, 60, 'Embankment chainage 0 to 200'); await signVerify(m1);
  const sb1 = await as('qs', 'QS', 'post', '/bill/sub-bills', { woId: w1.id, siteId: null, billType: 'RA', periodFrom: `${today.slice(0, 8)}01`, periodTo: today, manual: [], notes: null });
  await as('qs', 'QS', 'post', `/bill/sub-bills/${sb1.id}/submit`); await approveAll(request, c, s, [['se', 'SE'], ['qs2', 'QS'], ['pm', 'PM']]);
  const m2 = await measure(w1, 10, 'Embankment chainage 200 to 240'); const m3 = await measure(w2, 40, 'Filling behind the abutment'); await signVerify(m3);
  const line = (qty, rate) => [{ poLineId: pl, qty, rate, gstPct: 18 }];
  const vi1 = await as('fin', 'FINEX', 'post', '/bill/vendor-invoices', { invoiceKind: 'PO', vendorId: vendor, poId: po, invoiceNo: `INV/${tag}/1`, invoiceDate: today, source: 'MANUAL', lines: line(50, 400) });
  await as('fin', 'FINEX', 'post', `/bill/vendor-invoices/${vi1.id}/submit`); await approveAll(request, c, s, [['acc', 'ACCMGR'], ['cfo', 'CFO']]);
  const vi2 = await as('fin', 'FINEX', 'post', '/bill/vendor-invoices', { invoiceKind: 'PO', vendorId: vendor, poId: po, invoiceNo: `INV/${tag}/2`, invoiceDate: today, source: 'MANUAL', lines: line(10, 450) });
  return { tag, c, s, B, sub, w1, w2, w3, m1, m2, m3, sb1, vendor, po, pl, vi1, vi2 };
}

// P633–P637: the subcontract world (SB-1 approved, with its 5% retention and 2.5% deposit in the ledger) with a client contract on project A
// whose retention was deducted on two RA bills (Rs 50,000 and Rs 30,000) and part-released (Rs 20,000), two advances to the subcontractor
// (one approved and active, one a draft), and a draft release request of Rs 1,000 against WO-1. The contract and the client ledger rows are
// written directly; the advances and the release go through the API as the QS, the approvals as PM, COMMGR and CFO.
export async function ledgerWorld(request, tag) {
  const w = await subWorld(request, tag); const { c, s } = w; const d = db();
  const client = fill(d, 'mdm_partners', { company_id: c, code: `CL-${tag}`, legal_name: 'State Highways Authority', partner_status: 'ACTIVE' });
  const k = fill(d, 'ctr_contracts', { company_id: c, contract_no: `SHA/${tag}`, org_project_id: s.A, client_partner_id: client, title: 'Four-laning of SH-14', contract_type: 'ITEM_RATE', original_paise: 100_000_000, revised_paise: 100_000_000, retention_bp: 500, status: 'APPROVED', contract_state: 'ACTIVE' });
  const led = (txn, bill, amount, balance) => fill(d, 'bill_retention_ledger', { company_id: c, org_project_id: s.A, party_type: 'CLIENT', kind: 'RETENTION', contract_id: k, party_id: client, txn_type: txn, txn_source: 'MANUAL', txn_source_id: balance, bill_ref: bill, amount_paise: amount, txn_date: day(-30), balance_paise: balance });
  led('DEDUCTED', 'RA-1', 5_000_000, 5_000_000); led('DEDUCTED', 'RA-2', 3_000_000, 8_000_000); led('RELEASED', 'REL-0', 2_000_000, 6_000_000);
  // SB-1's 5% retention (Rs 2,400) and 2.5% deposit (Rs 1,200) on WO-1, unless the approval already posted them
  if (!d.prepare("SELECT 1 FROM bill_retention_ledger WHERE company_id = ? AND party_type = 'SUBCONTRACTOR'").get(c)) for (const [kind, amount] of [['RETENTION', 240_000], ['SD', 120_000]]) fill(d, 'bill_retention_ledger', { company_id: c, org_project_id: s.A, party_type: 'SUBCONTRACTOR', kind, wo_id: w.w1.id, party_id: w.sub, txn_type: 'DEDUCTED', txn_source: 'MANUAL', txn_source_id: w.sb1.id, bill_ref: 'SB-1', amount_paise: amount, txn_date: day(-3), balance_paise: amount });
  d.close();
  const as = (who, role, method, path, b) => api(request, c, role, s.u(who), method, path, b);
  const adv = (refNo, amount) => as('qs', 'QS', 'post', '/bill/advances', { projectId: s.A, siteId: null, direction: 'GIVEN', partyType: 'SUBCONTRACTOR', partyId: w.sub, contractId: null, woId: w.w1.id, poId: null, refNo, type: 'MOBILISATION', amount, advanceDate: day(-5), ruleMode: 'PCT_OF_BILL', rulePct: 25, ruleFixed: 0, interestPct: 0, bgId: null, notes: null });
  const a1 = await adv(`ADV-${tag}-1`, 100000); await as('qs', 'QS', 'post', `/bill/advances/${a1.id}/submit`);
  await approveAll(request, c, s, [['pm', 'PM'], ['cm', 'COMMGR'], ['cfo', 'CFO']]);
  const a2 = await adv(`ADV-${tag}-2`, 40000);
  const r1 = await as('qs', 'QS', 'post', '/bill/releases', { projectId: s.A, siteId: null, releaseType: 'RETENTION', partyType: 'SUBCONTRACTOR', contractId: null, woId: w.w1.id, basis: 'PARTIAL', amount: 1000, bgId: null, waiverReason: 'Partial release agreed at the site meeting', notes: null });
  return { ...w, client, k, a1, a2, r1 };
}
