import { useEngLabels } from './useEngLabels.js';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import { useEffect, useState } from 'react';
import MentionsInbox from '../../platform/collab/MentionsInbox.jsx';
import { useFlagOn } from '../../platform/shell/api.js';
import { EmptyState, ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { NTF, useMark, useNotifications, useReadAll } from '../../platform/notifications/api.js';
import { useLiveRefresh } from '../../platform/realtime/socket.js';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Notification Centre (part 04.06, section 7.1): everything the person was told, newest first and grouped by day, with filters by kind, unread and archived views, a link to the work each
// one is about, and marks to read, unread and archive. It follows the person's own room, so a new notification appears as it is made.
export const CATEGORY = { approvals: 'mobileApprovals.approvals', tasks: 'projectActivity.kind.task', alerts: 'alertCentre.alerts', mentions: 'engChoice.Mentions', system: 'engChoice.System', security: 'engChoice.Security', statutory: 'engChoice.Statutory' };
const STATE = { inbox: 'engTab.all', unread: 'engTab.unread', archived: 'engTab.archived' };
const PAGE = 25;
const dayOf = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const dayLabel = (iso) => {
  const d = dayOf(iso);
  const today = dayOf(new Date().toISOString());
  const yesterday = dayOf(new Date(Date.now() - 86_400_000).toISOString());
  return d === today ? 'Today' : d === yesterday ? 'Yesterday' : new Date(iso).toLocaleDateString('en-IN', { dateStyle: 'long', timeZone: 'Asia/Kolkata' });
};

export default function NotificationsPage({ session }) {
  const t = useT('eng');
  const categoryLabels = useEngLabels(CATEGORY);
  usePageTitle(t('notifications.notifications'));
  const collab = useFlagOn('ff.eng.p0414');
  const [filters, setFilters] = useState({ state: 'inbox', category: '', q: '' });
  const [page, setPage] = useState(1);
  const q = useNotifications({ ...filters, limit: PAGE, offset: (page - 1) * PAGE });
  const mark = useMark();
  const readAll = useReadAll();
  useLiveRefresh(session?.user ? [`user:${session.user}`] : [], [NTF]);
  const d = q.isPlaceholderData ? undefined : q.data;
  const busy = mark.isPending || readAll.isPending;
  const mutationError = mark.error || readAll.error;
  const set = (patch) => {
    if (mark.isError) mark.reset();
    if (readAll.isError) readAll.reset();
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  };
  const pages = d ? Math.max(1, Math.ceil(d.total / PAGE)) : 1;
  useEffect(() => {
    if (d && page > pages) setPage(pages);
  }, [d, page, pages]);
  const filtered = Boolean(filters.category || filters.q);
  const groups = [];
  for (const n of d?.rows ?? []) { const l = dayLabel(n.at); const g = groups.at(-1); if (g?.label === l) g.rows.push(n); else groups.push({ label: l, rows: [n] }); }
  const markItem = (data, options) => { readAll.reset(); mark.mutate(data, options); };
  const open = (n) => {
    const follow = () => { if (n.link) navigateTo(n.link); };
    if (n.read) follow();
    else markItem({ id: n.id, action: 'read' }, { onSuccess: follow });
  };
  const moveTab = (event) => {
    const keys = Object.keys(STATE);
    const index = keys.indexOf(filters.state);
    const next = { ArrowLeft: (index + keys.length - 1) % keys.length, ArrowRight: (index + 1) % keys.length, Home: 0, End: keys.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    event.currentTarget.querySelectorAll('[role="tab"]')[next].focus();
    set({ state: keys[next] });
  };
  return (
    <section className="eng-workspace" aria-labelledby="nc-title" data-testid="notifications">
      <PageHeader id="nc-title" title={t('notifications.notifications')} />
      {collab && <MentionsInbox navigate={navigateTo} />}
      <p className="muted">{t('notifications.whatTheSystemTold')}{' '}<Link to="/notifications/preferences"><Truncate text={t('notifications.preferences')} /></Link>{' '}{t('notifications.decideTheChannelsThe')}</p>
      <div role="tablist" onKeyDown={moveTab} aria-label={t('notifications.show')} className="op-tabs">
        {Object.entries(STATE).map(([k, l]) => <button key={k} role="tab" id={`nc-tab-${k}`} aria-controls="nc-results" tabIndex={filters.state === k ? 0 : -1} type="button" aria-selected={filters.state === k} className={filters.state === k ? 'op-tab is-active' : 'op-tab'} onClick={() => set({ state: k })}><Truncate text={t(l)} />{k === 'unread' && d?.counts.unread ? ` (${d.counts.unread})` : ''}</button>)}
      </div>
      <form className="srch-form" role="search" aria-label={t('notifications.filterTheNotifications')} onSubmit={(e) => e.preventDefault()}>
        <label className="field"><span>{t('notifications.kind')}</span><select value={filters.category} onChange={(e) => set({ category: e.target.value })}><option value="">{t('notifications.allKinds')}</option>{Object.entries(categoryLabels).map(([k, l]) => <option key={k} value={k}>{l}{d?.counts.byCategory[k] ? ` (${d.counts.byCategory[k]} unread)` : ''}</option>)}</select></label>
        <label className="field"><span>{t('notifications.words')}</span><input type="search" maxLength={80} value={filters.q} onChange={(e) => set({ q: e.target.value })} /></label>
        {(filters.category || filters.q) && <button type="button" className="btn" onClick={() => set({ category: '', q: '' })}><Truncate text={t('notifications.clearFilters')} /></button>}
      </form>
      <div className="srch-tools"><button type="button" className="btn" disabled={busy || !(filters.category ? d?.counts.byCategory[filters.category] : d?.counts.unread)} onClick={() => { mark.reset(); readAll.mutate(filters.category ? { category: filters.category } : {}); }}><Truncate text={t('notifications.markAllAsRead')} /></button></div>
      {filters.q && <p className="muted small">{t('notifications.readAllScope')}</p>}
      {busy && <p role="status">{t('workflowEditor.saving')}</p>}
      {mutationError && <p className="error" role="alert">{mutationError.message}</p>}
      <div role="tabpanel" id="nc-results" aria-labelledby={`nc-tab-${filters.state}`}>
        {(q.isPending || q.isPlaceholderData) && <Skeleton label={t('notifications.loadingTheNotifications')} rows={4} />}
        {q.isError && <ErrorState title={t('notifications.theNotificationsCouldNot')} error={q.error} onRetry={() => q.refetch()} />}
        {d && (d.rows.length === 0 ? (
          <EmptyState title={filtered ? t('notifications.noMatches') : filters.state === 'archived' ? t('notifications.nothingArchived') : filters.state === 'unread' ? t('notifications.youHaveReadEverything') : t('notifications.noNotificationsYet')} message={filtered ? t('notifications.changeFilters') : t('notifications.emptyHint')} action={filtered ? { label: t('notifications.clearFilters'), onClick: () => set({ category: '', q: '' }) } : { label: t('engDetail.chooseUpdates'), onClick: () => navigateTo('/notifications/preferences') }} />
        ) : (
          groups.map((g) => (
            <section key={g.label} aria-label={g.label} className="ntf-day">
              <h2><Truncate text={g.label} lines={2} /></h2>
              <ul className="ntf-list" data-testid="nc-list" aria-label={g.label}>
                {g.rows.map((n) => (
                  <li key={n.id} className={n.read ? 'ntf-item' : 'ntf-item ntf-unread'} data-testid={`nc-item-${n.id}`}>
                    <button type="button" className="ntf-open" disabled={busy} onClick={() => open(n)}>
                      <strong><Truncate text={n.title} /></strong><span>{n.body}</span>
                      <span className="muted small">{categoryLabels[n.category]} · {new Date(n.at).toLocaleTimeString('en-IN', { timeStyle: 'short', timeZone: 'Asia/Kolkata' })}{n.priority === 'URGENT' || n.priority === 'HIGH' ? ' · ' : ''}{n.priority === 'URGENT' ? <StatusBadge status="rejected" label={t('notifications.urgent')} /> : n.priority === 'HIGH' ? <StatusBadge status="returned" label={t('notifications.high')} /> : null}</span>
                    </button>
                    <span className="ntf-actions">
                      <button type="button" className="btn btn-small" disabled={busy} onClick={() => markItem({ id: n.id, action: n.read ? 'unread' : 'read' })}>{n.read ? t('notifications.markUnread') : t('notifications.markRead')}<span className="sr-only"> {n.title}</span></button>
                      <button type="button" className="btn btn-small" disabled={busy} onClick={() => markItem({ id: n.id, action: n.archived ? 'unarchive' : 'archive' })}>{n.archived ? t('notifications.moveBack') : t('notifications.archive')}<span className="sr-only"> {n.title}</span></button>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))
        ))}
      </div>
      {d && <div className="pager"><span>{d?.total ?? 0}{' '}{t('notifications.notificationSPageOf', { page: page ?? '' })}{' '}{pages}</span>
        <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}><Truncate text={t('notifications.previous')} /></button><button type="button" className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}><Truncate text={t('notifications.next')} /></button></div>}
    </section>
  );
}
