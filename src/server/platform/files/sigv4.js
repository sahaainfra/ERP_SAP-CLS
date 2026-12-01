import { createHash, createHmac } from 'node:crypto';

/**
 * PACK-57: AWS Signature Version 4 for the S3 API, written against the published algorithm with node:crypto only (no SDK, ADR-811).
 * Works for AWS S3, MinIO, Wasabi and any S3-compatible store that accepts SigV4.
 *
 *   signRequest({ method, url, headers, payloadHash, credentials, region, now })  -> headers to send (adds authorization, x-amz-date, ...)
 *   presignUrl({ method, url, expiresIn, credentials, region, now })              -> a URL anyone can use until it expires
 */

export const UNSIGNED_PAYLOAD = 'UNSIGNED-PAYLOAD';
export const EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

export const sha256Hex = (data) => createHash('sha256').update(data).digest('hex');
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();

/** RFC 3986 encoding as SigV4 wants it: everything but A-Z a-z 0-9 - _ . ~ is percent-encoded; '/' kept when `keepSlash`. */
export function uriEncode(value, keepSlash = false) {
  let out = '';
  for (const byte of Buffer.from(String(value), 'utf8')) {
    const c = String.fromCharCode(byte);
    if (/[A-Za-z0-9\-_.~]/.test(c) || (keepSlash && c === '/')) out += c;
    else out += `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
  }
  return out;
}

/** 20261201T104500Z and 20261201 */
export function amzDate(now = new Date()) {
  const iso = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  return { stamp: iso, day: iso.slice(0, 8) };
}

export function canonicalQuery(searchParams) {
  return [...searchParams.entries()]
    .map(([k, v]) => [uriEncode(k), uriEncode(v)])
    .sort(([a, av], [b, bv]) => (a < b ? -1 : a > b ? 1 : av < bv ? -1 : av > bv ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');
}

function signingKey(secret, day, region, service) {
  return hmac(hmac(hmac(hmac(`AWS4${secret}`, day), region), service), 'aws4_request');
}

function signature({ method, url, headers, payloadHash, credentials, region, service, stamp, day }) {
  const names = Object.keys(headers).map((h) => h.toLowerCase()).sort();
  const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v).trim().replace(/\s+/g, ' ')]));
  const canonical = [
    method,
    // the path is already encoded once by the adapter (S3 does not double-encode)
    url.pathname || '/',
    canonicalQuery(url.searchParams),
    names.map((n) => `${n}:${lower[n]}\n`).join(''),
    names.join(';'),
    payloadHash,
  ].join('\n');
  const scope = `${day}/${region}/${service}/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', stamp, scope, sha256Hex(canonical)].join('\n');
  return { sig: hmac(signingKey(credentials.secretAccessKey, day, region, service), toSign).toString('hex'), scope, signedHeaders: names.join(';') };
}

export function signRequest({ method, url, headers = {}, payloadHash = UNSIGNED_PAYLOAD, credentials, region, service = 's3', now = new Date() }) {
  const { stamp, day } = amzDate(now);
  /** @type {Record<string, string>} */
  const all = { ...headers, host: url.host, 'x-amz-date': stamp, 'x-amz-content-sha256': payloadHash };
  if (credentials.sessionToken) all['x-amz-security-token'] = credentials.sessionToken;
  const { sig, scope, signedHeaders } = signature({ method, url, headers: all, payloadHash, credentials, region, service, stamp, day });
  delete all.host; // fetch sets it
  all.authorization = `AWS4-HMAC-SHA256 Credential=${credentials.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${sig}`;
  return all;
}

export function presignUrl({ method = 'GET', url, expiresIn, credentials, region, service = 's3', now = new Date() }) {
  if (!Number.isInteger(expiresIn) || expiresIn < 1 || expiresIn > 604800) throw new Error('A presigned link lasts 1 second to 7 days.');
  const { stamp, day } = amzDate(now);
  const out = new URL(url);
  out.searchParams.set('X-Amz-Algorithm', 'AWS4-HMAC-SHA256');
  out.searchParams.set('X-Amz-Credential', `${credentials.accessKeyId}/${day}/${region}/${service}/aws4_request`);
  out.searchParams.set('X-Amz-Date', stamp);
  out.searchParams.set('X-Amz-Expires', String(expiresIn));
  out.searchParams.set('X-Amz-SignedHeaders', 'host');
  if (credentials.sessionToken) out.searchParams.set('X-Amz-Security-Token', credentials.sessionToken);
  const { sig } = signature({ method, url: out, headers: { host: out.host }, payloadHash: UNSIGNED_PAYLOAD, credentials, region, service, stamp, day });
  out.searchParams.set('X-Amz-Signature', sig);
  // URLSearchParams would write '+' for a space and leave some characters bare; the query is written with the same RFC 3986 encoding
  // the signature was made over
  out.search = canonicalQuery(out.searchParams);
  return out.toString();
}
