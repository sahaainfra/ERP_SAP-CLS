import { transaction } from '../../platform/db/index.js';
import { publishEvent } from '../../platform/events/index.js';
import { conflict, notFound } from '../../platform/http/errors.js';
import { notificationsOf } from '../../platform/notify/index.js';
import { isEnabled } from '../core/feature-flags/service.js';
import { todayIST } from '../../../shared/dates.js';
import { nowIso } from '../proc/base.js';

/**
 * PACK-69 (ADR-823, ff.bud.pack69): budget control per cost code.
 *  - An approved subcontractor bill (22.05, `bill.sub.approved`) is an actual cost of its project: each line of the bill posts what it adds
 *    this period, against the WBS of its work order line and the cost code of the budget line it belongs to, and consumes the work order's
 *    commitment (12.03) by the same amount. Before PACK-69 nothing consumed the event in the budget, so subcontract cost never reached the
 *    ledger and the work order stayed committed in full.
 *  - The figures per cost code: budget, committed, actual, available and the share used; a commitment or actual that carries no cost code
 *    takes the one of the budget line of its WBS and resource type (or of its WBS alone) when that is unique.
 *  - An alert is raised once when committed plus actual on a cost code crosses 80, 90 or 100 % of its budget (cost with no budget at all is
 *    a 100 % alert); the project manager is told; a manager acknowledges it; it clears itself when the figure falls back below (a revision).
 * Money in paise and percent x 10000 (ADR-14).
 */
export const BUD_CONTROL_FLAG = 'ff.bud.pack69';
export const THRESHOLDS = [80, 90, 100];
const LEVEL = (pctX4, budget, spent) => (budget === 0 ? (spent > 0 ? 'OVER' : 'OK') : pctX4 >= 1_000_000 ? 'OVER' : pctX4 >= 900_000 ? 'WARN' : pctX4 >= 800_000 ? 'WATCH' : 'OK');
const rs = (p) => (p / 100).toFixed(2);
const pct = (x4) => Number((x4 / 10000).toFixed(2));

