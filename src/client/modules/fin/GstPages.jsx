import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import ListReport from '../../platform/list/ListReport.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { gstinProblem } from '../../../shared/gst.js';
import { JN_TONE, gl, gst, money } from './api.js';
import { AskPanel, refocus, DownloadButton, DownloadError, useDownload, useGlRunner } from './JournalsPage.jsx';
import { FormErrors, check, keepInAddress } from './masterParts.jsx';

// Part 23.07: the GST pages — the e-invoice and e-way bill register (e-invoices with their status, error and retry; the IRN-due worklist; e-way bills with their
// validity, vehicle update, extension and cancellation) and the GST settings (dated versions proposed by the accounts manager and approved by the CFO, the GSP
// connector, the company GSTINs with their check, the tax engine to try).
// P661–P663: the sections carry fin-masters (44 px targets); the tab and the lists' search, filters, sort and page are kept in the address; a missing record
// says so (only a refusal is No permission); the e-way bills route lists the e-way bills alone and its records open under it; Export follows the export grant
// and covers every row; the new e-way bill form opens by its link only for who may make one; cancelling, the vehicle, an extension, withdrawing and deleting
// are asked on the page, not in a browser prompt; each form checks itself before it is sent (a summary that takes the focus, the values typed kept, the
// server's message at its field); prints and exports say they are working and a failure is said on the page.
const can = (session, p) => Boolean(session?.permissions?.includes(p));
const istToday = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const RUPEES = /^\d+(\.\d{1,2})?$/;
const INT = /^\d+$/;
const PIN = /^[1-9]\d{5}$/;
const STATE = /^\d{2}$/;
const HSN = /^\d{4,8}$/;
const VEHICLE = /^[A-Z]{2}[0-9A-Z]{2,4}[A-Z]{0,3}[0-9]{4}$|^TMP[0-9A-Z]{6,12}$/;
const plate = (v) => String(v ?? '').trim().toUpperCase().replace(/[\s-]+/g, '');
const gstinBad = (v) => Boolean(v) && Boolean(gstinProblem(String(v).trim().toUpperCase()));
const summary = (tf) => (n) => tf('masters.v.summary', { n });
// a record that does not exist (404) says so with the way back; only a refusal (403) is a missing right
const guardOf = (q, what, permission, missing) => (q.error?.status === 403 || (q.error?.status === 404 && !missing) ? <NoPermission what={what} permission={permission} /> : q.error?.status === 404 ? <div data-testid="gst-missing"><EmptyState title={missing.title} message={missing.body} action={<Link className="btn" to={missing.to}>{missing.back}</Link>} /></div> : q.isPending ? <Skeleton label={what} rows={4} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : null);
const TONE = { PENDING: 'IN_REVIEW', GENERATED: 'APPROVED', ACTIVE: 'APPROVED', PART_A: 'IN_REVIEW', FAILED: 'REJECTED', BLOCKED: 'REJECTED', CANCELLED: 'CANCELLED', EXPIRED: 'CANCELLED' };
const LEVEL = { GREEN: 'APPROVED', AMBER: 'IN_REVIEW', RED: 'RETURNED', BLOCKED: 'REJECTED' };
// Left and Right (and Home, End) move between the tabs; each tab names the panel it shows
const Tabs = ({ tabs, tab, setTab, label }) => {
  const keys = tabs.map(([k]) => k);
  const move = (e) => { const i = keys.indexOf(tab); const next = e.key === 'ArrowRight' ? keys[(i + 1) % keys.length] : e.key === 'ArrowLeft' ? keys[(i - 1 + keys.length) % keys.length] : e.key === 'Home' ? keys[0] : e.key === 'End' ? keys.at(-1) : null; if (next == null) return; e.preventDefault(); setTab(next); requestAnimationFrame(() => document.getElementById(`gst-tab-${next}`)?.focus()); };
  return <div className="actions-row" role="tablist" aria-label={label} onKeyDown={move}>{tabs.map(([k, l]) => <button key={k} id={`gst-tab-${k}`} type="button" role="tab" aria-selected={tab === k} aria-controls="gst-tab-panel" tabIndex={tab === k ? 0 : -1} className={`btn${tab === k ? ' btn-primary' : ''}`} onClick={() => setTab(k)} data-testid={`gst-tab-${k}`}>{l}</button>)}</div>;
};
const Rows = ({ rows }) => <dl className="gst-kv">{rows.filter(([, v]) => v != null && v !== '').map(([k, v]) => <div key={k} className="gst-kv-row"><dt className="muted">{k}</dt><dd>{v}</dd></div>)}</dl>;
// the list's own search, filters, sort and page belong to one tab: they are not carried into the next
const clearListAddress = () => { const p = new URLSearchParams(window.location.search); for (const k of [...p.keys()]) if (['q', 'sort', 'page', 'pageSize'].includes(k) || k.startsWith('filter[')) p.delete(k); const s = p.toString(); window.history.replaceState(window.history.state, '', `${window.location.pathname}${s ? `?${s}` : ''}`); };

