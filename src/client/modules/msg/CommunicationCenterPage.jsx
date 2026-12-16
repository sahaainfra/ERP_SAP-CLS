import '../core/pages/setup.css';
import Truncate from '../../platform/design/Truncate.jsx';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { PRIORITY, comm, useCenter, useRefreshComm } from '../../platform/messages/Comm.jsx';
import { errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './CommunicationCenterPage.css';

// Communication Center (part 05.04, section 7.1): inside Messages. Tiles for the views (my chats, teams, projects, sites, departments, ERP-linked conversations, unread, pending acknowledgements, important instructions,
// escalations), the person's pending actions, and the exceptions. Every tile opens the filtered list or the page behind it.
// The figures are the server's for the person and refresh themselves; the time they were read is shown, and a failed refresh keeps the last figures on screen with a note instead of replacing the page.
const open = (to) => navigateTo(to);
function Tile({ label, value, sub, to, tone, testid }) {
  return (
    <button type="button" className={`cc-tile${tone ? ` is-${tone}` : ''}`} onClick={() => open(to)} data-testid={testid}>
      <span className="cc-value num">{value}</span><Truncate className="cc-label" text={label} lines={2} />{sub && <Truncate className="muted small" text={sub} lines={2} />}
    </button>
  );
}

function Escalations() {
  const t = useT('msg');
  const refresh = useRefreshComm();
  const mine = useQuery({ queryKey: ['comm', 'esc', 'mine'], queryFn: () => comm.escalations('mine'), retry: false });
  const got = useQuery({ queryKey: ['comm', 'esc', 'received'], queryFn: () => comm.escalations('received'), retry: false });
  const [error, setError] = useState(null);
  const [resolving, setResolving] = useState(null);
  const [how, setHow] = useState('');
  const [busy, setBusy] = useState(false);
  const rows = [...(got.data ?? []).map((r) => ({ ...r, kind: 'Escalated to me' })), ...(mine.data ?? []).filter((r) => !(got.data ?? []).some((g) => g.id === r.id)).map((r) => ({ ...r, kind: 'Flagged by me or in my conversations' }))].filter((r) => r.status !== 'RESOLVED');
  // how it was resolved is asked on the page (not in a browser prompt), checked before sending, and the button shows its progress
  const resolve = async (r) => {
    setError(null);
    if (how.trim().length < 3) { setError({ form: t('communicationCenter.resolveShort') }); return; }
    setBusy(true);
    try { await comm.resolve(r.id, how.trim()); setResolving(null); setHow(''); refresh(); } catch (er) { setError(er?.status ? errorInfo(er) : { form: t('communicationCenter.notSent') }); } finally { setBusy(false); }
  };
  const failed = mine.isError || got.isError;
  return (
    <section aria-labelledby="cc-esc" data-testid="cc-escalations"><h2 id="cc-esc">{t('communicationCenter.escalations')}</h2>
      {error?.form && <p className="field-error" role="alert" id="cc-esc-error" data-testid="cc-esc-error">{error.form}</p>}
      {failed && <p className="muted small" role="status" data-testid="cc-esc-stale">{t('communicationCenter.escalationsStale')}{' '}<button type="button" className="btn btn-small" onClick={() => { mine.refetch(); got.refetch(); }}><Truncate text={t('communicationCenter.tryAgain')} /></button></p>}
      {mine.isPending || got.isPending ? <Skeleton label={t('communicationCenter.loadingEscalations')} rows={1} /> : rows.length === 0 ? <p className="muted">{t('communicationCenter.noFlaggedConversationIs')}{' '}<strong>{t('communicationCenter.flag')}</strong>{' '}{t('communicationCenter.inAConversationTo')}</p> : (
        <ul className="cc-list">{rows.map((r) => <li key={r.id} data-testid="cc-esc-row"><button type="button" className="link-button" onClick={() => open(`/collab/messages?c=${r.conversationId}`)}>{r.conversation}</button> · <StatusBadge status={r.status === 'ESCALATED' ? 'REJECTED' : 'IN_REVIEW'} label={r.status === 'ESCALATED' ? t('communicationCenter.escalated') : t('communicationCenter.waiting')} /> · {r.reason} <span className="muted small">({r.kind}; {r.status === 'OPEN' ? t('communicationCenter.managerAt', { date: formatDateTime(r.escalateAt) }) : t('communicationCenter.recipientNames', { names: r.escalatedTo.map((u) => u.name).join(', ') || t('communicationCenter.nobodyYet') })})</span> {resolving === r.id ? (
          <div className="cc-resolve" role="group" aria-label={t('communicationCenter.resolveTitle', { name: r.conversation })} data-testid="cc-resolve-form">
            <label className="field"><span>{t('communicationCenter.howResolved')}</span><input value={how} maxLength={500} onChange={(e) => setHow(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); resolve(r); } }} aria-invalid={Boolean(error?.form)} aria-describedby={error?.form ? 'cc-esc-error' : undefined} data-testid="cc-resolve-how" /></label>
            <button type="button" className="btn btn-primary btn-small" onClick={() => resolve(r)} disabled={busy} aria-busy={busy} data-testid="cc-resolve-send">{busy ? t('communicationCenter.saving') : t('communicationCenter.resolve')}</button>
            <button type="button" className="btn btn-small" onClick={() => { setResolving(null); setError(null); }}><Truncate text={t('communicationCenter.cancel')} /></button>
          </div>
        ) : <button type="button" className="btn btn-small" onClick={() => { setResolving(r.id); setHow(''); setError(null); }} aria-label={t('communicationCenter.resolveTitle', { name: r.conversation })} data-testid="cc-resolve"><Truncate text={t('communicationCenter.resolve')} /></button>}</li>)}</ul>
      )}
    </section>
  );
}

