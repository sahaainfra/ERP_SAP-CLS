import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { XPD_TONE, pv8 } from './api.js';
import { useSearch } from '../site/parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { AsOf, useAct } from '../bd/cls.js';
import { HistoryTable, Region } from '../site/records-parts.jsx';
import { Act, Decide, Related, Said, Why } from './proc-parts.jsx';

// Approved vendor list (part 15.08, FR-02, FR-05, BR-01): the vendors allowed for each category and region with status and validity; a suspension is suggested by a low score or proposed by people and approved by the procurement manager and the direction.
// P434: the tab (the list or the suspensions) and each list's search, sort and page are kept in the address and come back on Back; changing the tab starts the other list afresh. A suspension says
// when it was read, sending it is asked first, withdrawing and cancelling ask the reason on the page and the decision checks the comment of a return or rejection; the entries it covers have the
// category as the row header and the table foot counts them. Who is on the list, and for what, stays the server's.
function Suspension({ t, id }) {
  const q = useQuery({ queryKey: ['proc', 'susp', id], queryFn: () => pv8.susp(id), retry: false }); const hq = useQuery({ queryKey: ['proc', 'susp-history', id, q.data?.status], queryFn: () => pv8.suspHistory(id), enabled: q.isSuccess, retry: false });
  const act = useAct('proc');
  usePageTitle(t('v.suspTitle'));
  if (q.error?.status === 403) return <NoPermission what={t('v.suspTitle')} permission="proc.avl.view" />;
  if (q.isPending) return <Skeleton label={t('v.suspTitle')} rows={3} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const r = q.data; const can = r.can;
  const done = { withdraw: 'x.withdrawn', cancel: 'x.cancelled' };
  const send = async (action, reason) => { const d = await pv8.suspAct(r.id, action, { reason }); act.setNote(t(done[action])); return d ?? true; };
  const submit = () => { if (act.ask(t('v.suspSendAsk', { no: r.docNo, v: r.vendor, n: r.entries.length }))) act.run('submit', () => pv8.suspAct(r.id, 'submit'), t('x.submitted')); };
  return (
    <div data-testid="su-object" data-status={r.status}>
      <PageHeader id="su-h" title={<>{r.docNo} <StatusBadge status={XPD_TONE[r.status]} label={t(`x.s.${r.status}`)} />{r.autoSuggested && <> <StatusBadge status="RETURNED" label={t('v.suggested')} /></>}</>} meta={r.vendor} />
      <Related t={t} links={[{ to: '/proc/avl?tab=susp', text: t('x.back'), testid: 'su-back' }, { to: `/proc/vendor-scorecards?partner=${r.partnerId}`, text: t('v.scoreTitle'), testid: 'su-card' }, { to: `/workflow/instance?id=${r.workflowInstanceId}`, text: t('x.approval'), testid: 'su-approval', show: Boolean(r.workflowInstanceId) }]} />
      <AsOf query={q} t={t} testid="su-asof" />
      <p className="pr-text" data-testid="su-reason">{r.reason}</p>
      <Said t={t} act={act} fieldOf={{ comment: ['su-decide-comment-i', t('p.comment')] }} fallback="su-h" testid="su" />
      <Region label={t('v.entries')} testid="su-entries-region"><table className="data-table" data-testid="su-entries"><caption>{t('v.entries')}</caption><thead><tr><th scope="col">{t('v.category')}</th><th scope="col">{t('v.region')}</th><th scope="col">{t('x.status')}</th></tr></thead>
        <tbody>{r.entries.length === 0 ? <tr><td colSpan={3} className="muted">{t('cls.none')}</td></tr> : r.entries.map((e) => <tr key={e.id} data-testid="su-entry"><th scope="row">{e.category}</th><td>{e.region}</td><td>{e.statusLabel}</td></tr>)}</tbody>
        <tfoot><tr><th scope="row" colSpan={2}>{t('cls.shown')}</th><td data-testid="su-count">{r.entries.length}</td></tr></tfoot></table></Region>
      <div className="pr-actions pr-big pr-form no-print">
        {can.submit && <Act t={t} act={act} k="submit" primary label={t('x.submit')} onClick={submit} testid="su-submit" />}
        {can.withdraw && <Act t={t} act={act} k="withdraw" label={t('x.withdraw')} onClick={() => act.reason('withdraw')} testid="su-withdraw" />}
        {can.cancel && <Act t={t} act={act} k="cancel" label={t('x.cancel')} onClick={() => act.reason('cancel')} testid="su-cancel" />}
      </div>
      <Why t={t} act={act} send={send} testid="su-reason-panel" titles={{ withdraw: t('x.withdraw'), cancel: t('x.cancel') }} />
      {r.taskId && <Decide t={t} act={act} taskId={r.taskId} testid="su-decide" />}
      <HistoryTable t={t} data={hq.data} testid="su-history" />
    </div>
  );
}

