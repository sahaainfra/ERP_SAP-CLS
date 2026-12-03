import { useRef, useState } from 'react';
import { useEventMetrics, useEvents, useEventTypes, useReplay } from '../api/index.js';
import { formatDateTime } from '../../../platform/format.js';
import { Field, FormDialog, Link, Pager, QueryState, Tile, can, errorInfo, usePageTitle } from './ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../../platform/design/Kpi.jsx';
import { useT } from '../../../platform/i18n/index.js';
import AuditListFilters from './AuditListFilters.jsx';
import { useAuditListLocation, useAuditPageBounds } from './useAuditListLocation.js';
import './OperationsPage.css';

const lagStatus = (s) => (s > 300 ? 'error' : s > 60 ? 'warn' : 'ok');
const seconds = (s) => (s < 120 ? `${s} s` : `${Math.round(s / 60)} min`);

function EventLog() {
  const t = useT('core');
  const { page, value, setPage, set, update } = useAuditListLocation();
  const q = value('q');
  const events = useEvents({ page, q });
  useAuditPageBounds(events, page, update);
  const loadingPage = events.isPlaceholderData || (events.isSuccess && page > Math.max(1, events.data.meta.totalPages));
  const result = events.isSuccess && !loadingPage ? events.data : undefined;
  return (
    <section aria-labelledby="log-title">
      <h2 id="log-title">{t('operations.recentEvents')}</h2>
      <AuditListFilters>
        <div className="toolbar">
          <label className="field field-inline"><span className="sr-only">{t('operations.searchEventTypes')}</span>
            <input type="search" placeholder={t('operations.searchEventType')} maxLength={100} value={q} onChange={(e) => set('q', e.target.value)} />
          </label>
        </div>
      </AuditListFilters>
      <QueryState query={loadingPage ? { isPending: true } : events} what="events" permission="core.events.view" />
      {result?.data.length === 0 && <div className="state"><h2>{t('operations.noEvents')}</h2><p>{q ? t('operations.nothingMatchesThatSearch') : t('operations.noEventHasBeen')}</p></div>}
      {result?.data.length > 0 && (
        <>
          <div className="table-wrap" role="region" aria-label={t('operations.recentEventsNewestFirst')} tabIndex={0}>
            <table>
              <caption className="sr-only">{t('operations.recentEventsNewestFirst')}</caption>
              <thead><tr><th>{t('operations.event')}</th><th>{t('operations.whenIst')}</th><th>{t('operations.entity')}</th><th>{t('operations.by')}</th><th>{t('operations.state')}</th><th>{t('operations.dataMasked')}</th></tr></thead>
              <tbody>
                {result.data.map((e) => (
                  <tr key={e.id} data-testid={`event-${e.id}`}>
                    <td data-label="Event"><code>{e.type}</code><div className="muted small">v{e.version}</div></td>
                    <td data-label="When">{formatDateTime(e.occurredAt)}</td>
                    <td data-label="Entity">{e.entity} {e.entityId}</td>
                    <td data-label="By">{e.actorId}</td>
                    <td data-label="State"><span className={`chip ${e.published ? 'chip-on' : 'chip-off'}`}>{e.published ? t('operations.published') : t('operations.waiting')}</span></td>
                    <td data-label="Data"><details><summary>{t('operations.show')}</summary><pre className="payload">{JSON.stringify(e.data, null, 2)}</pre></details></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager meta={result.meta} page={page} setPage={setPage} noun="events" />
        </>
      )}
    </section>
  );
}

function Catalogue() {
  const tt = useT('core');
  const types = useEventTypes();
  return (
    <details className="card">
      <summary><strong>{tt('operations.eventCatalogue')}</strong> {types.data ? `(${types.data.length} types)` : ''}</summary>
      <QueryState query={types} what="the event catalogue" permission="core.events.view" />
      {types.data && (
        <div className="table-wrap">
          <table>
            <caption className="sr-only">{tt('operations.registeredEventTypesAnd')}</caption>
            <thead><tr><th>{tt('operations.type')}</th><th>{tt('operations.version')}</th><th>{tt('operations.owner')}</th><th>{tt('operations.meaning')}</th></tr></thead>
            <tbody>
              {types.data.map((t) => (
                <tr key={`${t.type}-${t.version}`}><td data-label="Type"><code>{t.type}</code></td><td data-label="Version">{t.version}</td><td data-label="Owner">{t.owner}</td><td data-label="Meaning">{t.description}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}

export default function OperationsPage({ session }) {
  const tt = useT('core');
  usePageTitle(tt('operations.eventsJobsMonitor'));
  const metrics = useEventMetrics();
  const replay = useReplay();
  const dialog = useRef(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const m = metrics.data;
  const canReplay = can(session, 'core.events.replay');

  const submitReplay = async (f) => {
    setError(null);
    const types = String(f.get('types')).split(',').map((t) => t.trim()).filter(Boolean);
    try {
      const job = await replay.mutateAsync({
        types: types.length ? types : ['*'],
        from: String(f.get('from')) || undefined,
        to: String(f.get('to')) || undefined,
        consumer: String(f.get('consumer')) || undefined,
        reset: f.get('reset') === 'on',
        reason: String(f.get('reason')),
      });
      dialog.current?.close();
      setNotice(`Replay queued as job ${job.id}. Follow it under Background Jobs.`);
    } catch (err) {
      setError(errorInfo(err));
    }
  };

  return (
    <section className="operations-page audit-list" aria-labelledby="page-title">
      <nav aria-label={tt('operations.breadcrumb')} className="breadcrumb">{tt('operations.administrationOperationsEventsJobs')}</nav>
      <PageHeader id="page-title" title={tt('operations.eventsJobsMonitor')} actions={<><button type="button" className="btn" disabled={!canReplay} title={canReplay ? '' : tt('operations.needsCoreEventsReplay')} onClick={() => { setError(null); dialog.current?.showModal(); }}>{tt('operations.replayEvents')}</button></>} subtitle={tt('operations.refreshesEveryFewSeconds')} />
      <p role="status" className="notice">{notice}</p>
      <QueryState query={metrics} what="the monitor" permission="core.events.view" />
      {m && (
        <>
          <KpiRow role="group" aria-label={tt('operations.keyFigures')}>
            <Tile label={tt('operations.eventsLastHour')} value={m.events.lastHour} testId="tile-hour" />
            <Tile label={tt('operations.eventsLast24Hours')} value={m.events.lastDay} testId="tile-day" />
            <Tile label={tt('operations.waitingToBeRelayed')} value={m.events.unpublished} status={m.events.unpublished > 0 ? lagStatus(m.events.relayLagSeconds) : 'ok'} hint={`oldest ${seconds(m.events.relayLagSeconds)}`} testId="tile-unpublished" />
            <Tile label={tt('operations.deliveriesPending')} value={m.inbox.pending} status={m.inbox.pending > 0 ? lagStatus(m.inbox.deliveryLagSeconds) : 'ok'} hint={`lag ${seconds(m.inbox.deliveryLagSeconds)}`} testId="tile-pending" />
            <Tile label={tt('operations.deadLetters')} value={m.inbox.dead} status={m.inbox.dead > 0 ? 'error' : 'ok'} to="/admin/operations/dead-letters" hint="open the queue" testId="tile-dead" />
            <Tile label={tt('operations.backgroundJobs')} value="Open" to="/admin/operations/jobs" hint="status, progress, logs" />
          </KpiRow>

          {m.events.unregisteredTypes.length > 0 && (
            <p className="state state-warn" role="status">{tt('operations.eventTypesNotIn')}{' '}{m.events.unregisteredTypes.map((t) => <code key={t}> {t}</code>)}
            </p>
          )}

          <h2>{tt('operations.consumers')}</h2>
          <div className="table-wrap">
            <table>
              <caption className="sr-only">{tt('operations.consumersAndTheirDelivery')}</caption>
              <thead><tr><th>{tt('operations.consumer')}</th><th>{tt('operations.listensTo')}</th><th className="num">{tt('operations.pending')}</th><th className="num">{tt('operations.processed')}</th><th className="num">{tt('operations.dead')}</th></tr></thead>
              <tbody>
                {m.consumers.map((c) => (
                  <tr key={c.name} data-testid={`consumer-${c.name}`}>
                    <td data-label="Consumer"><code>{c.name}</code></td><td data-label="Listens to">{c.patterns.join(', ')}</td>
                    <td data-label="Pending" className="num">{c.pending}</td><td data-label="Processed" className="num">{c.processed}</td>
                    <td data-label="Dead" className="num">{c.dead > 0 ? <Link to="/admin/operations/dead-letters">{c.dead}</Link> : 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h2>{tt('operations.busiestEventTypesLast')}</h2>
          {m.events.byType.length === 0 ? <p className="muted">{tt('operations.noEventsInThe')}</p> : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>{tt('operations.eventType')}</th><th className="num">{tt('operations.events')}</th></tr></thead>
                <tbody>{m.events.byType.map((t) => <tr key={t.type}><td data-label="Event type"><code>{t.type}</code></td><td data-label="Events" className="num">{t.n}</td></tr>)}</tbody>
              </table>
            </div>
          )}
          <p className="muted small">{tt('operations.generated', { generatedAt: formatDateTime(m.generatedAt) })}.</p>
        </>
      )}

      <EventLog />
      <Catalogue />

      <FormDialog dialogRef={dialog} title={tt('operations.replayEvents')} error={error} busy={replay.isPending} submitLabel="Queue replay" onSubmit={submitReplay}>
        <p className="muted">{tt('operations.reRunsPastEvents')}</p>
        <Field label={tt('operations.eventTypes')} name="types" error={error} hint="Comma separated, for example core.sample_document.* (empty means all)"><input name="types" defaultValue="core.sample_document.*" /></Field>
        <Field label={tt('operations.fromDate')} name="from" error={error}><input name="from" type="date" /></Field>
        <Field label={tt('operations.toDate')} name="to" error={error}><input name="to" type="date" /></Field>
        <Field label={tt('operations.consumer')} name="consumer" error={error} hint="Leave empty for every consumer">
          <select name="consumer" defaultValue="">
            <option value="">{tt('operations.allConsumers')}</option>
            {(m?.consumers ?? []).map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
          </select>
        </Field>
        <label className="check"><input name="reset" type="checkbox" />{' '}{tt('operations.emptyTheConsumerS')}</label>
      </FormDialog>
    </section>
  );
}
