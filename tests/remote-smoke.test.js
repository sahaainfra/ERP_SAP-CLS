import { test } from 'node:test';
import assert from 'node:assert/strict';
import { remoteSmoke } from '../scripts/remote_smoke.mjs';

// PACK-50: the smoke test the release pipeline runs after a deploy and after a rollback.
const answer = (status, data) => ({ ok: status < 300, status, json: async () => data });
const site = (routes) => async (url, init) => { const path = new URL(url).pathname; const r = routes[path]; if (typeof r === 'function') return r(init); if (!r) throw new Error('connection refused'); return r; };
const o = { url: 'https://staging.example.in/', build: 'sha-abc', healthToken: 'h'.repeat(20), smokeToken: 't', timeoutMs: 50, sleep: async () => {} };

test('PACK-50 a healthy, ready environment running the expected build passes', async () => {
  const r = await remoteSmoke({ ...o, fetchImpl: site({ '/api/health': answer(200, { status: 'ok' }), '/health/ready': (init) => answer(init.headers['x-health-token'] ? 200 : 401, { status: 'degraded' }), '/api/v1/core/about': answer(200, { data: { buildId: 'sha-abc', migrations: ['m1'] } }) }) });
  assert.deepEqual(r, { ok: true, problems: [] });
});

test('PACK-50 a wrong build, a failing readiness, a missing token or no answer fail with the reason', async () => {
  const base = { '/api/health': answer(200, {}), '/health/ready': answer(200, { status: 'ok' }), '/api/v1/core/about': answer(200, { data: { buildId: 'sha-old', migrations: ['m1'] } }) };
  assert.match((await remoteSmoke({ ...o, fetchImpl: site(base) })).problems[0], /running build sha-old, expected sha-abc/);
  assert.match((await remoteSmoke({ ...o, fetchImpl: site({ ...base, '/health/ready': answer(503, { status: 'fail', checks: { db: 'down' } }) }) })).problems[0], /readiness 503 fail/);
  assert.match((await remoteSmoke({ ...o, smokeToken: undefined, fetchImpl: site({ ...base, '/api/v1/core/about': answer(200, { data: { buildId: 'sha-abc', migrations: ['m'] } }) }) })).problems.join(), /ERP_SMOKE_TOKEN is not set/);
  assert.match((await remoteSmoke({ ...o, fetchImpl: site({}) })).problems[0], /did not answer/);
  assert.match((await remoteSmoke({ ...o, fetchImpl: site({ ...base, '/api/v1/core/about': answer(200, { data: { buildId: 'sha-abc', migrations: [] } }) }) })).problems[0], /no migrations/);
});
