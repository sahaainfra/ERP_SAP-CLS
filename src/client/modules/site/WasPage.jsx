import { useCallback, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { DiscussionTab } from '../../platform/collab/CollabTabs.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { AttachmentList, FileUploader } from '../core/components/Attachments.jsx';
import { useSession } from '../core/api/index.js';
import { CHECK_TONE, WA_TONE, fetchSiteFile, fmtDate, fmtQty, st, today } from './api.js';
import { checkClose, checkWa } from './checks.js';
import { SiteDay, useSearch } from './parts.jsx';
import { AsOf, FormSummary, ReasonPanel, useAct, whenIST, writeParam } from '../bd/cls.js';
import './site-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Work Authorisations (part 14.01, FR-03 to FR-05): the list, a new WA (or an emergency one) and the WA itself: its plan, resources, the checks panel (drawing, budget, permit, hold points, plan),
// what was used against it, the closure with the reconciliation, the approval (the construction manager; the project manager too outside the plan or for an emergency) and the revision.
// P386: the new form in the address (?new=1); what is typed checked before it is sent (the site and day, the activity, a quantity above zero, the end after the start, the crew, an emergency's reason,
// the permit) in a summary linked to each field; read in India time with Refresh; submit and delete asked first, withdraw, cancel and revise with their reason in a panel on the page (they were browser
// prompts), each with a working label; the print says what went wrong instead of failing silently; tables with row headers in labelled regions; history in India time; the list in the address.
// The checks panel, the tolerance, the approval chain and who may act stay the server's.
const FIELD = { siteId: 'wa-site', planDate: 'wa-date', emergencyReason: 'wa-reason', activityId: 'wa-activity', workFrontId: 'wa-front', plannedQty: 'wa-qty', startTime: 'wa-start', endTime: 'wa-end', supervisor: 'wa-supervisor', crews: 'wa-crews', drawingId: 'wa-drawing', drawingRevision: 'wa-revision', budgetAmount: 'wa-budget', holdPoints: 'wa-holdpoints', permitRef: 'wa-permit' };
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });

