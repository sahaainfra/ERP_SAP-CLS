import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { createSwitchProxy } from '../scripts/lib/proxy.mjs';
import { rehearseZeroDowntime } from '../scripts/lib/zero_downtime.mjs';

// Part 30.08 T-01: zero-downtime deploy and rollback rehearsal. Build A, then B with an additive migration, deployed blue-green behind the
// switching proxy under steady traffic; rolled back to A under traffic; a failing migration and a build that does not start leave A serving.
// Not one request may fail.
test('T-01 FR-02 zero-downtime deploy and rollback under traffic, with the two failure drills', async () => {
  const r = await rehearseZeroDowntime({ root: process.cwd(), workDir: join(process.cwd(), '.deploy-zero-downtime-test'), basePort: 3396 });
  assert.equal(r.ok, true, JSON.stringify(r.steps.filter((s) => !s.ok)));
  assert.equal(r.failed, 0); assert.ok(r.requests > 500, `${r.requests} requests`);
  const sw = r.steps.find((s) => s.name.startsWith('deploy build B')); assert.deepEqual(sw.traffic.builds, ['zd-A', 'zd-B']);
  const rb = r.steps.find((s) => s.name.startsWith('roll back')); assert.deepEqual(rb.traffic.builds, ['zd-B', 'zd-A']);
});

// A slow old request and a fast new one must not make a single switch
// look like a rollback to a client watching the order of responses.
test('the rehearsal proxy drains the previous slot before serving the next one', { timeout: 10000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cls-switch-'));
  const stateFile = join(dir, 'state.json');
  const first = Promise.withResolvers();
  const blue = createServer((_req, res) => first.resolve(res));
  const green = createServer((_req, res) => res.end('B'));
  const proxy = createSwitchProxy({ stateFile });
  const order = [];
  try {
    for (const server of [blue, green]) {
      server.listen(0, '127.0.0.1');
      await once(server, 'listening');
    }
    const slots = { blue: { port: blue.address().port }, green: { port: green.address().port } };
    writeFileSync(stateFile, JSON.stringify({ active: 'blue', slots }));
    const url = 'http://127.0.0.1:' + await proxy.listen();
    const visit = async () => {
      const response = await fetch(url);
      assert.equal(response.status, 200);
      order.push(await response.text());
    };
    const earlier = visit();
    const slow = await first.promise;
    writeFileSync(stateFile, JSON.stringify({ active: 'green', slots }));
    const changed = new Date(Date.now() + 2000);
    utimesSync(stateFile, changed, changed);
    const later = visit();
    setTimeout(() => slow.end('A'), 300);
    await Promise.all([earlier, later]);
    assert.deepEqual(order, ['A', 'B']);
    assert.equal(proxy.counts.upstreamErrors, 0);
    assert.equal(proxy.counts.requests, 2);
  } finally {
    blue.closeAllConnections();
    green.closeAllConnections();
    blue.close();
    green.close();
    await proxy.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
