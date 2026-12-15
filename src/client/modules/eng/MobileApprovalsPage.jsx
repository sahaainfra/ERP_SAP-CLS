import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import ApprovalChips, { dueToday, slaKeys } from './ApprovalChips.jsx';
import { useEffect, useRef, useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime, formatINR } from '../../platform/format.js';
import { useAct, useEvidence, useInbox } from '../../platform/workflow/api.js';
import { errorInfo, useOneAtATime, usePageTitle } from '../core/pages/ui.jsx';
import { Flags, show } from './Evidence.jsx';
import { SLA } from './InboxPage.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Approvals on a phone (part 04.03, section 7.3, FR-05): the pending documents as large cards, the most urgent first; a tap opens the document with its flags and the
// figures that matter; Approve is one tap; Reject asks for a reason (required). Large touch targets, nothing to type to approve, works at 360 px.
function Detail({ taskId, scope, online, onDone, onBack }) {
  const t = useT('eng');
  const ev = useEvidence(taskId, scope);
  const act = useAct();
  const [mode, setMode] = useState(null);
  const [comment, setComment] = useState('');
  const [error, setError] = useState(null);
  const once = useOneAtATime();
  const reason = useRef(null);
  useEffect(() => { if (mode) reason.current?.focus(); }, [mode]);
  if (ev.isPending) return <Skeleton label={t('mobileApprovals.loadingTheDocument')} rows={3} />;
  if (ev.isError) return <ErrorState title={t('mobileApprovals.theDocumentCouldNot')} error={ev.error} onRetry={() => ev.refetch()} />;
  const d = ev.data;
  const metrics = d.sections.filter((s) => s.kind === 'metrics').flatMap((s) => s.items).filter((i) => !i.masked).slice(0, 6);
  const go = once(async (action) => {
    if (!online || !navigator.onLine || !d.canAct || (action !== 'approve' && comment.trim().length < 5)) return;
    setError(null);
    try {
      await act.mutateAsync({ taskId, action, version: d.task.version, comment: action === 'approve' ? undefined : comment });
      onDone(action);
    } catch (err) {
      setError(errorInfo(err));
      if (err.status === 409) await ev.refetch();
    }
  });
  const busy = act.isPending || ev.isFetching;
  return (
    <article className="card mob-detail" aria-label={t('mobileApprovals.documentToDecide')} data-testid="mob-detail">
      <button type="button" className="btn mob-btn" disabled={act.isPending} onClick={onBack}><Truncate text={t('mobileApprovals.backToTheList')} /></button>
      <h2>{d.instance.docRef ?? d.instance.docId}</h2>
      <p>{d.instance.docLabel}: {d.instance.title}{' '}<strong className="eng-requester">{t('mobileApprovals.raisedBy', { submittedBy: d.instance.submittedBy ?? '' })}</strong></p>
      <Flags flags={d.flags} />
      {d.summary && <dl className="kv">{d.summary.fields.slice(0, 5).map((f) => <div key={f.label}><dt><Truncate text={f.label} lines={2} /></dt><dd className={f.format === 'inr' ? 'eng-amount' : undefined}>{show(f.value, f.format, t)}</dd></div>)}</dl>}
      {metrics.length > 0 && <dl className="kv" aria-label={t('mobileApprovals.keyFigures')}>{metrics.map((m, i) => <div key={i}><dt><Truncate text={m.label} lines={2} /></dt><dd>{show(m.value, m.format, t)}</dd></div>)}</dl>}
      {d.emptyMessage && <p className="muted small">{d.emptyMessage}</p>}
      {error && <p role="alert" className="error">{error.form}</p>}
      {!d.canAct ? <p className="notice" role="note">{d.whyNot}</p> : mode === null ? (
        <ActionBar>
          <button type="button" className="btn btn-primary mob-btn" disabled={!online || busy} aria-busy={act.isPending} onClick={() => go('approve')}><Truncate text={t('mobileApprovals.approve')} /></button>
          <button type="button" className="btn btn-danger mob-btn" disabled={act.isPending} onClick={() => setMode('reject')}><Truncate text={t('mobileApprovals.reject')} /></button>
          <button type="button" className="btn mob-btn" disabled={act.isPending} onClick={() => setMode('return')}><Truncate text={t('mobileApprovals.return')} /></button>
        </ActionBar>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); go(mode); }}>
          <label className="field"><span>{t('mobileApprovals.whyDoYouNeeded', { mode: mode ?? '' })}</span><textarea ref={reason} aria-describedby="mb-reason-hint" rows={3} value={comment} minLength={5} maxLength={2000} required onChange={(e) => setComment(e.target.value)} /></label>
          <p className="muted small" id="mb-reason-hint">{t('mobileApprovals.reasonLength')}</p>
          <ActionBar><button type="submit" className={mode === 'reject' ? 'btn btn-danger mob-btn' : 'btn btn-primary mob-btn'} aria-busy={act.isPending} disabled={!online || busy || comment.trim().length < 5}>{mode === 'reject' ? t('mobileApprovals.reject') : t('mobileApprovals.return')}{' '}{t('mobileApprovals.now')}</button><button type="button" className="btn mob-btn" disabled={act.isPending} onClick={() => { setMode(null); setComment(''); setError(null); }}><Truncate text={t('mobileApprovals.cancel')} /></button></ActionBar>
        </form>
      )}
    </article>
  );
}