export function WaForm({ t, siteId: fixedSite, date: fixedDate, initial, onSave, saveLabel, act, editing = false }) {
  const [siteId, setSiteId] = useState(fixedSite ?? null); const [date, setDate] = useState(fixedDate ?? today()); const [f, setF] = useState(initial); const { error, busy } = act;
  const oq = useQuery({ queryKey: ['site', 'options', siteId, date], queryFn: () => st.options(siteId, date), enabled: Boolean(siteId), retry: false });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v })); const o = oq.data; const activity = o?.activities.find((a) => a.id === Number(f.activityId)); const dwg = o?.drawings.find((d) => d.id === Number(f.drawingId));
  const onSite = useCallback((v) => setSiteId(v), []);
  const label = { siteId: t('f.site'), planDate: t('f.date'), emergencyReason: t('wa.emergencyReason'), activityId: t('wa.activity'), workFrontId: t('wa.front'), plannedQty: t('wa.qtyShort'), startTime: t('wa.start'), endTime: t('wa.end'), supervisor: t('wa.supervisor'), crews: t('wa.crews'), drawingId: t('wa.drawing'), drawingRevision: t('wa.revision'), budgetAmount: t('wa.budget'), holdPoints: t('wa.holdPoints'), permitRef: t('wa.permit') };
  const bad = (k) => Boolean(error?.fields?.[k]);
  const submit = (e) => {
    e.preventDefault();
    if (!o) { act.setError(mineOf(t, siteId ? { activityId: 'activity' } : { siteId: 'site' })); return; }
    const b = checkWa(f, { editing, siteId, date }); if (Object.keys(b).length) { act.setError(mineOf(t, b)); return; }
    onSave({ ...(editing ? {} : { siteId, emergency: f.emergency, emergencyReason: f.emergency ? f.emergencyReason.trim() : null }), planDate: date, activityId: Number(f.activityId), workFrontId: f.workFrontId ? Number(f.workFrontId) : null, plannedQty: Number(f.plannedQty), startTime: f.startTime, endTime: f.endTime, supervisor: f.supervisor.trim() || null, crews: f.crewIds.map((c) => ({ crewId: c })), drawingId: f.drawingId ? Number(f.drawingId) : null, drawingRevision: f.drawingRevision.trim() || null, permitRequired: f.permitRequired, permitRef: f.permitRef.trim() || null, holdPoints: f.holdPoints.trim() || null, budgetAmount: f.budgetAmount === '' ? 0 : Number(f.budgetAmount) });
  };
  return (
    <form className="st-params" onSubmit={submit} data-testid="wa-form" aria-label={saveLabel} noValidate>
      <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k] ?? 'wa-activity', label[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="wa-error" />
      {!editing && <SiteDay siteId={siteId} date={date} onSite={onSite} onDate={setDate} testId="wa" />}
      {siteId && oq.isPending && <Skeleton label={t('wa.new')} rows={3} />}
      {oq.isError && <ErrorState error={oq.error} onRetry={oq.refetch} />}
      {o && (
        <>
          {!editing && <label className="check"><input type="checkbox" checked={f.emergency} onChange={(e) => { set('emergency', e.target.checked); if (e.target.checked) setDate(today()); }} data-testid="wa-emergency" /> {t('wa.emergencyAsk')}</label>}
          {f.emergency && <Field label={t('wa.emergencyReason')} name="emergencyReason" error={error}><textarea id="wa-reason" value={f.emergencyReason} aria-invalid={bad('emergencyReason')} onChange={(e) => set('emergencyReason', e.target.value)} required maxLength={1000} rows={2} data-testid="wa-reason" /></Field>}
          <div className="form-grid">
            <Field label={t('wa.activity')} name="activityId" error={error}><select id="wa-activity" value={f.activityId} aria-invalid={bad('activityId')} onChange={(e) => set('activityId', e.target.value)} required data-testid="wa-activity"><option value="">{t('f.choose')}</option>{o.activities.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}{a.inPlan ? ` · ${t('wa.inPlanShort')}` : ''}</option>)}</select></Field>
            <Field label={t('wa.front')} name="workFrontId" error={error}><select id="wa-front" value={f.workFrontId} onChange={(e) => set('workFrontId', e.target.value)} data-testid="wa-front"><option value="">{t('wa.frontAuto')}</option>{o.fronts.map((x) => <option key={x.id} value={x.id}>{x.code} {x.name}</option>)}</select></Field>
            <Field label={t('wa.qty', { u: activity?.uom ?? '' })} name="plannedQty" error={error}><input id="wa-qty" type="number" min="0.001" step="0.001" inputMode="decimal" value={f.plannedQty} aria-invalid={bad('plannedQty')} onChange={(e) => set('plannedQty', e.target.value)} required data-testid="wa-qty" /></Field>
            <Field label={t('wa.start')} name="startTime" error={error}><input id="wa-start" type="time" value={f.startTime} aria-invalid={bad('startTime')} onChange={(e) => set('startTime', e.target.value)} required data-testid="wa-start" /></Field>
            <Field label={t('wa.end')} name="endTime" error={error}><input id="wa-end" type="time" value={f.endTime} aria-invalid={bad('endTime')} onChange={(e) => set('endTime', e.target.value)} required data-testid="wa-end" /></Field>
            <Field label={t('wa.supervisor')} name="supervisor" error={error}><input id="wa-supervisor" value={f.supervisor} aria-invalid={bad('supervisor')} onChange={(e) => set('supervisor', e.target.value)} maxLength={80} placeholder={t('wa.supervisorMe')} data-testid="wa-supervisor" /></Field>
          </div>
          {activity && <p className="muted" role="status" data-testid="wa-remaining">{activity.remaining != null ? t('wa.remaining', { r: fmtQty(activity.remaining), q: fmtQty(activity.qty), u: activity.uom ?? '', p: o.tolerancePct }) : t('wa.noQty')} · {activity.inPlan ? t('wa.inPlan') : t('wa.outside')}</p>}
          <fieldset id="wa-crews" tabIndex={-1} className="mdm-panel st-pick" aria-invalid={bad('crews')}><legend>{t('wa.crews')}</legend>{o.crews.length === 0 ? <p className="muted">{t('wa.noCrews')}</p> : o.crews.map((c, i) => <label key={c.id}><input id={`wa-crew-${i}`} type="checkbox" checked={f.crewIds.includes(c.id)} onChange={(e) => set('crewIds', e.target.checked ? [...f.crewIds, c.id] : f.crewIds.filter((x) => x !== c.id))} data-testid="wa-crew" /> {c.code} {c.name} · {c.trade} · {t('wa.heads', { n: c.headcount })}</label>)}</fieldset>
          <div className="form-grid">
            <Field label={t('wa.drawing')} name="drawingId" error={error}><select id="wa-drawing" value={f.drawingId} onChange={(e) => { set('drawingId', e.target.value); set('drawingRevision', ''); }} data-testid="wa-drawing"><option value="">—</option>{o.drawings.map((d) => <option key={d.id} value={d.id}>{d.drawingNo} {d.title}{d.ifcRevision ? ` · IFC ${d.ifcRevision}` : ` · ${t('wa.noIfc')}`}</option>)}</select></Field>
            <Field label={t('wa.revision')} name="drawingRevision" error={error}><input id="wa-revision" value={f.drawingRevision} onChange={(e) => set('drawingRevision', e.target.value)} maxLength={20} placeholder={dwg?.ifcRevision ?? ''} data-testid="wa-revision" /></Field>
            <Field label={t('wa.budget')} name="budgetAmount" error={error}><input id="wa-budget" type="number" min="0" step="0.01" inputMode="decimal" value={f.budgetAmount} aria-invalid={bad('budgetAmount')} onChange={(e) => set('budgetAmount', e.target.value)} data-testid="wa-budget" /></Field>
            <Field label={t('wa.holdPoints')} name="holdPoints" error={error}><input id="wa-holdpoints" value={f.holdPoints} aria-invalid={bad('holdPoints')} onChange={(e) => set('holdPoints', e.target.value)} maxLength={500} data-testid="wa-holdpoints" /></Field>
          </div>
          <label className="check"><input type="checkbox" checked={f.permitRequired} onChange={(e) => set('permitRequired', e.target.checked)} data-testid="wa-permit-needed" /> {t('wa.permitNeeded')}</label>
          {f.permitRequired && <Field label={t('wa.permit')} name="permitRef" error={error}><input id="wa-permit" value={f.permitRef} aria-invalid={bad('permitRef')} onChange={(e) => set('permitRef', e.target.value)} maxLength={60} data-testid="wa-permit" /></Field>}
        </>
      )}
      <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="wa-save">{busy === 'save' ? t('cls.working') : saveLabel}</button></div>
    </form>
  );
}
export const blankWa = () => ({ activityId: '', workFrontId: '', plannedQty: '', startTime: '08:00', endTime: '17:00', supervisor: '', crewIds: [], drawingId: '', drawingRevision: '', permitRequired: false, permitRef: '', holdPoints: '', budgetAmount: '', emergency: false, emergencyReason: '' });

