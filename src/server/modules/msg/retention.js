import { createHash } from 'node:crypto';
import { writeAudit } from '../../platform/audit/index.js';
import { authzOf } from '../../platform/authz/index.js';
import { forbidden, notFound } from '../../platform/http/errors.js';
import { createParameterStore, parameterRegistry } from '../../platform/parameters/index.js';
import { todayIST } from '../../../shared/dates.js';
import { isEnabled } from '../core/feature-flags/service.js';

// PACK-43 (ff.msg.pack43): retention by kind of conversation, and the export of one conversation for a dispute.
// - Each kind of conversation may keep its messages for its own number of days (parameter msg.retention_days.<kind>, 0 = follow the company's messaging setting). A project
//   conversation often has to outlive the project (claims, arbitration); a direct chat may go sooner. A conversation under legal hold keeps everything, whatever the setting.
//   Expired messages are removed the way retention always removed them: blanked and marked "deleted by retention", so the thread still shows that something was there.
// - The dispute export is one JSON file of a conversation: its members over time, every message with its edits and deletion marks, reactions, receipts, the record links, the
//   files by name, size and SHA-256 (the files themselves stay in the file service), the legal holds, and a SHA-256 of the whole, so a copy given to a party can be checked later.
//   It needs msg.compliance.export and is written to the audit trail with its hash.
export const PACK43 = 'ff.msg.pack43';
export const KINDS = ['DIRECT', 'GROUP', 'TEAM', 'PROJECT', 'SITE', 'DEPARTMENT', 'RECORD'];
for (const kind of KINDS) {
  const key = `msg.retention_days.${kind.toLowerCase()}`;
  if (!parameterRegistry.get?.(key)) parameterRegistry.define({ key, dataType: 'integer', default: 0, min: 0, max: 36500, scopes: ['system', 'company'], description: `PACK-43: days a ${kind.toLowerCase()} conversation keeps its messages (0 follows the messaging setting; a legal hold keeps everything).` });
}
const iso = () => new Date().toISOString();

/** Remove what the retention of each kind of conversation says has expired, for one company (with the flag on). Returns { kind: count }. */
export function applyTypeRetention(db, companyId) {
  if (!isEnabled(db, PACK43, { companyId })) return {};
  const store = createParameterStore(db);
  const out = {};
  for (const kind of KINDS) {
    const days = Number(store.get(`msg.retention_days.${kind.toLowerCase()}`, { companyId, date: todayIST() }) ?? 0);
    if (!days) continue;
    const cutoff = new Date(Date.now() - days * 86_400_000).toISOString();
    const r = db.prepare(`UPDATE msg_messages SET status = 'DELETED', delete_reason = 'retention', deleted_at = ?, body = '', attachments_json = '[]', record_links_json = '[]', mentions_json = '[]', updated_at = ?
      WHERE company_id = ? AND status = 'ACTIVE' AND kind != 'SYSTEM' AND created_at < ?
        AND conversation_id IN (SELECT id FROM msg_conversations WHERE company_id = ? AND conv_type = ?)
        AND conversation_id NOT IN (SELECT conversation_id FROM msg_holds WHERE released_at IS NULL AND is_active = 1)`).run(iso(), iso(), companyId, cutoff, companyId, kind);
    if (r.changes) out[kind] = Number(r.changes);
  }
  return out;
}

/** The retention in force for each kind, for the settings screen. */
export function retentionByKind(db, companyId) {
  const store = createParameterStore(db);
  return Object.fromEntries(KINDS.map((k) => [k, Number(store.get(`msg.retention_days.${k.toLowerCase()}`, { companyId, date: todayIST() }) ?? 0)]));
}

/** One conversation for a dispute, as a JSON text with its own hash. */
export function disputeExport(db, actor, convId) {
  if (!isEnabled(db, PACK43, { companyId: actor.companyId })) throw notFound('The dispute export is not switched on for your company.');
  if (!authzOf(db).check(actor, 'msg.compliance.export').allowed) throw forbidden('You may not export conversations (permission msg.compliance.export).');
  const c = db.prepare('SELECT * FROM msg_conversations WHERE id = ? AND company_id = ? AND is_active = 1').get(convId, actor.companyId);
  if (!c || c.conv_type === 'EXTERNAL') throw notFound('That conversation does not exist.');
  const messages = db.prepare('SELECT * FROM msg_messages WHERE conversation_id = ? ORDER BY id').all(c.id);
  const ids = messages.map((m) => m.id);
  const inList = ids.length ? `(${ids.map(() => '?').join(',')})` : '(NULL)';
  const fileIds = [...new Set(messages.flatMap((m) => JSON.parse(m.attachments_json || '[]')))];
  const files = fileIds.length ? db.prepare(`SELECT id, original_name, mime, size_bytes, sha256, scan_status, created_by, created_at FROM core_files WHERE company_id = ? AND id IN (${fileIds.map(() => '?').join(',')})`).all(actor.companyId, ...fileIds) : [];
  const body = {
    kind: 'erp.msg.dispute-export', version: 1, exportedAt: iso(), exportedBy: actor.user, company: actor.companyId,
    conversation: { id: c.id, type: c.conv_type, title: c.title, projectId: c.project_id, siteId: c.site_id, createdAt: c.created_at, createdBy: c.created_by },
    members: db.prepare('SELECT user_ref AS user, member_role AS role, joined_at AS joinedAt, left_at AS leftAt FROM msg_members WHERE conversation_id = ? ORDER BY id').all(c.id),
    periods: db.prepare('SELECT user_ref AS user, started_at AS "from", ended_at AS "to" FROM msg_member_periods WHERE conversation_id = ? ORDER BY id').all(c.id),
    messages: messages.map((m) => ({ id: m.id, at: m.created_at, sender: m.sender_ref, kind: m.kind, status: m.status, body: m.body, editedAt: m.edited_at ?? null, deletedAt: m.deleted_at ?? null, deletedBy: m.deleted_by ?? null, deleteReason: m.delete_reason ?? null, replyTo: m.reply_to_id, forwardedFrom: m.forwarded_from_id, attachments: JSON.parse(m.attachments_json || '[]'), records: JSON.parse(m.record_links_json || '[]'), mentions: JSON.parse(m.mentions_json || '[]'), clientId: m.client_id })),
    reactions: ids.length ? db.prepare(`SELECT message_id AS messageId, user_ref AS user, emoji, created_at AS at FROM msg_reactions WHERE message_id IN ${inList} ORDER BY id`).all(...ids) : [],
    receipts: ids.length ? db.prepare(`SELECT message_id AS messageId, user_ref AS user, delivered_at AS deliveredAt, read_at AS readAt FROM msg_receipts WHERE message_id IN ${inList} ORDER BY id`).all(...ids) : [],
    files,
    holds: db.prepare('SELECT id, reason, created_by AS placedBy, created_at AS placedAt, released_at AS releasedAt, released_by AS releasedBy FROM msg_holds WHERE conversation_id = ? ORDER BY id').all(c.id),
  };
  const text = JSON.stringify(body, null, 1);
  const sha256 = createHash('sha256').update(text).digest('hex');
  writeAudit(db, { entity: 'msg_conversations', entityId: c.id, action: 'dispute_export', newValues: { messages: messages.length, files: files.length, sha256 }, actor: actor.user, companyId: actor.companyId });
  return { fileName: `conversation-${c.id}-dispute.json`, text, sha256 };
}