// ---- one e-invoice ----
function Einvoice({ id, base }) {
  const t = useT('gst'); const q = useQuery({ queryKey: ['gl', 'gst-einv', id], queryFn: () => gst.einvoice(id), retry: false }); const { error, note, busy, run } = useGlRunner(); usePageTitle(t('ei.one'));
  const dl = useDownload(); const [asking, setAsking] = useState(false);
  const g = guardOf(q, t('ei.one'), 'fin.einvoice.view', { title: t('gx.missingEinv'), body: t('gx.missingBody'), to: base, back: t('gx.backEinv') }); if (g) return g; const x = q.data;
  return (
    <div data-testid="gst-einvoice" data-status={x.status}>
      <PageHeader id="gei-h" title={<>{x.documentNo} <StatusBadge status={TONE[x.status]} label={t(`ei.st.${x.status}`)} /></>} subtitle={`${t(`ei.kind.${x.kind}`)} · ${x.documentDate} · ${money(x.total)}${x.mode === 'SANDBOX' ? ` · ${t('gst.sandbox')}` : ''}`} meta={<Link to={base}>{t('ei.title')}</Link>} />
      <FormErrors error={asking ? null : error} testid="gst-einv-errors" />{note && <p className="mdm-banner" role="status" data-testid="gst-note">{note}</p>}
      {x.error && x.status !== 'GENERATED' && <p className="field-error" role="alert" data-testid="gst-einv-error">{x.errorCode ? `${x.errorCode}: ` : ''}{x.error}</p>}
      <div className="mdm-panel"><Rows rows={[[t('ei.supplier'), x.sellerGstin], [t('ei.recipient'), x.buyerGstin ?? 'URP'], [t('ei.taxable'), money(x.taxable)], [t('ei.tax'), money(x.tax)], [t('ei.total'), money(x.total)], [t('ei.irn'), x.irn], [t('ei.ack'), x.ackNo ? `${x.ackNo} · ${x.ackDate}` : null], [t('ei.reportBy'), x.dueBy], [t('ei.attempts'), String(x.attempts)], [t('ei.cancelled'), x.cancelledAt ? `${x.cancelledAt} · ${x.cancelReason}: ${x.cancelRemark}` : null]]} /></div>
      {x.status === 'GENERATED' && <div className="mdm-panel gst-qr"><img src={`/api/v1/fin/einvoices/${x.id}/qr`} alt={t('ei.qrAlt', { no: x.documentNo })} width={168} height={168} data-testid="gst-qr" /><span className="muted small">{t('ei.qrNote')}</span></div>}
      <div className="actions-row ff-actionbar">
        {x.can.retry && <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => gst.einvAct(x.id, 'retry'), t('ei.retried'))} data-testid="gst-retry">{t('ei.retry')}</button>}
        {x.can.print && <DownloadButton dl={dl} path={`/einvoices/${x.id}/print`} name={`${x.documentNo.replaceAll('/', '-')}-e-invoice.pdf`} label={t('ei.print')} testid="gst-print" />}
        {x.can.cancel && !asking && <button type="button" className="btn" disabled={busy} onClick={() => setAsking(true)} data-testid="gst-cancel">{t('ei.cancel')}</button>}
      </div>
      <DownloadError dl={dl} testid="gst-file-error" />
      {asking && <AskPanel title={`${t('ei.cancel')} · ${x.documentNo}`} question={t('gx.cancelEinvQ')} needReason reasonMax={100} confirm={t('ei.cancel')} busy={busy} serverError={error} onClose={() => setAsking(false)}
        onConfirm={({ reason }) => run(() => gst.einvAct(x.id, 'cancel', { reasonCode: '2', remark: reason }), t('ei.cancelledNote')).then((r) => { if (r) setAsking(false); })} testid="gst-ask" />}
      <h2>{t('gst.log')}</h2>
      {x.log.length === 0 ? <EmptyState compact title={t('gst.noLog')} message={t('gst.noLogBody')} /> : <ul className="lp-list gst-log" aria-label={t('gst.log')}>{x.log.map((l) => <li key={l.id}><StatusBadge status={l.outcome === 'OK' ? 'APPROVED' : 'REJECTED'} label={l.outcome} /> <span>{l.at.slice(0, 19).replace('T', ' ')} · {l.action} · {l.by}{l.error ? ` · ${l.error}` : ''}{l.correlationId ? <span className="muted small"> ({l.correlationId})</span> : null}</span></li>)}</ul>}
    </div>
  );
}

// ---- the IRN-due worklist ----
function Due({ base }) {
  const t = useT('gst'); const session = useSession(); const q = useQuery({ queryKey: ['gl', 'gst-due'], queryFn: gst.due, retry: false }); const { error, note, busy, run } = useGlRunner();
  const g = guardOf(q, t('due.title'), 'fin.einvoice.view'); if (g) return g; const x = q.data;
  return (
    <div data-testid="gst-due"><FormErrors error={error} testid="gst-due-errors" />{note && <p className="mdm-banner" role="status" data-testid="gst-note">{note}</p>}
      <KpiRow label={t('due.title')}><KpiTile label={t('due.open')} value={String(x.counts.total)} valueTestid="gst-due-total" /><KpiTile label={t('due.amber')} value={String(x.counts.amber)} /><KpiTile label={t('due.red')} value={String(x.counts.red)} /><KpiTile label={t('due.blocked')} value={String(x.counts.blocked)} /></KpiRow>
      <p className="muted small">{x.windowApplies ? t('due.window', { days: x.windowDays, alerts: x.alertDays.join(', ') }) : t('due.noWindow')}</p>
      {x.rows.length === 0 ? <EmptyState title={t('due.none')} message={t('due.noneBody')} /> : <ul className="lp-list" aria-label={t('due.title')}>{x.rows.map((r) => (
        <li key={`${r.documentType}${r.documentId}`} className="mdm-panel gst-card" data-testid="gst-due-row" data-level={r.level}>
          <div className="gst-card-head"><strong>{r.documentNo}</strong><StatusBadge status={LEVEL[r.level]} label={r.daysLeft == null ? t('due.noLimit') : r.daysLeft < 0 ? t('due.lapsed') : t('due.daysLeft', { n: r.daysLeft })} /></div>
          <span className="muted small">{t(`due.kind.${r.documentType}`)} · {r.date} · {money(r.value)}{r.recipientGstin ? ` · ${r.recipientGstin}` : ''}{r.status !== 'NONE' ? ` · ${t(`ei.st.${r.status}`)}` : ''}</span>
          {r.error && <span className="field-error small">{r.error}</span>}
          <div className="actions-row">
            {r.can.generate && <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} aria-label={`${t('due.generate')}: ${r.documentNo}`} onClick={() => run(() => gst.generate({ documentType: r.documentType, documentId: r.documentId }), t('ei.generated')).then(() => q.refetch())} data-testid={`gst-gen-${r.documentId}`}>{t('due.generate')}</button>}
            {r.can.retry && <button type="button" className="btn" disabled={busy} aria-label={`${t('ei.retry')}: ${r.documentNo}`} onClick={() => run(() => gst.einvAct(r.einvoiceId, 'retry'), t('ei.retried')).then(() => q.refetch())}>{t('ei.retry')}</button>}
            {r.einvoiceId && <Link className="btn" to={`${base}?id=${r.einvoiceId}`} aria-label={`${t('due.open1')}: ${r.documentNo}`}>{t('due.open1')}</Link>}
          </div>
        </li>))}</ul>}
      {!can(session.data, 'fin.einvoice.generate') && <p className="muted small">{t('due.readOnly')}</p>}
    </div>
  );
}

