import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { Region, mineOf } from '../site/records-parts.jsx';
import { AsOf, whenIST } from '../bd/cls.js';
import { PHASE_TONE, REQ_TONE, fmtDate, pa, pl } from './api.js';
import { ExportButton } from './PlantParts.jsx';
import { Act, Decide, Related, Said, Tabs, Why, useAddress, usePlantAct } from './plant-cls.jsx';
import { checkHire } from './plant-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Equipment requisitions and the allocation desk (part 17.02, FR-01, FR-02): the list, the worklist of approved requisitions still to be met, and the requisition with the availability of the fleet for its period, the hire decision and the allocations made against it.
// P489: the list or the desk, and the list's search, sort and page, are kept in the address (Back from a requisition shows the same rows), as is the open tab of a requisition. Sending for approval
// and a hire decision are asked first; withdraw, cancel and amend say their reason on the page (never a browser prompt); a return or rejection needs a comment. The hire is checked first (a whole
// number up to what is still open, and why), linked to its field, and kept when the server refuses. Each view says when it was read; tables name their row; times are in IST.
function Availability({ t, r }) {
  const q = useQuery({ queryKey: ['plant', 'avail', r.classItemId, r.fromDate, r.toDate], queryFn: () => pa.availability({ classItemId: r.classItemId, fromDate: r.fromDate, toDate: r.toDate }), retry: false });
  if (q.isPending) return <Skeleton label={t('a.availability')} rows={3} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; if (!d.rows.length) return <p className="muted" data-testid="rq-avail-empty">{t('a.noFleet')}</p>;
  return (
    <Region label={t('a.availability')} testid="rq-avail-region"><table className="data-table" data-testid="rq-avail"><caption>{t('a.availabilityFor', { n: d.usable, from: fmtDate(d.fromDate), to: fmtDate(d.toDate) })}</caption><thead><tr><th scope="col">{t('assetCode')}</th><th scope="col">{t('make')}</th><th scope="col">{t('where')}</th><th scope="col">{t('a.free')}</th><th scope="col">{t('a.ready')}</th><th scope="col"><span className="sr-only">{t('a.allocate')}</span></th></tr></thead>
      <tbody>{d.rows.map((m) => <tr key={m.equipmentId} data-testid="rq-avail-row" data-usable={m.usable}><th scope="row" data-label={t('assetCode')}><Link to={`/plant/equipment?id=${m.equipmentId}`}>{m.assetCode}</Link></th><td data-label={t('make')}>{m.make} {m.model}{m.capacity ? ` · ${m.capacity}` : ''}</td><td data-label={t('where')}>{m.stateLabel}{m.project ? ` · ${m.project}${m.site ? `/${m.site}` : ''}` : ''}</td>
        <td data-label={t('a.free')}>{m.free ? t('a.yes') : t('a.busy', { d: m.conflict.docNo })}</td><td data-label={t('a.ready')}>{m.ready ? (m.lapsesDuring.length ? t('a.lapses') : t('a.yes')) : <span className="field-error">{m.problems.join('; ')}</span>}</td>
        <td>{m.usable && r.can.allocate && <span data-testid="rq-allocate"><Link className="btn" to={`/plant/allocations/new?requisitionId=${r.id}&equipmentId=${m.equipmentId}`} aria-label={`${t('a.allocate')} ${m.assetCode}`}>{t('a.allocate')}</Link></span>}</td></tr>)}</tbody></table></Region>
  );
}
function Requisition({ id }) {
  const t = useT('plant'); const q = useQuery({ queryKey: ['plant', 'req', id], queryFn: () => pa.req(id), retry: false }); const hq = useQuery({ queryKey: ['plant', 'req-history', id, q.data?.status], queryFn: () => pa.reqHistory(id), enabled: q.isSuccess, retry: false });
  const act = usePlantAct(); const [a, setA] = useAddress({ tab: 'details' }); const tab = ['details', 'desk', 'approvals'].includes(a.tab) ? a.tab : 'details'; const [hire, setHire] = useState({ qty: '1', reason: '' }); usePageTitle(t('a.reqTitle'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('a.reqTitle')} permission="plant.requisition.view" />; if (q.isPending) return <Skeleton label={t('a.reqTitle')} rows={4} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const x = q.data; const can = x.can;
  const send = async (action, reason) => { const r = await pa.reqAct(x.id, action, { reason }); act.setNote(t({ withdraw: 'withdrawn', cancel: 'cancelled', amend: 'amended' }[action])); act.stop(); return r ?? true; };
  const submit = () => { if (act.ask(t('a.submitAsk', { doc: x.docNo, n: x.qty, cls: x.class }))) act.run('submit', () => pa.reqAct(x.id, 'submit'), t('submitted')); };
  const goHire = async () => {
    const found = checkHire(hire, { open: x.openQty ?? 1000 }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    if (!act.ask(t('a.hireAsk', { n: Number(hire.qty), doc: x.docNo }))) return;
    if (await act.run('hire', () => pa.reqAct(x.id, 'hire', { qty: Number(hire.qty), reason: hire.reason.trim() }), t('a.hireSent'))) setHire({ qty: '1', reason: '' });
  };
  const print = () => act.run('print', () => pl.exportFile({}, `${x.docNo.replaceAll('/', '-')}.pdf`, `/requisitions/${x.id}/print`), t('cls.fileReady'));
  const fieldOf = { qty: ['rq-hire-qty-i', t('a.hireQty')], reason: ['rq-hire-reason-i', t('a.hireReason')], comment: ['rq-comment-i', t('comment')] };
  const history = hq.data ? [...hq.data.approvals.map((h) => ({ at: h.at, who: h.actor, what: `${h.event}${h.step_code ? ` (${h.step_code})` : ''}`, c: h.comment })), ...hq.data.audit.map((h) => ({ at: h.at, who: h.actor, what: h.action, c: h.reason }))].sort((p, q2) => String(p.at).localeCompare(String(q2.at))) : [];
  return (
    <div data-testid="rq-object" data-status={x.status} data-fulfilment={x.fulfilment ?? ''}>
      <PageHeader id="rq-h" title={<>{x.docNo} <StatusBadge status={REQ_TONE[x.status]} label={t(`rs.${x.status}`)} />{x.fulfilment && <> <StatusBadge status={x.fulfilment === 'FULFILLED' ? 'APPROVED' : 'IN_REVIEW'} label={t(`a.f.${x.fulfilment}`)} /></>}</>} subtitle={<>{x.qty} × {x.class} · {x.project}{x.site ? `/${x.site}` : ''}</>} />
      <Related t={t} links={[{ to: '/plant/requisitions', text: t('a.reqTitle'), testid: 'rq-back' }, { to: '/plant/allocations', text: t('a.allocTitle'), testid: 'rq-allocs' }, { to: '/plant/gantt', text: t('a.ganttTitle'), testid: 'rq-gantt' }]} testid="rq-related" />
      <AsOf query={q} t={t} testid="rq-asof" />
      <Said t={t} act={act} fieldOf={fieldOf} fallback="rq-h" testid="rq" />
      <Why t={t} act={act} titles={{ withdraw: t('withdraw'), cancel: t('cancel'), amend: t('amend') }} send={send} testid="rq-why" />
      <div className="pr-actions pr-big no-print">{can.edit && <Link to={`/plant/requisitions/new?id=${x.id}`} className="btn" data-testid="rq-edit">{t('edit')}</Link>}{can.submit && <Act t={t} act={act} k="submit" primary label={t('sendForApproval')} onClick={submit} testid="rq-submit" />}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('withdraw')} data-testid="rq-withdraw">{t('withdraw')}</button>}{can.cancel && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('cancel')} data-testid="rq-cancel">{t('cancel')}</button>}{can.amend && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('amend')} data-testid="rq-amend">{t('amend')}</button>}
        {can.print && <Act t={t} act={act} k="print" label={t('print')} onClick={print} testid="rq-print" />}</div>
      {x.approve && x.taskId && <Decide t={t} act={act} taskId={x.taskId} testid="rq" />}
      <Tabs tabs={['details', 'desk', 'approvals'].map((k) => [k, t(`a.tab.${k}`)])} value={tab} onChange={(k) => setA('tab', k)} label={t('a.reqTitle')} testid="rq-tab" />
      {tab === 'details' && <dl className="kv" data-testid="rq-details"><div><dt>{t('class')}</dt><dd>{x.class}</dd></div><div><dt>{t('capacity')}</dt><dd>{x.capacity ?? '—'}</dd></div><div><dt>{t('a.qty')}</dt><dd>{x.qty}</dd></div><div><dt>{t('a.period')}</dt><dd>{fmtDate(x.fromDate)} – {fmtDate(x.toDate)}</dd></div><div><dt>{t('a.purpose')}</dt><dd>{x.purpose}</dd></div><div><dt>{t('a.activity')}</dt><dd>{x.activity ?? '—'}</dd></div><div><dt>{t('a.priority')}</dt><dd>{x.priorityLabel}</dd></div><div><dt>{t('a.met')}</dt><dd data-testid="rq-met">{t('a.metHint', { a: x.allocated, h: x.hireQty, o: x.openQty })}</dd></div></dl>}
      {tab === 'desk' && <div data-testid="rq-desk">{x.status !== 'APPROVED' ? <p className="muted">{t('a.notApproved')}</p> : <>
        <Availability t={t} r={x} />
        {x.allocations.length > 0 && <Region label={t('a.allocationsOf')} testid="rq-allocations-region"><table className="data-table" data-testid="rq-allocations"><caption>{t('a.allocationsOf')}</caption><thead><tr><th scope="col">{t('a.allocation')}</th><th scope="col">{t('assetCode')}</th><th scope="col">{t('a.period')}</th><th scope="col">{t('a.where')}</th></tr></thead><tbody>{x.allocations.map((al) => <tr key={al.id}><th scope="row" data-label={t('a.allocation')}><Link to={`/plant/allocations?id=${al.id}`}>{al.docNo}</Link></th><td data-label={t('assetCode')}>{al.assetCode}</td><td data-label={t('a.period')}>{fmtDate(al.fromDate)} – {fmtDate(al.toDate)}</td><td data-label={t('a.where')}><StatusBadge status={al.status === 'APPROVED' ? PHASE_TONE[al.phase] : REQ_TONE[al.status]} label={al.status === 'APPROVED' ? t(`a.ph.${al.phase}`) : t(`rs.${al.status}`)} /></td></tr>)}</tbody></table></Region>}
        {can.hire && <form className="mdm-panel pr-form no-print" noValidate onSubmit={(e) => { e.preventDefault(); goHire(); }} aria-labelledby="rq-hire-h" data-testid="rq-hire"><h3 id="rq-hire-h">{t('a.hireTitle')}</h3><p className="muted">{t('a.hireHint')} {t('a.openN', { n: x.openQty })}</p><div className="form-grid"><Field label={t('a.hireQty')} name="qty" error={act.error}><input id="rq-hire-qty-i" type="number" inputMode="numeric" min="0" max={x.openQty} step="1" value={hire.qty} onChange={(ev) => setHire({ ...hire, qty: ev.target.value })} data-testid="rq-hire-qty" /></Field><Field label={t('a.hireReason')} name="reason" error={act.error}><textarea id="rq-hire-reason-i" rows={2} className="pl-wide" value={hire.reason} onChange={(ev) => setHire({ ...hire, reason: ev.target.value })} maxLength={500} data-testid="rq-hire-reason" /></Field></div>
          <div className="pr-actions pr-big"><Act t={t} act={act} k="hire" label={t('a.hireGo')} onClick={goHire} testid="rq-hire-go" /></div></form>}</>}</div>}
      {tab === 'approvals' && hq.data && <Region label={t('approvals')} testid="rq-history"><table className="data-table"><caption>{t('approvals')} <span className="muted">({t('istNote')})</span></caption><thead><tr><th scope="col">{t('when')}</th><th scope="col">{t('who')}</th><th scope="col">{t('event')}</th><th scope="col">{t('comment')}</th></tr></thead><tbody>{history.map((h, i) => <tr key={i}><th scope="row" data-label={t('when')}>{whenIST(h.at)}</th><td data-label={t('who')}>{h.who}</td><td data-label={t('event')}>{h.what}</td><td data-label={t('comment')}>{h.c ?? ''}</td></tr>)}</tbody></table></Region>}
    </div>
  );
}
function Desk({ t }) {
  const q = useQuery({ queryKey: ['plant', 'desk'], queryFn: () => pa.reqList({ 'filter[status]': 'APPROVED', pageSize: 100, sort: 'from' }), retry: false });
  if (q.isPending) return <Skeleton label={t('a.deskTitle')} rows={3} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const rows = (q.data.data ?? []).filter((r) => r.fulfilment !== 'FULFILLED'); const open = rows.reduce((s, r) => s + Number(r.openQty || 0), 0);
  if (!rows.length) return <><AsOf query={q} t={t} testid="rq-desk-asof" /><div className="mdm-panel" data-testid="rq-desk-empty"><h2>{t('a.deskEmptyTitle')}</h2><p className="muted">{t('a.deskEmptyBody')}</p></div></>;
  return (
    <><AsOf query={q} t={t} testid="rq-desk-asof" />
    <Region label={t('a.deskTitle')} testid="rq-desk-region"><table className="data-table" data-testid="rq-desk-list"><caption>{t('a.deskTitle')}</caption><thead><tr><th scope="col">{t('a.requisition')}</th><th scope="col">{t('class')}</th><th scope="col">{t('project')}</th><th scope="col">{t('a.period')}</th><th scope="col">{t('a.priority')}</th><th scope="col" className="num">{t('a.open')}</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.id} data-testid="rq-desk-row"><th scope="row" data-label={t('a.requisition')}><Link to={`/plant/requisitions?id=${r.id}&tab=desk`}>{r.docNo}</Link></th><td data-label={t('class')}>{r.class}{r.capacity ? ` · ${r.capacity}` : ''}</td><td data-label={t('project')}>{r.project}{r.site ? `/${r.site}` : ''}</td><td data-label={t('a.period')}>{fmtDate(r.fromDate)} – {fmtDate(r.toDate)}</td><td data-label={t('a.priority')}>{r.priorityLabel}</td><td className="num" data-label={t('a.open')}>{r.openQty}</td></tr>)}</tbody>
      {rows.length > 1 && <tfoot><tr data-testid="rq-desk-total"><th scope="row" colSpan={5}>{t('total')}</th><td className="num">{open}</td></tr></tfoot>}</table></Region></>
  );
}
export default function RequisitionsPage() {
  const t = useT('plant'); usePageTitle(t('a.reqTitle')); const [a, set] = useAddress({ id: '', view: 'list' }); const id = Number(a.id) || null; const session = useSession(); const perms = session.data?.permissions ?? []; const view = a.view === 'desk' ? 'desk' : 'list';
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="rq-h" data-testid="plant-rq"><Requisition key={id} id={id} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="rql-h" data-testid="plant-rq-list"><PageHeader id="rql-h" title={t('a.reqTitle')} subtitle={t('a.reqIntro')} />
      <Related t={t} links={[{ to: '/plant/requisitions/new', text: t('a.reqNew'), testid: 'rql-new', show: perms.includes('plant.requisition.create') }, { to: '/plant/gantt', text: t('a.ganttTitle'), testid: 'rql-gantt' }, { to: '/plant/allocations', text: t('a.allocTitle'), testid: 'rql-allocs' }]} testid="rql-related" />
      <div className="pr-actions pr-big no-print"><ExportButton query={{}} name="requisitions.csv" path="/requisitions/export" testId="rq-export" /></div>
      <Tabs tabs={['list', 'desk'].map((k) => [k, t(`a.view.${k}`)])} value={view} onChange={(k) => set('view', k)} label={t('a.reqTitle')} testid="rq-view" />
      {view === 'desk' ? <Desk t={t} /> : <ListReport listCode="plant.requisitions" endpoint="/plant/requisitions" title={t('a.reqTitle')} session={session.data} address rowHref={(r) => `/plant/requisitions?id=${r.id}`} onOpen={(r) => navigateTo(`/plant/requisitions?id=${r.id}`)} cardFields={['docNo', 'class', 'project', 'status']} statusKey="status" dateKey="created" empty={{ title: t('a.reqEmptyTitle'), text: t('a.reqEmptyBody') }} />}
    </section>
  );
}
