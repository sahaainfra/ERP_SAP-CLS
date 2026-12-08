import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { Region, mineOf } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { COUNT_TONE, cn, download, fmtDate, fmtQty, fmtRs, iv, today } from './api.js';
import { History } from './InvParts.jsx';
import { Act, Decide, Related, Said, Why, useInvAct } from './inv-cls.jsx';
import { checkCountPlan, checkVarianceReasons } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Count Plans (part 16.06, FR-01 to FR-04): the list with the counts that are due, a new plan, and the plan with its start, closing, variance review, the reasons and the adjustment.
// P467: the list keeps its search, sort and page in the address, so Back from a plan shows the same rows; the counts due say when they were read. A new plan is checked first (the store and the day),
// each problem linked to its field. A plan says when it was read, how many lines are counted; the variance reasons are checked before they are saved (3 to 300 each, at least one) and linked to their
// line; raising the adjustment is asked first. Withdrawing and cancelling ask the reason on the page; a return or a rejection says why; every action goes once with a working label. The book, the
// variance, its value and the adjustment stay the server's, and a counter never sees the book.
function NewPlan({ t, onDone }) {
  const sq = useQuery({ queryKey: ['inv', 'stores-pick'], queryFn: iv.stores, retry: false }); const act = useInvAct(); const [f, setF] = useState({ storeId: '', type: 'FULL', abcClass: 'A', scheduledDate: today() }); const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const go = async () => { const found = checkCountPlan(f); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; } const d = await act.run('create', () => cn.create({ storeId: Number(f.storeId), type: f.type, ...(f.type === 'CYCLE' ? { abcClass: f.abcClass } : {}), scheduledDate: f.scheduledDate })); if (d && d.id) onDone(d); };
  return (
    <form className="mdm-panel pr-form" aria-labelledby="plan-new-h" onSubmit={(ev) => { ev.preventDefault(); go(); }} noValidate data-testid="plan-new"><h2 id="plan-new-h">{t('cn.newTitle')}</h2>
      <Said t={t} act={act} fieldOf={{ storeId: ['plan-store-i', t('tr.store')], type: ['plan-type-i', t('cn.type')], abcClass: ['plan-class-i', t('cn.class')], scheduledDate: ['plan-date-i', t('cn.scheduled')] }} fallback="plan-new-h" testid="plan-new" />
      <div className="form-grid">
        <Field label={t('tr.store')} name="storeId" error={act.error}><select id="plan-store-i" required value={f.storeId} onChange={(ev) => set('storeId', ev.target.value)} data-testid="plan-store"><option value="">{t('choose')}</option>{(sq.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></Field>
        <Field label={t('cn.type')} name="type" error={act.error}><select id="plan-type-i" value={f.type} onChange={(ev) => set('type', ev.target.value)} data-testid="plan-type"><option value="FULL">{t('cn.t.FULL')}</option><option value="CYCLE">{t('cn.t.CYCLE')}</option></select></Field>
        {f.type === 'CYCLE' && <Field label={t('cn.class')} name="abcClass" error={act.error}><select id="plan-class-i" value={f.abcClass} onChange={(ev) => set('abcClass', ev.target.value)} data-testid="plan-class">{['A', 'B', 'C'].map((c) => <option key={c} value={c}>{t('cn.classN', { c })}</option>)}</select></Field>}
        <Field label={t('cn.scheduled')} name="scheduledDate" error={act.error}><input id="plan-date-i" type="date" required value={f.scheduledDate} onChange={(ev) => set('scheduledDate', ev.target.value)} data-testid="plan-date" /></Field></div>
      <div className="pr-actions pr-big"><Act t={t} act={act} k="create" primary label={t('cn.create')} onClick={go} testid="plan-create" /></div></form>
  );
}

function Plan({ t, id }) {
  const q = useQuery({ queryKey: ['inv', 'plan', id], queryFn: () => cn.plan(id), retry: false }); const hq = useQuery({ queryKey: ['inv', 'plan-history', id, q.data?.status], queryFn: () => cn.history(id), enabled: q.isSuccess, retry: false });
  const act = useInvAct(); const [reasons, setReasons] = useState({}); usePageTitle(t('cn.title'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('cn.title')} permission="inv.count_plan.view" />;
  if (q.isPending) return <Skeleton label={t('cn.title')} rows={4} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const x = q.data; const can = x.can; const withBook = x.lines.some((l) => l.bookQty !== undefined); const done = { withdraw: t('withdrawn'), cancel: t('cancelled') };
  const varLines = x.lines.filter((l) => l.varianceQty);
  const typed = Object.fromEntries(varLines.map((l) => [l.id, reasons[l.id] ?? l.reason ?? '']));
  const saveReasons = () => { const found = checkVarianceReasons(varLines, typed); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; } const list = varLines.map((l) => ({ lineId: l.id, reason: typed[l.id].trim() })).filter((r) => r.reason); act.run('reasons', () => cn.review(x.id, list), t('cn.reasonsSaved')); };
  const adjust = () => { if (!act.ask(t('cn.adjustAsk', { n: varLines.length }))) return; act.run('adjust', () => cn.adjust(x.id), t('cn.adjusted')); };
  const fieldOf = { comment: ['plan-comment-i', t('comment')], reasons: [varLines[0] ? `plan-reason-${varLines[0].lineNo}-i` : 'plan-h', t('cn.reason')], ...Object.fromEntries(varLines.map((l) => [`r.${l.id}`, [`plan-reason-${l.lineNo}-i`, `${l.item} · ${t('cn.reason')}`]])) };
  return (
    <div data-testid="plan-object" data-status={x.status}>
      <PageHeader id="plan-h" title={<>{x.docNo} <StatusBadge status={COUNT_TONE[x.status]} label={t(`cn.s.${x.status}`)} /></>} meta={<>{x.store} · {t(`cn.t.${x.type}`)}{x.abcClass ? ` · ${t('cn.classN', { c: x.abcClass })}` : ''}</>} />
      <Related t={t} links={[{ to: '/inv/count-plans', text: t('cn.title'), testid: 'plan-list' }, { to: `/inv/count-variance?planId=${x.id}`, text: t('cn.varianceTitle'), testid: 'plan-variance', show: withBook && ['REVIEW', 'ADJUSTED', 'CLOSED'].includes(x.status) }, { to: `/workflow/instance?id=${x.workflowInstanceId}`, text: t('approval'), testid: 'plan-approval', show: Boolean(x.workflowInstanceId) }]} />
      <AsOf query={q} t={t} testid="plan-asof" />
      <Said t={t} act={act} fieldOf={fieldOf} fallback="plan-h" testid="plan" />
      <dl className="kv"><div><dt>{t('cn.scheduled')}</dt><dd>{fmtDate(x.scheduledDate)}</dd></div><div><dt>{t('cn.freeze')}</dt><dd>{x.freeze ? t('cn.yes') : t('cn.no')}</dd></div><div><dt>{t('cn.tolerance')}</dt><dd>{x.tolerancePct}%</dd></div><div><dt>{t('cn.progress')}</dt><dd data-testid="plan-progress">{t('cn.countedOf', { n: x.countedLines, of: x.lineCount })} · {t('cn.recountLines', { n: x.recountLines })}</dd></div><div><dt>{t('g.requestedBy')}</dt><dd>{x.requestedBy}</dd></div>{x.adjustment && <div><dt>{t('cn.adjustment')}</dt><dd data-testid="plan-adjustment"><Link to={`/inv/adjustments?id=${x.adjustment.id}`} className="st-tab">{x.adjustment.doc_no}</Link> · {x.adjustment.status}</dd></div>}</dl>
      {x.status === 'COUNTING' && x.freeze && <p className="mdm-banner" role="status" data-testid="plan-frozen">{t('cn.frozenNote')}</p>}
      {x.lines.length > 0 && <Region label={t('r.lines')} testid="plan-lines-region"><table className="data-table" data-testid="plan-lines"><caption>{t('r.lines')} <span className="muted">({x.lines.length})</span></caption><thead><tr><th scope="col">{t('item')}</th><th scope="col">{t('cn.bin')}</th><th scope="col">{t('cn.class')}</th>{withBook && <th scope="col" className="num">{t('cn.book')}</th>}<th scope="col" className="num">{t('cn.counted')}</th><th scope="col" className="num">{t('cn.recount')}</th>{withBook && <><th scope="col" className="num">{t('cn.variance')}</th><th scope="col" className="num">{t('r.valueRs')}</th><th scope="col">{t('cn.reason')}</th></>}</tr></thead>
        <tbody>{x.lines.map((l) => <tr key={l.id} data-testid={`plan-line-${l.lineNo}`} className={l.needsRecount ? 'is-warn' : ''}><th scope="row" data-label={t('item')}>{l.item}{l.batchNo ? ` · ${l.batchNo}` : ''}</th><td data-label={t('cn.bin')}>{l.bin}</td><td data-label={t('cn.class')}>{l.abcClass}</td>{withBook && <td className="num" data-label={t('cn.book')}>{fmtQty(l.bookQty)}</td>}<td className="num" data-label={t('cn.counted')}>{l.countedQty == null ? '—' : fmtQty(l.countedQty)}</td><td className="num" data-label={t('cn.recount')}>{l.recountQty == null ? (l.needsRecount ? t('cn.needed') : '—') : fmtQty(l.recountQty)}</td>
          {withBook && <><td className="num" data-label={t('cn.variance')} data-testid={`plan-var-${l.lineNo}`}>{l.varianceQty == null ? '—' : fmtQty(l.varianceQty)}</td><td className="num" data-label={t('r.valueRs')}>{l.varianceValue == null ? '—' : fmtRs(l.varianceValue)}</td>
            <td data-label={t('cn.reason')}>{can.review && l.varianceQty ? <input id={`plan-reason-${l.lineNo}-i`} value={typed[l.id]} onChange={(ev) => setReasons({ ...reasons, [l.id]: ev.target.value })} maxLength={300} aria-label={`${l.item} · ${t('cn.reason')}`} aria-invalid={Boolean(act.error?.fields?.[`r.${l.id}`])} className="pr-cell" data-testid={`plan-reason-${l.lineNo}`} /> : (l.reason ?? '')}</td></>}</tr>)}</tbody>
        {withBook && varLines.length > 1 && <tfoot><tr data-testid="plan-var-total"><th scope="row" colSpan={6}>{t('total')}</th><td className="num">{fmtQty(varLines.reduce((s, l) => s + Number(l.varianceQty || 0), 0))}</td><td className="num">{varLines.some((l) => l.varianceValue == null) ? '—' : fmtRs(varLines.reduce((s, l) => s + Number(l.varianceValue || 0), 0))}</td><td /></tr></tfoot>}</table></Region>}
      <Why t={t} act={act} titles={{ withdraw: t('withdraw'), cancel: t('cancel') }} send={(action, reason) => cn.act(x.id, action, { reason }).then((r) => { act.setNote(done[action]); return r; })} testid="plan-why" />
      <div className="pr-actions pr-big pr-form no-print" data-testid="plan-actions">
        {can.submit && <Act t={t} act={act} k="submit" primary label={t('sendForApproval')} onClick={() => act.run('submit', () => cn.act(x.id, 'submit'), t('submitted'))} testid="plan-submit" />}
        {can.start && <Act t={t} act={act} k="start" primary label={t('cn.start')} onClick={() => act.run('start', () => cn.act(x.id, 'start'), t('cn.started'))} testid="plan-start" />}
        {can.count && <Link to={`/inv/blind-count?id=${x.id}`} className="btn btn-primary" data-testid="plan-count">{t('cn.countNow')}</Link>}
        {can.close && <Act t={t} act={act} k="close" label={t('cn.close')} onClick={() => act.run('close', () => cn.act(x.id, 'close'), t('cn.closed'))} testid="plan-close" />}
        {can.review && varLines.length > 0 && <Act t={t} act={act} k="reasons" label={t('cn.saveReasons')} onClick={saveReasons} testid="plan-save-reasons" />}
        {can.adjust && <Act t={t} act={act} k="adjust" primary label={t('cn.raiseAdjustment')} onClick={adjust} testid="plan-adjust" />}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('withdraw')} data-testid="plan-withdraw">{t('withdraw')}</button>}{can.cancel && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('cancel')} data-testid="plan-cancel">{t('cancel')}</button>}
        {can.print && <Act t={t} act={act} k="print" label={t('g.print')} onClick={() => act.run('print', () => download(`/count-plans/${x.id}/print`, `${x.docNo.replaceAll('/', '-')}.pdf`), t('cls.fileReady'))} testid="plan-print" />}</div>
      {x.taskId && <Decide t={t} act={act} taskId={x.taskId} testid="plan" />}
      <History t={t} data={hq.data} testId="plan-history" />
    </div>
  );
}

