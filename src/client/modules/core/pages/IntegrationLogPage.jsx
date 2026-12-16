import { EmptyState } from '../../../platform/feedback/states.jsx';
import './setup.css';
import Truncate from '../../../platform/design/Truncate.jsx';
import { useEffect, useRef, useState } from 'react';
import { useConnectorLog, useConnectorLogs, useConnectors } from '../api/index.js';
import { formatDateTime, toCsv } from '../../../platform/format.js';
import { Link, Pager, QueryState, downloadCsv, usePageTitle } from './ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

import { useLayout } from '../../../platform/device/layout.js';
import './integration-log.css';

const SORTS = { '-created_at': 'newest', created_at: 'oldest', '-duration_ms': 'longest', duration_ms: 'shortest', status: 'statusAsc', '-status': 'statusDesc' };
const FILTER_KEYS = { q: 'q', connector: 'filter[connector]', status: 'filter[status]', direction: 'filter[direction]', from: 'from', to: 'to' };
const positive = (value) => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : null;
const currentSearch = () => window.location.search;

const STATUS = {
  success: 'chip-pass', failure: 'chip-fail', timeout: 'chip-fail', rejected: 'chip-never', circuit_open: 'chip-fail', rate_limited: 'chip-never', duplicate: 'chip-never',
};
const STATUS_LABEL = { success: 'Success', failure: 'Failed', timeout: 'Timed out', rejected: 'Refused', circuit_open: 'Circuit open', rate_limited: 'Rate limited', duplicate: 'Duplicate' };

function Detail({ id }) {
  const t = useT('core');
  const log = useConnectorLog(id);
  if (log.isPending || log.isError) return <QueryState query={log} what={t('ui.theLogEntry')} permission="core.connectors.view" />;
  const l = log.data;
  return (
    <div data-testid="log-detail">
      <p className="muted small">{t('integrationLog.correlationId')}{' '}<code>{l.correlationId ?? '-'}</code> &middot; {l.attempts}{' '}{t('integrationLog.attemptSMsUser', { durationMs: l.durationMs ?? '' })}{' '}{l.user ?? '-'}{t('integrationLog.messageTextAndIdentifiers')}</p>
      {l.error && <p className="field-error">{l.error}</p>}
      <h3>{t('integrationLog.request')}</h3>
      <pre className="payload">{l.request ?? '(none)'}</pre>
      <h3>{t('integrationLog.response')}</h3>
      <pre className="payload">{l.response ?? '(none)'}</pre>
    </div>
  );
}

