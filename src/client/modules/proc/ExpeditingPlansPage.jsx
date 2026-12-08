import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { MS_TONE, XPD_TONE, fmtDate, procFile, px, today } from './api.js';
import { ProjectOrder } from './XpdParts.jsx';
import { useSearch } from '../site/parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { AsOf, useAct } from '../bd/cls.js';
import { HistoryTable, Region, Summary, mineOf } from '../site/records-parts.jsx';
import { checkMilestone, checkPlan } from './proc-checks.js';
import { Act, Decide, Related, Said, Why } from './proc-parts.jsx';

// Expediting plan of an order (part 15.07, FR-01, FR-05): the milestones from drawing approval to dispatch with planned, forecast and actual dates, the date the item is expected at site, and the activities of the approved schedule that wait for it.
// The buyer and the vendor (on its order link) record progress; the server works out the risk, the arrival date and the alert.
// P430: the list keeps its search, sort and page in the address; the plan says when it was read; a milestone's progress is checked first (dates, an actual date not in the future, a note up to 500)
// with the problem linked to its field, and each row saves on its own with a working label; sending and deleting are asked first, withdrawing, amending, closing and cancelling ask the reason on the
// page; the form checks the order, the date required on site, transit 0 to 365 days and the expediter up to 60, the buttons always pressable; milestones, activities, documents and linked papers
// have row headers and lateness is said in words; the print says why it failed; history is India time. The risk, the arrival date and what may be done stay the server's.
function Plan({ t, id }) {
  const q = useQuery({ queryKey: ['proc', 'plan', id], queryFn: () => px.plan(id), retry: false }); const hq = useQuery({ queryKey: ['proc', 'plan-history', id, q.data?.status], queryFn: () => px.planHistory(id), enabled: q.isSuccess, retry: false });
  const act = useAct('proc'); const [edit, setEdit] = useState({});
  usePageTitle(t('x.planTitle'));
  if (q.error?.status === 403) return <NoPermission what={t('x.planTitle')} permission="proc.expediting_plan.view" />;
  if (q.isPending) return <Skeleton label={t('x.planTitle')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const r = q.data; const can = r.can;
  const done = { withdraw: 'x.withdrawn', close: 'x.closed', cancel: 'x.cancelled', amend: 'x.saved' };
  const send = async (action, reason) => { const d = await px.planAct(r.id, action, { reason }); act.setNote(t(done[action])); if (d && action === 'amend') navigateTo(`/proc/expediting-plans?id=${d.id}`); return d ?? true; };
  const submit = () => { if (act.ask(t('cls.sendAsk', { no: r.docNo }))) act.run('submit', () => px.planAct(r.id, 'submit'), t('x.submitted')); };
  const remove = async () => { if (act.ask(t('x.deleteAsk')) && await act.run('delete', () => px.planDelete(r.id))) navigateTo('/proc/expediting-plans'); };
  const value = (m) => { const e = edit[m.id] ?? {}; return { forecastDate: e.forecastDate !== undefined ? e.forecastDate : m.forecastDate ?? null, actualDate: e.actualDate !== undefined ? e.actualDate : m.actualDate ?? null, remarks: e.remarks !== undefined ? e.remarks : m.remarks ?? null }; };
  const save = async (m) => {
    const v = value(m); const found = checkMilestone(v, { today: today() });
    if (Object.keys(found).length) { act.setError(mineOf(t, Object.fromEntries(Object.entries(found).map(([k, x]) => [`ms.${m.id}.${k}`, x])))); return; }
    if (await act.run(`ms-${m.id}`, () => px.progress(r.id, m.id, v), t('x.saved'))) setEdit((x) => { const n = { ...x }; delete n[m.id]; return n; });
  };
  const setE = (m, k, v) => setEdit({ ...edit, [m.id]: { ...(edit[m.id] ?? {}), [k]: v || null } });
  const fieldOf = { comment: ['xp-decide-comment-i', t('p.comment')], ...Object.fromEntries(r.milestones.flatMap((m) => [['forecastDate', 'fc', t('x.forecast')], ['actualDate', 'ac', t('x.actual')], ['remarks', 'rm', t('x.note')]].map(([k, idp, label]) => [`ms.${m.id}.${k}`, [`xp-${idp}-${m.id}`, `${m.name} · ${label}`]]))) };
  return (
    <div data-testid="xp-object" data-status={r.status} data-risk={r.atRisk ? 'yes' : 'no'}>
      <PageHeader id="xp-h" title={<>{r.docNo} <StatusBadge status={XPD_TONE[r.status]} label={t(`x.s.${r.status}`)} />{r.atRisk && <> <StatusBadge status="REJECTED" label={t('x.atRisk')} /></>}</>} meta={`${r.vendor} · ${r.projectCode}`} />
      <Related t={t} links={[{ to: '/proc/expediting-plans', text: t('x.back'), testid: 'xp-back' }, { to: `/proc/purchase-orders?id=${r.poId}`, text: r.poNo, testid: 'xp-po' }, { to: `/proc/expediting-plans?new=1&edit=${r.id}`, text: t('x.edit'), testid: 'xp-edit', show: Boolean(can.edit) }, { to: `/proc/inspections?new=1&po=${r.poId}&project=${r.projectId}`, text: t('x.callInspection'), testid: 'xp-inspect', show: Boolean(can.inspect) }, { to: `/proc/shipments?new=1&po=${r.poId}&project=${r.projectId}`, text: t('x.planShipment'), testid: 'xp-ship', show: Boolean(can.ship) }, { to: '/proc/expediting', text: t('x.dashboard'), testid: 'xp-dash' }, { to: `/workflow/instance?id=${r.workflowInstanceId}`, text: t('x.approval'), testid: 'xp-approval', show: Boolean(r.workflowInstanceId) }]} />
      <AsOf query={q} t={t} testid="xp-asof" />
      <dl className="kv" data-testid="xp-figures"><div><dt>{t('x.requiredOnSite')}</dt><dd data-testid="xp-required">{fmtDate(r.requiredOnSite)}</dd></div><div><dt>{t('x.eta')}</dt><dd data-testid="xp-eta">{fmtDate(r.eta)}</dd></div><div><dt>{t('x.daysLate')}</dt><dd data-testid="xp-late">{r.daysLate > 0 ? r.daysLate : 0}</dd></div><div><dt>{t('x.transitDays')}</dt><dd>{r.transitDays}</dd></div>
        <div><dt>{t('x.longLead')}</dt><dd>{r.longLead ? t('x.yes') : t('x.no')}</dd></div><div><dt>{t('x.inspRequired')}</dt><dd>{r.inspectionRequired ? t('x.yes') : t('x.no')}</dd></div><div><dt>{t('x.expediter')}</dt><dd>{r.expediter ?? '—'}</dd></div></dl>
      {(r.warnings ?? []).map((w) => <p key={w.code} className="mdm-banner" role="status" data-testid={`xp-warn-${w.code}`}>{w.message}</p>)}
      <Said t={t} act={act} fieldOf={fieldOf} fallback="xp-h" testid="xp" />
      <Region label={t('x.milestones')} testid="xp-milestones-region"><table className="data-table pr-form" data-testid="xp-milestones"><caption>{t('x.milestones')}</caption><thead><tr><th scope="col">#</th><th scope="col">{t('x.milestone')}</th><th scope="col">{t('x.planned')}</th><th scope="col">{t('x.forecast')}</th><th scope="col">{t('x.actual')}</th><th scope="col">{t('x.status')}</th><th scope="col">{t('x.note')}</th>{can.progress && <th scope="col"><span className="sr-only">{t('x.save')}</span></th>}</tr></thead>
        <tbody>{r.milestones.map((m) => { const v = value(m); const bad = (k) => Boolean(act.error?.fields?.[`ms.${m.id}.${k}`]); return (
          <tr key={m.id} data-testid="xp-ms" data-status={m.status} data-beyond={m.beyondRequired ? 'yes' : 'no'}><td>{m.seqNo}</td><th scope="row">{m.name}{m.updatedVia === 'VENDOR' && <span className="muted small"> · {t('x.byVendor')}</span>}</th><td>{fmtDate(m.plannedDate)}</td>
            <td>{can.progress ? <input id={`xp-fc-${m.id}`} className="pr-cell is-wide" type="date" value={v.forecastDate ?? ''} onChange={(ev) => setE(m, 'forecastDate', ev.target.value)} aria-label={`${m.name} · ${t('x.forecast')}`} aria-invalid={bad('forecastDate')} data-testid="xp-forecast" /> : fmtDate(m.forecastDate)}{m.beyondRequired && <> <StatusBadge status="REJECTED" label={t('x.beyond')} /></>}</td>
            <td>{can.progress ? <input id={`xp-ac-${m.id}`} className="pr-cell is-wide" type="date" max={today()} value={v.actualDate ?? ''} onChange={(ev) => setE(m, 'actualDate', ev.target.value)} aria-label={`${m.name} · ${t('x.actual')}`} aria-invalid={bad('actualDate')} data-testid="xp-actual" /> : fmtDate(m.actualDate)}</td>
            <td><StatusBadge status={MS_TONE[m.status]} label={t(`x.ms.${m.status}`)} /></td><td>{can.progress ? <input id={`xp-rm-${m.id}`} className="pr-cell is-wide" value={v.remarks ?? ''} maxLength={500} onChange={(ev) => setE(m, 'remarks', ev.target.value)} aria-label={`${m.name} · ${t('x.note')}`} aria-invalid={bad('remarks')} data-testid="xp-remarks" /> : (m.remarks ?? '')}</td>
            {can.progress && <td><button type="button" className="btn" disabled={Boolean(act.busy)} aria-busy={act.busy === `ms-${m.id}`} onClick={() => save(m)} aria-label={`${t('x.save')}: ${m.name}`} data-testid="xp-save-ms">{act.busy === `ms-${m.id}` ? t('cls.working') : t('x.save')}</button></td>}</tr>); })}</tbody></table></Region>
      {(r.activities ?? []).length > 0 && <Region label={t('x.activities')} testid="xp-activities-region"><table className="data-table" data-testid="xp-activities"><caption>{t('x.activities')}</caption><thead><tr><th scope="col">{t('x.activity')}</th><th scope="col">{t('x.starts')}</th><th scope="col" className="num">{t('x.daysBefore')}</th></tr></thead>
        <tbody>{r.activities.map((a) => <tr key={a.activityId} data-testid="xp-activity"><th scope="row">{a.code} {a.name}</th><td>{fmtDate(a.start)}</td><td className="num">{a.daysBeforeArrival}</td></tr>)}</tbody></table></Region>}
      {(r.vdr ?? []).length > 0 && <Region label={t('x.vdr')} testid="xp-vdr-region"><table className="data-table" data-testid="xp-vdr"><caption>{t('x.vdr')}</caption><thead><tr><th scope="col">{t('x.vdrNo')}</th><th scope="col">{t('x.milestone')}</th><th scope="col">{t('x.due')}</th><th scope="col">{t('x.status')}</th></tr></thead>
        <tbody>{r.vdr.map((v) => <tr key={v.vdrNo}><th scope="row">{v.vdrNo}</th><td>{v.title}</td><td>{fmtDate(v.dueDate)}{v.overdue && <> <StatusBadge status="REJECTED" label={t('x.overdue')} /></>}</td><td>{v.status}</td></tr>)}</tbody></table></Region>}
      {((r.inspections ?? []).length > 0 || (r.shipments ?? []).length > 0) ? <Region label={t('x.linked')} testid="xp-linked-region"><table className="data-table" data-testid="xp-linked"><caption>{t('x.linked')}</caption><thead><tr><th scope="col">{t('x.document')}</th><th scope="col">{t('x.status')}</th><th scope="col">{t('x.detail')}</th></tr></thead>
        <tbody>{(r.inspections ?? []).map((i) => <tr key={`i${i.id}`}><th scope="row"><Link to={`/proc/inspections?id=${i.id}`}>{i.docNo}</Link></th><td>{i.statusLabel}</td><td>{i.typeLabel} · {fmtDate(i.callDate)}{i.irnNo ? ` · ${i.irnNo}` : ''}</td></tr>)}
          {(r.shipments ?? []).map((s) => <tr key={`s${s.id}`}><th scope="row"><Link to={`/proc/shipments?id=${s.id}`}>{s.docNo}</Link></th><td>{s.statusLabel}</td><td>{s.transporter ?? ''} · {t('x.eta')} {fmtDate(s.eta)}</td></tr>)}</tbody></table></Region>
        : <section aria-labelledby="xp-linked-h" data-testid="xp-linked"><h2 id="xp-linked-h">{t('x.linked')}</h2><p className="muted">{t('cls.none')}</p></section>}
      <div className="pr-actions pr-big pr-form no-print">
        {can.submit && <Act t={t} act={act} k="submit" primary label={t('x.submit')} onClick={submit} testid="xp-submit" />}
        {can.withdraw && <Act t={t} act={act} k="withdraw" label={t('x.withdraw')} onClick={() => act.reason('withdraw')} testid="xp-withdraw" />}
        {can.amend && <Act t={t} act={act} k="amend" label={t('x.amend')} onClick={() => act.reason('amend')} testid="xp-amend" />}
        {can.close && <Act t={t} act={act} k="close" label={t('x.close')} onClick={() => act.reason('close')} testid="xp-close" />}
        {can.cancel && <Act t={t} act={act} k="cancel" label={t('x.cancel')} onClick={() => act.reason('cancel')} testid="xp-cancel" />}
        {can.delete && <Act t={t} act={act} k="delete" label={t('x.delete')} onClick={remove} testid="xp-delete" />}
        {can.print && <Act t={t} act={act} k="print" label={t('x.print')} onClick={() => act.run('print', () => procFile(`/expediting-plans/${r.id}/print`, { name: `${r.docNo.replaceAll('/', '-')}.pdf`, t }), t('cls.fileReady'))} testid="xp-print" />}
      </div>
      <Why t={t} act={act} send={send} testid="xp-reason-panel" titles={{ withdraw: t('x.withdraw'), amend: t('x.amend'), close: t('x.close'), cancel: t('x.cancel') }} />
      {r.taskId && <Decide t={t} act={act} taskId={r.taskId} testid="xp-decide" />}
      <HistoryTable t={t} data={hq.data} testid="xp-history" />
    </div>
  );
}

function PlanForm({ t, editId, project0, po0 }) {
  const eq = useQuery({ queryKey: ['proc', 'plan', editId], queryFn: () => px.plan(editId), enabled: Boolean(editId), retry: false }); const e = eq.data;
  const [projectId, setProjectId] = useState(project0 ? String(project0) : ''); const [orderId, setOrderId] = useState(po0 ? String(po0) : ''); const [f, setF] = useState(null); const [error, setError] = useState(null); const [busy, setBusy] = useState(null);
  const ask = (text) => (typeof window === 'undefined' || typeof window.confirm !== 'function' ? true : window.confirm(text));
  usePageTitle(editId ? t('x.edit') : t('x.newPlan'));
  if (eq.error?.status === 403) return <NoPermission what={t('x.newPlan')} permission="proc.expediting_plan.create" />;
  if (editId && eq.isPending) return <Skeleton label={t('x.newPlan')} rows={4} />;
  if (eq.isError) return <ErrorState error={eq.error} onRetry={eq.refetch} />;
  const form = f ?? { requiredOnSite: e?.requiredOnSite ?? '', transitDays: e?.transitDays ?? 7, longLead: e?.longLead ?? false, inspectionRequired: e?.inspectionRequired ?? true, expediter: e?.expediter ?? '' }; const set = (k, v) => setF({ ...form, [k]: v });
  const body = () => ({ requiredOnSite: form.requiredOnSite || undefined, transitDays: Number(form.transitDays) || 0, longLead: form.longLead, inspectionRequired: form.inspectionRequired, expediter: form.expediter || null });
  const save = async (send) => {
    if (busy) return;
    const found = checkPlan(form, { editing: Boolean(editId), orderId }); if (Object.keys(found).length) { setError(mineOf(t, found)); return; }
    if (send && !ask(t('cls.sendAsk', { no: e?.docNo ?? t('x.newPlan') }))) return;
    setError(null); setBusy(send ? 'send' : 'save');
    try { let d = editId ? await px.planUpdate(editId, { ...body(), rowVersion: e.rowVersion }) : await px.planCreate({ poId: Number(orderId), ...body() }); if (send) d = await px.planAct(d.id, 'submit'); navigateTo(`/proc/expediting-plans?id=${d.id}`); } catch (x) { setError(errorInfo(x)); } finally { setBusy(null); }
  };
  const fieldOf = { projectId: ['xpn-project-i', t('x.project')], poId: [projectId ? 'xpn-order-i' : 'xpn-project-i', t('x.order')], requiredOnSite: ['xpn-required-i', t('x.requiredOnSite')], transitDays: ['xpn-transit-i', t('x.transitDays')], expediter: ['xpn-expediter-i', t('x.expediter')] };
  return (
    <section className="hr-cls bd-pages" aria-labelledby="xpn-h" data-testid="proc-xp-form"><PageHeader id="xpn-h" title={editId ? t('x.edit') : t('x.newPlan')} subtitle={t('x.newPlanHelp')} />
      <Related t={t} links={[{ to: '/proc/expediting-plans', text: t('x.back'), testid: 'xpn-back' }, { to: `/proc/expediting-plans?id=${editId}`, text: e?.docNo ?? '', testid: 'xpn-to-plan', show: Boolean(editId) }]} />
      {editId && <AsOf query={eq} t={t} testid="xpn-asof" />}
      <form className="mdm-panel pr-form" onSubmit={(ev) => { ev.preventDefault(); save(false); }} noValidate aria-labelledby="xpn-h">
        <div className="form-grid">
          {editId ? <p data-testid="xpn-order-read">{e.poNo} · {e.vendor}</p> : <ProjectOrder t={t} projectId={projectId} setProjectId={setProjectId} orderId={orderId} setOrderId={setOrderId} error={error} prefix="xpn" />}
          <Field label={t('x.requiredOnSite')} name="requiredOnSite" error={error}><input id="xpn-required-i" type="date" value={form.requiredOnSite} onChange={(ev) => set('requiredOnSite', ev.target.value)} data-testid="xpn-required" /></Field>
          <Field label={t('x.transitDays')} name="transitDays" error={error}><input id="xpn-transit-i" type="number" inputMode="numeric" min="0" max="365" value={form.transitDays} onChange={(ev) => set('transitDays', ev.target.value)} data-testid="xpn-transit" /></Field>
          <Field label={t('x.expediter')} name="expediter" error={error}><input id="xpn-expediter-i" value={form.expediter} maxLength={60} onChange={(ev) => set('expediter', ev.target.value)} data-testid="xpn-expediter" /></Field></div>
        <label className="pr-check"><input type="checkbox" checked={form.longLead} onChange={(ev) => set('longLead', ev.target.checked)} data-testid="xpn-longlead" /> {t('x.longLead')}</label>
        <label className="pr-check"><input type="checkbox" checked={form.inspectionRequired} onChange={(ev) => set('inspectionRequired', ev.target.checked)} data-testid="xpn-insp" /> {t('x.inspRequired')}</label>
        <p className="muted">{t('x.templateHelp')}</p>
        <Summary t={t} error={error} fieldOf={fieldOf} fallback="xpn-h" testid="xpn-error" />
        <div className="pr-actions pr-big"><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="xpn-save">{busy === 'save' ? t('cls.working') : t('x.saveDraft')}</button><button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'send'} onClick={() => save(true)} data-testid="xpn-send">{busy === 'send' ? t('cls.working') : t('x.sendForApproval')}</button></div></form></section>
  );
}

