import { useEffect, useRef, useState } from 'react';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { useReindex, useSearchAnalytics, useSearchStatus } from '../../platform/search/api.js';
import { formatDateTime } from '../../platform/format.js';
import { ApiError } from '../../platform/api/index.js';
import { can } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Search Administration (part 03.08, BR-02, FR-06): how complete the search index is for each kind of record, the rebuild of one kind or all of them
// (a background job with progress, for the IT administrator), and the analytics of what people searched for, with the searches that found nothing.

const JOB_TONE = { QUEUED: 'info', RUNNING: 'info', SUCCEEDED: 'success', FAILED: 'error', CANCELLED: 'muted' };

export default function SearchAdminPage({ session }) {
  const tt = useT('uix');
  useEffect(() => { document.title = 'Search Administration - ERP'; }, []);
  const [days, setDays] = useState(30);
  const [target, setTarget] = useState(null);
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState('');
  const dialog = useRef(null);
  const status = useSearchStatus();
  const analytics = useSearchAnalytics(days);
  const reindex = useReindex();
  const mayRebuild = can(session, 'ui.search.reindex');

  if (status.isError && status.error instanceof ApiError && status.error.status === 403) return <NoPermission what="Search Administration" permission="ui.search.analytics" />;
  const ask = (entity, label) => { setTarget({ entity, label }); setReason(''); reindex.reset(); dialog.current?.showModal(); };
  const submit = async (e) => {
    e.preventDefault();
    try {
      await reindex.mutateAsync({ entity: target.entity, reason: reason.trim() });
      setNotice(`Rebuild of ${target.label} queued. It runs in the background; the list below shows its progress.`);
      dialog.current?.close();
    } catch { /* shown in the dialog */ }
  };
  const a = analytics.data;
  return (
    <section aria-labelledby="sa-title" data-testid="search-admin">
      <PageHeader id="sa-title" title={tt('searchAdmin.searchAdministration')} subtitle={tt('searchAdmin.theSearchIndexKeeps')} />
      {notice && <p role="status" className="notice">{notice}</p>}

      <h2>{tt('searchAdmin.index')}</h2>
      {status.isPending && <Skeleton label={tt('searchAdmin.loadingTheIndexStatus')} rows={3} />}
      {status.isError && !(status.error instanceof ApiError && status.error.status === 403) && <ErrorState title={tt('searchAdmin.theIndexStatusCould')} error={status.error} onRetry={() => status.refetch()} />}
      {status.data && (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('searchAdmin.searchIndexByKind')}>
          <table className="data">
            <thead><tr><th>{tt('searchAdmin.kindOfRecord')}</th><th className="num">{tt('searchAdmin.records')}</th><th className="num">{tt('searchAdmin.inTheIndex')}</th><th className="num">{tt('searchAdmin.waitingToBeIndexed')}</th><th>{tt('searchAdmin.lastIndexed')}</th><th><span className="sr-only">{tt('searchAdmin.actions')}</span></th></tr></thead>
            <tbody>
              {status.data.types.map((t) => (
                <tr key={t.type}>
                  <th scope="row" data-label="Kind">{t.label}</th>
                  <td className="num" data-label="Records">{t.source}</td>
                  <td className="num" data-label="In the index">{t.indexed}</td>
                  <td className="num" data-label="Waiting">{t.behind > 0 ? <strong>{t.behind}</strong> : 0}</td>
                  <td data-label="Last indexed">{t.lastIndexedAt ? formatDateTime(t.lastIndexedAt) : tt('searchAdmin.never')}</td>
                  <td>{mayRebuild && <button type="button" className="btn btn-small" onClick={() => ask(t.type, t.label)} aria-label={`Rebuild ${t.label}`}>{tt('searchAdmin.rebuild')}</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {mayRebuild && <p><button type="button" className="btn" onClick={() => ask('all', 'every kind of record')}>{tt('searchAdmin.rebuildAll')}</button></p>}
          {!mayRebuild && <p className="muted small">{tt('searchAdmin.rebuildingIsForThe')}</p>}
        </div>
      )}

      <h2>{tt('searchAdmin.rebuilds')}</h2>
      {status.data?.jobs.length === 0 && <EmptyState compact title={tt('searchAdmin.noRebuildsYet')} message="A rebuild appears here with its progress and result." />}
      {status.data?.jobs.length > 0 && (
        <ul className="srch-list">
          {status.data.jobs.map((j) => (
            <li key={j.id} className="srch-row">
              <div className="srch-body"><strong>{j.type === 'ui.search_reindex' ? `Rebuild ${(j.params.types ?? []).join(', ')}` : tt('searchAdmin.catchUpOfChanges')}</strong>
                <span className="muted small">{j.createdBy} · {formatDateTime(j.createdAt)}{j.message ? ` · ${j.message}` : ''}{j.error ? ` · ${j.error}` : ''}</span></div>
              {['QUEUED', 'RUNNING'].includes(j.status) && <progress max="100" value={j.progress ?? 0} aria-label={tt('searchAdmin.progress')} />}
              <StatusBadge status={j.status} tone={JOB_TONE[j.status]} />
            </li>
          ))}
        </ul>
      )}

      <h2>{tt('searchAdmin.whatPeopleSearchedFor')}</h2>
      <label className="field field-inline"><span>{tt('searchAdmin.period')}</span><select value={days} onChange={(e) => setDays(Number(e.target.value))}>{[7, 30, 90, 365].map((d) => <option key={d} value={d}>{tt('searchAdmin.lastDays', { d: d ?? '' })}</option>)}</select></label>
      {analytics.isPending && <Skeleton label={tt('searchAdmin.loadingTheAnalytics')} rows={3} />}
      {analytics.isError && <ErrorState title={tt('searchAdmin.theAnalyticsCouldNot')} error={analytics.error} onRetry={() => analytics.refetch()} />}
      {a && a.searches === 0 && <EmptyState compact title={tt('searchAdmin.noSearchesInThis')} message="Searches appear here after people use the palette or Advanced Search." />}
      {a && a.searches > 0 && (
        <>
          <ul className="srch-meta" aria-label={tt('searchAdmin.summary')}>
            <li><strong data-testid="sa-searches">{a.searches}</strong>{' '}{tt('searchAdmin.searches')}</li>
            <li><strong>{a.noResultRate}%</strong>{' '}{tt('searchAdmin.foundNothing', { noResult: a.noResult ?? '' })})</li>
            <li><strong>{a.withClick}</strong>{' '}{tt('searchAdmin.openedAResult')}</li>
            <li>{tt('searchAdmin.median')}{' '}<strong>{tt('searchAdmin.ms', { p50Ms: a.p50Ms ?? '' })}</strong>{tt('searchAdmin.slowest1In20')}{' '}<strong>{tt('searchAdmin.ms2', { p95Ms: a.p95Ms ?? '' })}</strong></li>
          </ul>
          <div className="srch-two">
            <div><h3>{tt('searchAdmin.searchesThatFoundNothing')}</h3>
              {a.noResultTop.length === 0 ? <p className="muted">{tt('searchAdmin.everySearchFoundSomething')}</p> : (
                <table className="data"><thead><tr><th>{tt('searchAdmin.typed')}</th><th className="num">{tt('searchAdmin.times')}</th><th className="num">{tt('searchAdmin.people')}</th></tr></thead>
                  <tbody>{a.noResultTop.map((r) => <tr key={r.q}><td data-label="Typed">{r.q}</td><td className="num" data-label="Times">{r.searches}</td><td className="num" data-label="People">{r.people}</td></tr>)}</tbody></table>
              )}
            </div>
            <div><h3>{tt('searchAdmin.mostSearched')}</h3>
              <table className="data"><thead><tr><th>{tt('searchAdmin.typed')}</th><th className="num">{tt('searchAdmin.times')}</th><th className="num">{tt('searchAdmin.avgResults')}</th><th className="num">{tt('searchAdmin.opened')}</th></tr></thead>
                <tbody>{a.top.map((r) => <tr key={r.q}><td data-label="Typed">{r.q}</td><td className="num" data-label="Times">{r.searches}</td><td className="num" data-label="Avg results">{r.avgResults}</td><td className="num" data-label="Opened">{r.clicks}</td></tr>)}</tbody></table>
            </div>
          </div>
          <p className="muted small">{tt('searchAdmin.whatPeopleTypeCan')}</p>
        </>
      )}

      <dialog ref={dialog} className="dialog" aria-labelledby="rb-title">
        <form onSubmit={submit} method="dialog">
          <h2 id="rb-title">{tt('searchAdmin.rebuild')}{' '}{target?.label}</h2>
          <p>{tt('searchAdmin.theIndexOf')}{' '}{target?.label}{' '}{tt('searchAdmin.isReadAgainFrom')}</p>
          <label className="field"><span>{tt('searchAdmin.reason')}</span><input value={reason} onChange={(e) => setReason(e.target.value)} minLength={5} maxLength={300} required /></label>
          {reindex.isError && <p role="alert" className="error">{reindex.error.message}{reindex.error.correlationId && <>{' '}{tt('searchAdmin.correlationId')}{' '}<code>{reindex.error.correlationId}</code>)</>}</p>}
          <div className="actions"><button type="button" className="btn" onClick={() => dialog.current?.close()}>{tt('searchAdmin.cancel')}</button><button type="submit" className="btn btn-primary" disabled={reason.trim().length < 5 || reindex.isPending}>{tt('searchAdmin.rebuild')}</button></div>
        </form>
      </dialog>
    </section>
  );
}
