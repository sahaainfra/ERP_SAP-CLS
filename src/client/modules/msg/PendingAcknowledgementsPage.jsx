import { useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { PRIORITY, comm, usePending, useRefreshComm } from '../../platform/messages/Comm.jsx';
import { errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Pending Acknowledgements (part 05.04, section 7.2): a worklist of the instructions the person has to acknowledge, overdue and urgent first, with a colour for how late they are, a quick acknowledge (with an optional
// answer) and a bulk acknowledge for the ones the policy allows (not high or urgent: those are acknowledged one by one).
export default function PendingAcknowledgementsPage({ session }) {
  const t = useT('msg');
  usePageTitle(t('pendingAcknowledgements.pendingAcknowledgements'));
  const q = usePending(session);
  const refresh = useRefreshComm();
  const [picked, setPicked] = useState([]);
  const [reply, setReply] = useState({});
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={t('pendingAcknowledgements.loadingYourPendingAcknowledgements')} rows={3} />;
  const rows = q.data.rows;
  const bulkOk = picked.length > 0 && picked.every((id) => !['HIGH', 'URGENT'].includes(rows.find((r) => r.id === id)?.priority));
  const run = async (fn, msg) => { setError(null); setNotice(''); try { await fn(); setNotice(msg); setPicked([]); refresh(); } catch (e) { setError(errorInfo(e)); } };
  const tone = (r) => (r.overdue ? 'is-overdue' : r.dueSoon ? 'is-soon' : '');
  return (
    <section aria-labelledby="pa-title" data-testid="pending-acks">
      <PageHeader id="pa-title" title={t('pendingAcknowledgements.pendingAcknowledgements')} subtitle={<>{t('pendingAcknowledgements.waitingOverdueUrgentOverdue', { pending: q.data.counts.pending ?? '', overdue: q.data.counts.overdue ?? '', urgent: q.data.counts.urgent ?? '' })}</>} />
      {notice && <p role="status" className="notice" data-testid="pa-notice">{notice}</p>}
      {error?.form && <p className="field-error" role="alert" data-testid="pa-error">{error.form}{error.correlationId && <>{' '}{t('pendingAcknowledgements.correlationId')}{' '}<code>{error.correlationId}</code>)</>}</p>}
      {rows.length === 0 ? <EmptyState title={t('pendingAcknowledgements.nothingToAcknowledge')} message="When someone sends you an instruction that needs your acknowledgement, it appears here." action={<button type="button" className="btn btn-primary" onClick={() => navigateTo('/collab/messages')}>{t('pendingAcknowledgements.openMessages')}</button>} /> : (
        <>
          <div className="actions"><button type="button" className="btn" disabled={!bulkOk} onClick={() => run(() => comm.bulkAck(picked), `${picked.length} acknowledged.`)} data-testid="pa-bulk">{t('pendingAcknowledgements.acknowledgeTheSelected', { pickedCount: picked.length ?? '' })})</button>
            {picked.length > 0 && !bulkOk && <span className="muted small" role="status">{t('pendingAcknowledgements.highAndUrgentInstructions')}</span>}</div>
          <div className="table-wrap" tabIndex={0} role="region" aria-label={t('pendingAcknowledgements.instructionsToAcknowledge')}><table className="grid"><thead><tr><th><span className="sr-only">{t('pendingAcknowledgements.select')}</span></th><th>{t('pendingAcknowledgements.priority')}</th><th>{t('pendingAcknowledgements.instruction')}</th><th>{t('pendingAcknowledgements.from')}</th><th>{t('pendingAcknowledgements.due')}</th><th>{t('pendingAcknowledgements.waiting')}</th><th>{t('pendingAcknowledgements.acknowledge')}</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} className={tone(r)} data-testid="pa-row">
                <td data-label="Select"><input type="checkbox" aria-label={`Select ${r.title}`} checked={picked.includes(r.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, r.id] : picked.filter((x) => x !== r.id))} /></td>
                <td data-label="Priority"><StatusBadge status={PRIORITY[r.priority][0]} label={PRIORITY[r.priority][1]} /></td>
                <th scope="row" data-label="Instruction"><button type="button" className="link-button" onClick={() => navigateTo(`/collab/messages?c=${r.conversationId}&m=${r.messageId}`)}>{r.title}</button><div className="muted small">{r.conversation}</div></th>
                <td data-label="From">{r.sender.name}</td>
                <td data-label="Due">{r.dueAt ? formatDateTime(r.dueAt) : '—'}{r.overdue ? " " + t('pendingAcknowledgements.overdue') : r.dueSoon ? " " + t('pendingAcknowledgements.dueSoon') : ''}</td>
                <td data-label="Waiting">{r.ageHours < 24 ? `${r.ageHours} h` : `${Math.round(r.ageHours / 24)} d`}</td>
                <td data-label="Acknowledge"><label className="sr-only" htmlFor={`pa-r-${r.id}`}>{t('pendingAcknowledgements.answerOptional')}</label><input id={`pa-r-${r.id}`} placeholder={t('pendingAcknowledgements.answerOptional')} value={reply[r.id] ?? ''} maxLength={500} onChange={(e) => setReply({ ...reply, [r.id]: e.target.value })} /> <button type="button" className="btn btn-primary btn-small" onClick={() => run(() => comm.ack(r.id, reply[r.id]?.trim()), `"${r.title}" acknowledged.`)} data-testid="pa-ack">{t('pendingAcknowledgements.acknowledge')}</button></td>
              </tr>))}</tbody></table></div>
        </>
      )}
    </section>
  );
}
