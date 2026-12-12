import { useEffect, useState } from 'react';
import './mb.css';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { AttachmentPanel } from '../../platform/object/panels.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { bill, fmtDate, qs } from './api.js';
import { DocBar, ErrorLine, Status, big, checked, holds, keepInAddress, useRecord, useRunner } from './BillParts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useFlagOn } from '../../platform/shell/api.js';
import { useLongFormDraft } from '../../platform/forms/useLongFormDraft.js';
import { DraftBanner } from '../../platform/forms/layout.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { GpsField } from '../../platform/forms/capture.jsx';
import { enqueue, useOffline } from '../../platform/offline/engine.js';

// The measurement book (part 22.01): Record Measurement (a mobile form), the Measurement Book list with the entry and its checks, the MB Abstract and the book in print.
const nf = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 }); const day = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const CHECK_TONE = { NOT_CHECKED: 'DRAFT', CHECKED: 'APPROVED', DIFFERENCE: 'RETURNED' };
const DIMS = { QTY: [], NOS: ['nos'], LENGTH: ['nos', 'length'], AREA: ['nos', 'length', 'breadth'], VOLUME: ['nos', 'length', 'breadth', 'depth'] };
const blank = { projectId: '', boqLineId: '', locationId: '', waId: '', activityId: '', irId: '', dprWorkId: '', drawingRef: '', description: '', template: 'VOLUME', nos: '1', length: '', breadth: '', depth: '', deduction: '0', qty: '', measuredOn: day(), deductions: [], geo: null };
const num = (s) => (s === '' || s == null ? null : Number(s));
const payload = (v) => ({ projectId: Number(v.projectId), boqLineId: Number(v.boqLineId), locationId: v.locationId ? Number(v.locationId) : null, waId: v.waId ? Number(v.waId) : null, activityId: v.activityId ? Number(v.activityId) : null, irId: v.irId ? Number(v.irId) : null, dprWorkId: v.dprWorkId ? Number(v.dprWorkId) : null, drawingRef: v.drawingRef || null, description: v.description, template: v.template,
  nos: DIMS[v.template].includes('nos') ? num(v.nos) : null, length: DIMS[v.template].includes('length') ? num(v.length) : null, breadth: DIMS[v.template].includes('breadth') ? num(v.breadth) : null, depth: DIMS[v.template].includes('depth') ? num(v.depth) : null, deduction: Number(v.deduction || 0), qty: v.template === 'QTY' ? num(v.qty) : null, measuredOn: v.measuredOn,
  ...withCapture(v) });
