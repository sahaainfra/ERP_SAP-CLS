import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { OfflineNotice, useOnline } from '../inv/GateParts.jsx';
import { Region, mineOf } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { fmtDate, fmtQty, fmtRs, fu, pl } from './api.js';
import { Act, Related, Said, Why, useAddress, usePlantAct } from './plant-cls.jsx';
import { checkReceipt, checkTank } from './plant-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Fuel stores (part 17.04, FR-01): tanks, bowsers and fuel cards with their book stock; fuel is received into a tank against an approved goods receipt (16.03) or bought at a pump on petty cash, and a wrong receipt is cancelled with a reason.
// P501: the tank being received into is kept in the address (a link or a reload opens the same form). Saving and receiving are never greyed out: the code, name, capacity and opening stock of a tank,
// and the litres, day, bill or goods receipt and rate of a receipt are checked first and said in a summary linked to each field, every value kept; a receipt is asked first with its litres, tank and
// day, and the room left in the tank today is said. Without a signal nothing is sent and the page says so. Setting up a tank and cancelling a receipt are offered only to those who may (the server
// still decides); a cancellation asks its reason on the page, never in a browser prompt, and a refusal (the fuel already issued) is said. The book stock, rates and dips are the server's.
const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const TANK = { code: '', name: '', type: 'TANK', fuelType: 'DIESEL', projectId: '', siteId: '', capacity: '', openingLitres: '', openingRate: '' };
const RECEIPT = () => ({ source: 'PUMP', litres: '', rate: '', billNo: '', pettyRef: '', grnNo: '', receiptDate: today() });
const tankFields = (t) => ({ code: ['ft-code-i', t('f.code')], name: ['ft-name-i', t('f.name')], capacity: ['ft-capacity-i', t('f.capacity')], openingLitres: ['ft-opening-i', t('f.openingLitres')], openingRate: ['ft-rate-i', t('f.openingRate')], projectId: ['ft-project-i', t('project')], siteId: ['ft-site-i', t('site')], type: ['ft-type-i', t('f.type')] });
const rcvFields = (t) => ({ litres: ['ft-litres-i', t('f.litres')], receiptDate: ['ft-rdate-i', t('date')], grnNo: ['ft-grn-i', t('f.grnNo')], billNo: ['ft-bill-i', t('f.billNo')], rate: ['ft-rate-in-i', t('f.rateLitre')], pettyRef: ['ft-petty-i', t('f.pettyRef')], source: ['ft-source-i', t('f.source')] });
export default function FuelTanksPage() {
  const t = useT('plant'); usePageTitle(t('f.tanksTitle')); const online = useOnline(); const session = useSession(); const perms = session.data?.permissions ?? [];
  const [a, setA] = useAddress({ receive: '', form: '' });
  const q = useQuery({ queryKey: ['plant', 'fuel-tanks'], queryFn: () => fu.list('/fuel/tanks', { pageSize: 100 }), retry: false });
  const rq = useQuery({ queryKey: ['plant', 'fuel-receipts'], queryFn: () => fu.receipts({}), retry: false, enabled: q.isSuccess });
  const configure = perms.includes('plant.fuel.configure');
  const oq = useQuery({ queryKey: ['plant', 'options'], queryFn: pl.options, retry: false, enabled: configure });
  const act = usePlantAct(); const [f, setF] = useState(TANK); const [r, setR] = useState(RECEIPT); const set = (k, v) => setF((s) => ({ ...s, [k]: v })); const setr = (k, v) => setR((s) => ({ ...s, [k]: v }));
  if (q.error?.status === 403) return <NoPermission what={t('f.tanksTitle')} permission="plant.fuel.receive" />; if (q.isPending) return <Skeleton label={t('f.tanksTitle')} rows={4} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const tanks = q.data.data ?? []; const rcv = tanks.find((x) => String(x.id) === a.receive && x.can.receive) ?? null; const sites = (oq.data?.sites ?? []).filter((s) => !f.projectId || String(s.projectId) === String(f.projectId));
  const room = rcv && rcv.capacity > 0 ? Math.max(0, rcv.capacity - rcv.bookLitres) : null;
  const offline = () => { act.setError({ form: t('f.offline') }); return false; };
  const create = async () => {
    const found = checkTank(f); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; } if (!online) { offline(); return; }
    const d = await act.run('create', () => fu.tankCreate({ code: f.code.trim(), name: f.name.trim(), type: f.type, fuelType: f.fuelType, projectId: f.projectId ? Number(f.projectId) : null, siteId: f.siteId ? Number(f.siteId) : null, capacity: Number(f.capacity || 0), openingLitres: Number(f.openingLitres || 0), openingRate: Number(f.openingRate || 0) }), t('f.tankCreated'));
    if (d) { setA('form', ''); setF(TANK); }
  };
  const receive = async () => {
    const found = checkReceipt(r, { today: today(), openingDate: rcv.openingDate, room }); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; } if (!online) { offline(); return; }
    if (!act.ask(t('f.receiveAsk', { l: r.litres, tank: rcv.code, day: fmtDate(r.receiptDate) }))) return;
    const d = await act.run('receive', () => fu.receive(rcv.id, { source: r.source, litres: Number(r.litres), rate: r.source === 'GRN' || r.rate === '' ? null : Number(r.rate), billNo: r.source === 'PUMP' ? r.billNo.trim() || null : null, pettyRef: r.source === 'PUMP' ? r.pettyRef.trim() || null : null, grnNo: r.source === 'GRN' ? r.grnNo.trim() || null : null, receiptDate: r.receiptDate }), t('f.received'));
    if (d) { setA('receive', ''); setR(RECEIPT()); }
  };
  const openReceive = (x) => { act.setError(null); act.setNote(null); setR(RECEIPT()); setA('receive', String(x.id)); };
  const cancelReceipt = async (action, reason) => { const d = await fu.cancelReceipt(action.slice(7), reason); act.setNote(t('f.receiptCancelled')); act.stop(); return d ?? true; };
  const req = <span aria-hidden="true" className="muted"> *</span>;
  const receipts = rq.data ?? [];
  return (
    <section className="hr-cls bd-pages" aria-labelledby="ft-h" data-testid="plant-fuel-tanks"><PageHeader id="ft-h" title={t('f.tanksTitle')} subtitle={t('f.tanksIntro')} />
      <Related t={t} links={[{ to: '/plant/fuel-issues', text: t('f.issuesTitle'), testid: 'ft-issues' }, { to: '/plant/fuel-dip', text: t('f.dipTitle'), testid: 'ft-dip', show: perms.includes('plant.fuel.dip') }, { to: '/plant/fuel-reports', text: t('f.reportsTitle'), testid: 'ft-reports', show: perms.includes('plant.fuel.report') }, { to: '/plant/fuel-anomalies', text: t('f.anomaliesTitle'), testid: 'ft-anomalies', show: perms.includes('plant.fuel.report') }]} testid="ft-related" />
      <AsOf query={q} t={t} testid="ft-asof" />
      <OfflineNotice t={() => t('f.offline')} on={online} />
      <Said t={t} act={act} fieldOf={a.receive ? rcvFields(t) : tankFields(t)} fallback="ft-h" testid="ft" />
      <Why t={t} act={act} titles={Object.fromEntries(receipts.map((x) => [`cancel-${x.id}`, t('f.cancelReceipt', { doc: x.docNo })]))} send={cancelReceipt} testid="ft-why" />
      {configure && <div className="pr-actions pr-big no-print"><button type="button" className="btn btn-primary" onClick={() => setA('form', a.form ? '' : '1')} aria-expanded={Boolean(a.form)} aria-controls={a.form ? 'ft-form' : undefined} data-testid="ft-new">{t('f.newTank')}</button></div>}
      {configure && a.form && <form id="ft-form" className="mdm-panel pr-form" noValidate onSubmit={(e) => { e.preventDefault(); create(); }} aria-labelledby="ft-form-h" data-testid="ft-form"><h2 id="ft-form-h">{t('f.newTank')}</h2><p className="muted small">{t('requiredNote')}</p><div className="form-grid">
        <Field label={<>{t('f.code')}{req}</>} name="code" error={act.error}><input id="ft-code-i" value={f.code} onChange={(ev) => set('code', ev.target.value)} maxLength={30} aria-required="true" data-testid="ft-code" /></Field>
        <Field label={<>{t('f.name')}{req}</>} name="name" error={act.error}><input id="ft-name-i" value={f.name} onChange={(ev) => set('name', ev.target.value)} maxLength={120} aria-required="true" data-testid="ft-name" /></Field>
        <Field label={t('f.type')} name="type" error={act.error}><select id="ft-type-i" value={f.type} onChange={(ev) => set('type', ev.target.value)} data-testid="ft-type">{['TANK', 'BOWSER', 'CARD'].map((k) => <option key={k} value={k}>{t(`f.tt.${k}`)}</option>)}</select></Field>
        <Field label={t('f.fuel')} name="fuelType" error={act.error}><select id="ft-fuel-i" value={f.fuelType} onChange={(ev) => set('fuelType', ev.target.value)} data-testid="ft-fuel">{['DIESEL', 'PETROL', 'CNG'].map((k) => <option key={k} value={k}>{t(`f.fu.${k}`)}</option>)}</select></Field>
        <Field label={t('project')} name="projectId" error={act.error}><select id="ft-project-i" value={f.projectId} onChange={(ev) => setF((s) => ({ ...s, projectId: ev.target.value, siteId: '' }))} data-testid="ft-project"><option value="">{t('choose')}</option>{(oq.data?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
        <Field label={t('site')} name="siteId" error={act.error}><select id="ft-site-i" value={f.siteId} onChange={(ev) => set('siteId', ev.target.value)} data-testid="ft-site"><option value="">{t('choose')}</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></Field>
        <Field label={<>{t('f.capacity')} (l){f.type !== 'CARD' ? req : null}</>} name="capacity" error={act.error}><input id="ft-capacity-i" type="number" inputMode="decimal" step="any" min="0" value={f.capacity} onChange={(ev) => set('capacity', ev.target.value)} data-testid="ft-capacity" /></Field>
        <Field label={`${t('f.openingLitres')} (l)`} name="openingLitres" error={act.error}><input id="ft-opening-i" type="number" inputMode="decimal" step="any" min="0" value={f.openingLitres} onChange={(ev) => set('openingLitres', ev.target.value)} data-testid="ft-opening" /></Field>
        <Field label={`${t('f.openingRate')} (₹/l)`} name="openingRate" error={act.error}><input id="ft-rate-i" type="number" inputMode="decimal" step="any" min="0" value={f.openingRate} onChange={(ev) => set('openingRate', ev.target.value)} data-testid="ft-rate" /></Field></div>
        <div className="pr-actions pr-big"><Act t={t} act={act} k="create" primary label={t('f.createTank')} onClick={create} testid="ft-create" /><button type="button" className="btn" onClick={() => setA('form', '')} data-testid="ft-form-close">{t('cancel')}</button></div></form>}
      {rcv && <form id="ft-receive-form" className="mdm-panel pr-form" noValidate onSubmit={(e) => { e.preventDefault(); receive(); }} aria-labelledby="ft-rh" data-testid="ft-receive-form"><h2 id="ft-rh">{t('f.receiveInto', { tank: rcv.code })}</h2>
        <p className="muted small" data-testid="ft-room">{room == null ? t('f.bookNow', { l: fmtQty(rcv.bookLitres) }) : t('f.roomNow', { l: fmtQty(rcv.bookLitres), room: fmtQty(room) })}</p><p className="muted small">{t('requiredNote')}</p>
        <div className="form-grid"><Field label={t('f.source')} name="source" error={act.error}><select id="ft-source-i" value={r.source} onChange={(ev) => setr('source', ev.target.value)} data-testid="ft-source"><option value="PUMP">{t('f.src.PUMP')}</option><option value="GRN">{t('f.src.GRN')}</option></select></Field>
          {r.source === 'GRN' ? <Field label={<>{t('f.grnNo')}{req}</>} name="grnNo" error={act.error}><input id="ft-grn-i" value={r.grnNo} onChange={(ev) => setr('grnNo', ev.target.value)} maxLength={40} aria-required="true" data-testid="ft-grn" /></Field> : <>
            <Field label={<>{t('f.billNo')}{req}</>} name="billNo" error={act.error}><input id="ft-bill-i" value={r.billNo} onChange={(ev) => setr('billNo', ev.target.value)} maxLength={60} aria-required="true" data-testid="ft-bill" /></Field>
            <Field label={t('f.pettyRef')} name="pettyRef" error={act.error}><input id="ft-petty-i" value={r.pettyRef} onChange={(ev) => setr('pettyRef', ev.target.value)} maxLength={60} data-testid="ft-petty" /></Field>
            <Field label={<>{t('f.rateLitre')} (₹){req}</>} name="rate" error={act.error}><input id="ft-rate-in-i" type="number" inputMode="decimal" step="any" min="0" value={r.rate} onChange={(ev) => setr('rate', ev.target.value)} aria-required="true" data-testid="ft-rate-in" /></Field></>}
          <Field label={<>{t('f.litres')} (l){req}</>} name="litres" error={act.error}><input id="ft-litres-i" type="number" inputMode="decimal" step="any" min="0" value={r.litres} onChange={(ev) => setr('litres', ev.target.value)} aria-required="true" data-testid="ft-litres" /></Field>
          <Field label={<>{t('date')}{req}</>} name="receiptDate" error={act.error}><input id="ft-rdate-i" type="date" min={rcv.openingDate} max={today()} value={r.receiptDate} onChange={(ev) => setr('receiptDate', ev.target.value)} aria-required="true" data-testid="ft-rdate" /></Field></div>
        <div className="pr-actions pr-big"><Act t={t} act={act} k="receive" primary label={t('f.receive')} onClick={receive} testid="ft-receive-save" /><button type="button" className="btn" onClick={() => { setA('receive', ''); act.setError(null); }} data-testid="ft-receive-close">{t('cancel')}</button></div></form>}
      {tanks.length === 0 ? <div className="mdm-panel" data-testid="ft-empty"><h2>{t('f.tanksEmptyTitle')}</h2><p className="muted">{t('f.tanksEmptyBody')}</p></div> :
        <Region label={t('f.tanksTitle')} testid="ft-region"><table className="data-table" data-testid="ft-table"><caption>{t('f.tanksCaption', { n: tanks.length })}</caption><thead><tr><th scope="col">{t('f.tank')}</th><th scope="col">{t('f.type')}</th><th scope="col">{t('f.fuel')}</th><th scope="col">{t('project')}</th><th scope="col" className="num">{t('f.capacity')} (l)</th><th scope="col" className="num">{t('f.book')} (l)</th><th scope="col" className="num">{t('f.avgRate')}</th><th scope="col">{t('f.lastDip')}</th><th scope="col"><span className="sr-only">{t('actions')}</span></th></tr></thead>
          <tbody>{tanks.map((x) => <tr key={x.id} data-testid="ft-row"><th scope="row" data-label={t('f.tank')}>{x.code} · {x.name}</th><td data-label={t('f.type')}>{t(`f.tt.${x.type}`)}</td><td data-label={t('f.fuel')}>{t(`f.fu.${x.fuel}`)}</td><td data-label={t('project')}>{x.project ?? '—'}{x.site ? `/${x.site}` : ''}</td><td className="num" data-label={t('f.capacity')}>{x.type === 'CARD' ? '—' : fmtQty(x.capacity)}</td><td className="num" data-label={t('f.book')} data-testid="ft-book">{fmtQty(x.bookLitres)}</td><td className="num" data-label={t('f.avgRate')}>{x.avgRate == null ? '—' : fmtRs(x.avgRate)}</td><td data-label={t('f.lastDip')}>{x.lastDip ? `${fmtDate(x.lastDip.date)} · ${fmtQty(x.lastDip.litres)} l` : t('f.noDipYet')}</td>
            <td data-label={t('actions')}>{x.can.receive && <button type="button" className="btn" onClick={() => openReceive(x)} aria-controls={rcv ? 'ft-receive-form' : undefined} data-testid="ft-receive">{t('f.receive')}</button>}</td></tr>)}</tbody></table></Region>}
      {rq.isSuccess && <section className="mdm-panel" aria-labelledby="ft-rch" data-testid="ft-receipts"><h2 id="ft-rch">{t('f.receiptsTitle')}</h2>{receipts.length === 0 ? <p className="muted" data-testid="ft-receipts-empty">{t('f.receiptsNone')}</p> :
        <Region label={t('f.receiptsTitle')} testid="ft-receipts-region"><table className="data-table"><caption>{t('f.receiptsTitle')}</caption><thead><tr><th scope="col">{t('f.receipt')}</th><th scope="col">{t('f.tank')}</th><th scope="col">{t('date')}</th><th scope="col">{t('f.source')}</th><th scope="col" className="num">{t('f.litres')} (l)</th><th scope="col" className="num">{t('f.rateLitre')}</th><th scope="col">{t('state')}</th></tr></thead>
          <tbody>{receipts.map((x) => <tr key={x.id} data-testid="ft-receipt-row" data-status={x.status}><th scope="row" data-label={t('f.receipt')}>{x.docNo}</th><td data-label={t('f.tank')}>{x.tank}</td><td data-label={t('date')}>{fmtDate(x.date)}</td><td data-label={t('f.source')}>{t(`f.src.${x.source}`)} · {x.grn ?? x.billNo ?? '—'}</td><td className="num" data-label={t('f.litres')}>{fmtQty(x.litres)}</td><td className="num" data-label={t('f.rateLitre')}>{x.rate == null ? '—' : fmtRs(x.rate)}</td>
            <td data-label={t('state')}>{x.status === 'LIVE' ? (configure ? <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason(`cancel-${x.id}`)} data-testid="ft-receipt-cancel">{t('cancel')}</button> : t('f.liveLabel')) : <span title={x.cancelReason ?? ''}>{t('f.cancelledLabel')}</span>}</td></tr>)}</tbody></table></Region>}</section>}
    </section>
  );
}
