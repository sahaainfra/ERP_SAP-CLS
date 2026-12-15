import { useEngLabels } from './useEngLabels.js';
import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useMemo, useRef, useState } from 'react';
import './ImportCenterPage.css';
import Icon from '../../platform/design/Icon.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { saveHistory, saveFrom, uploadFile, useImportTypes, useJobs } from '../../platform/excel/api.js';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { JOB_STATUS, ON_EXISTING, jobLink } from './excel-common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Import Center (part 04.13, section 7.1): the imports the person may run (download the template, fill it, upload it), and the history of the jobs. Nothing is saved by an upload: the file is checked and
// the job page shows the preview, the errors and the commit. Templates and history come from the engine; the person sees only what their rights allow.
const EMPTY = { status: '', importType: '', q: '', scope: 'all', sort: 'newest' };
const PAGES = [25, 50, 100];

function Upload({ types, chosen, onChoose, busy, setBusy }) {
  const tt = useT('eng');
  const onExistingLabels = useEngLabels(ON_EXISTING);
  const [file, setFile] = useState(null);
  const [onExisting, setOnExisting] = useState('ERROR');
  const attempt = useRef(null);
  const [error, setError] = useState(null);
  const t = types.find((x) => x.code === chosen);
  const go = async (e) => {
    e.preventDefault();
    if (!file || !t?.canImport || busy) return;
    attempt.current ??= globalThis.crypto.randomUUID();
    setError(null);
    setBusy(true);
    try { const j = await uploadFile({ type: chosen, file, onExisting, key: attempt.current }); navigateTo(jobLink(j.id)); } catch (er) { setError(errorInfo(er)); setBusy(false); }
  };
  return (
    <form className="card form-grid ic-upload" onSubmit={go} aria-label={tt('importCenter.uploadAFilledTemplate')} aria-busy={busy} data-testid="upload-form">
      <h2><Truncate text={tt('importCenter.uploadAFilledTemplate')} lines={2} /></h2>
      <Field label={tt('importCenter.whatYouAreImporting')} name="type" error={error}>
        <select required disabled={busy} value={chosen} onChange={(e) => onChoose(e.target.value)} data-testid="upload-type"><option value="">{tt('importCenter.chooseTheImport')}</option>{types.filter((x) => x.canImport).map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select>
      </Field>
      {t && t.onExisting.length > 1 && (
        <Field label={tt('importCenter.recordsThatAlreadyExist')} name="onExisting" error={error}>
          <select disabled={busy} value={onExisting} onChange={(e) => { setOnExisting(e.target.value); attempt.current = null; setError(null); }} data-testid="upload-existing">{t.onExisting.map((k) => <option key={k} value={k}>{onExistingLabels[k]}</option>)}</select>
        </Field>)}
      <Field label={tt('importCenter.theFilledTemplateXlsx')} name="file" error={error}>
        <input required disabled={!chosen || busy} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => { setFile(e.target.files?.[0] ?? null); attempt.current = null; setError(null); }} data-testid="upload-file" />
      </Field>
      {error?.form && <p role="alert" className="error" data-testid="upload-error">{error.form}{error.correlationId ? ` (reference ${error.correlationId})` : ''}</p>}
      <ActionBar><button type="submit" className="btn btn-primary" disabled={!chosen || !file || busy} data-testid="upload-go"><Icon name="erp.action.import" size={16} />{' '}{busy ? tt('importCenter.uploading') : tt('importCenter.uploadAndCheck')}</button></ActionBar>
    </form>
  );
}