// PACK-18 (ff.bill.pack18): deduction lines measured like the entry, the position where it was measured, and a copy of the form kept on this
// device so a measurement typed without a connection is not lost (the server draft of PACK-09 needs one).
const dedLine = { description: '', nos: '1', length: '', breadth: '', depth: '', qty: '' };
const withCapture = (v) => {
  if (!v.pack18) return {}; const out = {}; const lines = (v.deductions ?? []).filter((l) => l.description.trim());
  if (lines.length) { out.deduction = 0; out.deductions = lines.map((l) => (v.template === 'QTY' ? { description: l.description, qty: num(l.qty) } : { description: l.description, ...Object.fromEntries(DIMS[v.template].map((k) => [k, num(l[k])])) })); }
  if (v.geo?.lat) out.geo = { lat: Number(v.geo.lat), lng: Number(v.geo.lng), accuracyM: v.geo.accuracy ? Math.round(Number(v.geo.accuracy)) : null };
  return out;
};
const LOCAL = 'erp.bill.mb.local';
const readLocal = () => { try { const x = JSON.parse(localStorage.getItem(LOCAL) ?? 'null'); return x?.values ? x : null; } catch { return null; } };
const writeLocal = (values) => { try { localStorage.setItem(LOCAL, JSON.stringify({ at: new Date().toISOString(), values })); } catch { /* storage full or blocked: the form still holds the values */ } };
const dropLocal = () => { try { localStorage.removeItem(LOCAL); } catch { /* nothing kept */ } };
function useOnline() { const [on, setOn] = useState(typeof navigator === 'undefined' ? true : navigator.onLine); useEffect(() => { const a = () => setOn(true); const b = () => setOn(false); window.addEventListener('online', a); window.addEventListener('offline', b); return () => { window.removeEventListener('online', a); window.removeEventListener('offline', b); }; }, []); return on; }
function DeductionLines({ v, setV, error }) {
  const t = useT('bill'); const dims = v.template === 'QTY' ? ['qty'] : DIMS[v.template]; const labels = { nos: t('rec.nos'), length: t('rec.length'), breadth: t('rec.breadth'), depth: t('rec.depth'), qty: t('rec.qty') };
  const lines = v.deductions ?? []; const put = (i, k, x) => setV({ ...v, deductions: lines.map((l, n) => (n === i ? { ...l, [k]: x } : l)) });
  return (
    <fieldset className="mdm-panel" data-testid="bill-mb-deductions"><legend>{t('rec.dedLines')}</legend><p className="muted">{t('rec.dedLinesHint')}</p>
      {error?.fields?.deductions && <p className="field-error" role="alert">{error.fields.deductions}</p>}
      {lines.map((l, i) => <div key={i} className="form-grid" data-testid="bill-mb-deduction-line">
        <Field label={t('rec.dedWhat', { n: i + 1 })} name={`deductions.${i}.description`} error={error}><input name={`deductions.${i}.description`} value={l.description} onChange={(e) => put(i, 'description', e.target.value)} style={big} maxLength={160} data-testid="bill-mb-ded-description" /></Field>
        {dims.map((k) => <Field key={k} label={labels[k]} name={`deductions.${i}.${k}`} error={error}><input name={`deductions.${i}.${k}`} type="number" inputMode="decimal" min="0" step="any" value={l[k]} onChange={(e) => put(i, k, e.target.value)} style={big} data-testid={`bill-mb-ded-${k}`} /></Field>)}
        <div className="actions-row"><button type="button" className="btn" style={big} aria-label={t('rec.dedRemoveN', { n: i + 1 })} onClick={() => setV({ ...v, deductions: lines.filter((_, n) => n !== i) })} data-testid="bill-mb-ded-remove">{t('rec.dedRemove')}</button></div>
      </div>)}
      <div className="actions-row"><button type="button" className="btn" style={big} onClick={() => setV({ ...v, deductions: [...lines, { ...dedLine }] })} data-testid="bill-mb-ded-add">{t('rec.dedAdd')}</button></div>
    </fieldset>
  );
}
const ready = (v) => v.projectId && v.boqLineId && v.description.trim().length >= 3 && (v.template === 'QTY' ? v.qty !== '' : DIMS[v.template].every((k) => v[k] !== ''));

function Issues({ issues }) {
  const t = useT('bill'); if (!issues?.length) return null;
  return <ul data-testid="bill-issues" className="mdm-panel" role="alert">{issues.map((i, n) => <li key={n} data-code={i.code} data-severity={i.severity}>{i.severity === 'BLOCK' ? '⛔' : i.severity === 'WARN' ? '⚠' : 'ℹ'} {i.message}</li>)}<li className="muted">{t('issuesNote')}</li></ul>;
}
function Cumulative({ c, uom }) {
  const t = useT('bill'); if (!c) return null;
  return <p data-testid="bill-cumulative" className="muted">{t('cumulative', { others: nf.format(c.others), total: nf.format(c.total), limit: nf.format(c.limit), uom: uom ?? '' })}</p>;
}

