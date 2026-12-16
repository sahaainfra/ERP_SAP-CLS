import '../core/pages/setup.css';
import Truncate from '../../platform/design/Truncate.jsx';
import { useEffect, useRef, useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { PRIORITY, comm, usePending, useRefreshComm } from '../../platform/messages/Comm.jsx';
import { errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './PendingAcknowledgementsPage.css';

// Pending Acknowledgements (part 05.04, section 7.2): a worklist of the instructions the person has to acknowledge, overdue and urgent first, with a colour for how late they are, a quick acknowledge (with an optional
// answer) and a bulk acknowledge for the ones the policy allows (not high or urgent: those are acknowledged one by one).
// The list is the server's and refreshes itself; when a refresh fails the last list stays on screen with a note, and an action that could not be sent keeps the typed answer.
const LONE = ['HIGH', 'URGENT'];
export default function PendingAcknowledgementsPage({ session }) {
  const t = useT('msg');
  usePageTitle(t('pendingAcknowledgements.pendingAcknowledgements'));
  const q = usePending(session);
  const refresh = useRefreshComm();
  const [picked, setPicked] = useState([]);
  const [reply, setReply] = useState({});
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(null);
  const noticeRef = useRef(null);
  useEffect(() => { if (notice) noticeRef.current?.focus(); }, [notice]);
  const rows = q.data?.rows ?? [];
  // what was picked and has since gone (acknowledged elsewhere) is no longer picked
  useEffect(() => { if (q.data) setPicked((p) => p.filter((id) => rows.some((r) => r.id === id))); }, [q.data]);
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={t('pendingAcknowledgements.loadingYourPendingAcknowledgements')} rows={3} />;
  const grouped = rows.filter((r) => !LONE.includes(r.priority));
  const bulkOk = picked.length > 0 && picked.every((id) => !LONE.includes(rows.find((r) => r.id === id)?.priority));
  const run = async (key, fn, msg, after) => {
    if (busy) return;
    setError(null); setNotice(''); setBusy(key);
    try { await fn(); after?.(); setNotice(msg); refresh(); } catch (e) { setError(e?.status ? errorInfo(e) : { form: t('pendingAcknowledgements.notSent') }); } finally { setBusy(null); }
  };
  const ackOne = (r) => run(r.id, () => comm.ack(r.id, reply[r.id]?.trim() || undefined), t('pendingAcknowledgements.acknowledgedOne', { title: r.title }), () => { setPicked((p) => p.filter((x) => x !== r.id)); setReply((cur) => Object.fromEntries(Object.entries(cur).filter(([k]) => k !== String(r.id)))); });
  const ackPicked = () => { const n = picked.length; run('bulk', () => comm.bulkAck(picked), t('pendingAcknowledgements.acknowledgedMany', { n }), () => setPicked([])); };
  const tone = (r) => (r.overdue ? 'is-overdue' : r.dueSoon ? 'is-soon' : '');
  const allGrouped = grouped.length > 0 && grouped.every((r) => picked.includes(r.id));
  const asOf = q.dataUpdatedAt ? formatDateTime(new Date(q.dataUpdatedAt).toISOString()) : '';
  const status = q.fetchStatus === 'paused' || (q.isError && q.error?.status === 0) ? t('pendingAcknowledgements.offline', { at: asOf }) : q.isError ? t('pendingAcknowledgements.stale', { at: asOf }) : q.isFetching ? t('pendingAcknowledgements.updating') : t('pendingAcknowledgements.asOf', { at: asOf });
  return (
    <section data-setup-page="" aria-labelledby="pa-title" data-testid="pending-acks">
      <PageHeader id="pa-title" title={t('pendingAcknowledgements.pendingAcknowledgements')} subtitle={<>{t('pendingAcknowledgements.waitingOverdueUrgentOverdue', { pending: q.data.counts.pending ?? '', overdue: q.data.counts.overdue ?? '', urgent: q.data.counts.urgent ?? '' })}</>} />
      <dl className="pa-totals" data-testid="pa-totals">
        <div><dt>{t('pendingAcknowledgements.waitingLabel')}</dt><dd data-testid="pa-count-pending">{q.data.counts.pending}</dd></div>
        <div><dt>{t('pendingAcknowledgements.overdueLabel')}</dt><dd data-testid="pa-count-overdue">{q.data.counts.overdue}</dd></div>
        <div><dt>{t('pendingAcknowledgements.urgentLabel')}</dt><dd data-testid="pa-count-urgent">{q.data.counts.urgent}</dd></div>
      </dl>
      <p className="muted small" role="status" data-testid="pa-status">{status}{' '}{(q.isError || q.fetchStatus === 'paused') && <button type="button" className="btn btn-small" onClick={() => q.refetch()} data-testid="pa-retry"><Truncate text={t('pendingAcknowledgements.tryAgain')} /></button>}</p>
      {notice && <p role="status" className="notice" tabIndex={-1} ref={noticeRef} data-testid="pa-notice">{notice}</p>}
      {error?.form && <p className="field-error" role="alert" data-testid="pa-error">{error.form}{error.correlationId && <>{' '}{t('pendingAcknowledgements.correlationId')}{' '}<code>{error.correlationId}</code>)</>}</p>}
      {rows.length === 0 ? <EmptyState title={t('pendingAcknowledgements.nothingToAcknowledge')} message={t('ui.whenSomeoneSendsYouAnInstruction')} action={<button type="button" className="btn btn-primary" onClick={() => navigateTo('/collab/messages')}><Truncate text={t('pendingAcknowledgements.openMessages')} /></button>} /> : (
        <>
          <div className="actions pa-bulk">
            {grouped.length > 0 && <button type="button" className="btn" onClick={() => setPicked(allGrouped ? [] : grouped.map((r) => r.id))} aria-pressed={allGrouped} data-testid="pa-pick-all">{allGrouped ? t('pendingAcknowledgements.clearSelection') : t('pendingAcknowledgements.selectAllGrouped', { n: grouped.length })}</button>}
            <button type="button" className="btn" disabled={!bulkOk || Boolean(busy)} aria-busy={busy === 'bulk'} onClick={ackPicked} data-testid="pa-bulk">{busy === 'bulk' ? t('pendingAcknowledgements.acknowledging') : <>{t('pendingAcknowledgements.acknowledgeTheSelected', { pickedCount: picked.length ?? '' })})</>}</button>
            {picked.length > 0 && !bulkOk && <span className="muted small" role="status">{t('pendingAcknowledgements.highAndUrgentInstructions')}</span>}
          </div>
          <div className="table-wrap" tabIndex={0} role="region" aria-label={t('pendingAcknowledgements.instructionsToAcknowledge')}><table className="grid"><thead><tr><th><span className="sr-only">{t('pendingAcknowledgements.select')}</span></th><th>{t('pendingAcknowledgements.priority')}</th><th>{t('pendingAcknowledgements.instruction')}</th><th>{t('pendingAcknowledgements.from')}</th><th>{t('pendingAcknowledgements.due')}</th><th>{t('pendingAcknowledgements.waiting')}</th><th>{t('pendingAcknowledgements.acknowledge')}</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} className={tone(r)} data-testid="pa-row">
                <td data-label={t('pendingAcknowledgements.select')}><label className="pa-pick">{LONE.includes(r.priority) ? <span className="muted small">{t('pendingAcknowledgements.oneByOne')}</span> : null}<input type="checkbox" aria-label={`Select ${r.title}`} checked={picked.includes(r.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, r.id] : picked.filter((x) => x !== r.id))} data-testid="pa-pick" /></label></td>
                <td data-label={t('pendingAcknowledgements.priority')}><StatusBadge status={PRIORITY[r.priority][0]} label={PRIORITY[r.priority][1]} /></td>
                <th scope="row" data-label={t('pendingAcknowledgements.instruction')}><button type="button" className="link-button" onClick={() => navigateTo(`/collab/messages?c=${r.conversationId}&m=${r.messageId}`)}>{r.title}</button><div className="muted small">{r.conversation}</div></th>
                <td data-label={t('pendingAcknowledgements.from')}>{r.sender.name}</td>
                <td data-label={t('pendingAcknowledgements.due')}>{r.dueAt ? formatDateTime(r.dueAt) : '—'}{r.overdue ? " " + t('pendingAcknowledgements.overdue') : r.dueSoon ? " " + t('pendingAcknowledgements.dueSoon') : ''}</td>
                <td data-label={t('pendingAcknowledgements.waiting')}>{r.ageHours < 24 ? t('pendingAcknowledgements.hours', { n: r.ageHours }) : t('pendingAcknowledgements.days', { n: Math.round(r.ageHours / 24) })}</td>
                <td data-label={t('pendingAcknowledgements.acknowledge')}><div className="pa-ack"><label className="sr-only" htmlFor={`pa-r-${r.id}`}>{t('pendingAcknowledgements.answerTo', { title: r.title })}</label><input id={`pa-r-${r.id}`} placeholder={t('pendingAcknowledgements.answerOptional')} value={reply[r.id] ?? ''} maxLength={500} onChange={(e) => setReply({ ...reply, [r.id]: e.target.value })} data-testid="pa-answer" /> <button type="button" className="btn btn-primary btn-small" disabled={Boolean(busy)} aria-busy={busy === r.id} aria-label={t('pendingAcknowledgements.acknowledgeTitle', { title: r.title })} onClick={() => ackOne(r)} data-testid="pa-ack">{busy === r.id ? t('pendingAcknowledgements.acknowledging') : t('pendingAcknowledgements.acknowledge')}</button></div></td>
              </tr>))}</tbody></table></div>
        </>
      )}
    </section>
  );
}
