import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import ApprovalChips, { dueToday, slaKeys } from './ApprovalChips.jsx';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import ApprovalFilters from './ApprovalFilters.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ConfirmDialog } from '../../platform/feedback/Dialogs.jsx';
import { EmptyState, ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime, formatINR } from '../../platform/format.js';
import { useBulkAct, useInbox } from '../../platform/workflow/api.js';
import { useLiveRefresh } from '../../platform/realtime/socket.js';
import { Link, useOneAtATime, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// My Approvals (part 04.03, section 7.1): every task waiting for my decision, from every module, most urgent first, with the time left shown in words and colour.
// Filters with saved variants, free text, sort, pages, counts; approve several documents at once where the policy allows, each checked on its own.
export const SLA = { ON_TRACK: ['approved', 'On track'], DUE_SOON: ['returned', 'Due soon'], OVERDUE: ['rejected', 'Overdue'], ESCALATED: ['rejected', 'Escalated'] };
const PAGE = 25;
const unwrap = async (p) => (await p).data;
const EMPTY = { docType: '', projectId: '', sla: '', q: '', bulk: false, sort: 'urgency' };

function Variants({ filters, apply, scope, chosen, setChosen }) {
  const t = useT('eng');
  const qc = useQueryClient();
  const views = useQuery({ queryKey: ['ui', 'saved-views', 'workflow.inbox', scope], queryFn: () => unwrap(api.get('/ui/saved-views?list=workflow.inbox')), retry: false });
  const save = useMutation({
    mutationFn: (name) => unwrap(api.post('/ui/saved-views', { list: 'workflow.inbox', name, isShared: false, isDefault: false, config: { columns: [], hidden: [], widths: {}, pageSize: 25, q: filters.q, sort: filters.sort, filters: Object.entries(filters).filter(([k, v]) => !['q', 'sort'].includes(k) && v !== '' && v !== false).map(([key, value]) => ({ key, op: 'eq', value: String(value) })) } }, { headers: { 'idempotency-key': globalThis.crypto.randomUUID() } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ui', 'saved-views', 'workflow.inbox'] }),
  });
  const remove = useMutation({ mutationFn: (v) => unwrap(api.delete(`/ui/saved-views/${v.id}`, {}, { version: v.version })), onSuccess: () => qc.invalidateQueries({ queryKey: ['ui', 'saved-views', 'workflow.inbox'] }) });
  const [name, setName] = useState('');
  const list = views.data ?? [];
  const pick = (id) => {
    setChosen(id);
    const v = list.find((x) => String(x.id) === id);
    if (!v) return apply(EMPTY);
    const f = { ...EMPTY, q: v.config.q ?? '', sort: v.config.sort || 'urgency' };
    for (const c of v.config.filters) f[c.key] = c.key === 'bulk' ? c.value === 'true' : c.value;
    apply(f);
  };
  return (
    <div className="wf-inline" role="group" aria-label={t('inbox.savedVariants')}>
      <label className="field"><span>{t('inbox.savedVariant')}</span><select value={chosen} onChange={(e) => pick(e.target.value)}><option value="">{t('inbox.none')}</option>{list.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
      <label className="field"><span>{t('inbox.nameForThisFilter')}</span><input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></label>
      <button type="button" className="btn btn-small" disabled={!name.trim() || save.isPending} onClick={() => save.mutate(name.trim(), { onSuccess: () => setName('') })}><Truncate text={t('inbox.saveVariant')} /></button>
      {[views, save, remove].map((op, index) => op.isError && <p key={index} role="alert">{op.error.message}</p>)}
      {views.isError && <button className="btn" type="button" onClick={() => views.refetch()}><Truncate text={t('inbox.retry')} /></button>}
      {list.some((v) => String(v.id) === chosen) && <button type="button" className="btn btn-small" disabled={remove.isPending} onClick={() => remove.mutate(list.find((x) => String(x.id) === chosen), { onSuccess: () => setChosen('') })}><Truncate text={t('inbox.deleteVariant')} /></button>}
    </div>
  );
}

export default function InboxPage({ session }) {
  const scope = JSON.stringify([session.companyId, session.user, session.roles]);
  return <Inbox key={scope} scope={scope} />;
}

function Inbox({ scope }) {
  const tt = useT('eng');
  usePageTitle(tt('inbox.myApprovals'));
  const saved = window.history.state?.approvalInbox;
  const view = saved?.scope === scope ? saved : {};
  const [filters, setFilters] = useState(view.filters ?? EMPTY);
  const [page, setPage] = useState(view.page ?? 1);
  const [picked, setPicked] = useState([]);
  const [words, setWords] = useState(filters.q);
  useEffect(() => {
    if (words === filters.q) return undefined;
    const timer = setTimeout(() => {
      setFilters(f => ({ ...f, q: words }));
      setPage(1);
      setPicked([]);
    }, 300);
    return () => clearTimeout(timer);
  }, [words, filters.q]);
  const [chosen, setChosen] = useState(view.chosen ?? '');
  useEffect(() => {
    window.history.replaceState({ ...window.history.state, approvalInbox: { scope, filters, page, chosen } }, '');
  }, [scope, filters, page, chosen]);
  const [today, setToday] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [result, setResult] = useState(null);
  const once = useOneAtATime();
  const query = useInbox({ ...filters, projectId: filters.projectId || undefined, bulk: filters.bulk ? 'true' : undefined, limit: PAGE, offset: (page - 1) * PAGE }, scope);
  const bulk = useBulkAct();
  const set = (patch) => {
    if ('sla' in patch) setToday(false);
    if ('q' in patch) setWords(patch.q);
    setFilters((f) => ({ ...f, ...patch })); setPage(1); setPicked([]);
  };
  const data = query.isSuccess ? query.data : undefined;
  // the tasks on screen follow their documents: a decision elsewhere removes or changes a row here
  useLiveRefresh([...new Set((data?.rows ?? []).map((r) => `record:workflow_instance:${r.instanceId}`))], [['workflow']]);
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE)) : 1;
  useEffect(() => {
    if (data && !query.isPlaceholderData && page > pages) { setPage(pages); setPicked([]); }
  }, [data, query.isPlaceholderData, page, pages]);
  const eligible = data?.rows.filter((r) => r.bulkEligible) ?? [];
  const toggle = (id) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  const run = once(async ({ reason }) => {
    const out = await bulk.mutateAsync({ taskIds: picked, action: 'approve', ...(reason ? { comment: reason } : {}) });
    setResult(out);
    setPicked([]);
    setConfirm(false);
  });
  const controls = data && (
    <>
      <form className="srch-form" role="search" aria-label={tt('inbox.filterYourApprovals')} onSubmit={(e) => e.preventDefault()}>
        <label className="field"><span>{tt('inbox.documentType')}</span><select value={filters.docType} onChange={(e) => set({ docType: e.target.value })}><option value="">{tt('inbox.all')}</option>{data.docTypes.map((t) => <option key={t.docType} value={t.docType}>{t.label}</option>)}</select></label>
        <label className="field"><span>{tt('inbox.project')}</span><select value={filters.projectId} onChange={(e) => set({ projectId: e.target.value })}><option value="">{tt('inbox.allProjects')}</option>{data.projects.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></label>
        <label className="field"><span>{tt('inbox.time')}</span><select value={filters.sla} onChange={(e) => set({ sla: e.target.value })}><option value="">{tt('inbox.any')}</option><option value="ON_TRACK">{tt('inbox.onTrack')}</option><option value="DUE_SOON">{tt('inbox.dueSoon2')}</option><option value="OVERDUE">{tt('inbox.overdueOrEscalated')}</option></select></label>
        <label className="field"><span>{tt('inbox.order')}</span><select value={filters.sort} onChange={(e) => set({ sort: e.target.value })}><option value="urgency">{tt('inbox.mostUrgentFirst')}</option><option value="age">{tt('inbox.oldestFirst')}</option><option value="amount">{tt('inbox.largestFirst')}</option></select></label>
        <label className="field"><span>{tt('inbox.words')}</span><input type="search" value={words} onChange={(e) => setWords(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') set({ q: words }); }} /></label>
        <label className="check"><input type="checkbox" checked={filters.bulk} onChange={(e) => set({ bulk: e.target.checked })} />{' '}{tt('inbox.onlyThoseThatCan')}</label>
        {JSON.stringify(filters) !== JSON.stringify(EMPTY) && <button type="button" className="btn" onClick={() => set(EMPTY)}><Truncate text={tt('inbox.clearFilters')} /></button>}
      </form>
      <Variants scope={scope} chosen={chosen} setChosen={setChosen} filters={{ ...filters, q: words }} apply={set} />
    </>
  );
  return (
    <section className="approval-inbox eng-workspace" aria-labelledby="ib-title" data-testid="inbox">
      <PageHeader id="ib-title" title={tt('inbox.myApprovals')} />
      {query.isPending && <Skeleton label={tt('inbox.loadingYourApprovals')} rows={5} />}
      {query.isError && <ErrorState title={tt('inbox.yourApprovalsCouldNot')} error={query.error} onRetry={() => query.refetch()} />}
      {data && (
        <>
          <ApprovalChips data={data} today={today} overdue={filters.sla === 'OVERDUE'}
            onToday={() => { if (filters.sla) set({ sla: '' }); setToday(!today); }}
            onOverdue={() => set({ sla: filters.sla === 'OVERDUE' ? '' : 'OVERDUE' })} />
          <KpiRow aria-label={tt('inbox.counts')} data-testid="ib-counts">
            <KpiTile kind="count" label={tt('inbox.waitingForYou')} value={data.counts.pending} valueTestid="ib-pending" />
            <KpiTile kind="risk" label={tt('inbox.overdue')} value={data.counts.overdue} valueTestid="ib-overdue" />
            <KpiTile kind="time" label={tt('inbox.dueSoon')} value={data.counts.dueSoon} />
            <KpiTile kind="count" label={tt('inbox.canBeApprovedTogether')} value={data.counts.bulkEligible} />
            <KpiTile kind="people" label={tt('inbox.onSomeoneSBehalf')} value={data.counts.delegated} />
          </KpiRow>
          {result && (
            <div className={result.refused ? 'state state-error' : 'notice'} role="status" data-testid="ib-result">
              <p>{tt('inbox.approved', { approved: result.approved ?? '' })}{result.refused ? tt('inbox.notApproved', { count: result.refused }) : ''}.</p>
              <ul className="lp-list">{result.results.filter((r) => !r.ok).map((r) => <li key={r.taskId}><strong>{r.docRef ?? tt('inbox.taskRef', { id: r.taskId })}</strong>: {r.reason}</li>)}</ul>
            </div>
          )}
          <ApprovalFilters label={tt('inbox.filterYourApprovals')} done={tt('inbox.done')}>{controls}</ApprovalFilters>
          <div className="srch-tools">
            <button type="button" className="btn btn-primary" disabled={!picked.length || query.isPlaceholderData || bulk.isPending} onClick={() => setConfirm(true)}>{tt('inbox.approve')}{' '}{picked.length || ''}{' '}{tt('inbox.selected')}</button>
            <button type="button" className="btn" disabled={!eligible.length || query.isPlaceholderData} onClick={() => setPicked(eligible.map((r) => r.taskId))}><Truncate text={tt('inbox.selectEveryOneThat')} /></button>
            {picked.length > 0 && <button type="button" className="btn" onClick={() => setPicked([])}><Truncate text={tt('inbox.clearSelection')} /></button>}
          </div>
          {data.rows.length === 0 ? <EmptyState title={data.counts.pending === 0 ? tt('inbox.nothingIsWaitingFor') : tt('inbox.noApprovalMatches')} message={data.counts.pending === 0 ? tt('inbox.whenADocumentNeeds') : tt('inbox.changeTheFiltersAbove')} action={data.counts.pending === 0 ? { label: tt('inbox.seeSubmitted'), onClick: () => { window.history.pushState(null, '', '/approvals/submissions'); window.dispatchEvent(new PopStateEvent('popstate')); } } : { label: tt('inbox.clearFilters'), onClick: () => set(EMPTY) }} /> : (
            <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('inbox.approvalsWaiting')}>
              <table className="grid">
                <thead><tr><th><span className="sr-only">{tt('inbox.select')}</span></th><th>{tt('inbox.document')}</th><th>{tt('inbox.project')}</th><th className="num">{tt('inbox.amount')}</th><th>{tt('inbox.raisedBy')}</th><th className="num">{tt('inbox.ageH')}</th><th>{tt('inbox.time')}</th><th>{tt('inbox.flags')}</th></tr></thead>
                <tbody>
                  {data.rows.map((r) => (
                    <tr key={r.taskId} className={today && dueToday(r) ? 'eng-today' : undefined} data-testid={`ib-row-${r.taskId}`}>
                      <td data-label={tt('inbox.select')}><label className="inbox-select"><input type="checkbox" disabled={query.isPlaceholderData} aria-label={tt('inbox.selectRecord', { record: r.docRef ?? r.title })} checked={picked.includes(r.taskId)} onChange={() => toggle(r.taskId)} title={r.bulkEligible ? '' : r.bulkReason ?? ''} /></label></td>
                      <th scope="row" data-label={tt('inbox.document')}><Link to={`/approvals/task?id=${r.taskId}`}>{r.docRef ?? r.title}</Link><br /><span className="muted small">{r.docLabel}: {r.title} · {r.step}{r.onBehalfOf ? tt('inbox.forUser', { user: r.onBehalfOf }) : ''}{r.escalation ? " " + tt('inbox.escalatedToYou') : ''}</span></th>
                      <td data-label={tt('inbox.project')}>{r.project ? `${r.project.code}` : ''}</td>
                      <td className="num eng-amount" data-label={tt('inbox.amount')}>{r.amount == null ? '' : formatINR(r.amount)}</td>
                      <td className="eng-requester" data-label={tt('inbox.raisedBy')}>{r.submittedBy}</td><td className="num" data-label={tt('inbox.ageH')}>{r.ageHours}</td>
                      <td data-label={tt('inbox.time')}><StatusBadge status={SLA[r.sla][0]} label={tt(slaKeys[r.sla])} /><br /><span className="muted small">{r.dueAt ? tt('inbox.dueDate', { date: formatDateTime(r.dueAt) }) : ''}</span></td>
                      <td data-label={tt('inbox.flags')}>{r.flags.map((f) => f.label).join(', ') || (r.bulkEligible ? tt('inbox.canBeApprovedTogether2') : '')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="pager"><span>{tt('inbox.approvalSPageOf', { total: data.total ?? '', page: page ?? '' })}{' '}{pages}</span>
            <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}><Truncate text={tt('inbox.previous')} /></button><button type="button" className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}><Truncate text={tt('inbox.next')} /></button></div>
          <p className="muted small"><Link to="/approvals/submissions"><Truncate text={tt('inbox.mySubmissionsWatchList')} /></Link>{' '}{tt('inbox.showsWhatYouRaised')}{' '}<Link to="/field/approvals"><Truncate text={tt('inbox.thePhoneView')} /></Link>{' '}{tt('inbox.isMadeForOne')}</p>
        </>
      )}
      <ConfirmDialog open={confirm} title={tt('inbox.confirm', { count: picked.length })} text={tt('engText.eachDocumentIsCheckedOnIts')} confirmLabel={tt('engConfirmLabel.approve')} commentOptional
        onConfirm={run} onCancel={() => setConfirm(false)} />
    </section>
  );
}