function MeasureForm({ onSaved }) {
  const t = useT('bill'); const { error, setError, run, busy } = useRunner(); const [v, setV] = useState(blank);
  const o = useQuery({ queryKey: ['bill', 'mb-options'], queryFn: () => bill.get('/mb-entries/options'), retry: false });
  const pack18 = useFlagOn('ff.bill.pack18'); const online = useOnline(); const [local, setLocal] = useState(() => readLocal());
  // PACK-29 (D-871, ff.fixes.pack29): offline, Save queues the measurement and its photos in the offline engine (04.15); they are sent in order when the phone is back online
  const fix29 = useFlagOn('ff.fixes.pack29'); const offEngine = useOffline(); const canQueue = fix29 && offEngine.ready && offEngine.forms.some((f) => f.code === 'bill_mb_entry' && f.available !== false);
  const [photos, setPhotos] = useState([]); const [queued, setQueued] = useState(null); const [queueError, setQueueError] = useState(null);
  const body = ready(v) ? payload({ ...v, pack18 }) : null;
  const pv = useQuery({ queryKey: ['bill', 'mb-preview', JSON.stringify(body)], queryFn: () => bill.post('/mb-entries/preview', body), enabled: Boolean(body), retry: false, placeholderData: (p) => p });
  // PACK-09: a draft of the measurement on the server and a question before leaving with unsaved changes
  const pack09 = useFlagOn('ff.forms.pack09');
  useEffect(() => { if (pack18 && v.projectId) writeLocal(v); }, [pack18, v]);
  const ld = useLongFormDraft({ formCode: 'bill.mb_entry', values: v, enabled: pack09, title: v.description, projectId: v.projectId });
  const sg = useQuery({ queryKey: ['bill', 'mb-suggestions', v.projectId], queryFn: () => bill.get(`/mb-entries/suggestions${qs({ projectId: v.projectId })}`), enabled: Boolean(v.projectId), retry: false });
  if (o.error?.status === 403) return <NoPermission what={t('rec.title')} permission="bill.mb_entry.create" />; if (o.isPending) return <Skeleton label={t('rec.title')} rows={4} />; if (o.isError) return <ErrorState error={o.error} onRetry={o.refetch} />; const d = o.data;
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value }); const items = d.items.filter((i) => String(i.projectId) === String(v.projectId)); const locs = d.locations.filter((l) => String(l.projectId) === String(v.projectId));
  const item = items.find((i) => String(i.id) === String(v.boqLineId));
  const dims = DIMS[v.template]; const labels = { nos: t('rec.nos'), length: t('rec.length'), breadth: t('rec.breadth'), depth: t('rec.depth') };
  // the checks the form makes before it asks the server (the server checks again, with the BOQ, the drawing and the cumulative quantity)
  const problems = () => ({ projectId: !v.projectId && t('rec.v.project'), boqLineId: !v.boqLineId && t('rec.v.item'), measuredOn: !v.measuredOn && t('rec.v.date'), description: v.description.trim().length < 3 && t('rec.v.description'),
    ...(v.template === 'QTY' ? { qty: (v.qty === '' || Number(v.qty) < 0) && t('rec.v.qty') } : Object.fromEntries(dims.map((k) => [k, (v[k] === '' || Number(v[k]) < 0) && t('rec.v.dim', { what: labels[k].toLowerCase() })]))),
    deduction: Number(v.deduction || 0) < 0 && t('rec.v.deduction') });
  const use = (s) => setV({ ...v, description: v.description || s.activity, locationId: s.locationId ? String(s.locationId) : v.locationId, waId: s.waId ? String(s.waId) : v.waId, activityId: String(s.activityId), dprWorkId: String(s.id), ...(v.template === 'QTY' ? { qty: String(s.qty) } : {}) });
  return (
    <form className="mdm-panel" data-testid="bill-mb-form" noValidate onBlur={pack09 ? ld.onBlur : undefined} onSubmit={async (e) => { e.preventDefault(); if (!checked(setError, e.currentTarget, (n) => t('rec.v.summary', { n }), problems())) return;
      if (canQueue && !online) { setQueueError(null); try { const c = await enqueue({ type: 'bill_mb_entry', values: body, label: `${t('mb.entry')}: ${v.description}`, photos }); if (pack18) { dropLocal(); setLocal(null); } setQueued({ id: c.id, what: v.description, photos: photos.length }); setV({ ...blank, projectId: v.projectId, measuredOn: v.measuredOn }); setPhotos([]); } catch (err) { setQueueError(err?.message ?? t('rec.queueFailed')); } return; }
      const r = await run(() => bill.post('/mb-entries', body)); if (r) { if (pack09) await ld.done().catch(() => null); if (pack18) { dropLocal(); setLocal(null); } onSaved(r); } }}>
      <ErrorLine error={error} id="bill-error" />
      {pack18 && !online && <p className="mdm-banner" role="status" data-testid="bill-mb-offline">{canQueue ? t('rec.offlineQueue') : t('rec.offline')}</p>}
      {queued && <p className="mdm-banner" role="status" data-testid="bill-mb-queued">{t('rec.queued', { what: queued.what, photos: queued.photos })}</p>}
      {queueError && <p className="field-error" role="alert" data-testid="bill-mb-queue-error">{queueError}</p>}
      {pack18 && local && !v.projectId && <div className="mdm-banner" role="status" data-testid="bill-mb-local"><span>{t('rec.localFound', { when: fmtDate(local.at.slice(0, 10)) })}</span> <button type="button" className="btn" style={big} onClick={() => { setV({ ...blank, ...local.values }); setLocal(null); }} data-testid="bill-mb-local-resume">{t('rec.localResume')}</button> <button type="button" className="btn" style={big} onClick={() => { dropLocal(); setLocal(null); }} data-testid="bill-mb-local-discard">{t('rec.localDiscard')}</button></div>}
      {pack09 && <DraftBanner draft={ld.draft} onResume={() => { const p = ld.resume(); if (p) setV({ ...blank, ...p }); }} onDiscard={ld.discard} />}
      <div className="form-grid">
        <Field label={t('project')} name="projectId" error={error}><select name="projectId" value={v.projectId} onChange={(e) => setV({ ...v, projectId: e.target.value, boqLineId: '', locationId: '', waId: '', activityId: '', irId: '', dprWorkId: '' })} style={big} data-testid="bill-mb-project"><option value="">—</option>{d.projects.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></Field>
        <Field label={t('rec.item')} name="boqLineId" error={error}><select name="boqLineId" value={v.boqLineId} onChange={(e) => { const i = items.find((x) => String(x.id) === e.target.value); setV({ ...v, boqLineId: e.target.value, description: v.description || (i ? i.description : '') }); }} style={big} data-testid="bill-mb-item"><option value="">—</option>{items.map((i) => <option key={i.id} value={i.id}>{i.code} {i.description} ({i.uom})</option>)}</select></Field>
        <Field label={t('rec.location')} name="locationId" error={error}><select name="locationId" value={v.locationId} onChange={set('locationId')} style={big} data-testid="bill-mb-location"><option value="">—</option>{locs.map((l) => <option key={l.id} value={l.id}>{l.code} {l.name}</option>)}</select></Field>
        <Field label={t('rec.wa')} name="waId" error={error}><select name="waId" value={v.waId} onChange={set('waId')} style={big} data-testid="bill-mb-wa"><option value="">—</option>{d.workAuthorisations.map((w) => <option key={w.id} value={w.id}>{w.waNo}</option>)}</select></Field>
        <Field label={t('rec.ir')} name="irId" error={error}><select name="irId" value={v.irId} onChange={set('irId')} style={big} data-testid="bill-mb-ir"><option value="">{t('rec.irAuto')}</option>{d.inspections.map((i) => <option key={i.id} value={i.id}>{i.docNo} · {i.pointType} · {i.result ?? '—'}</option>)}</select></Field>
        <Field label={t('rec.drawing')} name="drawingRef" error={error}><input name="drawingRef" value={v.drawingRef} onChange={set('drawingRef')} style={big} maxLength={120} data-testid="bill-mb-drawing" /></Field>
        <Field label={t('rec.date')} name="measuredOn" error={error}><input name="measuredOn" type="date" value={v.measuredOn} onChange={set('measuredOn')} style={big} data-testid="bill-mb-date" /></Field>
        <Field label={t('rec.description')} name="description" error={error}><input name="description" value={v.description} onChange={set('description')} style={big} maxLength={1000} data-testid="bill-mb-description" /></Field>
        <Field label={t('rec.template')} name="template" error={error}><select name="template" value={v.template} onChange={set('template')} style={big} data-testid="bill-mb-template">{d.templates.map((x) => <option key={x.id} value={x.id}>{t(`tpl.${x.id}`)}</option>)}</select></Field>
        {v.template === 'QTY' ? <Field label={t('rec.qty')} name="qty" error={error}><input name="qty" type="number" inputMode="decimal" min="0" step="any" value={v.qty} onChange={set('qty')} style={big} data-testid="bill-mb-qty" /></Field>
          : dims.map((k) => <Field key={k} label={labels[k]} name={k} error={error}><input name={k} type="number" inputMode="decimal" min="0" step="any" value={v[k]} onChange={set(k)} style={big} data-testid={`bill-mb-${k}`} /></Field>)}
        {!(pack18 && v.deductions?.length) && <Field label={t('rec.deduction')} name="deduction" error={error}><input name="deduction" type="number" inputMode="decimal" min="0" step="any" value={v.deduction} onChange={set('deduction')} style={big} data-testid="bill-mb-deduction" /></Field>}
        {pack18 && <GpsField id="bill-mb-geo" label={t('rec.position')} value={v.geo} onChange={(g) => setV({ ...v, geo: g })} error={error?.fields?.geo} />}
      </div>
      {pack18 && <DeductionLines v={v} setV={setV} error={error} />}
      <div className="mdm-panel" data-testid="bill-mb-result"><div className="muted">{t('rec.computed')}</div><strong style={{ fontSize: '1.5rem' }} data-testid="bill-mb-computed">{pv.data ? `${nf.format(pv.data.qty)} ${pv.data.uom ?? ''}` : '—'}</strong>{pv.isError && <p className="field-error" role="alert">{pv.error?.message}</p>}
        {pack18 && pv.data?.deductions && <p className="muted" data-testid="bill-mb-ded-total">{t('rec.dedTotal', { qty: nf.format(pv.data.deduction), uom: pv.data.uom ?? '' })}</p>}{pv.data && <><Cumulative c={pv.data.cumulative} uom={pv.data.uom} /><Issues issues={pv.data.issues} /></>}{item && !pv.data && <p className="muted">{t('rec.boqQty', { qty: nf.format(item.qty), uom: item.uom })}</p>}</div>
      {canQueue && !online && <Field label={t('rec.photosOffline')} name="photos"><input type="file" accept="image/*" capture="environment" multiple onChange={(e) => setPhotos([...(e.target.files ?? [])].slice(0, 5))} style={big} data-testid="bill-mb-photos" /></Field>}
      <div className="actions-row"><button type="submit" className="btn btn-primary" style={big} disabled={busy} data-testid="bill-mb-save">{canQueue && !online ? t('rec.queueSave') : t('rec.save')}</button></div>
      {sg.data?.length > 0 && <div data-testid="bill-mb-suggestions"><h2>{t('rec.suggest')}</h2><p className="muted">{t('rec.suggestNote')}</p>
        <div className="table-scroll"><table className="data-table"><thead><tr><th>{t('rec.dpr')}</th><th>{t('rec.description')}</th><th>{t('rec.location')}</th><th className="num">{t('rec.reported')}</th><th /></tr></thead>
          <tbody>{sg.data.map((s) => <tr key={s.id} data-testid="bill-mb-suggestion"><td>{s.dprNo} · {fmtDate(s.date)}</td><td>{s.activity}</td><td>{s.location ?? '—'}</td><td className="num">{nf.format(s.qty)} {s.uom}</td><td><button type="button" className="btn" style={big} aria-label={t('rec.useN', { what: `${s.dprNo} ${s.activity}` })} onClick={() => use(s)} data-testid="bill-mb-use">{t('rec.use')}</button></td></tr>)}</tbody></table></div></div>}
    </form>
  );
}

