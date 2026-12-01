import { useMemo, useRef, useState } from 'react';
import Icon from '../../platform/design/Icon.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { authHeaders, jobsExportUrl, saveFrom, uploadFile, useImportTypes, useJobs } from '../../platform/excel/api.js';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { JOB_STATUS, ON_EXISTING, jobLink } from './excel-common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Import Center (part 04.13, section 7.1): the imports the person may run (download the template, fill it, upload it), and the history of the jobs. Nothing is saved by an upload: the file is checked and
// the job page shows the preview, the errors and the commit. Templates and history come from the engine; the person sees only what their rights allow.
const EMPTY = { status: '', importType: '', q: '', scope: 'all', sort: 'newest' };
const PAGES = [25, 50, 100];

function Upload({ types, chosen, onChoose }) {
  const tt = useT('eng');
  const [file, setFile] = useState(null);
  const [onExisting, setOnExisting] = useState('ERROR');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const ref = useRef(null);
  const t = types.find((x) => x.code === chosen);
  const go = async (e) => {
    e.preventDefault(); setError(null); setBusy(true);
    try { const j = await uploadFile({ type: chosen, file, onExisting }); navigateTo(jobLink(j.id)); } catch (er) { setError(errorInfo(er)); setBusy(false); }
  };
  return (
    <form className="card form-grid" onSubmit={go} aria-label={tt('importCenter.uploadAFilledTemplate')} data-testid="upload-form">
      <h2>{tt('importCenter.uploadAFilledTemplate')}</h2>
      <Field label={tt('importCenter.whatYouAreImporting')} name="type" error={error}>
        <select value={chosen} onChange={(e) => { onChoose(e.target.value); setOnExisting('ERROR'); }} data-testid="upload-type"><option value="">{tt('importCenter.chooseTheImport')}</option>{types.filter((x) => x.canImport).map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select>
      </Field>
      {t && t.onExisting.length > 1 && (
        <Field label={tt('importCenter.recordsThatAlreadyExist')} name="onExisting" error={error}>
          <select value={onExisting} onChange={(e) => setOnExisting(e.target.value)} data-testid="upload-existing">{t.onExisting.map((k) => <option key={k} value={k}>{ON_EXISTING[k]}</option>)}</select>
        </Field>)}
      <Field label={tt('importCenter.theFilledTemplateXlsx')} name="file" error={error}>
        <input ref={ref} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => setFile(e.target.files?.[0] ?? null)} data-testid="upload-file" />
      </Field>
      {error?.form && <p role="alert" className="error" data-testid="upload-error">{error.form}{error.correlationId ? ` (reference ${error.correlationId})` : ''}</p>}
      <div className="actions"><button type="submit" className="btn btn-primary" disabled={!chosen || !file || busy} data-testid="upload-go"><Icon name="erp.action.import" size={16} />{' '}{tt('importCenter.uploadAndCheck')}</button></div>
    </form>
  );
}

