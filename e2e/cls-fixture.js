// Part 26.04 (briefs P713–P715): the synthetic world of a closeout record, the lessons learned and the benchmarks.
import { api, company, db, fill } from './hse-helpers.js';

// The synthetic world of P713–P715, one company with four projects:
//  - Tower A: started 2025-01-01, scheduled to complete 2026-09-30; its whole-project handover issued 2026-10-15 (database) and that handover's
//    defects liability period completed (database), so the handover and DLP checks are met; no work order or snag; an approved, frozen P&L
//    snapshot of 2026-10 (revenue Rs 1,20,00,000, operating profit Rs 15,00,000); one lesson submitted for the project. Its closeout is a draft
//    started through the API by the project manager: the final account, the snapshot and the four mandatory manual items are open.
//  - Pump house B: a closeout in approval (database), so it reads as locked.
//  - Annexe C and Depot D: closeouts approved (database) with approved benchmarks (database): the final operating margin 12.5 % and 8 %, start to
//    handover 540 and 610 days, NCRs per 100 days 1.2 (C only).
//  - Lessons: two published by the project controls manager (one on quality, tagged "waterproofing", one on planning); a draft and a rejected
//    lesson of the project manager; and the submitted lesson of Tower A written by the project manager through the API.
export const CLS_ROLES = ['PM', 'COMMGR', 'PD', 'CFO', 'AUD', 'ACCMGR', 'PCMGR', 'SE', 'X-CLI', 'SYSADM'];

/** @returns {Promise<any>} */
export async function clsWorld(request, tag) {
  const T = tag.toUpperCase(); const low = tag.toLowerCase(); const c = await company(request, T); const u = (r) => `${low}-${r.toLowerCase()}`;
  const as = (role, method, path, body) => api(request, c, role, u(role), method, path, body);
  const d = db(); const ids = {}; let n = 0;
  try {
    for (const r of CLS_ROLES) fill(d, 'iam_users', { company_id: c, username: u(r), display_name: u(r), roles_json: JSON.stringify([r]), email: `${u(r)}@example.com`, status: 'ACTIVE', is_active: 1 });
    for (const key of ['ff.close.p2602', 'ff.close.p2603', 'ff.close.p2604']) d.prepare("INSERT INTO core_feature_flags (key, company_id, description, default_enabled, enabled) VALUES (?, ?, 'P713 fixture', 0, 1)").run(key, c);
    const project = (k, name) => fill(d, 'org_projects', { company_id: c, code: `${T}${k}`, name, type: 'BUILDING', status: 'ACTIVE' });
    ids.projectA = project('A', 'Tower A'); ids.projectB = project('B', 'Pump house B'); ids.projectC = project('C', 'Annexe C'); ids.projectD = project('D', 'Depot D');
    fill(d, 'proj_projects', { company_id: c, project_id: ids.projectA, status: 'APPROVED', start_date: '2025-01-01', scheduled_completion: '2026-09-30' });
    const ho = fill(d, 'ho_handovers', { company_id: c, org_project_id: ids.projectA, doc_no: `HO/${T}/1`, title: 'Tower A handover', scope_type: 'PROJECT', status: 'ISSUED', effective_on: '2026-10-15', dlp_months: 0 });
    fill(d, 'dlp_periods', { company_id: c, org_project_id: ids.projectA, handover_id: ho, doc_no: `DLP/${T}/1`, area_label: 'Tower A', starts_on: '2026-10-15', ends_on: '2026-10-15', status: 'COMPLETED', completed_at: '2026-11-01T10:00:00Z' });
    ids.snapshot = fill(d, 'pl_snapshots', { company_id: c, doc_no: `PLS/${T}/1`, org_project_id: ids.projectA, period: '2026-10', revenue_cum_paise: 1_20_00_000_00, operating_profit_cum_paise: 15_00_000_00, status: 'APPROVED', frozen_at: '2026-11-05T10:00:00Z' });
    const closure = (p, status, extra = {}) => fill(d, 'cls_closures', { company_id: c, org_project_id: p, doc_no: `CLS/${T}/${(n += 1)}`, project_id: p, status, ...extra });
    ids.closureB = closure(ids.projectB, 'SUBMITTED', { final_account_paise: 4_50_00_000, final_account_agreed_on: '2026-11-10', revenue_paise: 5_00_00_000, cost_paise: 4_40_00_000 });
    ids.closureC = closure(ids.projectC, 'APPROVED', { closed_at: '2026-10-20T10:00:00Z' });
    ids.closureD = closure(ids.projectD, 'APPROVED', { closed_at: '2026-11-20T10:00:00Z' });
    const bench = (closureId, project, metric, label, unit, value, at) => fill(d, 'kb_benchmarks', { company_id: c, org_project_id: project, closure_id: closureId, metric_code: metric, label, unit, value_milli: Math.round(value * 1000), status: 'APPROVED', approved_at: at, project_id: project });
    bench(ids.closureC, ids.projectC, 'MARGIN_PCT', 'Final operating margin', '%', 12.5, '2026-10-20T10:00:00Z');
    bench(ids.closureD, ids.projectD, 'MARGIN_PCT', 'Final operating margin', '%', 8, '2026-11-20T10:00:00Z');
    bench(ids.closureC, ids.projectC, 'DURATION_DAYS', 'Start to handover', 'days', 540, '2026-10-20T10:00:00Z');
    bench(ids.closureD, ids.projectD, 'DURATION_DAYS', 'Start to handover', 'days', 610, '2026-11-20T10:00:00Z');
    bench(ids.closureC, ids.projectC, 'NCR_PER_100_DAYS', 'NCRs per 100 days', 'count', 1.2, '2026-10-20T10:00:00Z');
    const lesson = (author, status, title, category, extra = {}) => fill(d, 'kb_lessons', { company_id: c, doc_no: `LL/${T}/${(n += 1)}`, title, category, impact: 'NEGATIVE', what_happened: `${title}: what happened on site.`, recommendation: `${title}: what to do next time.`, author: u(author), status, ...extra });
    ids.lessonQuality = lesson('PCMGR', 'PUBLISHED', 'Test the podium membrane before screed', 'QUALITY', { tags: 'waterproofing, podium', org_project_id: ids.projectC, published_at: '2026-10-25T10:00:00Z' });
    ids.lessonPlanning = lesson('PCMGR', 'PUBLISHED', 'Book the crane before the slab cycle', 'PLANNING', { published_at: '2026-11-25T10:00:00Z' });
    ids.lessonDraft = lesson('PM', 'DRAFT', 'Order the lift rails with the shaft survey', 'PROCUREMENT');
    ids.lessonRejected = lesson('PM', 'REJECTED', 'Keep a spare pump on site', 'EXECUTION', { remarks: 'Say which pump and why.' });
  } finally { d.close(); }
  const l = await as('PM', 'post', '/close/lessons', { projectId: ids.projectA, title: 'Agree the final account before demobilising', category: 'COMMERCIAL', whatHappened: 'The final account dragged on after the site team left.', recommendation: 'Agree the measured quantities with the client before demobilising.' });
  await as('PM', 'post', `/close/lessons/${l.id}/submit`);
  ids.lessonA = l.id;
  ids.closureA = (await as('PM', 'post', '/close/closures', { projectId: ids.projectA })).id;
  return { tag, T, c, u, as, ...ids };
}