export default function CommunicationCenterPage({ session }) {
  const tt = useT('msg');
  usePageTitle(tt('communicationCenter.communicationCenter'));
  const q = useCenter(session);
  const refresh = useRefreshComm();
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(null);
  const noticeRef = useRef(null);
  useEffect(() => { if (notice) noticeRef.current?.focus(); }, [notice]);
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={tt('communicationCenter.loadingTheCommunicationCenter')} rows={4} />;
  const { tiles: t, pending, exceptions, can } = q.data;
  const ack = async (r) => {
    if (busy) return;
    setError(null); setNotice(''); setBusy(r.id);
    try { await comm.ack(r.id); setNotice(tt('communicationCenter.acknowledged', { title: r.title })); refresh(); } catch (e) { setError(e?.status ? errorInfo(e) : { form: tt('communicationCenter.notSent') }); } finally { setBusy(null); }
  };
  const asOf = q.dataUpdatedAt ? formatDateTime(new Date(q.dataUpdatedAt).toISOString()) : '';
  const offline = q.fetchStatus === 'paused' || (q.isError && q.error?.status === 0);
  const status = offline ? tt('communicationCenter.offline', { at: asOf }) : q.isError ? tt('communicationCenter.stale', { at: asOf }) : q.isFetching ? tt('communicationCenter.updating') : tt('communicationCenter.asOf', { at: asOf });
  return (
    <section data-setup-page="" aria-labelledby="cc-title" data-testid="comm-center">
      <PageHeader id="cc-title" title={tt('communicationCenter.communicationCenter')} actions={<><div className="actions">
          <button type="button" className="btn" onClick={() => open('/collab/messages')} data-testid="cc-messages"><Truncate text={tt('communicationCenter.openMessages')} /></button>
          {can.announce && <button type="button" className="btn btn-primary" onClick={() => open('/collab/announcements/new')} data-testid="cc-new-announcement"><Truncate text={tt('communicationCenter.newAnnouncement')} /></button>}
          {can.instruct && <button type="button" className="btn" onClick={() => open('/collab/instructions')} data-testid="cc-register"><Truncate text={tt('communicationCenter.instructionRegister')} /></button>}
          {can.autogroups && <button type="button" className="btn" onClick={() => open('/admin/auto-groups')}><Truncate text={tt('communicationCenter.autoGroups')} /></button>}
        </div></>} />
      <div className="cc-scope">
        <p className="muted small" role="status" data-testid="cc-status">{tt('communicationCenter.scope')}{' '}{status}</p>
        <button type="button" className="btn btn-small" onClick={() => refresh()} disabled={q.isFetching && !offline} aria-busy={q.isFetching && !offline} data-testid="cc-refresh"><Truncate text={tt('communicationCenter.refresh')} /></button>
      </div>
      {notice && <p role="status" className="notice" tabIndex={-1} ref={noticeRef} data-testid="cc-notice">{notice}</p>}
      <div className="cc-tiles" role="group" aria-label={tt('communicationCenter.views')}>
        <Tile testid="tile-chats" label={tt('communicationCenter.myChats')} value={t.myChats.total} sub={tt('communicationCenter.unreadCount', { count: t.myChats.unread })} to="/collab/messages" />
        <Tile testid="tile-teams" label={tt('communicationCenter.teams')} value={t.teams.total} sub={tt('communicationCenter.unreadCount', { count: t.teams.unread })} to="/collab/messages?view=TEAM" />
        <Tile testid="tile-projects" label={tt('communicationCenter.projects')} value={t.projects.total} sub={tt('communicationCenter.unreadCount', { count: t.projects.unread })} to="/collab/messages?view=PROJECT" />
        <Tile testid="tile-sites" label={tt('communicationCenter.sites')} value={t.sites.total} sub={tt('communicationCenter.unreadCount', { count: t.sites.unread })} to="/collab/messages?view=SITE" />
        <Tile testid="tile-departments" label={tt('communicationCenter.departments')} value={t.departments.total} sub={tt('communicationCenter.unreadCount', { count: t.departments.unread })} to="/collab/messages?view=DEPARTMENT" />
        <Tile testid="tile-linked" label={tt('communicationCenter.erpLinkedConversations')} value={t.linked.total} sub={tt('communicationCenter.unreadCount', { count: t.linked.unread })} to="/collab/messages?view=RECORD" />
        <Tile testid="tile-unread" label={tt('communicationCenter.unread')} value={t.unread.total} sub={tt('communicationCenter.messageCount', { count: t.unread.messages })} to="/collab/messages?view=unread" tone={t.unread.total ? 'info' : undefined} />
        <Tile testid="tile-acks" label={tt('communicationCenter.pendingAcknowledgements')} value={t.pendingAcknowledgements.pending} sub={tt('communicationCenter.overdueCount', { count: t.pendingAcknowledgements.overdue })} to="/collab/acknowledgements" tone={t.pendingAcknowledgements.overdue ? 'danger' : t.pendingAcknowledgements.pending ? 'warning' : undefined} />
        <Tile testid="tile-important" label={tt('communicationCenter.importantInstructions')} value={t.importantInstructions.open} sub={can.instruct ? tt('communicationCenter.sentSummary', { open: t.importantInstructions.sentOpen, overdue: t.importantInstructions.sentOverdue }) : tt('communicationCenter.urgentForMe')} to={can.instruct ? '/collab/instructions' : '/collab/messages?view=important'} tone={t.importantInstructions.sentOverdue ? 'danger' : undefined} />
        <Tile testid="tile-announcements" label={tt('communicationCenter.announcements')} value={t.announcements.unread} sub={tt('communicationCenter.unreadCaption')} to="/collab/announcements" tone={t.announcements.unread ? 'info' : undefined} />
        <Tile testid="tile-escalations" label={tt('communicationCenter.escalations')} value={t.escalations.raised + t.escalations.received} sub={tt('communicationCenter.sentToMe', { count: t.escalations.received })} to="/collab/messages?view=escalated" tone={t.escalations.received ? 'danger' : undefined} />
      </div>
      <div className="cc-grid">
        <section aria-labelledby="cc-pend" data-testid="cc-pending"><h2 id="cc-pend">{tt('communicationCenter.myPendingActions')}</h2>
          {error?.form && <p className="field-error" role="alert" data-testid="cc-error">{error.form}</p>}
          {pending.length === 0 ? <EmptyState compact title={tt('communicationCenter.nothingToAcknowledge')} message={tt('ui.instructionsSentToYouThatNeed')} /> : (
            <ul className="cc-list">{pending.map((r) => <li key={r.id} data-testid="cc-pending-row"><StatusBadge status={PRIORITY[r.priority][0]} label={PRIORITY[r.priority][1]} /> <strong>{r.title}</strong> <span className="muted small">{tt('communicationCenter.from', { name: r.sender.name ?? '' })}{r.dueAt ? tt('communicationCenter.dueDate', { date: formatDateTime(r.dueAt) }) : ''}{r.overdue ? " " + tt('communicationCenter.overdue') : ''}</span> <button type="button" className="btn btn-small" disabled={Boolean(busy)} aria-busy={busy === r.id} aria-label={tt('communicationCenter.acknowledgeTitle', { title: r.title })} onClick={() => ack(r)} data-testid="cc-ack">{busy === r.id ? tt('communicationCenter.acknowledging') : tt('communicationCenter.acknowledge')}</button></li>)}</ul>
          )}
          <p><button type="button" className="link-button" onClick={() => open('/collab/acknowledgements')}><Truncate text={tt('communicationCenter.allPendingAcknowledgements')} /></button></p>
        </section>
        <section aria-labelledby="cc-exc" data-testid="cc-exceptions"><h2 id="cc-exc">{tt('communicationCenter.exceptions')}</h2>
          {exceptions.length === 0 ? <EmptyState compact title={tt('communicationCenter.noExceptions')} message={tt('ui.overdueAcknowledgementsAndConversationsEscalatedTo')} /> : <ul className="cc-list">{exceptions.map((e) => <li key={`${e.kind}:${e.id}`}><StatusBadge status="REJECTED" label={e.kind === 'ESCALATION' ? tt('communicationCenter.escalated') : tt('communicationCenter.overdue2')} /> <button type="button" className="link-button" onClick={() => open(e.link)}>{e.text}</button></li>)}</ul>}
        </section>
      </div>
      <Escalations />
    </section>
  );
}