export default function CountPlansPage() {
  const t = useT('inv'); usePageTitle(t('cn.title')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const perms = session.data?.permissions ?? []; const [adding, setAdding] = useState(false);
  const dq = useQuery({ queryKey: ['inv', 'counts-due'], queryFn: cn.due, retry: false, enabled: !id });
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="plan-h" data-testid="count-plans"><Plan key={id} t={t} id={id} /></section>;
  const due = dq.data ?? [];
  return (
    <section className="hr-cls bd-pages" aria-labelledby="cp-h" data-testid="count-plans"><PageHeader id="cp-h" title={t('cn.title')} subtitle={t('cn.intro')} />
      <Related t={t} links={[{ to: '/inv/blind-count', text: t('cn.blindTitle'), testid: 'cp-blind', show: perms.includes('inv.count_plan.count') }, { to: '/inv/count-variance', text: t('cn.varianceTitle'), testid: 'cp-variance' }]} />
      {perms.includes('inv.count_plan.create') && <div className="pr-actions pr-big no-print"><button type="button" className="btn btn-primary" aria-expanded={adding} aria-controls="plan-new-h" onClick={() => setAdding(!adding)} data-testid="plan-add">{t('cn.newTitle')}</button></div>}
      {adding && <NewPlan t={t} onDone={(d) => navigateTo(`/inv/count-plans?id=${d.id}`)} />}
      <AsOf query={dq} t={t} testid="counts-due-asof" />
      {due.length > 0 && <Region label={t('cn.dueTitle')} testid="counts-due-region"><table className="data-table" data-testid="counts-due"><caption>{t('cn.dueTitle')} <span className="muted">({due.length})</span></caption><thead><tr><th scope="col">{t('tr.store')}</th><th scope="col">{t('cn.class')}</th><th scope="col">{t('cn.lastCounted')}</th><th scope="col">{t('cn.dueOn')}</th><th scope="col" className="num">{t('cn.overdueDays')}</th></tr></thead>
        <tbody>{due.map((d) => <tr key={`${d.storeId}-${d.class}`} className={d.overdueDays > 0 ? 'is-warn' : ''} data-testid={`due-${d.store}-${d.class}`}><th scope="row" data-label={t('tr.store')}>{d.store}</th><td data-label={t('cn.class')}>{d.class === 'FULL' ? t('cn.t.FULL') : t('cn.classN', { c: d.class })}</td><td data-label={t('cn.lastCounted')}>{d.lastCounted ? fmtDate(d.lastCounted) : t('cn.never')}</td><td data-label={t('cn.dueOn')}>{fmtDate(d.dueOn)}</td><td className="num" data-label={t('cn.overdueDays')}>{d.overdueDays ?? 0}</td></tr>)}</tbody></table></Region>}
      <ListReport listCode="inv.count_plans" endpoint="/inv/count-plans" exportEndpoint="/ui/lists/inv.count_plans/export" title={t('cn.title')} session={session.data} rowHref={(r) => `/inv/count-plans?id=${r.id}`} onOpen={(r) => navigateTo(`/inv/count-plans?id=${r.id}`)} cardFields={['docNo', 'store', 'type', 'status']} statusKey="status" dateKey="date" empty={{ title: t('cn.emptyTitle'), text: t('cn.emptyBody') }} address /></section>
  );
}
