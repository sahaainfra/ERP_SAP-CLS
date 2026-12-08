import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { DiscussionTab } from '../../platform/collab/CollabTabs.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { PRD_TONE, fetchSiteFile, fmtDate, fmtPct, fmtRatio, fmtRs, st, today } from './api.js';
import { checkDecision, checkPeriod } from './checks.js';
import { useProjects } from './progress-parts.jsx';
import { useSearch } from './parts.jsx';
import { AsOf, ReasonPanel, useAct, whenIST } from '../bd/cls.js';
import { HistoryTable, Region, Summary, mineOf } from './records-parts.jsx';
import './site-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Progress Period Close (part 14.05, FR-02, BR-02): a weekly or monthly period with its manual adjustments (a quantity added or taken off an activity, with a reason) and the actual cost; the server works out the
// snapshot when it is sent, the project manager closes it, and a closed period never changes (a correction is an amendment of the latest one).
// P401: a period checked before it is saved (the end within the week or month, the cost, each adjustment's activity once, its quantity and reason) in a summary linked to the field, what was typed kept
// when the server refuses; sending, deleting and closing asked first, withdrawing, cancelling and amending say why in a panel, each with a working label; the print's failure said; "Read on … at …",
// the snapshot and history in India time with row headers; the list's search, sort and page in the address. Who may act stays the server's.
const blankAdj = () => ({ activityCode: '', qty: '', reason: '' });