export default function ExpeditingPlansPage() {
  const t = useT('proc'); usePageTitle(t('x.plansTitle')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  if (sp.get('new') === '1') return <PlanForm key={sp.get('edit') ?? sp.get('po') ?? 'new'} t={t} editId={Number(sp.get('edit')) || null} project0={Number(sp.get('project')) || null} po0={Number(sp.get('po')) || null} />;
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="xp-h" data-testid="proc-xp"><Plan key={id} t={t} id={id} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="xps-h" data-testid="proc-xp"><PageHeader id="xps-h" title={t('x.plansTitle')} subtitle={t('x.plansIntro')} />
      <Related t={t} links={[{ to: '/proc/expediting-plans?new=1', text: t('x.newPlan'), testid: 'xps-new', show: perms.includes('proc.expediting_plan.create') }, { to: '/proc/expediting', text: t('x.dashboard'), testid: 'xps-dash' }]} />
      <ListReport listCode="proc.expediting_plans" endpoint="/proc/expediting-plans" exportEndpoint="/ui/lists/proc.expediting_plans/export" title={t('x.plansTitle')} session={session.data} rowHref={(r) => `/proc/expediting-plans?id=${r.id}`} onOpen={(r) => navigateTo(`/proc/expediting-plans?id=${r.id}`)}
        cardFields={['docNo', 'order', 'vendor', 'required', 'eta']} statusKey="status" empty={{ title: t('x.plansEmptyTitle'), text: t('x.plansEmptyBody') }} address /></section>
  );
}
