import { authzOf } from '../../platform/authz/index.js';
import { notFound, unprocessable } from '../../platform/http/errors.js';
import { objectTypes } from '../../platform/objects/index.js';
import { workflowOf } from '../../platform/workflow/index.js';
import { isEnabled } from '../core/feature-flags/service.js';

// PACK-41 (ff.msg.pack41): ERP link cards in chat. Four more kinds of record can be linked to a message and previewed on its card: a BOQ line, a drawing, an NCR and an approval
// (a workflow instance); a daily progress report and a purchase order were already linkable. Each preview is checked against the reader's own permission and project scope (a card the
// reader may not open says "Restricted record"). A card whose record is waiting in an approval step that the reader may decide carries Approve and Reject; the decision is the
// workflow engine's own act (every check of the engine applies: the step, the assignee, the four-eyes rule, the limits) and the conversation gets a line saying who decided what.
export const PACK41 = 'ff.msg.pack41';
export const on = (db, actor) => isEnabled(db, PACK41, { companyId: actor.companyId });
const hasTable = (db, name) => Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name));
const scoped = (db, actor, key, row) => authzOf(db).check(actor, key, { companyId: actor.companyId, projectId: row.projectId ?? undefined, siteId: row.siteId ?? undefined }).allowed;
const like = (q) => `%${String(q ?? '').replace(/[%_]/g, '')}%`;

function register(type, def) { if (!objectTypes.get(type)) objectTypes.register({ type, ...def }); }

register('proj_boq_line', {
  label: 'BOQ item', permission: 'proj.version.view', route: (id) => `/proj/boq-reports?line=${id}`,
  row(db, actor, id) { if (!hasTable(db, 'proj_boq_lines')) return null; const r = db.prepare('SELECT id, item_code, description, uom, qty, amount, project_id FROM proj_boq_lines WHERE id = ? AND company_id = ? AND is_active = 1 AND deleted_at IS NULL').get(Number(id), actor.companyId); return r ? { ...r, projectId: r.project_id } : null; },
  access(db, actor, id) { if (!on(db, actor)) return null; const r = this.row(db, actor, id); return r && scoped(db, actor, 'proj.version.view', r) ? { companyId: actor.companyId, projectId: r.projectId, status: null } : null; },
  summary(db, actor, id) { const r = this.row(db, actor, id); return r ? { label: `${r.item_code ?? ''} ${r.description ?? ''}`.trim().slice(0, 120), status: r.uom ? `${r.qty / 1000} ${r.uom}` : null, amount: r.amount ?? null } : null; },
  search(db, actor, q, limit) { if (!on(db, actor) || !hasTable(db, 'proj_boq_lines')) return []; return db.prepare('SELECT id, project_id FROM proj_boq_lines WHERE company_id = ? AND is_active = 1 AND deleted_at IS NULL AND (item_code LIKE ? OR description LIKE ?) ORDER BY id DESC LIMIT ?').all(actor.companyId, like(q), like(q), limit * 3).filter((r) => scoped(db, actor, 'proj.version.view', { projectId: r.project_id })).slice(0, limit).map((r) => ({ id: r.id })); },
});
register('engg_drawing', {
  label: 'Drawing', permission: 'engg.drawing.view', route: (id) => `/engg/drawing?id=${id}`, approvalTarget: 'engg_drawing',
  row(db, actor, id) { if (!hasTable(db, 'engg_drawings')) return null; const r = db.prepare('SELECT id, drawing_no, title, current_revision, register_status, org_project_id FROM engg_drawings WHERE id = ? AND company_id = ? AND is_active = 1 AND deleted_at IS NULL').get(Number(id), actor.companyId); return r ? { ...r, projectId: r.org_project_id } : null; },
  access(db, actor, id) { if (!on(db, actor)) return null; const r = this.row(db, actor, id); return r && scoped(db, actor, 'engg.drawing.view', r) ? { companyId: actor.companyId, projectId: r.projectId, status: r.register_status } : null; },
  summary(db, actor, id) { const r = this.row(db, actor, id); return r ? { label: `${r.drawing_no} ${r.title ?? ''}${r.current_revision ? ` rev ${r.current_revision}` : ''}`.trim(), status: r.register_status } : null; },
  search(db, actor, q, limit) { if (!on(db, actor) || !hasTable(db, 'engg_drawings')) return []; return db.prepare('SELECT id, org_project_id FROM engg_drawings WHERE company_id = ? AND is_active = 1 AND deleted_at IS NULL AND (drawing_no LIKE ? OR title LIKE ?) ORDER BY id DESC LIMIT ?').all(actor.companyId, like(q), like(q), limit * 3).filter((r) => scoped(db, actor, 'engg.drawing.view', { projectId: r.org_project_id })).slice(0, limit).map((r) => ({ id: r.id })); },
});
register('qa_ncr', {
  label: 'NCR', permission: 'qa.ncr.view', route: (id) => `/qa/ncrs?id=${id}`, approvalTarget: 'qa_ncr',
  row(db, actor, id) { if (!hasTable(db, 'qa_ncrs')) return null; const r = db.prepare('SELECT id, doc_no, description, severity, status, org_project_id, org_site_id, workflow_instance_id FROM qa_ncrs WHERE id = ? AND company_id = ? AND is_active = 1 AND deleted_at IS NULL').get(Number(id), actor.companyId); return r ? { ...r, projectId: r.org_project_id, siteId: r.org_site_id } : null; },
  access(db, actor, id) { if (!on(db, actor)) return null; const r = this.row(db, actor, id); return r && scoped(db, actor, 'qa.ncr.view', r) ? { companyId: actor.companyId, projectId: r.projectId, siteId: r.siteId, status: r.status } : null; },
  summary(db, actor, id) { const r = this.row(db, actor, id); return r ? { label: `${r.doc_no ?? `NCR ${r.id}`} ${String(r.description ?? '').slice(0, 80)}`.trim(), status: r.status } : null; },
  instanceOf(db, actor, id) { return this.row(db, actor, id)?.workflow_instance_id ?? null; },
  search(db, actor, q, limit) { if (!on(db, actor) || !hasTable(db, 'qa_ncrs')) return []; return db.prepare('SELECT id, org_project_id, org_site_id FROM qa_ncrs WHERE company_id = ? AND is_active = 1 AND deleted_at IS NULL AND (doc_no LIKE ? OR description LIKE ?) ORDER BY id DESC LIMIT ?').all(actor.companyId, like(q), like(q), limit * 3).filter((r) => scoped(db, actor, 'qa.ncr.view', { projectId: r.org_project_id, siteId: r.org_site_id })).slice(0, limit).map((r) => ({ id: r.id })); },
});
register('wf_instance', {
  label: 'Approval', permission: 'eng.workflow.view', route: (id) => `/workflow/instance?id=${id}`,
  view(db, actor, id) { try { return workflowOf(db).get(actor, Number(id)); } catch { return null; } },
  access(db, actor, id) { if (!on(db, actor)) return null; const i = this.view(db, actor, id); return i ? { companyId: actor.companyId, projectId: i.projectId ?? null, status: i.status } : null; },
  summary(db, actor, id) { const i = this.view(db, actor, id); return i ? { label: `${i.docRef ?? `${i.docType} ${i.docId}`}${i.title ? ` · ${i.title}` : ''}`, status: i.status } : null; },
  instanceOf: (_db, _actor, id) => Number(id),
  search(db, actor, q, limit) { if (!on(db, actor)) return []; return db.prepare("SELECT id FROM wf_instances WHERE company_id = ? AND is_active = 1 AND (doc_ref LIKE ? OR title LIKE ?) ORDER BY id DESC LIMIT ?").all(actor.companyId, like(q), like(q), limit * 3).filter((r) => this.access(db, actor, r.id)).slice(0, limit).map((r) => ({ id: r.id })); },
});

