import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { XPD_TONE, fmtDate, fmtQty, procFile, px, today } from './api.js';
import { ProjectOrder } from './XpdParts.jsx';
import { useSearch } from '../site/parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { AsOf, useAct } from '../bd/cls.js';
import { HistoryTable, Region, Summary, mineOf } from '../site/records-parts.jsx';
import { checkInspResult, checkInspection } from './proc-checks.js';
import { Act, Decide, Related, Said, Why } from './proc-parts.jsx';

// Vendor inspections (part 15.07, FR-02, FR-03): a stage, final or third-party inspection is called, its result and punch points are recorded, and a passed one goes to the quality engineer and the quality manager for the inspection release note (IRN).
// Dispatch of a shipment is cleared by that note where inspection is mandatory.
// P431: the list keeps its search, sort and page in the address and comes back to the same rows; the inspection says when it was read; the result is checked first (the date not after today, the
// result, punch points named when it passed with them, each 3 to 300) with the problem linked to its field and what was typed kept when the server refuses; sending for the release note and deleting are
// asked first, withdrawing, re-inspecting and cancelling ask the reason on the page; the release decision checks the comment of a return or rejection; the call form checks the order, type, date and
// lengths with its buttons always pressable; lines and punch points have row headers; the print says why it failed; history is India time. The result, the release note and what may be done stay the server's.
const RESULTS = ['PASSED', 'PASSED_WITH_PUNCH', 'FAILED'];
const points = (text) => String(text ?? '').split('\n').map((x) => x.trim()).filter(Boolean);

