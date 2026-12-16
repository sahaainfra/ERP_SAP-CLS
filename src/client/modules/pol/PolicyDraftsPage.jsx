import '../core/pages/setup.css';
import Truncate from '../../platform/design/Truncate.jsx';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate, formatDateTime } from '../../platform/format.js';
import { Field, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { keyMaker, pol } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './PolicyDraftsPage.css';

// Policy-to-Protocol Drafts (Administration, part 05.05, section 7.4): a worklist of what company policies asked the system to enforce: draft control points, approval rules and alert rules made from tagged requirements.
// Oldest first, coloured by how long they have waited. Every draft is inactive; it is reviewed and activated on the screen of the engine that owns it (and through that engine's own approval): the button opens it there.
// The filters and the page are in the address (a link, a reload or Back shows the same list). The server filters and returns every matching row with its counts, so the page splits them into pages of 25 itself and
// the totals are for the filtered list. Dismissing asks for the reason on the page and sends a stable key, so pressing again after a lost answer dismisses once.
const STATE = { DRAFT: ['DRAFT', 'Draft: inactive'], PENDING: ['IN_REVIEW', 'Waiting for approval'], ACTIVE: ['COMPLETED', 'Activated'], GONE: ['REJECTED', 'Gone or replaced'] };
const TYPES = ['CONTROL_POINT', 'APPROVAL_RULE', 'ALERT_RULE'];
const PAGE = 25;
const fromUrl = () => {
  const s = new URLSearchParams(window.location.search);
  return { q: (s.get('q') ?? '').slice(0, 80), type: TYPES.includes(s.get('type')) ? s.get('type') : '', state: Object.keys(STATE).includes(s.get('state')) ? s.get('state') : '', page: Math.max(1, Number.parseInt(s.get('page') ?? '1', 10) || 1) };
};
const toUrl = (f) => { const s = new URLSearchParams(); for (const k of ['q', 'type', 'state']) if (f[k]) s.set(k, f[k]); if (f.page > 1) s.set('page', String(f.page)); return `${window.location.pathname}${s.toString() ? `?${s}` : ''}`; };

export default function PolicyDraftsPage() {
  const t = useT('pol');
  usePageTitle(t('policyDrafts.policyToProtocolDrafts'));
  const qc = useQueryClient();
  const [f, setF] = useState(fromUrl);
  const [typed, setTyped] = useState(f.q);
  const params = { type: f.type, state: f.state, q: f.q };
  const q = useQuery({ queryKey: ['pol', 'drafts', params], queryFn: () => pol.drafts(params), retry: false, placeholderData: (p) => p });
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [dismissing, setDismissing] = useState(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState('');
  const [busy, setBusy] = useState(false);
  const keyOf = useRef(keyMaker()).current;
  const results = useRef(null);
  const reasonRef = useRef(null);
  useEffect(() => { if (toUrl(f) !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(null, '', toUrl(f)); }, [f]);
  useEffect(() => { const back = () => { const n = fromUrl(); setF(n); setTyped(n.q); }; window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  // the search waits until typing stops
  useEffect(() => { const h = setTimeout(() => setF((cur) => (cur.q === typed.trim() ? cur : { ...cur, q: typed.trim(), page: 1 })), 300); return () => clearTimeout(h); }, [typed]);
  useEffect(() => { if (dismissing) reasonRef.current?.focus(); }, [dismissing]);
  const total = q.data?.rows.length ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  useEffect(() => { if (q.data && !q.isPlaceholderData && f.page > pages) setF((cur) => ({ ...cur, page: pages })); }, [q.data, pages]);
  if (q.error?.status === 403) return <NoPermission what={t('ui.theDraftsMadeFromPolicies')} permission="pol.draft.view" />;
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={t('policyDrafts.loadingTheDrafts')} rows={3} />;
  const d = q.data;
  const set = (p) => setF((cur) => ({ ...cur, page: 1, ...p }));
  const filtered = Boolean(f.q || f.type || f.state);
  const clear = () => { setTyped(''); set({ q: '', type: '', state: '' }); };
  const turn = (page) => { setF({ ...f, page }); results.current?.focus(); };
  const first = (f.page - 1) * PAGE;
  const shown = d.rows.slice(first, first + PAGE);
  const startDismiss = (r) => { setDismissing(r.id); setReason(''); setReasonError(''); setError(null); setNotice(''); };
  const dismiss = async (r) => {
    const why = reason.trim();
    if (why.length < 5) { setReasonError(t('policyDrafts.reasonShort')); reasonRef.current?.focus(); return; }
    if (busy) return;
    setReasonError(''); setError(null); setBusy(true);
    try { await pol.dismiss(r.id, why, keyOf(`${r.id}-${why}`)); setDismissing(null); setReason(''); setNotice(t('policyDrafts.dismissedNotice', { clause: r.clauseRef, policy: r.policyNo })); qc.invalidateQueries({ queryKey: ['pol'] }); } catch (e) { setError(e?.status ? errorInfo(e) : { form: t('policyDrafts.notSent') }); } finally { setBusy(false); }
  };
  const asOf = q.dataUpdatedAt ? formatDateTime(new Date(q.dataUpdatedAt).toISOString()) : '';
  const offline = q.fetchStatus === 'paused';
  const totals = [['draft', 'DRAFT', t('policyDrafts.sumDraft')], ['waiting', 'PENDING', t('policyDrafts.sumPending')], ['activated', 'ACTIVE', t('policyDrafts.sumActive')], ['gone', 'GONE', t('policyDrafts.sumGone')], ['dismissed', 'DISMISSED', t('policyDrafts.sumDismissed')]];
  return (
    <section data-setup-page="" aria-labelledby="pdr-title" data-testid="policy-drafts">
      <PageHeader id="pdr-title" title={t('policyDrafts.policyToProtocolDrafts')} subtitle={t('policyDrafts.nothingHereIsSwitched')} />
      <form className="srch-form pdr-filters" role="search" aria-label={t('policyDrafts.filterTheDrafts')} onSubmit={(e) => e.preventDefault()}>
        <Field label={t('policyDrafts.search')} name="q" error={null}><input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} data-testid="pdr-q" /></Field>
        <Field label={t('policyDrafts.kind')} name="type" error={null}><select value={f.type} onChange={(e) => set({ type: e.target.value })} data-testid="pdr-type"><option value="">{t('policyDrafts.all')}</option><option value="CONTROL_POINT">{t('policyDrafts.controlPoint')}</option><option value="APPROVAL_RULE">{t('policyDrafts.approvalRule')}</option><option value="ALERT_RULE">{t('policyDrafts.alertRule')}</option></select></Field>
        <Field label={t('policyDrafts.state')} name="state" error={null}><select value={f.state} onChange={(e) => set({ state: e.target.value })} data-testid="pdr-state"><option value="">{t('policyDrafts.all')}</option>{Object.entries(STATE).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        {filtered && <button type="button" className="btn" onClick={clear} data-testid="pdr-clear"><Truncate text={t('policyDrafts.clearFilters')} /></button>}
      </form>
      <dl className="pdr-totals" aria-label={t('policyDrafts.totals')} data-testid="pdr-totals">
        {totals.map(([id, k, l]) => <div key={id}><dt>{l}</dt><dd data-testid={`pdr-sum-${id}`}>{d.counts[k] ?? 0}</dd></div>)}
      </dl>
      <p className="muted small" role="status" data-testid="pdr-status">{total === 0 ? t('policyDrafts.showingNone') : t('policyDrafts.showing', { first: first + 1, last: Math.min(total, first + PAGE), total })}{' '}{offline ? t('policyDrafts.offline', { at: asOf }) : q.isError ? t('policyDrafts.stale', { at: asOf }) : q.isFetching ? t('policyDrafts.updating') : t('policyDrafts.asOf', { at: asOf })}{' '}{(q.isError || offline) && <button type="button" className="btn btn-small" onClick={() => q.refetch()} data-testid="pdr-retry"><Truncate text={t('policyDrafts.tryAgain')} /></button>}</p>
      {notice && <p className="notice" role="status" data-testid="pdr-notice">{notice}</p>}
      {error?.form && <p className="field-error" role="alert" data-testid="pdr-error">{error.form}{error.correlationId && <> <code>{error.correlationId}</code></>}</p>}
      <h2 id="pdr-results" className="sr-only" tabIndex={-1} ref={results}>{t('policyDrafts.drafts')}</h2>
      {d.rows.length === 0 ? <EmptyState title={filtered ? t('policyDrafts.noneMatch') : t('policyDrafts.noDraftYet')} message={filtered ? t('policyDrafts.noneForFilters') : 'When a policy owner turns a requirement of an approved policy into a draft, it appears here for review.'} action={filtered ? <button type="button" className="btn" onClick={clear} data-testid="pdr-clear-empty"><Truncate text={t('policyDrafts.clearFilters')} /></button> : undefined} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('policyDrafts.drafts')} aria-busy={q.isFetching}><table className="grid"><thead><tr><th>{t('policyDrafts.policy')}</th><th>{t('policyDrafts.clause')}</th><th>{t('policyDrafts.requirement')}</th><th>{t('policyDrafts.kind')}</th><th>{t('policyDrafts.draft')}</th><th>{t('policyDrafts.state')}</th><th>{t('policyDrafts.waiting')}</th><th><span className="sr-only">{t('policyDrafts.actions')}</span></th></tr></thead>
          <tbody>{shown.map((r) => (
            <tr key={r.id} className={r.status === 'DRAFTED' && r.artifact?.state !== 'ACTIVE' ? (r.ageDays >= 14 ? 'is-overdue' : r.ageDays >= 7 ? 'is-soon' : '') : ''} data-testid="pdr-row">
              <th scope="row" data-label={t('policyDrafts.policy')}>{r.policyNo} · {r.policyTitle}<div className="muted small">{t('policyDrafts.by', { name: r.owner.name ?? '' })}</div></th><td data-label={t('policyDrafts.clause')}><Truncate text={r.clauseRef} lines={2} /></td><td data-label={t('policyDrafts.requirement')}><Truncate text={r.requirementText} lines={2} /></td><td data-label={t('policyDrafts.kind')}>{r.artifactLabel} <span className="muted small">{t('policyDrafts.part')}{' '}{r.engine?.part})</span></td>
              <td data-label={t('policyDrafts.draft')}>{r.artifact?.label ?? '—'}</td>
              <td data-label={t('policyDrafts.state')}>{r.status === 'DISMISSED' ? <>{t('policyDrafts.dismissed')}<div className="muted small">{r.dismissReason}</div></> : <StatusBadge status={STATE[r.artifact?.state ?? 'DRAFT'][0]} label={r.artifact?.stateLabel ?? STATE.DRAFT[1]} />}</td>
              <td data-label={t('policyDrafts.waiting')}>{r.convertedAt ? t('policyDrafts.waitingSince', { n: r.ageDays, date: formatDate(r.convertedAt) }) : '—'}</td>
              <td data-label={t('policyDrafts.actions')}>
                <div className="actions pdr-actions">
                  {r.status === 'DRAFTED' && r.artifact?.route && <button type="button" className="btn btn-small btn-primary" disabled={!r.canReview} aria-describedby={r.canReview ? undefined : `pdr-why-${r.id}`} onClick={() => navigateTo(r.artifact.route)} data-testid="pdr-open">{t('policyDrafts.reviewIn')}{' '}{r.artifactLabel.toLowerCase()}{' '}{t('policyDrafts.screen')}</button>}
                  {r.status === 'DRAFTED' && r.canReview && dismissing !== r.id && <button type="button" className="btn btn-small" onClick={() => startDismiss(r)} aria-label={t('policyDrafts.dismissClause', { clause: r.clauseRef, policy: r.policyNo })} data-testid="pdr-dismiss"><Truncate text={t('policyDrafts.dismiss')} /></button>}
                </div>
                {r.status === 'DRAFTED' && !r.canReview && <p className="muted small" id={`pdr-why-${r.id}`}>{t('policyDrafts.needPermission', { permission: r.engine?.permission ?? '' })}</p>}
                {dismissing === r.id && (
                  <div role="group" aria-labelledby={`pdr-dismiss-title-${r.id}`} className="pdr-dismiss" data-testid="pdr-dismiss-panel">
                    <p id={`pdr-dismiss-title-${r.id}`}><strong>{t('policyDrafts.dismissTitle', { clause: r.clauseRef })}</strong></p>
                    <label className="field"><span>{t('policyDrafts.reason')}</span><textarea ref={reasonRef} rows="2" maxLength={300} value={reason} aria-invalid={reasonError ? true : undefined} aria-describedby={reasonError ? `pdr-reason-error-${r.id}` : undefined} onChange={(e) => setReason(e.target.value)} data-testid="pdr-reason" /></label>
                    {reasonError && <p className="field-error" id={`pdr-reason-error-${r.id}`} role="alert" data-testid="pdr-reason-error">{reasonError}</p>}
                    <div className="actions"><button type="button" className="btn btn-danger" onClick={() => dismiss(r)} disabled={busy} aria-busy={busy} data-testid="pdr-dismiss-confirm">{busy ? t('policyDrafts.dismissing') : t('policyDrafts.confirmDismiss')}</button><button type="button" className="btn" onClick={() => setDismissing(null)}><Truncate text={t('policyDrafts.keepIt')} /></button></div>
                  </div>
                )}
              </td>
            </tr>))}</tbody></table></div>
      )}
      {pages > 1 && (
        <nav className="actions pdr-pages" aria-label={t('policyDrafts.pages')}>
          <button type="button" className="btn" disabled={f.page <= 1} onClick={() => turn(f.page - 1)} data-testid="pdr-prev"><Truncate text={t('policyDrafts.previous')} /></button>
          <span data-testid="pdr-page">{t('policyDrafts.pageOf', { page: f.page, pages })}</span>
          <button type="button" className="btn" disabled={f.page >= pages} onClick={() => turn(f.page + 1)} data-testid="pdr-next"><Truncate text={t('policyDrafts.next')} /></button>
        </nav>
      )}
    </section>
  );
}