// ---- e-way bills ----
function EwbForm({ onDone, onClose }) {
  const t = useT('gst'); const tf = useT('fin'); const src = useQuery({ queryKey: ['gl', 'gst-ewb-sources'], queryFn: gst.ewbSources, retry: false }); const [pick, setPick] = useState(''); const [f, setF] = useState(null); const { error, setError, busy, run } = useGlRunner();
  const head = useRef(null); useEffect(() => { head.current?.focus(); }, []);
  const g = guardOf(src, t('ewb.new'), 'fin.ewaybill.generate');
  const choose = async (v) => { setPick(v); setError(null); if (!v) { setF(null); return; } const [documentType, documentId] = v.split(':'); const p = await run(() => gst.ewbPrepare({ documentType, documentId })); if (p) setF({ ...p, distance: '', vehicleNo: p.vehicleNo ?? '', toPin: p.toPin ?? '', fromPin: p.fromPin ?? '', hsn: p.hsn ?? '' }); };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const labels = { doc: t('ewb.document'), fromGstin: t('ewb.fromGstin'), toGstin: t('ewb.toGstin'), fromState: t('ewb.fromState'), toState: t('ewb.toState'), fromPin: t('ewb.fromPin'), toPin: t('ewb.toPin'), distance: t('ewb.distance'), hsn: t('ewb.hsn'), vehicleNo: t('ewb.vehicle') };
  // checked as the server checks them: the GSTINs, the state codes, the PINs, the distance (whole km, 1 to 4000), the HSN and the registration number
  const send = async (e) => {
    e.preventDefault();
    if (!check(setError, { doc: !f && t('gx.v.document'), ...(f ? { fromGstin: gstinBad(f.fromGstin) && t('gx.v.gstin'), toGstin: f.toGstin && f.toGstin !== 'URP' && gstinBad(f.toGstin) && t('gx.v.gstin'), fromState: f.fromState && !STATE.test(String(f.fromState).trim()) && t('gx.v.state'), toState: f.toState && !STATE.test(String(f.toState).trim()) && t('gx.v.state'), fromPin: f.fromPin && !PIN.test(String(f.fromPin).trim()) && t('gx.v.pin'), toPin: f.toPin && !PIN.test(String(f.toPin).trim()) && t('gx.v.pin'), distance: !(INT.test(String(f.distance).trim()) && Number(f.distance) >= 1 && Number(f.distance) <= 4000) && t('gx.v.km'), hsn: f.hsn && !HSN.test(String(f.hsn).trim()) && t('gx.v.hsn'), vehicleNo: f.vehicleNo && !VEHICLE.test(plate(f.vehicleNo)) && t('gx.v.vehicle') } : {}) }, summary(tf))) return;
    const r = await run(() => gst.ewbCreate({ documentType: f.documentType, documentId: f.documentId, fromGstin: f.fromGstin || undefined, toGstin: f.toGstin || null, fromState: f.fromState || undefined, toState: f.toState || undefined, fromPin: f.fromPin || undefined, toPin: f.toPin || undefined, distance: Number(f.distance), hsn: f.hsn || undefined, vehicleNo: f.vehicleNo || null }), t('ewb.made')); if (r) onDone(r);
  };
  return (
    <form className="mdm-panel" data-testid="gst-ewb-form" onSubmit={send} noValidate aria-labelledby="gst-ewb-form-h">
      <h2 id="gst-ewb-form-h" tabIndex={-1} ref={head}>{t('ewb.new')}</h2>
      {g ?? <>
        <FormErrors error={error} labels={labels} testid="gst-ewb-errors" />
        <Field label={t('ewb.document')} name="doc" error={error}><select name="doc" value={pick} onChange={(e) => choose(e.target.value)} data-testid="gst-ewb-doc"><option value="">—</option>{src.data.map((s) => <option key={`${s.documentType}:${s.documentId}`} value={`${s.documentType}:${s.documentId}`}>{t(`due.kind.${s.documentType}`)} {s.documentNo} · {s.date}{s.value ? ` · ${money(s.value)}` : ''}</option>)}</select></Field>
        {src.data.length === 0 && <EmptyState compact title={t('ewb.noSources')} message={t('ewb.noSourcesBody')} />}
        {f && <>
          {f.existing && <p className="mdm-banner">{t('ewb.exists', { no: f.existing.ewbNo ?? '—' })}</p>}
          {!f.enabled && <p className="field-error">{t('ewb.off')}</p>}
          <p className="muted small">{f.required ? t('ewb.required') : t('ewb.notRequired', { threshold: money(f.threshold) })}</p>
          <div className="form-grid">
            <Field label={t('ewb.fromGstin')} name="fromGstin" error={error}><input name="fromGstin" value={f.fromGstin ?? ''} onChange={set('fromGstin')} maxLength={15} autoCapitalize="characters" /></Field>
            <Field label={t('ewb.toGstin')} name="toGstin" error={error}><input name="toGstin" value={f.toGstin ?? ''} onChange={set('toGstin')} maxLength={15} autoCapitalize="characters" /></Field>
            <Field label={t('ewb.fromState')} name="fromState" error={error}><input name="fromState" inputMode="numeric" value={f.fromState ?? ''} onChange={set('fromState')} maxLength={2} /></Field>
            <Field label={t('ewb.toState')} name="toState" error={error}><input name="toState" inputMode="numeric" value={f.toState ?? ''} onChange={set('toState')} maxLength={2} /></Field>
            <Field label={t('ewb.fromPin')} name="fromPin" error={error}><input name="fromPin" inputMode="numeric" value={f.fromPin} onChange={set('fromPin')} maxLength={6} /></Field>
            <Field label={t('ewb.toPin')} name="toPin" error={error}><input name="toPin" inputMode="numeric" value={f.toPin} onChange={set('toPin')} maxLength={6} data-testid="gst-ewb-topin" /></Field>
            <Field label={t('ewb.distance')} name="distance" error={error}><input name="distance" inputMode="numeric" value={f.distance} onChange={set('distance')} required data-testid="gst-ewb-distance" /></Field>
            <Field label={t('ewb.hsn')} name="hsn" error={error}><input name="hsn" inputMode="numeric" value={f.hsn} onChange={set('hsn')} maxLength={8} /></Field>
            <Field label={t('ewb.vehicle')} name="vehicleNo" error={error}><input name="vehicleNo" value={f.vehicleNo} onChange={set('vehicleNo')} maxLength={15} autoCapitalize="characters" data-testid="gst-ewb-vehicle" /></Field>
          </div>
          <p className="muted small">{t('ewb.value', { value: money(f.value), tax: money(f.tax) })}</p>
        </>}
        <div className="actions-row ff-actionbar">
          <button type="submit" className="btn btn-primary" disabled={busy || (f && (!f.enabled || Boolean(f.existing)))} aria-busy={busy || undefined} data-testid="gst-ewb-go">{t('ewb.generate')}</button>
          <button type="button" className="btn" onClick={onClose} data-testid="gst-ewb-close">{tf('masters.notNow')}</button>
        </div>
      </>}
      {g && <div className="actions-row"><button type="button" className="btn" onClick={onClose} data-testid="gst-ewb-close">{tf('masters.notNow')}</button></div>}
    </form>
  );
}
/** The vehicle of Part B and an extension: asked on the page with the place the vehicle is at and the reason the portal records (3 to 50 characters each). */
function EwbAction({ kind, x, busy, run, onClose, onReload }) {
  const t = useT('gst'); const tf = useT('fin'); const [f, setF] = useState({ value: '', place: '', remark: '' }); const [err, setErr] = useState(null);
  const head = useRef(null); const opener = useRef(document.activeElement); useEffect(() => { head.current?.focus(); }, []);
  const close = () => { onClose(); refocus(opener.current); };
  const vehicle = kind === 'vehicle'; const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const labels = { value: vehicle ? t('ewb.vehicle') : t('ewb.kmLeft'), place: t('gx.fromPlace'), remark: t('gx.remark'), vehicleNo: t('ewb.vehicle'), remainingKm: t('ewb.kmLeft'), fromPlace: t('gx.fromPlace') };
  const go = async (e) => {
    e.preventDefault();
    if (!check(setErr, { value: vehicle ? !VEHICLE.test(plate(f.value)) && t('gx.v.vehicle') : !(INT.test(f.value.trim()) && Number(f.value) >= 1 && Number(f.value) <= 4000) && t('gx.v.km'), place: f.place.trim().length < 3 && t('gx.v.fromPlace'), remark: f.remark.trim().length < 3 && t('gx.v.remark') }, summary(tf))) return;
    setErr(null);
    const r = await run(() => (vehicle ? gst.ewbAct(x.id, 'vehicle', { vehicleNo: f.value, fromPlace: f.place.trim(), reasonCode: '4', remark: f.remark.trim(), version: x.version }) : gst.ewbAct(x.id, 'extend', { remainingKm: Number(f.value), fromPlace: f.place.trim(), reasonCode: '99', remark: f.remark.trim() })), vehicle ? t('ewb.vehicleDone') : t('ewb.extended'));
    if (r) onClose(); else setErr(null);
  };
  return (
    <form className="mdm-panel gl-ask" onSubmit={go} noValidate aria-labelledby={`gst-${kind}-h`} data-testid={`gst-ewb-${kind}`}>
      <h2 id={`gst-${kind}-h`} tabIndex={-1} ref={head}>{vehicle ? t('ewb.partB') : t('ewb.extend')}</h2>
      <FormErrors error={err ?? x.runError} labels={labels} testid={`gst-ewb-${kind}-errors`} action={x.runError?.status === 409 ? <button type="button" className="btn" onClick={onReload} data-testid="gst-ewb-reload">{t('gx.reload')}</button> : null} />
      <div className="form-grid">
        {vehicle ? <Field label={t('ewb.vehicle')} name="value" error={err ?? (x.runError?.fields?.vehicleNo ? { fields: { value: x.runError.fields.vehicleNo } } : null)}><input name="value" value={f.value} onChange={set('value')} autoCapitalize="characters" maxLength={15} data-testid="gst-ewb-newveh" /></Field>
          : <Field label={t('ewb.kmLeft')} name="value" error={err ?? (x.runError?.fields?.remainingKm ? { fields: { value: x.runError.fields.remainingKm } } : null)}><input name="value" inputMode="numeric" value={f.value} onChange={set('value')} data-testid="gst-ewb-km" /></Field>}
        <Field label={t('gx.fromPlace')} name="place" error={err}><input name="place" value={f.place} onChange={set('place')} maxLength={50} data-testid={`gst-ewb-${kind}-place`} /></Field>
        <Field label={t('gx.remark')} name="remark" error={err}><input name="remark" value={f.remark} onChange={set('remark')} maxLength={50} data-testid={`gst-ewb-${kind}-remark`} /></Field>
      </div>
      <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid={vehicle ? 'gst-ewb-partb' : 'gst-ewb-extend-go'}>{vehicle ? t('ewb.updateVehicle') : t('ewb.extend')}</button><button type="button" className="btn" onClick={close} data-testid={`gst-ewb-${kind}-cancel`}>{tf('masters.notNow')}</button></div>
    </form>
  );
}
function Ewb({ id, base }) {
  const t = useT('gst'); const q = useQuery({ queryKey: ['gl', 'gst-ewb', id], queryFn: () => gst.ewb(id), retry: false }); const { error, setError, note, busy, run } = useGlRunner(); const [open, setOpen] = useState(null); usePageTitle(t('ewb.one'));
  const g = guardOf(q, t('ewb.one'), 'fin.ewaybill.view', { title: t('gx.missingEwb'), body: t('gx.missingBody'), to: base, back: t('gx.backEwb') }); if (g) return g; const x = q.data;
  const opening = (k) => { setError(null); setOpen(k); };
  return (
    <div data-testid="gst-ewb" data-status={x.status}>
      <PageHeader id="gew-h" title={<>{x.ewbNo ?? x.docNo} <StatusBadge status={TONE[x.status]} label={t(`ewb.st.${x.status}`)} /></>} subtitle={`${x.documentNo} · ${x.fromState} → ${x.toState} · ${x.distance} km${x.mode === 'SANDBOX' ? ` · ${t('gst.sandbox')}` : ''}`} meta={<Link to={base}>{t('ewb.title')}</Link>} />
      {!open && <FormErrors error={error} testid="gst-ewb-errors" />}{note && <p className="mdm-banner" role="status" data-testid="gst-note">{note}</p>}{x.error && x.status === 'FAILED' && <p className="field-error" role="alert">{x.error}</p>}
      <KpiRow label={t('ewb.one')}><KpiTile label={t('ewb.validUntil')} value={x.validUntil ? new Date(x.validUntil).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : '—'} valueTestid="gst-ewb-valid" /><KpiTile label={t('ewb.hoursLeft')} value={x.hoursLeft == null ? '—' : String(Math.round(x.hoursLeft))} /><KpiTile label={t('ewb.extensions')} value={String(x.extensions)} /></KpiRow>
      <div className="mdm-panel"><Rows rows={[[t('ewb.fromGstin'), x.fromGstin], [t('ewb.toGstin'), x.toGstin ?? 'URP'], [t('ewb.pins'), `${x.fromPin} → ${x.toPin}`], [t('ewb.hsn'), x.hsn], [t('ewb.valueL'), money(x.value)], [t('ewb.vehicle'), x.vehicleNo ?? t('ewb.noVehicle')], [t('ewb.generatedAt'), x.ewbDate?.slice(0, 19).replace('T', ' ')]]} /></div>
      {open === 'vehicle' || open === 'extend' ? <EwbAction kind={open} x={{ ...x, runError: error }} busy={busy} run={run} onClose={() => setOpen(null)} onReload={() => { setError(null); q.refetch(); }} />
        : open === 'cancel' ? <AskPanel title={`${t('ewb.cancel')} · ${x.ewbNo ?? x.docNo}`} question={t('gx.cancelEwbQ')} needReason reasonMax={50} confirm={t('ewb.cancel')} busy={busy} serverError={error} onClose={() => setOpen(null)} onConfirm={({ reason }) => run(() => gst.ewbAct(x.id, 'cancel', { reasonCode: '4', remark: reason }), t('ewb.cancelledNote')).then((r) => { if (r) setOpen(null); })} testid="gst-ask" />
          : <div className="actions-row ff-actionbar">
            {x.can.vehicle && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => opening('vehicle')} data-testid="gst-ewb-vehicle-open">{t('ewb.updateVehicle')}</button>}
            {x.can.extend && <button type="button" className="btn" disabled={busy} onClick={() => opening('extend')} data-testid="gst-ewb-extend">{t('ewb.extend')}</button>}
            {x.can.retry && <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => gst.ewbAct(x.id, 'retry'), t('ei.retried'))}>{t('ei.retry')}</button>}
            {x.can.cancel && <button type="button" className="btn" disabled={busy} onClick={() => opening('cancel')} data-testid="gst-ewb-cancel">{t('ewb.cancel')}</button>}
          </div>}
      <h2>{t('ewb.history')}</h2>
      <ul className="lp-list gst-log">{x.history.map((h, i) => <li key={i}>{h.at.slice(0, 19).replace('T', ' ')} · {t(`ewb.h.${h.what}`)}{h.vehicleNo ? ` · ${h.vehicleNo}` : ''}{h.reason ? ` · ${h.reason}` : ''} · {h.by}</li>)}</ul>
    </div>
  );
}

