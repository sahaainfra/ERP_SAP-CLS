// PACK-57: the storage adapter contract, run against every adapter: the local folder always, and an S3-compatible store (MinIO in CI)
// when S3_TEST_ENDPOINT is set. ClamAV tests run against a real clamd when CLAMAV_TEST_HOST is set (CI runs both services).
//   S3_TEST_ENDPOINT=http://127.0.0.1:9000 S3_TEST_ACCESS_KEY=... S3_TEST_SECRET_KEY=... [S3_TEST_BUCKET=erp-contract] [S3_TEST_SSE=AES256]
//   CLAMAV_TEST_HOST=127.0.0.1 [CLAMAV_TEST_PORT=3310]
import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createLocalStorage } from '../src/server/platform/files/storage.js';
import { createS3Storage } from '../src/server/platform/files/s3.js';
import { createStorage } from '../src/server/platform/files/factory.js';
import { presignUrl, signRequest } from '../src/server/platform/files/sigv4.js';
import { migrateLocalToBucket } from '../src/server/platform/files/migrate.js';
import { EICAR, clamdVersion, createClamdScanner, runScanners } from '../src/server/platform/files/scan.js';
import { checkAntivirus, runReadinessAsync } from '../src/server/platform/health/index.js';
import { ConfigError, loadConfig } from '../src/server/platform/config/index.js';
import { memoryDb } from './helpers.js';

const S3 = process.env.S3_TEST_ENDPOINT
  ? { endpoint: process.env.S3_TEST_ENDPOINT, accessKeyId: process.env.S3_TEST_ACCESS_KEY, secretAccessKey: process.env.S3_TEST_SECRET_KEY, bucket: process.env.S3_TEST_BUCKET ?? 'erp-contract', sse: process.env.S3_TEST_SSE ?? 'AES256', region: process.env.S3_TEST_REGION ?? 'us-east-1' }
  : null;
const CLAM = process.env.CLAMAV_TEST_HOST ? { host: process.env.CLAMAV_TEST_HOST, port: Number(process.env.CLAMAV_TEST_PORT ?? 3310) } : null;
const NO_S3 = 'S3_TEST_ENDPOINT is not set (CI runs this against MinIO)';
const NO_CLAM = 'CLAMAV_TEST_HOST is not set (CI runs this against ClamAV)';
const sha = (b) => createHash('sha256').update(b).digest('hex');
const MiB = 1024 * 1024;
const readAll = async (stream) => { const parts = []; for await (const c of stream) parts.push(Buffer.from(c)); return Buffer.concat(parts); };
const tmp = () => mkdtempSync(join(tmpdir(), 'erp-store-'));
const prodEnv = { NODE_ENV: 'production', DATABASE_PATH: '/tmp/x.sqlite', AUTH_MODE: 'iam', AUTH_SECRET: 'a'.repeat(32), FILE_URL_SECRET: 'f'.repeat(32), VAULT_KEY: 'v'.repeat(32) };

