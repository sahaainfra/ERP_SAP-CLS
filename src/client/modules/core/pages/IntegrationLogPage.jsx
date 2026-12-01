import { useRef, useState } from 'react';
import { useConnectorLog, useConnectorLogs, useConnectors } from '../api/index.js';
import { formatDateTime, toCsv } from '../../../platform/format.js';
import { Link, Pager, QueryState, downloadCsv, usePageTitle } from './ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

const STATUS = {
  success: 'chip-pass', failure: 'chip-fail', timeout: 'chip-fail', rejected: 'chip-never', circuit_open: 'chip-fail', rate_limited: 'chip-never', duplicate: 'chip-never',
};
const STATUS_LABEL = { success: 'Success', failure: 'Failed', timeout: 'Timed out', rejected: 'Refused', circuit_open: 'Circuit open', rate_limited: 'Rate limited', duplicate: 'Duplicate' };

function Detail({ id }) {
  const t = useT('core');
  const log = useConnectorLog(id);
  if (log.isPending) return <p className="muted">{t('integrationLog.loading')}</p>;
  if (log.isError) return <p className="field-error" role="alert">{log.error.message}</p>;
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
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ q: '', connector: '', status: '', direction: '', from: '', to: '' });
  const [open, setOpen] = useState(null);
  const dialog = useRef(null);
  const logs = useConnectorLogs({ page, ...filters });
  const connectors = useConnectors({ page: 1, pageSize: 100 });
  const rows = logs.data?.data ?? [];
  const set = (k) => (e) => { setFilters((f) => ({ ...f, [k]: e.target.value })); setPage(1); };

  const exportCsv = () =>
    downloadCsv('integration-log.csv', toCsv(
      ['Time (IST)', 'Connector', 'Direction', 'Operation', 'Status', 'HTTP', 'Duration ms', 'Attempts', 'Correlation ID', 'Error'],
      rows.map((r) => [formatDateTime(r.createdAt), r.connector, r.direction, r.operation, r.status, r.httpStatus ?? '', r.durationMs, r.attempts, r.correlationId ?? '', r.error ?? '']),
    ));

  return (
    <section aria-labelledby="page-title">
      <nav aria-label={t('integrationLog.breadcrumb')} className="breadcrumb">{t('integrationLog.administrationIntegrationsIntegrationLog')}</nav>
      <PageHeader id="page-title" title={t('integrationLog.integrationLog')} actions={<><button type="button" className="btn" disabled={rows.length === 0} onClick={exportCsv}>{t('integrationLog.exportCsv')}</button></>} subtitle={<>{t('integrationLog.everyCallToOr')}{' '}<Link to="/admin/integrations">{t('integrationLog.backToConnectors')}</Link></>} />

      <div className="toolbar">
        <label className="field field-inline"><span className="sr-only">{t('integrationLog.search')}</span><input type="search" placeholder={t('integrationLog.searchOperationErrorOr')} value={filters.q} onChange={set('q')} /></label>
        <label className="field field-inline"><span className="sr-only">{t('integrationLog.connector')}</span>
          <select value={filters.connector} onChange={set('connector')}>
            <option value="">{t('integrationLog.allConnectors')}</option>
            {(connectors.data?.data ?? []).map((c) => <option key={c.id} value={c.code}>{c.code}</option>)}
          </select>
        </label>
        <label className="field field-inline"><span className="sr-only">{t('integrationLog.status')}</span>
          <select value={filters.status} onChange={set('status')}>
            <option value="">{t('integrationLog.anyStatus')}</option>
            {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label className="field field-inline"><span className="sr-only">{t('integrationLog.direction')}</span>
          <select value={filters.direction} onChange={set('direction')}>
            <option value="">{t('integrationLog.anyDirection')}</option><option value="outbound">{t('integrationLog.outbound')}</option><option value="inbound">{t('integrationLog.inboundWebhook')}</option><option value="test">{t('integrationLog.connectionTest')}</option>
          </select>
        </label>
        <label className="field field-inline"><span>{t('integrationLog.from')}</span><input type="date" value={filters.from} onChange={set('from')} /></label>
        <label className="field field-inline"><span>{t('integrationLog.to')}</span><input type="date" value={filters.to} onChange={set('to')} /></label>
      </div>

      <QueryState query={logs} what="the integration log" permission="core.connectors.view" />
      {logs.data && rows.length === 0 && <div className="state"><h2>{t('integrationLog.noCallsLogged')}</h2><p>{Object.values(filters).some(Boolean) ? t('integrationLog.nothingMatchesThoseFilters') : t('integrationLog.noCallHasBeen')}</p></div>}
      {rows.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <caption className="sr-only">{t('integrationLog.integrationCallsNewestFirst')}</caption>
              <thead><tr><th>{t('integrationLog.timeIst')}</th><th>{t('integrationLog.connector')}</th><th>{t('integrationLog.operation')}</th><th>{t('integrationLog.status')}</th><th className="num">{t('integrationLog.duration')}</th><th>{t('integrationLog.correlationId')}</th><th /></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} data-testid={`log-${r.id}`}>
                    <td data-label="Time">{formatDateTime(r.createdAt)}</td>
                    <td data-label="Connector"><code>{r.connector}</code><div className="muted small">{r.direction}</div></td>
                    <td data-label="Operation">{r.operation}{r.httpStatus ? <span className="muted small">{' '}{t('integrationLog.http', { httpStatus: r.httpStatus ?? '' })})</span> : null}</td>
                    <td data-label="Status"><span className={`chip ${STATUS[r.status]}`}>{STATUS_LABEL[r.status]}</span>{r.attempts > 1 ? <div className="muted small">{t('integrationLog.attempts', { attempts: r.attempts ?? '' })}</div> : null}</td>
                    <td data-label="Duration" className="num">{t('integrationLog.ms', { durationMs: r.durationMs ?? '' })}</td>
                    <td data-label="Correlation ID"><code>{r.correlationId ?? '-'}</code></td>
                    <td data-label="Details"><button type="button" className="btn btn-small" onClick={() => { setOpen(r.id); dialog.current?.showModal(); }} aria-label={`Show details of log ${r.id}`}>{t('integrationLog.details')}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager meta={logs.data.meta} page={page} setPage={setPage} noun="calls" />
        </>
      )}

      <dialog ref={dialog} className="dialog" aria-label={t('integrationLog.logEntry2')}>
        <h2>{t('integrationLog.logEntry', { open: open ?? '' })}</h2>
        {open && <Detail id={open} />}
        <div className="actions"><button type="button" className="btn" onClick={() => dialog.current?.close()}>{t('integrationLog.close')}</button></div>
      </dialog>
    </section>
  );
}
