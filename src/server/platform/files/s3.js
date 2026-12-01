import { createReadStream as fsReadStream } from 'node:fs';
import { open, rm, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { EMPTY_SHA256, canonicalQuery, presignUrl, sha256Hex, signRequest, uriEncode } from './sigv4.js';

const MiB = 1024 * 1024;
const KEY = /^[A-Za-z0-9_][A-Za-z0-9_\-./]*$/;
const RETRY_STATUS = new Set([429, 500, 502, 503, 504]);
const COPY_LIMIT = 5 * 1024 * MiB; // a single CopyObject copies at most 5 GiB (HARD_CEILING_MB is 2 GiB)

export class S3Error extends Error {
  constructor(message, { status = null, code = null } = {}) {
    super(message);
    this.name = 'S3Error';
    this.status = status;
    this.code = code;
  }
}

const tag = (xml, name) => {
  const m = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(xml);
  return m ? m[1].replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') : null;
};

/** sha256 of a file on disk, read as a stream */
export async function sha256File(path) {
  const hash = createHash('sha256');
  for await (const chunk of fsReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

/**
 * PACK-57 (D-033, ADR-811): the S3-compatible storage adapter. Same contract as the local-disk adapter (storage.js), so the file
 * service, documents, templates, signatures, Excel imports and offline packs do not change; plus what only an object store has:
 *
 *   upload(key, path)      copy a local file in, keeping the source (the local -> bucket migration uses it); returns { size, sha256 }
 *   head(key)              { size, sha256, sse, etag } or null
 *   presignGet(key, opts)  a short-lived link straight to the bucket (FILE_DELIVERY=redirect)
 *   check()                the bucket answers with these credentials (readiness)
 *
 * - Server-side encryption on every write: SSE-S3 (AES256) or SSE-KMS (aws:kms, with an optional key id). The bucket stores nothing
 *   unencrypted; `none` is refused in staging and production by the configuration.
 * - Large files (drawings, videos) above `multipartThreshold` go up as a multipart upload in `partSize` parts, `concurrency` at a time,
 *   each part signed over its own sha256; a failure aborts the upload so no orphaned parts are billed.
 * - The file's sha256 is stored as object metadata (x-amz-meta-sha256) and every request body is signed over its hash.
 * - Transient answers (429, 5xx, a dropped connection) are retried with back-off; a request that cannot be retried fails with S3Error.
 */
export function createS3Storage({
  endpoint = null, publicEndpoint = null, region = 'ap-south-1', bucket, accessKeyId, secretAccessKey, sessionToken = null, prefix = '',
  forcePathStyle = null, sse = 'AES256', kmsKeyId = null, partSize = 16 * MiB, multipartThreshold = 32 * MiB, concurrency = 4,
  retries = 3, timeoutMs = 120_000, fetchImpl = globalThis.fetch, now = () => new Date(),
}) {
  if (!bucket) throw new Error('The S3 storage needs a bucket (S3_BUCKET).');
  if (!accessKeyId || !secretAccessKey) throw new Error('The S3 storage needs S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY.');
  if (partSize < 5 * MiB) throw new Error('An S3 multipart part is at least 5 MB.');
  if (!['AES256', 'aws:kms', 'none'].includes(sse)) throw new Error(`Unknown server-side encryption "${sse}" (AES256, aws:kms or none).`);
  const base = new URL(endpoint ?? `https://s3.${region}.amazonaws.com`);
  const pub = new URL(publicEndpoint ?? base.href);
  const pathStyle = forcePathStyle ?? Boolean(endpoint);
  const credentials = { accessKeyId, secretAccessKey, sessionToken };
  const keyPrefix = prefix ? `${prefix.replace(/^\/+|\/+$/g, '')}/` : '';

  const objectKey = (key) => {
    if (typeof key !== 'string' || !KEY.test(key) || key.split('/').some((part) => part === '..' || part === '.' || part === '')) throw new Error(`Invalid storage key "${key}"`);
    return keyPrefix + key;
  };
  const urlOf = (root, key = null, query = {}) => {
    const u = new URL(root.href);
    const basePath = u.pathname.replace(/\/+$/, '');
    const objectPath = key === null ? '' : `/${uriEncode(objectKey(key), true)}`;
    if (pathStyle) u.pathname = `${basePath}/${bucket}${objectPath}`;
    else {
      u.host = `${bucket}.${u.host}`;
      u.pathname = `${basePath}${objectPath}` || '/';
    }
    for (const [k, v] of Object.entries(query)) u.searchParams.set(k, v);
    u.search = canonicalQuery(u.searchParams);
    return u;
  };
  const sseHeaders = () => {
    if (sse === 'none') return {};
    const h = { 'x-amz-server-side-encryption': sse };
    if (sse === 'aws:kms' && kmsKeyId) h['x-amz-server-side-encryption-aws-kms-key-id'] = kmsKeyId;
    return h;
  };

  async function request({ method, key = null, query = {}, headers = {}, body = null, ok = [200], allow404 = false }) {
    const url = urlOf(base, key, query);
    const payloadHash = body ? sha256Hex(body) : EMPTY_SHA256;
    let lastErr = null;
    for (let attempt = 0; attempt <= retries; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, Math.min(2000, 100 * 2 ** attempt)));
      const signed = signRequest({ method, url, headers, payloadHash, credentials, region, now: now() });
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(new Error(`The object store did not answer within ${timeoutMs / 1000} s`)), timeoutMs);
      let res;
      try {
        res = await fetchImpl(url, { method, headers: signed, body: body ?? undefined, signal: ctrl.signal, redirect: 'manual' });
      } catch (err) {
        clearTimeout(timer);
        lastErr = new S3Error(`The object store is not reachable: ${err.cause?.code ?? err.message}`, { code: 'NETWORK' });
        continue;
      }
      clearTimeout(timer); // headers arrived; a long download keeps streaming
      if (ok.includes(res.status)) return res;
      if (res.status === 404 && allow404) { await res.body?.cancel(); return null; }
      const text = method === 'HEAD' ? '' : await res.text().catch(() => '');
      const err = new S3Error(`The object store refused ${method} ${key ?? bucket}: ${res.status} ${tag(text, 'Code') ?? ''} ${tag(text, 'Message') ?? ''}`.trim(), { status: res.status, code: tag(text, 'Code') });
      if (!RETRY_STATUS.has(res.status)) throw err;
      lastErr = err;
    }
    throw lastErr;
  }
  /** CopyObject and CompleteMultipartUpload can answer 200 with an error in the body */
  const bodyOrError = async (res, what) => {
    const text = await res.text();
    if (/<Error>/.test(text)) throw new S3Error(`${what} failed: ${tag(text, 'Code')} ${tag(text, 'Message') ?? ''}`.trim(), { status: res.status, code: tag(text, 'Code') });
    return text;
  };

  async function putObject(key, buffer, sha256) {
    await request({ method: 'PUT', key, body: buffer, headers: { 'content-type': 'application/octet-stream', 'x-amz-meta-sha256': sha256, ...sseHeaders() } });
  }

  async function multipart(key, path, size, sha256) {
    const created = await request({ method: 'POST', key, query: { uploads: '' }, headers: { 'content-type': 'application/octet-stream', 'x-amz-meta-sha256': sha256, ...sseHeaders() } });
    const uploadId = tag(await created.text(), 'UploadId');
    if (!uploadId) throw new S3Error('The object store did not start the multipart upload.');
    const fh = await open(path, 'r');
    const parts = [];
    try {
      const count = Math.ceil(size / partSize);
      let next = 0;
      let failed = false;
      const worker = async () => {
        while (next < count && !failed) {
          const n = next++;
          const length = Math.min(partSize, size - n * partSize);
          const buf = Buffer.allocUnsafe(length);
          const { bytesRead } = await fh.read(buf, 0, length, n * partSize);
          if (bytesRead !== length) throw new S3Error(`The file changed while it was uploaded (part ${n + 1}).`);
          const res = await request({ method: 'PUT', key, query: { partNumber: String(n + 1), uploadId }, body: buf });
          await res.body?.cancel();
          parts[n] = { n: n + 1, etag: res.headers.get('etag') };
        }
      };
      // every worker stops after the first failure; all of them finish before the upload is aborted and the file closed
      const settled = await Promise.allSettled(Array.from({ length: Math.min(concurrency, count) }, () => worker().catch((err) => { failed = true; throw err; })));
      const firstFailure = settled.find((x) => x.status === 'rejected');
      if (firstFailure) throw firstFailure.reason;
      const xml = `<CompleteMultipartUpload>${parts.map((p) => `<Part><PartNumber>${p.n}</PartNumber><ETag>${p.etag.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}</ETag></Part>`).join('')}</CompleteMultipartUpload>`;
      const done = await request({ method: 'POST', key, query: { uploadId }, body: Buffer.from(xml), headers: { 'content-type': 'application/xml' } });
      await bodyOrError(done, 'Completing the multipart upload');
      return { parts: count };
    } catch (err) {
      await request({ method: 'DELETE', key, query: { uploadId }, ok: [204, 200], allow404: true }).catch(() => {});
      throw err;
    } finally {
      await fh.close();
    }
  }

  const adapter = {
    name: 's3',
    bucket,
    describe: () => ({ driver: 's3', endpoint: base.origin, bucket, region, prefix: keyPrefix || null, sse, pathStyle, partSizeMb: partSize / MiB, multipartThresholdMb: multipartThreshold / MiB }),

    /** Copy a local file into the bucket and keep the source. */
    async upload(key, sourcePath, { sha256 = null } = {}) {
      objectKey(key);
      const { size } = await stat(sourcePath);
      const hash = sha256 ?? await sha256File(sourcePath);
      if (size <= multipartThreshold) {
        const fh = await open(sourcePath, 'r');
        try {
          const buf = Buffer.alloc(size);
          await fh.read(buf, 0, size, 0);
          if (sha256Hex(buf) !== hash) throw new S3Error('The file changed while it was read.');
          await putObject(key, buf, hash);
        } finally { await fh.close(); }
        return { size, sha256: hash, multipart: false };
      }
      const { parts } = await multipart(key, sourcePath, size, hash);
      return { size, sha256: hash, multipart: true, parts };
    },
    /** The contract: move a finished temporary file into storage (the temporary file is gone afterwards). */
    async put(key, sourcePath) {
      await adapter.upload(key, sourcePath);
      await rm(sourcePath, { force: true });
    },
    async putBuffer(key, buffer) {
      const b = Buffer.from(buffer);
      await putObject(key, b, sha256Hex(b));
    },
    /** A readable stream of the object (or of bytes start..end inclusive). A missing object errors with code ENOENT, like the local adapter. */
    createReadStream(key, range = {}) {
      objectKey(key);
      const headers = {};
      if (range.start !== undefined || range.end !== undefined) headers.range = `bytes=${range.start ?? 0}-${range.end ?? ''}`;
      return Readable.from((async function* read() {
        const res = await request({ method: 'GET', key, headers, ok: [200, 206], allow404: true });
        if (!res) throw Object.assign(new Error(`No stored object "${key}"`), { code: 'ENOENT' });
        for await (const chunk of res.body) yield Buffer.from(chunk);
      })(), { objectMode: false });
    },
    async head(key) {
      const res = await request({ method: 'HEAD', key, allow404: true });
      if (!res) return null;
      return {
        size: Number(res.headers.get('content-length')),
        sha256: res.headers.get('x-amz-meta-sha256'),
        sse: res.headers.get('x-amz-server-side-encryption'),
        kmsKeyId: res.headers.get('x-amz-server-side-encryption-aws-kms-key-id'),
        etag: res.headers.get('etag'),
      };
    },
    async size(key) {
      return (await adapter.head(key))?.size ?? null;
    },
    /** Used to quarantine: a server-side copy (the bytes never leave the store), then the original is removed. */
    async move(from, to) {
      const h = await adapter.head(from);
      if (!h) throw Object.assign(new Error(`No stored object "${from}"`), { code: 'ENOENT' });
      if (h.size > COPY_LIMIT) throw new S3Error('Objects over 5 GB cannot be moved with one copy; the file size limit (2 GB) keeps uploads below it.');
      const res = await request({ method: 'PUT', key: to, headers: { 'x-amz-copy-source': `/${bucket}/${uriEncode(objectKey(from), true)}`, 'x-amz-metadata-directive': 'COPY', ...sseHeaders() } });
      await bodyOrError(res, 'Copying the object');
      await adapter.remove(from);
    },
    async remove(key) {
      const res = await request({ method: 'DELETE', key, ok: [200, 204], allow404: true });
      await res?.body?.cancel();
    },
    /** A link straight to the bucket, valid for `expiresIn` seconds; the store answers with the given type and disposition. */
    presignGet(key, { expiresIn = 60, contentType = null, contentDisposition = null } = {}) {
      const query = {};
      if (contentType) query['response-content-type'] = contentType;
      if (contentDisposition) query['response-content-disposition'] = contentDisposition;
      query['response-cache-control'] = 'private, no-store';
      return presignUrl({ method: 'GET', url: urlOf(pub, key, query), expiresIn, credentials, region, now: now() });
    },
    /** Readiness: the bucket exists and these credentials may use it. */
    async check() {
      const res = await request({ method: 'HEAD', ok: [200] });
      await res.body?.cancel();
      return { bucket, endpoint: base.origin };
    },
  };
  return adapter;
}