/** FR-04: the quantity done (the DPR quantity by default) and what each resource used; the reason is asked when a material is off by more than the tolerance (BR-03, checked again on the server).
 *  P386/P388: checked before sending in a summary linked to each field, asked first (the quantities are final once closed), a working label while it goes. */
export function CloseForm({ t, w, onDone, compact = false }) {
  const [qty, setQty] = useState(w.dprQty ? String(w.dprQty) : ''); const [res, setRes] = useState(Object.fromEntries(w.resources.map((r) => [r.id, String(r.actualQty)]))); const [why, setWhy] = useState(''); const [notes, setNotes] = useState('');
  const act = useAct('site'); const { error, busy } = act;
  const beyond = w.resources.filter((r) => r.type === 'MATERIAL' && r.plannedQty > 0 && Math.abs(Number(res[r.id] || 0) - r.plannedQty) * 100 > r.plannedQty * w.tolerancePct);
  const idOf = (k) => (k === 'actualQty' ? `wa-actual-${w.id}` : k === 'varianceReason' ? `wa-variance-${w.id}` : `wa-${k}-${w.id}`);
  const labelOf = (k) => (k === 'actualQty' ? t('wa.actualQty', { u: w.uom ?? '' }) : k === 'varianceReason' ? t('wa.varianceWhy') : (w.resources.find((r) => `res-${r.id}` === k)?.label ?? k));
  const submit = async (e) => {
    e.preventDefault();
    const b = checkClose({ qty, res, beyond: beyond.length > 0, why }); if (Object.keys(b).length) { act.setError(mineOf(t, b)); return; }
    if (!act.ask(t('wa.closeAsk', { w: w.waNo, q: qty === '' ? '—' : fmtQty(Number(qty)), u: w.uom ?? '' }))) return;
    if (await act.run('close', () => st.close(w.id, { actualQty: qty === '' ? null : Number(qty), resources: w.resources.map((r) => ({ id: r.id, actualQty: Number(res[r.id] || 0) })), varianceReason: why.trim() || null, closureNotes: notes.trim() || null, rowVersion: w.rowVersion }), null)) onDone();
  };
  return (
    <form className={compact ? 'st-params' : 'mdm-panel st-params'} onSubmit={submit} data-testid="wa-close-form" aria-label={`${t('wa.close')}: ${w.waNo}`} noValidate>
      {!compact && <h2>{t('wa.close')}</h2>}
      <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [idOf(k), labelOf(k), m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="wa-close-error" />
      <Field label={t('wa.actualQty', { u: w.uom ?? '' })} name="actualQty" error={error}><input id={`wa-actual-${w.id}`} type="number" min="0" step="0.001" inputMode="decimal" value={qty} aria-invalid={Boolean(error?.fields?.actualQty)} onChange={(e) => setQty(e.target.value)} data-testid="wa-actual" /></Field>
      {w.dprQty > 0 && <p className="muted">{t('wa.fromDpr', { q: fmtQty(w.dprQty) })}</p>}
      {w.resources.map((r) => <Field key={r.id} label={`${r.label} (${r.uom}) · ${t('wa.authorised')} ${fmtQty(r.plannedQty)}`} name={`res-${r.id}`} error={error}><input id={`wa-res-${r.id}-${w.id}`} type="number" min="0" step="0.001" inputMode="decimal" value={res[r.id]} aria-invalid={Boolean(error?.fields?.[`res-${r.id}`])} onChange={(e) => setRes({ ...res, [r.id]: e.target.value })} data-testid="wa-res-actual" data-type={r.type} /></Field>)}
      {beyond.length > 0 && <Field label={t('wa.varianceReason', { p: w.tolerancePct })} name="varianceReason" error={error}><textarea id={`wa-variance-${w.id}`} value={why} aria-invalid={Boolean(error?.fields?.varianceReason)} onChange={(e) => setWhy(e.target.value)} required maxLength={1000} rows={2} data-testid="wa-variance" /></Field>}
      <Field label={t('wa.closureNotes')} name="closureNotes"><textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} rows={2} /></Field>
      <div className="actions"><button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'close'} data-testid="wa-close-save">{busy === 'close' ? t('cls.working') : t('wa.closeBtn')}</button></div>
    </form>
  );
}