function EwbList({ base, session, adding, setAdding }) {
  const t = useT('gst'); const mayMake = can(session.data, 'fin.ewaybill.generate');
  // the button that opened the form takes the focus back when it closes
  const close = () => { setAdding(false); requestAnimationFrame(() => [...document.querySelectorAll('[data-testid="gst-ewb-list"] button')].find((b) => b.textContent.trim() === t('ewb.new'))?.focus()); };
  return (
    <div data-testid="gst-ewb-list">
      {adding && (session.isPending ? <Skeleton label={t('ewb.new')} rows={4} /> : mayMake ? <EwbForm onDone={(r) => navigateTo(`${base}?ewb=${r.id}`)} onClose={close} /> : <NoPermission what={t('ewb.new')} permission="fin.ewaybill.generate" />)}
      <ListReport listCode="fin.ewaybills" endpoint="/fin/ewaybills" exportEndpoint="/ui/lists/fin.ewaybills/export" csvExportEndpoint="/fin/ewaybills/export" exportPermission="fin.ewaybill.export" address clampPage title={t('ewb.title')} session={session.data} rowHref={(r) => `${base}?ewb=${r.id}`} onOpen={(r) => navigateTo(`${base}?ewb=${r.id}`)} cardFields={['ewbNo', 'documentNo', 'vehicleNo', 'validUntil', 'hoursLeft', 'status']} statusKey="status"
        newAction={adding ? undefined : { label: t('ewb.new'), permission: 'fin.ewaybill.generate', onClick: () => setAdding(true) }} empty={{ title: t('ewb.emptyTitle'), text: t('ewb.emptyBody') }} />
    </div>
  );
}

