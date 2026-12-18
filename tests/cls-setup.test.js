// Part 02.07 FR-03 covers rate limits and the Retry-After contract for setup requests.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { api, seedApi } from '../e2e/cls-page-helpers.js';

function fixture(statuses, delay = '1') {
  const sent = [];
  return {
    sent,
    async post(path, options) {
      sent.push({ path, options });
      const status = statuses.shift();
      return {
        status: () => status, headers: () => ({ 'retry-after': delay }),
        text: async () => String(status), json: async () => ({ data: { id: 8 } }),
      };
    },
  };
}
const setup = (request) => api(request, 1, 'SYSADM', 'e2e-setup', 'post', '/iam/org/companies', { code: 'EXAMPLE' });

test('FR-03 company setup waits for Retry-After and reuses its request and idempotency key', async () => {
  const request = fixture([429, 201]);
  const start = performance.now();
  assert.deepEqual(await setup(request), { id: 8 });
  assert.ok(performance.now() - start >= 990);
  assert.equal(request.sent.length, 2);
  assert.ok(request.sent[0].options.headers['idempotency-key']);
  assert.deepEqual(request.sent[1], request.sent[0]);
});

test('FR-03 persistent throttling still fails setup, and only valid retry delays are honored', async () => {
  const request = fixture([429, 429, 429, 201]);
  await assert.rejects(setup(request), /429/);
  assert.equal(request.sent.length, 3);
  for (const delay of ['', '0', 'x', '61']) {
    const bad = fixture([429, 201], delay);
    await assert.rejects(setup(bad), /429/);
    assert.equal(bad.sent.length, 1);
  }
});

test('FR-03 business actions, explicit refusals and server errors are never retried', async () => {
  const request = fixture([429, 429, 500]);
  await assert.rejects(api(request, 8, 'BD', 'maker', 'post', '/bd/leads', {}), /429/);
  const response = await api(request, 8, 'SYSADM', 'e2e-setup', 'post', '/iam/org/companies', {}, false);
  assert.equal(response.status(), 429);
  await assert.rejects(setup(request), /500/);
  assert.equal(request.sent.length, 3);
});

test('FR-03 a synthetic lead seed honors Retry-After without changing its maker or request key', async () => {
  const request = fixture([429, 201]);
  assert.deepEqual(await seedApi(request, 8, 'BD', 'maker', 'post', '/bd/leads', { title: 'Fixture' }), { id: 8 });
  assert.equal(request.sent.length, 2);
  assert.equal(request.sent[0].options.headers['x-erp-user'], 'maker');
  assert.ok(request.sent[0].options.headers['idempotency-key']);
  assert.deepEqual(request.sent[1], request.sent[0]);
});
