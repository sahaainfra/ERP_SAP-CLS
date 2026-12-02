import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import '../src/server/modules/registry.js';
import { statutoryResolver } from '../src/server/modules/mdm/statutory.js';
import { payOf } from '../src/server/modules/pay/index.js';
import { dueOf, pickRule } from '../src/server/modules/pay/statutory.js';
import { setupCompany, startApi } from './helpers.js';

// PACK-65 (ADR-819): every statutory rate and due date has a citation with its effective date, and the rates and due dates are recomputed on
// each side of their effective dates: GST on cement (Notification 9/2025-CT(Rate), 22-09-2025), the EPF wage ceiling (S.O. 5109(E),
// 17-09-2026, a draft until HR approves it), ESI from 01-07-2019, Telangana profession tax slabs and its due date, the labour welfare fund of
// Telangana and Andhra Pradesh, the quarterly TDS statement of January-March (rule 31A: 31 May, D-950).
const opened = []; after(async () => { for (const a of opened) await a.close(); });

test('every statutory row of the system has a citation with its effective date (scripts/statutory_citations.mjs)', () => {
  const r = spawnSync(process.execPath, ['scripts/statutory_citations.mjs'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const m = /(\d+) statutory rows; (\d+) OFFICIAL, (\d+) SECONDARY, (\d+) UNVERIFIED; 0 problem/.exec(r.stdout);
  assert.ok(m, r.stdout); assert.equal(Number(m[1]), Number(m[2]) + Number(m[3]) + Number(m[4]));
  assert.ok(Number(m[2]) >= 9, 'the rows read on the issuer\'s own site');
});

test('rates and due dates recomputed on each side of their effective dates', async () => {
  const api = await startApi(); opened.push(api); await setupCompany(api); const { db } = api;
  const cites = db.prepare("SELECT source_key, verification, url, effective_from FROM stat_citations WHERE source_table = 'pay_statutory_params'").all();
  assert.ok(cites.every((c) => c.effective_from && (c.url === null || c.url.startsWith('https://'))));
  assert.equal(cites.find((c) => c.source_key === 'SYS/PF/ALL/2026-09-17').verification, 'SECONDARY');
  // GST on cement (HSN 2523): 28 % to 21-09-2025, 18 % from 22-09-2025
  const gst = statutoryResolver(db).gst;
  assert.equal(gst(1, { hsn: '2523', date: '2025-09-21' }).pct, 28); assert.equal(gst(1, { hsn: '2523', date: '2025-09-22' }).pct, 18);
  // the EPF wage ceiling: Rs 15,000; the Rs 25,000 of S.O. 5109(E) is a draft and changes nothing until it is approved
  const setup = payOf(db).setup;
  assert.equal(setup.paramsAt(1, 'PF', null, '2026-09-30').wageCeiling, 15000, 'the draft is not applied');
  db.prepare("UPDATE pay_statutory_params SET status = 'APPROVED', approved_by = 'hr-test', approved_at = '2026-12-01' WHERE doc_no = 'SYS/PF/ALL/2026-09-17'").run();
  assert.equal(setup.paramsAt(1, 'PF', null, '2026-09-16').wageCeiling, 15000); assert.equal(setup.paramsAt(1, 'PF', null, '2026-09-17').wageCeiling, 25000);
  assert.deepEqual([setup.paramsAt(1, 'PF', null, '2026-10-31').epsCeiling, setup.paramsAt(1, 'PF', null, '2026-10-31').employeeRate], [25000, 12]);
  // ESI from 01-07-2019
  assert.equal(setup.paramsAt(1, 'ESI', null, '2019-06-30'), null, 'no ESI rule is seeded before 01-07-2019');
  assert.deepEqual([setup.paramsAt(1, 'ESI', null, '2019-07-01').employeeRate, setup.paramsAt(1, 'ESI', null, '2019-07-01').employerRate, setup.paramsAt(1, 'ESI', null, '2026-12-01').wageCeiling], [0.75, 3.25, 21000]);
  // Telangana profession tax: nil to Rs 15,000, Rs 150 to Rs 20,000, Rs 200 above
  const pt = setup.paramsAt(1, 'PT', 'TS', '2026-11-30');
  const slab = (gross) => pt.slabs.find((s) => s.upTo == null || gross <= s.upTo).amount;
  assert.deepEqual([slab(15000), slab(15001), slab(20000), slab(20001)], [0, 150, 150, 200]);
  // the LWF of Andhra Pradesh (Rs 30 / Rs 70) and the December deduction of Telangana are drafts: Telangana keeps its approved row
  assert.equal(setup.paramsAt(1, 'LWF', 'AP', '2026-12-31'), null);
  assert.deepEqual(setup.paramsAt(1, 'LWF', 'TS', '2026-12-31').months, [1]);
  db.prepare("UPDATE pay_statutory_params SET status = 'APPROVED' WHERE doc_no IN ('SYS/LWF/AP/2021-01-01', 'SYS/LWF/TS/2026-12-01')").run();
  assert.deepEqual([setup.paramsAt(1, 'LWF', 'AP', '2026-12-31').employee, setup.paramsAt(1, 'LWF', 'AP', '2026-12-31').employer], [30, 70]);
  assert.deepEqual(setup.paramsAt(1, 'LWF', 'TS', '2026-12-31').months, [12]); assert.deepEqual(setup.paramsAt(1, 'LWF', 'TS', '2026-11-30').months, [1], 'before 01-12-2026 the earlier row');
  // due dates: the state's own rule first, else the default
  const rules = db.prepare('SELECT * FROM stat_rules WHERE company_id IS NULL AND deleted_at IS NULL').all();
  const due = (type, state, period, kind = 'MONTH') => { const r = pickRule(rules, type, state, `${period.slice(0, 7)}-28`); return { on: dueOf(kind, period, JSON.parse(r.params_json)), status: r.rule_status }; };
  assert.deepEqual(due('PT', 'TS', '2026-11'), { on: '2026-12-10', status: 'TO_CONFIRM' }); assert.deepEqual(due('PT', 'KA', '2026-11'), { on: '2026-12-15', status: 'TO_CONFIRM' });
  assert.deepEqual(due('LWF', 'TS', '2026-12'), { on: '2027-01-31', status: 'TO_CONFIRM' }); assert.deepEqual(due('LWF', 'AP', '2026-12'), { on: '2027-01-31', status: 'TO_CONFIRM' });
  assert.deepEqual(due('ECR', 'TS', '2026-11'), { on: '2026-12-15', status: 'APPROVED' }); assert.deepEqual(due('TDS_MONTHLY', 'TS', '2026-11'), { on: '2026-12-07', status: 'APPROVED' });
  // D-950: the January-March statement by 31 May (rule 31A), not 15 May
  const q4 = pickRule(rules, 'TDS_24Q_Q4', 'ALL', '2026-03-31');
  assert.equal(dueOf('QUARTER', 'Q4 2025-26', JSON.parse(q4.params_json)), '2026-05-31');
  assert.equal(dueOf('QUARTER', 'Q3 2025-26', JSON.parse(pickRule(rules, 'TDS_24Q_Q3', 'ALL', '2025-12-31').params_json)), '2026-01-31');
});