export function createCostControl({ db, base, ledger }) {
  const { may, need, project, currentOf, projOf } = base;
  const has = (t) => Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(t));
  const on = (companyId) => has('bud_cost_alerts') && isEnabled(db, BUD_CONTROL_FLAG, { companyId });
  const system = (companyId) => ({ user: 'system', companyId, roles: ['SYSTEM'] });

  /** The cost code of a budget line of the WBS and resource type (then of the WBS alone), when there is exactly one. */
  function mapper(budgetId) {
    const byWr = new Map(); const byW = new Map();
    if (budgetId) for (const l of db.prepare("SELECT wbs_id, resource_type, cost_code_id FROM bud_lines WHERE budget_id = ? AND deleted_at IS NULL AND line_kind IN ('DIRECT', 'OVERHEAD') AND cost_code_id IS NOT NULL").all(budgetId)) {
      /** @type {Array<[Map<string, Set<number>>, string]>} */ const keys = [[byWr, `${l.wbs_id ?? 0}:${l.resource_type}`], [byW, `${l.wbs_id ?? 0}`]];
      for (const [m, k] of keys) { if (!m.has(k)) m.set(k, new Set()); m.get(k).add(l.cost_code_id); }
    }
    const one = (s) => (s && s.size === 1 ? [...s][0] : null);
    return (r) => r.cost_code_id ?? (r.wbs_id == null ? null : one(byWr.get(`${r.wbs_id}:${r.resource_type}`)) ?? one(byW.get(`${r.wbs_id}`)));
  }

  /** Budget, committed and actual per cost code of a project (paise); key 0 is "no cost code". */
  function figures(projectId) {
    const cur = currentOf(projectId); const codeOf = mapper(cur?.id); const m = new Map();
    const g = (id) => { const k = id ?? 0; if (!m.has(k)) m.set(k, { costCodeId: id ?? null, budget: 0, committed: 0, actual: 0 }); return m.get(k); };
    if (cur) for (const l of db.prepare("SELECT cost_code_id, amount FROM bud_lines WHERE budget_id = ? AND deleted_at IS NULL AND line_kind IN ('DIRECT', 'OVERHEAD')").all(cur.id)) g(l.cost_code_id).budget += l.amount;
    for (const c of db.prepare("SELECT cost_code_id, wbs_id, resource_type, amount - consumed_amount - released_amount AS open FROM bud_commitments WHERE org_project_id = ? AND deleted_at IS NULL AND status IN ('OPEN', 'PARTIAL')").all(projectId)) g(codeOf(c)).committed += c.open;
    for (const a of db.prepare("SELECT cost_code_id, wbs_id, resource_type, amount FROM bud_actuals WHERE org_project_id = ? AND deleted_at IS NULL AND status = 'POSTED'").all(projectId)) g(codeOf(a)).actual += a.amount;
    return { budget: cur, rows: [...m.values()].map((r) => { const spent = r.committed + r.actual; const x4 = r.budget > 0 ? Math.floor((spent * 1_000_000) / r.budget) : 0; return { ...r, spent, usedX4: x4, level: LEVEL(x4, r.budget, spent) }; }) };
  }

  /** Raise, keep or clear the alerts of a project against its figures. Idempotent: the same figures change nothing. */
  function evaluate(companyId, projectId, trigger = {}) {
    if (!on(companyId) || !projectId) return { raised: 0, cleared: 0 };
    const o = db.prepare('SELECT id, company_id, code FROM org_projects WHERE id = ? AND deleted_at IS NULL').get(Number(projectId)); if (!o || o.company_id !== companyId) return { raised: 0, cleared: 0 };
    const { rows } = figures(o.id); let raised = 0; let cleared = 0; const fresh = [];
    transaction(db, () => {
      for (const r of rows) {
        if (r.costCodeId == null) continue; // "no cost code" is shown in the view; an alert names a cost code
        for (const t of THRESHOLDS) {
          const crossed = r.budget > 0 ? r.usedX4 >= t * 10000 : t === 100 && r.spent > 0;
          const live = db.prepare("SELECT * FROM bud_cost_alerts WHERE company_id = ? AND org_project_id = ? AND cost_code_id = ? AND threshold_pct = ? AND status <> 'CLEARED' AND deleted_at IS NULL").get(companyId, o.id, r.costCodeId, t);
          if (crossed && !live) {
            const id = Number(db.prepare("INSERT INTO bud_cost_alerts (company_id, org_project_id, cost_code_id, threshold_pct, used_pct_x4, budget_paise, committed_paise, actual_paise, trigger_type, trigger_ref, raised_at, project_id, created_by, source_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'system', 'bud.control')")
              .run(companyId, o.id, r.costCodeId, t, r.usedX4, r.budget, r.committed, r.actual, trigger.type ?? null, trigger.ref ?? null, nowIso(), o.id).lastInsertRowid);
            raised += 1; fresh.push({ id, r, t });
          } else if (!crossed && live) {
            db.prepare("UPDATE bud_cost_alerts SET status = 'CLEARED', cleared_at = ?, updated_by = 'system', updated_at = ?, version = version + 1 WHERE id = ?").run(nowIso(), nowIso(), live.id); cleared += 1;
          } else if (crossed && live) db.prepare('UPDATE bud_cost_alerts SET used_pct_x4 = ?, budget_paise = ?, committed_paise = ?, actual_paise = ? WHERE id = ? AND (used_pct_x4 <> ? OR budget_paise <> ? OR committed_paise <> ? OR actual_paise <> ?)').run(r.usedX4, r.budget, r.committed, r.actual, live.id, r.usedX4, r.budget, r.committed, r.actual);
        }
      }
    });
    // only the highest threshold crossed now is told, once per cost code: three messages for one bill help nobody
    const top = new Map(); for (const f of fresh) if (!top.has(f.r.costCodeId) || top.get(f.r.costCodeId).t < f.t) top.set(f.r.costCodeId, f);
    for (const f of top.values()) {
      const code = db.prepare('SELECT code, name FROM fin_cost_codes WHERE id = ?').get(f.r.costCodeId); const label = code ? `${code.code} ${code.name}` : `cost code ${f.r.costCodeId}`;
      const detail = f.r.budget > 0 ? `${label}: committed and spent ₹ ${rs(f.r.spent)} of the budget ₹ ${rs(f.r.budget)} (${pct(f.r.usedX4)} %), past ${f.t} %.` : `${label}: ₹ ${rs(f.r.spent)} committed or spent with no budget.`;
      publishEvent(db, { type: 'bud.cost.threshold_crossed', entity: 'bud_cost_alerts', entityId: String(f.id), actorId: 'system', companyId, projectId: o.id, data: { alertId: f.id, projectId: o.id, costCodeId: f.r.costCodeId, thresholdPct: f.t, usedPct: pct(f.r.usedX4), budget: rs(f.r.budget), committed: rs(f.r.committed), actual: rs(f.r.actual) } });
      const to = [projOf(o.id)?.pm_user].filter(Boolean);
      if (to.length) try { notificationsOf(db).notify({ companyId, templateCode: 'bud.cost.threshold', recipients: to.map((u) => `user:${u}`), data: { ref: o.code, subject: `Budget ${f.t} %: ${label}`, detail, link: `/bud/ledger?projectId=${o.id}` }, link: `/bud/ledger?projectId=${o.id}`, sourceType: 'bud.cost.threshold', sourceId: f.id }); } catch { /* the alert is still recorded */ }
    }
    return { raised, cleared };
  }

  /** `bill.sub.approved`: the bill's lines as actual cost, each consuming its work order line's commitment. */
  function onSubBill(e) {
    const companyId = Number(e.companyId); const d = e.data ?? {}; if (!companyId || !d.billId || !d.projectId || !on(companyId)) return null;
    const lines = db.prepare('SELECT i.line_no, i.wo_line_no, i.description, i.this_qty_th, i.this_amount_paise, w.wbs_id FROM bill_sub_bill_items i JOIN ctr_wo_items w ON w.id = i.wo_item_id WHERE i.bill_id = ? AND i.company_id = ? AND i.this_amount_paise > 0 ORDER BY i.line_no').all(Number(d.billId), companyId);
    if (!lines.length) return null;
    const codeOf = mapper(currentOf(Number(d.projectId))?.id);
    return ledger.actuals.post(system(companyId), {
      projectId: Number(d.projectId), sourceType: 'bill_sub_bills', sourceId: String(d.billId), docRef: d.docNo ?? d.billNo ?? null, vendorRef: d.subcontractorId == null ? null : String(d.subcontractorId), date: d.periodTo ?? todayIST(),
      lines: lines.map((l) => ({ lineId: String(l.line_no), wbsId: l.wbs_id ?? null, costCodeId: codeOf({ cost_code_id: null, wbs_id: l.wbs_id, resource_type: 'SUBCONTRACT' }), resourceType: 'SUBCONTRACT', qty: l.this_qty_th / 1000, amount: l.this_amount_paise / 100, description: l.description, commitment: d.woId ? { sourceType: 'ctr_work_order', sourceId: String(d.woId), lineId: String(l.wo_line_no) } : null })),
    });
  }

  const alertView = (a) => { const c = a.cost_code_id ? db.prepare('SELECT code, name FROM fin_cost_codes WHERE id = ?').get(a.cost_code_id) : null; return { id: a.id, projectId: a.org_project_id, costCodeId: a.cost_code_id, costCode: c ? `${c.code} ${c.name}` : null, thresholdPct: a.threshold_pct, usedPct: pct(a.used_pct_x4), budget: rs(a.budget_paise), committed: rs(a.committed_paise), actual: rs(a.actual_paise), noBudget: a.budget_paise === 0, trigger: a.trigger_type ? { type: a.trigger_type, ref: a.trigger_ref } : null, raisedAt: a.raised_at, status: a.status, acknowledgedBy: a.acknowledged_by, acknowledgedAt: a.acknowledged_at, note: a.ack_note, clearedAt: a.cleared_at, version: a.version }; };
  const gateOn = (actor) => { if (!on(actor.companyId)) throw notFound(`Budget control per cost code is not enabled for your company yet (feature flag ${BUD_CONTROL_FLAG} is OFF).`); };

  return {
    figures, evaluate, onSubBill,
    /** GET /bud/cost-control: the figures per cost code with their level and the alerts in force. */
    view(actor, q) {
      gateOn(actor); const o = project(actor, q.projectId, 'bud.ledger.view', 'bud.ledger.view'); const f = figures(o.id);
      const live = db.prepare("SELECT * FROM bud_cost_alerts WHERE org_project_id = ? AND status <> 'CLEARED' AND deleted_at IS NULL").all(o.id);
      const rows = f.rows.map((r) => { const c = r.costCodeId ? db.prepare('SELECT code, name FROM fin_cost_codes WHERE id = ?').get(r.costCodeId) : null; return { costCodeId: r.costCodeId, costCode: c ? `${c.code} ${c.name}` : null, budget: rs(r.budget), committed: rs(r.committed), actual: rs(r.actual), available: rs(r.budget - r.spent), usedPct: r.budget > 0 ? pct(r.usedX4) : null, level: r.level, openAlerts: live.filter((a) => a.cost_code_id === r.costCodeId && a.status === 'OPEN').length }; })
        .sort((a, b) => (a.costCode ?? '~').localeCompare(b.costCode ?? '~'));
      const sum = (k) => f.rows.reduce((s, r) => s + r[k], 0);
      return { projectId: o.id, projectCode: o.code, budgetDocNo: f.budget?.doc_no ?? null, thresholds: THRESHOLDS, rows, totals: { budget: rs(sum('budget')), committed: rs(sum('committed')), actual: rs(sum('actual')), available: rs(sum('budget') - sum('spent')) }, canAcknowledge: may(actor, 'bud.check.view', o.id) };
    },
    /** GET /bud/cost-alerts: the alerts of a project, newest first. */
    alerts(actor, q) {
      gateOn(actor); const o = project(actor, q.projectId, 'bud.ledger.view', 'bud.ledger.view');
      const st = q.status && ['OPEN', 'ACKNOWLEDGED', 'CLEARED'].includes(q.status) ? q.status : null;
      const rows = db.prepare(`SELECT * FROM bud_cost_alerts WHERE org_project_id = ? AND company_id = ? AND deleted_at IS NULL${st ? ' AND status = ?' : ''} ORDER BY id DESC LIMIT 200`).all(o.id, actor.companyId, ...(st ? [st] : []));
      return { projectId: o.id, rows: rows.map(alertView) };
    },
    /** POST /bud/cost-alerts/:id/acknowledge: a manager of the project has seen it (bud.check.view: the managers who watch the budget check). */
    acknowledge(actor, id, b) {
      gateOn(actor); const a = db.prepare('SELECT * FROM bud_cost_alerts WHERE id = ? AND company_id = ? AND deleted_at IS NULL').get(Number(id), actor.companyId);
      if (!a || !may(actor, 'bud.ledger.view', a.org_project_id)) throw notFound('That budget alert does not exist.');
      need(actor, 'bud.check.view', 'acknowledge a budget alert', a.org_project_id);
      if (a.version !== b.version) throw conflict('The alert changed since you opened it; reload and try again.');
      if (a.status !== 'OPEN') throw conflict(`The alert is ${a.status.toLowerCase()} already.`);
      db.prepare("UPDATE bud_cost_alerts SET status = 'ACKNOWLEDGED', acknowledged_by = ?, acknowledged_at = ?, ack_note = ?, updated_by = ?, updated_at = ?, version = version + 1 WHERE id = ?").run(actor.user, nowIso(), b.note ?? null, actor.user, nowIso(), a.id);
      base.audit(actor, 'bud_cost_alerts', a.id, 'acknowledge', actor.companyId, { oldValues: { status: a.status }, newValues: { status: 'ACKNOWLEDGED', note: b.note ?? null } });
      return alertView(db.prepare('SELECT * FROM bud_cost_alerts WHERE id = ?').get(a.id));
    },
  };
}