/** The approval a linked record is in: the running instance (by the record's own link to it, or by the document type the record is approved under). */
function runningInstance(db, actor, entity, id) {
  const def = objectTypes.get(entity);
  if (!def) return null;
  const direct = def.instanceOf ? def.instanceOf(db, actor, id) : null;
  if (direct) return db.prepare("SELECT id FROM wf_instances WHERE id = ? AND company_id = ? AND status = 'RUNNING' AND is_active = 1").get(direct, actor.companyId)?.id ?? null;
  const target = def.approvalTarget ?? def.documentType ?? entity;
  return db.prepare("SELECT id FROM wf_instances WHERE company_id = ? AND doc_type = ? AND doc_id = ? AND status = 'RUNNING' AND is_active = 1 ORDER BY id DESC LIMIT 1").get(actor.companyId, target, String(id))?.id ?? null;
}

export function createChatApprovals({ db, base }) {
  const engine = workflowOf(db);
  /** The open step of the linked record that this reader may decide, or null. Asked through the engine, which checks the assignee, delegations and scope. */
  function stepFor(actor, entity, id) {
    if (!on(db, actor)) return null;
    const inst = runningInstance(db, actor, entity, id);
    if (!inst) return null;
    let view;
    try { view = engine.get(actor, inst); } catch { return null; }
    const task = (view.tasks ?? []).find((t) => t.status === 'OPEN' && t.canAct);
    return task ? { taskId: task.id, step: task.step, instanceId: inst } : null;
  }
  /**
   * Decide from a chat card: the reader must be a member of the conversation, the message must link the record, and the engine must let them act on that step.
   * The conversation gets a system line ("approved by …"), which is the thread between the chat and the approval.
   */
  function act(actor, messageId, { entity, id, action, comment }) {
    if (!on(db, actor)) throw notFound('Deciding from a chat card is not switched on for your company.');
    const m = db.prepare('SELECT * FROM msg_messages WHERE id = ? AND company_id = ? AND is_active = 1').get(messageId, actor.companyId);
    if (!m) throw notFound('That message does not exist.');
    const conv = base.internals.must(actor, m.conversation_id); // a member only (404 otherwise)
    const linked = JSON.parse(m.record_links_json || '[]').some((l) => l.entity === entity && String(l.id) === String(id));
    if (!linked) throw unprocessable('That record is not linked to this message.');
    const step = stepFor(actor, entity, id);
    if (!step) throw unprocessable('There is no step of this record for you to decide.');
    const out = engine.act(actor, step.taskId, { action, comment: comment || undefined });
    const label = objectTypes.get(entity)?.summary?.(db, actor, id)?.label ?? `${entity} ${id}`;
    base.internals.systemMessage(conv, actor, `${base.internals.nameOf(actor.companyId, actor.user)} ${action === 'approve' ? 'approved' : 'rejected'} ${label} (step ${step.step}) from this conversation.`);
    return { ...out, taskId: step.taskId, instanceId: step.instanceId };
  }
  return { stepFor, act };
}
