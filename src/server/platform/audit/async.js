// PACK-54: the audit trail written through the async data access layer (ADR-809), the same rows and hash chain as writeAudit (index.js)
// on either engine. Called with the transaction handle of the business change, so the audit row exists only if the change commits.
import { currentContext } from '../observability/context.js';
import { GENESIS, hashOf } from './chain.js';
import { diffValues } from './diff.js';

/** The advisory lock key the chain is appended under on PostgreSQL (one appender at a time; SQLite has one writer anyway). */
export const AUDIT_CHAIN_LOCK = 0x45525041; // "ERPA"

export async function writeAuditAsync(t, { entity, entityId, action, oldValues = null, newValues = null, reason = null, actor, correlationId = currentContext()?.correlationId ?? null, companyId = null, onBehalfOf = null }) {
  const row = await t.one(
    `INSERT INTO core_audit_log (entity, entity_id, action, old_values, new_values, reason, actor, correlation_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`,
    [entity, String(entityId), action, oldValues && JSON.stringify(oldValues), newValues && JSON.stringify(newValues), reason, actor, correlationId],
  );
  const ctx = currentContext();
  await t.lock(AUDIT_CHAIN_LOCK);
  const last = await t.one('SELECT seq, hash FROM core_audit_chain ORDER BY seq DESC LIMIT 1');
  const company = companyId ?? ctx?.companyId ?? null;
  const link = {
    seq: (last?.seq ?? 0) + 1,
    company_id: company != null && (await t.one('SELECT 1 AS ok FROM org_companies WHERE id = ?', [company])) ? company : null,
    occurred_at: row.created_at,
    actor_id: ctx?.userId ?? null,
    on_behalf_of: onBehalfOf,
    ip: ctx?.ip ?? null,
    device: ctx?.device ?? null,
    changes_json: JSON.stringify(diffValues(oldValues, newValues)),
  };
  const prev = last?.hash ?? GENESIS;
  const hash = hashOf(prev, row, link);
  await t.query(
    'INSERT INTO core_audit_chain (audit_id, seq, company_id, occurred_at, actor_id, on_behalf_of, ip, device, changes_json, prev_hash, hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [row.id, link.seq, link.company_id, link.occurred_at, link.actor_id, link.on_behalf_of, link.ip, link.device, link.changes_json, prev, hash],
  );
  return row.id;
}
