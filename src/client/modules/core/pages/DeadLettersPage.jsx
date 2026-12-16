import { EmptyState } from '../../../platform/feedback/states.jsx';
import './setup.css';
import Truncate from '../../../platform/design/Truncate.jsx';
import { useRef, useState } from 'react';
import { useDeadLetters, useDiscard, useRedrive } from '../api/index.js';
import { formatDateTime, toCsv } from '../../../platform/format.js';
import { FormDialog, Link, Pager, QueryState, can, downloadCsv, errorInfo, usePageTitle } from './ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

import AuditListFilters from './AuditListFilters.jsx';
import { useAuditListLocation, useAuditPageBounds } from './useAuditListLocation.js';
import './DeadLettersPage.css';

const SORTS = { '-id': 'integrationLog.newest', id: 'integrationLog.oldest', '-updatedAt': 'deadLetters.updatedLatest', updatedAt: 'deadLetters.updatedEarliest' };
const STATUSES = [['DEAD', 'Dead letters'], ['DISCARDED', 'Discarded'], ['PENDING', 'Still retrying']];

export default function DeadLettersPage({ session }) {
  const t = useT('core');
  usePageTitle(t('deadLetters.deadLetterQueue'));
  const { page, value, update } = useAuditListLocation();
  const status = STATUSES.find(([key]) => key === value('filter[status]'))?.[0] ?? 'DEAD';
  const sort = Object.hasOwn(SORTS, value('sort')) ? value('sort') : '-id';
  const consumer = value('filter[consumer]');
  const entry = value('entry');
  const query = useDeadLetters({ page, status, consumer, sort });
  useAuditPageBounds(query, page, update);
  const loading = query.isPlaceholderData || (query.isSuccess && page > query.data.meta.totalPages);
  const result = query.isSuccess && !loading ? query.data : null;
  const setFilter = (key, next) => update({ [key]: next, page: 1, entry: '' });
  const redrive = useRedrive();
  const discard = useDiscard();
  const [target, setTarget] = useState(null);
  const [action, setAction] = useState('redrive');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const dialog = useRef(null);
  const canAct = can(session, 'core.events.redrive');
  const rows = result?.data ?? [];

  const open = (row, kind) => {
    setTarget(row);
    setAction(kind);
    setError(null);
    dialog.current?.showModal();
  };
  const submit = async (f) => {
    setError(null);
    const mutation = action === 'redrive' ? redrive : discard;
    try {
      await mutation.mutateAsync({ id: target.id, reason: String(f.get('reason')) });
      dialog.current?.close();
      setNotice(action === 'redrive' ? t('deadLetters.requeued', { consumer: target.consumer }) : t('deadLetters.discardedNotice', { consumer: target.consumer }));
    } catch (err) {
      setError(errorInfo(err));
    }
  };

  const exportCsv = () =>
    downloadCsv('dead-letters.csv', toCsv(
      ['Consumer', 'Event type', 'Event ID', 'Status', 'Attempts', 'Last error', 'Updated (IST)'],
      rows.map((r) => [r.consumer, r.eventType, r.eventId, r.status, r.attempts, r.lastError, formatDateTime(r.updatedAt ?? r.createdAt)]),
    ), undefined, rows.length);

  return (
    <section data-setup-page="" className="audit-list dead-letters" aria-labelledby="page-title">
      <nav aria-label={t('deadLetters.breadcrumb')} className="breadcrumb">{t('deadLetters.administrationOperationsDeadLetter')}</nav>
      <PageHeader id="page-title" title={t('deadLetters.deadLetterQueue')} subtitle={<>{t('deadLetters.eventsAConsumerCould')}{' '}<Link to="/admin/operations">{t('deadLetters.backToTheMonitor')}</Link></>} />
      <div className="toolbar">
        <AuditListFilters>
          <div className="toolbar">
            <label className="field field-inline"><span>{t('deadLetters.show')}</span>
              <select value={status} onChange={(e) => setFilter('filter[status]', e.target.value)} data-testid="dlq-status">
                {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
            <label className="field field-inline"><span>{t('deadLetters.consumer')}</span>
              <input type="search" maxLength={100} value={consumer} onChange={(e) => setFilter('filter[consumer]', e.target.value)} />
            </label>
            <label className="field field-inline"><span>{t('integrationLog.sortBy')}</span>
              <select value={sort} onChange={(e) => setFilter('sort', e.target.value)}>
                {Object.entries(SORTS).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}
              </select>
            </label>
          </div>
        </AuditListFilters>
        <button type="button" className="btn" onClick={exportCsv} disabled={!rows.length}><Truncate text={t('deadLetters.exportCsv')} /></button>
      </div>
      <p role="status" className="notice">{notice}</p>
      <QueryState query={loading ? { isPending: true } : query} what={t('ui.theDeadLetterQueue')} permission="core.events.view" />
      {result && rows.length === 0 && (
        <EmptyState title={status === 'DEAD' && !consumer ? t('deadLetters.noDeadLetters') : t('deadLetters.nothingHere')} message={status === 'DEAD' && !consumer ? t('deadLetters.everyEventHasBeen') : t('deadLetters.noEventsInThis')} />
      )}
      {rows.length > 0 && (
        <>
          <div className="table-wrap" role="region" aria-label={t('deadLetters.failedEventDeliveries')} tabIndex={0}>
            <table>
              <caption className="sr-only">{t('deadLetters.failedEventDeliveries')}</caption>
              <thead><tr><th>{t('deadLetters.consumer')}</th><th>{t('deadLetters.event')}</th><th className="num">{t('deadLetters.attempts')}</th><th>{t('deadLetters.lastError')}</th><th>{t('deadLetters.updatedIst')}</th><th>{t('deadLetters.payloadMasked')}</th><th /></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} data-testid={`letter-${r.id}`}>
                    <td data-label={t('deadLetters.consumer')}><code>{r.consumer}</code></td>
                    <td data-label={t('deadLetters.event')}><code>{r.eventType}</code><div className="muted small">{r.eventId}</div></td>
                    <td data-label={t('deadLetters.attempts')} className="num">{r.attempts}</td>
                    <td data-label={t('deadLetters.lastError')}><Truncate text={r.lastError} lines={2} /></td>
                    <td data-label={t('ui.updated')}>{formatDateTime(r.updatedAt ?? r.createdAt)}{r.resolvedBy ? <div className="muted small">{t('deadLetters.by', { resolvedBy: r.resolvedBy ?? '' })}</div> : null}</td>
                    <td data-label={t('ui.payload')}><details open={entry === String(r.id)}><summary onClick={(event) => {
                      event.preventDefault();
                      const next = entry === String(r.id) ? '' : String(r.id);
                      update({ entry: next }, Boolean(next));
                    }}>{t('deadLetters.show')}</summary><pre className="payload">{JSON.stringify(r.event?.data ?? {}, null, 2)}</pre></details></td>
                    <td>
                      {r.status === 'DEAD' && canAct && (
                        <>
                          <button type="button" className="link" aria-label={`Re-drive the event for ${r.consumer}`} onClick={() => open(r, 'redrive')}><Truncate text={t('deadLetters.reDrive')} /></button>
                          <button type="button" className="link" aria-label={`Discard the event for ${r.consumer}`} onClick={() => open(r, 'discard')}><Truncate text={t('deadLetters.discard')} /></button>
                        </>
                      )}
                      {r.status === 'DEAD' && !canAct && <span className="muted small" title={t('deadLetters.needsCoreEventsRedrive')}>{t('deadLetters.viewOnly')}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {result && <Pager meta={result.meta} page={page} setPage={(next) => update({ page: next, entry: '' })} noun="events" />}

      <FormDialog dialogRef={dialog} title={target ? `${action === 'redrive' ? 'Re-drive' : 'Discard'} the event for ${target.consumer}` : ''} error={error} busy={redrive.isPending || discard.isPending} submitLabel={action === 'redrive' ? 'Re-drive' : 'Discard'} onSubmit={submit}>
        <p>{action === 'redrive' ? t('deadLetters.theEventIsQueued') : t('deadLetters.theEventStaysIn')}</p>
      </FormDialog>
    </section>
  );
}