function CheckForm({ x, run, busy, error, setError }) {
  const t = useT('bill'); const [c, setC] = useState({ checkedQty: String(x.qty), checkPct: '100', checkerName: '', checkerOrg: '', checkedOn: day(), signatureRef: '', note: '' }); const set = (k) => (e) => setC({ ...c, [k]: e.target.value });
  return (
    <form className="mdm-panel no-print" data-testid="bill-check-form" noValidate onSubmit={async (e) => { e.preventDefault(); if (!checked(setError, e.currentTarget, (n) => t('chk.v.summary', { n }), { checkedQty: (c.checkedQty === '' || Number(c.checkedQty) < 0) && t('chk.v.qty'), checkPct: (c.checkPct === '' || Number(c.checkPct) <= 0 || Number(c.checkPct) > 100) && t('chk.v.pct'), checkerName: c.checkerName.trim().length < 2 && t('chk.v.name'), checkedOn: !c.checkedOn && t('chk.v.date') })) return; await run(() => bill.post(`/mb-entries/${x.id}/check`, { checkedQty: Number(c.checkedQty), checkPct: Number(c.checkPct), checkerName: c.checkerName, checkerOrg: c.checkerOrg || null, checkedOn: c.checkedOn, signatureRef: c.signatureRef || null, note: c.note || null }), t('chk.done')); }}>
      <h2>{t('chk.title')}</h2><p className="muted">{t('chk.intro')}</p>
      <div className="form-grid">
        <Field label={t('chk.qty')} name="checkedQty" error={error}><input name="checkedQty" type="number" min="0" step="any" value={c.checkedQty} onChange={set('checkedQty')} style={big} data-testid="bill-check-qty" /></Field>
        <Field label={t('chk.pct')} name="checkPct" error={error}><input name="checkPct" type="number" min="0" max="100" step="any" value={c.checkPct} onChange={set('checkPct')} style={big} data-testid="bill-check-pct" /></Field>
        <Field label={t('chk.name')} name="checkerName" error={error}><input name="checkerName" value={c.checkerName} onChange={set('checkerName')} style={big} maxLength={120} data-testid="bill-check-name" /></Field>
        <Field label={t('chk.org')} name="checkerOrg" error={error}><input name="checkerOrg" value={c.checkerOrg} onChange={set('checkerOrg')} style={big} maxLength={160} data-testid="bill-check-org" /></Field>
        <Field label={t('chk.date')} name="checkedOn" error={error}><input name="checkedOn" type="date" value={c.checkedOn} onChange={set('checkedOn')} style={big} data-testid="bill-check-date" /></Field>
        <Field label={t('chk.signature')} name="signatureRef" error={error}><input name="signatureRef" value={c.signatureRef} onChange={set('signatureRef')} style={big} maxLength={160} data-testid="bill-check-signature" /></Field>
        <Field label={t('chk.note')} name="note" error={error}><input name="note" value={c.note} onChange={set('note')} style={big} maxLength={500} data-testid="bill-check-note" /></Field></div>
      <div className="actions-row"><button className="btn btn-primary" style={big} disabled={busy} data-testid="bill-check-save">{t('chk.save')}</button></div></form>
  );
}