export default function IntegrationLogPage() {
  const t = useT('core');
  usePageTitle(t('integrationLog.integrationLog'));
  const common = useT('plat');
  const phone = useLayout() === 'phone';
  const sheet = useRef(null);
  const dialog = useRef(null);
  const [search, setSearch] = useState(currentSearch);
  const params = new URLSearchParams(search);
  const page = positive(params.get('page')) ?? 1;
  const open = positive(params.get('entry'));
  const sort = Object.hasOwn(SORTS, params.get('sort')) ? params.get('sort') : '-created_at';
  const filters = Object.fromEntries(Object.entries(FILTER_KEYS).map(([field, key]) => [field, params.get(key) ?? '']));
  const filterCount = Object.values(filters).filter(Boolean).length;
  const logs = useConnectorLogs({ page, sort, ...filters });
  const connectors = useConnectors({ page: 1, pageSize: 100 });
  const result = logs.isSuccess && !logs.isPlaceholderData ? logs.data : null;
  const rows = result?.data ?? [];
  useEffect(() => {
    const restore = () => setSearch(currentSearch());
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);
  const update = (patch, push = false) => {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(patch)) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    if (push) window.history.pushState({ ...window.history.state, integrationLogDetail: true }, '', url);
    else window.history.replaceState(window.history.state, '', url);
    setSearch(url.search);
  };
  const lastPage = result?.meta.totalPages;
  useEffect(() => {
    if (lastPage && page > lastPage) update({ page: lastPage === 1 ? '' : lastPage });
  }, [page, lastPage]);
  useEffect(() => {
    if (open && !dialog.current.open) dialog.current.showModal();
    if (!open && dialog.current.open) dialog.current.close();
  }, [open]);
  const closeDetail = () => {
    if (window.history.state?.integrationLogDetail) window.history.back();
    else update({ entry: '' });
  };
  const set = (field) => (event) => update({ [FILTER_KEYS[field]]: event.target.value, page: '' });

  const exportCsv = () =>
    downloadCsv('integration-log.csv', toCsv(
      ['Time (IST)', 'Connector', 'Direction', 'Operation', 'Status', 'HTTP', 'Duration ms', 'Attempts', 'Correlation ID', 'Error'],
      rows.map((r) => [formatDateTime(r.createdAt), r.connector, r.direction, r.operation, r.status, r.httpStatus ?? '', r.durationMs, r.attempts, r.correlationId ?? '', r.error ?? '']),
    ), undefined, rows.length);

  const controls = (
    <>
      <label className="field field-inline"><span>{t('integrationLog.connector')}</span>
        <select aria-label={t('integrationLog.connector')} value={filters.connector} onChange={set('connector')}>
          <option value="">{t('integrationLog.allConnectors')}</option>
          {(connectors.data?.data ?? []).map((c) => <option key={c.id} value={c.code}>{c.code}</option>)}
        </select>
      </label>
      <label className="field field-inline"><span>{t('integrationLog.status')}</span>
        <select aria-label={t('integrationLog.status')} value={filters.status} onChange={set('status')}>
          <option value="">{t('integrationLog.anyStatus')}</option>
          {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label className="field field-inline"><span>{t('integrationLog.direction')}</span>
        <select aria-label={t('integrationLog.direction')} value={filters.direction} onChange={set('direction')}>
          <option value="">{t('integrationLog.anyDirection')}</option><option value="outbound">{t('integrationLog.outbound')}</option><option value="inbound">{t('integrationLog.inboundWebhook')}</option><option value="test">{t('integrationLog.connectionTest')}</option>
        </select>
      </label>
      <label className="field field-inline"><span>{t('integrationLog.from')}</span><input type="date" value={filters.from} onChange={set('from')} /></label>
      <label className="field field-inline"><span>{t('integrationLog.to')}</span><input type="date" value={filters.to} onChange={set('to')} /></label>
      <label className="field field-inline"><span>{t('integrationLog.sortBy')}</span>
        <select aria-label={t('integrationLog.sortBy')} value={sort} onChange={(event) => update({ sort: event.target.value === '-created_at' ? '' : event.target.value, page: '' })}>
          {Object.entries(SORTS).map(([value, label]) => <option key={value} value={value}>{t('integrationLog.' + label)}</option>)}
        </select>
      </label>
    </>
  );

  return (
    <section data-setup-page="" className="integration-log" aria-labelledby="page-title">
      <nav aria-label={t('integrationLog.breadcrumb')} className="breadcrumb">{t('integrationLog.administrationIntegrationsIntegrationLog')}</nav>
      <PageHeader id="page-title" title={t('integrationLog.integrationLog')} actions={<><button type="button" className="btn" disabled={rows.length === 0} onClick={exportCsv}><Truncate text={t('integrationLog.exportCsv')} /></button></>} subtitle={<>{t('integrationLog.everyCallToOr')}{' '}<Link to="/admin/integrations">{t('integrationLog.backToConnectors')}</Link></>} />

      <div className="toolbar">
        <label className="field field-inline"><span className="sr-only">{t('integrationLog.search')}</span><input type="search" maxLength={100} placeholder={t('integrationLog.searchOperationErrorOr')} value={filters.q} onChange={set('q')} /></label>
        {phone ? <button className="btn" type="button" aria-haspopup="dialog" onClick={() => sheet.current.showModal()}>{common('listReport.filters')}{filterCount > 0 && ` (${filterCount})`}</button> : controls}
      </div>

      {phone && <dialog className="integration-log-sheet" ref={sheet} aria-labelledby="integration-filter-title">
        <h2 id="integration-filter-title">{common('listReport.filters')}</h2>
        {controls}
        <form method="dialog"><button className="btn">{common('listReport.done')}</button></form>
      </dialog>}
      <QueryState query={logs.isPlaceholderData ? { isPending: true } : logs} what={t('ui.theIntegrationLog')} permission="core.connectors.view" />
      {result && page <= lastPage && rows.length === 0 && <EmptyState title={t('integrationLog.noCallsLogged')} message={Object.values(filters).some(Boolean) ? t('integrationLog.nothingMatchesThoseFilters') : t('integrationLog.noCallHasBeen')} />}
      {rows.length > 0 && (
        <>
          <div className="table-wrap" role="region" aria-label={t('integrationLog.calls')} tabIndex={0}>
            <table>
              <caption className="sr-only">{t('integrationLog.calls')}</caption>
              <thead><tr><th>{t('integrationLog.timeIst')}</th><th>{t('integrationLog.connector')}</th><th>{t('integrationLog.operation')}</th><th>{t('integrationLog.status')}</th><th className="num">{t('integrationLog.duration')}</th><th>{t('integrationLog.correlationId')}</th><th /></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} data-testid={`log-${r.id}`}>
                    <td data-label={t('operationsHealth.time')}>{formatDateTime(r.createdAt)}</td>
                    <td data-label={t('integrationLog.connector')}><code>{r.connector}</code><div className="muted small">{r.direction}</div></td>
                    <td data-label={t('integrationLog.operation')}>{r.operation}{r.httpStatus ? <span className="muted small">{' '}{t('integrationLog.http', { httpStatus: r.httpStatus ?? '' })})</span> : null}</td>
                    <td data-label={t('integrationLog.status')}><span className={`chip ${STATUS[r.status]}`}>{STATUS_LABEL[r.status]}</span>{r.attempts > 1 ? <div className="muted small">{t('integrationLog.attempts', { attempts: r.attempts ?? '' })}</div> : null}</td>
                    <td data-label={t('integrationLog.duration')} className="num">{t('integrationLog.ms', { durationMs: r.durationMs ?? '' })}</td>
                    <td data-label={t('integrationLog.correlationId')}><code>{r.correlationId ?? '-'}</code></td>
                    <td data-label={t('integrationLog.details')}><button type="button" className="btn btn-small" onClick={() => update({ entry: r.id }, true)} aria-label={`Show details of log ${r.id}`}><Truncate text={t('integrationLog.details')} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {result && page <= lastPage && <Pager meta={result.meta} page={page} setPage={(next) => update({ page: next === 1 ? '' : next })} noun="calls" />}

      <dialog onCancel={(event) => { event.preventDefault(); closeDetail(); }} ref={dialog} className="dialog" aria-label={t('integrationLog.logEntry2')}>
        <h2>{t('integrationLog.logEntry', { open: open ?? '' })}</h2>
        {open && <Detail id={open} />}
        <div className="actions"><button type="button" className="btn" onClick={closeDetail}><Truncate text={t('integrationLog.close')} /></button></div>
      </dialog>
    </section>
  );
}
