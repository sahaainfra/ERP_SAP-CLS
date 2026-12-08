import { ScanInput } from './ScanParts.jsx';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { Summary, mineOf } from '../site/records-parts.jsx';
import { fmtQty, gr, gt, iv, today } from './api.js';
import { OfflineNotice, PhotoButton, filePhoto, useOnline } from './GateParts.jsx';
import { Related } from './inv-cls.jsx';
import { checkGrn } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { enqueue, useOffline } from '../../platform/offline/engine.js';

// Create GRN (part 16.03, FR-01, FR-07), a mobile screen for the storekeeper: pick the vehicle that was unloaded at the gate (or an order), count what came, say what is accepted, take the batch or heat number and the photos, and send for approval.
// P456: the count is checked before anything is sent (the store, at least one line counted, received above zero, accepted not above received, quantities with 3 decimals, batch and heat up to 40, the
// manufacture date not after today), each problem said in a summary that moves to the line's field, and what was counted stays when the server refuses or the connection drops. The lines say how many
// are counted. A receipt made but whose photos did not go is not made twice: trying again sends only the photos left. The order's balance, the excess rule, the value and the approval stay the server's.
const blankLine = (l) => ({ poLineId: l.poLineId, itemId: l.itemId, item: l.item, uom: l.uom, balanceQty: l.balanceQty, batchTracked: l.batchTracked, stockTracked: l.stockTracked, receivedQty: '', acceptedQty: '', challanQty: '', batchNo: '', heatNo: '', mfgDate: '', inspectionRequired: l.inspectionRequired, wbsId: l.wbsId ?? null, costCodeId: l.costCodeId ?? null });
export default function GrnNewPage() {
  const t = useT('inv'); usePageTitle(t('r.newTitle')); const qc = useQueryClient(); const online = useOnline(); const sp = useSearch(); const session = useSession(); const perms = session.data?.permissions ?? [];
  // PACK-66 (D-674): without a connection the vehicles waiting for a receipt come from the phone's copy (master grn_ready) and the count is kept on
  // the phone as a command of the offline engine (form grn_count); it becomes the DRAFT receipt when the connection returns. Photos travel with it.
  const off = useOffline(); const offForm = (off.forms ?? []).find((x) => x.code === 'grn_count' && x.available); const useOff = !online && Boolean(offForm);
  const [offRow, setOffRow] = useState(null); const [note, setNote] = useState(null); const [made, setMade] = useState(null);
  const [src, setSrc] = useState({ gateInwardId: Number(sp.get('gate')) || null, poId: Number(sp.get('po')) || null }); const [q, setQ] = useState(''); const [f, setF] = useState(null); const [photos, setPhotos] = useState({}); const [error, setError] = useState(null); const [busy, setBusy] = useState(null);
  const rd = useQuery({ queryKey: ['inv', 'grn-ready'], queryFn: gr.ready, retry: false }); const sq = useQuery({ queryKey: ['inv', 'stores-pick'], queryFn: iv.stores, retry: false });
  const pq = useQuery({ queryKey: ['inv', 'grn-po-search', q], queryFn: () => gt.pos({ q }), enabled: q.trim().length >= 2, retry: false });
  const pf = useQuery({ queryKey: ['inv', 'grn-prefill', src.gateInwardId, src.poId], queryFn: async () => { const d = await gr.prefill(src.gateInwardId ? { gateInwardId: src.gateInwardId } : { poId: src.poId }); setF({ storeId: d.storeId ? String(d.storeId) : '', challanNo: d.challanNo ?? '', challanDate: d.challanDate ?? '', invoiceNo: '', gateInwardId: d.gateInwardId, poId: d.poId, lines: d.lines.map(blankLine) }); return d; }, enabled: Boolean(src.gateInwardId || src.poId) && !useOff, retry: false });
  if (rd.error?.status === 403 || (session.isSuccess && !perms.includes('inv.grn.create'))) return <NoPermission what={t('r.newTitle')} permission="inv.grn.create" />;
  const set = (k, v) => setF((x) => ({ ...x, [k]: v })); const line = (i, k, v) => setF((x) => ({ ...x, lines: x.lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)) }));
  const counted = (l) => String(l.receivedQty).trim() !== '';
  const body = () => ({ storeId: Number(f.storeId), ...(f.gateInwardId ? { gateInwardId: f.gateInwardId } : {}), ...(f.poId ? { poId: f.poId } : {}), challanNo: f.challanNo.trim() || null, challanDate: f.challanNo.trim() ? f.challanDate || null : null, invoiceNo: f.invoiceNo.trim() || null,
    lines: f.lines.filter(counted).map((l) => ({ poLineId: l.poLineId, challanQty: l.challanQty !== '' ? Number(l.challanQty) : undefined, receivedQty: Number(l.receivedQty), acceptedQty: l.acceptedQty === '' ? undefined : Number(l.acceptedQty), batchNo: l.batchNo.trim() || null, heatNo: l.heatNo.trim() || null, mfgDate: l.mfgDate || null, inspectionRequired: l.stockTracked ? l.inspectionRequired : undefined, wbsId: l.wbsId, costCodeId: l.costCodeId })) });
  const pickOffline = (e) => { setOffRow(e); setSrc({ gateInwardId: e.id, poId: null }); setF({ storeId: '', challanNo: e.challanNo ?? '', challanDate: '', invoiceNo: '', gateInwardId: e.id, poId: null, lines: e.lines.map((l) => blankLine({ ...l, stockTracked: true, inspectionRequired: false })) }); };
  const saveOffline = async () => {
    setError(null); setBusy('save');
    try {
      await enqueue({ type: 'grn_count', values: { gateInwardId: f.gateInwardId, ...(f.challanNo ? { challanNo: f.challanNo } : {}), lines: f.lines.filter(counted).map((l) => ({ poLineId: l.poLineId, receivedQty: String(l.receivedQty), ...(l.acceptedQty !== '' ? { acceptedQty: String(l.acceptedQty) } : {}) })) }, label: `${t('r.newTitle')} ${offRow?.docNo ?? ''}`, photos: Object.values(photos) });
      setNote(t('r.savedOffline')); setF(null); setSrc({ gateInwardId: null, poId: null }); setPhotos({});
    } catch (x) { setError({ form: x.message }); } finally { setBusy(null); }
  };
  const save = async (send) => {
    if (busy) return;
    const found = made ? {} : checkGrn(f, { today: today(), offline: useOff }); if (Object.keys(found).length) { setError(mineOf(t, found)); return; }
    if (useOff) { await saveOffline(); return; }
    setError(null); setBusy(send ? 'send' : 'save'); let d = made;
    try {
      if (!d) { d = await gr.create(body()); setMade(d); }
      for (const [kind, file] of Object.entries(photos)) { const up = await filePhoto(file, 'inv_grn', d.id); d = await gr.act(d.id, 'photos', { fileId: up.id, kind }); setPhotos((x) => Object.fromEntries(Object.entries(x).filter(([k]) => k !== kind))); }
      if (send) d = await gr.act(d.id, 'submit');
      qc.invalidateQueries({ queryKey: ['inv'] }); qc.invalidateQueries({ queryKey: ['list'] });
      navigateTo(`/inv/grns?id=${d.id}`);
    } catch (x) { const e = errorInfo(x); setError(d ? { ...e, form: t('g.madeNotDone', { no: d.docNo, why: e.form ?? '' }) } : e); } finally { setBusy(null); }
  };
  const vehicles = useOff ? off.masters?.grn_ready ?? [] : rd.data ?? [];
  const head = useOff ? { vendor: offRow?.material ?? '', poNo: offRow?.poNo, gateNo: offRow?.docNo, netKg: null } : pf.data;
  const fieldOf = { storeId: ['gn-store-i', t('g.store')], challanNo: ['gn-challan-i', t('g.challanNo')], invoiceNo: ['gn-invoice-i', t('r.invoiceNo')], lines: ['gn-receivedQty-0-i', t('r.lines')], poId: ['gn-po-q-i', t('r.orSearchPo')], gateInwardId: ['gn-h', t('r.pickSource')],
    ...Object.fromEntries((f?.lines ?? []).flatMap((l, i) => [['receivedQty', 'r.receivedQty'], ['acceptedQty', 'r.acceptedQty'], ['challanQty', 'r.challanQty'], ['batchNo', 'r.batchNo'], ['heatNo', 'r.heatNo'], ['mfgDate', 'r.mfgDate']].map(([k, key]) => [`lines.${i}.${k}`, [`gn-${k}-${i}-i`, `${l.item} · ${t(key)}`]]))) };
  const nCounted = (f?.lines ?? []).filter(counted).length;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="gn-h" data-testid="grn-new"><PageHeader id="gn-h" title={t('r.newTitle')} subtitle={t('r.newHelp')} />
      <Related t={t} links={[{ to: '/inv/grns', text: t('r.grnTitle'), testid: 'gn-list' }, { to: '/inv/gate-register', text: t('g.registerTitle'), testid: 'gn-register' }]} />
      <OfflineNotice t={t} on={online} />
      {note && <p className="mdm-banner" role="status" data-testid="gn-offline-saved">{note}</p>}
      {!f && <section className="mdm-panel pr-form" aria-labelledby="gn-source-h" data-testid="gn-source"><h2 id="gn-source-h">{t('r.pickSource')}</h2>
        {!useOff && rd.isPending ? <Skeleton label={t('r.pickSource')} rows={2} /> : !useOff && rd.isError ? <ErrorState error={rd.error} onRetry={rd.refetch} /> : vehicles.length === 0 ? <p className="muted" data-testid="gn-none">{t('r.noGate')}</p>
          : <ul className="iv-rows" aria-label={t('r.pickSource')}>{vehicles.map((e) => <li key={e.id} className="mdm-panel"><span><strong>{e.vehicleNo}</strong> · {e.docNo} · {e.material} · {e.poNo ?? t('g.noPo')} · {e.store}</span><button type="button" className="btn btn-primary" onClick={() => (useOff ? pickOffline(e) : setSrc({ gateInwardId: e.id, poId: null }))} data-testid={`gn-pick-${e.id}`}>{t('r.makeGrn')}</button></li>)}</ul>}
        {!useOff && <><Field label={t('r.orSearchPo')} name="q" error={null} hint={t('r.poSearchHint')}><input id="gn-po-q-i" value={q} onChange={(ev) => setQ(ev.target.value)} placeholder={t('g.typeToSearch')} maxLength={40} data-testid="gn-po-q" /></Field>
          {q.trim().length >= 2 && pq.isSuccess && (pq.data.length === 0 ? <p className="muted" role="status" data-testid="gn-po-none">{t('r.noPoFound', { q: q.trim() })}</p> : <div className="pr-actions">{pq.data.map((p) => <button key={p.id} type="button" className="btn" onClick={() => setSrc({ gateInwardId: null, poId: p.id })} data-testid={`gn-po-${p.id}`}>{p.docNo} · {p.vendor}</button>)}</div>)}</>}</section>}
      {src.gateInwardId || src.poId ? !useOff && pf.isPending ? <Skeleton label={t('r.newTitle')} rows={4} /> : !useOff && pf.isError ? <ErrorState error={pf.error} onRetry={pf.refetch} /> : f && (<>
        <ScanInput t={t} testId="gn-scan" onResult={(r) => { const i = f.lines.findIndex((l) => String(l.item).startsWith(`${r.code} `) || String(l.item) === r.code); if (i < 0) return; if (r.batchNo) line(i, 'batchNo', r.batchNo); setTimeout(() => document.querySelector(`[data-testid="gn-received-${i}"]`)?.focus(), 0); }} />
        <form className="mdm-panel pr-form" onSubmit={(ev) => { ev.preventDefault(); save(false); }} noValidate>
          <Summary t={t} error={error} fieldOf={fieldOf} fallback="gn-h" testid="gn-error" />
          {made && <p className="mdm-banner" role="status" data-testid="gn-made">{t('g.madeAs', { no: made.docNo })}</p>}
          <p><strong>{head.vendor}</strong> · {head.poNo ?? t('g.noPo')}{head.gateNo ? ` · ${head.gateNo}` : ''}{head.netKg != null ? ` · ${t('g.netKg')} ${fmtQty(head.netKg)}` : ''}</p>
          <fieldset disabled={Boolean(made)} className="iv-fieldset"><legend className="sr-only">{t('r.lines')}</legend>
            <div className="form-grid">{!useOff && <Field label={t('g.store')} name="storeId" error={error}><select id="gn-store-i" required value={f.storeId} onChange={(ev) => set('storeId', ev.target.value)} data-testid="gn-store"><option value="">{t('choose')}</option>{(sq.data ?? []).filter((s) => s.status === 'ACTIVE').map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></Field>}
              <Field label={t('g.challanNo')} name="challanNo" error={error}><input id="gn-challan-i" value={f.challanNo} onChange={(ev) => set('challanNo', ev.target.value)} maxLength={40} data-testid="gn-challan" /></Field>
              <Field label={t('r.invoiceNo')} name="invoiceNo" error={error}><input id="gn-invoice-i" value={f.invoiceNo} onChange={(ev) => set('invoiceNo', ev.target.value)} maxLength={40} data-testid="gn-invoice" /></Field></div>
            <h2 id="gn-lines-h">{t('r.lines')} <span className="muted" data-testid="gn-counted">{t('r.countedOf', { n: nCounted, of: f.lines.length })}</span></h2>
            {f.lines.length === 0 && <p className="field-error" role="alert">{t('r.noOpenLines')}</p>}
            {f.lines.map((l, i) => (
              <section key={l.poLineId} className="mdm-panel" aria-labelledby={`gn-line-${i}-h`} data-testid={`gn-line-${i}`}><h3 id={`gn-line-${i}-h`}>{l.item}</h3><p className="muted">{t('r.ordered')}: {fmtQty(l.balanceQty)} {l.uom} ({t('g.balance')})</p>
                <div className="form-grid">
                  <Field label={`${t('r.challanQty')} (${l.uom})`} name={`lines.${i}.challanQty`} error={error}><input id={`gn-challanQty-${i}-i`} type="number" inputMode="decimal" min="0" step="0.001" value={l.challanQty} onChange={(ev) => line(i, 'challanQty', ev.target.value)} data-testid={`gn-challan-qty-${i}`} /></Field>
                  <Field label={`${t('r.receivedQty')} (${l.uom})`} name={`lines.${i}.receivedQty`} error={error}><input id={`gn-receivedQty-${i}-i`} type="number" inputMode="decimal" min="0" step="0.001" value={l.receivedQty} onChange={(ev) => setF((x) => ({ ...x, lines: x.lines.map((m, j) => (j === i ? { ...m, receivedQty: ev.target.value, acceptedQty: ev.target.value } : m)) }))} style={{ fontSize: 18 }} data-testid={`gn-received-${i}`} /></Field>
                  <Field label={`${t('r.acceptedQty')} (${l.uom})`} name={`lines.${i}.acceptedQty`} error={error}><input id={`gn-acceptedQty-${i}-i`} type="number" inputMode="decimal" min="0" step="0.001" value={l.acceptedQty} onChange={(ev) => line(i, 'acceptedQty', ev.target.value)} style={{ fontSize: 18 }} data-testid={`gn-accepted-${i}`} /></Field>
                  <Field label={`${t('r.rejectedQty')} (${l.uom})`} name="rej" error={null}><output htmlFor={`gn-receivedQty-${i}-i gn-acceptedQty-${i}-i`} style={{ display: 'block' }} data-testid={`gn-rejected-${i}`}>{fmtQty(Math.max(0, (Number(l.receivedQty) || 0) - (Number(l.acceptedQty === '' ? l.receivedQty : l.acceptedQty) || 0)))}</output></Field>
                  <Field label={t('r.batchNo')} name={`lines.${i}.batchNo`} error={error}><input id={`gn-batchNo-${i}-i`} value={l.batchNo} onChange={(ev) => line(i, 'batchNo', ev.target.value)} maxLength={40} data-testid={`gn-batch-${i}`} /></Field>
                  <Field label={t('r.heatNo')} name={`lines.${i}.heatNo`} error={error}><input id={`gn-heatNo-${i}-i`} value={l.heatNo} onChange={(ev) => line(i, 'heatNo', ev.target.value)} maxLength={40} data-testid={`gn-heat-${i}`} /></Field>
                  <Field label={t('r.mfgDate')} name={`lines.${i}.mfgDate`} error={error}><input id={`gn-mfgDate-${i}-i`} type="date" max={today()} value={l.mfgDate} onChange={(ev) => line(i, 'mfgDate', ev.target.value)} data-testid={`gn-mfg-${i}`} /></Field></div>
                {l.stockTracked && <label className="pr-check"><input type="checkbox" checked={l.inspectionRequired} onChange={(ev) => line(i, 'inspectionRequired', ev.target.checked)} data-testid={`gn-insp-${i}`} /> {t('r.inspectionRequired')}</label>}
                {!l.stockTracked && <p className="muted">{t('r.directCharge')}</p>}</section>))}</fieldset>
          <div className="pr-actions pr-big">{[['MATERIAL', 'r.photoMaterial'], ['CHALLAN', 'g.photoChallan']].map(([kind, key]) => <PhotoButton key={kind} label={t(key)} done={Boolean(photos[kind])} onPick={(file) => setPhotos((x) => ({ ...x, [kind]: file }))} testId={`gn-photo-${kind.toLowerCase()}`} />)}</div>
          <div className="pr-actions pr-big"><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'save'} data-testid="gn-save">{busy === 'save' ? t('cls.working') : made ? t('g.tryAgain') : t('saveDraft')}</button><button type="button" className="btn btn-primary" disabled={Boolean(busy) || !online} aria-busy={busy === 'send'} onClick={() => save(true)} data-testid="gn-send">{busy === 'send' ? t('cls.working') : t('sendForApproval')}</button></div></form></>) : null}
    </section>
  );
}