function Wa({ t, id, onGone }) {
  const q = useQuery({ queryKey: ['site', 'wa', id], queryFn: () => st.wa(id), retry: false });
  const hq = useQuery({ queryKey: ['site', 'wa-history', id], queryFn: () => st.history(id), enabled: q.isSuccess, retry: false });
  const [edit, setEdit] = useState(false); const [closing, setClosing] = useState(false); const [talk, setTalk] = useState(false); const [up, setUp] = useState(0);
  const act = useAct('site'); const editAct = useAct('site'); const { error, note, busy } = act;
  usePageTitle(q.data ? `${q.data.waNo} · ${t('wa.title')}` : t('wa.title'));
  if (q.error?.status === 403) return <NoPermission what={t('wa.title')} permission="site.work_authorisation.view" />;
  if (q.isPending) return <Skeleton label={t('wa.title')} rows={6} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const w = q.data; const can = w.can;
  const label = (key, text) => (busy === key ? t('cls.working') : text);
  const asked = { withdraw: [t('act.withdraw'), t('act.withdrawn')], cancel: [t('act.cancel'), t('act.cancelled')], amend: [t('wa.revise'), t('wa.revised')] }[act.asking];
  const askSend = async (reason) => {
    const k = act.asking; const r = await act.run(k, () => st.waAct(w.id, k, { reason }), asked[1], act.setAskError);
    if (r && k === 'amend' && r.id) navigateTo(`/site/work-authorisations?id=${r.id}`);
    return Boolean(r);
  };
  const history = hq.data ? [...hq.data.audit.map((a) => ({ at: a.at, who: a.actor, what: a.action, note: a.reason })), ...hq.data.approvals.map((a) => ({ at: a.at, who: a.actor, what: `${a.event}${a.step_code ? ` (${a.step_code})` : ''}`, note: a.comment }))].sort((x, y) => String(x.at).localeCompare(String(y.at))) : [];
  const sendWord = w.status === 'EMERGENCY' ? t('wa.regularise') : t('act.submit');
  return (
    <div data-testid="wa-object" data-status={w.status}>
      <PageHeader id="wa-h" title={<>{w.waNo} · {w.activity} <StatusBadge status={WA_TONE[w.status]} label={t(`wst.${w.status}`)} />{w.overdue && <> <StatusBadge status="OVERDUE" label={t('wa.overdue')} /></>}</>} meta={<><Link to="/site/work-authorisations">{t('wa.back')}</Link> · <Link to={`/site/board?siteId=${w.siteId}&date=${w.planDate}`}>{t('bd.title')}</Link></>} />
      <AsOf query={q} t={t} testid="wa-asof" />
      <dl className="kv" data-testid="wa-figures">
        <div><dt>{t('f.site')}</dt><dd>{w.projectCode} · {w.siteCode} {w.siteName}</dd></div><div><dt>{t('wa.front')}</dt><dd>{w.workFront ?? '—'}</dd></div><div><dt>{t('f.date')}</dt><dd>{fmtDate(w.planDate)} · {w.startTime}–{w.endTime}</dd></div>
        <div><dt>{t('wa.qtyShort')}</dt><dd data-testid="wa-planned">{fmtQty(w.plannedQty)} {w.uom ?? ''}</dd></div><div><dt>{t('wa.actual')}</dt><dd data-testid="wa-actual-v">{w.actualQty == null ? '—' : `${fmtQty(w.actualQty)} ${w.uom ?? ''}`}</dd></div><div><dt>{t('wa.remainingShort')}</dt><dd>{w.remainingQty == null ? '—' : fmtQty(w.remainingQty)}</dd></div>
        <div><dt>{t('wa.wbs')}</dt><dd>{w.wbs ?? '—'}</dd></div><div><dt>{t('wa.location')}</dt><dd>{w.location ?? '—'}</dd></div><div><dt>{t('wa.supervisor')}</dt><dd>{w.supervisor}</dd></div>
        <div><dt>{t('wa.drawing')}</dt><dd>{w.drawing ? `${w.drawing} · ${t('wa.rev')} ${w.drawingRevision ?? '—'}` : '—'}</dd></div><div><dt>{t('wa.permit')}</dt><dd>{w.permitRequired ? (w.permitRef ?? t('wa.permitMissing')) : t('wa.permitNot')}</dd></div><div><dt>{t('wa.budget')}</dt><dd>{w.budgetAmount ? `₹ ${w.budgetAmount.toLocaleString('en-IN')}` : '—'}</dd></div>
        <div><dt>{t('wa.plan')}</dt><dd>{w.inPlan ? t('wa.inPlan') : t('wa.outside')}</dd></div><div><dt>{t('wa.raisedBy')}</dt><dd>{w.requestedBy}</dd></div>{w.approvedAt && <div><dt>{t('wa.approvedBy')}</dt><dd>{w.approvedBy} · {whenIST(w.approvedAt)}</dd></div>}
        {w.emergency && <div><dt>{t('wa.emergency')}</dt><dd data-testid="wa-emergency-v">{w.emergencyReason} · {w.regularisedAt ? t('wa.regularised', { d: whenIST(w.regularisedAt) }) : t('wa.regulariseBy', { d: whenIST(w.regulariseBy) })}</dd></div>}
      </dl>
      {w.previous && <p className="muted" data-testid="wa-previous">{t('wa.revises', { w: w.previous.waNo })}: {fmtQty(w.previous.plannedQty)} · {w.previous.startTime}–{w.previous.endTime} · {t('wa.rev')} {w.previous.drawingRevision ?? '—'}</p>}
      {w.status === 'APPROVED' && <p className="muted" data-testid="wa-locked">{t('wa.locked')}</p>}
      <FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => ['wa-actions', k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="wa-obj-error" />
      {note && <p className="mdm-banner" role="status" data-testid="wa-note">{note}</p>}
      <div className="actions-row no-print st-row-actions" id="wa-actions" tabIndex={-1}>
        {can.edit && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => { setEdit(!edit); editAct.setError(null); }} aria-expanded={edit} data-testid="wa-edit">{t('act.edit')}</button>}
        {can.submit && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={() => { if (act.ask(t('wa.sendAsk', { w: w.waNo, a: sendWord }))) act.run('submit', () => st.waAct(w.id, 'submit'), w.status === 'EMERGENCY' ? t('wa.sentRegularise') : t('act.sent')); }} data-testid="wa-submit">{label('submit', sendWord)}</button>}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('withdraw')} data-testid="wa-withdraw">{t('act.withdraw')}</button>}
        {can.close && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} onClick={() => setClosing(!closing)} aria-expanded={closing} data-testid="wa-close">{t('wa.close')}</button>}
        {can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('cancel')} data-testid="wa-cancel">{t('act.cancel')}</button>}
        {can.delete && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'delete'} onClick={async () => { if (act.ask(t('wa.deleteAsk')) && await act.run('delete', () => st.removeWa(w.id), null)) onGone(); }} data-testid="wa-delete">{label('delete', t('act.delete'))}</button>}
        {can.amend && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => act.reason('amend')} data-testid="wa-amend">{t('wa.revise')}</button>}
        {can.print && <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'print'} onClick={() => act.run('print', () => fetchSiteFile(`/work-authorisations/${w.id}/print`, { open: true, name: `${w.waNo.replace(/\W+/g, '-')}.html`, t }), null)} data-testid="wa-print">{label('print', t('act.print'))}</button>}
        <button type="button" className="btn" onClick={() => setTalk(!talk)} aria-expanded={talk} data-testid="wa-discuss">{t('act.discussion')}</button>
        {w.workflowInstanceId && <Link to={`/workflow/instance?id=${w.workflowInstanceId}`}>{t('act.approval')}</Link>}
      </div>
      {asked && <ReasonPanel title={`${asked[0]}: ${w.waNo}`} label={t('f.reason')} short={t('check.reason5')} go={asked[0]} working={t('cls.working')} close={t('act.close')} busy={Boolean(busy)} error={act.askError?.form} onSend={askSend} onClose={act.stop} testid="wa-reason-panel" />}
      {talk && <div className="mdm-panel" data-testid="wa-discussion"><DiscussionTab entity="site_work_authorisation" id={w.id} /></div>}
      {edit && (
        <div className="mdm-panel"><h2>{t('act.edit')}</h2>
          <WaForm t={t} editing siteId={w.siteId} date={w.planDate} act={editAct} saveLabel={t('act.save')}
            initial={{ ...blankWa(), activityId: String(w.activityId), workFrontId: w.workFrontId ? String(w.workFrontId) : '', plannedQty: String(w.plannedQty), startTime: w.startTime, endTime: w.endTime, supervisor: w.supervisor ?? '', crewIds: w.resources.filter((r) => r.crewId).map((r) => r.crewId), drawingId: w.drawingId ? String(w.drawingId) : '', drawingRevision: w.drawingRevision ?? '', permitRequired: w.permitRequired, permitRef: w.permitRef ?? '', holdPoints: w.holdPoints ?? '', budgetAmount: w.budgetAmount ? String(w.budgetAmount) : '' }}
            onSave={async (b) => { if (await editAct.run('save', () => st.updateWa(w.id, { ...b, rowVersion: w.rowVersion }), null)) { setEdit(false); act.setNote(t('act.saved')); } }} />
        </div>
      )}
      {closing && can.close && <CloseForm t={t} w={w} onDone={() => { setClosing(false); act.setNote(t('wa.closed')); }} />}
      <section className="mdm-panel" aria-labelledby="wa-checks-h" data-testid="wa-checks"><h2 id="wa-checks-h">{t('wa.checks')}</h2>
        <div className="table-scroll" role="region" aria-label={t('wa.checks')} tabIndex={0}><table className="data-table"><caption className="sr-only">{t('wa.checks')}</caption><thead><tr><th scope="col">{t('wa.check')}</th><th scope="col">{t('wa.result')}</th><th scope="col">{t('wa.detail')}</th></tr></thead>
          <tbody>{w.checks.map((c) => <tr key={c.code} data-testid="wa-check" data-code={c.code} data-result={c.result}><th scope="row">{t(`ck.${c.code}`)}</th><td><StatusBadge status={CHECK_TONE[c.result]} label={t(`cr.${c.result}`)} /></td><td>{c.message}</td></tr>)}</tbody></table></div>
      </section>
      <section className="mdm-panel" aria-labelledby="wa-res-h" data-testid="wa-resources"><h2 id="wa-res-h">{t('wa.resources')}</h2>
        {w.resources.length === 0 ? <p className="muted">{t('wa.noResources')}</p> : (
          <div className="table-scroll" role="region" aria-label={t('wa.resources')} tabIndex={0}><table className="data-table"><caption className="sr-only">{t('wa.resources')}</caption><thead><tr><th scope="col">{t('wa.resource')}</th><th scope="col">{t('wa.type')}</th><th scope="col">{t('wa.unit')}</th><th scope="col" className="num">{t('wa.authorised')}</th><th scope="col" className="num">{t('wa.used')}</th><th scope="col" className="num">{t('wa.variance')}</th></tr></thead>
            <tbody>{w.resources.map((r) => <tr key={r.id} data-testid="wa-resource"><th scope="row">{r.label}{r.headcount != null ? ` · ${t('wa.heads', { n: r.headcount })}` : ''}{r.source === 'NORM' ? ` · ${t('wa.norm')}` : ''}</th><td>{t(`rt.${r.type}`)}</td><td>{r.uom}</td><td className="num">{fmtQty(r.plannedQty)}</td><td className="num">{fmtQty(r.actualQty)}</td><td className="num">{r.variancePct} %{r.beyond ? ` · ${t('wa.beyond')}` : ''}</td></tr>)}</tbody></table></div>
        )}
        {w.varianceReason && <p><strong>{t('wa.varianceWhy')}:</strong> {w.varianceReason}</p>}{w.closureNotes && <p><strong>{t('wa.closureNotes')}:</strong> {w.closureNotes}</p>}
      </section>
      <section className="mdm-panel" aria-labelledby="wa-uses-h" data-testid="wa-uses"><h2 id="wa-uses-h">{t('wa.uses', { n: w.uses.length })}</h2>
        {w.uses.length === 0 ? <p className="muted">{t('wa.noUses')}</p> : (
          <div className="table-scroll" role="region" aria-label={t('wa.uses', { n: w.uses.length })} tabIndex={0}><table className="data-table"><caption className="sr-only">{t('wa.uses', { n: w.uses.length })}</caption><thead><tr><th scope="col">{t('f.date')}</th><th scope="col">{t('wa.kind')}</th><th scope="col">{t('wa.source')}</th><th scope="col" className="num">{t('wa.qtyShort')}</th><th scope="col">{t('wa.result')}</th></tr></thead>
            <tbody>{w.uses.map((u, i) => <tr key={i}><th scope="row">{fmtDate(u.date)}</th><td>{t(`uk.${u.kind}`)}</td><td>{u.source}</td><td className="num">{fmtQty(u.qty)} {u.uom ?? ''}</td><td>{u.result}{u.exceptionNo ? ` · ${u.exceptionNo}` : ''}</td></tr>)}</tbody></table></div>
        )}
      </section>
      <section className="mdm-panel" aria-labelledby="wa-files-h"><h2 id="wa-files-h">{t('wa.files')}</h2><FileUploader entity="site_work_authorisation" entityId={w.id} onDone={() => setUp((n) => n + 1)} /><AttachmentList key={up} entity="site_work_authorisation" entityId={w.id} canEdit={can.edit || can.close} /></section>
      {history.length > 0 && (
        <div className="table-scroll" role="region" aria-label={t('wa.history')} tabIndex={0}><table className="data-table" data-testid="wa-history"><caption>{t('wa.history')}</caption><thead><tr><th scope="col">{t('wa.when')}</th><th scope="col">{t('wa.who')}</th><th scope="col">{t('wa.what')}</th><th scope="col">{t('wa.note')}</th></tr></thead>
          <tbody>{history.map((h, i) => <tr key={i}><th scope="row">{whenIST(h.at)}</th><td>{h.who}</td><td>{h.what}</td><td>{h.note ?? ''}</td></tr>)}</tbody></table></div>
      )}
    </div>
  );
}