function Insp({ t, id }) {
  const q = useQuery({ queryKey: ['proc', 'insp', id], queryFn: () => px.insp(id), retry: false }); const hq = useQuery({ queryKey: ['proc', 'insp-history', id, q.data?.status], queryFn: () => px.inspHistory(id), enabled: q.isSuccess, retry: false });
  const act = useAct('proc'); const [res, setRes] = useState(null); const [pp, setPp] = useState('');
  usePageTitle(t('x.inspTitle'));
  if (q.error?.status === 403) return <NoPermission what={t('x.inspTitle')} permission="proc.inspection.view" />;
  if (q.isPending) return <Skeleton label={t('x.inspTitle')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const r = q.data; const can = r.can; const rf = res ?? { inspectionDate: r.inspectionDate ?? today(), result: r.result === 'PENDING' ? 'PASSED' : r.result };
  const done = { withdraw: 'x.withdrawn', cancel: 'x.cancelled', amend: 'x.saved' };
  const send = async (action, reason) => { const d = await px.inspAct(r.id, action, { reason }); act.setNote(t(done[action])); if (d && action === 'amend') navigateTo(`/proc/inspections?id=${d.id}`); return d ?? true; };
  const record = async () => {
    const added = points(pp); const all = [...r.punchPoints.map((p) => p.point), ...added];
    const found = checkInspResult(rf, rf.result === 'PASSED_WITH_PUNCH' ? all : added, { today: today() });
    if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    const body = { inspectionDate: rf.inspectionDate, result: rf.result, punchPoints: [...r.punchPoints.map((p) => ({ point: p.point, severity: p.severity, status: p.status })), ...added.map((point) => ({ point }))] };
    if (await act.run('result', () => px.inspAct(r.id, 'result', body), t('x.resultSaved'))) { setPp(''); setRes(null); }
  };
  const submit = () => { if (act.ask(t('x.irnAsk', { no: r.docNo }))) act.run('submit', () => px.inspAct(r.id, 'submit'), t('x.submittedIrn')); };
  const remove = async () => { if (act.ask(t('x.deleteAsk')) && await act.run('delete', () => px.inspDelete(r.id))) navigateTo('/proc/inspections'); };
  const fieldOf = { inspectionDate: ['in-date-i', t('x.inspectedOn')], result: ['in-result-i', t('x.result')], punchPoints: ['in-punch-i', t('x.newPunch')], comment: ['in-decide-comment-i', t('p.comment')] };
  return (
    <div data-testid="in-object" data-status={r.status} data-result={r.result}>
      <PageHeader id="in-h" title={<>{r.docNo} <StatusBadge status={XPD_TONE[r.status]} label={t(`x.is.${r.status}`)} />{r.irnNo && <> <StatusBadge status="APPROVED" label={r.irnNo} /></>}</>} meta={`${r.vendor} · ${r.projectCode}`} />
      <Related t={t} links={[{ to: '/proc/inspections', text: t('x.back'), testid: 'in-back' }, { to: `/proc/purchase-orders?id=${r.poId}`, text: r.poNo, testid: 'in-po' }, { to: `/proc/inspections?new=1&edit=${r.id}`, text: t('x.edit'), testid: 'in-edit', show: Boolean(can.edit) },
        ...(r.shipments ?? []).map((s) => ({ to: `/proc/shipments?id=${s.id}`, text: s.docNo, testid: `in-ship-${s.id}` })), { to: `/workflow/instance?id=${r.workflowInstanceId}`, text: t('x.approval'), testid: 'in-approval', show: Boolean(r.workflowInstanceId) }]} />
      <AsOf query={q} t={t} testid="in-asof" />
      <dl className="kv" data-testid="in-figures"><div><dt>{t('x.type')}</dt><dd>{r.typeLabel}</dd></div><div><dt>{t('x.mandatory')}</dt><dd>{r.mandatory ? t('x.yes') : t('x.no')}</dd></div><div><dt>{t('x.callDate')}</dt><dd>{fmtDate(r.callDate)}</dd></div><div><dt>{t('x.inspectedOn')}</dt><dd>{fmtDate(r.inspectionDate)}</dd></div>
        <div><dt>{t('x.inspector')}</dt><dd>{r.inspector ?? '—'}{r.agency ? ` · ${r.agency}` : ''}</dd></div><div><dt>{t('x.location')}</dt><dd>{r.location ?? '—'}</dd></div><div><dt>{t('x.result')}</dt><dd data-testid="in-result">{t(`x.r.${r.result}`)}</dd></div>{r.irnNo && <div><dt>{t('x.irn')}</dt><dd data-testid="in-irn">{r.irnNo} · {fmtDate(r.irnDate)}</dd></div>}</dl>
      {r.scope && <p className="pr-text" data-testid="in-scope">{r.scope}</p>}
      <Said t={t} act={act} fieldOf={fieldOf} fallback="in-h" testid="in" />
      {(r.lines ?? []).length > 0 && <Region label={t('x.lines')} testid="in-lines-region"><table className="data-table" data-testid="in-lines"><caption>{t('x.lines')}</caption><thead><tr><th scope="col">#</th><th scope="col">{t('x.item')}</th><th scope="col" className="num">{t('x.qty')}</th></tr></thead>
        <tbody>{r.lines.map((l) => <tr key={l.poLineId}><td>{l.lineNo}</td><th scope="row">{l.description}</th><td className="num">{fmtQty(l.qty)}</td></tr>)}</tbody></table></Region>}
      <Region label={t('x.punch')} testid="in-punch-region"><table className="data-table" data-testid="in-punch"><caption>{t('x.punch')} ({r.openPunch} {t('x.open')})</caption><thead><tr><th scope="col">#</th><th scope="col">{t('x.punchPoint')}</th><th scope="col">{t('x.severity')}</th><th scope="col">{t('x.status')}</th></tr></thead>
        <tbody>{r.punchPoints.length === 0 ? <tr><td colSpan={4} className="muted" data-testid="in-punch-none">{t('x.noPunch')}</td></tr> : r.punchPoints.map((p) => <tr key={p.no} data-testid="in-punch-row"><td>{p.no}</td><th scope="row" className="pr-text">{p.point}</th><td>{p.severity}</td><td>{p.status}</td></tr>)}</tbody></table></Region>
      {can.result && <section className="mdm-panel no-print pr-form" aria-labelledby="in-record-h" data-testid="in-record"><h2 id="in-record-h">{t('x.recordResult')}</h2>
        <div className="form-grid"><Field label={t('x.inspectedOn')} name="inspectionDate" error={act.error}><input id="in-date-i" type="date" max={today()} value={rf.inspectionDate} onChange={(ev) => setRes({ ...rf, inspectionDate: ev.target.value })} data-testid="in-date" /></Field>
          <Field label={t('x.result')} name="result" error={act.error}><select id="in-result-i" value={rf.result} onChange={(ev) => setRes({ ...rf, result: ev.target.value })} data-testid="in-result-select">{RESULTS.map((x) => <option key={x} value={x}>{t(`x.r.${x}`)}</option>)}</select></Field></div>
        <Field label={t('x.newPunch')} name="punchPoints" error={act.error}><textarea id="in-punch-i" className="pr-wide-input" rows={3} value={pp} maxLength={20000} onChange={(ev) => setPp(ev.target.value)} aria-describedby="in-punch-help" data-testid="in-punch-text" /></Field>
        <p className="muted" id="in-punch-help">{t('x.punchHelp')}</p>
        <div className="pr-actions pr-big"><Act t={t} act={act} k="result" label={t('x.saveResult')} onClick={record} testid="in-record-save" /></div></section>}
      <div className="pr-actions pr-big pr-form no-print">
        {can.submit && <Act t={t} act={act} k="submit" primary label={t('x.submitIrn')} onClick={submit} testid="in-submit" />}
        {can.withdraw && <Act t={t} act={act} k="withdraw" label={t('x.withdraw')} onClick={() => act.reason('withdraw')} testid="in-withdraw" />}
        {can.amend && <Act t={t} act={act} k="amend" label={t('x.reinspect')} onClick={() => act.reason('amend')} testid="in-amend" />}
        {can.cancel && <Act t={t} act={act} k="cancel" label={t('x.cancel')} onClick={() => act.reason('cancel')} testid="in-cancel" />}
        {can.delete && <Act t={t} act={act} k="delete" label={t('x.delete')} onClick={remove} testid="in-delete" />}
        {can.print && <Act t={t} act={act} k="print" label={t('x.print')} onClick={() => act.run('print', () => procFile(`/inspections/${r.id}/print`, { name: `${(r.irnNo ?? r.docNo).replaceAll('/', '-')}.pdf`, t }), t('cls.fileReady'))} testid="in-print" />}
      </div>
      <Why t={t} act={act} send={send} testid="in-reason-panel" titles={{ withdraw: t('x.withdraw'), amend: t('x.reinspect'), cancel: t('x.cancel') }} />
      {r.taskId && <Decide t={t} act={act} taskId={r.taskId} testid="in-decide" approveLabel={t('x.release')} />}
      <HistoryTable t={t} data={hq.data} testid="in-history" />
    </div>
  );
}

function InspForm({ t, editId, project0, po0 }) {
  const qc = useQueryClient();
  const eq = useQuery({ queryKey: ['proc', 'insp', editId], queryFn: () => px.insp(editId), enabled: Boolean(editId), retry: false }); const e = eq.data;
  const [projectId, setProjectId] = useState(project0 ? String(project0) : ''); const [orderId, setOrderId] = useState(po0 ? String(po0) : ''); const [f, setF] = useState(null); const [error, setError] = useState(null); const [busy, setBusy] = useState(false);
  usePageTitle(editId ? t('x.edit') : t('x.newInsp'));
  if (eq.error?.status === 403) return <NoPermission what={t('x.newInsp')} permission="proc.inspection.create" />;
  if (editId && eq.isPending) return <Skeleton label={t('x.newInsp')} rows={4} />;
  if (eq.isError) return <ErrorState error={eq.error} onRetry={eq.refetch} />;
  const form = f ?? { itype: e?.itype ?? 'FINAL', mandatory: e?.mandatory ?? true, callDate: e?.callDate ?? today(), inspector: e?.inspector ?? '', agency: e?.agency ?? '', location: e?.location ?? '', scope: e?.scope ?? '' }; const set = (k, v) => setF({ ...form, [k]: v });
  const body = () => ({ itype: form.itype, mandatory: form.mandatory, callDate: form.callDate, inspector: form.inspector || null, agency: form.agency || null, location: form.location || null, scope: form.scope || null });
  const save = async () => {
    if (busy) return;
    const found = checkInspection(form, { editing: Boolean(editId), orderId }); if (Object.keys(found).length) { setError(mineOf(t, found)); return; }
    setError(null); setBusy(true);
    try { const d = editId ? await px.inspUpdate(editId, { ...body(), rowVersion: e.rowVersion }) : await px.inspCreate({ poId: Number(orderId), ...body() }); await qc.invalidateQueries({ queryKey: ['proc'] }); navigateTo(`/proc/inspections?id=${d.id}`); } catch (x) { setError(errorInfo(x)); } finally { setBusy(false); }
  };
  const fieldOf = { projectId: ['inn-project-i', t('x.project')], poId: [projectId ? 'inn-order-i' : 'inn-project-i', t('x.order')], itype: ['inn-type-i', t('x.type')], callDate: ['inn-call-i', t('x.callDate')], inspector: ['inn-inspector-i', t('x.inspector')], agency: ['inn-agency-i', t('x.agency')], location: ['inn-location-i', t('x.location')], scope: ['inn-scope-i', t('x.scope')] };
  return (
    <section className="hr-cls bd-pages" aria-labelledby="inn-h" data-testid="proc-in-form"><PageHeader id="inn-h" title={editId ? t('x.edit') : t('x.newInsp')} subtitle={t('x.newInspHelp')} />
      <Related t={t} links={[{ to: '/proc/inspections', text: t('x.back'), testid: 'inn-back' }, { to: `/proc/inspections?id=${editId}`, text: e?.docNo ?? '', testid: 'inn-to-insp', show: Boolean(editId) }]} />
      {editId && <AsOf query={eq} t={t} testid="inn-asof" />}
      <form className="mdm-panel pr-form" onSubmit={(ev) => { ev.preventDefault(); save(); }} noValidate aria-labelledby="inn-h">
        <div className="form-grid">
          {editId ? <p data-testid="inn-order-read">{e.poNo} · {e.vendor}</p> : <ProjectOrder t={t} projectId={projectId} setProjectId={setProjectId} orderId={orderId} setOrderId={setOrderId} error={error} prefix="inn" />}
          <Field label={t('x.type')} name="itype" error={error}><select id="inn-type-i" value={form.itype} onChange={(ev) => set('itype', ev.target.value)} data-testid="inn-type">{['STAGE', 'FINAL', 'TPI'].map((x) => <option key={x} value={x}>{t(`x.t.${x}`)}</option>)}</select></Field>
          <Field label={t('x.callDate')} name="callDate" error={error}><input id="inn-call-i" type="date" value={form.callDate} onChange={(ev) => set('callDate', ev.target.value)} data-testid="inn-call" /></Field>
          <Field label={t('x.inspector')} name="inspector" error={error}><input id="inn-inspector-i" value={form.inspector} maxLength={80} onChange={(ev) => set('inspector', ev.target.value)} data-testid="inn-inspector" /></Field>
          <Field label={t('x.agency')} name="agency" error={error}><input id="inn-agency-i" value={form.agency} maxLength={120} onChange={(ev) => set('agency', ev.target.value)} data-testid="inn-agency" /></Field>
          <Field label={t('x.location')} name="location" error={error}><input id="inn-location-i" value={form.location} maxLength={160} onChange={(ev) => set('location', ev.target.value)} data-testid="inn-location" /></Field></div>
        <label className="pr-check"><input type="checkbox" checked={form.mandatory} onChange={(ev) => set('mandatory', ev.target.checked)} data-testid="inn-mandatory" /> {t('x.mandatory')}</label>
        <Field label={t('x.scope')} name="scope" error={error}><textarea id="inn-scope-i" className="pr-wide-input" rows={3} value={form.scope} maxLength={1000} onChange={(ev) => set('scope', ev.target.value)} data-testid="inn-scope" /></Field>
        <Summary t={t} error={error} fieldOf={fieldOf} fallback="inn-h" testid="inn-error" />
        <div className="pr-actions pr-big"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="inn-save">{busy ? t('cls.working') : t('x.save')}</button></div></form></section>
  );
}

export default function InspectionsPage() {
  const t = useT('proc'); usePageTitle(t('x.inspTitle')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  if (sp.get('new') === '1') return <InspForm key={sp.get('edit') ?? sp.get('po') ?? 'new'} t={t} editId={Number(sp.get('edit')) || null} project0={Number(sp.get('project')) || null} po0={Number(sp.get('po')) || null} />;
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="in-h" data-testid="proc-in"><Insp key={id} t={t} id={id} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="ins-h" data-testid="proc-in"><PageHeader id="ins-h" title={t('x.inspTitle')} subtitle={t('x.inspIntro')} />
      <Related t={t} links={[{ to: '/proc/inspections?new=1', text: t('x.newInsp'), testid: 'ins-new', show: perms.includes('proc.inspection.create') }, { to: '/proc/shipments', text: t('x.shipTitle'), testid: 'ins-ships' }, { to: '/proc/expediting', text: t('x.dashboard'), testid: 'ins-dash' }]} />
      <ListReport listCode="proc.inspections" endpoint="/proc/inspections" exportEndpoint="/ui/lists/proc.inspections/export" title={t('x.inspTitle')} session={session.data} rowHref={(r) => `/proc/inspections?id=${r.id}`} onOpen={(r) => navigateTo(`/proc/inspections?id=${r.id}`)}
        cardFields={['docNo', 'order', 'vendor', 'itype', 'call', 'result']} statusKey="status" empty={{ title: t('x.inspEmptyTitle'), text: t('x.inspEmptyBody') }} address /></section>
  );
}
