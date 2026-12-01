// PACK-54: a domain event queued in the transactional outbox through the async data access layer (ADR-809); the envelope is publishEvent's
// (publish.js). Event types that also belong in the security event log are refused here until that log is on the layer too: the modules
// moved so far raise none.
import { randomUUID } from 'node:crypto';
import { SECURITY_EVENTS } from '../audit/security.js';
import { currentContext } from '../observability/context.js';
import { formatTraceparent } from '../observability/tracing.js';
import { EventSchemaError, eventTypes } from './registry.js';

export async function publishEventAsync(t, { type, entity, entityId, version = null, actorId, companyId = null, projectId = null, siteId = null, correlationId = null, data = {}, now = new Date() }) {
  if (SECURITY_EVENTS[type]) throw new Error(`${type} is a security event; raise it with publishEvent until the security event log is on the async layer.`);
  const def = eventTypes.get(type);
  if (def) {
    const problems = eventTypes.validate(type, data);
    if (problems.length) throw new EventSchemaError(type, problems);
  }
  const ctx = currentContext();
  const payload = {
    eventId: randomUUID(), type, version: def ? def.version : 1, entityVersion: version, occurredAt: now.toISOString(),
    companyId, projectId, siteId, entity, entityId: String(entityId), actorId,
    correlationId: correlationId ?? ctx?.correlationId ?? null,
    traceparent: ctx?.span ? formatTraceparent(ctx.span.traceId, ctx.span.spanId) : null,
    data,
  };
  await t.query('INSERT INTO core_outbox (event_type, aggregate_id, payload) VALUES (?, ?, ?)', [type, String(entityId), JSON.stringify(payload)]);
  return payload;
}
