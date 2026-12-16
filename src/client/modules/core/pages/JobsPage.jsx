import { EmptyState } from '../../../platform/feedback/states.jsx';
import './setup.css';
import Truncate from '../../../platform/design/Truncate.jsx';
import { useRef, useState } from 'react';
import { useCancelJob, useJobs, useRetryJob } from '../api/index.js';
import { formatDateTime, toCsv } from '../../../platform/format.js';
import { FormDialog, Link, Pager, QueryState, can, downloadCsv, errorInfo, usePageTitle } from './ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

import AuditListFilters from './AuditListFilters.jsx';
import { useAuditListLocation, useAuditPageBounds } from './useAuditListLocation.js';
import './JobsPage.css';

const STATUSES = ['', 'QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELLED'];
const LABEL = { QUEUED: 'Queued', RUNNING: 'Running', SUCCEEDED: 'Done', FAILED: 'Failed', CANCELLED: 'Cancelled' };
const CHIP = { QUEUED: 'chip-status-soft-closed', RUNNING: 'chip-status-open', SUCCEEDED: 'chip-on', FAILED: 'chip-status-closed', CANCELLED: 'chip-off' };
const duration = (ms) => (ms == null ? '-' : ms < 1000 ? `${ms} ms` : ms < 60_000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / 60_000)} min`);

export default function JobsPage({ session }) {
  const t = useT('core');
  usePageTitle(t('jobs.backgroundJobs'));
  const { page, value, update } = useAuditListLocation();
  const status = STATUSES.includes(value('filter[status]')) ? value('filter[status]') : '';
  const sort = value('sort') === 'id' ? 'id' : '-id';
  const entry = value('entry');
  const query = useJobs({ page, status, sort });
  useAuditPageBounds(query, page, update);
  const loading = query.isPlaceholderData || (query.isSuccess && page > Math.max(1, query.data.meta.totalPages));
  const result = query.isSuccess && !loading ? query.data : null;
  const setFilter = (key, next) => update({ [key]: next, page: 1, entry: '' });
  const cancel = useCancelJob();
  const retry = useRetryJob();
  const [target, setTarget] = useState(null);
  const [action, setAction] = useState('cancel');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const dialog = useRef(null);
  const canManage = can(session, 'core.jobs.manage');
  const rows = result?.data ?? [];

  const open = (job, kind) => {
    setTarget(job);
    setAction(kind);
    setError(null);
    dialog.current?.showModal();
  };
  const submit = async (f) => {
    setError(null);
    try {
      const out = await (action === 'cancel' ? cancel : retry).mutateAsync({ id: target.id, reason: String(f.get('reason')) });
      dialog.current?.close();
      setNotice(action === 'cancel' ? (out.cancelRequested && out.status === 'RUNNING' ? `Cancellation requested for job ${target.id}; it stops at its next check.` : `Job ${target.id} cancelled.`) : `Job ${target.id} queued again as job ${out.id}.`);
    } catch (err) {
      setError(errorInfo(err));
    }
  };
  const exportCsv = () =>
    downloadCsv('background-jobs.csv', toCsv(
      ['ID', 'Type', 'Status', 'Progress %', 'Attempts', 'Started (IST)', 'Duration', 'Started by', 'Error'],
      rows.map((j) => [j.id, j.type, LABEL[j.status], j.progress, `${j.attempts}/${j.maxAttempts}`, j.startedAt ? formatDateTime(j.startedAt) : '', duration(j.durationMs), j.createdBy, j.error]),
    ), undefined, rows.length);

  return (
    <section data-setup-page="" className="audit-list jobs-list" aria-labelledby="page-title">
      <nav aria-label={t('jobs.breadcrumb')} className="breadcrumb">{t('jobs.administrationOperationsBackgroundJobs')}</nav>
      <PageHeader id="page-title" title={t('jobs.backgroundJobs')} subtitle={<>{t('jobs.heavyAndScheduledWork')}{' '}<Link to="/admin/operations">{t('jobs.backToTheMonitor')}</Link></>} />
      <div className="toolbar">
        <AuditListFilters>
          <div className="toolbar">
            <label className="field field-inline"><span>{t('jobs.status')}</span>
              <select value={status} onChange={(e) => setFilter('filter[status]', e.target.value)} data-testid="job-status">
                {STATUSES.map((s) => <option key={s} value={s}>{s ? LABEL[s] : t('jobs.all')}</option>)}
              </select>
            </label>
            <label className="field field-inline"><span>{t('integrationLog.sortBy')}</span>
              <select value={sort} onChange={(e) => setFilter('sort', e.target.value)}>
                <option value="-id">{t('integrationLog.newest')}</option>
                <option value="id">{t('integrationLog.oldest')}</option>
              </select>
            </label>
          </div>
        </AuditListFilters>
        <button type="button" className="btn" onClick={exportCsv} disabled={rows.length === 0}><Truncate text={t('jobs.exportCsv')} /></button>
      </div>
      <p role="status" className="notice">{notice}</p>
      <QueryState query={loading ? { isPending: true } : query} what={t('ui.backgroundJobs')} permission="core.jobs.view" />
      {result && rows.length === 0 && <EmptyState title={t('jobs.noJobs')} message={status ? t('jobs.noJobsInThis') : t('jobs.noBackgroundJobHas')} />}
      {rows.length > 0 && (
        <>
          <div className="table-wrap" role="region" tabIndex={0} aria-label={t('jobs.backgroundJobs')}>
            <table>
              <caption className="sr-only">{t('jobs.backgroundJobs')}</caption>
              <thead><tr><th className="num">{t('jobs.id')}</th><th>{t('jobs.job')}</th><th>{t('jobs.status')}</th><th>{t('jobs.progress')}</th><th className="num">{t('jobs.attempts')}</th><th>{t('jobs.startedIst')}</th><th>{t('jobs.took')}</th><th>{t('jobs.log')}</th><th /></tr></thead>
              <tbody>
                {rows.map((j) => (
                  <tr key={j.id} data-testid={`job-${j.id}`}>
                    <td data-label={t('jobs.id')} className="num">{j.id}</td>
                    <td data-label={t('jobs.job')}><code>{j.type}</code><div className="muted small">{t('jobs.by', { createdBy: j.createdBy ?? '' })}{j.scheduleCode ? ` (${j.scheduleCode})` : ''}</div></td>
                    <td data-label={t('jobs.status')}><span className={`chip ${CHIP[j.status]}`}>{LABEL[j.status]}</span>{j.cancelRequested && j.status === 'RUNNING' ? <div className="muted small">{t('jobs.cancelling')}</div> : null}</td>
                    <td data-label={t('jobs.progress')}><progress max="100" value={j.progress} aria-label={`Job ${j.id} progress`} /> <span className="small">{j.progress}%</span>{j.progressMessage ? <div className="muted small">{j.progressMessage}</div> : null}</td>
                    <td data-label={t('jobs.attempts')} className="num">{j.attempts}/{j.maxAttempts}</td>
                    <td data-label={t('ui.started')}>{j.startedAt ? formatDateTime(j.startedAt) : '-'}</td>
                    <td data-label={t('jobs.took')}>{duration(j.durationMs)}</td>
                    <td data-label={t('jobs.log')}>
                      {j.error && <div className="field-error">{j.error}</div>}
                      <details open={entry === String(j.id)}><summary onClick={(event) => {
                        event.preventDefault();
                        const next = entry === String(j.id) ? '' : String(j.id);
                        update({ entry: next }, Boolean(next));
                      }}>{t('jobs.lines', { logCount: j.log.length ?? '' })}</summary><pre className="payload">{j.log.join('\n') || 'No log lines.'}{j.result ? `\n\nResult: ${JSON.stringify(j.result)}` : ''}</pre></details>
                    </td>
                    <td>
                      {canManage && ['QUEUED', 'RUNNING'].includes(j.status) && <button type="button" className="link" aria-label={`Cancel job ${j.id}`} onClick={() => open(j, 'cancel')}><Truncate text={t('jobs.cancel')} /></button>}
                      {canManage && ['FAILED', 'CANCELLED'].includes(j.status) && <button type="button" className="link" aria-label={`Retry job ${j.id}`} onClick={() => open(j, 'retry')}><Truncate text={t('jobs.retry')} /></button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {result && <Pager meta={result.meta} page={page} setPage={(next) => update({ page: next, entry: '' })} noun="jobs" />}

      <FormDialog dialogRef={dialog} title={target ? `${action === 'cancel' ? 'Cancel' : 'Retry'} job ${target.id}` : ''} error={error} busy={cancel.isPending || retry.isPending} submitLabel={action === 'cancel' ? 'Cancel job' : 'Retry job'} onSubmit={submit}>
        <p>{action === 'cancel' ? t('jobs.aQueuedJobStops') : t('jobs.theJobIsQueued')}</p>
      </FormDialog>
    </section>
  );
}
