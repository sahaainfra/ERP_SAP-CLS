import { useRef, useState } from 'react';
import { useDeadLetters, useDiscard, useRedrive } from '../api/index.js';
import { formatDateTime, toCsv } from '../../../platform/format.js';
import { FormDialog, Link, Pager, QueryState, can, downloadCsv, errorInfo, usePageTitle } from './ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

const STATUSES = [['DEAD', 'Dead letters'], ['DISCARDED', 'Discarded'], ['PENDING', 'Still retrying']];

export default function DeadLettersPage({ session }) {
  const t = useT('core');
  usePageTitle(t('deadLetters.deadLetterQueue'));
  const [status, setStatus] = useState('DEAD');
  const [page, setPage] = useState(1);
  const query = useDeadLetters({ page, status });
  const redrive = useRedrive();
  const discard = useDiscard();
  const [target, setTarget] = useState(null);
  const [action, setAction] = useState('redrive');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const dialog = useRef(null);
  const canAct = can(session, 'core.events.redrive');
  const rows = query.data?.data ?? [];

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
      setNotice(action === 'redrive' ? `Event for ${target.consumer} is back in the queue.` : `Event for ${target.consumer} was discarded.`);
    } catch (err) {
      setError(errorInfo(err));
    }
  };

  const exportCsv = () =>
    downloadCsv('dead-letters.csv', toCsv(
      ['Consumer', 'Event type', 'Event ID', 'Status', 'Attempts', 'Last error', 'Updated (IST)'],
      rows.map((r) => [r.consumer, r.eventType, r.eventId, r.status, r.attempts, r.lastError, formatDateTime(r.updatedAt ?? r.createdAt)]),
    ));

  return (
    <section aria-labelledby="page-title">
      <nav aria-label={t('deadLetters.breadcrumb')} className="breadcrumb">{t('deadLetters.administrationOperationsDeadLetter')}</nav>
      <PageHeader id="page-title" title={t('deadLetters.deadLetterQueue')} subtitle={<>{t('deadLetters.eventsAConsumerCould')}{' '}<Link to="/admin/operations">{t('deadLetters.backToTheMonitor')}</Link></>} />
      <div className="toolbar">
        <label className="field field-inline"><span>{t('deadLetters.show')}</span>
          <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} data-testid="dlq-status">
            {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <button type="button" className="btn" onClick={exportCsv} disabled={rows.length === 0}>{t('deadLetters.exportCsv')}</button>
      </div>
      <p role="status" className="notice">{notice}</p>
      <QueryState query={query} what="the dead-letter queue" permission="core.events.view" />
      {query.data && rows.length === 0 && (
        <div className="state"><h2>{status === 'DEAD' ? t('deadLetters.noDeadLetters') : t('deadLetters.nothingHere')}</h2><p>{status === 'DEAD' ? t('deadLetters.everyEventHasBeen') : t('deadLetters.noEventsInThis')}</p></div>
      )}
      {rows.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <caption className="sr-only">{t('deadLetters.failedEventDeliveries')}</caption>
              <thead><tr><th>{t('deadLetters.consumer')}</th><th>{t('deadLetters.event')}</th><th className="num">{t('deadLetters.attempts')}</th><th>{t('deadLetters.lastError')}</th><th>{t('deadLetters.updatedIst')}</th><th>{t('deadLetters.payloadMasked')}</th><th /></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} data-testid={`letter-${r.id}`}>
                    <td data-label="Consumer"><code>{r.consumer}</code></td>
                    <td data-label="Event"><code>{r.eventType}</code><div className="muted small">{r.eventId}</div></td>
                    <td data-label="Attempts" className="num">{r.attempts}</td>
                    <td data-label="Last error">{r.lastError}</td>
                    <td data-label="Updated">{formatDateTime(r.updatedAt ?? r.createdAt)}{r.resolvedBy ? <div className="muted small">{t('deadLetters.by', { resolvedBy: r.resolvedBy ?? '' })}</div> : null}</td>
                    <td data-label="Payload"><details><summary>{t('deadLetters.show')}</summary><pre className="payload">{JSON.stringify(r.event?.data ?? {}, null, 2)}</pre></details></td>
                    <td>
                      {r.status === 'DEAD' && canAct && (
                        <>
                          <button type="button" className="link" aria-label={`Re-drive the event for ${r.consumer}`} onClick={() => open(r, 'redrive')}>{t('deadLetters.reDrive')}</button>
                          <button type="button" className="link" aria-label={`Discard the event for ${r.consumer}`} onClick={() => open(r, 'discard')}>{t('deadLetters.discard')}</button>
                        </>
                      )}
                      {r.status === 'DEAD' && !canAct && <span className="muted small" title={t('deadLetters.needsCoreEventsRedrive')}>{t('deadLetters.viewOnly')}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager meta={query.data.meta} page={page} setPage={setPage} noun="events" />
        </>
      )}

      <FormDialog dialogRef={dialog} title={target ? `${action === 'redrive' ? 'Re-drive' : 'Discard'} the event for ${target.consumer}` : ''} error={error} busy={redrive.isPending || discard.isPending} submitLabel={action === 'redrive' ? 'Re-drive' : 'Discard'} onSubmit={submit}>
        <p>{action === 'redrive' ? t('deadLetters.theEventIsQueued') : t('deadLetters.theEventStaysIn')}</p>
      </FormDialog>
    </section>
  );
}
