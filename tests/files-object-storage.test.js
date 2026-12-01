// PACK-57: the whole file path on a real object store and a real anti-virus: upload -> ClamAV -> bucket (encrypted) -> signed link,
// proxied or redirected to a presigned link of the bucket. Runs when S3_TEST_ENDPOINT and CLAMAV_TEST_HOST are set (CI: MinIO + ClamAV).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { deflateRawSync, crc32 } from 'node:zlib';
import { mkdtempSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import '../src/server/modules/registry.js';
import { EICAR } from '../src/server/platform/files/scan.js';
import { createS3Storage } from '../src/server/platform/files/s3.js';
import { signRequest } from '../src/server/platform/files/sigv4.js';
import { runtimeOf } from '../src/server/platform/runtime/index.js';
import { setupCompany, startApi } from './helpers.js';

const S3 = process.env.S3_TEST_ENDPOINT ? { endpoint: process.env.S3_TEST_ENDPOINT, accessKeyId: process.env.S3_TEST_ACCESS_KEY, secretAccessKey: process.env.S3_TEST_SECRET_KEY, bucket: process.env.S3_TEST_BUCKET ?? 'erp-contract', sse: process.env.S3_TEST_SSE ?? 'AES256', region: process.env.S3_TEST_REGION ?? 'us-east-1' } : null;
const CLAM = process.env.CLAMAV_TEST_HOST ? { host: process.env.CLAMAV_TEST_HOST, port: process.env.CLAMAV_TEST_PORT ?? '3310' } : null;
const skip = S3 && CLAM ? false : 'needs S3_TEST_ENDPOINT and CLAMAV_TEST_HOST (CI runs MinIO and ClamAV)';
const C = '/api/v1/core';
const pm = { roles: 'PM', user: 'pooja', company: '1' };
const itadm = { roles: 'ITADM', user: 'ishaan', company: '1' };
const json = { 'content-type': 'application/json' };
const key = (n) => ({ 'idempotency-key': `os-${n}-${randomUUID().slice(0, 8)}` });
const sha = (b) => createHash('sha256').update(b).digest('hex');
const pdf = (extra) => Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n% ${extra}\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`);

/**
 * A Word file (a ZIP) whose second entry is the EICAR test string, deflate-compressed. The built-in scanner reads raw bytes and cannot see
 * it; ClamAV unpacks the archive and finds it. This is what a real anti-virus adds.
 */
function docxWithCompressedEicar() {
  const entries = [['[Content_Types].xml', Buffer.from('<?xml version="1.0"?><Types/>'), 0], ['word/payload.bin', Buffer.from(EICAR, 'latin1'), 8]];
  const locals = []; const centrals = []; let offset = 0;
  for (const [name, data, method] of entries) {
    const body = method === 8 ? deflateRawSync(data) : data;
    const n = Buffer.from(name);
    const crc = crc32(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(method, 8); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(body.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(method, 10); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(body.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(offset, 42);
    locals.push(lh, n, body); centrals.push(ch, n);
    offset += 30 + n.length + body.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(2, 8); end.writeUInt16LE(2, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

async function ensureBucket() {
  const url = new URL(`${S3.endpoint}/${S3.bucket}`);
  const res = await fetch(url, { method: 'PUT', headers: signRequest({ method: 'PUT', url, credentials: S3, region: S3.region, payloadHash: sha('') }) });
  const text = await res.text();
  if (res.status !== 200 && !/BucketAlreadyOwnedByYou|BucketAlreadyExists/.test(text)) throw new Error(text);
}

async function setup(extra = {}) {
  await ensureBucket();
  const storage = mkdtempSync(join(tmpdir(), 'erp-os-'));
  const prefix = `api-${randomUUID().slice(0, 8)}`;
  const env = { STORAGE_DRIVER: 's3', S3_ENDPOINT: S3.endpoint, S3_BUCKET: S3.bucket, S3_REGION: S3.region, S3_ACCESS_KEY_ID: S3.accessKeyId, S3_SECRET_ACCESS_KEY: S3.secretAccessKey, S3_SSE: S3.sse, S3_PREFIX: prefix, CLAMAV_HOST: CLAM.host, CLAMAV_PORT: CLAM.port, HEALTH_TOKEN: 'h'.repeat(20), ...extra };
  const api = await startApi(env, { storagePath: storage });
  await setupCompany(api, { company: '1' });
  const doc = (await api.call('POST', `${C}/sample-documents`, { ...pm, headers: { ...key('d'), ...json }, body: { title: 'Drawing transmittal', docDate: '2026-11-15' } })).json.data;
  const upload = (buf, name) => {
    const fd = new FormData();
    fd.append('entity', 'sample_document'); fd.append('entityId', String(doc.id)); fd.append('file', new Blob([buf]), name);
    return api.raw('POST', `${C}/files`, { ...pm, body: fd });
  };
  const bucket = createS3Storage({ ...S3, prefix });
  const done = () => runtimeOf(api.db).jobs.drain();
  const cleanup = async () => { await api.close(); rmSync(storage, { recursive: true, force: true }); };
  return { api, storage, upload, bucket, done, cleanup };
}

test('object storage + ClamAV: a file is scanned by ClamAV, kept encrypted in the bucket (not on disk) and served through the signed link', { skip }, async () => {
  const t = await setup();
  try {
    const body = pdf(`drawing ${randomUUID()}`);
    const up = await t.upload(body, 'GA-drawing.pdf');
    assert.equal(up.status, 201, JSON.stringify(up.json));
    await t.done();
    const id = up.json.data.id;
    const row = t.api.db.prepare('SELECT storage_key, scan_status, sha256 FROM core_files WHERE id = ?').get(id);
    assert.equal(row.scan_status, 'CLEAN');
    const head = await t.bucket.head(row.storage_key);
    assert.equal(head.size, body.length);
    assert.equal(head.sha256, sha(body));
    assert.equal(head.sse, S3.sse, 'encrypted at rest');
    assert.equal(existsSync(join(t.storage, 'files', row.storage_key)), false, 'nothing is stored on the local disk');
    assert.deepEqual(readdirSync(join(t.storage, 'files', '_uploads')), [], 'the temporary upload is removed');

    const link = (await t.api.call('GET', `${C}/files/${id}/url?download=true`, pm)).json.data;
    const got = await t.api.raw('GET', link.url, { user: '', company: '' });
    assert.equal(got.status, 200);
    assert.equal(sha(got.buffer), sha(body));
    const part = await t.api.raw('GET', link.url, { user: '', company: '', headers: { range: 'bytes=0-7' } });
    assert.equal(part.status, 206);
    assert.equal(part.buffer.toString(), '%PDF-1.4');

    const overview = (await t.api.call('GET', `${C}/files/overview`, itadm)).json.data;
    assert.equal(overview.storage, 's3');
    assert.equal(overview.clamAvConnected, true);
    assert.ok(overview.scanners.includes('clamd'));
  } finally { await t.cleanup(); }
});

test('object storage + ClamAV: a compressed EICAR inside a Word file, invisible to the built-in scanner, is found by ClamAV and quarantined in the bucket', { skip }, async () => {
  const t = await setup();
  try {
    const docx = docxWithCompressedEicar();
    assert.equal(docx.includes(Buffer.from(EICAR, 'latin1')), false, 'the raw bytes do not contain the test string');
    const up = await t.upload(docx, 'specification.docx');
    assert.equal(up.status, 201, JSON.stringify(up.json));
    const original = t.api.db.prepare('SELECT storage_key FROM core_files WHERE id = ?').get(up.json.data.id).storage_key;
    await t.done();
    const row = t.api.db.prepare('SELECT storage_key, scan_status, scan_detail FROM core_files WHERE id = ?').get(up.json.data.id);
    assert.equal(row.scan_status, 'INFECTED');
    assert.match(row.scan_detail, /\(clamd\)$/, 'found by ClamAV, not by the built-in scanner');
    assert.match(row.scan_detail, /eicar/i);
    assert.equal(row.storage_key, `quarantine/${original}`);
    assert.equal(await t.bucket.head(original), null, 'moved out of its place');
    assert.equal((await t.bucket.head(row.storage_key)).sse, S3.sse, 'the quarantined copy is encrypted too');
    assert.equal((await t.api.call('GET', `${C}/files/${up.json.data.id}/url`, pm)).status, 409, 'a quarantined file has no download link');
  } finally { await t.cleanup(); }
});

test('object storage: readiness reports the bucket and ClamAV; FILE_DELIVERY=redirect sends the download to a short-lived presigned link', { skip }, async () => {
  const t = await setup({ FILE_DELIVERY: 'redirect' });
  try {
    const ready = await t.api.raw('GET', '/health/ready', { user: '', company: '', headers: { 'x-health-token': 'h'.repeat(20) } });
    assert.equal(ready.status, 200, JSON.stringify(ready.json));
    assert.equal(ready.json.checks.objectStore.status, 'ok');
    assert.match(ready.json.checks.antivirus.detail, /^ClamAV \d/);

    const body = pdf(`redirect ${randomUUID()}`);
    const up = await t.upload(body, 'BOQ.pdf');
    await t.done();
    const link = (await t.api.call('GET', `${C}/files/${up.json.data.id}/url`, pm)).json.data;
    const res = await fetch(`${t.api.base}${link.url}`, { redirect: 'manual' });
    assert.equal(res.status, 302);
    const location = res.headers.get('location');
    assert.ok(location.startsWith(`${S3.endpoint}/${S3.bucket}/`), location);
    assert.match(location, /X-Amz-Expires=(\d|[1-5]\d|60)&/, 'the presigned link lasts at most 60 s');
    const direct = await fetch(location);
    assert.equal(direct.status, 200);
    assert.equal(direct.headers.get('content-type'), 'application/pdf');
    assert.match(direct.headers.get('content-disposition'), /^inline; filename="BOQ.pdf"/);
    assert.equal(sha(Buffer.from(await direct.arrayBuffer())), sha(body));
    const tampered = await fetch(`${t.api.base}${link.url.replace(/sig=[^&]+/, 'sig=AAAA')}`, { redirect: 'manual' });
    assert.equal(tampered.status, 403, 'the application still checks its own link before redirecting');
  } finally { await t.cleanup(); }
});