function PeriodForm({ t, editing, onSaved, onCancel }) {
  const pq = useProjects(); const act = useAct('site'); const { busy, error } = act;
  const [f, setF] = useState(editing ? { projectId: editing.projectId, periodType: editing.periodType, periodEnd: editing.periodEnd, actualCost: editing.actualCost ?? '', adjustments: editing.adjustments.map((a) => ({ ...a, qty: String(a.qty) })) } : null);
  const projects = (pq.data ?? []).filter((p) => p.canCreate || editing);
  const projectId = f?.projectId ?? (projects.length === 1 ? projects[0].id : null);
  const oq = useQuery({ queryKey: ['site', 'period-options', projectId], queryFn: () => st.periodOptions(projectId), enabled: Boolean(projectId), retry: false });
  if (pq.isPending) return <Skeleton label={t('cnd.per.new')} rows={4} />;
  if (pq.isError) return <ErrorState error={pq.error} onRetry={pq.refetch} />;
  const form = f ?? { projectId, periodType: 'MONTH', periodEnd: today(), actualCost: '', adjustments: [] }; const set = (k, v) => setF({ ...form, projectId, [k]: v }); const o = oq.data;
  const setAdj = (i, k, v) => set('adjustments', form.adjustments.map((a, j) => (j === i ? { ...a, [k]: v } : a)));
  const start = editing ? editing.periodStart : (o?.nextStart ?? null); const costShown = o?.canSeeCost !== false;
  const kept = () => form.adjustments.filter((a) => a.activityCode || a.qty || a.reason);
  const body = () => ({ periodType: form.periodType, periodEnd: form.periodEnd, ...(costShown ? { actualCost: form.actualCost === '' ? null : Number(form.actualCost) } : {}), adjustments: kept().map((a) => ({ activityCode: a.activityCode, qty: Number(a.qty), reason: a.reason.trim() })) });
  const save = async (andSend) => {
    if (!projectId) { act.setError(mineOf(t, { projectId: 'project' })); return; }
    const found = checkPeriod({ ...form, adjustments: kept() }, { start, today: today(), cost: costShown }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (andSend && !act.ask(t('per.sendAsk'))) return;
    const d = await act.run(andSend ? 'send' : 'save', async () => { let x = editing ? await st.updatePeriod(editing.id, { ...body(), rowVersion: editing.rowVersion }) : await st.createPeriod({ projectId, ...body() }); if (andSend) x = await st.periodAct(x.id, 'submit'); return x; }, null);
    if (d) onSaved(d);
  };
  const errAt = (k) => error?.fields?.[k];
  const cellError = (k) => errAt(k) && <span className="field-error" id={`${k}-err`}>{errAt(k)}</span>;
  const fieldOf = { projectId: ['per-project', t('cnd.prg.project')], periodType: ['per-type', t('cnd.per.type')], periodEnd: ['per-end', t('cnd.per.end')], actualCost: ['per-cost', t('cnd.per.cost')] };
  form.adjustments.forEach((_, i) => { fieldOf[`adjustments.${i}.activityCode`] = [`per-adj-code-${i}`, `${t('cnd.prg.activity')} ${i + 1}`]; fieldOf[`adjustments.${i}.qty`] = [`per-adj-qty-${i}`, `${t('cnd.per.adjQty')} ${i + 1}`]; fieldOf[`adjustments.${i}.reason`] = [`per-adj-reason-${i}`, `${t('cnd.per.reason')} ${i + 1}`]; });
  return (
    <form className="mdm-panel st-params" onSubmit={(e) => { e.preventDefault(); save(false); }} aria-labelledby="per-form-h" noValidate data-testid="per-form">
      <h2 id="per-form-h">{editing ? t('cnd.per.edit') : t('cnd.per.new')}</h2>
      <Summary t={t} error={error} fieldOf={fieldOf} fallback="per-save" testid="per-error" />
      <div className="form-grid">
        <Field label={t('cnd.prg.project')} name="projectId" error={error}><select id="per-project" value={projectId ?? ''} disabled={Boolean(editing)} onChange={(e) => setF({ ...form, projectId: e.target.value ? Number(e.target.value) : null, adjustments: [] })} data-testid="per-project"><option value="">{t('cnd.prg.chooseProject')}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
        <Field label={t('cnd.per.type')} name="periodType" error={error}><select id="per-type" value={form.periodType} onChange={(e) => set('periodType', e.target.value)} data-testid="per-type"><option value="WEEK">{t('cnd.per.t.WEEK')}</option><option value="MONTH">{t('cnd.per.t.MONTH')}</option></select></Field>
        <Field label={t('cnd.per.start')} name="periodStart"><input id="per-start" value={start ?? ''} readOnly data-testid="per-start" /></Field>
        <Field label={t('cnd.per.end')} name="periodEnd" error={error} hint={t('per.endHint')}><input id="per-end" type="date" value={form.periodEnd} min={start ?? undefined} max={today()} onChange={(e) => set('periodEnd', e.target.value)} data-testid="per-end" /></Field>
        {costShown && <Field label={t('cnd.per.cost')} name="actualCost" error={error} hint={t('cnd.per.costHint')}><input id="per-cost" type="number" min="0" step="0.01" inputMode="decimal" value={form.actualCost} onChange={(e) => set('actualCost', e.target.value)} data-testid="per-cost" /></Field>}
      </div>
      <fieldset><legend>{t('cnd.per.adjustments')}</legend><p className="muted">{t('cnd.per.adjHelp')}</p>
        {form.adjustments.length > 0 && <Region label={t('cnd.per.adjustments')}><table className="data-table" data-testid="per-adj-table"><caption className="sr-only">{t('cnd.per.adjustments')}</caption><thead><tr><th scope="col">{t('per.line')}</th><th scope="col">{t('cnd.prg.activity')}</th><th scope="col" className="num">{t('cnd.per.adjQty')}</th><th scope="col">{t('cnd.per.reason')}</th><th scope="col"><span className="sr-only">{t('act.remove')}</span></th></tr></thead>
          <tbody>{form.adjustments.map((a, i) => (
            <tr key={i} data-testid="per-adj-row"><th scope="row">{i + 1}</th>
              <td><select id={`per-adj-code-${i}`} aria-label={`${t('cnd.prg.activity')} ${i + 1}`} aria-invalid={Boolean(errAt(`adjustments.${i}.activityCode`))} aria-describedby={errAt(`adjustments.${i}.activityCode`) ? `adjustments.${i}.activityCode-err` : undefined} value={a.activityCode} onChange={(e) => setAdj(i, 'activityCode', e.target.value)} data-testid="per-adj-code"><option value="">—</option>{(o?.activities ?? []).map((x) => <option key={x.code} value={x.code}>{x.code} {x.name} ({x.qty} {x.uom})</option>)}</select>{cellError(`adjustments.${i}.activityCode`)}</td>
              <td><input id={`per-adj-qty-${i}`} className="st-num" aria-label={`${t('cnd.per.adjQty')} ${i + 1}`} aria-invalid={Boolean(errAt(`adjustments.${i}.qty`))} aria-describedby={errAt(`adjustments.${i}.qty`) ? `adjustments.${i}.qty-err` : undefined} type="number" step="0.001" inputMode="decimal" value={a.qty} onChange={(e) => setAdj(i, 'qty', e.target.value)} data-testid="per-adj-qty" />{cellError(`adjustments.${i}.qty`)}</td>
              <td><input id={`per-adj-reason-${i}`} aria-label={`${t('cnd.per.reason')} ${i + 1}`} aria-invalid={Boolean(errAt(`adjustments.${i}.reason`))} aria-describedby={errAt(`adjustments.${i}.reason`) ? `adjustments.${i}.reason-err` : undefined} value={a.reason} maxLength={1000} onChange={(e) => setAdj(i, 'reason', e.target.value)} data-testid="per-adj-reason" />{cellError(`adjustments.${i}.reason`)}</td>
              <td className="st-row-actions"><button type="button" className="btn" onClick={() => set('adjustments', form.adjustments.filter((_, j) => j !== i))} aria-label={`${t('act.remove')} ${i + 1}`} data-testid="per-adj-remove">×</button></td></tr>))}</tbody></table></Region>}
        <div className="st-row-actions"><button type="button" className="btn" disabled={!projectId} onClick={() => set('adjustments', [...form.adjustments, blankAdj()])} data-testid="per-adj-add">{t('cnd.per.addAdj')}</button></div>
      </fieldset>
      <div className="actions-row st-row-actions">
        <button type="submit" id="per-save" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="per-save">{busy === 'save' ? t('cls.working') : t('cnd.ins.saveDraft')}</button>
        <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'send'} onClick={() => save(true)} data-testid="per-send">{busy === 'send' ? t('cls.working') : t('act.submit')}</button>
        <button type="button" className="btn" onClick={onCancel} data-testid="per-form-close">{t('cnd.close')}</button>
      </div>
    </form>
  );
}