/** P662: the e-way bills alone, for the store and transport people who do not see e-invoices; their records open under this route. */
export function EwayBillRegisterPage() {
  const t = useT('gst'); usePageTitle(t('ewb.title')); const sp = useSearch(); const session = useSession(); const base = '/finance/e-way-bills';
  const [adding, setAdding0] = useState(Boolean(sp.get('new'))); const setAdding = (v) => { setAdding0(v); keepInAddress({ new: v ? '1' : '' }); };
  if (Number(sp.get('ewb'))) return <section aria-labelledby="gew-h" className="fin-masters"><Ewb id={Number(sp.get('ewb'))} base={base} /></section>;
  return (
    <section aria-labelledby="gst-h" data-testid="gst-register" className="fin-masters">
      <PageHeader id="gst-h" title={t('ewb.title')} subtitle={t('gx.ewbIntro')} meta={can(session.data, 'fin.einvoice.view') ? <Link to="/finance/e-invoices">{t('ei.title')}</Link> : null} />
      <EwbList base={base} session={session} adding={adding} setAdding={setAdding} />
    </section>
  );
}
export function EinvoiceRegisterPage() {
  const t = useT('gst'); usePageTitle(t('ei.title')); const sp = useSearch(); const session = useSession(); const base = '/finance/e-invoices';
  const tabs = [['einv', t('ei.tab')], ['due', t('due.tab')], ['ewb', t('ewb.tab')]].filter(([k]) => (k === 'ewb' ? can(session.data, 'fin.ewaybill.view') : can(session.data, 'fin.einvoice.view')));
  // the tab is kept in the address (the first is left out); a tab of the address the role does not see falls back to the first
  const [want, setWant] = useState(sp.get('tab') ?? 'einv'); const tab = tabs.some(([k]) => k === want) ? want : (tabs[0]?.[0] ?? 'einv');
  const [adding, setAdding0] = useState(Boolean(sp.get('new'))); const setAdding = (v) => { setAdding0(v); keepInAddress({ new: v ? '1' : '' }); };
  const setTab = (k) => { if (k !== tab) clearListAddress(); setWant(k); setAdding0(false); keepInAddress({ tab: k === 'einv' ? '' : k, new: '' }); };
  if (Number(sp.get('id'))) return <section aria-labelledby="gei-h" className="fin-masters"><Einvoice id={Number(sp.get('id'))} base={base} /></section>;
  if (Number(sp.get('ewb'))) return <section aria-labelledby="gew-h" className="fin-masters"><Ewb id={Number(sp.get('ewb'))} base={`${base}?tab=ewb`} /></section>;
  return (
    <section aria-labelledby="gst-h" data-testid="gst-register" className="fin-masters">
      <PageHeader id="gst-h" title={t('ei.title')} subtitle={t('ei.intro')} meta={can(session.data, 'fin.gst_setting.view') ? <Link to="/finance/gst-settings">{t('set.title')}</Link> : null} />
      <Tabs tabs={tabs} tab={tab} setTab={setTab} label={t('ei.title')} />
      <div role="tabpanel" id="gst-tab-panel" aria-labelledby={`gst-tab-${tab}`}>
        {tab === 'einv' && <ListReport listCode="fin.einvoices" endpoint="/fin/einvoices" exportEndpoint="/ui/lists/fin.einvoices/export" csvExportEndpoint="/fin/einvoices/export" exportPermission="fin.einvoice.export" address clampPage title={t('ei.tab')} session={session.data} rowHref={(r) => `${base}?id=${r.id}`} onOpen={(r) => navigateTo(`${base}?id=${r.id}`)} cardFields={['documentNo', 'documentDate', 'total', 'irn', 'status']} statusKey="status" dateKey="documentDate" empty={{ title: t('ei.emptyTitle'), text: t('ei.emptyBody') }} />}
        {tab === 'due' && <Due base={base} />}
        {tab === 'ewb' && <EwbList base={base} session={session} adding={adding} setAdding={setAdding} />}
      </div>
    </section>
  );
}