export default function MobileApprovalsPage({ session }) {
  const scope = JSON.stringify([session.companyId, session.user, session.roles]);
  return <FieldApprovals key={scope} scope={scope} />;
}

function FieldApprovals({ scope }) {
  const t = useT('eng');
  usePageTitle(t('mobileApprovals.approvals'));
  const [overdue, setOverdue] = useState(false);
  const list = useInbox({ sla: overdue ? 'OVERDUE' : undefined, limit: 50, offset: 0, sort: 'urgency' }, scope);
  const [open, setOpen] = useState(null);
  const [today, setToday] = useState(false);
  const [notice, setNotice] = useState('');
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => { const on = () => setOnline(true); const off = () => setOnline(false); window.addEventListener('online', on); window.addEventListener('offline', off); return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); }; }, []);
  return (
    <section className="eng-workspace" aria-labelledby="mb-title" data-testid="mobile-approvals">
      <PageHeader id="mb-title" title={t('mobileApprovals.approvals')} />
      {!online && <p className="notice" role="status" data-testid="mob-offline">{t('mobileApprovals.youAreOfflineDecisions')}</p>}
      {notice && <p role="status" className="notice" data-testid="mob-notice">{notice}</p>}
      {open ? <Detail key={open} taskId={open} scope={scope} online={online} onBack={() => setOpen(null)} onDone={(a) => { setOpen(null); setNotice(t(a === 'approve' ? 'mobileApprovals.doneApproved' : a === 'reject' ? 'mobileApprovals.doneRejected' : 'mobileApprovals.doneReturned')); list.refetch(); }} /> : (
        <>
          {list.isPending && <Skeleton label={t('mobileApprovals.loadingYourApprovals')} rows={3} />}
          {list.isError && <ErrorState title={t('mobileApprovals.yourApprovalsCouldNot')} error={list.error} onRetry={() => list.refetch()} />}
           {list.isSuccess && <ApprovalChips data={list.data} today={today} overdue={overdue}
            onToday={() => { setOverdue(false); setToday(!today); }}
            onOverdue={() => { setToday(false); setOverdue(!overdue); }} />}
          {list.isSuccess && (list.data.rows.length === 0 && overdue ? <EmptyState compact title={t('inbox.noOverdue')} /> : list.data.rows.length === 0 ? <EmptyState title={t('mobileApprovals.nothingIsWaitingFor')} message={t('engMessage.newApprovalsAppearHereWhenA')} /> : (
            <ul className="mob-list" aria-label={t('mobileApprovals.waitingForYou')}>
              {list.data.rows.map((r) => (
                <li key={r.taskId} className={today && dueToday(r) ? 'eng-today' : undefined}>
                  <button type="button" className="card mob-card" onClick={() => { setNotice(''); setOpen(r.taskId); }} data-testid={`mob-card-${r.taskId}`}>
                    <strong>{r.docRef ?? r.title}</strong>
                    <Truncate text={`${r.docLabel}: ${r.title}`} lines={2} />
                    {r.amount != null && <strong className="eng-amount">{formatINR(r.amount)}</strong>}
                    <Truncate className="eng-requester" text={t('mobileApprovals.from', { submittedBy: r.submittedBy ?? '' })} />
                    <span><StatusBadge status={SLA[r.sla][0]} label={t(slaKeys[r.sla])} />{r.dueAt ? ' ' + t('inbox.dueDate', { date: formatDateTime(r.dueAt) }) : ''}</span>
                    {r.flags.length > 0 && <span className="small">{r.flags.map((f) => f.label).join(', ')}</span>}
                  </button>
                </li>
              ))}
            </ul>
          ))}
        </>
      )}
    </section>
  );
}