function Entry({ id }) {
  const t = useT('bill'); const { q, guard } = useRecord('/mb-entries', id, t('mb.entry'), 'bill.mb_entry.view'); const { error, setError, run, busy } = useRunner(); const [tab, setTab] = useState('values'); usePageTitle(t('mb.entry'));
  if (guard) return guard; const x = q.data; const row = (k, val) => <tr><th scope="row">{t(k)}</th><td>{val}</td></tr>;
  return (
    <div data-testid="bill-mb-object" data-status={x.status} data-check={x.checkStatus}><PageHeader id="mbe-h" title={<>{x.docNo} <Status x={x} /> <StatusBadge status={CHECK_TONE[x.checkStatus]} label={t(`chk.s.${x.checkStatus}`)} /></>} meta={<><Link to="/bill/mb-entries">{t('mb.title')}</Link> · {x.project} · {x.item} {x.itemDescription}{x.location ? ` · ${x.location}` : ''}{x.page ? ` · ${t('mb.pageLine', { book: x.book, page: x.page, line: x.line })}` : ''}</>} />
      <KpiRow><KpiTile label={t('mb.measured')} value={<>{nf.format(x.qty)} {x.uom}</>} kind="quantity" valueTestid="bill-mb-qty-value" />
        {x.checkStatus !== 'NOT_CHECKED' && <KpiTile label={t('mb.checked')} value={<>{nf.format(x.checkedQty)} {x.uom}</>} kind="quantity" valueTestid="bill-mb-checked">{x.checkDiff !== 0 && <div data-testid="bill-mb-diff">{t('mb.diff', { diff: nf.format(x.checkDiff) })}</div>}</KpiTile>}
        {x.status === 'APPROVED' && <KpiTile label={t('mb.certified')} value={<>{nf.format(x.certifiedQty)} {x.uom}</>} kind="quantity" valueTestid="bill-mb-certified"><div>{t('mb.locked')}</div></KpiTile>}</KpiRow>
      <ErrorLine error={error} id="bill-error" />
      <Issues issues={x.issues} /><Cumulative c={x.cumulative} uom={x.uom} />
      {x.can.check && <CheckForm x={x} run={run} busy={busy} error={error} setError={setError} />}
      <div className="actions-row no-print" role="tablist">{['values', 'check', 'documents'].map((k) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={`btn${tab === k ? ' btn-primary' : ''}`} style={big} onClick={() => setTab(k)} data-testid={`bill-mb-tab-${k}`}>{t(`mb.tab.${k}`)}</button>)}</div>
      {tab === 'values' && <div className="table-scroll" data-testid="bill-mb-tab-values-body"><table className="data-table"><tbody>{row('rec.description', x.description)}{row('rec.template', t(`tpl.${x.template}`))}{x.nos != null && row('rec.nos', nf.format(x.nos))}{x.length != null && row('rec.length', nf.format(x.length))}{x.breadth != null && row('rec.breadth', nf.format(x.breadth))}{x.depth != null && row('rec.depth', nf.format(x.depth))}{row('rec.deduction', nf.format(x.deduction))}{x.deductions?.length > 0 && row('rec.dedLines', <ul data-testid="bill-mb-ded-list">{x.deductions.map((l, n) => <li key={n}>{l.description}: {nf.format(l.qty)}</li>)}</ul>)}{x.geo && row('rec.position', <span data-testid="bill-mb-geo-shown">{x.geo.lat}, {x.geo.lng}{x.geo.accuracyM != null ? ` (±${x.geo.accuracyM} m)` : ''}</span>)}{row('rec.drawing', x.drawingRef ?? '—')}{row('mb.measuredBy', `${x.measuredBy} · ${fmtDate(x.measuredOn)}`)}{row('mb.clientCheck', x.clientCheckRequired ? t('yes') : t('no'))}{x.period && row('mb.period', x.period)}</tbody></table></div>}
      {tab === 'check' && <div className="table-scroll" data-testid="bill-mb-tab-check-body">{x.checkStatus === 'NOT_CHECKED' ? <p className="muted">{t('chk.none')}</p> : <table className="data-table"><tbody>{row('chk.name', `${x.checkerName}${x.checkerOrg ? `, ${x.checkerOrg}` : ''}`)}{row('chk.date', fmtDate(x.checkedOn))}{row('chk.pct', `${x.checkPct}%`)}{row('chk.signature', x.signatureRef ?? '—')}{x.checkNote && row('chk.note', x.checkNote)}</tbody></table>}</div>}
      {tab === 'documents' && <AttachmentPanel type="bill_mb_entries" id={x.id} entity="bill_mb_entries" canEdit={x.can.edit} />}
      <DocBar kind="/mb-entries" x={x} printName={`${x.docNo.replaceAll('/', '-')}.pdf`} />
    </div>
  );
}

