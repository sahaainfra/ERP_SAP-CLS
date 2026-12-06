import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import '../src/server/modules/registry.js';
import { runtimeOf } from '../src/server/platform/runtime/index.js';
import { setupCompany, startApi } from './helpers.js';
import { PDFDocument } from 'pdf-lib';
import { extract, reviewedWorkbook } from '../scripts/cpwd_sor.mjs';
import { readWorkbook } from '../src/server/modules/eng/xl-xlsx.js';

test('FR-02 CPWD staging reconciles source pages and emits reviewed draft SOR rows', async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText('Schedule of rates');
  pdf.addPage().drawText('2.01 Excavation m3 1,234.50');
  const bytes = Buffer.from(await pdf.save());
  const lines = await extract(bytes);
  const review = { sha256: createHash('sha256').update(bytes).digest('hex'), source: 'example.pdf', bookCode: 'DSR', edition: '2026', lines };
  await assert.rejects(reviewedWorkbook(bytes, review), /exclusion reason/);
  Object.assign(lines[0], { decision: 'exclude', reason: 'Title page' });
  lines[1].decision = 'include';
  const workbook = await reviewedWorkbook(bytes, review);
  const wb = await readWorkbook(workbook);
  assert.equal(wb.meta.importType, 'MDM_SOR_ITEM');
  assert.deepEqual(wb.sheets[0].rows[1], ['DSR', '2.01', null, 'Excavation', 'm3', '1234.50']);
  assert.match(JSON.stringify(wb.sheets[1].rows), /Page 2, line 1/);
  const storagePath = await mkdtemp(join(tmpdir(), 'cpwd-sor-'));
  const api = await startApi({}, { storagePath });
  try {
    await setupCompany(api);
    const actor = { user: 'estimator', roles: 'EST,PM', company: '1' };
    const book = await api.call('POST', '/api/v1/mdm/sor-books', { ...actor, headers: { 'idempotency-key': 'cpwd-book' },
      body: { code: 'DSR', name: 'Example schedule', authority: 'CPWD', year: 2026 } });
    assert.equal(book.status, 201, JSON.stringify(book.json));
    const upload = await api.raw('POST', '/api/v1/xl/jobs?type=MDM_SOR_ITEM&fileName=draft.xlsx', {
      ...actor, headers: { 'idempotency-key': 'cpwd-upload', 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }, body: workbook,
    });
    assert.equal(upload.status, 202, upload.buffer.toString());
    const runtime = runtimeOf(api.db);
    const drain = async () => { for (let i = 0; i < 6; i++) { runtime.bus.drain(); await runtime.jobs.drain(); } };
    await drain();
    const job = '/api/v1/xl/jobs/' + upload.json.data.id;
    const preview = (await api.call('GET', job, actor)).json.data;
    assert.equal(preview.validRows, 1, JSON.stringify(preview));
    assert.equal(preview.errorRows, 0);
    const commit = await api.call('POST', job + '/commit', { ...actor, headers: { 'idempotency-key': 'cpwd-commit' }, body: {} });
    assert.equal(commit.status, 202, JSON.stringify(commit.json));
    await drain();
    const edition = (await api.call('GET', '/api/v1/mdm/sor-books/' + book.json.data.id, actor)).json.data;
    assert.equal(edition.status, 'DRAFT');
    assert.equal(edition.rows[0].itemCode, '2.01');
    assert.equal(Number(edition.rows[0].rate), 1234.50);
  } finally {
    await api.close();
    await rm(storagePath, { recursive: true, force: true });
  }
  lines.pop();
  await assert.rejects(reviewedWorkbook(bytes, review), /line count/);
});
