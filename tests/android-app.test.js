// PACK-73 (ADR-826): Digital Asset Links for the Android field app (a Trusted Web Activity of the PWA).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ConfigError, loadConfig } from '../src/server/platform/config/index.js';
import { startApi } from './helpers.js';

const FP = 'AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89';
const FP2 = '10:32:54:76:98:BA:DC:FE:10:32:54:76:98:BA:DC:FE:10:32:54:76:98:BA:DC:FE:10:32:54:76:98:BA:DC:FE';

test('without an Android app configured, /.well-known/assetlinks.json answers 404 (nothing changes for an installation)', async () => {
  const api = await startApi();
  try {
    const r = await fetch(`${api.base}/.well-known/assetlinks.json`);
    assert.equal(r.status, 404);
    assert.equal((await r.json()).error.code, 'NOT_FOUND');
  } finally { await api.close(); }
});

test('with the app configured, the site names the package and every signing certificate, publicly and cacheable', async () => {
  const api = await startApi({ ANDROID_APP_PACKAGE: 'in.example.erp.field', ANDROID_APP_CERT_SHA256: `${FP}, ${FP2.toLowerCase()}` });
  try {
    const r = await fetch(`${api.base}/.well-known/assetlinks.json`);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /^application\/json/);
    assert.equal(r.headers.get('cache-control'), 'public, max-age=3600');
    assert.deepEqual(await r.json(), [{
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: 'in.example.erp.field', sha256_cert_fingerprints: [FP, FP2] },
    }]);
  } finally { await api.close(); }
});

test('the configuration refuses a half-configured app, a bad package name and a bad fingerprint', () => {
  const base = { NODE_ENV: 'test', DATABASE_PATH: ':memory:' };
  const problems = (env) => { try { loadConfig({ ...base, ...env }); return []; } catch (err) { assert.ok(err instanceof ConfigError); return err.problems; } };
  assert.equal(loadConfig(base).androidApp, null);
  assert.ok(problems({ ANDROID_APP_PACKAGE: 'in.example.erp.field' }).some((p) => p.startsWith('ANDROID_APP_PACKAGE and ANDROID_APP_CERT_SHA256 must be set together')));
  assert.ok(problems({ ANDROID_APP_PACKAGE: 'In.Example', ANDROID_APP_CERT_SHA256: FP }).some((p) => p.startsWith('ANDROID_APP_PACKAGE:')));
  assert.ok(problems({ ANDROID_APP_PACKAGE: 'erp', ANDROID_APP_CERT_SHA256: FP }).some((p) => p.startsWith('ANDROID_APP_PACKAGE:')), 'a package needs at least two parts');
  assert.ok(problems({ ANDROID_APP_PACKAGE: 'in.example.erp', ANDROID_APP_CERT_SHA256: 'AB:CD' }).some((p) => p.startsWith('ANDROID_APP_CERT_SHA256:')));
});