export default function ImportCenterPage() {
  const tt = useT('eng');
  const jobStatusLabels = useEngLabels(JOB_STATUS);
  const importColumns = useMemo(() => [
    { key: 'label', label: tt('importCenter.import') },
    { key: 'module', label: tt('importCenter.module') },
    { key: 'version', label: tt('importCenter.version'), type: 'number' },
    { key: 'columns', label: tt('importCenter.columns'), value: r => r.columns.map(c => c.label).join(', ') },
    { key: 'lastJob', label: tt('importCenter.lastUpload'), type: 'date', value: r => r.lastJob?.at },
  ], [tt]);
  usePageTitle(tt('importCenter.importCenter'));
  const types = useImportTypes();
  const [filters, setFilters] = useState(EMPTY);
  const [limit, setLimit] = useState(25);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [chosen, setChosen] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(null);
  const query = useMemo(() => ({ ...filters, limit, offset: (page - 1) * limit }), [filters, limit, page]);
  const jobs = useJobs(query);
  if (types.error?.status === 403) return <NoPermission what={tt('engWhat.theImportCenter')} permission="xl.import.use" />;
  const d = jobs.isPlaceholderData ? undefined : jobs.data;
  const filtered = Boolean(filters.q || filters.status || filters.importType || filters.scope === 'mine');
  const pages = d ? Math.max(1, Math.ceil(d.total / limit)) : 1;
  const set = (patch) => { setFilters((f) => ({ ...f, ...patch })); setPage(1); };
  const choose = (code, fromTable = false) => {
    setChosen(code);
    requestAnimationFrame(() => document.querySelector(fromTable ? '[data-testid="upload-file"]' : '[data-testid="upload-type"]')?.focus());
  };
  const download = async (action) => {
    if (downloading) return;
    setDownloading(true);
    setError(null);
    setNotice(tt('importCenter.preparingFile'));
    try {
      const name = await action();
      setNotice(tt('importCenter.fileReady', { name }));
    } catch (err) {
      setNotice('');
      setError(errorInfo(err));
    } finally {
      setDownloading(false);
    }
  };
  const file = (path, name) => download(() => saveFrom(path, name));
  const exportJobs = (format) => download(() => saveHistory(format, filters));
  return (
    <section className="import-center eng-workspace" aria-labelledby="ic-title" data-testid="import-center">
      <PageHeader id="ic-title" title={tt('importCenter.importCenter')} subtitle={tt('importCenter.bringManyRecordsIn')} />
      {notice && <p role="status" className="notice" data-testid="ic-notice">{notice}</p>}
      {error?.form && <p role="alert" className="error" data-testid="ic-error">{error.form}{error.correlationId ? ` (reference ${error.correlationId})` : ''}</p>}
      <h2><Truncate text={tt('importCenter.templates')} lines={2} /></h2>
      {types.isPending && <Skeleton label={tt('importCenter.loadingTheTemplates')} rows={3} />}
      {types.isError && types.error?.status !== 403 && <ErrorState title={tt('importCenter.theTemplatesCouldNot')} error={types.error} onRetry={() => types.refetch()} />}
      {types.data && (types.data.types.length === 0 ? <EmptyState title={tt('importCenter.nothingToImport')} message={tt('engMessage.noImportIsOpenToYou')} /> : (
        <PlainTable title={tt('importCenter.importTemplates')} rows={types.data.types} columns={importColumns} actions={tt('importCenter.actions')} testId="template-table">
          {(t) => (
          <tr key={t.code} data-testid={`type-${t.code}`}>
            <th scope="row" data-label={tt('importCenter.import')}><Truncate text={t.label} /><br /><span className="muted small"><Truncate text={t.description} lines={2} /></span></th><td data-label={tt('importCenter.module')}>{t.module}</td><td data-label={tt('importCenter.version')}>{t.version}</td>
            <td data-label={tt('importCenter.columns')}>{t.columns.map((c) => c.label + (c.required ? ' *' : '')).join(', ')}</td>
            <td data-label={tt('importCenter.lastUpload')}>{t.lastJob ? `${jobStatusLabels[t.lastJob.status][1]}, ${formatDateTime(t.lastJob.at)}` : ''}</td>
            <td data-label={tt('importCenter.actions')} className="srch-tools">
              {t.canImport && <button type="button" className="btn btn-small" disabled={downloading} onClick={() => file(`/templates/${t.code}/download`, `${t.code}.xlsx`)} data-testid={`download-${t.code}`}><Truncate text={tt('importCenter.downloadTemplate')} /></button>}
              {t.canImport && <button type="button" className="btn btn-small btn-primary" disabled={busy} onClick={() => choose(t.code, true)}><Truncate text={tt('importCenter.upload')} /></button>}
              {t.canExport && <button type="button" className="btn btn-small" disabled={downloading} onClick={() => file(`/templates/${t.code}/export`, `${t.code}-data.xlsx`)}><Truncate text={tt('importCenter.exportTheData')} /></button>}
            </td>
          </tr>)}
        </PlainTable>))}
      {types.data?.types.some((t) => t.canImport) && <Upload key={chosen} types={types.data.types} chosen={chosen} onChoose={choose} busy={busy} setBusy={setBusy} />}
      <h2><Truncate text={tt('importCenter.history')} lines={2} /></h2>
      <div className="srch-tools"><button type="button" className="btn" disabled={downloading} onClick={() => exportJobs('xlsx')}><Icon name="erp.action.export" size={16} />{' '}{tt('importCenter.exportXlsx')}</button><button type="button" className="btn" disabled={downloading} onClick={() => exportJobs('csv')}><Truncate text={tt('importCenter.exportCsv')} /></button><button type="button" className="btn" disabled={downloading} onClick={() => exportJobs('pdf')}><Truncate text={tt('importCenter.exportPdf')} /></button></div>
      <form className="srch-form" role="search" aria-label={tt('importCenter.filters')} onSubmit={(e) => e.preventDefault()}>
        <label className="field"><span>{tt('importCenter.import')}</span><select value={filters.importType} onChange={(e) => set({ importType: e.target.value })}><option value="">{tt('importCenter.anyImport')}</option>{(types.data?.types ?? []).map((t) => <option key={t.code} value={t.code}>{t.label}</option>)}</select></label>
        <label className="field"><span>{tt('importCenter.status')}</span><select value={filters.status} onChange={(e) => set({ status: e.target.value })}><option value="">{tt('importCenter.anyStatus')}</option>{Object.entries(jobStatusLabels).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
        {jobs.data?.canViewAll && <label className="field"><span>{tt('importCenter.whoseJobs')}</span><select value={filters.scope} onChange={(e) => set({ scope: e.target.value })}><option value="all">{tt('importCenter.everybodyS')}</option><option value="mine">{tt('importCenter.mine')}</option></select></label>}
        <label className="field"><span>{tt('importCenter.fileOrPerson')}</span><input type="search" maxLength={80} value={filters.q} onChange={(e) => set({ q: e.target.value })} /></label>
        <label className="field"><span>{tt('importCenter.order')}</span><select value={filters.sort} onChange={(e) => set({ sort: e.target.value })}><option value="newest">{tt('importCenter.newestFirst')}</option><option value="oldest">{tt('importCenter.oldestFirst')}</option><option value="type">{tt('importCenter.import')}</option><option value="status">{tt('importCenter.status')}</option></select></label>
        {JSON.stringify(filters) !== JSON.stringify(EMPTY) && <button type="button" className="btn" onClick={() => set(EMPTY)}><Truncate text={tt('importCenter.clearFilters')} /></button>}
      </form>
      {(jobs.isPending || jobs.isPlaceholderData) && <Skeleton label={tt('importCenter.loadingTheHistory')} rows={3} />}
      {jobs.isError && jobs.error?.status !== 403 && <ErrorState title={tt('importCenter.theHistoryCouldNot')} error={jobs.error} onRetry={() => jobs.refetch()} />}
      {d && (d.rows.length === 0 ? <EmptyState title={tt(filtered ? 'importCenter.noMatches' : 'importCenter.noImportYet')} message={tt(filtered ? 'importCenter.adjustFilters' : 'importCenter.startHistory')} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('importCenter.importJobs')}>
          <table className="grid" data-testid="jobs-table">
            <thead><tr><th>{tt('importCenter.job')}</th><th>{tt('importCenter.import')}</th><th>{tt('importCenter.file')}</th><th>{tt('importCenter.status')}</th><th>{tt('importCenter.rows')}</th><th>{tt('importCenter.started')}</th></tr></thead>
            <tbody>{d.rows.map((j) => (
              <tr key={j.id} data-testid={`job-${j.id}`}>
                <th scope="row" data-label={tt('importCenter.job')}><Link to={jobLink(j.id)}>#{j.id}</Link></th><td data-label={tt('importCenter.import')}>{j.typeLabel}</td><td data-label={tt('importCenter.file')}>{j.fileName}</td>
                <td data-label={tt('importCenter.status')}><StatusBadge status={jobStatusLabels[j.status][0]} label={jobStatusLabels[j.status][1]} /></td>
                <td data-label={tt('importCenter.rows')}>{j.totalRows} <span className="muted small">({j.validRows}{' '}{tt('importCenter.correctWithErrors', { errorRows: j.errorRows ?? '' })}</span></td>
                <td data-label={tt('importCenter.started')}>{formatDateTime(j.startedAt)}<br /><span className="muted small">{j.startedBy}</span></td>
              </tr>))}</tbody>
          </table>
        </div>))}
      {d && <div className="pager"><span>{d?.total ?? 0}{' '}{tt('importCenter.jobSPageOf', { page: page ?? '' })}{' '}{pages}</span>
        <select aria-label={tt('importCenter.rowsOnAPage')} value={limit} onChange={(e) => { setLimit(Number(e.target.value)); setPage(1); }}>{PAGES.map((n) => <option key={n} value={n}>{tt('importCenter.aPage', { n: n ?? '' })}</option>)}</select>
        <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}><Truncate text={tt('importCenter.previous')} /></button><button type="button" className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}><Truncate text={tt('importCenter.next')} /></button></div>}
    </section>
  );
}
