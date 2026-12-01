import { ScanInput } from './ScanParts.jsx';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { fmtQty, gr, gt, iv, today } from './api.js';
import { OfflineNotice, PhotoButton, filePhoto, useOnline } from './GateParts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { enqueue, useOffline } from '../../platform/offline/engine.js';

// Create GRN (part 16.03, FR-01, FR-07), a mobile screen for the storekeeper: pick the vehicle that was unloaded at the gate (or an order), count what came, say what is accepted, take the batch or heat number and the photos, and send for approval.
const blankLine = (l) => ({ poLineId: l.poLineId, itemId: l.itemId, item: l.item, uom: l.uom, balanceQty: l.balanceQty, batchTracked: l.batchTracked, stockTracked: l.stockTracked, receivedQty: '', acceptedQty: '', challanQty: '', batchNo: '', heatNo: '', mfgDate: '', inspectionRequired: l.inspectionRequired, wbsId: l.wbsId ?? null, costCodeId: l.costCodeId ?? null });
export default function GrnNewPage() {
  const t = useT('inv'); usePageTitle(t('r.newTitle')); const online = useOnline(); const sp = useSearch(); const session = useSession(); const perms = session.data?.permissions ?? [];
  // PACK-66 (D-674): without a connection the vehicles waiting for a receipt come from the phone's copy (master grn_ready) and the count is kept on
  // the phone as a command of the offline engine (form grn_count); it becomes the DRAFT receipt when the connection returns. Photos travel with it.
  const off = useOffline(); const offForm = (off.forms ?? []).find((x) => x.code === 'grn_count' && x.available); const useOff = !online && Boolean(offForm);
  const [offRow, setOffRow] = useState(null); const [note, setNote] = useState(null);
  const [src, setSrc] = useState({ gateInwardId: Number(sp.get('gate')) || null, poId: Number(sp.get('po')) || null }); const [q, setQ] = useState(''); const [f, setF] = useState(null); const [photos, setPhotos] = useState({}); const [error, setError] = useState(null); const [busy, setBusy] = useState(false);
  const rd = useQuery({ queryKey: ['inv', 'grn-ready'], queryFn: gr.ready, retry: false }); const sq = useQuery({ queryKey: ['inv', 'stores-pick'], queryFn: iv.stores, retry: false });
  const pq = useQuery({ queryKey: ['inv', 'grn-po-search', q], queryFn: () => gt.pos({ q }), enabled: q.length >= 2, retry: false });
  const pf = useQuery({ queryKey: ['inv', 'grn-prefill', src.gateInwardId, src.poId], queryFn: async () => { const d = await gr.prefill(src.gateInwardId ? { gateInwardId: src.gateInwardId } : { poId: src.poId }); setF({ storeId: d.storeId ? String(d.storeId) : '', challanNo: d.challanNo ?? '', challanDate: d.challanDate ?? '', invoiceNo: '', gateInwardId: d.gateInwardId, poId: d.poId, lines: d.lines.map(blankLine) }); return d; }, enabled: Boolean(src.gateInwardId || src.poId) && !useOff, retry: false });
  if (rd.error?.status === 403 || (session.isSuccess && !perms.includes('inv.grn.create'))) return <NoPermission what={t('r.newTitle')} permission="inv.grn.create" />;
  const set = (k, v) => setF((x) => ({ ...x, [k]: v })); const line = (i, k, v) => setF((x) => ({ ...x, lines: x.lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)) }));
  const body = () => ({ storeId: Number(f.storeId), ...(f.gateInwardId ? { gateInwardId: f.gateInwardId } : {}), ...(f.poId ? { poId: f.poId } : {}), challanNo: f.challanNo || null, challanDate: f.challanNo ? f.challanDate || null : null, invoiceNo: f.invoiceNo || null,
    lines: f.lines.filter((l) => Number(l.receivedQty) > 0).map((l) => ({ poLineId: l.poLineId, challanQty: l.challanQty ? Number(l.challanQty) : undefined, receivedQty: Number(l.receivedQty), acceptedQty: l.acceptedQty === '' ? undefined : Number(l.acceptedQty), batchNo: l.batchNo || null, heatNo: l.heatNo || null, mfgDate: l.mfgDate || null, inspectionRequired: l.stockTracked ? l.inspectionRequired : undefined, wbsId: l.wbsId, costCodeId: l.costCodeId })) });
  const pickOffline = (e) => { setOffRow(e); setSrc({ gateInwardId: e.id, poId: null }); setF({ storeId: '', challanNo: e.challanNo ?? '', challanDate: '', invoiceNo: '', gateInwardId: e.id, poId: null, lines: e.lines.map((l) => blankLine({ ...l, stockTracked: true, inspectionRequired: false })) }); };
  const saveOffline = async () => {
    setError(null); setBusy(true);
    try {
      await enqueue({ type: 'grn_count', values: { gateInwardId: f.gateInwardId, ...(f.challanNo ? { challanNo: f.challanNo } : {}), lines: f.lines.filter((l) => Number(l.receivedQty) > 0).map((l) => ({ poLineId: l.poLineId, receivedQty: String(l.receivedQty), ...(l.acceptedQty !== '' ? { acceptedQty: String(l.acceptedQty) } : {}) })) }, label: `${t('r.newTitle')} ${offRow?.docNo ?? ''}`, photos: Object.values(photos) });
      setNote(t('r.savedOffline')); setF(null); setSrc({ gateInwardId: null, poId: null }); setPhotos({});
    } catch (x) { setError({ form: x.message }); } finally { setBusy(false); }
  };
  const save = async (send) => { if (useOff) { await saveOffline(); return; } setError(null); setBusy(true); try { let d = await gr.create(body()); for (const [kind, file] of Object.entries(photos)) { const up = await filePhoto(file, 'inv_grn', d.id); d = await gr.act(d.id, 'photos', { fileId: up.id, kind }); } if (send) d = await gr.act(d.id, 'submit'); navigateTo(`/inv/grns?id=${d.id}`); } catch (x) { setError(errorInfo(x)); } finally { setBusy(false); } };
  const bad = !f || (!useOff && !f.storeId) || !f.lines.some((l) => Number(l.receivedQty) > 0);
  const vehicles = useOff ? off.masters?.grn_ready ?? [] : rd.data ?? [];
  const head = useOff ? { vendor: offRow?.material ?? '', poNo: offRow?.poNo, gateNo: offRow?.docNo, netKg: null } : pf.data;
  return (
    <section aria-labelledby="gn-h" data-testid="grn-new"><PageHeader id="gn-h" title={t('r.newTitle')} subtitle={t('r.newHelp')} meta={<Link to="/inv/grns">{t('r.grnTitle')}</Link>} /><OfflineNotice t={t} on={online} />
      {note && <p className="mdm-banner" role="status" data-testid="gn-offline-saved">{note}</p>}
      {!f && <div className="mdm-panel" data-testid="gn-source"><h2>{t('r.pickSource')}</h2>
        {!useOff && rd.isPending ? <Skeleton label={t('r.pickSource')} rows={2} /> : !useOff && rd.isError ? <ErrorState error={rd.error} onRetry={rd.refetch} /> : vehicles.length === 0 ? <p className="muted" data-testid="gn-none">{t('r.noGate')}</p>
          : <ul className="plain-list">{vehicles.map((e) => <li key={e.id} className="mdm-panel"><strong>{e.vehicleNo}</strong> · {e.docNo} · {e.material} · {e.poNo ?? t('g.noPo')} · {e.store} <button type="button" className="btn btn-primary" style={{ minHeight: 'var(--erp-target-large)' }} onClick={() => (useOff ? pickOffline(e) : setSrc({ gateInwardId: e.id, poId: null }))} data-testid={`gn-pick-${e.id}`}>{t('r.makeGrn')}</button></li>)}</ul>}
        <Field label={t('r.orSearchPo')} name="q" error={null}><input value={q} onChange={(ev) => setQ(ev.target.value)} style={{ minHeight: 'var(--erp-target-large)' }} placeholder={t('g.typeToSearch')} data-testid="gn-po-q" /></Field>
        {(pq.data ?? []).map((p) => <button key={p.id} type="button" className="btn" style={{ minHeight: 'var(--erp-target-large)' }} onClick={() => setSrc({ gateInwardId: null, poId: p.id })} data-testid={`gn-po-${p.id}`}>{p.docNo} · {p.vendor}</button>)}</div>}
      {src.gateInwardId || src.poId ? !useOff && pf.isPending ? <Skeleton label={t('r.newTitle')} rows={4} /> : !useOff && pf.isError ? <ErrorState error={pf.error} onRetry={pf.refetch} /> : f && (<>
        <ScanInput t={t} testId="gn-scan" onResult={(r) => { const i = f.lines.findIndex((l) => String(l.item).startsWith(`${r.code} `) || String(l.item) === r.code); if (i < 0) return; if (r.batchNo) line(i, 'batchNo', r.batchNo); setTimeout(() => document.querySelector(`[data-testid="gn-received-${i}"]`)?.focus(), 0); }} />
        <form className="mdm-panel" onSubmit={(ev) => { ev.preventDefault(); save(false); }} noValidate>
          <p><strong>{head.vendor}</strong> · {head.poNo ?? t('g.noPo')}{head.gateNo ? ` · ${head.gateNo}` : ''}{head.netKg != null ? ` · ${t('g.net')} ${fmtQty(head.netKg)} kg` : ''}</p>
          <div className="form-grid">{!useOff && <Field label={t('g.store')} name="storeId" error={error}><select value={f.storeId} onChange={(ev) => set('storeId', ev.target.value)} style={{ minHeight: 'var(--erp-target-large)' }} data-testid="gn-store"><option value="">{t('choose')}</option>{(sq.data ?? []).filter((s) => s.status === 'ACTIVE').map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></Field>}
            <Field label={t('g.challanNo')} name="challanNo" error={error}><input value={f.challanNo} onChange={(ev) => set('challanNo', ev.target.value)} maxLength={40} style={{ minHeight: 'var(--erp-target-large)' }} data-testid="gn-challan" /></Field>
            <Field label={t('r.invoiceNo')} name="invoiceNo" error={error}><input value={f.invoiceNo} onChange={(ev) => set('invoiceNo', ev.target.value)} maxLength={40} style={{ minHeight: 'var(--erp-target-large)' }} /></Field></div>
          {f.lines.length === 0 && <p className="field-error" role="alert">{t('r.noOpenLines')}</p>}
          {f.lines.map((l, i) => (
            <div key={l.poLineId} className="mdm-panel" data-testid={`gn-line-${i}`}><h3>{l.item}</h3><p className="muted">{t('r.ordered')}: {fmtQty(l.balanceQty)} {l.uom} ({t('g.balance')})</p>
              <div className="form-grid">
                <Field label={t('r.challanQty')} name={`lines.${i}.challanQty`} error={error}><input type="number" inputMode="decimal" min="0" step="0.001" value={l.challanQty} onChange={(ev) => line(i, 'challanQty', ev.target.value)} style={{ minHeight: 'var(--erp-target-large)' }} /></Field>
                <Field label={t('r.receivedQty')} name={`lines.${i}.receivedQty`} error={error}><input type="number" inputMode="decimal" min="0" step="0.001" value={l.receivedQty} onChange={(ev) => setF((x) => ({ ...x, lines: x.lines.map((m, j) => (j === i ? { ...m, receivedQty: ev.target.value, acceptedQty: ev.target.value } : m)) }))} style={{ minHeight: 'var(--erp-target-large)', fontSize: 18 }} data-testid={`gn-received-${i}`} /></Field>
                <Field label={t('r.acceptedQty')} name={`lines.${i}.acceptedQty`} error={error}><input type="number" inputMode="decimal" min="0" step="0.001" value={l.acceptedQty} onChange={(ev) => line(i, 'acceptedQty', ev.target.value)} style={{ minHeight: 'var(--erp-target-large)', fontSize: 18 }} data-testid={`gn-accepted-${i}`} /></Field>
                <Field label={t('r.rejectedQty')} name="rej" error={null}><output style={{ minHeight: 'var(--erp-target-large)', display: 'block', paddingTop: 12 }} data-testid={`gn-rejected-${i}`}>{fmtQty(Math.max(0, (Number(l.receivedQty) || 0) - (Number(l.acceptedQty === '' ? l.receivedQty : l.acceptedQty) || 0)))}</output></Field>
                <Field label={t('r.batchNo')} name={`lines.${i}.batchNo`} error={error}><input value={l.batchNo} onChange={(ev) => line(i, 'batchNo', ev.target.value)} maxLength={40} style={{ minHeight: 'var(--erp-target-large)' }} data-testid={`gn-batch-${i}`} /></Field>
                <Field label={t('r.heatNo')} name={`lines.${i}.heatNo`} error={error}><input value={l.heatNo} onChange={(ev) => line(i, 'heatNo', ev.target.value)} maxLength={40} style={{ minHeight: 'var(--erp-target-large)' }} /></Field>
                <Field label={t('r.mfgDate')} name={`lines.${i}.mfgDate`} error={error}><input type="date" max={today()} value={l.mfgDate} onChange={(ev) => line(i, 'mfgDate', ev.target.value)} style={{ minHeight: 'var(--erp-target-large)' }} /></Field></div>
              {l.stockTracked && <label className="check"><input type="checkbox" checked={l.inspectionRequired} onChange={(ev) => line(i, 'inspectionRequired', ev.target.checked)} data-testid={`gn-insp-${i}`} /> {t('r.inspectionRequired')}</label>}
              {!l.stockTracked && <p className="muted">{t('r.directCharge')}</p>}</div>))}
          <div className="actions-row">{[['MATERIAL', 'r.photoMaterial'], ['CHALLAN', 'g.photoChallan']].map(([kind, key]) => <PhotoButton key={kind} label={t(key)} done={Boolean(photos[kind])} onPick={(file) => setPhotos((x) => ({ ...x, [kind]: file }))} testId={`gn-photo-${kind.toLowerCase()}`} />)}</div>
          {error?.form && <p className="field-error" role="alert" data-testid="gn-error">{error.form}{error.fields ? ` ${Object.values(error.fields).join('; ')}` : ''}</p>}
          <div className="actions-row"><button type="submit" className="btn" style={{ minHeight: 52 }} disabled={busy || bad} data-testid="gn-save">{t('saveDraft')}</button><button type="button" className="btn btn-primary" style={{ minHeight: 52 }} disabled={busy || bad || !online} onClick={() => save(true)} data-testid="gn-send">{t('sendForApproval')}</button></div></form></>) : null}
    </section>
  );
}
