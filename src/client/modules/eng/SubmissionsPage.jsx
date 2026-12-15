import { useEngLabels } from './useEngLabels.js';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import { useEffect, useState } from 'react';
import ApprovalFilters from './ApprovalFilters.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime, formatINR } from '../../platform/format.js';
import { useInstanceAction, useSubmissions } from '../../platform/workflow/api.js';
import { Link, useOneAtATime, usePageTitle } from '../core/pages/ui.jsx';
import { INST_STATUS } from './common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// My Submissions & Watch List (part 04.03, section 7.4, FR-07): the documents I raised and the ones I follow, with where each stands and who it waits for.
const PAGE = 25;
export default function SubmissionsPage({ session }) {
  const scope = JSON.stringify([session.companyId, session.user, session.roles]);
  return <Submissions key={scope} scope={scope} />;
}

function Submissions({ scope }) {
  const t = useT('eng');
  const instStatusLabels = useEngLabels(INST_STATUS);
  usePageTitle(t('submissions.mySubmissionsWatchList'));
  const saved = window.history.state?.submissions;
  const [view, setView] = useState(() => saved?.scope === scope ? saved : { kind: 'submitted', status: '', q: '', page: 1 });
  const { kind, status, q, page } = view;
  useEffect(() => {
    window.history.replaceState({ ...window.history.state, submissions: { ...view, scope } }, '');
  }, [view, scope]);
  const list = useSubmissions({ kind, status, q, limit: PAGE, offset: (page - 1) * PAGE }, scope);
  const action = useInstanceAction();
  const once = useOneAtATime();
  const unwatch = once(async (id) => {
    try { await action.mutateAsync({ id, action: 'unwatch' }); }
    catch { /* The mutation exposes the error and the row remains available for retry. */ }
  });
  const data = list.isSuccess && list.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE)) : 1;
  useEffect(() => {
    if (data && page > pages) setView((v) => ({ ...v, page: pages }));
  }, [data, page, pages]);
  const filter = (patch) => { action.reset(); setView((v) => ({ ...v, ...patch, page: 1 })); };
  const filtered = Boolean(q || status);
  const emptyTitle = filtered ? t('submissions.noMatches') : kind === 'submitted' ? t('submissions.youHaveNotSubmitted') : t('submissions.youFollowNoDocument');
  const tab = (k, label) => <button type="button" role="tab" id={'sb-' + k} aria-controls="sb-panel" tabIndex={kind === k ? 0 : -1}
    aria-selected={kind === k} className={kind === k ? 'op-tab is-active' : 'op-tab'} onClick={() => filter({ kind: k })}
    onKeyDown={(e) => {
      const other = k === 'submitted' ? 'watching' : 'submitted';
      const next = { ArrowRight: other, ArrowLeft: other, Home: 'submitted', End: 'watching' }[e.key];
      if (next) { e.preventDefault(); filter({ kind: next }); document.getElementById('sb-' + next).focus(); }
    }}><Truncate text={label} /></button>;
  return (
    <section className="submissions eng-workspace" aria-labelledby="sb-title" data-testid="submissions">
      <PageHeader id="sb-title" title={t('submissions.mySubmissionsWatchList')} subtitle={t('submissions.theDocumentsYouSent')} />
      <div role="tablist" aria-label={t('submissions.whichDocuments')} className="op-tabs">{tab('submitted', t('submissions.submitted'))}{tab('watching', t('submissions.watching'))}</div>
      <div role="tabpanel" id="sb-panel" aria-labelledby={'sb-' + kind}>
        <ApprovalFilters label={t('submissions.filterTheDocuments')} done={t('inbox.done')}>
          <form className="srch-form" role="search" aria-label={t('submissions.filterTheDocuments')} onSubmit={(e) => e.preventDefault()}>
            <label className="field"><span>{t('submissions.status')}</span><select value={status} onChange={(e) => { filter({ status: e.target.value }); }}><option value="">{t('submissions.anyStatus')}</option>{Object.entries(instStatusLabels).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
            <label className="field"><span>{t('submissions.words')}</span><input type="search" value={q} onChange={(e) => { filter({ q: e.target.value }); }} /></label>
          </form>
        </ApprovalFilters>
        {action.isError && <p role="alert" className="state state-error">{action.error.message}</p>}
        {list.isPending && <Skeleton label={t('submissions.loadingTheDocuments')} rows={3} />}
        {list.isError && <ErrorState title={t('submissions.theDocumentsCouldNot')} error={list.error} onRetry={() => list.refetch()} />}
        {data && (data.rows.length === 0 ? <EmptyState title={emptyTitle}
          message={filtered ? undefined : kind === 'submitted' ? t('submissions.documentsYouSendFor') : t('submissions.followADocumentFrom')}
          action={filtered ? { label: t('inbox.clearFilters'), onClick: () => filter({ q: '', status: '' }) } : undefined} /> : (
          <div className="table-wrap" tabIndex={0} role="region" aria-label={t('submissions.documents')}>
            <table className="grid">
              <thead><tr><th>{t('submissions.document')}</th><th className="num">{t('submissions.amount')}</th><th>{t('submissions.status')}</th><th>{t('submissions.waitingFor')}</th><th>{t('submissions.sent')}</th><th><span className="sr-only">{t('submissions.actions')}</span></th></tr></thead>
              <tbody>{data.rows.map((r) => (
                <tr key={r.instanceId} data-testid={`sb-row-${r.instanceId}`}>
                  <th scope="row" data-label={t('submissions.document')}><Link to={`/workflow/instance?id=${r.instanceId}`}>{r.docRef ?? r.title}</Link><br /><span className="muted small">{r.docLabel}: {r.title}{r.cycle > 1 ? ` · round ${r.cycle}` : ''}</span></th>
                  <td className="num" data-label={t('submissions.amount')}>{r.amount == null ? '' : formatINR(r.amount)}</td>
                  <td data-label={t('submissions.status')}><StatusBadge status={instStatusLabels[r.status][0]} label={instStatusLabels[r.status][1]} /></td>
                  <td data-label={t('submissions.waitingFor')}>{r.status === 'RUNNING' ? (r.waitingFor.join(', ') || t('submissions.noOne')) : r.status === 'RETURNED' ? t('submissions.youItWasReturned') : ''}{r.needsAdmin ? " " + t('submissions.anAdministratorMustAssign') : ''}</td>
                  <td data-label={t('submissions.sent')}>{formatDateTime(r.submittedAt)}</td>
                  <td>{kind === 'watching' && r.submittedBy !== undefined && <button type="button" className="btn btn-small" disabled={action.isPending} aria-busy={action.isPending && action.variables?.id === r.instanceId} onClick={() => unwatch(r.instanceId)}>{t('submissions.stopFollowing')}<span className="sr-only"> {r.docRef}</span></button>}</td>
                </tr>))}</tbody>
            </table>
          </div>
        ))}
        {data && <div className="pager"><span>{data?.total ?? 0}{' '}{t('submissions.documentSPageOf', { page: page ?? '' })}{' '}{pages}</span>
          <button type="button" className="btn" disabled={page <= 1} onClick={() => setView({ ...view, page: page - 1 })}><Truncate text={t('submissions.previous')} /></button><button type="button" className="btn" disabled={page >= pages} onClick={() => setView({ ...view, page: page + 1 })}><Truncate text={t('submissions.next')} /></button></div>}
      </div>
    </section>
  );
}
