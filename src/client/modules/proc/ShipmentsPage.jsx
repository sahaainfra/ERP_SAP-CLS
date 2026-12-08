import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { SHIP_TONE, addDays, fmtDate, fmtQty, procFile, px, today } from './api.js';
import { ProjectOrder } from './XpdParts.jsx';
import { useSearch } from '../site/parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { AsOf, useAct, whenIST } from '../bd/cls.js';
import { Region, Summary, mineOf } from '../site/records-parts.jsx';
import { checkDispatch, checkShipment, checkTrack } from './proc-checks.js';
import { Act, Related, Said, Why } from './proc-parts.jsx';

// Shipments tracker (part 15.07, FR-03, FR-04): a consignment against an order with the transporter, LR or bill of lading, e-way bill, packing list and (for over-dimensional cargo) the permit; dispatch is cleared by the inspection release note where inspection is
// mandatory (CP-PROC-07); tracking events move the ETA and the plan is worked out again; the dispatch and delivery go to the gate entry.
// P432: the list keeps its search, sort and page in the address and comes back to the same rows; the shipment says when it was read; the dispatch is checked first (the arrival given and not before
// the dispatch, the LR or bill of lading on the shipment) and a refusal of the clearance is said with the field it concerns; a tracking event needs a place, note or new arrival; delivering and
// deleting are asked first and cancelling asks the reason on the page; the form checks the order, lengths, the permit of an over-dimensional consignment (valid to on or after the arrival) and each
// quantity against the line's balance, with the total to ship in the table foot; lines and events have row headers and events are India time; lateness is said in words. The clearance stays the server's.
function Ship({ t, id }) {
  const q = useQuery({ queryKey: ['proc', 'ship', id], queryFn: () => px.ship(id), retry: false });
  const act = useAct('proc'); const [d, setD] = useState({ dispatchedOn: today(), eta: '' }); const [tr, setTr] = useState({ location: '', note: '', eta: '' });
  usePageTitle(t('x.shipTitle'));
  if (q.error?.status === 403) return <NoPermission what={t('x.shipTitle')} permission="proc.shipment.view" />;
  if (q.isPending) return <Skeleton label={t('x.shipTitle')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const r = q.data; const can = r.can; const eta = d.eta || r.eta || '';
  const send = async (action, reason) => { const x = await px.shipAct(r.id, action, { reason }); act.setNote(t('x.cancelled')); return x ?? true; };
  const dispatch = () => {
    const found = checkDispatch({ dispatchedOn: d.dispatchedOn, eta }, { hasLr: Boolean(r.lrNo || r.blNo) });
    if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    act.run('dispatch', () => px.shipAct(r.id, 'dispatch', { dispatchedOn: d.dispatchedOn, eta: eta || undefined }), t('x.dispatched'));
  };
  const track = async () => {
    const found = checkTrack(tr); if (Object.keys(found).length) { act.setError(mineOf(t, Object.fromEntries(Object.entries(found).map(([k, v]) => [`track.${k}`, v])))); return; }
    if (await act.run('track', () => px.shipAct(r.id, 'track', { location: tr.location || null, note: tr.note || null, eta: tr.eta || undefined }), t('x.tracked'))) setTr({ location: '', note: '', eta: '' });
  };
  const deliver = () => { if (act.ask(t('x.deliverAsk', { no: r.docNo }))) act.run('deliver', () => px.shipAct(r.id, 'deliver', {}), t('x.delivered')); };
  const remove = async () => { if (act.ask(t('x.deleteAsk')) && await act.run('delete', () => px.shipDelete(r.id))) navigateTo('/proc/shipments'); };
  const fieldOf = { dispatchedOn: ['sh-date-i', t('x.dispatchedOn')], eta: ['sh-eta-i', t('x.eta')], lrNo: ['sh-figures', t('x.lr')], 'track.location': ['sh-where-i', t('x.where')], 'track.note': ['sh-track-note-i', t('x.note')], 'track.eta': ['sh-new-eta-i', t('x.newEta')] };
  const total = r.lines.reduce((s, l) => s + Number(l.qty ?? 0), 0);
  return (
    <div data-testid="sh-object" data-status={r.status} data-clearance={r.clearance}>
      <PageHeader id="sh-h" title={<>{r.docNo} <StatusBadge status={SHIP_TONE[r.status]} label={t(`x.sh.${r.status}`)} />{r.isOdc && <> <StatusBadge status="RETURNED" label={t('x.odc')} /></>}</>} meta={`${r.vendor} · ${r.projectCode}`} />
      <Related t={t} links={[{ to: '/proc/shipments', text: t('x.back'), testid: 'sh-back' }, { to: `/proc/purchase-orders?id=${r.poId}`, text: r.poNo, testid: 'sh-po' }, { to: `/proc/shipments?new=1&edit=${r.id}`, text: t('x.edit'), testid: 'sh-edit', show: Boolean(can.edit) }, { to: '/proc/inspections', text: t('x.inspTitle'), testid: 'sh-insps' }]} />
      <AsOf query={q} t={t} testid="sh-asof" />
      <dl className="kv" id="sh-figures" tabIndex={-1} data-testid="sh-figures"><div><dt>{t('x.transporter')}</dt><dd>{r.transporter ?? '—'}</dd></div><div><dt>{t('x.vehicle')}</dt><dd>{r.vehicleNo ?? '—'}</dd></div><div><dt>{t('x.lr')}</dt><dd data-testid="sh-lr">{r.lrNo ?? r.blNo ?? '—'}</dd></div><div><dt>{t('x.eway')}</dt><dd>{r.ewayBillNo ?? '—'}</dd></div><div><dt>{t('x.packages')}</dt><dd>{r.packages}</dd></div>
        <div><dt>{t('x.dispatchedOn')}</dt><dd>{fmtDate(r.dispatchedOn)}</dd></div><div><dt>{t('x.eta')}</dt><dd data-testid="sh-eta">{fmtDate(r.eta)}</dd></div><div><dt>{t('x.requiredOnSite')}</dt><dd data-testid="sh-late">{fmtDate(r.requiredOnSite)}{r.lateBy > 0 ? <> <StatusBadge status="REJECTED" label={t('x.lateBy', { n: r.lateBy })} /></> : r.requiredOnSite ? ` · ${t('o.onTrack')}` : ''}</dd></div>
        <div><dt>{t('x.clearance')}</dt><dd data-testid="sh-clearance">{t(`x.c.${r.clearance}`)}{r.irnNo ? ` · ${r.irnNo}` : ''}</dd></div>{r.isOdc && <div><dt>{t('x.odcPermit')}</dt><dd>{r.odcPermitNo} · {t('x.validTo')} {fmtDate(r.odcValidTo)}{r.odcDimensions ? ` · ${r.odcDimensions}` : ''}</dd></div>}</dl>
      {r.packingList && <p className="pr-text">{r.packingList}</p>}
      <Said t={t} act={act} fieldOf={fieldOf} fallback="sh-h" testid="sh" />
      <Region label={t('x.lines')} testid="sh-lines-region"><table className="data-table" data-testid="sh-lines"><caption>{t('x.lines')}</caption><thead><tr><th scope="col">#</th><th scope="col">{t('x.item')}</th><th scope="col" className="num">{t('x.qty')}</th></tr></thead>
        <tbody>{r.lines.length === 0 ? <tr><td colSpan={3} className="muted" data-testid="sh-lines-none">{t('cls.none')}</td></tr> : r.lines.map((l) => <tr key={l.poLineId} data-testid="sh-line"><td>{l.lineNo}</td><th scope="row">{l.description}</th><td className="num">{fmtQty(l.qty)} {l.uom}</td></tr>)}</tbody>
        {r.lines.length > 0 && <tfoot><tr><th scope="row" colSpan={2}>{t('cls.total')}</th><td className="num" data-testid="sh-total">{fmtQty(total)}</td></tr></tfoot>}</table></Region>
      {can.dispatch && <section className="mdm-panel no-print pr-form" aria-labelledby="sh-dispatch-h" data-testid="sh-dispatch"><h2 id="sh-dispatch-h">{t('x.dispatch')}</h2><p className="muted">{t('x.dispatchHelp')}</p>
        <div className="form-grid"><Field label={t('x.dispatchedOn')} name="dispatchedOn" error={act.error}><input id="sh-date-i" type="date" value={d.dispatchedOn} onChange={(ev) => setD({ ...d, dispatchedOn: ev.target.value })} data-testid="sh-date" /></Field><Field label={t('x.eta')} name="eta" error={act.error}><input id="sh-eta-i" type="date" value={eta} onChange={(ev) => setD({ ...d, eta: ev.target.value })} data-testid="sh-eta-input" /></Field></div>
        <div className="pr-actions pr-big"><Act t={t} act={act} k="dispatch" primary label={t('x.dispatchGo')} onClick={dispatch} testid="sh-dispatch-go" /></div></section>}
      {can.track && <section className="mdm-panel no-print pr-form" aria-labelledby="sh-track-h" data-testid="sh-track"><h2 id="sh-track-h">{t('x.track')}</h2>
        <div className="form-grid"><Field label={t('x.where')} name="track.location" error={act.error}><input id="sh-where-i" value={tr.location} maxLength={120} onChange={(ev) => setTr({ ...tr, location: ev.target.value })} data-testid="sh-where" /></Field><Field label={t('x.newEta')} name="track.eta" error={act.error}><input id="sh-new-eta-i" type="date" min={addDays(0)} value={tr.eta} onChange={(ev) => setTr({ ...tr, eta: ev.target.value })} data-testid="sh-new-eta" /></Field>
          <Field label={t('x.note')} name="track.note" error={act.error}><input id="sh-track-note-i" value={tr.note} maxLength={300} onChange={(ev) => setTr({ ...tr, note: ev.target.value })} data-testid="sh-track-note" /></Field></div>
        <div className="pr-actions pr-big"><Act t={t} act={act} k="track" label={t('x.addEvent')} onClick={track} testid="sh-track-go" />
          {can.deliver && <Act t={t} act={act} k="deliver" primary label={t('x.deliver')} onClick={deliver} testid="sh-deliver" />}</div></section>}
      {(r.events ?? []).length > 0 ? <Region label={t('x.events')} testid="sh-events-region"><table className="data-table" data-testid="sh-events"><caption>{t('x.events')}</caption><thead><tr><th scope="col">{t('x.when')}</th><th scope="col">{t('x.where')}</th><th scope="col">{t('x.note')}</th><th scope="col">{t('x.eta')}</th></tr></thead>
        <tbody>{r.events.map((e) => <tr key={e.id} data-testid="sh-event"><th scope="row">{whenIST(e.at)}</th><td>{e.location ?? ''}</td><td className="pr-text">{e.note ?? ''}</td><td>{fmtDate(e.etaAfter)}</td></tr>)}</tbody></table></Region>
        : <section aria-labelledby="sh-events-h" data-testid="sh-events-none"><h2 id="sh-events-h">{t('x.events')}</h2><p className="muted">{t('cls.none')}</p></section>}
      <div className="pr-actions pr-big pr-form no-print">
        {can.cancel && <Act t={t} act={act} k="cancel" label={t('x.cancel')} onClick={() => act.reason('cancel')} testid="sh-cancel" />}
        {can.delete && <Act t={t} act={act} k="delete" label={t('x.delete')} onClick={remove} testid="sh-delete" />}
        {can.print && <Act t={t} act={act} k="print" label={t('x.print')} onClick={() => act.run('print', () => procFile(`/shipments/${r.id}/print`, { name: `${r.docNo.replaceAll('/', '-')}.pdf`, t }), t('cls.fileReady'))} testid="sh-print" />}
      </div>
      <Why t={t} act={act} send={send} testid="sh-reason-panel" titles={{ cancel: t('x.cancel') }} />
    </div>
  );
}

function ShipForm({ t, editId, project0, po0 }) {
  const qc = useQueryClient();
  const eq = useQuery({ queryKey: ['proc', 'ship', editId], queryFn: () => px.ship(editId), enabled: Boolean(editId), retry: false }); const e = eq.data;
  const [projectId, setProjectId] = useState(project0 ? String(project0) : ''); const [orderId, setOrderId] = useState(po0 ? String(po0) : ''); const [f, setF] = useState(null); const [qty, setQty] = useState(null); const [error, setError] = useState(null); const [busy, setBusy] = useState(false);
  const oq = useQuery({ queryKey: ['proc', 'xpd-orders', projectId], queryFn: () => px.orders(projectId), enabled: Boolean(projectId) && !editId, retry: false });
  usePageTitle(editId ? t('x.edit') : t('x.newShip'));
  if (eq.error?.status === 403) return <NoPermission what={t('x.newShip')} permission="proc.shipment.create" />;
  if (editId && eq.isPending) return <Skeleton label={t('x.newShip')} rows={4} />;
  if (eq.isError) return <ErrorState error={eq.error} onRetry={eq.refetch} />;
  const form = f ?? { transporter: e?.transporter ?? '', vehicleNo: e?.vehicleNo ?? '', lrNo: e?.lrNo ?? '', blNo: e?.blNo ?? '', ewayBillNo: e?.ewayBillNo ?? '', packages: e?.packages ?? 1, packingList: e?.packingList ?? '', eta: e?.eta ?? '', isOdc: e?.isOdc ?? false, odcPermitNo: e?.odcPermitNo ?? '', odcValidTo: e?.odcValidTo ?? '', odcDimensions: e?.odcDimensions ?? '' };
  const q = qty ?? (e ? Object.fromEntries(e.lines.map((l) => [l.poLineId, String(l.qty)])) : {}); const set = (k, v) => setF({ ...form, [k]: v });
  const body = () => ({ transporter: form.transporter || null, vehicleNo: form.vehicleNo || null, lrNo: form.lrNo || null, blNo: form.blNo || null, ewayBillNo: form.ewayBillNo || null, packages: Number(form.packages) || 0, packingList: form.packingList || null, eta: form.eta || null, isOdc: form.isOdc, odcPermitNo: form.odcPermitNo || null, odcValidTo: form.odcValidTo || null, odcDimensions: form.odcDimensions || null, lines: Object.entries(q).filter(([, v]) => Number(v) > 0).map(([k, v]) => ({ poLineId: Number(k), qty: Number(v) })) });
  const lines = (oq.data?.orders ?? []).find((o) => String(o.id) === String(orderId))?.lines ?? [];
  const save = async () => {
    if (busy) return;
    const balance = Object.fromEntries(lines.map((l) => [l.id, Number(l.balance)]));
    const found = checkShipment(form, q, { editing: Boolean(editId), orderId, balance }); if (Object.keys(found).length) { setError(mineOf(t, found)); return; }
    setError(null); setBusy(true);
    try { const d = editId ? await px.shipUpdate(editId, { ...body(), rowVersion: e.rowVersion }) : await px.shipCreate({ poId: Number(orderId), ...body() }); await qc.invalidateQueries({ queryKey: ['proc'] }); navigateTo(`/proc/shipments?id=${d.id}`); } catch (x) { setError(errorInfo(x)); } finally { setBusy(false); }
  };
  const text = (k, label, max, tid) => <Field label={label} name={k} error={error}><input id={`shn-${k}-i`} value={form[k]} maxLength={max} onChange={(ev) => set(k, ev.target.value)} data-testid={tid} /></Field>;
  const fieldOf = { projectId: ['shn-project-i', t('x.project')], poId: [projectId ? 'shn-order-i' : 'shn-project-i', t('x.order')], ...Object.fromEntries([['transporter', t('x.transporter')], ['vehicleNo', t('x.vehicle')], ['lrNo', t('x.lr')], ['blNo', t('x.bl')], ['ewayBillNo', t('x.eway')], ['odcPermitNo', t('x.odcPermit')], ['odcDimensions', t('x.dimensions')]].map(([k, l]) => [k, [`shn-${k}-i`, l]])),
    eta: ['shn-eta-i', t('x.eta')], odcValidTo: ['shn-valid-i', t('x.validTo')], packages: ['shn-packages-i', t('x.packages')], packingList: ['shn-packing-i', t('x.packingList')], ...Object.fromEntries(lines.map((l) => [`lines.${l.id}.qty`, [`shn-qty-${l.id}`, `${l.lineNo}. ${l.description}`]])) };
  return (
    <section className="hr-cls bd-pages" aria-labelledby="shn-h" data-testid="proc-sh-form"><PageHeader id="shn-h" title={editId ? t('x.edit') : t('x.newShip')} subtitle={t('x.newShipHelp')} />
      <Related t={t} links={[{ to: '/proc/shipments', text: t('x.back'), testid: 'shn-back' }, { to: `/proc/shipments?id=${editId}`, text: e?.docNo ?? '', testid: 'shn-to-ship', show: Boolean(editId) }]} />
      {editId && <AsOf query={eq} t={t} testid="shn-asof" />}
      <form className="mdm-panel pr-form" onSubmit={(ev) => { ev.preventDefault(); save(); }} noValidate aria-labelledby="shn-h">
        <div className="form-grid">
          {editId ? <p data-testid="shn-order-read">{e.poNo} · {e.vendor}</p> : <ProjectOrder t={t} projectId={projectId} setProjectId={setProjectId} orderId={orderId} setOrderId={setOrderId} error={error} prefix="shn">{(order) => <OrderLines t={t} order={order} q={q} setQty={setQty} error={error} />}</ProjectOrder>}
          {text('transporter', t('x.transporter'), 120, 'shn-transporter')}{text('vehicleNo', t('x.vehicle'), 30, 'shn-vehicle')}{text('lrNo', t('x.lr'), 60, 'shn-lr')}{text('blNo', t('x.bl'), 60, 'shn-bl')}{text('ewayBillNo', t('x.eway'), 30, 'shn-eway')}
          <Field label={t('x.packages')} name="packages" error={error}><input id="shn-packages-i" type="number" inputMode="numeric" min="0" value={form.packages} onChange={(ev) => set('packages', ev.target.value)} data-testid="shn-packages" /></Field>
          <Field label={t('x.eta')} name="eta" error={error}><input id="shn-eta-i" type="date" value={form.eta} onChange={(ev) => set('eta', ev.target.value)} data-testid="shn-eta" /></Field></div>
        <Field label={t('x.packingList')} name="packingList" error={error}><textarea id="shn-packing-i" className="pr-wide-input" rows={2} value={form.packingList} maxLength={1000} onChange={(ev) => set('packingList', ev.target.value)} data-testid="shn-packing" /></Field>
        <label className="pr-check"><input type="checkbox" checked={form.isOdc} onChange={(ev) => set('isOdc', ev.target.checked)} data-testid="shn-odc" /> {t('x.odcCargo')}</label>
        {form.isOdc && <div className="form-grid" data-testid="shn-odc-fields">{text('odcPermitNo', t('x.odcPermit'), 60, 'shn-permit')}<Field label={t('x.validTo')} name="odcValidTo" error={error}><input id="shn-valid-i" type="date" value={form.odcValidTo} onChange={(ev) => set('odcValidTo', ev.target.value)} data-testid="shn-valid" /></Field>{text('odcDimensions', t('x.dimensions'), 200, 'shn-dimensions')}</div>}
        <Summary t={t} error={error} fieldOf={fieldOf} fallback="shn-h" testid="shn-error" />
        <div className="pr-actions pr-big"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="shn-save">{busy ? t('cls.working') : t('x.save')}</button></div></form></section>
  );
}

/** The lines of the chosen order with what is left on each and the quantity to ship; the foot adds them up. */
function OrderLines({ t, order, q, setQty, error }) {
  if (!order) return null;
  const ls = order.lines;
  const total = ls.reduce((s, l) => s + (Number(q[l.id]) > 0 ? Number(q[l.id]) : 0), 0);
  return (
    <div style={{ gridColumn: '1 / -1' }}><Region label={t('x.lines')} testid="shn-lines-region"><table className="data-table pr-form" data-testid="shn-lines"><caption>{t('x.lines')}</caption><thead><tr><th scope="col">#</th><th scope="col">{t('x.item')}</th><th scope="col" className="num">{t('x.balance')}</th><th scope="col">{t('x.qty')}</th></tr></thead>
      <tbody>{ls.map((l) => <tr key={l.id} data-testid="shn-line"><td>{l.lineNo}</td><th scope="row">{l.description}</th><td className="num">{fmtQty(l.balance)} {l.uom}</td><td><input id={`shn-qty-${l.id}`} className="pr-cell" type="number" inputMode="decimal" min="0" step="0.001" max={l.balance} value={q[l.id] ?? ''} onChange={(ev) => setQty({ ...q, [l.id]: ev.target.value })} aria-label={`${l.description} · ${t('x.qty')}`} aria-invalid={Boolean(error?.fields?.[`lines.${l.id}.qty`])} data-testid="shn-qty" /></td></tr>)}</tbody>
      <tfoot><tr><th scope="row" colSpan={3}>{t('x.toShip')}</th><td className="num" data-testid="shn-total">{fmtQty(total)}</td></tr></tfoot></table></Region></div>
  );
}

export default function ShipmentsPage() {
  const t = useT('proc'); usePageTitle(t('x.shipTitle')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  if (sp.get('new') === '1') return <ShipForm key={sp.get('edit') ?? sp.get('po') ?? 'new'} t={t} editId={Number(sp.get('edit')) || null} project0={Number(sp.get('project')) || null} po0={Number(sp.get('po')) || null} />;
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="sh-h" data-testid="proc-sh"><Ship key={id} t={t} id={id} /></section>;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="shs-h" data-testid="proc-sh"><PageHeader id="shs-h" title={t('x.shipTitle')} subtitle={t('x.shipIntro')} />
      <Related t={t} links={[{ to: '/proc/shipments?new=1', text: t('x.newShip'), testid: 'shs-new', show: perms.includes('proc.shipment.create') }, { to: '/proc/inspections', text: t('x.inspTitle'), testid: 'shs-insps' }, { to: '/proc/expediting', text: t('x.dashboard'), testid: 'shs-dash' }]} />
      <ListReport listCode="proc.shipments" endpoint="/proc/shipments" exportEndpoint="/ui/lists/proc.shipments/export" title={t('x.shipTitle')} session={session.data} rowHref={(r) => `/proc/shipments?id=${r.id}`} onOpen={(r) => navigateTo(`/proc/shipments?id=${r.id}`)}
        cardFields={['docNo', 'order', 'vendor', 'transporter', 'eta']} statusKey="status" empty={{ title: t('x.shipEmptyTitle'), text: t('x.shipEmptyBody') }} address /></section>
  );
}
