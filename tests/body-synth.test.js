// D-906: the request bodies the cross-company probe learns from a route's own validation answers (scripts/lib/body_synth.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { nextBody, valueFor } from '../scripts/lib/body_synth.mjs';
import { zodDetails } from '../src/server/platform/validation/index.js';

test('a value for each kind of zod 4 message', () => {
  assert.equal(valueFor('status', 'Invalid option: expected one of "DRAFT"|"SUBMITTED"'), 'DRAFT');
  assert.equal(valueFor('kind', 'Invalid input: expected "PO"'), 'PO');
  assert.equal(valueFor('qty', 'Invalid input: expected number, received undefined'), 1);
  assert.equal(valueFor('active', 'Invalid input: expected boolean, received undefined'), true);
  assert.equal(valueFor('projectId', 'Invalid input: expected number, received undefined'), 1);
  assert.equal(valueFor('docDate', 'Invalid input: expected string, received undefined'), '2026-11-15');
  assert.equal(valueFor('name', 'Too small: expected string to have >=3 characters', ''), 'Scope probe value');
  assert.equal(valueFor('amount', 'Too small: expected number to be >0', 0), 1);
  assert.equal(valueFor('amount', 'Too small: expected number to be >=5', 0), 5);
  assert.deepEqual(valueFor('lines', 'Too small: expected array to have >=1 items', []), [{}]);
  assert.equal(valueFor('code', 'Too big: expected string to have <=2 characters', 'xxxx'), 'Sc');
  assert.equal(valueFor('stateCode', 'Invalid string: must match pattern /^\\d{2}$/'), '36');
  assert.equal(valueFor('pan', 'Invalid string: must match pattern /^[A-Z]{5}[0-9]{4}[A-Z]$/'), 'ABCDE1234F');
  assert.equal(valueFor('email', 'Invalid email address'), 'probe@example.com');
  assert.equal(valueFor('on', 'Invalid ISO date'), '2026-11-15');
  assert.equal(valueFor('x', 'Something only the module knows'), null);
});

test('a body learned round by round passes a real zod schema, nested arrays included', () => {
  const schema = z.object({
    projectId: z.number().int().positive(),
    docDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    kind: z.enum(['SUPPLY', 'SERVICE']),
    title: z.string().min(5).max(120),
    lines: z.array(z.object({ itemId: z.number().int(), qty: z.number().positive(), uom: z.string().min(1) })).min(1),
  }).strict();
  let body = { reason: 'probe' };
  for (let round = 0; round < 8; round += 1) {
    const r = schema.safeParse(body);
    if (r.success) break;
    body = nextBody(body, zodDetails(r.error));
    assert.ok(body, `round ${round} learned something`);
  }
  assert.equal(schema.safeParse(body).success, true, JSON.stringify(body));
  assert.equal(body.reason, undefined, 'an unknown key is dropped');
  assert.equal(body.lines[0].itemId, 1, 'ids point at a record the probe does not own');
});

test('nothing new to learn gives null, so the probe stops', () => {
  assert.equal(nextBody({ a: 1 }, []), null);
  assert.equal(nextBody({ a: 1 }, [{ field: 'a', message: 'Something only the module knows' }]), null);
});