function Period({ t, id, onGone }) {
  const q = useQuery({ queryKey: ['site', 'period', id], queryFn: () => st.period(id), retry: false });
  const hq = useQuery({ queryKey: ['site', 'period-history', id], queryFn: () => st.periodHistory(id), enabled: q.isSuccess, retry: false });
  const act = useAct('site'); const decideAct = useAct('site'); const { busy, error, note } = act;
  const [talk, setTalk] = useState(false); const [comment, setComment] = useState(''); const [editing, setEditing] = useState(false);
  usePageTitle(q.data ? `${q.data.docNo} · ${t('cnd.per.title')}` : t('cnd.per.title'));
  if (q.error?.status === 403) return <NoPermission what={t('cnd.per.title')} permission="site.period.view" />;
  if (q.isPending) return <Skeleton label={t('cnd.per.title')} rows={6} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const can = d.can; const s = d.snapshot; const slug = d.docNo.replace(/\W+/g, '-');
  const label = (k, text) => (busy === k ? t('cls.working') : text);
  const asked = { withdraw: [t('act.withdraw'), t('act.withdrawn')], cancel: [t('act.cancel'), t('act.cancelled')], amend: [t('cnd.hin.amend'), t('dpr.amended')] }[act.asking];
  const askSend = async (reason) => {
    const k = act.asking; const r = await act.run(k, () => st.periodAct(d.id, k, { reason }), asked[1], act.setAskError);
    if (r && k === 'amend' && r.id) navigateTo(`/site/periods?id=${r.id}`);
    return Boolean(r);
  };
  const submit = () => { if (act.ask(t('per.submitAsk', { no: d.docNo }))) act.run('submit', () => st.periodAct(d.id, 'submit'), t('act.sent')); };
  const decide = async (action) => {
    if (Object.keys(checkDecision(action, comment)).length) { decideAct.setError({ form: t('cls.fixFirst'), fields: { comment: t('dpr.sayWhy') } }); return; }
    if (action === 'approve' && !decideAct.ask(t('per.closeAsk', { no: d.docNo }))) return;
    if (await decideAct.run(action, () => st.decide(d.taskId, action, comment.trim() || null), t(`dpr.done.${action}`))) setComment('');
  };
  if (editing) return <PeriodForm t={t} editing={d} onSaved={() => setEditing(false)} onCancel={() => setEditing(false)} />;
  return (
    <div data-testid="per-object" data-status={d.status}>
      <PageHeader id="per-h" title={<>{d.docNo} · {fmtDate(d.periodStart)} – {fmtDate(d.periodEnd)} <StatusBadge status={PRD_TONE[d.status]} label={t(`cnd.per.s.${d.status}`)} /></>} meta={<><Link className="st-tab" to="/site/periods">{t('cnd.per.back')}</Link>{d.revisionNo > 1 && <> · {t('dpr.amendmentOf', { n: d.previous?.docNo ?? '' })}</>}</>} />
      <AsOf query={q} t={t} testid="per-asof" />
      <dl className="kv" data-testid="per-figures"><div><dt>{t('cnd.prg.project')}</dt><dd>{d.projectCode} · {d.projectName}</dd></div><div><dt>{t('cnd.per.type')}</dt><dd>{t(`cnd.per.t.${d.periodType}`)}</dd></div>
        <div><dt>{t('cnd.prg.planned')}</dt><dd data-testid="per-planned">{fmtPct(d.planned)}</dd></div><div><dt>{t('cnd.prg.actual')}</dt><dd data-testid="per-physical">{fmtPct(d.physical)}</dd></div>
        {s?.project && <div><dt>{t('periods.spi')}</dt><dd data-testid="per-spi">{fmtRatio(s.project.spi)}</dd></div>}{s?.project?.cpi != null && <div><dt>{t('periods.cpi')}</dt><dd>{fmtRatio(s.project.cpi)}</dd></div>}{s?.project?.eac != null && <div><dt>{t('periods.eac')}</dt><dd>{fmtRs(s.project.eac)}</dd></div>}
        {d.actualCost != null && <div><dt>{t('cnd.per.cost')}</dt><dd>{fmtRs(d.actualCost)}</dd></div>}{d.costMasked && <div><dt>{t('cnd.per.cost')}</dt><dd>{t('cnd.ins.amountMasked')}</dd></div>}
        <div><dt>{t('wa.raisedBy')}</dt><dd>{d.requestedBy ?? '—'}</dd></div>{d.closedAt && <div><dt>{t('cnd.per.closedBy')}</dt><dd>{d.closedBy} · {whenIST(d.closedAt)}</dd></div>}</dl>
      {d.status === 'APPROVED' && <p className="muted" data-testid="per-locked">{t('cnd.per.locked')}</p>}
      {d.preview && s && <p className="mdm-banner" role="status">{t('cnd.per.preview')}</p>}
      <Summary t={t} error={error} fieldOf={{}} fallback="per-actions" testid="per-obj-error" />
      {note && <p className="mdm-banner" role="status" data-testid="per-obj-note">{note}</p>}
      <div className="actions-row no-print st-row-actions" id="per-actions" tabIndex={-1}>
        {can.edit && <button type="button" className="btn" onClick={() => setEditing(true)} data-testid="per-edit">{t('act.edit')}</button>}
        {can.submit && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={submit} data-testid="per-submit">{label('submit', t('act.submit'))}</button>}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('withdraw')} data-testid="per-withdraw">{t('act.withdraw')}</button>}
        {can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('cancel')} data-testid="per-cancel">{t('act.cancel')}</button>}
        {can.delete && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'delete'} onClick={async () => { if (act.ask(t('cnd.per.deleteAsk')) && await act.run('delete', () => st.removePeriod(d.id), null)) onGone(); }} data-testid="per-delete">{label('delete', t('act.delete'))}</button>}
        {can.amend && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('amend')} data-testid="per-amend">{t('cnd.hin.amend')}</button>}
        {can.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'print'} onClick={() => act.run('print', () => fetchSiteFile(`/periods/${d.id}/print`, { open: true, name: `${slug}.html`, t }), null)} data-testid="per-print">{label('print', t('act.print'))}</button>}
        <Link className="st-tab" to={`/site/client-progress?projectId=${d.projectId}&periodId=${d.id}`} className="st-tab" data-testid="per-client">{t('cnd.cli.title')}</Link>
        <button type="button" className="btn" onClick={() => setTalk(!talk)} aria-expanded={talk} data-testid="per-discuss">{t('act.discussion')}</button>{d.workflowInstanceId && <Link className="st-tab" to={`/workflow/instance?id=${d.workflowInstanceId}`} className="st-tab">{t('act.approval')}</Link>}
      </div>
      {asked && <ReasonPanel title={`${asked[0]}: ${d.docNo}`} label={t('f.reason')} short={t('check.reason5')} go={asked[0]} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form} onSend={askSend} onClose={act.stop} testid="per-reason-panel" />}
      {d.taskId && (
        <section className="mdm-panel no-print st-params" aria-labelledby="per-decide-h" data-testid="per-decide"><h2 id="per-decide-h">{t('dpr.decide')}</h2>
          <Summary t={t} error={decideAct.error} fieldOf={{ comment: ['per-comment', t('mb.comment')] }} fallback="per-comment" testid="per-decide-error" />
          {decideAct.note && <p className="mdm-banner" role="status" data-testid="per-decide-note">{decideAct.note}</p>}
          <Field label={t('mb.comment')} name="comment" error={decideAct.error}><input id="per-comment" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} data-testid="per-comment" /></Field>
          <div className="actions-row st-big">
            {['approve', 'return', 'reject'].map((a) => <button key={a} type="button" className={`btn${a === 'approve' ? ' btn-primary' : ''}`} disabled={Boolean(decideAct.busy)} aria-busy={decideAct.busy === a} onClick={() => decide(a)} data-testid={`per-${a}`}>{decideAct.busy === a ? t('cls.working') : (a === 'approve' ? t('cnd.per.close') : t(`mb.${a}`))}</button>)}
          </div>
        </section>
      )}
      {talk && <div className="mdm-panel"><DiscussionTab entity="prs_period" id={d.id} /></div>}
      <section className="mdm-panel" aria-labelledby="per-adj-h" data-testid="per-adjustments"><h2 id="per-adj-h">{t('cnd.per.adjustments')} ({d.adjustments.length})</h2>
        {d.adjustments.length === 0 ? <p className="muted">{t('cnd.per.noAdj')}</p> : <Region label={t('cnd.per.adjustments')}><table className="data-table"><caption className="sr-only">{t('cnd.per.adjustments')}</caption><thead><tr><th scope="col">{t('cnd.prg.activity')}</th><th scope="col" className="num">{t('cnd.per.adjQty')}</th><th scope="col">{t('cnd.per.reason')}</th></tr></thead><tbody>{d.adjustments.map((a, i) => <tr key={i}><th scope="row">{a.activityCode}</th><td className="num">{a.qty}</td><td>{a.reason}</td></tr>)}</tbody></table></Region>}
      </section>
      {s && <section className="mdm-panel" aria-labelledby="per-snap-h" data-testid="per-snapshot"><h2 id="per-snap-h">{t('cnd.per.snapshot')}</h2><p className="muted">{t('cnd.per.snapshotHelp', { d: whenIST(s.takenAt) })}{s.baseline ? ` · ${s.baseline.docNo}` : ` · ${t('cnd.prg.baselineMissing')}`}</p>
        <Region label={t('cnd.per.snapshot')}><table className="data-table"><caption className="sr-only">{t('cnd.per.snapshot')}</caption><thead><tr><th scope="col">{t('cnd.prg.wbs')}</th><th scope="col" className="num">{t('cnd.prg.planned')}</th><th scope="col" className="num">{t('cnd.prg.actual')}</th><th scope="col" className="num">{t('periods.spi')}</th>{s.wbs[0]?.bac !== undefined && <><th scope="col" className="num">{t('periods.pv')}</th><th scope="col" className="num">{t('periods.ev')}</th></>}</tr></thead>
          <tbody>{s.wbs.map((n) => <tr key={n.code} data-testid="per-wbs-row"><th scope="row" className="st-indent" style={{ '--st-level': n.level }}>{n.code} {n.name}</th><td className="num">{fmtPct(n.planned)}</td><td className="num">{fmtPct(n.physical)}</td><td className="num">{fmtRatio(n.spi)}</td>{n.bac !== undefined && <><td className="num">{fmtRs(n.pv)}</td><td className="num">{fmtRs(n.ev)}</td></>}</tr>)}</tbody></table></Region></section>}
      <HistoryTable t={t} data={hq.data} testid="per-history" />
    </div>
  );
}