export default function ImportCenterPage() {
  const tt = useT('eng');
  usePageTitle(tt('importCenter.importCenter'));
  const types = useImportTypes();
  const [filters, setFilters] = useState(EMPTY);
  const [limit, setLimit] = useState(25);
  const [page, setPage] = useState(1);
  const [chosen, setChosen] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(null);
  const query = useMemo(() => ({ ...filters, limit, offset: (page - 1) * limit }), [filters, limit, page]);
  const jobs = useJobs(query);
  if (types.error?.status === 403) return <NoPermission what="the Import Center" permission="xl.import.use" />;
  const d = jobs.data;
  const pages = d ? Math.max(1, Math.ceil(d.total / limit)) : 1;
  const set = (patch) => { setFilters((f) => ({ ...f, ...patch })); setPage(1); };
  const file = async (path, name) => { setError(null); setNotice(''); try { setNotice(`${await saveFrom(path, name)} is ready.`); } catch (e) { setError(errorInfo(e)); } };
  const exportJobs = async (format) => {
    const res = await fetch(jobsExportUrl(format, { status: filters.status, importType: filters.importType }), { headers: { ...authHeaders(), 'x-correlation-id': globalThis.crypto.randomUUID() } });
    if (!res.ok) { setNotice('The export could not be prepared.'); return; }
    const url = URL.createObjectURL(await res.blob());
    Object.assign(document.createElement('a'), { href: url, download: `import-history.${format}` }).click();
    URL.revokeObjectURL(url);
  };
  return (
    <section aria-labelledby="ic-title" data-testid="import-center">
      <PageHeader id="ic-title" title={tt('importCenter.importCenter')} subtitle={tt('importCenter.bringManyRecordsIn')} />
      {notice && <p role="status" className="notice" data-testid="ic-notice">{notice}</p>}
      {error?.form && <p role="alert" className="error" data-testid="ic-error">{error.form}{error.correlationId ? ` (reference ${error.correlationId})` : ''}</p>}
      <h2>{tt('importCenter.templates')}</h2>
      {types.isPending && <Skeleton label={tt('importCenter.loadingTheTemplates')} rows={3} />}
      {types.isError && types.error?.status !== 403 && <ErrorState title={tt('importCenter.theTemplatesCouldNot')} error={types.error} onRetry={() => types.refetch()} />}
      {types.data && (types.data.types.length === 0 ? <EmptyState title={tt('importCenter.nothingToImport')} message="No import is open to you. An import needs its own right (for example org.designation.import); ask the administrator." /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('importCenter.importTemplates')}>
          <table className="grid" data-testid="template-table">
            <thead><tr><th>{tt('importCenter.import')}</th><th>{tt('importCenter.module')}</th><th>{tt('importCenter.version')}</th><th>{tt('importCenter.columns')}</th><th>{tt('importCenter.lastUpload')}</th><th><span className="sr-only">{tt('importCenter.actions')}</span></th></tr></thead>
            <tbody>{types.data.types.map((t) => (
              <tr key={t.code} data-testid={`type-${t.code}`}>
                <th scope="row" data-label="Import">{t.label}<br /><span className="muted small">{t.description}</span></th><td data-label="Module">{t.module}</td><td data-label="Version">{t.version}</td>
                <td data-label="Columns">{t.columns.map((c) => c.label + (c.required ? ' *' : '')).join(', ')}</td>
                <td data-label="Last upload">{t.lastJob ? `${JOB_STATUS[t.lastJob.status][1]}, ${formatDateTime(t.lastJob.at)}` : ''}</td>
                <td data-label="Actions" className="srch-tools">
                  {t.canImport && <button type="button" className="btn btn-small" onClick={() => file(`/templates/${t.code}/download`, `${t.code}.xlsx`)} data-testid={`download-${t.code}`}>{tt('importCenter.downloadTemplate')}</button>}
                  {t.canImport && <button type="button" className="btn btn-small btn-primary" onClick={() => { setChosen(t.code); document.querySelector('[data-testid="upload-form"]')?.scrollIntoView?.({ block: 'center' }); }}>{tt('importCenter.upload')}</button>}
                  {t.canExport && <button type="button" className="btn btn-small" onClick={() => file(`/templates/${t.code}/export`, `${t.code}-data.xlsx`)}>{tt('importCenter.exportTheData')}</button>}
                </td>
              </tr>))}</tbody>
          </table>
        </div>))}
      {types.data?.types.some((t) => t.canImport) && <Upload types={types.data.types} chosen={chosen} onChoose={setChosen} />}
      <h2>{tt('importCenter.history')}</h2>
      <div className="srch-tools"><button type="button" className="btn" onClick={() => exportJobs('xlsx')}><Icon name="erp.action.export" size={16} />{' '}{tt('importCenter.exportXlsx')}</button><button type="button" className="btn" onClick={() => exportJobs('csv')}>{tt('importCenter.exportCsv')}</button><button type="button" className="btn" onClick={() => exportJobs('pdf')}>{tt('importCenter.exportPdf')}</button></div>
      <form className="srch-form" role="search" aria-label={tt('importCenter.filters')} onSubmit={(e) => e.preventDefault()}>
        <label className="field"><span>{tt('importCenter.import')}</span><select value={filters.importType} onChange={(e) => set({ importType: e.target.value })}><option value="">{tt('importCenter.anyImport')}</option>{(types.data?.types ?? []).map((t) => <option key={t.code} value={t.code}>{t.label}</option>)}</select></label>
        <label className="field"><span>{tt('importCenter.status')}</span><select value={filters.status} onChange={(e) => set({ status: e.target.value })}><option value="">{tt('importCenter.anyStatus')}</option>{Object.entries(JOB_STATUS).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
        {d?.canViewAll && <label className="field"><span>{tt('importCenter.whoseJobs')}</span><select value={filters.scope} onChange={(e) => set({ scope: e.target.value })}><option value="all">{tt('importCenter.everybodyS')}</option><option value="mine">{tt('importCenter.mine')}</option></select></label>}
        <label className="field"><span>{tt('importCenter.fileOrPerson')}</span><input type="search" value={filters.q} onChange={(e) => set({ q: e.target.value })} /></label>
        <label className="field"><span>{tt('importCenter.order')}</span><select value={filters.sort} onChange={(e) => set({ sort: e.target.value })}><option value="newest">{tt('importCenter.newestFirst')}</option><option value="oldest">{tt('importCenter.oldestFirst')}</option><option value="type">{tt('importCenter.import')}</option><option value="status">{tt('importCenter.status')}</option></select></label>
        {JSON.stringify(filters) !== JSON.stringify(EMPTY) && <button type="button" className="btn" onClick={() => set(EMPTY)}>{tt('importCenter.clearFilters')}</button>}
      </form>
      {jobs.isPending && <Skeleton label={tt('importCenter.loadingTheHistory')} rows={3} />}
      {jobs.isError && jobs.error?.status !== 403 && <ErrorState title={tt('importCenter.theHistoryCouldNot')} error={jobs.error} onRetry={() => jobs.refetch()} />}
      {d && (d.rows.length === 0 ? <EmptyState title={tt('importCenter.noImportYet')} message="Upload a filled template to start. Each upload is kept here with its result." /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('importCenter.importJobs')}>
          <table className="grid" data-testid="jobs-table">
            <thead><tr><th>{tt('importCenter.job')}</th><th>{tt('importCenter.import')}</th><th>{tt('importCenter.file')}</th><th>{tt('importCenter.status')}</th><th>{tt('importCenter.rows')}</th><th>{tt('importCenter.started')}</th></tr></thead>
            <tbody>{d.rows.map((j) => (
              <tr key={j.id} data-testid={`job-${j.id}`}>
                <th scope="row" data-label="Job"><Link to={jobLink(j.id)}>#{j.id}</Link></th><td data-label="Import">{j.typeLabel}</td><td data-label="File">{j.fileName}</td>
                <td data-label="Status"><StatusBadge status={JOB_STATUS[j.status][0]} label={JOB_STATUS[j.status][1]} /></td>
                <td data-label="Rows">{j.totalRows} <span className="muted small">({j.validRows}{' '}{tt('importCenter.correctWithErrors', { errorRows: j.errorRows ?? '' })}</span></td>
                <td data-label="Started">{formatDateTime(j.startedAt)}<br /><span className="muted small">{j.startedBy}</span></td>
              </tr>))}</tbody>
          </table>
        </div>))}
      <div className="pager"><span>{d?.total ?? 0}{' '}{tt('importCenter.jobSPageOf', { page: page ?? '' })}{' '}{pages}</span>
        <select aria-label={tt('importCenter.rowsOnAPage')} value={limit} onChange={(e) => { setLimit(Number(e.target.value)); setPage(1); }}>{PAGES.map((n) => <option key={n} value={n}>{tt('importCenter.aPage', { n: n ?? '' })}</option>)}</select>
        <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>{tt('importCenter.previous')}</button><button type="button" className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}>{tt('importCenter.next')}</button></div>
    </section>
  );
}