export default function WasPage() {
  const t = useT('site'); usePageTitle(t('wa.title'));
  const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  const [adding, setOpen] = useState(sp.get('new') === '1'); const act = useAct('site');
  const setAdding = (on) => { setOpen(on); writeParam('new', on ? '1' : '', ''); act.setError(null); };
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="wa-h" data-testid="site-was"><Wa key={id} t={t} id={id} onGone={() => navigateTo('/site/work-authorisations')} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="wa-h" data-testid="site-was" aria-busy={Boolean(act.busy)}>
      <PageHeader id="wa-h" srOnly title={t('wa.title')} />
      <div className="actions-row no-print st-row-actions">
        {perms.includes('site.work_authorisation.create') && <button type="button" className="btn btn-primary" onClick={() => setAdding(!adding)} aria-expanded={adding} data-testid="wa-new">{t('wa.new')}</button>}
        <Link to="/site/board" data-testid="wa-to-board">{t('bd.title')}</Link> <Link to="/site/daily-plans" data-testid="wa-to-daily">{t('dp.title')}</Link>
      </div>
      {adding && (
        <div className="mdm-panel"><h2>{t('wa.new')}</h2>
          <WaForm t={t} siteId={Number(sp.get('siteId')) || null} date={sp.get('date') ?? undefined} act={act} saveLabel={t('wa.create')} initial={blankWa()}
            onSave={async (b) => { const w = await act.run('save', () => st.createWa(b), null); if (w?.id) navigateTo(`/site/work-authorisations?id=${w.id}`); }} />
        </div>
      )}
      <ListReport listCode="site.work_authorisations" endpoint="/site/work-authorisations" title={t('wa.title')} session={session.data} address rowHref={(r) => `/site/work-authorisations?id=${r.id}`} onOpen={(r) => navigateTo(`/site/work-authorisations?id=${r.id}`)}
        cardFields={['waNo', 'planDate', 'site', 'activity', 'plannedQty', 'status']} statusKey="status"
        empty={{ title: t('wa.emptyTitle'), text: t('wa.emptyBody') }} />
    </section>
  );
}