export default function PeriodsPage() {
  const t = useT('site'); usePageTitle(t('cnd.per.title'));
  const sp = useSearch(); const id = Number(sp.get('id')) || null; const isNew = sp.get('new') === '1'; const session = useSession(); const perms = session.data?.permissions ?? [];
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="per-h" data-testid="site-periods"><Period key={id} t={t} id={id} onGone={() => navigateTo('/site/periods')} /></section>;
  if (isNew) return <section className="hr-cls bd-pages" aria-labelledby="per-form-h" data-testid="site-periods"><PageHeader srOnly title={t('cnd.per.new')} /><PeriodForm t={t} editing={null} onSaved={(d) => navigateTo(`/site/periods?id=${d.id}`)} onCancel={() => navigateTo('/site/periods')} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="per-h" data-testid="site-periods">
      <PageHeader id="per-h" title={t('cnd.per.title')} />
      <nav className="no-print st-row-actions st-tabs" aria-label={t('per.related')}>{perms.includes('site.period.create') && <Link className="btn btn-primary" to="/site/periods?new=1" data-testid="per-new">{t('cnd.per.new')}</Link>} <Link className="st-tab" to="/site/progress">{t('cnd.prg.title')}</Link> <Link className="st-tab" to="/site/progress-report">{t('cnd.rep.title')}</Link> <Link className="st-tab" to="/site/client-progress">{t('cnd.cli.title')}</Link></nav>
      <ListReport listCode="site.periods" endpoint="/site/periods" title={t('cnd.per.title')} session={session.data} address rowHref={(r) => `/site/periods?id=${r.id}`} onOpen={(r) => navigateTo(`/site/periods?id=${r.id}`)}
        cardFields={['docNo', 'project', 'periodEnd', 'physical', 'planned']} statusKey="status" empty={{ title: t('cnd.per.emptyTitle'), text: t('cnd.per.emptyBody') }} />
    </section>
  );
}
