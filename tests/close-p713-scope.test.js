import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { authzOf } from '../src/server/platform/authz/index.js';
import { closureOf } from '../src/server/modules/close/closure.js';
import { fill, ready } from './qa-helpers.js';

// P713–P715 (briefs: report totals reconcile; no cross-scope reporting; no added role access): the benchmarks the page shows are the approved
// ones of the reader's company only, their count, lowest, median and highest agree with the values listed under each metric, and the metric
// filter narrows without changing a figure; the lessons a reader lists are the published ones and their own, so a reviewer is not shown the
// submitted lesson of someone else (recorded for the module owner) and a reader without kb.lesson.create cannot write one; only the author
// submits; a closeout item marked done needs its evidence or a note, and a mandatory item cannot be set aside.
const opened = [];
after(async () => { for (const api of opened) { await api.close(); api.db.close(); } });

test('P713–P715 benchmarks reconcile within the company; lessons follow who reads and who wrote; items need evidence', async () => {
  const r = await ready(opened);
  const svc = closureOf(r.d); const az = authzOf(r.d);
  const who = (roles, user, companyId = 1) => az.enrich({ companyId, user, roles: [roles] });
  const pm = who('PM', 'pm1'); const pcm = who('PCMGR', 'pcm1'); const aud = who('AUD', 'aud1'); const se = who('SE', 'se1');
  const closure = (company, project, status) => fill(r.d, 'cls_closures', { company_id: company, org_project_id: project, doc_no: `CLS/P713/${company}/${project}/${status}`, status });
  const bench = (company, closureId, project, metric, value, at, status = 'APPROVED') => fill(r.d, 'kb_benchmarks', { company_id: company, org_project_id: project, closure_id: closureId, metric_code: metric, label: metric, unit: metric === 'MARGIN_PCT' ? '%' : 'days', value_milli: Math.round(value * 1000), status, approved_at: at, project_id: project });
  const project = (code) => fill(r.d, 'org_projects', { company_id: 1, code, name: `Closed ${code}`, type: 'BUILDING', status: 'ACTIVE' });
  const pC = project('P713C'); const pD = project('P713D'); const pE = project('P713E');
  const cA = closure(1, pC, 'APPROVED'); const cB = closure(1, pD, 'APPROVED');
  bench(1, cA, pC, 'MARGIN_PCT', 12.5, '2026-10-20T10:00:00Z'); bench(1, cB, pD, 'MARGIN_PCT', 8, '2026-11-20T10:00:00Z');
  bench(1, cA, pC, 'DURATION_DAYS', 540, '2026-10-20T10:00:00Z'); bench(1, cB, pD, 'DURATION_DAYS', 610, '2026-11-20T10:00:00Z');
  bench(1, closure(1, pE, 'DRAFT'), pE, 'DURATION_DAYS', 9999, null, 'PROPOSED'); // not approved: not a benchmark
  const other = r.d.prepare('SELECT id FROM org_projects WHERE company_id = 2 LIMIT 1').get();
  if (other) bench(2, closure(2, other.id, 'APPROVED'), other.id, 'MARGIN_PCT', 99, '2026-11-01T10:00:00Z'); // another company's
  // P715: each metric's figures are those of the values listed under it
  const all = svc.benchmarks(pm);
  assert.deepEqual(all.map((m) => m.metricCode).sort(), ['DURATION_DAYS', 'MARGIN_PCT']);
  for (const m of all) {
    const v = m.values.map((x) => x.value).sort((a, b) => a - b);
    assert.equal(m.count, v.length); assert.equal(m.min, v[0]); assert.equal(m.max, v.at(-1));
    assert.ok(!v.includes(99) && !v.includes(9999), 'no other company and nothing unapproved');
  }
  const margin = all.find((m) => m.metricCode === 'MARGIN_PCT'); assert.equal(margin.median, 10.25);
  assert.equal(new Set(all.flatMap((m) => m.values.map((x) => x.project))).size, 2, 'the total counts distinct projects');
  assert.deepEqual(svc.benchmarks(pm, { metricCode: 'MARGIN_PCT' }), [margin], 'the filter narrows without changing a figure');
  assert.equal(svc.benchmarks(aud).length, 2, 'the auditor reads them'); assert.throws(() => svc.benchmarks(se), /kb\.benchmark\.view/);
  // P714: the reader's list
  const lesson = (author, status, title) => fill(r.d, 'kb_lessons', { company_id: 1, doc_no: `LL/P713/${title.length}/${author}`, title, category: 'OTHER', impact: 'NEGATIVE', what_happened: 'What happened at length', recommendation: 'What to do next time', author, status, published_at: status === 'PUBLISHED' ? '2026-11-01T10:00:00Z' : null });
  const pub = lesson('pcm1', 'PUBLISHED', 'Published lesson'); const sub = lesson('pm1', 'SUBMITTED', 'Submitted lesson of PM'); const drf = lesson('pm1', 'DRAFT', 'Draft lesson of PM');
  const ids = (actor, q) => svc.lessons.list(actor, q).map((l) => l.id);
  assert.deepEqual(new Set(ids(pm)), new Set([pub, sub, drf]));
  assert.deepEqual(ids(pcm), [pub], 'the reviewer is not listed the submitted lesson of someone else');
  assert.deepEqual(new Set(ids(pm, { mine: '1' })), new Set([sub, drf]));
  assert.throws(() => svc.lessons.create(aud, { title: 'An auditor lesson', category: 'OTHER', impact: 'NEGATIVE', whatHappened: 'Something happened', recommendation: 'Do it otherwise' }), /kb\.lesson\.create/);
  assert.throws(() => svc.lessons.submit(pcm, drf), /does not exist|author/, 'only the author submits');
  // P713: an item done without evidence, and a mandatory item set aside, are refused
  const c = svc.create(pm, { projectId: r.A }); const items = svc.get(pm, c.id).checklist.filter((i) => i.kind === 'MANUAL');
  const retention = items.find((i) => i.code === 'RETENTION'); const records = items.find((i) => i.code === 'RECORDS');
  assert.throws(() => svc.recordItem(pm, retention.id, { status: 'DONE', note: 'ok' }), /evidence/);
  assert.throws(() => svc.recordItem(pm, retention.id, { status: 'NOT_APPLICABLE', note: 'Does not apply here' }));
  svc.recordItem(pm, retention.id, { status: 'DONE', note: 'Released by the client' }); svc.recordItem(pm, records.id, { status: 'NOT_APPLICABLE', note: 'Kept by the client' });
  assert.throws(() => svc.recordItem(aud, retention.id, { status: 'OPEN' }), /cls\.manage|may not/i, 'a reader records nothing');
});
