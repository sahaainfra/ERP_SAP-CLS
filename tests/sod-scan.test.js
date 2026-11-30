import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moneyRoutes, readExceptions, scan } from '../scripts/sod_scan.mjs';

// PACK-35: maker is not the checker on every route that moves money. A money document goes through the workflow engine, which refuses the maker at every
// step (tests/workflow-engine.test.js); the direct money routes must each have a guard the scan can see, or an entry in docs/erp/SOD_EXCEPTIONS.json
// with its kind, reason and the line that shows it. A new direct money route fails this test until it is reviewed.
test('PACK-35 every direct money route is guarded or listed with its reason; no entry is stale or points at a missing line', () => {
  const rows = scan();
  assert.ok(moneyRoutes().length >= 20, 'the scan finds the money routes (if this drops to a few, the route policy or the patterns changed)');
  assert.deepEqual(rows.filter((r) => r.status === 'UNVERIFIED').map((r) => `${r.route}: ${r.reason ?? r.evidence ?? 'no guard'}`), []);
  assert.deepEqual(rows.filter((r) => r.status === 'STALE').map((r) => r.route), []);
  for (const r of rows.filter((x) => x.status === 'EXCEPTION')) assert.ok(r.reason && r.evidence, `${r.route} has a reason and evidence`);
});

test('PACK-35 the scan sees a guard where there is one and does not count a version check or a button state as one', () => {
  const rows = Object.fromEntries(scan({ exceptions: {} }).map((r) => [r.route, r]));
  assert.equal(rows['POST /api/v1/pay/transfers/:id/release'].status, 'GUARDED', 'the salary transfer: preparer is not the releaser');
  assert.equal(rows['POST /api/v1/fin/proposals/:id/release'].status, 'GUARDED', 'the payment run: neither the preparer nor an approver releases');
  assert.equal(rows['POST /api/v1/fin/proposals/:id/lines/:lineId/drop'].status, 'UNVERIFIED', 'the next method\'s guard is not this method\'s');
  assert.equal(rows['POST /api/v1/fin/bills/:id/adjust-advance'].status, 'UNVERIFIED', '"changed by someone else; reload" is a version check, not a guard');
  assert.ok(Object.keys(readExceptions()).length >= 20);
});
