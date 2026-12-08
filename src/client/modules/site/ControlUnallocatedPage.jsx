import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { ALLOC_TONE, PRIORITY_TONE, fmtDate, fmtRs, st } from './api.js';
import { checkAlloc, checkDecision } from './checks.js';
import { useSearch } from './parts.jsx';
import { AsOf, ReasonPanel, useAct } from '../bd/cls.js';
import { HistoryTable, Summary, mineOf } from './records-parts.jsx';
import './site-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Unallocated Costs (part 14.07, FR-06, section 9): the costs that came without a WBS node or a cost code, oldest first. The quantity surveyor or project controls propose where a cost belongs and the project manager approves;
// the ledger row of the budget part is never changed, the approved allocation is what the control figures apply.
// P409: a proposal checked before it is sent (the WBS node or the cost code the cost came without) in a summary linked to the field, what was chosen kept when the server refuses; sending and approving
// asked first, withdrawing says why in a panel, each with a working label; "Read on … at …" and the history in India time with row headers; the list's search, sort and page in the address.
// Who may propose and approve stays the server's.
function Alloc({ t, id }) {
  const q = useQuery({ queryKey: ['site', 'alloc', id], queryFn: () => st.alloc(id), retry: false });
  const oq = useQuery({ queryKey: ['site', 'alloc-options', q.data?.projectId], queryFn: () => st.allocOptions(q.data.projectId), enabled: Boolean(q.data?.can?.submit), retry: false });
  const hq = useQuery({ queryKey: ['site', 'alloc-history', id], queryFn: () => st.allocHistory(id), enabled: q.isSuccess, retry: false });
  const act = useAct('site'); const decideAct = useAct('site'); const { busy, error, note } = act;
  const [f, setF] = useState(null); const [comment, setComment] = useState('');
  usePageTitle(q.data ? `${q.data.docRef ?? q.data.sourceId} · ${t('cnd.una.title')}` : t('cnd.una.title'));
  if (q.error?.status === 403) return <NoPermission what={t('cnd.una.title')} permission="site.control.view" />;
  if (q.isPending) return <Skeleton label={t('cnd.una.title')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const a = q.data; const can = a.can; const form = f ?? { wbsId: a.allocWbsId ?? '', costCodeId: a.allocCostCodeId ?? '', note: a.note ?? '' }; const name = a.docRef ?? `${a.sourceType} ${a.sourceId}`;
  const needWbs = ['NO_WBS', 'NO_WBS_NO_COST_CODE'].includes(a.reason); const needCode = ['NO_COST_CODE', 'NO_WBS_NO_COST_CODE'].includes(a.reason);
  const decide = async (action) => {
    if (Object.keys(checkDecision(action, comment)).length) { decideAct.setError({ form: t('cls.fixFirst'), fields: { comment: t('dpr.sayWhy') } }); return; }
    if (action === 'approve' && !decideAct.ask(t('una.approveAsk', { n: name, a: fmtRs(a.amount) }))) return;
    if (await decideAct.run(action, () => st.decide(a.taskId, action, comment.trim() || null), t(`dpr.done.${action}`))) setComment('');
  };
  const submit = async (e) => {
    e.preventDefault();
    const found = checkAlloc(form, a.reason); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (!act.ask(t('una.sendAsk', { n: name, a: fmtRs(a.amount) }))) return;
    if (await act.run('submit', () => st.allocSubmit(a.id, { wbsId: form.wbsId ? Number(form.wbsId) : null, costCodeId: form.costCodeId ? Number(form.costCodeId) : null, note: form.note.trim() || null, rowVersion: a.rowVersion }), t('act.sent'))) setF(null);
  };
  const askSend = async (reason) => Boolean(await act.run('withdraw', () => st.allocWithdraw(a.id, reason), t('act.withdrawn'), act.setAskError));
  const fieldOf = { wbsId: ['alloc-wbs', t('cnd.ctl.wbs')], costCodeId: ['alloc-code', t('cnd.una.costCode')], note: ['alloc-note-input', t('wa.note')] };
  return (
    <div data-testid="alloc-object" data-status={a.status}>
      <PageHeader id="una-h" title={<>{a.projectCode} · {name} <StatusBadge status={ALLOC_TONE[a.status]} label={t(`cnd.una.s.${a.status}`)} /> <StatusBadge status={PRIORITY_TONE[a.priority]} label={t(`cnd.una.p.${a.priority}`)} /></>} meta={<Link className="st-tab" to="/site/control-unallocated">{t('cnd.una.back')}</Link>} />
      <AsOf query={q} t={t} testid="alloc-asof" />
      <dl className="kv" data-testid="alloc-figures"><div><dt>{t('cnd.ctl.amount')}</dt><dd data-testid="alloc-amount">{fmtRs(a.amount)}</dd></div><div><dt>{t('cnd.una.source')}</dt><dd>{a.sourceType} {a.sourceId}</dd></div><div><dt>{t('cnd.una.vendor')}</dt><dd>{a.vendor ?? '—'}</dd></div><div><dt>{t('cnd.ctl.date')}</dt><dd>{fmtDate(a.date)} ({t('cnd.una.age', { n: a.ageDays })})</dd></div><div><dt>{t('cnd.una.why')}</dt><dd>{t(`cnd.una.r.${a.reason}`)}</dd></div>{a.allocatedTo && <div><dt>{t('cnd.una.allocTo')}</dt><dd data-testid="alloc-to">{[a.allocatedTo.wbs, a.allocatedTo.costCode].filter(Boolean).join(' · ')}</dd></div>}{a.approvedBy && <div><dt>{t('wa.approvedBy')}</dt><dd>{a.approvedBy}</dd></div>}</dl>
      {a.note && <p className="st-pre">{a.note}</p>}
      <Summary t={t} error={error} fieldOf={fieldOf} fallback="alloc-actions" testid="alloc-error" />
      {note && <p className="mdm-banner" role="status" data-testid="alloc-note">{note}</p>}
      {can.submit && (
        <form className="mdm-panel no-print st-params" onSubmit={submit} data-testid="alloc-form" aria-labelledby="alloc-form-h" noValidate><h2 id="alloc-form-h">{t('cnd.una.propose')}</h2><p className="muted">{t('cnd.una.proposeHelp')}</p>
          <div className="form-grid">
            {(needWbs || a.reason === 'NO_COST_CODE') && <Field label={t('cnd.ctl.wbs')} name="wbsId" error={error}><select id="alloc-wbs" value={form.wbsId} disabled={!needWbs} onChange={(e) => setF({ ...form, wbsId: e.target.value })} data-testid="alloc-wbs"><option value="">{t('cnd.una.choose')}</option>{(oq.data?.wbs ?? []).map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}</select></Field>}
            {(needCode || a.reason === 'NO_WBS') && <Field label={t('cnd.una.costCode')} name="costCodeId" error={error}><select id="alloc-code" value={form.costCodeId} disabled={!needCode} onChange={(e) => setF({ ...form, costCodeId: e.target.value })} data-testid="alloc-code"><option value="">{t('cnd.una.choose')}</option>{(oq.data?.costCodes ?? []).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></Field>}
            <Field label={t('wa.note')} name="note" error={error}><input id="alloc-note-input" value={form.note} maxLength={500} onChange={(e) => setF({ ...form, note: e.target.value })} data-testid="alloc-note-input" /></Field>
          </div>
          <div className="actions-row st-row-actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} data-testid="alloc-submit">{busy === 'submit' ? t('cls.working') : t('act.submit')}</button></div>
        </form>
      )}
      <div className="actions-row no-print st-row-actions" id="alloc-actions" tabIndex={-1}>
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('withdraw')} data-testid="alloc-withdraw">{t('act.withdraw')}</button>}
        {a.workflowInstanceId && <Link className="st-tab" to={`/workflow/instance?id=${a.workflowInstanceId}`}>{t('act.approval')}</Link>}<Link className="st-tab" to={`/site/control?projectId=${a.projectId}`} data-testid="alloc-to-control">{t('cnd.ctl.title')}</Link>
      </div>
      {act.asking === 'withdraw' && <ReasonPanel title={`${t('act.withdraw')}: ${name}`} label={t('f.reason')} short={t('check.reason5')} go={t('act.withdraw')} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form} onSend={askSend} onClose={act.stop} testid="alloc-reason-panel" />}
      {a.taskId && (
        <section className="mdm-panel no-print st-params" aria-labelledby="alloc-decide-h" data-testid="alloc-decide"><h2 id="alloc-decide-h">{t('dpr.decide')}</h2>
          <Summary t={t} error={decideAct.error} fieldOf={{ comment: ['alloc-comment', t('mb.comment')] }} fallback="alloc-comment" testid="alloc-decide-error" />
          {decideAct.note && <p className="mdm-banner" role="status" data-testid="alloc-decide-note">{decideAct.note}</p>}
          <Field label={t('mb.comment')} name="comment" error={decideAct.error}><input id="alloc-comment" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} data-testid="alloc-comment" /></Field>
          <div className="actions-row st-big">
            {['approve', 'return', 'reject'].map((k) => <button key={k} type="button" className={`btn${k === 'approve' ? ' btn-primary' : ''}`} disabled={Boolean(decideAct.busy)} aria-busy={decideAct.busy === k} onClick={() => decide(k)} data-testid={`alloc-${k}`}>{decideAct.busy === k ? t('cls.working') : t(`mb.${k}`)}</button>)}
          </div>
        </section>
      )}
      <HistoryTable t={t} data={hq.data} testid="alloc-history" />
    </div>
  );
}

export default function ControlUnallocatedPage() {
  const t = useT('site'); usePageTitle(t('cnd.una.title')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession();
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="una-h" data-testid="site-control-unallocated"><Alloc key={id} t={t} id={id} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="una-h" data-testid="site-control-unallocated">
      <PageHeader id="una-h" title={t('cnd.una.title')} subtitle={t('cnd.una.intro')} />
      <nav className="no-print st-row-actions st-tabs" aria-label={t('per.related')}><Link className="st-tab" to="/site/control">{t('cnd.ctl.title')}</Link> <Link className="st-tab" to="/site/control-variance">{t('cnd.cvr.title')}</Link></nav>
      <ListReport listCode="site.control_unallocated" endpoint="/site/control/unallocated" exportEndpoint="/ui/lists/site.control_unallocated/export" title={t('cnd.una.title')} session={session.data} address rowHref={(r) => `/site/control-unallocated?id=${r.id}`} onOpen={(r) => navigateTo(`/site/control-unallocated?id=${r.id}`)}
        cardFields={['project', 'doc', 'amount', 'ageDays', 'reason']} statusKey="status" empty={{ title: t('cnd.una.emptyTitle'), text: t('cnd.una.emptyBody') }} />
    </section>
  );
}