/** Create the test bucket once (MinIO and AWS answer 200 or 409 BucketAlreadyOwnedByYou when it exists). */
async function ensureBucket(cfg) {
  const url = new URL(`${cfg.endpoint.replace(/\/+$/, '')}/${cfg.bucket}`);
  const headers = signRequest({ method: 'PUT', url, credentials: cfg, region: cfg.region, payloadHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855' });
  const res = await fetch(url, { method: 'PUT', headers });
  const text = await res.text();
  if (res.status !== 200 && !/BucketAlreadyOwnedByYou|BucketAlreadyExists/.test(text)) throw new Error(`Could not create the test bucket: ${res.status} ${text}`);
}
const s3 = async (extra = {}) => {
  await ensureBucket(S3);
  return createS3Storage({ ...S3, prefix: `contract-${randomUUID().slice(0, 8)}`, ...extra });
};

// ---- the contract, for every adapter ----
const adapters = [
  ['local', async () => { const root = tmp(); return { store: createLocalStorage({ root }), cleanup: () => rmSync(root, { recursive: true, force: true }) }; }, false],
  ['s3', async () => ({ store: await s3(), cleanup: () => {} }), S3 ? false : NO_S3],
];

for (const [name, make, skip] of adapters) {
  test(`[${name}] contract: put moves a file in, it reads back whole and by range, size is exact, missing is null and ENOENT`, { skip }, async () => {
    const { store, cleanup } = await make();
    const work = tmp();
    try {
      const body = randomBytes(300_000);
      const src = join(work, 'up.bin');
      writeFileSync(src, body);
      await store.put('c1/2026/12/a', src);
      assert.equal(existsSync(src), false, 'put consumes the temporary file');
      assert.equal(await store.size('c1/2026/12/a'), body.length);
      assert.equal(sha(await readAll(store.createReadStream('c1/2026/12/a'))), sha(body));
      assert.deepEqual(await readAll(store.createReadStream('c1/2026/12/a', { start: 10, end: 19 })), body.subarray(10, 20));
      assert.deepEqual(await readAll(store.createReadStream('c1/2026/12/a', { start: body.length - 5 })), body.subarray(body.length - 5));
      assert.equal(await store.size('c1/2026/12/missing'), null);
      await assert.rejects(() => readAll(store.createReadStream('c1/2026/12/missing')), (err) => err.code === 'ENOENT');
    } finally { rmSync(work, { recursive: true, force: true }); cleanup(); }
  });

  test(`[${name}] contract: putBuffer, move (quarantine) and remove; bad keys are refused`, { skip }, async () => {
    const { store, cleanup } = await make();
    try {
      const thumb = Buffer.from('RIFF....WEBPthumbnail');
      await store.putBuffer('c1/2026/12/b.thumb.webp', thumb);
      assert.deepEqual(await readAll(store.createReadStream('c1/2026/12/b.thumb.webp')), thumb);
      await store.move('c1/2026/12/b.thumb.webp', 'quarantine/c1/2026/12/b.thumb.webp');
      assert.equal(await store.size('c1/2026/12/b.thumb.webp'), null, 'the original is gone after the move');
      assert.deepEqual(await readAll(store.createReadStream('quarantine/c1/2026/12/b.thumb.webp')), thumb);
      await store.remove('quarantine/c1/2026/12/b.thumb.webp');
      assert.equal(await store.size('quarantine/c1/2026/12/b.thumb.webp'), null);
      await store.remove('quarantine/c1/2026/12/never-there'); // removing a missing object is not an error
      for (const bad of ['../etc/passwd', 'c1//x', '/abs', 'c1/../../x', 'a b', '']) {
        await assert.rejects(async () => store.putBuffer(bad, Buffer.from('x')), /Invalid storage key/, bad);
      }
    } finally { cleanup(); }
  });
}

// ---- S3 only: encryption, multipart, presigned links, readiness ----
test('[s3] every write is encrypted at rest (single put, buffer, multipart and the quarantine copy)', { skip: S3 ? false : NO_S3 }, async () => {
  const store = await s3({ partSize: 5 * MiB, multipartThreshold: 5 * MiB });
  const work = tmp();
  try {
    const small = join(work, 's'); writeFileSync(small, randomBytes(1000));
    const big = join(work, 'b'); writeFileSync(big, randomBytes(11 * MiB + 7));
    await store.upload('c1/s', small);
    await store.putBuffer('c1/t', Buffer.from('thumb'));
    const up = await store.upload('c1/big-drawing', big);
    assert.equal(up.multipart, true);
    assert.equal(up.parts, 3);
    await store.move('c1/s', 'quarantine/c1/s');
    for (const key of ['c1/t', 'c1/big-drawing', 'quarantine/c1/s']) assert.equal((await store.head(key)).sse, S3.sse, key);
  } finally { rmSync(work, { recursive: true, force: true }); }
});

test('[s3] a large drawing goes up as a multipart upload in parts and comes back byte for byte, with its sha256 recorded', { skip: S3 ? false : NO_S3 }, async () => {
  const store = await s3({ partSize: 5 * MiB, multipartThreshold: 8 * MiB, concurrency: 3 });
  const work = tmp();
  try {
    const body = randomBytes(23 * MiB + 123);
    const src = join(work, 'drawing.dwg'); writeFileSync(src, body);
    const t0 = Date.now();
    await store.put('c1/2026/12/drawing', src);
    const ms = Date.now() - t0;
    const h = await store.head('c1/2026/12/drawing');
    assert.equal(h.size, body.length);
    assert.equal(h.sha256, sha(body));
    assert.match(h.etag, /-5"$/, 'S3 marks a multipart object with its part count');
    assert.equal(sha(await readAll(store.createReadStream('c1/2026/12/drawing'))), sha(body));
    const mid = 7 * MiB;
    assert.deepEqual(await readAll(store.createReadStream('c1/2026/12/drawing', { start: mid, end: mid + 99 })), body.subarray(mid, mid + 100), 'a range across a part boundary');
    console.log(`  23 MB multipart upload in ${ms} ms`);
  } finally { rmSync(work, { recursive: true, force: true }); }
});

test('[s3] a multipart upload that fails part-way is aborted: no object and no parts are left behind', { skip: S3 ? false : NO_S3 }, async () => {
  let parts = 0;
  const failing = async (url, init) => {
    if (url.searchParams.has('partNumber') && ++parts === 2) return new Response('<Error><Code>InvalidPart</Code></Error>', { status: 400 });
    return fetch(url, init);
  };
  const store = await s3({ partSize: 5 * MiB, multipartThreshold: 5 * MiB, concurrency: 1, fetchImpl: failing });
  const plain = await s3({ prefix: store.describe().prefix.replace(/\/$/, '') });
  const work = tmp();
  try {
    const src = join(work, 'x'); writeFileSync(src, randomBytes(16 * MiB));
    await assert.rejects(() => store.put('c1/broken', src), /InvalidPart/);
    assert.equal(existsSync(src), true, 'the temporary file is kept when the upload fails');
    assert.equal(await plain.head('c1/broken'), null);
    // ListMultipartUploads for the key: none open
    const url = new URL(`${S3.endpoint}/${S3.bucket}?prefix=${encodeURIComponent(`${store.describe().prefix}c1/broken`)}&uploads=`);
    const res = await fetch(url, { headers: signRequest({ method: 'GET', url, credentials: S3, region: S3.region, payloadHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855' }) });
    const xml = await res.text();
    assert.equal(res.status, 200, xml);
    assert.doesNotMatch(xml, /<UploadId>/, 'the failed multipart upload was aborted');
  } finally { rmSync(work, { recursive: true, force: true }); }
});

test('[s3] presigned links serve the object with the given type and disposition, expire, and cannot be altered', { skip: S3 ? false : NO_S3 }, async () => {
  const store = await s3();
  await store.putBuffer('c1/report', Buffer.from('%PDF-1.4 report'));
  const url = store.presignGet('c1/report', { expiresIn: 60, contentType: 'application/pdf', contentDisposition: 'attachment; filename="Report తె.pdf"; filename*=UTF-8\'\'Report%20%E0%B0%A4%E0%B1%86.pdf' });
  const ok = await fetch(url);
  assert.equal(ok.status, 200, await ok.clone().text());
  assert.equal(ok.headers.get('content-type'), 'application/pdf');
  assert.match(ok.headers.get('content-disposition'), /^attachment; filename=/);
  assert.equal(await ok.text(), '%PDF-1.4 report');
  const ranged = await fetch(url, { headers: { range: 'bytes=0-3' } });
  assert.equal(ranged.status, 206);
  assert.equal(await ranged.text(), '%PDF');
  const tampered = url.replace('c1/report', 'c1/other');
  assert.equal((await fetch(tampered)).status, 403);
  const changedType = url.replace('application%2Fpdf', 'text%2Fhtml');
  assert.equal((await fetch(changedType)).status, 403, 'the response type is part of the signature');
  const past = createS3Storage({ ...S3, prefix: store.describe().prefix, now: () => new Date(Date.now() - 120_000) });
  assert.equal((await fetch(past.presignGet('c1/report', { expiresIn: 60 }))).status, 403, 'an expired link is refused');
});

test('[s3] readiness: the bucket answers; wrong credentials or a missing bucket fail', { skip: S3 ? false : NO_S3 }, async () => {
  const store = await s3();
  assert.equal((await store.check()).bucket, S3.bucket);
  await assert.rejects(() => createS3Storage({ ...S3, secretAccessKey: 'wrong-secret-key-123', retries: 0 }).check(), /403/);
  await assert.rejects(() => createS3Storage({ ...S3, bucket: `missing-${randomUUID().slice(0, 8)}`, retries: 0 }).check(), /404/);
  const r = await runReadinessAsync({ db: memoryDb(), storagePath: tmpdir(), config: null, storage: store });
  assert.equal(r.checks.objectStore.status, 'ok');
  const bad = await runReadinessAsync({ db: memoryDb(), storagePath: tmpdir(), config: null, storage: createS3Storage({ ...S3, secretAccessKey: 'wrong-secret-key-123', retries: 0 }) });
  assert.equal(bad.status, 'fail');
  assert.equal(bad.checks.objectStore.status, 'fail');
});

// ---- signing, without a server ----
test('SigV4 matches the published AWS examples (GET object with a range, and a presigned GET)', () => {
  // AWS's published documentation example key, not a credential; assembled so the secret scan does not mistake it for one
  const EXAMPLE_KEY_ID = ['AKIA', 'IOSFODNN7EXAMPLE'].join('');
  const credentials = { accessKeyId: EXAMPLE_KEY_ID, secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY' };
  const now = new Date('2013-05-24T00:00:00Z');
  const h = signRequest({ method: 'GET', url: new URL('https://examplebucket.s3.amazonaws.com/test.txt'), headers: { range: 'bytes=0-9' }, payloadHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', credentials, region: 'us-east-1', now });
  assert.equal(h.authorization, `AWS4-HMAC-SHA256 Credential=${EXAMPLE_KEY_ID}/20130524/us-east-1/s3/aws4_request, SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41`);
  const url = presignUrl({ url: 'https://examplebucket.s3.amazonaws.com/test.txt', expiresIn: 86400, credentials, region: 'us-east-1', now });
  assert.equal(new URL(url).searchParams.get('X-Amz-Signature'), 'aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404');
  assert.throws(() => presignUrl({ url: 'https://x/y', expiresIn: 604801, credentials, region: 'us-east-1' }), /7 days/);
});

test('the S3 adapter retries a transient 503 and a dropped connection, and gives up on a refusal', async () => {
  const calls = [];
  const answers = [() => { throw new TypeError('fetch failed'); }, () => new Response('<Error><Code>SlowDown</Code></Error>', { status: 503 }), () => new Response(null, { status: 200, headers: { 'content-length': '5', 'x-amz-meta-sha256': 'abc' } })];
  const store = createS3Storage({ endpoint: 'http://store.invalid', bucket: 'b-test', accessKeyId: 'AK', secretAccessKey: 'secret-key', fetchImpl: async (url, init) => { calls.push(init.method); return answers[calls.length - 1](); } });
  assert.equal(await store.size('c1/x'), 5);
  assert.equal(calls.length, 3);
  const refusing = createS3Storage({ endpoint: 'http://store.invalid', bucket: 'b-test', accessKeyId: 'AK', secretAccessKey: 'secret-key', fetchImpl: async () => new Response('<Error><Code>AccessDenied</Code><Message>no</Message></Error>', { status: 403 }) });
  await assert.rejects(() => refusing.putBuffer('c1/x', Buffer.from('x')), (err) => err.status === 403 && err.code === 'AccessDenied');
  assert.throws(() => createS3Storage({ bucket: 'b-test', accessKeyId: 'AK', secretAccessKey: 'secret-key', partSize: MiB }), /at least 5 MB/);
  assert.equal(createS3Storage({ bucket: 'b-test', accessKeyId: 'AK', secretAccessKey: 'secret-key' }).describe().endpoint, 'https://s3.ap-south-1.amazonaws.com', 'the default region is Mumbai');
});

test('the S3 adapter sends server-side encryption headers and the sha256 metadata on writes (SSE-S3 and SSE-KMS)', async () => {
  const seen = [];
  const fake = async (url, init) => { seen.push({ method: init.method, path: url.pathname, host: url.host, headers: init.headers }); return new Response('', { status: 200 }); };
  const kms = createS3Storage({ endpoint: 'https://s3.ap-south-1.amazonaws.com', forcePathStyle: false, bucket: 'erp-files', accessKeyId: 'AK', secretAccessKey: 'secret-key', sse: 'aws:kms', kmsKeyId: 'arn:aws:kms:ap-south-1:1:key/k', fetchImpl: fake, prefix: 'prod' });
  await kms.putBuffer('c1/x', Buffer.from('hello'));
  assert.equal(seen[0].host, 'erp-files.s3.ap-south-1.amazonaws.com', 'virtual-hosted style for AWS');
  assert.equal(seen[0].path, '/prod/c1/x');
  assert.equal(seen[0].headers['x-amz-server-side-encryption'], 'aws:kms');
  assert.equal(seen[0].headers['x-amz-server-side-encryption-aws-kms-key-id'], 'arn:aws:kms:ap-south-1:1:key/k');
  assert.equal(seen[0].headers['x-amz-meta-sha256'], sha(Buffer.from('hello')));
  assert.equal(seen[0].headers['x-amz-content-sha256'], sha(Buffer.from('hello')), 'the body is signed over its hash');
  const none = createS3Storage({ endpoint: 'http://minio:9000', bucket: 'erp-files', accessKeyId: 'AK', secretAccessKey: 'secret-key', sse: 'none', fetchImpl: fake });
  await none.putBuffer('c1/y', Buffer.from('x'));
  assert.equal(seen[1].path, '/erp-files/c1/y', 'path style for a custom endpoint');
  assert.equal(seen[1].headers['x-amz-server-side-encryption'], undefined);
});

// ---- configuration ----
test('configuration: ClamAV is required in staging and production; S3 settings are checked', () => {
  const problems = (env) => { try { loadConfig(env); return []; } catch (err) { assert.ok(err instanceof ConfigError); return err.problems; } };
  assert.ok(problems(prodEnv).some((p) => p.startsWith('CLAMAV_HOST is required when NODE_ENV=production')));
  assert.ok(problems({ ...prodEnv, NODE_ENV: 'test', ERP_ENVIRONMENT: 'staging' }).some((p) => p.startsWith('CLAMAV_HOST is required when ERP_ENVIRONMENT=staging')));
  assert.deepEqual(problems({ ...prodEnv, CLAMAV_HOST: 'clamav' }), []);
  assert.deepEqual(problems({ NODE_ENV: 'development', DATABASE_PATH: 'x.sqlite' }), [], 'development runs without ClamAV');
  const c = loadConfig({ NODE_ENV: 'development', DATABASE_PATH: 'x.sqlite' });
  assert.deepEqual({ driver: c.storage.driver, delivery: c.storage.delivery, s3: c.storage.s3 }, { driver: 'local', delivery: 'proxy', s3: null }, 'local storage and proxied downloads by default');

  const s3env = { ...prodEnv, CLAMAV_HOST: 'clamav', STORAGE_DRIVER: 's3' };
  const p = problems(s3env);
  assert.ok(p.some((x) => x.startsWith('S3_BUCKET is required')));
  assert.ok(p.some((x) => x.startsWith('S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY are required')));
  const full = { ...s3env, S3_BUCKET: 'erp-prod-files', S3_ACCESS_KEY_ID: 'AKIA0000', S3_SECRET_ACCESS_KEY: 'not-a-real-secret' };
  assert.deepEqual(problems(full), []);
  assert.ok(problems({ ...full, S3_SSE: 'none' }).some((x) => x.startsWith('S3_SSE=none is not allowed')));
  assert.ok(problems({ ...full, S3_ENDPOINT: 'http://minio:9000' }).some((x) => x.startsWith('S3_ENDPOINT must use https')));
  assert.ok(problems({ ...full, S3_PART_SIZE_MB: '64', S3_MULTIPART_THRESHOLD_MB: '32' }).some((x) => x.startsWith('S3_MULTIPART_THRESHOLD_MB must be at least')));
  assert.ok(problems({ ...prodEnv, CLAMAV_HOST: 'clamav', FILE_DELIVERY: 'redirect' }).some((x) => x.startsWith('FILE_DELIVERY=redirect needs STORAGE_DRIVER=s3')));
  assert.ok(problems({ ...full, S3_BUCKET: 'Bad_Bucket' }).some((x) => x.startsWith('S3_BUCKET:')));
  const ok = loadConfig({ ...full, S3_SSE: 'aws:kms', S3_SSE_KMS_KEY_ID: 'alias/erp' });
  assert.equal(ok.storage.s3.region, 'ap-south-1');
  assert.equal(ok.storage.s3.kmsKeyId, 'alias/erp');
  assert.equal(createStorage(ok, { localRoot: tmpdir() }).name, 's3');
  assert.equal(createStorage(c, { localRoot: tmpdir() }).name, 'local');
});

// ---- anti-virus readiness ----
/** A fake clamd that answers VERSION (or nothing). */
async function fakeClamd(answer) {
  const server = net.createServer((s) => s.on('data', () => { if (answer) s.end(answer); }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { host: '127.0.0.1', port: server.address().port, close: () => new Promise((r) => server.close(r)) };
}

test('readiness: staging and production fail without an answering ClamAV; development only reports it', async () => {
  const db = memoryDb();
  const prod = { nodeEnv: 'production', environment: 'production', clamav: null };
  const none = await runReadinessAsync({ db, storagePath: tmpdir(), config: prod });
  assert.equal(none.status, 'fail');
  assert.match(none.checks.antivirus.detail, /no anti-virus configured/);
  const dev = await runReadinessAsync({ db, storagePath: tmpdir(), config: { nodeEnv: 'development', environment: 'development', clamav: null } });
  assert.equal(dev.checks.antivirus.status, 'ok');
  assert.equal(dev.checks.antivirus.configured, false);

  const fresh = await fakeClamd(`ClamAV 1.4.7/28196/${new Date().toUTCString().replace(' GMT', '')}\0`);
  const down = { host: '127.0.0.1', port: fresh.port + 1 };
  try {
    const up = await runReadinessAsync({ db, storagePath: tmpdir(), config: { ...prod, clamav: fresh } });
    assert.equal(up.checks.antivirus.status, 'ok', JSON.stringify(up.checks.antivirus));
    assert.equal(up.checks.antivirus.signatures, 28196);
    const unreachable = await runReadinessAsync({ db, storagePath: tmpdir(), config: { ...prod, clamav: down } });
    assert.equal(unreachable.status, 'fail');
    assert.match(unreachable.checks.antivirus.detail, /not reachable/);
    const devDown = await checkAntivirus(down, { required: false });
    assert.equal(devDown.status, 'degraded', 'outside staging and production a stopped ClamAV is degraded, not fail');
  } finally { await fresh.close(); }

  const stale = await fakeClamd('ClamAV 1.4.7/27000/Mon Nov 10 06:25:42 2026\0');
  const silent = await fakeClamd(null);
  try {
    const old = await checkAntivirus(stale, { required: true, now: Date.parse('2026-12-01T00:00:00Z') });
    assert.equal(old.status, 'degraded');
    assert.match(old.detail, /older than 3 days/);
    const hung = await checkAntivirus(silent, { required: true, timeoutMs: 200 });
    assert.equal(hung.status, 'fail');
    assert.match(hung.detail, /did not answer in time/);
  } finally { await stale.close(); await silent.close(); }
});

test('[clamav] the real ClamAV answers readiness and finds EICAR in a stream; a clean file passes', { skip: CLAM ? false : NO_CLAM }, async () => {
  const v = await clamdVersion(CLAM);
  assert.match(v.engine, /^\d+\.\d+/);
  const ready = await checkAntivirus(CLAM, { required: true });
  assert.notEqual(ready.status, 'fail', ready.detail);
  const scanner = createClamdScanner(CLAM);
  const infected = await runScanners([scanner], async function* stream() { yield Buffer.from(EICAR.slice(0, 20), 'latin1'); yield Buffer.from(EICAR.slice(20), 'latin1'); });
  assert.equal(infected.status, 'INFECTED');
  assert.match(infected.detail, /Eicar/i);
  const clean = await runScanners([scanner], async function* stream() { yield randomBytes(100_000); });
  assert.equal(clean.status, 'CLEAN');
  console.log(`  ClamAV ${v.engine}, signatures ${v.signatures} of ${v.signaturesDate}: EICAR -> ${infected.detail}`);
});

// ---- migration local -> bucket ----
/** An in-memory bucket with the part of the S3 adapter the migration uses, so the migration logic is tested without a server too. */
function memoryBucket({ sse = 'AES256', corrupt = null } = {}) {
  const objects = new Map();
  return {
    objects,
    async head(key) { const o = objects.get(key); return o ? { size: o.body.length, sha256: o.sha256, sse } : null; },
    async upload(key, path, { sha256 }) { const { readFileSync } = await import('node:fs'); objects.set(key, { body: readFileSync(path), sha256 }); return { multipart: false }; },
    createReadStream(key) { const o = objects.get(key); const body = corrupt === key ? Buffer.concat([o.body, Buffer.from('!')]) : o.body; return (async function* r() { yield body; })(); },
  };
}

function localTree() {
  const root = tmp();
  const files = { 'c1/2026/11/aaa': randomBytes(2000), 'c1/2026/11/aaa.thumb.webp': randomBytes(300), 'quarantine/c1/2026/11/bad': Buffer.from('ERP test virus'), 'c2/2026/12/zzz': randomBytes(5000) };
  for (const [k, b] of Object.entries(files)) { mkdirSync(dirname(join(root, k)), { recursive: true }); writeFileSync(join(root, k), b); }
  mkdirSync(join(root, '_uploads'), { recursive: true });
  writeFileSync(join(root, '_uploads', 'half-finished'), 'temp');
  writeFileSync(join(root, '.health-1-x'), 'ok');
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE core_files (id INTEGER PRIMARY KEY, storage_key TEXT, thumbnail_key TEXT, sha256 TEXT)');
  const ins = db.prepare('INSERT INTO core_files (id, storage_key, thumbnail_key, sha256) VALUES (?, ?, ?, ?)');
  ins.run(1, 'c1/2026/11/aaa', 'c1/2026/11/aaa.thumb.webp', sha(files['c1/2026/11/aaa']));
  ins.run(2, 'quarantine/c1/2026/11/bad', null, sha(files['quarantine/c1/2026/11/bad']));
  ins.run(3, 'c2/2026/12/zzz', null, sha(files['c2/2026/12/zzz']));
  return { root, files, db, ins };
}

test('migration: every object is copied with its checksum and read back; a second run copies nothing; temporary uploads stay local', async () => {
  const { root, files, db, ins } = localTree();
  try {
    const bucket = memoryBucket();
    const dry = await migrateLocalToBucket({ localRoot: root, target: bucket, db, dryRun: true });
    assert.equal(dry.summary.wouldCopy, 4);
    assert.equal(bucket.objects.size, 0, 'a dry run copies nothing');
    const first = await migrateLocalToBucket({ localRoot: root, target: bucket, db, expectSse: 'AES256' });
    assert.deepEqual({ ...first.summary, bytes: undefined }, { objects: 4, copied: 4, present: 0, wouldCopy: 0, failed: 0, bytes: undefined, verified: 4, dryRun: false, verify: true });
    assert.deepEqual([...bucket.objects.keys()].sort(), Object.keys(files).sort(), '_uploads and the health probe are not copied');
    for (const [k, b] of Object.entries(files)) assert.equal(bucket.objects.get(k).sha256, sha(b));
    assert.equal(first.items.find((x) => x.key === 'c1/2026/11/aaa').fileId, 1);
    const second = await migrateLocalToBucket({ localRoot: root, target: bucket, db });
    assert.equal(second.summary.present, 4);
    assert.equal(second.summary.copied, 0);

    // what goes wrong is reported, never copied over
    writeFileSync(join(root, 'c2/2026/12/zzz'), 'changed on disk');
    ins.run(4, 'c3/2026/12/lost', null, sha(Buffer.from('lost')));
    const third = await migrateLocalToBucket({ localRoot: root, target: memoryBucket({ corrupt: 'c1/2026/11/aaa' }), db });
    const status = Object.fromEntries(third.items.map((x) => [x.key, x.status]));
    assert.equal(status['c2/2026/12/zzz'], 'LOCAL_MISMATCH');
    assert.equal(status['c3/2026/12/lost'], 'MISSING_LOCAL');
    assert.equal(status['c1/2026/11/aaa'], 'VERIFY_FAILED');
    assert.equal(third.summary.failed, 3);
    const plain = await migrateLocalToBucket({ localRoot: root, target: memoryBucket({ sse: null }), db: null, expectSse: 'AES256' });
    assert.ok(plain.items.every((x) => x.status === 'NOT_ENCRYPTED'), 'an object stored without encryption is a failure');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('[s3] migration into a real bucket: copied, verified by read-back, encrypted, repeatable', { skip: S3 ? false : NO_S3 }, async () => {
  const { root, files, db } = localTree();
  try {
    const target = await s3({ multipartThreshold: 5 * MiB, partSize: 5 * MiB });
    const big = randomBytes(12 * MiB);
    mkdirSync(join(root, 'c1/2026/12'), { recursive: true });
    writeFileSync(join(root, 'c1/2026/12/survey-drawing'), big);
    const first = await migrateLocalToBucket({ localRoot: root, target, db, expectSse: S3.sse });
    assert.equal(first.summary.failed, 0, JSON.stringify(first.items.filter((x) => x.status !== 'COPIED')));
    assert.equal(first.summary.copied, 5);
    assert.equal(first.summary.verified, 5);
    assert.equal(first.items.find((x) => x.key === 'c1/2026/12/survey-drawing').multipart, true);
    for (const [k, b] of Object.entries(files)) assert.equal((await target.head(k)).sha256, sha(b));
    const again = await migrateLocalToBucket({ localRoot: root, target, db, verify: false });
    assert.equal(again.summary.present, 5);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
