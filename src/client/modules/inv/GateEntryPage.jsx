import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { Region, Summary, mineOf } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { GATE_TONE, download, fmtQty, fmtTime, gt, iv, today } from './api.js';
import { Flags, OfflineNotice, PhotoButton, filePhoto, useOnline } from './GateParts.jsx';
import { History } from './InvParts.jsx';
import { Act, Decide, Related, Said, Why, useInvAct } from './inv-cls.jsx';
import { checkInward, checkWeighment } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Gate Entry (part 16.02, FR-01 to FR-04), a mobile screen for the guard and the storekeeper: the vehicle, the driver, the vendor and the purchase order (checked at once), the photos, then the weighbridge, the unloading store and the handover.
// P451: the entry is checked before anything is sent (site, vehicle number, driver, phone, challan weight, material), each problem said in a summary linked to its field, and what was typed stays when the
// server refuses or the connection drops. An entry made but whose photos did not go is not made twice: trying again sends only the photos left. Every action goes once with a working label; a weighment is
// checked (gross or tare, tare under gross) first; withdrawing, amending and cancelling ask the reason on the page (no browser prompt) and keep it when the server refuses; the decision on an unexpected
// delivery says why before a return or a refusal. The flags, the weighment, the tolerance and the approval stay the server's.
const PHOTOS = [['VEHICLE', 'g.photoVehicle'], ['CHALLAN', 'g.photoChallan']];
const ENTRY_FIELDS = (t) => ({ siteId: ['ge-site-i', t('g.site')], appointmentId: ['ge-appt-i', t('g.expected')], vehicleNo: ['ge-vehicle-i', t('g.vehicleNo')], driverName: ['ge-driver-i', t('g.driver')], driverPhone: ['ge-phone-i', t('g.driverPhone')], transporter: ['ge-transporter-i', t('g.transporter')], vendorId: ['ge-vendor-i', t('g.vendor')], poId: ['ge-po-i', t('g.po')], challanNo: ['ge-challan-i', t('g.challanNo')], challanDate: ['ge-challan-i', t('g.challanNo')], challanKg: ['ge-challan-kg-i', t('g.challanKg')], ewayBillNo: ['ge-eway-i', t('g.eway')], materialDesc: ['ge-material-i', t('g.material')] });