// ---- GST settings ----
const SET_FIELDS = [
  ['einvoice', [['einvoiceEnabled', 'bool'], ['aato', 'money'], ['einvoiceThreshold', 'money'], ['irnWindowAato', 'money'], ['irnWindowDays', 'int'], ['irnAlertDays', 'list'], ['irnCancelHours', 'int']]],
  ['eway', [['ewayEnabled', 'bool'], ['ewayThreshold', 'money'], ['ewayMaxDocAgeDays', 'int'], ['ewayKmPerDay', 'int'], ['ewayOdcKmPerDay', 'int'], ['ewayExtWindowHours', 'int'], ['ewayExtCapDays', 'int'], ['ewayCancelHours', 'int'], ['ewayAlertHours', 'int']]],
  ['gsp', [['gspConnector', 'connector'], ['gspMode', 'mode']]],
];
const shown = (t, k, ty, v) => (ty === 'bool' ? (v ? t('set.on') : t('set.off')) : ty === 'mode' && v ? t(`set.${v}`) : ty === 'money' ? money(v) : ty === 'list' ? (v ?? []).join(', ') : v == null || v === '' ? '—' : String(v));
const UNIT = { money: 'gx.u.rupees', int: null, list: 'gx.u.days' };
function SettingsForm({ cur, connectors, onDone, onClose }) {
  const t = useT('gst'); const tf = useT('fin'); const [f, setF] = useState({ ...cur, effectiveFrom: istToday(), changeNote: '', irnAlertDays: (cur.irnAlertDays ?? []).join(', ') }); const { error, setError, busy, run } = useGlRunner(); const [made, setMade] = useState(null);
  const head = useRef(null); useEffect(() => { head.current?.focus(); }, []);
  const set = (k, ty) => (e) => setF({ ...f, [k]: ty === 'bool' ? e.target.checked : e.target.value });
  const body = () => { const b = { effectiveFrom: f.effectiveFrom, changeNote: f.changeNote }; for (const [, fs] of SET_FIELDS) for (const [k, ty] of fs) b[k] = ty === 'int' ? Number(f[k]) : ty === 'list' ? String(f[k]).split(/[,\s]+/).filter(Boolean).map(Number) : ty === 'money' ? String(f[k] ?? '0') : ty === 'connector' ? (f[k] || null) : f[k]; return b; };
  const labels = { effectiveFrom: t('set.f.effectiveFrom'), changeNote: t('set.f.changeNote'), ...Object.fromEntries(SET_FIELDS.flatMap(([, fs]) => fs.map(([k]) => [k, t(`set.f.${k}`)]))) };
  const problems = () => { const p = { effectiveFrom: !ISO.test(f.effectiveFrom ?? '') && t('gx.v.date'), changeNote: String(f.changeNote).trim().length < 3 && t('gx.v.note') };
    for (const [, fs] of SET_FIELDS) for (const [k, ty] of fs) { const v = String(f[k] ?? '').trim(); p[k] = ty === 'money' ? !RUPEES.test(v) && t('gx.v.amount') : ty === 'int' ? !(INT.test(v) && Number(v) >= 1) && t('gx.v.int') : ty === 'list' ? !(/^\d+([,\s]+\d+)*$/.test(v) && v.split(/[,\s]+/).length <= 5 && v.split(/[,\s]+/).every((d) => Number(d) >= 1)) && t('gx.v.days') : false; }
    return p; };
  // a send that failed after the draft was made changes that draft when tried again (no second draft)
  const send = async (e) => { e.preventDefault(); if (!check(setError, problems(), summary(tf))) return;
    const r = await run(async () => { const x = made ? await gst.updateSettings(made.id, { ...body(), version: made.version }) : await gst.createSettings(body()); setMade(x); await gst.settingsAct(x.id, 'submit'); return x; }, t('set.sent')); if (r) onDone(); };
  return (
    <form className="mdm-panel" data-testid="gst-set-form" onSubmit={send} noValidate aria-labelledby="gst-set-form-h">
      <h2 id="gst-set-form-h" tabIndex={-1} ref={head}>{t('set.new')}</h2><p className="muted small">{t('set.newIntro')}</p>
      <FormErrors error={error} labels={labels} testid="gst-set-errors" />
      <div className="form-grid">
        <Field label={t('set.f.effectiveFrom')} name="effectiveFrom" error={error}><input name="effectiveFrom" type="date" value={f.effectiveFrom} onChange={set('effectiveFrom')} /></Field>
        <Field label={t('set.f.changeNote')} name="changeNote" error={error}><input name="changeNote" value={f.changeNote} onChange={set('changeNote')} maxLength={300} required data-testid="gst-set-note" /></Field>
      </div>
      {SET_FIELDS.map(([grp, fs]) => <fieldset key={grp} className="mdm-panel"><legend>{t(`set.g.${grp}`)}</legend><p className="muted small">{t(`set.g.${grp}.d`)}</p><div className="form-grid">{fs.map(([k, ty]) => (
        ty === 'bool' ? <label key={k} className="check"><input type="checkbox" name={k} checked={Boolean(f[k])} onChange={set(k, 'bool')} data-testid={`gst-set-${k}`} />{t(`set.f.${k}`)}</label>
          : <Field key={k} label={t(`set.f.${k}`)} name={k} error={error} hint={UNIT[ty] ? t(UNIT[ty]) : undefined}>{ty === 'connector' ? <select name={k} value={f[k] ?? ''} onChange={set(k)} data-testid="gst-set-connector"><option value="">—</option>{connectors.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.name} ({c.provider}, {c.status})</option>)}</select>
            : ty === 'mode' ? <select name={k} value={f[k]} onChange={set(k)}><option value="SANDBOX">{t('set.SANDBOX')}</option><option value="PRODUCTION">{t('set.PRODUCTION')}</option></select>
              : <input name={k} inputMode={ty === 'money' ? 'decimal' : 'numeric'} value={f[k] ?? ''} onChange={set(k)} data-testid={`gst-set-${k}`} />}</Field>))}</div></fieldset>)}
      <div className="actions-row ff-actionbar"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="gst-set-go">{t('set.send')}</button><button type="button" className="btn" onClick={onClose} data-testid="gst-set-close">{tf('masters.notNow')}</button></div>
    </form>
  );
}
function Version({ id }) {
  const t = useT('gst'); const tf = useT('fin'); const q = useQuery({ queryKey: ['gl', 'gst-set', id], queryFn: () => gst.settingsOne(id), retry: false }); const { error, setError, note, busy, run } = useGlRunner(); const [comment, setComment] = useState(''); const [asking, setAsking] = useState(null);
  const g = guardOf(q, t('set.version'), 'fin.gst_setting.view', { title: t('gx.missingSet'), body: t('gx.missingBody'), to: '/finance/gst-settings', back: t('gx.backSet') }); if (g) return g; const x = q.data;
  // returning or rejecting needs a comment, said at the field
  const decide = (action) => { if (!check(setError, { comment: action !== 'approve' && comment.trim().length < 5 && t('set.sayWhy') }, summary(tf))) return; run(() => gl.decide(x.can.taskId, action, comment.trim() || null), t(`set.done.${action}`)); };
  return (
    <div data-testid="gst-set-version" data-status={x.status}>
      <PageHeader id="gsv-h" title={<>{x.docNo} <StatusBadge status={JN_TONE[x.status] ?? 'CANCELLED'} label={t(`set.st.${x.status}`)} /></>} subtitle={`${t('set.f.effectiveFrom')} ${x.effectiveFrom} · ${x.changeNote ?? ''}`} meta={<Link to="/finance/gst-settings">{t('set.title')}</Link>} />
      {!asking && <FormErrors error={error} labels={{ comment: t('set.comment') }} testid="gst-set-errors" />}{note && <p className="mdm-banner" role="status" data-testid="gst-note">{note}</p>}
      {SET_FIELDS.map(([grp, fs]) => <div key={grp} className="mdm-panel"><h2>{t(`set.g.${grp}`)}</h2><Rows rows={fs.map(([k, ty]) => [t(`set.f.${k}`), shown(t, k, ty, x[k])])} /></div>)}
      {x.can.approve && x.can.taskId && <form className="mdm-panel no-print" onSubmit={(e) => e.preventDefault()} noValidate data-testid="gst-set-decide"><h2>{t('set.decision')}</h2>
        <Field label={t('set.comment')} name="comment" error={error}><textarea name="comment" value={comment} onChange={(e) => setComment(e.target.value)} rows={2} data-testid="gst-set-comment" /></Field>
        <div className="actions-row"><button type="button" className="btn btn-primary" disabled={busy} onClick={() => decide('approve')} data-testid="gst-set-approve">{t('set.approve')}</button><button type="button" className="btn" disabled={busy} onClick={() => decide('return')} data-testid="gst-set-return">{t('set.return')}</button><button type="button" className="btn" disabled={busy} onClick={() => decide('reject')} data-testid="gst-set-reject">{t('set.reject')}</button></div></form>}
      {asking === 'withdraw' ? <AskPanel title={`${t('set.withdraw')} · ${x.docNo}`} question={t('gx.withdrawQ')} needReason confirm={t('set.withdraw')} busy={busy} serverError={error} onClose={() => setAsking(null)} onConfirm={({ reason }) => run(() => gst.settingsAct(x.id, 'withdraw', { reason }), t('set.withdrawn')).then((r) => { if (r) setAsking(null); })} testid="gst-ask" />
        : asking === 'delete' ? <AskPanel title={`${t('set.delete')} · ${x.docNo}`} question={t('gx.deleteQ')} confirm={t('set.delete')} busy={busy} serverError={error} onClose={() => setAsking(null)} onConfirm={() => run(async () => { await gst.removeSettings(x.id); navigateTo('/finance/gst-settings'); return true; })} testid="gst-ask" />
          : <div className="actions-row">{x.can.withdraw && <button type="button" className="btn" disabled={busy} onClick={() => { setError(null); setAsking('withdraw'); }} data-testid="gst-set-withdraw">{t('set.withdraw')}</button>}{x.can.submit && <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} onClick={() => run(() => gst.settingsAct(x.id, 'submit'), t('set.sent'))} data-testid="gst-set-submit">{t('set.send')}</button>}{x.can.delete && <button type="button" className="btn" disabled={busy} onClick={() => { setError(null); setAsking('delete'); }} data-testid="gst-set-delete">{t('set.delete')}</button>}</div>}
      <h2>{t('set.history')}</h2><ul className="lp-list gst-log">{[...x.history.approvals.map((h) => ({ at: h.at, what: `${h.event}${h.step_code ? ` (${h.step_code})` : ''}`, who: h.actor, why: h.comment })), ...x.history.audit.map((h) => ({ at: h.at, what: h.action, who: h.actor, why: h.reason }))].sort((a, b) => String(a.at).localeCompare(String(b.at))).map((h, i) => <li key={i}>{String(h.at).slice(0, 19).replace('T', ' ')} · {h.what} · {h.who}{h.why ? ` · ${h.why}` : ''}</li>)}</ul>
    </div>
  );
}
function Resolver() {
  const t = useT('gst'); const tf = useT('fin'); const [f, setF] = useState({ docDate: istToday(), supplierGstin: '', recipientGstin: '', propertyState: '', supplyKind: 'B2B', hsn: '', taxable: '' }); const { error, setError, busy, run } = useGlRunner(); const [out, setOut] = useState(null); const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const labels = { docDate: t('res.date'), supplierGstin: t('res.supplier'), recipientGstin: t('res.recipient'), propertyState: t('res.property'), supplyKind: t('res.kind'), hsn: t('res.hsn'), taxable: t('res.taxable') };
  // the server's messages of the line come back as lines.0.*: they are shown at the line's fields
  const shownError = error?.fields ? { ...error, fields: Object.fromEntries(Object.entries(error.fields).map(([k, v]) => [k === 'lines.0.hsn' || k === 'lines' ? 'hsn' : k === 'lines.0.taxable' ? 'taxable' : k, v])) } : error;
  const go = async (e) => { e.preventDefault(); if (!check(setError, { docDate: !ISO.test(f.docDate) && t('gx.v.date'), supplierGstin: gstinBad(f.supplierGstin) && t('gx.v.gstin'), recipientGstin: gstinBad(f.recipientGstin) && t('gx.v.gstin'), propertyState: f.propertyState && !STATE.test(f.propertyState.trim()) && t('gx.v.state'), hsn: !HSN.test(f.hsn.trim()) && t('gx.v.hsn'), taxable: !RUPEES.test(f.taxable.trim()) && t('gx.v.amount') }, summary(tf))) return; setOut(null);
    const r = await run(() => gst.resolve({ docDate: f.docDate, supplierGstin: f.supplierGstin || null, recipientGstin: f.recipientGstin || null, propertyState: f.propertyState || null, supplyKind: f.supplyKind, lines: [{ hsn: f.hsn, taxable: f.taxable || '0' }] })); if (r) setOut(r); };
  return (
    <form className="mdm-panel" data-testid="gst-resolver" onSubmit={go} noValidate aria-labelledby="gst-res-h">
      <h2 id="gst-res-h">{t('res.title')}</h2><p className="muted small">{t('res.intro')}</p><FormErrors error={shownError} labels={labels} testid="gst-res-errors" />
      <div className="form-grid">
        <Field label={t('res.date')} name="docDate" error={shownError}><input name="docDate" type="date" value={f.docDate} onChange={set('docDate')} /></Field>
        <Field label={t('res.supplier')} name="supplierGstin" error={shownError}><input name="supplierGstin" value={f.supplierGstin} onChange={set('supplierGstin')} maxLength={15} autoCapitalize="characters" /></Field>
        <Field label={t('res.recipient')} name="recipientGstin" error={shownError}><input name="recipientGstin" value={f.recipientGstin} onChange={set('recipientGstin')} maxLength={15} autoCapitalize="characters" /></Field>
        <Field label={t('res.property')} name="propertyState" error={shownError}><input name="propertyState" inputMode="numeric" value={f.propertyState} onChange={set('propertyState')} maxLength={2} /></Field>
        <Field label={t('res.kind')} name="supplyKind" error={shownError}><select name="supplyKind" value={f.supplyKind} onChange={set('supplyKind')}>{['B2B', 'B2C', 'SEZ', 'EXPORT', 'IMPORT'].map((k) => <option key={k} value={k}>{t(`res.k.${k}`)}</option>)}</select></Field>
        <Field label={t('res.hsn')} name="hsn" error={shownError}><input name="hsn" inputMode="numeric" value={f.hsn} onChange={set('hsn')} maxLength={8} data-testid="gst-res-hsn" /></Field>
        <Field label={t('res.taxable')} name="taxable" error={shownError} hint={t('gx.u.rupees')}><input name="taxable" inputMode="decimal" value={f.taxable} onChange={set('taxable')} data-testid="gst-res-taxable" /></Field>
      </div>
      <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined} data-testid="gst-res-go">{t('res.go')}</button></div>
      {out && <div data-testid="gst-resolved" role="status"><Rows rows={[[t('res.pos'), out.placeOfSupply], [t('res.heads'), out.taxHeads], [t('res.rate'), `${out.lines[0].gstRate}% (${out.lines[0].rateCode}, ${out.lines[0].rateDate})`], ['CGST', money(out.lines[0].cgst)], ['SGST', money(out.lines[0].sgst)], ['IGST', money(out.lines[0].igst)], [t('res.rcm'), out.lines[0].reverseCharge ? t('set.on') : t('set.off')], [t('res.value'), money(out.totals.invoiceValue)]]} /><ul className="muted small">{out.basis.map((b) => <li key={b}>{b}</li>)}</ul></div>}
    </form>
  );
}
export function GstSettingsPage() {
  const t = useT('gst'); usePageTitle(t('set.title')); const sp = useSearch(); const session = useSession(); const [adding, setAdding] = useState(false); const q = useQuery({ queryKey: ['gl', 'gst-settings'], queryFn: gst.settings, retry: false }); const { error, setError, note, busy, run } = useGlRunner();
  const dl = useDownload(); const [sent, setSent] = useState(null);
  if (Number(sp.get('id'))) return <section aria-labelledby="gsv-h" className="fin-masters"><Version id={Number(sp.get('id'))} /></section>;
  const g = guardOf(q, t('set.title'), 'fin.gst_setting.view'); const x = q.data;
  // a file that is not settings exported from here is said on the page (it used to fail without a word)
  const importFile = async (file) => { let content; try { content = JSON.parse(await file.text()); } catch { setError({ form: t('gx.v.importBad') }); return; } if (content?.kind !== 'erp.gst_settings' || typeof content.settings !== 'object') { setError({ form: t('gx.v.importBad') }); return; }
    const r = await run(() => gst.importSettings({ content, effectiveFrom: istToday(), changeNote: file.name.slice(0, 100) }), t('set.imported')); if (r) navigateTo(`/finance/gst-settings?id=${r.id}`); };
  const close = () => { setAdding(false); requestAnimationFrame(() => document.querySelector('[data-testid="gst-set-new"]')?.focus()); };
  return (
    <section aria-labelledby="gset-h" data-testid="gst-settings" className="fin-masters">
      <PageHeader id="gset-h" title={t('set.title')} subtitle={t('set.intro')} meta={can(session.data, 'fin.einvoice.view') ? <Link to="/finance/e-invoices">{t('ei.title')}</Link> : null} actions={x?.canCreate && !adding ? <button type="button" className="btn btn-primary" onClick={() => { setSent(null); setError(null); setAdding(true); }} data-testid="gst-set-new">{t('set.new')}</button> : null} />
      <FormErrors error={error} testid="gst-page-errors" />{(note ?? sent) && <p className="mdm-banner" role="status" data-testid="gst-note">{note ?? sent}</p>}
      {g ?? <>
        {adding && <SettingsForm cur={x.current} connectors={x.connectors} onClose={close} onDone={() => { close(); setSent(t('set.sent')); q.refetch(); }} />}
        <KpiRow label={t('set.title')}><KpiTile label={t('set.f.einvoiceEnabled')} value={shown(t, '', 'bool', x.current.einvoiceEnabled)} valueTestid="gst-set-einv" /><KpiTile label={t('set.f.ewayEnabled')} value={shown(t, '', 'bool', x.current.ewayEnabled)} /><KpiTile label={t('set.f.gspMode')} value={t(`set.${x.current.gspMode}`)} /><KpiTile label={t('set.f.aato')} value={money(x.current.aato)} amount={x.current.aato} kind="money" /></KpiRow>
        {!x.current.id ? <p className="mdm-banner">{t('set.none')}</p> : <p className="muted small" data-testid="gst-set-inforce">{t('gx.inForce', { no: x.current.docNo ?? '', from: x.current.effectiveFrom ?? '' })}</p>}
        {SET_FIELDS.map(([grp, fs]) => <div key={grp} className="mdm-panel"><h2>{t(`set.g.${grp}`)}</h2><p className="muted small">{t(`set.g.${grp}.d`)}</p><Rows rows={fs.map(([k, ty]) => [t(`set.f.${k}`), shown(t, k, ty, x.current[k])])} /></div>)}
        <div className="mdm-panel" data-testid="gst-gstins"><h2>{t('set.gstins')}</h2><p className="muted small">{t('set.gstinsD')}</p>
          {x.gstins.length === 0 ? <EmptyState compact title={t('set.noGstin')} message={t('set.noGstinBody')} action={<Link to="/admin/company-settings">{t('set.companySettings')}</Link>} /> : <ul className="lp-list">{x.gstins.map((s) => <li key={s.gstin} className="pm-row"><strong>{s.gstin}</strong><span className="muted small pm-row-main">{s.name} · {s.source}</span>{s.check && <StatusBadge status={s.check.status === 'ACTIVE' ? 'APPROVED' : s.check.formatOk ? 'IN_REVIEW' : 'REJECTED'} label={`${s.check.status} · ${s.check.checkedAt.slice(0, 10)}`} />}{can(session.data, 'fin.gstin.check') && <button type="button" className="btn" disabled={busy} aria-label={`${t('set.check')}: ${s.gstin}`} onClick={() => run(() => gst.checkGstin({ gstin: s.gstin }), t('set.checked')).then(() => q.refetch())}>{t('set.check')}</button>}</li>)}</ul>}
        </div>
        <h2>{t('set.versions')}</h2>
        {x.versions.length === 0 ? <EmptyState compact title={t('set.noVersions')} message={t('set.noVersionsBody')} /> : <ul className="lp-list" aria-label={t('set.versions')}>{x.versions.map((v) => <li key={v.id} className="mdm-panel pm-row gst-version"><Link to={`/finance/gst-settings?id=${v.id}`}>{v.docNo}</Link><StatusBadge status={JN_TONE[v.status] ?? 'CANCELLED'} label={t(`set.st.${v.status}`)} /><span className="muted small pm-row-main">{t('set.f.effectiveFrom')} {v.effectiveFrom} · {v.changeNote} · {v.requestedBy}{v.approvedBy ? ` → ${v.approvedBy}` : ''}</span></li>)}</ul>}
        <div className="actions-row">
          {can(session.data, 'fin.gst_setting.export') && <DownloadButton dl={dl} path="/gst/settings/export" name="gst-settings.json" label={t('set.export')} testid="gst-set-export" />}
          {x.canCreate && <label className="btn pm-upload">{t('set.import')}<input type="file" name="import" accept="application/json,.json" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) importFile(file); }} data-testid="gst-set-import" /></label>}
        </div>
        <DownloadError dl={dl} testid="gst-file-error" />
        {can(session.data, 'fin.gst.resolve') && <Resolver />}
      </>}
    </section>
  );
}
