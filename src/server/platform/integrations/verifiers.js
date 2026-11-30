// PACK-38: the signature check of an inbound webhook, per provider. Each provider signs in its own way; the connector names its provider
// (config `webhookProvider`) and the matching check is used. All compare in constant time and refuse a missing header.
//   erp       our own scheme: x-signature = HMAC-SHA256 hex over "<x-timestamp>.<raw body>", timestamp within 5 minutes (webhooks.js)
//   razorpay  x-razorpay-signature = HMAC-SHA256 hex over the raw body (the webhook secret); delivery id x-razorpay-event-id
//   meta      x-hub-signature-256 = "sha256=" + HMAC-SHA256 hex over the raw body (the app secret): WhatsApp Cloud API, Facebook, GitHub
//   cashfree  x-webhook-signature = base64 HMAC-SHA256 over "<x-webhook-timestamp><raw body>", timestamp within 5 minutes
// A provider not in this list is refused (no check is guessed). Replay is refused by the delivery id (core_webhook_receipts).
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { WEBHOOK_TOLERANCE_SECONDS, deliveryIdOf, verifyWebhook } from './webhooks.js';

const same = (a, b) => { const x = Buffer.from(String(a ?? ''), 'utf8'); const y = Buffer.from(String(b ?? ''), 'utf8'); return x.length === y.length && x.length > 0 && timingSafeEqual(x, y); };
const hmac = (secret, ...parts) => { const h = createHmac('sha256', secret); for (const p of parts) h.update(p); return h; };
const fresh = (ts, nowMs) => { const n = Number(ts); if (!Number.isFinite(n) || n <= 0) return 'bad_timestamp'; const s = n > 1e12 ? n / 1000 : n; return Math.abs(nowMs / 1000 - s) > WEBHOOK_TOLERANCE_SECONDS ? 'stale_timestamp' : null; };
const bodyHash = (rawBody) => createHash('sha256').update(rawBody ?? '').digest('hex').slice(0, 40);

export const WEBHOOK_PROVIDERS = Object.freeze({
  erp: {
    label: 'This ERP (x-signature over timestamp and body)',
    verify: ({ secret, rawBody, headers, nowMs }) => verifyWebhook({ secret, rawBody, signature: headers['x-signature'], timestamp: headers['x-timestamp'], nowMs }),
    deliveryId: (headers) => deliveryIdOf(headers['x-delivery-id'], headers['x-signature'], headers['x-timestamp']),
  },
  razorpay: {
    label: 'Razorpay (x-razorpay-signature)',
    verify: ({ secret, rawBody, headers }) => { const sig = headers['x-razorpay-signature']; if (!sig) return { ok: false, reason: 'missing_signature' }; return same(String(sig).trim().toLowerCase(), hmac(secret, rawBody).digest('hex')) ? { ok: true } : { ok: false, reason: 'bad_signature' }; },
    deliveryId: (headers, rawBody) => (/^[\w.:-]{1,100}$/.test(headers['x-razorpay-event-id'] ?? '') ? headers['x-razorpay-event-id'] : bodyHash(rawBody)),
  },
  meta: {
    label: 'Meta / WhatsApp Cloud API (x-hub-signature-256)',
    verify: ({ secret, rawBody, headers }) => { const sig = headers['x-hub-signature-256']; if (!sig) return { ok: false, reason: 'missing_signature' }; return same(String(sig).trim().toLowerCase(), `sha256=${hmac(secret, rawBody).digest('hex')}`) ? { ok: true } : { ok: false, reason: 'bad_signature' }; },
    deliveryId: (_headers, rawBody) => bodyHash(rawBody),
  },
  cashfree: {
    label: 'Cashfree (x-webhook-signature with x-webhook-timestamp)',
    verify: ({ secret, rawBody, headers, nowMs }) => {
      const sig = headers['x-webhook-signature']; const ts = headers['x-webhook-timestamp']; if (!sig || !ts) return { ok: false, reason: 'missing_signature' };
      const bad = fresh(ts, nowMs); if (bad) return { ok: false, reason: bad };
      return same(String(sig).trim(), hmac(secret, String(ts), rawBody).digest('base64')) ? { ok: true } : { ok: false, reason: 'bad_signature' };
    },
    deliveryId: (headers, rawBody) => `${headers['x-webhook-timestamp'] ?? ''}-${bodyHash(rawBody)}`.slice(0, 100),
  },
});
/** The headers the providers sign with, to read from a request. */
export const SIGNATURE_HEADERS = ['x-signature', 'x-timestamp', 'x-delivery-id', 'x-razorpay-signature', 'x-razorpay-event-id', 'x-hub-signature-256', 'x-webhook-signature', 'x-webhook-timestamp'];
/** Check a delivery with the provider's own method. */
export function verifyFor(provider, { secret, rawBody, headers, nowMs = Date.now() }) {
  const p = WEBHOOK_PROVIDERS[provider ?? 'erp']; if (!p) return { ok: false, reason: 'unknown_provider' };
  return p.verify({ secret, rawBody, headers, nowMs });
}
export const deliveryIdFor = (provider, headers, rawBody) => (WEBHOOK_PROVIDERS[provider ?? 'erp'] ?? WEBHOOK_PROVIDERS.erp).deliveryId(headers, rawBody);