function NewEntry({ t }) {
  const qc = useQueryClient(); const online = useOnline(); const opt = useQuery({ queryKey: ['inv', 'gate-options'], queryFn: gt.options, retry: false }); const ap = useQuery({ queryKey: ['inv', 'gate-appts'], queryFn: gt.appointments, retry: false });
  const [f, setF] = useState({ siteId: '', appointmentId: '', vendorId: '', poId: '', vehicleNo: '', driverName: '', driverPhone: '', transporter: '', challanNo: '', challanDate: today(), challanKg: '', ewayBillNo: '', materialDesc: '' }); const [q, setQ] = useState(''); const [photos, setPhotos] = useState({}); const [error, setError] = useState(null); const [busy, setBusy] = useState(null); const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const [made, setMade] = useState(null);
  const vq = useQuery({ queryKey: ['inv', 'gate-vendors', q], queryFn: () => gt.vendors(q), retry: false }); const pq = useQuery({ queryKey: ['inv', 'gate-pos', f.vendorId], queryFn: () => gt.pos({ vendorId: f.vendorId }), enabled: Boolean(f.vendorId), retry: false });
  const ck = useQuery({ queryKey: ['inv', 'gate-check', f.siteId, f.poId, f.vendorId, f.challanNo], queryFn: () => gt.check({ siteId: Number(f.siteId), poId: f.poId ? Number(f.poId) : null, vendorId: f.vendorId ? Number(f.vendorId) : null, challanNo: f.challanNo.trim() || null }), enabled: Boolean(f.siteId), retry: false });
  usePageTitle(t('g.entryTitle'));
  if (opt.error?.status === 403) return <NoPermission what={t('g.entryTitle')} permission="inv.inward.view" />;
  if (opt.isPending) return <Skeleton label={t('g.entryTitle')} rows={4} />;
  if (opt.isError) return <ErrorState error={opt.error} onRetry={opt.refetch} />;
  const sites = opt.data.sites; const chosenPo = (pq.data ?? []).find((p) => String(p.id) === f.poId);
  const fromAppt = (id) => { const a = (ap.data ?? []).find((x) => String(x.id) === id); setF((x) => (a ? { ...x, appointmentId: id, siteId: String(a.siteId), vendorId: a.vendorId ? String(a.vendorId) : x.vendorId, poId: a.poId ? String(a.poId) : x.poId, vehicleNo: a.vehicleNo ?? x.vehicleNo, driverName: a.driverName ?? x.driverName, materialDesc: a.materialDesc ?? x.materialDesc } : { ...x, appointmentId: id })); };
  const body = () => ({ siteId: Number(f.siteId), vehicleNo: f.vehicleNo.trim(), driverName: f.driverName.trim(), driverPhone: f.driverPhone.trim() || null, transporter: f.transporter.trim() || null, vendorId: f.vendorId ? Number(f.vendorId) : null, poId: f.poId ? Number(f.poId) : null, appointmentId: f.appointmentId ? Number(f.appointmentId) : null, challanNo: f.challanNo.trim() || null, challanDate: f.challanNo.trim() ? f.challanDate || null : null, challanKg: f.challanKg ? Number(f.challanKg) : null, ewayBillNo: f.ewayBillNo.trim() || null, materialDesc: f.materialDesc.trim() });
  const save = async (send) => {
    if (busy) return;
    const found = made ? {} : checkInward(f); if (Object.keys(found).length) { setError(mineOf(t, found)); return; }
    setError(null); setBusy(send ? 'send' : 'save');
    let d = made;
    try {
      // made once: a retry after a photo that did not go sends only the photos left (never a second entry)
      if (!d) { d = await gt.inCreate(body()); setMade(d); }
      for (const [kind, file] of Object.entries(photos)) { const up = await filePhoto(file, 'inv_gate_inward', d.id); d = await gt.inAct(d.id, 'photos', { fileId: up.id, kind }); setPhotos((x) => Object.fromEntries(Object.entries(x).filter(([k]) => k !== kind))); }
      if (send) d = await gt.inAct(d.id, 'submit');
      qc.invalidateQueries({ queryKey: ['inv'] }); qc.invalidateQueries({ queryKey: ['list'] });
      navigateTo(`/inv/gate-entry?id=${d.id}`);
    } catch (x) { const e = errorInfo(x); setError(d ? { ...e, form: t('g.madeNotDone', { no: d.docNo, why: e.form ?? '' }) } : e); } finally { setBusy(null); }
  };
  const fieldOf = ENTRY_FIELDS(t);
  return (
    <section className="hr-cls bd-pages" aria-labelledby="ge-h" data-testid="gate-entry-new"><PageHeader id="ge-h" title={t('g.entryTitle')} subtitle={t('g.entryHelp')} />
      <Related t={t} links={[{ to: '/inv/gate-register', text: t('g.registerTitle'), testid: 'ge-register' }, { to: '/inv/gate-exit', text: t('g.exitTitle'), testid: 'ge-exit-link' }]} />
      <OfflineNotice t={t} on={online} />
      <form className="mdm-panel pr-form" onSubmit={(ev) => { ev.preventDefault(); save(false); }} noValidate>
        <Summary t={t} error={error} fieldOf={fieldOf} fallback="ge-h" testid="ge-error" />
        {made && <p className="mdm-banner" role="status" data-testid="ge-made">{t('g.madeAs', { no: made.docNo })}</p>}
        <fieldset disabled={Boolean(made)} className="iv-fieldset"><legend className="sr-only">{t('g.vehicleNo')}</legend><div className="form-grid">
          <Field label={t('g.site')} name="siteId" error={error}><select id="ge-site-i" required value={f.siteId} onChange={(ev) => set('siteId', ev.target.value)} data-testid="ge-site"><option value="">{t('choose')}</option>{sites.map((s) => <option key={s.id} value={s.id}>{s.project} · {s.name}</option>)}</select></Field>
          {(ap.data ?? []).length > 0 && <Field label={t('g.expected')} name="appointmentId" error={error}><select id="ge-appt-i" value={f.appointmentId} onChange={(ev) => fromAppt(ev.target.value)} data-testid="ge-appt"><option value="">{t('g.none')}</option>{ap.data.map((a) => <option key={a.id} value={a.id}>{a.docNo} · {a.vendor ?? ''} · {a.expectedOn}</option>)}</select></Field>}
          <Field label={t('g.vehicleNo')} name="vehicleNo" error={error} hint={t('g.vehicleHint')}><input id="ge-vehicle-i" required value={f.vehicleNo} onChange={(ev) => set('vehicleNo', ev.target.value.toUpperCase())} maxLength={20} autoCapitalize="characters" autoComplete="off" style={{ fontSize: 18 }} data-testid="ge-vehicle" /></Field>
          <Field label={t('g.driver')} name="driverName" error={error}><input id="ge-driver-i" required value={f.driverName} onChange={(ev) => set('driverName', ev.target.value)} maxLength={80} autoComplete="off" data-testid="ge-driver" /></Field>
          <Field label={t('g.driverPhone')} name="driverPhone" error={error}><input id="ge-phone-i" type="tel" inputMode="tel" value={f.driverPhone} onChange={(ev) => set('driverPhone', ev.target.value)} maxLength={15} autoComplete="off" data-testid="ge-phone" /></Field>
          <Field label={t('g.transporter')} name="transporter" error={error}><input id="ge-transporter-i" value={f.transporter} onChange={(ev) => set('transporter', ev.target.value)} maxLength={120} /></Field>
          <Field label={t('g.vendorSearch')} name="vendorQ" error={null}><input value={q} onChange={(ev) => setQ(ev.target.value)} placeholder={t('g.typeToSearch')} data-testid="ge-vendor-q" /></Field>
          <Field label={t('g.vendor')} name="vendorId" error={error}><select id="ge-vendor-i" value={f.vendorId} onChange={(ev) => setF((x) => ({ ...x, vendorId: ev.target.value, poId: '' }))} data-testid="ge-vendor"><option value="">{t('g.none')}</option>{(vq.data ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
          <Field label={t('g.po')} name="poId" error={error}><select id="ge-po-i" value={f.poId} onChange={(ev) => set('poId', ev.target.value)} disabled={!f.vendorId} data-testid="ge-po"><option value="">{t('g.noPo')}</option>{(pq.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.docNo} · {p.project}</option>)}</select></Field>
          <Field label={t('g.challanNo')} name="challanNo" error={error}><input id="ge-challan-i" value={f.challanNo} onChange={(ev) => set('challanNo', ev.target.value)} maxLength={40} data-testid="ge-challan" /></Field>
          <Field label={t('g.challanKgUnit')} name="challanKg" error={error}><input id="ge-challan-kg-i" type="number" inputMode="decimal" min="0" step="0.001" value={f.challanKg} onChange={(ev) => set('challanKg', ev.target.value)} data-testid="ge-challan-kg" /></Field>
          <Field label={t('g.eway')} name="ewayBillNo" error={error}><input id="ge-eway-i" value={f.ewayBillNo} onChange={(ev) => set('ewayBillNo', ev.target.value)} maxLength={20} /></Field>
          <Field label={t('g.material')} name="materialDesc" error={error}><input id="ge-material-i" required value={f.materialDesc} onChange={(ev) => set('materialDesc', ev.target.value)} maxLength={300} data-testid="ge-material" /></Field></div></fieldset>
        {chosenPo && <Region label={t('g.poLines')} testid="ge-po-lines-region"><table className="data-table" data-testid="ge-po-lines"><caption>{t('g.poLines')} <span className="muted">({chosenPo.lines.length})</span></caption><thead><tr><th scope="col">{t('item')}</th><th scope="col" className="num">{t('g.balance')}</th><th scope="col">{t('uom')}</th></tr></thead><tbody>{chosenPo.lines.map((l) => <tr key={l.id}><th scope="row">{l.description}</th><td className="num">{fmtQty(l.balance)}</td><td>{l.uom}</td></tr>)}</tbody></table></Region>}
        <div data-testid="ge-check" aria-live="polite">{ck.isFetching && !ck.data ? <p className="muted" role="status">{t('g.checking')}</p> : ck.data?.flags?.length ? <Flags t={t} flags={ck.data.flags} testId="ge-flags" /> : ck.data ? <p className="mdm-banner" role="status" data-testid="ge-expected">{t('g.expectedOk')}</p> : null}</div>
        <div className="pr-actions pr-big">{PHOTOS.map(([kind, key]) => <PhotoButton key={kind} label={t(key)} done={Boolean(photos[kind])} onPick={(file) => setPhotos((x) => ({ ...x, [kind]: file }))} testId={`ge-photo-${kind.toLowerCase()}`} />)}</div>
        <div className="pr-actions pr-big"><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="ge-save">{busy === 'save' ? t('cls.working') : made ? t('g.tryAgain') : t('saveDraft')}</button><button type="button" className="btn btn-primary" disabled={Boolean(busy) || !online} aria-busy={busy === 'send'} onClick={() => save(true)} data-testid="ge-send">{busy === 'send' ? t('cls.working') : t('g.recordEntry')}</button></div></form></section>
  );
}

function Entry({ t, id }) {
  const online = useOnline(); const q = useQuery({ queryKey: ['inv', 'inward', id], queryFn: () => gt.inward(id), retry: false });
  const hq = useQuery({ queryKey: ['inv', 'inward-history', id, q.data?.status], queryFn: () => gt.inHistory(id), enabled: q.isSuccess, retry: false }); const sq = useQuery({ queryKey: ['inv', 'stores-pick'], queryFn: iv.stores, enabled: q.isSuccess && q.data.can.unload, retry: false });
  const act = useInvAct(); const [w, setW] = useState({ grossKg: '', tareKg: '', deviceRef: '' }); const [slip, setSlip] = useState(null); const [storeId, setStoreId] = useState('');
  usePageTitle(t('g.entryTitle'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('g.entryTitle')} permission="inv.inward.view" />;
  if (q.isPending) return <Skeleton label={t('g.entryTitle')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const e = q.data; const can = e.can; const wm = e.weighment;
  const done = { withdraw: t('withdrawn'), amend: t('g.amended'), cancel: t('cancelled') };
  const weigh = () => {
    const found = checkWeighment(w); if (Object.keys(found).length) { act.setError(mineOf(t, found)); return; }
    act.run('weigh', async () => { let slipFileId; if (slip) slipFileId = (await filePhoto(slip, 'inv_gate_inward', e.id)).id; const b = { ...(w.grossKg ? { grossKg: Number(w.grossKg) } : {}), ...(w.tareKg ? { tareKg: Number(w.tareKg) } : {}), ...(w.deviceRef.trim() ? { source: 'DEVICE', deviceRef: w.deviceRef.trim() } : {}), ...(slipFileId ? { slipFileId } : {}) }; const d = await gt.inAct(e.id, 'weighment', b); setW({ grossKg: '', tareKg: '', deviceRef: '' }); setSlip(null); return d; }, t('g.weighed'));
  };
  const addPhoto = (kind, file) => act.run(`photo-${kind}`, async () => { const up = await filePhoto(file, 'inv_gate_inward', e.id); return gt.inAct(e.id, 'photos', { fileId: up.id, kind }); }, t('g.photoAdded'));
  const assign = () => { if (!storeId) { act.setError(mineOf(t, { storeId: 'store' })); return; } act.run('assign', () => gt.inAct(e.id, 'unloading', { storeId: Number(storeId) }), t('g.storeAssigned')); };
  const fieldOf = { grossKg: ['ge-gross-i', t('g.grossKg')], tareKg: ['ge-tare-i', t('g.tareKg')], deviceRef: ['ge-device-i', t('g.deviceRef')], storeId: ['ge-store-i', t('g.store')], comment: ['ge-comment-i', t('comment')] };
  return (
    <div data-testid="ge-object" data-status={e.status}>
      <PageHeader id="ge-h" title={<>{e.docNo} <StatusBadge status={GATE_TONE[e.status]} label={t(`gs.${e.status}`)} /></>} meta={<>{e.site} · {e.vehicleNo}</>} />
      <Related t={t} links={[{ to: '/inv/gate-register', text: t('g.registerTitle'), testid: 'ge-register' }, { to: `/workflow/instance?id=${e.workflowInstanceId}`, text: t('approval'), testid: 'ge-approval', show: Boolean(e.workflowInstanceId) }]} />
      <AsOf query={q} t={t} testid="ge-asof" />
      <OfflineNotice t={t} on={online} /><Flags t={t} flags={e.flags} />
      <Said t={t} act={act} fieldOf={fieldOf} fallback="ge-h" testid="ge" />
      <dl className="kv"><div><dt>{t('g.driver')}</dt><dd>{e.driverName} {e.driverPhone ?? ''}</dd></div><div><dt>{t('g.transporter')}</dt><dd>{e.transporter ?? '—'}</dd></div><div><dt>{t('g.vendor')}</dt><dd>{e.vendor ?? '—'}</dd></div><div><dt>{t('g.po')}</dt><dd>{e.poNo ?? t('g.noPo')}</dd></div><div><dt>{t('g.challanNo')}</dt><dd>{e.challanNo ?? '—'} {e.challanKg != null ? `(${fmtQty(e.challanKg)} ${t('gateEntry.kg')})` : ''}</dd></div><div><dt>{t('g.eway')}</dt><dd>{e.ewayBillNo ?? '—'}</dd></div><div><dt>{t('g.material')}</dt><dd>{e.materialDesc}</dd></div><div><dt>{t('g.timeIn')}</dt><dd>{fmtTime(e.timeIn)}</dd></div><div><dt>{t('g.timeOut')}</dt><dd>{fmtTime(e.timeOut)}</dd></div>{e.turnaroundMin != null && <div><dt>{t('g.turnaround')}</dt><dd data-testid="ge-turnaround">{e.turnaroundMin} {t('g.min')}</dd></div>}{e.unloadingStore && <div><dt>{t('g.store')}</dt><dd>{e.unloadingStore.code} {e.unloadingStore.name}</dd></div>}</dl>
      <section className="mdm-panel pr-form" aria-labelledby="ge-photos-h" data-testid="ge-photos"><h2 id="ge-photos-h">{t('g.photos')} <span className="muted">({e.photos.length})</span></h2>{e.photos.length === 0 ? <p className="muted">{t('g.noPhotos')}</p> : <ul>{e.photos.map((p) => <li key={p.fileId}><a href={`/api/v1/core/files/${p.fileId}/download`} target="_blank" rel="noreferrer" className="st-tab">{t(`g.kind.${p.kind}`)}: {p.name}</a></li>)}</ul>}
        {can.photo && !['CANCELLED', 'REJECTED', 'EXITED'].includes(e.status) && <div className="pr-actions pr-big">{PHOTOS.map(([kind, key]) => <PhotoButton key={kind} label={act.busy === `photo-${kind}` ? t('cls.working') : t(key)} onPick={(file) => addPhoto(kind, file)} testId={`ge-add-${kind.toLowerCase()}`} />)}</div>}</section>
      <section className="mdm-panel pr-form" aria-labelledby="ge-weigh-h" data-testid="ge-weigh"><h2 id="ge-weigh-h">{t('g.weighbridge')}</h2>
        {wm ? <dl className="kv" data-testid="ge-weighment"><div><dt>{t('g.grossKg')}</dt><dd>{fmtQty(wm.grossKg)}</dd></div><div><dt>{t('g.tareKg')}</dt><dd>{fmtQty(wm.tareKg)}</dd></div><div><dt>{t('g.netKg')}</dt><dd data-testid="ge-net">{fmtQty(wm.netKg)}</dd></div><div><dt>{t('g.variance')}</dt><dd data-testid="ge-variance">{wm.variancePct == null ? '—' : `${wm.variancePct.toFixed(2)} % (${t('g.tolerance')} ${wm.tolerancePct.toFixed(2)} %)`} {wm.flagged && <strong>{t('g.beyond')}</strong>}</dd></div><div><dt>{t('g.source')}</dt><dd>{t(`g.src.${wm.source}`)}</dd></div></dl> : <p className="muted">{t('g.notWeighed')}</p>}
        {can.weigh && <div className="form-grid"><Field label={t('g.grossKg')} name="grossKg" error={act.error}><input id="ge-gross-i" type="number" inputMode="decimal" min="0" step="0.001" value={w.grossKg} onChange={(ev) => setW({ ...w, grossKg: ev.target.value })} data-testid="ge-gross" /></Field><Field label={t('g.tareKg')} name="tareKg" error={act.error}><input id="ge-tare-i" type="number" inputMode="decimal" min="0" step="0.001" value={w.tareKg} onChange={(ev) => setW({ ...w, tareKg: ev.target.value })} data-testid="ge-tare" /></Field><Field label={t('g.deviceRef')} name="deviceRef" error={act.error}><input id="ge-device-i" value={w.deviceRef} onChange={(ev) => setW({ ...w, deviceRef: ev.target.value })} maxLength={60} /></Field></div>}
        {can.weigh && <div className="pr-actions pr-big"><PhotoButton label={t('g.photoSlip')} done={Boolean(slip)} onPick={setSlip} testId="ge-slip" /><Act t={t} act={act} k="weigh" primary label={t('g.saveWeight')} onClick={weigh} testid="ge-weigh-save" /></div>}</section>
      {can.unload && <section className="mdm-panel pr-form" aria-labelledby="ge-unload-h" data-testid="ge-unload"><h2 id="ge-unload-h">{t('g.unloading')}</h2><Field label={t('g.store')} name="storeId" error={act.error}><select id="ge-store-i" value={storeId} onChange={(ev) => setStoreId(ev.target.value)} data-testid="ge-store"><option value="">{t('choose')}</option>{(sq.data ?? []).filter((s) => s.status === 'ACTIVE').map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></Field>
        <div className="pr-actions pr-big"><Act t={t} act={act} k="assign" label={t('g.assignStore')} onClick={assign} testid="ge-assign" /></div></section>}
      <Why t={t} act={act} titles={{ withdraw: t('withdraw'), amend: t('g.amend'), cancel: t('cancel') }} send={(action, reason) => gt.inAct(e.id, action, { reason }).then((r) => { act.setNote(done[action]); return r; })} testid="ge-why" />
      <div className="pr-actions pr-big pr-form no-print" data-testid="ge-actions">
        {can.submit && <Act t={t} act={act} k="submit" primary label={t('g.recordEntry')} onClick={() => (online ? act.run('submit', () => gt.inAct(e.id, 'submit'), t('submitted')) : act.setError({ form: t('g.offline') }))} testid="ge-submit" />}
        {can.handover && <Act t={t} act={act} k="handover" primary label={t('g.handover')} onClick={() => act.run('handover', () => gt.inAct(e.id, 'handover'), t('g.handedOver'))} testid="ge-handover" />}
        {can.exit && <Act t={t} act={act} k="exit" primary label={t('g.recordExit')} onClick={() => act.run('exit', () => gt.inAct(e.id, 'exit'), t('g.left'))} testid="ge-exit" />}
        {can.withdraw && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('withdraw')} data-testid="ge-withdraw">{t('withdraw')}</button>}
        {can.amend && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('amend')} data-testid="ge-amend">{t('g.amend')}</button>}
        {can.cancel && <button type="button" className="btn" disabled={Boolean(act.busy)} onClick={() => act.reason('cancel')} data-testid="ge-cancel">{t('cancel')}</button>}
        {can.edit && <Link to={`/inv/gate-entry?edit=${e.id}`} className="btn" data-testid="ge-edit">{t('g.edit')}</Link>}
        <Act t={t} act={act} k="print" label={t('g.print')} onClick={() => act.run('print', () => download(`/inward/${e.id}/print`, `${e.docNo.replaceAll('/', '-')}.pdf`), t('cls.fileReady'))} testid="ge-print" />
      </div>
      {e.taskId && <Decide t={t} act={act} taskId={e.taskId} testid="ge" approveLabel={t('g.accept')} />}
      <History t={t} data={hq.data} testId="ge-history" />
    </div>
  );
}

function EditEntry({ t, id }) {
  const qc = useQueryClient(); const q = useQuery({ queryKey: ['inv', 'inward', id], queryFn: () => gt.inward(id), retry: false }); const [f, setF] = useState(null); const [error, setError] = useState(null); const [busy, setBusy] = useState(false); usePageTitle(t('g.entryTitle'));
  if (q.error?.status === 403 || q.error?.status === 404) return <NoPermission what={t('g.entryTitle')} permission="inv.inward.edit" />;
  if (q.isPending) return <Skeleton label={t('g.entryTitle')} rows={3} />; if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const e = q.data; const v = f ?? { vehicleNo: e.vehicleNo, driverName: e.driverName, driverPhone: e.driverPhone ?? '', transporter: e.transporter ?? '', challanNo: e.challanNo ?? '', materialDesc: e.materialDesc }; const set = (k, x) => setF({ ...v, [k]: x });
  const save = async () => {
    if (busy) return;
    const found = checkInward(v, { editing: true }); if (Object.keys(found).length) { setError(mineOf(t, found)); return; }
    setBusy(true); setError(null);
    try { await gt.inUpdate(e.id, { vehicleNo: v.vehicleNo.trim(), driverName: v.driverName.trim(), driverPhone: v.driverPhone.trim() || null, transporter: v.transporter.trim() || null, challanNo: v.challanNo.trim() || null, materialDesc: v.materialDesc.trim(), rowVersion: e.rowVersion }); qc.invalidateQueries({ queryKey: ['inv'] }); navigateTo(`/inv/gate-entry?id=${e.id}`); } catch (x) { setError(errorInfo(x)); } finally { setBusy(false); }
  };
  const FIELDS = [['vehicleNo', 'g.vehicleNo'], ['driverName', 'g.driver'], ['driverPhone', 'g.driverPhone'], ['transporter', 'g.transporter'], ['challanNo', 'g.challanNo'], ['materialDesc', 'g.material']];
  const fieldOf = Object.fromEntries(FIELDS.map(([k, key]) => [k, [`gee-${k}-i`, t(key)]]));
  return (
    <section className="hr-cls bd-pages" aria-labelledby="ge-h" data-testid="gate-entry-edit"><PageHeader id="ge-h" title={e.docNo} subtitle={t('g.editHelp')} />
      <Related t={t} links={[{ to: `/inv/gate-entry?id=${e.id}`, text: t('back'), testid: 'gee-back' }]} />
      <form className="mdm-panel pr-form" onSubmit={(ev) => { ev.preventDefault(); save(); }} noValidate>
        <Summary t={t} error={error} fieldOf={fieldOf} fallback="ge-h" testid="gee-error" />
        <div className="form-grid">{FIELDS.map(([k, key]) => <Field key={k} label={t(key)} name={k} error={error}><input id={`gee-${k}-i`} value={v[k]} onChange={(ev) => set(k, k === 'vehicleNo' ? ev.target.value.toUpperCase() : ev.target.value)} data-testid={`gee-${k}`} /></Field>)}</div>
        <div className="pr-actions pr-big"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="gee-save">{busy ? t('cls.working') : t('save')}</button></div></form></section>
  );
}

export default function GateEntryPage() {
  const t = useT('inv'); const sp = useSearch(); const id = Number(sp.get('id')) || null; const edit = Number(sp.get('edit')) || null; const session = useSession(); const perms = session.data?.permissions ?? [];
  if (edit) return <EditEntry key={edit} t={t} id={edit} />;
  if (id) return <section className="hr-cls bd-pages" aria-labelledby="ge-h" data-testid="gate-entry"><Entry key={id} t={t} id={id} /></section>;
  if (session.isSuccess && !perms.includes('inv.inward.create')) return <NoPermission what={t('g.entryTitle')} permission="inv.inward.create" />;
  return <NewEntry t={t} />;
}