export function RecordMeasurementPage() {
  const t = useT('bill'); usePageTitle(t('rec.title'));
  return (<section aria-labelledby="rec-h" data-testid="bill-record" className="bill-workspace"><PageHeader id="rec-h" title={t('rec.title')} subtitle={t('rec.intro')} meta={<Link to="/bill/mb-entries">{t('mb.title')}</Link>} /><MeasureForm onSaved={(r) => navigateTo(`/bill/mb-entries?id=${r.id}`)} /></section>);
}
export function MbEntriesPage() {
  const t = useT('bill'); usePageTitle(t('mb.title')); const sp = useSearch(); const id = Number(sp.get('id')) || null; const session = useSession();
  if (id) return <section aria-labelledby="mbe-h" className="bill-workspace"><Entry id={id} /></section>;
  return (
    <section aria-labelledby="mbs-h" data-testid="bill-mb-list" className="bill-register"><PageHeader id="mbs-h" title={t('mb.title')} subtitle={t('mb.intro')} />
      <div className="actions-row no-print">{holds(session, 'bill.mb_entry.create') && <><Link to="/bill/mb-record" data-testid="bill-mb-new">{t('rec.title')}</Link> · </>}<Link to="/bill/mb-abstract" data-testid="bill-mb-abstract-link">{t('abs.title')}</Link></div>
      <ListReport address clampPage exportPermission="bill.mb_entry.export" exportEndpoint="/ui/lists/bill.mb_entries/export" listCode="bill.mb_entries" endpoint="/bill/mb-entries" title={t('mb.title')} session={session.data} rowHref={(r) => `/bill/mb-entries?id=${r.id}`} onOpen={(r) => navigateTo(`/bill/mb-entries?id=${r.id}`)} cardFields={['docNo', 'item', 'location', 'qty', 'check', 'status']} statusKey="status" empty={{ title: t('mb.emptyTitle'), text: t('mb.emptyBody') }} />
    </section>
  );
}
export function MbAbstractPage() {
  // the project and the bill period follow the address, so a reload, a shared link or Back from an entry keeps them
  const t = useT('bill'); usePageTitle(t('abs.title')); const session = useSession(); const sp = useSearch(); const [f, setF] = useState(() => ({ projectId: sp.get('projectId') ?? '', period: /^\d{4}-\d{2}$/.test(sp.get('period') ?? '') ? sp.get('period') : day().slice(0, 7) })); const { error, setError } = useRunner();
  const put = (patch) => { const n = { ...f, ...patch }; setF(n); keepInAddress({ projectId: n.projectId, period: n.period }); };
  const o = useQuery({ queryKey: ['bill', 'mb-abstract-projects'], queryFn: () => bill.get('/mb-abstract/projects'), retry: false });
  const projects = o.data ?? []; const pid = f.projectId || (projects.length === 1 ? String(projects[0].id) : '');
  const q = useQuery({ queryKey: ['bill', 'mb-abstract', pid, f.period], queryFn: () => bill.get(`/mb-abstract${qs({ projectId: pid, period: f.period })}`), enabled: Boolean(pid && f.period), retry: false, placeholderData: (p) => p });
  if (o.error?.status === 403) return <NoPermission what={t('abs.title')} permission="bill.mb_entry.view" />; if (o.isPending) return <Skeleton label={t('abs.title')} rows={5} />; if (o.isError) return <ErrorState error={o.error} onRetry={o.refetch} />; const d = pid ? q.data : null;
  const canPrint = holds(session, 'bill.mb_entry.print'); const name = projects.find((p) => String(p.id) === pid)?.code ?? pid;
  const pdf = () => { setError(null); bill.exportFile(`/mb-book/pdf${qs({ projectId: pid })}`, `mb-${name}.pdf`).catch(() => setError({ form: t('exportFailed') })); };
  return (
    <section aria-labelledby="abs-h" data-testid="bill-abstract" className="bill-workspace"><PageHeader id="abs-h" title={t('abs.title')} subtitle={t('abs.intro')} meta={<Link to="/bill/mb-entries">{t('mb.title')}</Link>} />
      <div className="form-grid no-print"><Field label={t('project')} name="projectId" error={null}><select value={pid} onChange={(e) => put({ projectId: e.target.value })} style={big} data-testid="bill-abs-project"><option value="">—</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></Field>
        <Field label={t('abs.period')} name="period" error={null}><input type="month" value={f.period} onChange={(e) => put({ period: e.target.value })} style={big} data-testid="bill-abs-period" /></Field></div>
      <ErrorLine error={error} id="bill-error" />
      {canPrint && <div className="actions-row no-print"><button type="button" className="btn" style={big} disabled={!pid} onClick={pdf} data-testid="bill-abs-pdf">{t('abs.pdf')}</button></div>}
      {pid && q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : !d ? <p className="muted">{projects.length === 0 ? t('abs.noProjects') : t('abs.pick')}</p> : d.rows.length === 0 ? <div className="empty-state"><h2>{t('abs.emptyTitle')}</h2><p>{t('abs.emptyBody')}</p><Link to="/bill/mb-entries">{t('mb.title')}</Link></div> : (<>
        <p data-testid="bill-abs-totals">{t('abs.totals', { items: d.totals.items, entries: d.totals.entries, over: d.totals.over })}</p>
        <div className="table-scroll" role="region" aria-label={t('abs.title')} tabIndex={0}><table className="data-table" data-testid="bill-abs-table"><caption className="sr-only">{t('abs.caption', { period: f.period })}</caption><thead><tr><th scope="col">{t('rec.item')}</th><th scope="col">{t('rec.description')}</th><th scope="col">{t('abs.uom')}</th><th scope="col" className="num">{t('abs.boq')}</th><th scope="col" className="num">{t('abs.previous')}</th><th scope="col" className="num">{t('abs.current')}</th><th scope="col" className="num">{t('abs.cumulative')}</th><th scope="col" className="num">%</th></tr></thead>
          <tbody>{d.rows.map((r) => <tr key={r.code} data-testid="bill-abs-row" data-over={r.over ? '1' : '0'}><td>{r.code}</td><td>{r.description}</td><td>{r.uom}</td><td className="num">{nf.format(r.boqQty)}</td><td className="num">{nf.format(r.previous)}</td><td className="num">{nf.format(r.current)}</td><td className="num">{nf.format(r.cumulative)}{r.over ? <span aria-label={t('abs.over')} title={t('abs.over')}> ⚠</span> : ''}</td><td className="num">{r.pct == null ? '—' : `${r.pct}%`}</td></tr>)}</tbody></table></div></>)}
    </section>
  );
}
