import { useEffect, useRef, useState } from 'react';
import { useMyExports } from './api.js';
import { QueryState, usePageTitle } from '../core/pages/ui.jsx';
import { authHeaders } from '../../platform/api/index.js';
import { useOnline } from '../../platform/device/layout.js';
import './MyExportsPage.css';
import Icon from '../../platform/design/Icon.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { formatDateTime } from '../../platform/format.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

const STATUS_TONE = { QUEUED: 'SUBMITTED', RUNNING: 'IN_REVIEW', DONE: 'COMPLETED', FAILED: 'REJECTED', EXPIRED: 'CANCELLED' };

/**
 * My Exports (part 03.03, FR-06): exports too large for a direct download are prepared in the background and wait here for 7 days. Only
 * the person who asked sees and downloads them; the list refreshes itself while one is being prepared.
 */
function Download({ job, online }) {
  const t = useT('uix');
  const request = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => () => request.current?.abort(), []);

  const download = async () => {
    if (request.current || !online) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/v1/ui/exports/${job.id}/download`, {
        headers: { ...authHeaders(), 'x-correlation-id': globalThis.crypto.randomUUID() }, signal: controller.signal,
      });
      if (!res.ok) {
        const problem = (await res.json().catch(() => null))?.error;
        const message = problem?.message ?? t('myExports.serverError', { status: res.status });
        const id = problem?.correlationId ?? res.headers.get('x-correlation-id');
        throw new Error(id ? t('myExports.errorId', { message, id }) : message);
      }
      const blob = await res.blob();
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      try {
        Object.assign(document.createElement('a'), { href: url, download: job.fileName }).click();
      } finally { URL.revokeObjectURL(url); }
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof TypeError ? t('myExports.networkError') : err.message);
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  return <>
    <button type="button" className="btn btn-small" disabled={busy || !online} aria-busy={busy} onClick={download}>
      <Icon name="erp.action.export" size={16} />{t(busy ? 'myExports.downloading' : 'myExports.download')}
    </button>
    {error && <p role="alert" className="ff-error">{error}</p>}
  </>;
}

export default function MyExportsPage({ session }) {
  const scope = JSON.stringify([session.companyId, session.user, session.roles]);
  return <ExportList key={scope} scope={scope} />;
}

function ExportList({ scope }) {
  const t = useT('uix');
  usePageTitle(t('myExports.myExports2'));
  const exports = useMyExports(scope);
  const online = useOnline();
  const rows = exports.isSuccess ? exports.data : [];
  return (
    <section className="my-exports" aria-labelledby="page-title">
      <nav aria-label={t('myExports.breadcrumb')} className="breadcrumb">{t('myExports.myAccountMyExports')}</nav>
      <PageHeader id="page-title" title={t('myExports.myExports2')} subtitle={t('myExports.exportsWithMoreRows')} actions={
        <button className="btn" type="button" disabled={!online || exports.isFetching} onClick={() => exports.refetch()}>{t('myExports.refresh')}</button>
      } />
      <p className="muted" role="status">{online ? t('myExports.scope') : t(exports.isSuccess ? 'myExports.cached' : 'myExports.offline')}</p>
      {online && <QueryState query={exports} what={t('myExports.myExports')} permission="a signed-in account" />}
      {exports.isSuccess && rows.length === 0 && <div className="state"><h2>{t('myExports.noBackgroundExports')}</h2><p>{t('myExports.largeExportsFromAny')}</p></div>}
      {rows.length > 0 && (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('myExports.myExports')}>
          <table>
            <caption className="visually-hidden">{t('myExports.myExports')}</caption>
            <thead><tr><th scope="col">{t('myExports.list')}</th><th scope="col">{t('myExports.format')}</th><th scope="col" className="num">{t('myExports.rows')}</th><th scope="col">{t('myExports.asked')}</th><th scope="col">{t('myExports.status')}</th><th scope="col"><span className="visually-hidden">{t('myExports.download')}</span></th></tr></thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id} data-testid={`export-${e.id}`}>
                  <td data-label={t('myExports.list')}>{e.list}</td>
                  <td data-label={t('myExports.format')}>{e.format.toUpperCase()}</td>
                  <td data-label={t('myExports.rows')} className="num">{e.rows}</td>
                  <td data-label={t('myExports.asked')}>{formatDateTime(e.createdAt)}{e.expiresAt && e.status === 'DONE' ? <><br /><span className="muted small">{t('myExports.keptUntil', { expiresAt: formatDateTime(e.expiresAt) })}</span></> : null}</td>
                  <td data-label={t('myExports.status')}><StatusBadge status={STATUS_TONE[e.status]} label={t('myExports.' + e.status)} />{e.error && <><br /><span className="ff-error">{e.error}</span></>}</td>
                  <td data-label={t('myExports.download')}>{e.status === 'DONE' && <Download job={e} online={online} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