const tabOf = () => (new URLSearchParams(window.location.search).get('tab') === 'susp' ? 'susp' : 'list');

export default function AvlPage() {
  const t = useT('proc'); usePageTitle(t('v.avlTitle')); const sp = useSearch(); const sid = Number(sp.get('suspension') ?? sp.get('id')) || null; const session = useSession();
  const [tab, setTabState] = useState(tabOf);
  // a new tab starts its list afresh: the other list's search, sort and page leave the address
  const setTab = (x) => { if (x === tab) return; window.history.replaceState(window.history.state, '', x === 'susp' ? '/proc/avl?tab=susp' : '/proc/avl'); setTabState(x); };
  if (sid) return <section className="hr-cls bd-pages" aria-labelledby="su-h" data-testid="proc-avl"><Suspension key={sid} t={t} id={sid} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="avl-h" data-testid="proc-avl"><PageHeader id="avl-h" title={t('v.avlTitle')} subtitle={t('v.avlIntro')} />
      <div className="pr-actions pr-form no-print" role="group" aria-label={t('v.avlTitle')}><button type="button" className={tab === 'list' ? 'btn btn-primary' : 'btn'} aria-pressed={tab === 'list'} onClick={() => setTab('list')} data-testid="avl-tab-list">{t('v.avlTitle')}</button><button type="button" className={tab === 'susp' ? 'btn btn-primary' : 'btn'} aria-pressed={tab === 'susp'} onClick={() => setTab('susp')} data-testid="avl-tab-susp">{t('v.suspTitle')}</button></div>
      <Related t={t} links={[{ to: '/proc/prequalifications', text: t('v.preqTitle'), testid: 'avl-preq' }, { to: '/proc/vendor-scorecards', text: t('v.scoreTitle'), testid: 'avl-cards' }, { to: '/proc/vendor-ranking', text: t('v.rankTitle'), testid: 'avl-rank' }]} />
      {tab === 'list'
        ? <ListReport key="list" listCode="proc.avl" endpoint="/proc/avl" exportEndpoint="/ui/lists/proc.avl/export" title={t('v.avlTitle')} session={session.data} rowHref={(r) => `/proc/vendor-scorecards?partner=${r.partnerId}`} onOpen={(r) => navigateTo(`/proc/vendor-scorecards?partner=${r.partnerId}`)} cardFields={['vendor', 'category', 'region', 'validUntil']} statusKey="status" empty={{ title: t('v.avlEmptyTitle'), text: t('v.avlEmptyBody') }} address />
        : <ListReport key="susp" listCode="proc.avl_suspensions" endpoint="/proc/avl-suspensions" exportEndpoint="/ui/lists/proc.avl_suspensions/export" title={t('v.suspTitle')} session={session.data} rowHref={(r) => `/proc/avl?suspension=${r.id}`} onOpen={(r) => navigateTo(`/proc/avl?suspension=${r.id}`)} cardFields={['docNo', 'vendor', 'date', 'auto']} statusKey="status" empty={{ title: t('v.suspEmptyTitle'), text: t('v.suspEmptyBody') }} address />}
    </section>
  );
}
