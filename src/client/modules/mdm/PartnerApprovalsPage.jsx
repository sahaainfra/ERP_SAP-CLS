import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate, formatDateTime } from '../../platform/format.js';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { partners } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './PartnerApprovalsPage.css';

// Partner Approvals & Bank Change Requests (Administration, part 06.04): one worklist of what waits on partners: registrations to approve, bank changes (waiting for the partner's confirmation or for approval),
// blacklisting requests, and compliance documents that expire within 30 days or have expired. What waits for me comes first, then the oldest; the colour shows the age against a 48-hour SLA (amber after 48 hours,
// red after 96 or for an expired document). Each row opens the partner; an approval is decided in My Approvals (also on a phone).
// P172: the worklist is read once and the kind and "waits for me" narrow it on the page, so each kind's count is the number of its rows and the counts add up to Everything; both are in the address, so a
// reload, a link or Back from a partner opens the same view; how many are shown, of how many, and when the list was read are said; a failed refresh keeps the rows with Try again; an empty kind says so;
// on a phone the rows are labelled cards; 44 px targets.
const KINDS = ['', 'REGISTRATION', 'BANK', 'STATUS', 'DOCUMENT'];
/** The view of the address: { kind, mine }; an unknown kind shows everything. */
export const viewOf = (search) => { const p = new URLSearchParams(search); const k = p.get('kind') ?? ''; return { kind: KINDS.includes(k) ? k : '', mine: p.get('mine') === '1' }; };
/** The rows of a view, in the server's order. */
export const rowsOf = (rows, { kind, mine }) => rows.filter((r) => (!kind || r.kind === kind) && (!mine || r.mine));
export default function PartnerApprovalsPage() {
  const t = useT('mdm');
  usePageTitle(t('partnerApprovals.partnerApprovalsBankChanges'));
  const [view, setView0] = useState(() => viewOf(window.location.search));
  const q = useQuery({ queryKey: ['mdm', 'partners', 'queue'], queryFn: () => partners.queue(), retry: false, refetchInterval: 60_000 });
  const setView = (next) => {
    setView0(next);
    const p = new URLSearchParams(window.location.search);
    if (next.kind) p.set('kind', next.kind); else p.delete('kind');
    if (next.mine) p.set('mine', '1'); else p.delete('mine');
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${p.toString() ? `?${p}` : ''}`);
  };
  useEffect(() => { const back = () => setView0(viewOf(window.location.search)); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  if (q.error?.status === 403) return <NoPermission what={t('partnerApprovals.what2')} permission="mdm.partner.queue" />;
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={t('partnerApprovals.loadingTheWorklist')} rows={4} />;
  const all = q.data.rows;
  const counts = Object.fromEntries(KINDS.map((k) => [k, rowsOf(all, { kind: k, mine: view.mine }).length]));
  const rows = rowsOf(all, view);
  const kindWord = (k) => t(`partnerApprovals.kind.${k || 'ALL'}`);
  const age = (h) => t('partnerApprovals.age', { d: Math.floor(h / 24), h: h % 24 });
  return (
    <section aria-labelledby="pa-title" data-testid="partner-approvals" className="pa-page">
      <PageHeader id="pa-title" title={t('partnerApprovals.partnerApprovalsBankChanges')} />
      <div className="pa-filters" role="group" aria-label={t('partnerApprovals.whatToShow')}>
        {KINDS.map((k) => <button key={k} type="button" aria-pressed={view.kind === k} className={`btn btn-small ${view.kind === k ? 'btn-primary' : ''}`} onClick={() => setView({ ...view, kind: k })} data-testid={`pa-kind-${k || 'all'}`}>{kindWord(k)} <span className="pa-count" data-testid={`pa-count-${k || 'all'}`}>({counts[k]})</span></button>)}
        <label className="check"><input type="checkbox" checked={view.mine} onChange={(e) => setView({ ...view, mine: e.target.checked })} data-testid="pa-mine" />{' '}{t('partnerApprovals.onlyMine')}</label>
      </div>
      <div className="pa-status"><p className="muted small" data-testid="pa-summary">{t('partnerApprovals.summary', { shown: rows.length, total: all.length, at: formatDateTime(new Date(q.dataUpdatedAt).toISOString()) })}</p><button type="button" className="btn btn-small" disabled={q.isFetching} aria-busy={q.isFetching} onClick={() => q.refetch()} data-testid="pa-refresh">{q.isFetching ? t('partnerApprovals.refreshing') : t('partnerApprovals.refresh')}</button></div>
      {q.isError && <div className="mdm-banner" role="alert" data-testid="pa-stale"><p>{t('partnerApprovals.stale', { at: formatDateTime(new Date(q.dataUpdatedAt).toISOString()) })}</p><button type="button" className="btn" onClick={() => q.refetch()} data-testid="pa-retry">{t('partnerApprovals.tryAgain')}</button></div>}
      {rows.length === 0 ? <div data-testid="pa-empty"><EmptyState title={all.length ? t('partnerApprovals.noneOfKind', { kind: kindWord(view.kind) }) : t('partnerApprovals.nothingWaits')} message={all.length ? t('partnerApprovals.noneOfKindText') : t('partnerApprovals.nothingWaitsText')} />{all.length > 0 && <button type="button" className="btn" onClick={() => setView({ kind: '', mine: false })} data-testid="pa-clear">{t('partnerApprovals.showEverything')}</button>}</div> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('partnerApprovals.worklist')}><table className="grid"><thead><tr><th>{t('partnerApprovals.partner')}</th><th>{t('partnerApprovals.what')}</th><th>{t('partnerApprovals.kind')}</th><th>{t('partnerApprovals.from')}</th><th>{t('partnerApprovals.waiting')}</th><th><span className="sr-only">{t('partnerApprovals.actions')}</span></th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={`${r.kind}${r.id}`} className={r.tone === 'error' ? 'is-overdue' : r.tone === 'warning' ? 'is-soon' : ''} data-testid="pa-row">
              <th scope="row" data-label={t('partnerApprovals.partner')}><Link to={`/admin/partners/partner?id=${r.partnerId}${r.kind === 'DOCUMENT' ? '&tab=documents' : r.kind === 'BANK' ? '&tab=banks' : ''}`}>{r.code}</Link> {r.name}{r.mine && <div className="small"><strong>{t('partnerApprovals.waitsForYou')}</strong></div>}</th>
              <td data-label={t('partnerApprovals.what')}>{r.what}{r.returned ? <div className="muted small">{t('partnerApprovals.returnedForCorrection')}</div> : null}</td><td data-label={t('partnerApprovals.kind')}>{t(`partnerApprovals.one.${r.kind}`)}</td><td data-label={t('partnerApprovals.from')}>{r.by}</td>
              <td data-label={t('partnerApprovals.waiting')}>{r.kind === 'DOCUMENT' ? (r.expired ? t('partnerApprovals.expired') : t('partnerApprovals.expiresSoon')) : age(r.ageHours)}<div className="muted small">{r.kind === 'DOCUMENT' ? formatDate(r.since) : formatDateTime(r.since)}</div></td>
              <td>{r.mine ? <button type="button" className="btn btn-small btn-primary" onClick={() => navigateTo('/approvals')} data-testid="pa-decide">{t('partnerApprovals.decide')}</button> : r.kind === 'BANK' && r.stage === 'PENDING_CONFIRMATION' ? <button type="button" className="btn btn-small" onClick={() => navigateTo(`/admin/partners/partner?id=${r.partnerId}&tab=banks`)}>{t('partnerApprovals.enterTheConfirmation')}</button> : <button type="button" className="btn btn-small" onClick={() => navigateTo(`/admin/partners/partner?id=${r.partnerId}`)} aria-label={t('partnerApprovals.openWhat', { code: r.code })}>{t('partnerApprovals.open')}</button>}</td>
            </tr>))}</tbody></table></div>
      )}
    </section>
  );
}
