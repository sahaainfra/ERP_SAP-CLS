import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveObjectURL } from 'node:buffer';
import { hse } from '../src/client/modules/hse/api.js';

// Part 19.04, P559. A browser can start reading the CSV after the click handler has returned.
test('observation export stays readable for a deferred download and then releases the file', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const contents = 'Observation,Status\nOBS-1,OPEN\n';
  t.mock.method(globalThis, 'fetch', async () => new Response(contents));
  let file;
  const document = Object.getOwnPropertyDescriptor(globalThis, 'document');
  t.after(() => {
    if (document) Object.defineProperty(globalThis, 'document', document);
    else delete globalThis.document;
    if (file) URL.revokeObjectURL(file.href);
  });
  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, 'a');
      return { click() { file = this; } };
    },
  };

  await hse.exportFile('/observations/export', 'observations.csv');
  assert.equal(file.download, 'observations.csv');
  t.mock.timers.tick(1);
  assert.equal(await resolveObjectURL(file.href)?.text(), contents);
  t.mock.timers.tick(30_000);
  assert.equal(resolveObjectURL(file.href), undefined);
});
