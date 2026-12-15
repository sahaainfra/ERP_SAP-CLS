import { useEngLabels } from './useEngLabels.js';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import { useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { saveFrom, useCancel, useCommit, useErrors, useImportTypes, useJob, usePreview } from '../../platform/excel/api.js';
import { Link, can, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { ACTION, JOB_STATUS, ON_EXISTING } from './excel-common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './ImportJobPage.css';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { useT } from '../../platform/i18n/index.js';

// Import Job (part 04.13, section 7.2): where one upload stands. It shows the progress while the file is checked, then the preview (what each row will do), the errors with their sheet, row, column and reason,
// the error file to correct, and the commit or cancel. After the commit it shows what was created or updated. All of it is read from the job; nothing is kept in the page.
const TABS = ['preview', 'errors', 'details'];

export default function ImportJobPage({ session }) {
  const tt = useT('eng');
  usePageTitle(tt('importJob.importJob'));
  const id = Number(new URLSearchParams(window.location.search).get('id'));
  if (!can(session, 'xl.import.use')) return <NoPermission what={tt('engWhat.theImportCenter')} permission="xl.import.use" />;
  if (!Number.isSafeInteger(id) || id < 1) return <section className="import-job eng-workspace" aria-labelledby="ij-title" data-testid="import-job"><PageHeader id="ij-title" title={tt('importJob.importJob')} /><EmptyState title={tt('importJob.noJobChosen')} message={tt('importJob.chooseHistory')} action={{ label: tt('importJob.openCenter'), onClick: () => navigateTo('/import') }} /></section>;
  return <JobReport key={id} id={id} />;
}

function JobReport({ id }) {
  const tt = useT('eng');
  const jobStatusLabels = useEngLabels(JOB_STATUS);
  const actionLabels = useEngLabels(ACTION);
  const onExistingLabels = useEngLabels(ON_EXISTING);
  const [tab, setTab] = useState('preview');
  const [page, setPage] = useState(1);
  const [skip, setSkip] = useState(false);
  const [chunked, setChunked] = useState(false);
  const [error, setError] = useState(null);
  const [downloading, setDownloading] = useState(false);
  const q = useJob(id);
  const types = useImportTypes();
  const commit = useCommit();
  const cancel = useCancel();
  const j = q.data;
  const ready = j && ['PREVIEW', 'PARTIAL', 'COMMITTED', 'COMMITTING'].includes(j.status);
  const preview = usePreview(id, page, tab === 'preview' && ready, j?.rowVersion);
  const errs = useErrors(id, page, tab === 'errors' && Boolean(j), j?.rowVersion);
  if (q.isPending) return <Skeleton label={tt('importJob.loadingTheJob')} rows={4} />;
  if (q.isError) return <ErrorState title={tt('importJob.theJobCouldNot')} error={q.error} onRetry={() => q.refetch()} />;
  const type = types.data?.types.find((t) => t.code === j.importType);
  const live = ['UPLOADED', 'VALIDATING', 'COMMITTING'].includes(j.status);
  const writing = commit.isPending || cancel.isPending;
  const recover = async (err, acceptedStates) => {
    const latest = await q.refetch();
    if (latest.isError || !acceptedStates.includes(latest.data?.status)) setError(errorInfo(err));
  };
  const go = () => {
    setError(null);
    commit.mutate({ id, skipInvalid: skip, ...(chunked ? { mode: 'CHUNKED' } : {}), version: j.rowVersion }, { onError: (err) => recover(err, ['COMMITTING', 'COMMITTED']) });
  };
  const stop = () => {
    if (!globalThis.confirm(tt(j.committedRows ? 'importJob.cancelPartial' : 'importJob.confirmCancel', { count: j.committedRows }))) return;
    setError(null);
    cancel.mutate(id, { onError: (err) => recover(err, ['CANCELLED']) });
  };
  const errorFile = async () => {
    setError(null);
    setDownloading(true);
    try { await saveFrom(`/jobs/${id}/errors?format=xlsx`, 'errors.xlsx'); }
    catch (err) { setError(errorInfo(err)); }
    finally { setDownloading(false); }
  };
  const selectTab = (key) => { setTab(key); setPage(1); };
  const onTabKey = (event) => {
    const i = TABS.indexOf(tab);
    const next = { ArrowRight: (i + 1) % TABS.length, ArrowLeft: (i + TABS.length - 1) % TABS.length, Home: 0, End: TABS.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    selectTab(TABS[next]);
    document.getElementById(`ij-tab-${TABS[next]}`)?.focus();
  };
  const pageOf = (total, size, unit) => (
    <div className="pager"><span>{tt(unit, { total, page })} {Math.max(1, Math.ceil(total / size))}</span><button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}><Truncate text={tt('importJob.previous')} /></button><button type="button" className="btn" disabled={page >= Math.ceil(total / size)} onClick={() => setPage(page + 1)}><Truncate text={tt('importJob.next')} /></button></div>
  );
  return (
    <section className="import-job eng-workspace" aria-labelledby="ij-title" data-testid="import-job" data-status={j.status}>
      <p className="muted small"><Link to="/import"><Truncate text={tt('importJob.importCenter')} /></Link>{' '}{tt('importJob.job', { id: j.id ?? '' })}</p>
      <PageHeader id="ij-title" title={<>{j.typeLabel}: {j.fileName}</>} meta={<><StatusBadge status={jobStatusLabels[j.status][0]} label={jobStatusLabels[j.status][1]} />{' '}{tt('importJob.startedByOnTemplate', { startedBy: j.startedBy ?? '', startedAt: formatDateTime(j.startedAt), templateVersion: j.templateVersion ?? '' })}.</>} />
      {live && <p role="status" aria-busy="true" data-testid="job-progress">{j.status === 'COMMITTING' ? tt('engDetail.saveRows', { a: j.progress }) : tt('importJob.checkingTheFile')} <progress max="100" value={j.progress} aria-label={tt('importJob.progress')} /></p>}
      {downloading && <p role="status">{tt('importCenter.preparingFile')}</p>}
      {writing && <p role="status">{tt(commit.isPending ? 'importJob.saving' : 'importJob.cancelling')}</p>}
      {['PARTIAL', 'CANCELLED'].includes(j.status) && j.committedRows > 0 && <p role="status">{tt('importJob.alreadySaved', { count: j.committedRows })}</p>}
      {error?.form && <p role="alert" className="error" data-testid="ij-error">{error.form}{error.correlationId ? ` (reference ${error.correlationId})` : ''}</p>}
      {j.lastError && <p role="alert" className="error" data-testid="job-last-error">{j.lastError}</p>}
      {j.structure.length > 0 && <div role="alert" className="error" data-testid="job-structure"><p>{tt('importJob.theFileCannotBe')}</p><ul>{j.structure.map((s) => <li key={s}>{s}</li>)}</ul></div>}
      {j.warnings.length > 0 && <ul className="muted small" data-testid="job-warnings">{j.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
      {j.totalRows > 0 && (
        <KpiRow data-testid="job-counts" aria-label={tt('importJob.counts')}>
          <KpiTile value={j.totalRows} label={tt('importJob.rowSInThe')} />
          <KpiTile value={j.validRows} label={tt('importJob.correct')} />
          <KpiTile value={j.errorRows} valueTestid="count-errors" label={tt('importJob.withErrors')} tone={j.errorRows ? 'warning' : 'neutral'} />
          <KpiTile value={j.createRows} label={tt(j.status === 'COMMITTED' ? 'importJob.created' : 'importJob.toCreate')} />
          <KpiTile value={j.updateRows} label={tt(j.status === 'COMMITTED' ? 'importJob.updated' : 'importJob.toUpdate')} />
          <KpiTile value={j.skipRows} label={tt('importJob.leftOut')} />
        </KpiRow>)}
      {j.status === 'COMMITTED' && <p role="status" className="notice" data-testid="job-result">{tt('importJob.importedCreatedUpdatedLeft', { created: j.result.created ?? '', updated: j.result.updated ?? '', skipped: j.result.skipped ?? '' })}{j.result.left ? tt('engDetail.notImported', { a: j.result.left }) : ''}.{j.result.refs?.length ? tt('engDetail.first', { a: j.result.refs.slice(0, 5).map((r) => r.ref).join(', ') }) : ''}</p>}
      <div className="actions">
        {types.isError && j.canCommit && <ErrorState title={tt('importCenter.theTemplatesCouldNot')} error={types.error} onRetry={() => types.refetch()} />}
        {j.canCommit && type?.canImport && (<>
          {j.errorRows > 0 && <label className="field"><span><input type="checkbox" disabled={writing} checked={skip} onChange={(e) => setSkip(e.target.checked)} data-testid="skip-invalid" />{' '}{tt('importJob.importOnlyTheCorrect', { validRows: j.validRows ?? '', errorRows: j.errorRows ?? '' })}</span></label>}
          {type?.chunked && <label className="field"><span><input type="checkbox" disabled={writing || j.mode === 'CHUNKED'} checked={chunked || j.mode === 'CHUNKED'} onChange={(e) => setChunked(e.target.checked)} />{' '}{tt('importJob.saveInChunksA')}</span></label>}
          <button type="button" className="btn btn-primary" disabled={writing || (j.errorRows > 0 && !skip) || j.createRows + j.updateRows === 0} onClick={go} data-testid="commit"><Truncate text={j.status === 'PARTIAL' ? tt('importJob.resumeTheImport') : tt('importJob.commitTheImport')} /></button>
        </>)}
        {j.canCancel && <button type="button" className="btn" disabled={writing} onClick={stop} data-testid="cancel"><Truncate text={tt('importJob.cancelTheJob')} /></button>}
        {j.errorCount > 0 && <button type="button" className="btn" disabled={downloading} onClick={errorFile} data-testid="error-file"><Truncate text={tt('importJob.downloadTheErrorFile')} /></button>}
        <button type="button" className="btn" onClick={() => navigateTo('/import')}><Truncate text={tt('importJob.backToTheImport')} /></button>
      </div>
      <div role="tablist" aria-label={tt('importJob.job2')} className="op-tabs" onKeyDown={onTabKey}>{TABS.map((key) => (
        <button key={key} id={`ij-tab-${key}`} role="tab" type="button" aria-controls="ij-panel" aria-selected={tab === key} tabIndex={tab === key ? 0 : -1} className={tab === key ? 'op-tab is-active' : 'op-tab'} onClick={() => selectTab(key)} data-testid={`tab-${key}`}><Truncate text={tt(`importJob.${key}`)} />{key === 'errors' && j.errorCount ? ` (${j.errorCount})` : ''}</button>
      ))}</div>
      <div role="tabpanel" id="ij-panel" aria-labelledby={`ij-tab-${tab}`} tabIndex={0}>
      {tab === 'preview' && (!ready ? <EmptyState compact title={tt('importJob.noPreviewYet')} message={live ? tt('importJob.theFileIsBeing') : tt(j.status === 'CANCELLED' ? 'importJob.cancelledPreview' : 'importJob.thisJobHasNo')} /> : preview.isPending ? <Skeleton label={tt('importJob.loadingThePreview')} rows={3} /> : preview.isError ? <ErrorState title={tt('importJob.thePreviewCouldNot')} error={preview.error} onRetry={() => preview.refetch()} /> : (
        <div>
          <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('importJob.previewOfTheRows')}><table className="grid" data-testid="preview-table"><thead><tr><th>{tt('importJob.row')}</th><th>{tt('importJob.whatHappens')}</th>{preview.data.columns.map((c) => <th key={c.key}><Truncate text={c.label} /></th>)}</tr></thead>
            <tbody>{preview.data.rows.map((r) => <tr key={r.line} data-testid={`row-${r.line}`}><th scope="row" data-label={tt('importJob.row')}>{r.line}</th><td data-label={tt('importJob.whatHappens')}><StatusBadge status={actionLabels[r.action][0]} label={actionLabels[r.action][1]} /></td>{preview.data.columns.map((c) => <td key={c.key} data-label={c.label} className={r.errors.some((e) => e.column === c.key) ? 'error' : undefined}>{r.cells[c.key]}</td>)}</tr>)}</tbody></table></div>
          {pageOf(preview.data.total, preview.data.limit, 'importJob.rowSPageOf')}
        </div>))}
      {tab === 'errors' && (errs.isPending ? <Skeleton label={tt('importJob.loadingTheErrors')} rows={3} /> : errs.isError ? <ErrorState title={tt('importJob.theErrorsCouldNot')} error={errs.error} onRetry={() => errs.refetch()} /> : errs.data.total === 0 ? <EmptyState compact title={tt('importJob.noErrors')} message={tt('importJob.noRecordedErrors')} /> : (
        <div>
          <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('importJob.errors')}><table className="grid" data-testid="errors-table"><thead><tr><th>{tt('importJob.sheet')}</th><th>{tt('importJob.row')}</th><th>{tt('importJob.column')}</th><th>{tt('importJob.value')}</th><th>{tt('importJob.whatIsWrong')}</th></tr></thead>
            <tbody>{errs.data.rows.map((e) => <tr key={e.id}><td data-label={tt('importJob.sheet')}>{e.sheet}</td><th scope="row" data-label={tt('importJob.row')}>{e.row || ''}</th><td data-label={tt('importJob.column')}>{e.column}</td><td data-label={tt('importJob.value')}>{e.value}</td><td data-label={tt('importJob.whatIsWrong')}>{e.message}</td></tr>)}</tbody></table></div>
          {pageOf(errs.data.total, errs.data.limit, 'importJob.errorsPage')}
        </div>))}
      {tab === 'details' && (
        <dl className="verify-facts" data-testid="job-details">
          <dt><Truncate text={tt('importJob.file')} lines={2} /></dt><dd>{j.fileName}</dd><dt><Truncate text={tt('importJob.fingerprint')} lines={2} /></dt><dd><code>{j.fileHash.slice(0, 24)}</code></dd><dt><Truncate text={tt('importJob.existingRecords')} lines={2} /></dt><dd>{onExistingLabels[j.onExisting]}</dd><dt><Truncate text={tt('importJob.mode')} lines={2} /></dt><dd>{j.mode === 'CHUNKED' ? tt('importJob.inChunks') : tt('importJob.allOrNothing')}</dd>
          <dt><Truncate text={tt('importJob.checked')} lines={2} /></dt><dd>{j.validatedAt ? formatDateTime(j.validatedAt) : ''}</dd><dt><Truncate text={tt('importJob.committed')} lines={2} /></dt><dd>{j.committedAt ? `${formatDateTime(j.committedAt)} by ${j.committedBy}` : ''}</dd>
          {j.cancelledAt && <><dt><Truncate text={tt('importJob.cancelled')} lines={2} /></dt><dd>{formatDateTime(j.cancelledAt)}</dd></>}
        </dl>)}
      </div>
    </section>
  );
}
