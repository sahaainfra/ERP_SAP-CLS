import { useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { saveFrom, useCancel, useCommit, useErrors, useImportTypes, useJob, usePreview } from '../../platform/excel/api.js';
import { Link, can, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { ACTION, JOB_STATUS, ON_EXISTING } from './excel-common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../platform/design/Kpi.jsx';
import { useT } from '../../platform/i18n/index.js';

// Import Job (part 04.13, section 7.2): where one upload stands. It shows the progress while the file is checked, then the preview (what each row will do), the errors with their sheet, row, column and reason,
// the error file to correct, and the commit or cancel. After the commit it shows what was created or updated. All of it is read from the job; nothing is kept in the page.
const TABS = [['preview', 'Preview'], ['errors', 'Errors'], ['details', 'Details']];
export default function ImportJobPage({ session }) {
  const tt = useT('eng');
  usePageTitle(tt('importJob.importJob'));
  const id = Number(new URLSearchParams(window.location.search).get('id')) || null;
  const [tab, setTab] = useState('preview');
  const [page, setPage] = useState(1);
  const [skip, setSkip] = useState(false);
  const [chunked, setChunked] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const q = useJob(id);
  const types = useImportTypes();
  const commit = useCommit();
  const cancel = useCancel();
  const j = q.data;
  const ready = j && ['PREVIEW', 'PARTIAL', 'COMMITTED', 'COMMITTING'].includes(j.status);
  const preview = usePreview(id, page, tab === 'preview' && ready);
  const errs = useErrors(id, page, tab === 'errors' && Boolean(j));
  if (!can(session, 'xl.import.use')) return <NoPermission what="the Import Center" permission="xl.import.use" />;
  if (!id) return <section aria-labelledby="ij-title" data-testid="import-job"><PageHeader id="ij-title" title={tt('importJob.importJob')} /><EmptyState title={tt('importJob.noJobChosen')} message="Open a job from the history of the Import Center." action={{ label: 'Open the Import Center', onClick: () => navigateTo('/import') }} /></section>;
  if (q.isPending) return <Skeleton label={tt('importJob.loadingTheJob')} rows={4} />;
  if (q.isError) return <ErrorState title={tt('importJob.theJobCouldNot')} error={q.error} onRetry={() => q.refetch()} />;
  const type = types.data?.types.find((t) => t.code === j.importType);
  const live = ['UPLOADED', 'VALIDATING', 'COMMITTING'].includes(j.status);
  const go = () => { setError(null); setNotice(''); commit.mutate({ id, skipInvalid: skip, ...(chunked ? { mode: 'CHUNKED' } : {}), version: j.rowVersion }, { onSuccess: () => setNotice('The import is being saved.'), onError: (e) => setError(errorInfo(e)) }); };
  const stop = () => { setError(null); cancel.mutate(id, { onSuccess: () => setNotice('The job is cancelled. Nothing was saved.'), onError: (e) => setError(errorInfo(e)) }); };
  const errorFile = async () => { setError(null); try { await saveFrom(`/jobs/${id}/errors?format=xlsx`, 'errors.xlsx'); } catch (e) { setError(errorInfo(e)); } };
  const pageOf = (n, total, size) => (
    <div className="pager"><span>{tt('importJob.rowSPageOf', { total: total ?? '', page: page ?? '' })}{' '}{Math.max(1, Math.ceil(total / size))}</span><button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>{tt('importJob.previous')}</button><button type="button" className="btn" disabled={page >= Math.ceil(total / size)} onClick={() => setPage(page + 1)}>{tt('importJob.next')}</button>{n}</div>
  );
  return (
    <section aria-labelledby="ij-title" data-testid="import-job" data-status={j.status}>
      <p className="muted small"><Link to="/import">{tt('importJob.importCenter')}</Link>{' '}{tt('importJob.job', { id: j.id ?? '' })}</p>
      <PageHeader id="ij-title" title={<>{j.typeLabel}: {j.fileName}</>} meta={<><StatusBadge status={JOB_STATUS[j.status][0]} label={JOB_STATUS[j.status][1]} />{' '}{tt('importJob.startedByOnTemplate', { startedBy: j.startedBy ?? '', startedAt: formatDateTime(j.startedAt), templateVersion: j.templateVersion ?? '' })}.</>} />
      {live && <p role="status" aria-busy="true" data-testid="job-progress">{j.status === 'COMMITTING' ? `Saving the records… ${j.progress}%` : tt('importJob.checkingTheFile')} <progress max="100" value={j.progress} aria-label={tt('importJob.progress')} /></p>}
      {notice && <p role="status" className="notice" data-testid="ij-notice">{notice}</p>}
      {error?.form && <p role="alert" className="error" data-testid="ij-error">{error.form}{error.correlationId ? ` (reference ${error.correlationId})` : ''}</p>}
      {j.lastError && <p role="alert" className="error" data-testid="job-last-error">{j.lastError}</p>}
      {j.structure.length > 0 && <div role="alert" className="error" data-testid="job-structure"><p>{tt('importJob.theFileCannotBe')}</p><ul>{j.structure.map((s) => <li key={s}>{s}</li>)}</ul></div>}
      {j.warnings.length > 0 && <ul className="muted small" data-testid="job-warnings">{j.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
      {j.totalRows > 0 && (
        <KpiRow data-testid="job-counts" aria-label={tt('importJob.counts')}>
          <p><strong>{j.totalRows}</strong>{' '}{tt('importJob.rowSInThe')}</p><p><strong>{j.validRows}</strong>{' '}{tt('importJob.correct')}</p><p><strong data-testid="count-errors">{j.errorRows}</strong>{' '}{tt('importJob.withErrors')}</p>
          <p><strong>{j.createRows}</strong>{' '}{tt('importJob.toCreate')}</p><p><strong>{j.updateRows}</strong>{' '}{tt('importJob.toUpdate')}</p><p><strong>{j.skipRows}</strong>{' '}{tt('importJob.leftOut')}</p>
        </KpiRow>)}
      {j.status === 'COMMITTED' && <p role="status" className="notice" data-testid="job-result">{tt('importJob.importedCreatedUpdatedLeft', { created: j.result.created ?? '', updated: j.result.updated ?? '', skipped: j.result.skipped ?? '' })}{j.result.left ? `, ${j.result.left} with errors not imported` : ''}.{j.result.refs?.length ? ` First records: ${j.result.refs.slice(0, 5).map((r) => r.ref).join(', ')}.` : ''}</p>}
      <div className="actions">
        {j.canCommit && (<>
          {j.errorRows > 0 && <label className="field"><span><input type="checkbox" checked={skip} onChange={(e) => setSkip(e.target.checked)} data-testid="skip-invalid" />{' '}{tt('importJob.importOnlyTheCorrect', { validRows: j.validRows ?? '', errorRows: j.errorRows ?? '' })}</span></label>}
          {type?.chunked && <label className="field"><span><input type="checkbox" checked={chunked} onChange={(e) => setChunked(e.target.checked)} />{' '}{tt('importJob.saveInChunksA')}</span></label>}
          <button type="button" className="btn btn-primary" disabled={commit.isPending || (j.errorRows > 0 && !skip) || j.createRows + j.updateRows === 0} onClick={go} data-testid="commit">{j.status === 'PARTIAL' ? tt('importJob.resumeTheImport') : tt('importJob.commitTheImport')}</button>
        </>)}
        {j.canCancel && <button type="button" className="btn" disabled={cancel.isPending} onClick={() => { if (globalThis.confirm('Cancel this job? Nothing has been saved.')) stop(); }} data-testid="cancel">{tt('importJob.cancelTheJob')}</button>}
        {j.errorCount > 0 && <button type="button" className="btn" onClick={errorFile} data-testid="error-file">{tt('importJob.downloadTheErrorFile')}</button>}
        <button type="button" className="btn" onClick={() => navigateTo('/import')}>{tt('importJob.backToTheImport')}</button>
      </div>
      <div role="tablist" aria-label={tt('importJob.job2')} className="srch-tools">{TABS.map(([k, l]) => <button key={k} role="tab" type="button" aria-selected={tab === k} className={`btn${tab === k ? ' btn-primary' : ''}`} onClick={() => { setTab(k); setPage(1); }} data-testid={`tab-${k}`}>{l}{k === 'errors' && j.errorCount ? ` (${j.errorCount})` : ''}</button>)}</div>
      {tab === 'preview' && (!ready ? <EmptyState compact title={tt('importJob.noPreviewYet')} message={live ? tt('importJob.theFileIsBeing') : tt('importJob.thisJobHasNo')} /> : preview.isPending ? <Skeleton label={tt('importJob.loadingThePreview')} rows={3} /> : preview.isError ? <ErrorState title={tt('importJob.thePreviewCouldNot')} error={preview.error} onRetry={() => preview.refetch()} /> : (
        <div role="tabpanel">
          <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('importJob.previewOfTheRows')}><table className="grid" data-testid="preview-table"><thead><tr><th>{tt('importJob.row')}</th><th>{tt('importJob.whatHappens')}</th>{preview.data.columns.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
            <tbody>{preview.data.rows.map((r) => <tr key={r.line} data-testid={`row-${r.line}`}><th scope="row" data-label="Row">{r.line}</th><td data-label="What happens"><StatusBadge status={ACTION[r.action][0]} label={ACTION[r.action][1]} /></td>{preview.data.columns.map((c) => <td key={c.key} data-label={c.label} className={r.errors.some((e) => e.column === c.key) ? 'error' : undefined}>{r.cells[c.key]}</td>)}</tr>)}</tbody></table></div>
          {pageOf(null, preview.data.total, preview.data.limit)}
        </div>))}
      {tab === 'errors' && (errs.isPending ? <Skeleton label={tt('importJob.loadingTheErrors')} rows={3} /> : errs.isError ? <ErrorState title={tt('importJob.theErrorsCouldNot')} error={errs.error} onRetry={() => errs.refetch()} /> : errs.data.total === 0 ? <EmptyState compact title={tt('importJob.noErrors')} message="Every row of the file is correct." /> : (
        <div role="tabpanel">
          <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('importJob.errors')}><table className="grid" data-testid="errors-table"><thead><tr><th>{tt('importJob.sheet')}</th><th>{tt('importJob.row')}</th><th>{tt('importJob.column')}</th><th>{tt('importJob.value')}</th><th>{tt('importJob.whatIsWrong')}</th></tr></thead>
            <tbody>{errs.data.rows.map((e) => <tr key={e.id}><td data-label="Sheet">{e.sheet}</td><th scope="row" data-label="Row">{e.row || ''}</th><td data-label="Column">{e.column}</td><td data-label="Value">{e.value}</td><td data-label="What is wrong">{e.message}</td></tr>)}</tbody></table></div>
          {pageOf(null, errs.data.total, errs.data.limit)}
        </div>))}
      {tab === 'details' && (
        <dl className="verify-facts" data-testid="job-details" role="tabpanel">
          <dt>{tt('importJob.file')}</dt><dd>{j.fileName}</dd><dt>{tt('importJob.fingerprint')}</dt><dd><code>{j.fileHash.slice(0, 24)}</code></dd><dt>{tt('importJob.existingRecords')}</dt><dd>{ON_EXISTING[j.onExisting]}</dd><dt>{tt('importJob.mode')}</dt><dd>{j.mode === 'CHUNKED' ? tt('importJob.inChunks') : tt('importJob.allOrNothing')}</dd>
          <dt>{tt('importJob.checked')}</dt><dd>{j.validatedAt ? formatDateTime(j.validatedAt) : ''}</dd><dt>{tt('importJob.committed')}</dt><dd>{j.committedAt ? `${formatDateTime(j.committedAt)} by ${j.committedBy}` : ''}</dd>
        </dl>)}
    </section>
  );
}
