import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { authHeaders } from '../../platform/api/index.js';
import { enqueue, isWaiting, useOffline } from '../../platform/offline/engine.js';
import { browserTransport, uploadFile } from '../../platform/files/upload.js';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { NOTE_TYPES, WEATHER_CODES, fmtQty, st, today } from './api.js';
import { checkDpr } from './checks.js';
import { SiteDay, useSearch } from './parts.jsx';
import { AsOf, FormSummary, writeParam } from '../bd/cls.js';
import './site-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useFlagOn } from '../../platform/shell/api.js';
import { useLongFormDraft } from '../../platform/forms/useLongFormDraft.js';
import { DraftBanner } from '../../platform/forms/layout.jsx';
import { compressImage } from '../../platform/device/camera.js';
import { readPosition } from '../../platform/device/location.js';
import VoiceNote from '../../platform/device/VoiceNote.jsx';

/** The business day before a YYYY-MM-DD date. */
const dayBefore = (iso) => new Date(Date.parse(`${iso}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** Part 166.3: a photo made at most 300 KB with the time and position burnt in, at the moment it is taken (the position is read once). */
async function stampedPhotos(files) {
  const gps = await readPosition({ timeoutMs: 5000 }).then((r) => ({ lat: r.lat, lng: r.lng, accuracy: r.accuracy })).catch(() => null);
  const at = new Date().toISOString();
  return Promise.all(files.map(async (file) => {
    try {
      const p = await compressImage(file, { stamp: { at, gps } });
      return { file: new File([p.blob], p.name, { type: 'image/jpeg', lastModified: Date.parse(at) }), caption: '', info: { before: file.size, after: p.bytes, stamp: p.stampText } };
    } catch { return { file, caption: '' }; }
  }));
}

// DPR Entry (part 14.02, FR-01 to FR-04, on a phone): a step at a time, with large buttons. The day's work authorisations, attendance, material issues and plant logs are offered; the person confirms
// them or changes them with a reason; photos come from the camera. The report is sent through the offline engine (04.15): with a signal it goes at once, without one it waits on the phone with its photos
// and goes when the signal returns. The server checks every rule again.
// P389: the site, day and scope in the address; every number checked before sending (quantities of zero or more, whole head counts, 0 to 24 hours, whole millimetres of rain) and each line still
// needing a reason, in one summary that names the step and line and links to the field (the step is opened for it); the prefill's failure and the server's refusal in the same summary with the
// reference for support; sending for approval asked first, each send with a working label; the offline state, the queue and its count kept in sight; each remove button named by its line; the
// edited report read in India time with Refresh; 44 px targets and the large buttons through classes (no inline sizes). The tolerance, the reasons and the approval stay the server's.
const transport = browserTransport(authHeaders);
const STEPS = ['day', 'work', 'labour', 'materials', 'notes', 'photos', 'send'];
const SCOPES = ['SITE', 'SUPERVISOR'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const SEC_STEP = { work: 1, labour: 2, materials: 3, equipment: 3, rainMm: 4, summary: 4, notes: 4 };
/** The control of a field the check or the server named (work.0.qty → dpr-work-0-qty). */
const fieldId = (k) => { const m = /^(work|labour|materials|equipment)\.(\d+)\.(\w+)$/.exec(k); return m ? `dpr-${m[1]}-${m[2]}-${m[3]}` : k === 'rainMm' ? 'dpr-rain' : k === 'summary' ? 'dpr-f-summary' : k === 'siteId' ? 'dpr-site' : 'dpr-h'; };
const stepOf = (k) => SEC_STEP[String(k).split('.')[0]] ?? null;
const num = (v) => (v === '' || v == null ? 0 : Number(v));
const fromPrefill = (p) => ({
  weatherCode: '', rainMm: '', summary: '', nextDay: p.nextDay ?? '',
  work: p.work.map((w) => ({ waId: w.waId, waNo: w.waNo, activity: w.activity, location: w.location, uom: w.uom, plannedQty: w.plannedQty, offerQty: w.qty, qty: String(w.qty), reason: '' })),
  labour: p.labour.map((l) => ({ category: l.category, contractorId: l.contractorId, contractor: l.contractor, trade: l.trade, offerHeadcount: l.headcount, offerManDays: l.manDays, headcount: String(l.headcount), manDays: String(l.manDays), otHours: String(l.otHours ?? 0), reason: '' })),
  materials: p.materials.map((m) => ({ itemId: m.itemId, item: m.item, uom: m.uom, waId: m.waId, issueRef: m.issueRef, offerQty: m.qty, qty: String(m.qty), reason: '' })),
  equipment: p.equipment.map((e) => ({ equipmentKey: e.equipmentKey, label: e.label, logRef: e.logRef, offerHours: e.hoursWorked, hoursWorked: String(e.hoursWorked), hoursIdle: String(e.hoursIdle ?? 0), hoursBreakdown: String(e.hoursBreakdown ?? 0), reason: '' })),
  notes: p.notes.map((n) => ({ type: n.type, text: n.text })),
});
const fromDpr = (d) => ({
  weatherCode: d.weatherCode ?? '', rainMm: d.rainMm == null ? '' : String(d.rainMm), summary: d.summary ?? '', nextDay: d.notes.find((n) => n.type === 'NEXT_DAY')?.text ?? '',
  work: d.work.map((w) => ({ waId: w.waId, waNo: w.waNo, activity: w.activity, location: w.location, uom: w.uom, plannedQty: w.plannedQty, offerQty: w.prefillQty, qty: String(w.qty), reason: w.reason ?? '' })),
  labour: d.labour.map((l) => ({ category: l.category, contractorId: l.contractorId, contractor: l.contractor, trade: l.trade, offerHeadcount: l.attHeadcount, offerManDays: l.attManDays, headcount: String(l.headcount), manDays: String(l.manDays), otHours: String(l.otHours), reason: l.reason ?? '' })),
  materials: d.materials.map((m) => ({ itemId: m.itemId, item: m.item, uom: m.uom, waId: m.waId, issueRef: m.issueRef, offerQty: m.prefillQty, qty: String(m.qty), reason: m.reason ?? '' })),
  equipment: d.equipment.map((e) => ({ equipmentKey: e.equipmentKey, label: e.label, logRef: e.logRef, offerHours: e.prefillHours, hoursWorked: String(e.hoursWorked), hoursIdle: String(e.hoursIdle), hoursBreakdown: String(e.hoursBreakdown), reason: e.reason ?? '' })),
  notes: d.notes.filter((n) => n.type !== 'NEXT_DAY').map((n) => ({ type: n.type, text: n.text })),
});
const body = (f) => ({
  weatherCode: f.weatherCode || null, rainMm: f.rainMm === '' ? null : Number(f.rainMm), summary: f.summary.trim() || null,
  work: f.work.map((w) => ({ waId: w.waId, qty: num(w.qty), reason: w.reason.trim() || null })),
  labour: f.labour.map((l) => ({ category: l.category, contractorId: l.contractorId ?? null, trade: l.trade, headcount: num(l.headcount), manDays: num(l.manDays), otHours: num(l.otHours), reason: l.reason.trim() || null })),
  materials: f.materials.map((m) => ({ itemId: m.itemId, qty: num(m.qty), waId: m.waId ?? null, issueRef: m.issueRef ?? null, reason: m.reason.trim() || null })),
  equipment: f.equipment.map((e) => ({ label: e.label, equipmentKey: e.equipmentKey ?? null, hoursWorked: num(e.hoursWorked), hoursIdle: num(e.hoursIdle), hoursBreakdown: num(e.hoursBreakdown), logRef: e.logRef ?? null, reason: e.reason.trim() || null })),
  notes: [...f.notes.filter((n) => n.text.trim()).map((n) => ({ type: n.type, text: n.text.trim() })), ...(f.nextDay.trim() ? [{ type: 'NEXT_DAY', text: f.nextDay.trim() }] : [])],
});
/** The reasons the server will ask for, found here first so that the person is told before sending (the server decides). */
const missingReasons = (f, tol) => {
  const out = []; const short = (r) => r.trim().length < 5;
  f.work.forEach((w, i) => { const over = w.plannedQty != null && num(w.qty) * 100 > w.plannedQty * (100 + tol.qtyPct); if ((over || (w.offerQty != null && num(w.qty) !== w.offerQty)) && short(w.reason)) out.push(`work.${i}`); });
  f.labour.forEach((l, i) => { if (l.offerManDays != null && l.offerManDays > 0 && (num(l.manDays) !== l.offerManDays || num(l.headcount) !== l.offerHeadcount) && short(l.reason)) out.push(`labour.${i}`); else if ((l.offerManDays ?? 0) === 0 && num(l.manDays) > 0 && short(l.reason)) out.push(`labour.${i}`); });
  f.materials.forEach((m, i) => { if (m.offerQty != null && num(m.qty) !== m.offerQty && short(m.reason)) out.push(`materials.${i}`); });
  f.equipment.forEach((e, i) => { if (e.offerHours != null && num(e.hoursWorked) !== e.offerHours && short(e.reason)) out.push(`equipment.${i}`); });
  return out;
};

export default function DprEntryPage() {
  const t = useT('site'); usePageTitle(t('dpr.entry'));
  const sp = useSearch(); const editId = Number(sp.get('id')) || null; const offline = useOffline(); const online = offline.online !== false && navigator.onLine;
  // The photo shortcut still needs the usual day, site and report selection.
  const photoStart = !editId && sp.get('step') === 'photos';
  const firstStep = photoStart ? STEPS.indexOf('photos') : 1;
  const [step, setStep] = useState(0); const [siteId, setSiteId] = useState(Number(sp.get('siteId')) || null); const [date, setDateState] = useState(DAY.test(sp.get('date') ?? '') ? sp.get('date') : today()); const [scope, setScopeState] = useState(SCOPES.includes(sp.get('scope')) ? sp.get('scope') : 'SITE');
  const setDate = (v) => { setDateState(v); if (!editId) writeParam('date', v, today()); };
  const setScope = (v) => { setScopeState(v); if (!editId) writeParam('scope', v, 'SITE'); };
  const stepHeading = useRef(null);
  const focusStep = useRef(false);
  const goToStep = (next) => {
    if (next === step) return;
    focusStep.current = true;
    setStep(next);
  };
  useEffect(() => {
    if (!focusStep.current) return;
    focusStep.current = false;
    stepHeading.current?.focus();
  }, [step]);
  const [form, setForm] = useState(null); const [meta, setMeta] = useState(null); const [existing, setExisting] = useState(null); const [error, setError] = useState(null); const [busy, setBusy] = useState(null); const [note, setNote] = useState(null); const going = useRef(false);
  const [photos, setPhotos] = useState([]); const [cmd, setCmd] = useState(null);
  const fieldOn = useFlagOn('ff.field.p16603'); const tf = useT('field'); const [voice, setVoice] = useState(null); const [sameNote, setSameNote] = useState(null);
  // PACK-09: a draft of the report on the server (every 30 s and on leaving a field) and a question before leaving with unsaved changes
  const pack09 = useFlagOn('ff.forms.pack09');
  const ld = useLongFormDraft({ formCode: 'site.dpr', entityKey: editId ? `id-${editId}` : `${siteId ?? 0}-${date}-${scope}`, values: form && meta ? { form, meta } : null, enabled: pack09 && Boolean(editId || siteId), title: meta ? `DPR ${meta.site} ${meta.date}` : '', siteId });
  const finished = async () => { if (pack09) await ld.done().catch(() => null); };
  const sitesQ = useQuery({ queryKey: ['site', 'dpr-sites'], queryFn: st.dprSites, retry: false, enabled: online });
  const optQ = useQuery({ queryKey: ['site', 'dpr-options', siteId], queryFn: () => st.dprOptions(siteId), enabled: Boolean(siteId) && online, retry: false });
  const eq = useQuery({ queryKey: ['site', 'dpr-edit', editId], queryFn: () => st.dpr(editId), enabled: Boolean(editId), retry: false });
  const onSite = useCallback((v) => { setSiteId(v); if (!editId) writeParam('siteId', v ? String(v) : ''); }, [editId]);
  const contractors = optQ.data?.contractors ?? offline.masters?.dpr_contractors ?? []; const items = optQ.data?.items ?? offline.masters?.dpr_items ?? [];
  useEffect(() => { if (eq.data && !form) { setForm(fromDpr(eq.data)); setMeta({ site: `${eq.data.siteCode}`, tolerance: eq.data.tolerance ? { qtyPct: eq.data.tolerance.qtyPct, labourPct: eq.data.tolerance.labourPct } : { qtyPct: 5, labourPct: 10 }, date: eq.data.dprDate, scope: eq.data.scope }); setSiteId(eq.data.siteId); setDateState(eq.data.dprDate); setScopeState(eq.data.scope); setStep(1); } }, [eq.data, form]);
  // the command of a report sent through the engine: it leaves the queue when the server has taken it and its photos
  const queued = cmd ? offline.queue?.find((c) => c.id === cmd.id) : null;
  const sent = cmd && !queued;

  const start = async () => {
    if (!siteId) { setError({ form: t('cls.fixFirst'), fields: { siteId: t('check.site') } }); return; }
    if (going.current) return; going.current = true;
    setError(null); setBusy('start'); setExisting(null);
    try {
      let p = null;
      if (online) { try { p = await st.dprPrefill(siteId, date, scope); } catch (e) { if (e?.status) throw e; } }
      if (p) { setExisting(p.existing); setMeta({ site: `${p.site.projectCode} ${p.site.code}`, tolerance: p.tolerance, cutoff: p.cutoff, date, scope }); setForm(fromPrefill(p)); if (!p.existing || !['DRAFT', 'RETURNED'].includes(p.existing.status)) goToStep(firstStep); return; }
      const row = (offline.masters?.dpr_prefill ?? []).find((r) => r.id === `${siteId}:${date}`);
      setMeta({ site: row?.site ?? String(siteId), tolerance: { qtyPct: 5, labourPct: 10 }, date, scope, cached: Boolean(row) }); setForm(fromPrefill(row ?? { work: [], labour: [], materials: [], equipment: [], notes: [], nextDay: null })); setNote(row ? t('dpr.fromPhone') : t('dpr.noCache')); goToStep(firstStep);
    } catch (e) {
      setError({ form: t('dpr.prefillFailed'), correlationId: e?.correlationId ?? null });
    } finally { setBusy(null); going.current = false; }
  };
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setLine = (sec, i, patch) => setForm((f) => ({ ...f, [sec]: f[sec].map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
  const drop = (sec, i) => setForm((f) => ({ ...f, [sec]: f[sec].filter((_, j) => j !== i) }));
  const add = (sec, line) => setForm((f) => ({ ...f, [sec]: [...f[sec], line] }));
  const need = useMemo(() => (form && meta ? missingReasons(form, meta.tolerance) : []), [form, meta]);

  // Part 166.3: "Same as yesterday" takes the labour and equipment lines of yesterday's report of this site; the person checks them before sending
  const sameAsYesterday = async () => {
    setSameNote(null);
    try {
      const y = await st.dprPrefill(siteId, dayBefore(date), scope);
      if (!y?.existing?.id) { setSameNote(tf('sameAsYesterday.none')); return; }
      const d = fromDpr(await st.dpr(y.existing.id));
      setForm((f) => ({ ...f, labour: d.labour, equipment: d.equipment }));
      setSameNote(tf('sameAsYesterday.done'));
    } catch (e) { setError(errorInfo(e)); }
  };
  const send = async (submit) => {
    if (going.current) return;
    setError(null); setNote(null);
    const bad = checkDpr(form); const fields = Object.fromEntries(Object.entries(bad).map(([k, v]) => [k, t(`check.${v}`)]));
    if (submit) for (const k of need) fields[`${k}.reason`] = t('check.reason5');
    const keys = Object.keys(fields);
    if (keys.length) { setError({ form: submit && need.length ? t('dpr.needReasons', { n: need.length }) : t('cls.fixFirst'), fields }); const s0 = stepOf(keys[0]); if (s0) goToStep(s0); return; }
    if (submit && !window.confirm(t('dpr.sendAsk', { s: meta.site, d: date }))) return;
    going.current = true; setBusy(submit ? 'submit' : 'draft');
    try {
      const b = body(form); const gps = await new Promise((res) => (navigator.geolocation ? navigator.geolocation.getCurrentPosition((p) => res({ lat: Number(p.coords.latitude.toFixed(6)), lng: Number(p.coords.longitude.toFixed(6)) }), () => res(null), { timeout: 4000, maximumAge: 60_000 }) : res(null)));
      if (editId) {
        await st.updateDpr(editId, { ...b, rowVersion: eq.data.rowVersion });
        if (voice) await uploadFile(voice, { transport, entity: 'site_dpr', entityId: editId }); // the voice note is an attachment of the report, not a photo
        for (const p of photos) { const f = await uploadFile(p.file, { transport, entity: 'site_dpr', entityId: editId }); await st.dprPhoto(editId, f.id, { caption: p.caption || null, takenAt: new Date(p.file.lastModified || Date.now()).toISOString(), ...(gps ?? {}) }).catch(() => null); }
        if (submit) await st.dprAct(editId, 'submit'); await finished(); navigateTo(`/site/dprs?id=${editId}`); return;
      }
      if (offline.ready && offline.forms?.some((f) => f.code === 'dpr' && f.available !== false)) {
        const c = await enqueue({ type: 'dpr', values: { siteId, dprDate: date, scope, ...b, ...(submit ? { submit: true } : {}) }, label: `DPR ${meta.site} ${date}`, photos: [...photos.map((p) => p.file), ...(voice ? [voice] : [])] }); setCmd(c); setPhotos([]); setVoice(null); await finished(); return;
      }
      const d = await st.createDpr({ siteId, dprDate: date, scope, ...b }); if (submit) await st.dprAct(d.id, 'submit'); await finished(); navigateTo(`/site/dprs?id=${d.id}`);
    } catch (e) { const x = e?.errors?.length ? { form: e.message } : errorInfo(e); setError(x); const s0 = stepOf(Object.keys(x?.fields ?? {})[0]); if (s0) goToStep(s0); } finally { setBusy(null); going.current = false; }
  };
  const bad = (k) => Boolean(error?.fields?.[k]);
  const fieldLabel = (k) => {
    const m = /^(work|labour|materials|equipment)\.(\d+)\.(\w+)$/.exec(k); if (!m) return k === 'rainMm' ? t('dpr.rain') : k === 'summary' ? t('dpr.summary') : k === 'siteId' ? t('f.site') : k;
    const [, sec, n, f] = m; const line = form?.[sec]?.[Number(n)];
    const name = { qty: sec === 'work' ? t('dpr.qtyDone', { u: line?.uom ?? '' }) : t('dpr.qtyUsed', { u: line?.uom ?? '' }), headcount: t('dpr.headcount'), manDays: t('dpr.manDays'), otHours: t('dpr.ot'), hoursWorked: t('dpr.hWorked'), hoursIdle: t('dpr.hIdle'), hoursBreakdown: t('dpr.hBreakdown'), reason: t('dpr.reason') }[f] ?? f;
    return t('dpr.lineField', { s: t(`dpr.s.${sec}`), n: Number(n) + 1, f: name });
  };
  const errorItems = Object.entries(error?.fields ?? {}).map(([k, m]) => [fieldId(k), fieldLabel(k), m]);
  const label = (key, text) => (busy === key ? t('cls.working') : text);

  if (sitesQ.error?.status === 403) return <NoPermission what={t('dpr.entry')} permission="site.dpr.create" />;
  const reasonField = (sec, i, line) => (need.includes(`${sec}.${i}`) ? <Field label={t('dpr.reason')} name={`${sec}.${i}.reason`} error={error}><input id={`dpr-${sec}-${i}-reason`} className="st-big-input" value={line.reason} aria-invalid={bad(`${sec}.${i}.reason`)} onChange={(e) => setLine(sec, i, { reason: e.target.value })} maxLength={500} data-testid={`dpr-reason-${sec}`} /></Field> : null);
  const removeBtn = (sec, i, name) => <button type="button" className="btn" onClick={() => drop(sec, i)} aria-label={t('dpr.removeOf', { s: t(`dpr.s.${sec}`), n: i + 1, l: name })} data-testid={`dpr-remove-${sec}`}>{t('act.remove')}</button>;
  // Keep the buttons mounted when a draft, option or network update re-renders the page.
  const renderNav = (last = false) => (
    <div className="actions-row st-big st-nav">
      <button type="button" className="btn" onClick={() => goToStep(step - 1)} disabled={step === (editId ? 1 : 0)} data-testid="dpr-back">{t('dpr.back')}</button>
      {!last && <button type="button" className="btn btn-primary" onClick={() => goToStep(step + 1)} data-testid="dpr-next">{t('dpr.next')}</button>}
    </div>
  );
  return (
    <section className="hr-cls bd-pages st-entry" aria-labelledby="dpr-h" data-testid="site-dpr-entry" aria-busy={Boolean(busy)} onBlur={pack09 ? ld.onBlur : undefined}>
      <PageHeader id="dpr-h" title={t('dpr.entry')} />
      <p className={`att-net${online ? '' : ' is-off'}`} role="status" data-testid="dpr-net">{online ? t('dpr.online') : t('dpr.offline')}{offline.queue?.filter(isWaiting).length ? ` · ${t('dpr.waiting', { n: offline.queue.filter(isWaiting).length })}` : ''} · <Link to="/field/sync">{t('dpr.syncStatus')}</Link></p>
      <ol className="steps st-steps" aria-label={t('dpr.steps')}>{STEPS.map((k, i) => <li key={k}><button type="button" className={`btn${i === step ? ' btn-primary' : ''}`} onClick={() => form && goToStep(i)} disabled={(!form && i > 0) || (Boolean(editId) && i === 0)} aria-current={i === step ? 'step' : undefined} data-testid={`dpr-step-${k}`}>{i + 1}. {t(`dpr.s.${k}`)}</button></li>)}</ol>
      <FormSummary title={error?.form ?? ''} items={errorItems} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="dpr-error" />
      {editId && eq.data && <AsOf query={eq} t={t} testid="dpr-asof" />}
      {note && <p className="mdm-banner" role="status" data-testid="dpr-note">{note}</p>}
      {pack09 && <DraftBanner draft={ld.draft} onResume={() => { const p = ld.resume(); if (p?.form) { setForm(p.form); setMeta(p.meta); goToStep(firstStep); } }} onDiscard={ld.discard} />}
      {eq.isPending && editId && <Skeleton label={t('dpr.entry')} rows={4} />}
      {eq.isError && <ErrorState error={eq.error} onRetry={eq.refetch} />}

      {step === 0 && photoStart && <p role="status">{tf('board.photoHint')}</p>}
      {step === 0 && !editId && (
        <div className="mdm-panel" data-testid="dpr-day">
          <h2 ref={stepHeading} tabIndex={-1}>{t('dpr.s.day')}</h2>
          <SiteDay siteId={siteId} date={date} onSite={onSite} onDate={setDate} testId="dpr" />
          <fieldset className="st-pick"><legend>{t('dpr.scope')}</legend>{SCOPES.map((k) => <label key={k}><input type="radio" name="scope" checked={scope === k} onChange={() => setScope(k)} data-testid={`dpr-scope-${k}`} /> {t(`dpr.scope.${k}`)}</label>)}</fieldset>
          {existing && <p className="mdm-banner" data-testid="dpr-existing">{t('dpr.existing', { n: existing.docNo })} <Link to={['DRAFT', 'RETURNED'].includes(existing.status) ? `/site/dpr-entry?id=${existing.id}` : `/site/dprs?id=${existing.id}`}>{t('dpr.open')}</Link></p>}
          <div className="actions st-big"><button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'start'} onClick={start} data-testid="dpr-start">{label('start', t('dpr.start'))}</button></div>
          <p className="muted">{t('dpr.startHelp')}</p>
        </div>
      )}

      {form && step === 1 && (
        <div data-testid="dpr-work"><h2 ref={stepHeading} tabIndex={-1}>{t('dpr.s.work')}</h2><p className="muted">{t('dpr.workHelp', { p: meta.tolerance.qtyPct })}</p>
          {form.work.length === 0 && <p className="muted" data-testid="dpr-work-empty">{t('dpr.noWork')}</p>}
          {form.work.map((w, i) => (
            <fieldset key={w.waId} className="mdm-panel" data-testid="dpr-work-line"><legend>{w.waNo} · {w.activity}</legend>
              <p className="muted">{w.location ?? ''} · {t('dpr.planned')} {fmtQty(w.plannedQty)} {w.uom ?? ''}{w.offerQty != null ? ` · ${t('dpr.offered')} ${fmtQty(w.offerQty)}` : ''}</p>
              <Field label={t('dpr.qtyDone', { u: w.uom ?? '' })} name={`work.${i}.qty`} error={error}><input id={`dpr-work-${i}-qty`} className="st-big-input" type="number" inputMode="decimal" min="0" step="0.001" value={w.qty} aria-invalid={bad(`work.${i}.qty`)} onChange={(e) => setLine('work', i, { qty: e.target.value })} data-testid="dpr-work-qty" /></Field>
              {reasonField('work', i, w)}{removeBtn('work', i, w.waNo)}
            </fieldset>
          ))}
          {renderNav()}
        </div>
      )}

      {form && step === 2 && (
        <div data-testid="dpr-labour"><h2 ref={stepHeading} tabIndex={-1}>{t('dpr.s.labour')}</h2><p className="muted">{t('dpr.labourHelp', { p: meta.tolerance.labourPct })}</p>
          {fieldOn && online && <p className="st-big"><button type="button" className="btn" onClick={sameAsYesterday} data-testid="dpr-same-as-yesterday">{tf('sameAsYesterday')}</button>{sameNote && <span role="status" className="muted" data-testid="dpr-same-note"> {sameNote}</span>}</p>}
          {form.labour.map((l, i) => (
            <fieldset key={`${l.category}-${l.contractorId}-${l.trade}-${i}`} className="mdm-panel" data-testid="dpr-labour-line"><legend>{t(`dpr.cat.${l.category}`)} · {l.trade}{l.contractor ? ` · ${l.contractor}` : ''}</legend>
              <p className="muted">{t('dpr.attendance')}: {l.offerManDays == null ? '—' : `${fmtQty(l.offerHeadcount)} / ${fmtQty(l.offerManDays)}`}</p>
              <div className="form-grid">
                <Field label={t('dpr.headcount')} name={`labour.${i}.headcount`} error={error}><input id={`dpr-labour-${i}-headcount`} className="st-big-input" type="number" inputMode="numeric" min="0" step="1" value={l.headcount} aria-invalid={bad(`labour.${i}.headcount`)} onChange={(e) => setLine('labour', i, { headcount: e.target.value })} data-testid="dpr-labour-head" /></Field>
                <Field label={t('dpr.manDays')} name={`labour.${i}.manDays`} error={error}><input id={`dpr-labour-${i}-manDays`} className="st-big-input" type="number" inputMode="decimal" min="0" step="0.5" value={l.manDays} aria-invalid={bad(`labour.${i}.manDays`)} onChange={(e) => setLine('labour', i, { manDays: e.target.value })} data-testid="dpr-labour-md" /></Field>
                <Field label={t('dpr.ot')} name={`labour.${i}.otHours`} error={error}><input id={`dpr-labour-${i}-otHours`} className="st-big-input" type="number" inputMode="decimal" min="0" step="0.5" value={l.otHours} aria-invalid={bad(`labour.${i}.otHours`)} onChange={(e) => setLine('labour', i, { otHours: e.target.value })} data-testid="dpr-labour-ot" /></Field>
              </div>
              {reasonField('labour', i, l)}{removeBtn('labour', i, l.trade)}
            </fieldset>
          ))}
          <AddLabour t={t} contractors={contractors} onAdd={(l) => add('labour', l)} />
          {renderNav()}
        </div>
      )}

      {form && step === 3 && (
        <div data-testid="dpr-materials"><h2 ref={stepHeading} tabIndex={-1}>{t('dpr.s.materials')}</h2>
          {form.materials.map((m, i) => (
            <fieldset key={`${m.itemId}-${m.waId}-${i}`} className="mdm-panel" data-testid="dpr-material-line"><legend>{m.item}</legend>
              <Field label={t('dpr.qtyUsed', { u: m.uom ?? '' })} name={`materials.${i}.qty`} error={error}><input id={`dpr-materials-${i}-qty`} className="st-big-input" type="number" inputMode="decimal" min="0" step="0.001" value={m.qty} aria-invalid={bad(`materials.${i}.qty`)} onChange={(e) => setLine('materials', i, { qty: e.target.value })} data-testid="dpr-material-qty" /></Field>
              {m.offerQty != null && <p className="muted">{t('dpr.issued')} {fmtQty(m.offerQty)}</p>}{reasonField('materials', i, m)}{removeBtn('materials', i, m.item)}
            </fieldset>
          ))}
          <AddMaterial t={t} items={items} onAdd={(m) => add('materials', m)} />
          <h2>{t('dpr.s.equipment')}</h2>
          {form.equipment.map((e, i) => (
            <fieldset key={`${e.equipmentKey}-${i}`} className="mdm-panel" data-testid="dpr-equipment-line"><legend>{e.label}</legend>
              <div className="form-grid">
                <Field label={t('dpr.hWorked')} name={`equipment.${i}.hoursWorked`} error={error}><input id={`dpr-equipment-${i}-hoursWorked`} className="st-big-input" type="number" inputMode="decimal" min="0" max="24" step="0.5" value={e.hoursWorked} aria-invalid={bad(`equipment.${i}.hoursWorked`)} onChange={(x) => setLine('equipment', i, { hoursWorked: x.target.value })} /></Field>
                <Field label={t('dpr.hIdle')} name={`equipment.${i}.hoursIdle`} error={error}><input id={`dpr-equipment-${i}-hoursIdle`} className="st-big-input" type="number" inputMode="decimal" min="0" max="24" step="0.5" value={e.hoursIdle} aria-invalid={bad(`equipment.${i}.hoursIdle`)} onChange={(x) => setLine('equipment', i, { hoursIdle: x.target.value })} /></Field>
                <Field label={t('dpr.hBreakdown')} name={`equipment.${i}.hoursBreakdown`} error={error}><input id={`dpr-equipment-${i}-hoursBreakdown`} className="st-big-input" type="number" inputMode="decimal" min="0" max="24" step="0.5" value={e.hoursBreakdown} aria-invalid={bad(`equipment.${i}.hoursBreakdown`)} onChange={(x) => setLine('equipment', i, { hoursBreakdown: x.target.value })} /></Field>
              </div>{reasonField('equipment', i, e)}{removeBtn('equipment', i, e.label)}
            </fieldset>
          ))}
          <AddEquipment t={t} onAdd={(e) => add('equipment', e)} />
          {renderNav()}
        </div>
      )}

      {form && step === 4 && (
        <div data-testid="dpr-notes"><h2 ref={stepHeading} tabIndex={-1}>{t('dpr.s.notes')}</h2>
          <div className="form-grid">
            <Field label={t('dpr.weather')} name="weatherCode"><select id="dpr-weather" className="st-big-input" value={form.weatherCode} onChange={(e) => set('weatherCode', e.target.value)} data-testid="dpr-weather"><option value="">—</option>{WEATHER_CODES.map((k) => <option key={k} value={k}>{t(`dpr.w.${k}`)}</option>)}</select></Field>
            <Field label={t('dpr.rain')} name="rainMm" error={error}><input id="dpr-rain" className="st-big-input" type="number" inputMode="numeric" min="0" max="2000" step="1" value={form.rainMm} aria-invalid={bad('rainMm')} onChange={(e) => set('rainMm', e.target.value)} data-testid="dpr-rain" /></Field>
          </div>
          <Field label={t('dpr.summary')} name="summary" error={error}><textarea id="dpr-f-summary" className="st-big-input" value={form.summary} aria-invalid={bad('summary')} onChange={(e) => set('summary', e.target.value)} rows={2} maxLength={4000} data-testid="dpr-f-summary" /></Field>
          {form.notes.map((n, i) => <fieldset key={i} className="mdm-panel" data-testid="dpr-note-line"><legend>{t(`dpr.n.${n.type}`)}</legend><textarea className="st-big-input st-wide" aria-label={t(`dpr.n.${n.type}`)} value={n.text} onChange={(e) => setLine('notes', i, { text: e.target.value })} rows={2} maxLength={2000} />{removeBtn('notes', i, t(`dpr.n.${n.type}`))}</fieldset>)}
          <AddNote t={t} onAdd={(n) => add('notes', n)} />
          <Field label={t('dpr.n.NEXT_DAY')} name="nextDay"><textarea className="st-big-input" value={form.nextDay} onChange={(e) => set('nextDay', e.target.value)} rows={2} maxLength={2000} data-testid="dpr-nextday" /></Field>
          {renderNav()}
        </div>
      )}

      {form && step === 5 && (
        <div data-testid="dpr-photos"><h2 ref={stepHeading} tabIndex={-1}>{t('dpr.s.photos')}</h2><p className="muted">{t('dpr.photosHelp')}</p>
          <label className="btn btn-primary st-file">{t('dpr.takePhoto')}<input type="file" accept="image/*" capture="environment" multiple onChange={async (e) => { const files = [...e.target.files]; e.target.value = ''; const lines = fieldOn ? await stampedPhotos(files) : files.map((file) => ({ file, caption: '' })); setPhotos((p) => [...p, ...lines]); }} data-testid="dpr-photo-input" /></label>
          <ul className="st-plain">{photos.map((p, i) => <li key={i} className="mdm-panel" data-testid="dpr-photo-line"><strong>{p.file.name}</strong> · {p.info ? tf('photo.made', { before: `${Math.round(p.info.before / 1024)} KB`, after: `${Math.round(p.info.after / 1024)} KB` }) : `${Math.round(p.file.size / 1024)} KB`}{p.info?.stamp && <span className="muted small" data-testid="dpr-photo-stamp"> · {p.info.stamp}</span>} <input className="st-big-input" aria-label={t('dpr.captionOf', { n: i + 1 })} placeholder={t('dpr.caption')} value={p.caption} onChange={(e) => setPhotos((l) => l.map((x, j) => (j === i ? { ...x, caption: e.target.value } : x)))} maxLength={300} /> <button type="button" className="btn" onClick={() => setPhotos((l) => l.filter((_, j) => j !== i))} aria-label={t('dpr.removePhoto', { n: i + 1 })}>{t('act.remove')}</button></li>)}</ul>
          {fieldOn && <VoiceNote value={voice} onChange={setVoice} testid="dpr-voice" />}
          {renderNav()}
        </div>
      )}

      {form && step === 6 && (
        <div className="mdm-panel" data-testid="dpr-send"><h2 ref={stepHeading} tabIndex={-1}>{t('dpr.s.send')}</h2>
          <ul data-testid="dpr-summary"><li>{t('dpr.sum.work', { n: form.work.length })}</li><li>{t('dpr.sum.labour', { n: form.labour.length, d: fmtQty(form.labour.reduce((s, l) => s + num(l.manDays), 0)) })}</li><li>{t('dpr.sum.materials', { n: form.materials.length })}</li><li>{t('dpr.sum.equipment', { n: form.equipment.length })}</li><li>{t('dpr.sum.photos', { n: photos.length })}</li></ul>
          {need.length > 0 && <p className="field-error" role="status" data-testid="dpr-need">{t('dpr.needReasons', { n: need.length })}</p>}
          {!online && <p className="muted" data-testid="dpr-offline-help">{t('dpr.offlineHelp')}</p>}
          {cmd ? (
            <p className="mdm-banner" role="status" data-testid="dpr-queued" data-state={sent ? 'sent' : queued?.status ?? 'PENDING'}>{sent ? t('dpr.sent') : queued?.status === 'ERROR' ? `${t('dpr.refused')}: ${queued.error ?? ''}` : t('dpr.queued')} <Link to="/field/sync">{t('dpr.syncStatus')}</Link></p>
          ) : (
            <div className="actions-row st-big"><button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'draft'} onClick={() => send(false)} data-testid="dpr-save">{label('draft', t('dpr.saveDraft'))}</button><button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={() => send(true)} data-testid="dpr-submit">{label('submit', t('dpr.sendApproval'))}</button></div>
          )}
          {renderNav(true)}
        </div>
      )}
    </section>
  );
}

function AddLabour({ t, contractors, onAdd }) {
  const [c, setC] = useState({ category: 'CONTRACT', contractorId: '', trade: '' });
  return (
    <details className="mdm-panel"><summary className="st-summary">{t('dpr.addLabour')}</summary>
      <div className="form-grid">
        <Field label={t('dpr.category')} name="category"><select value={c.category} onChange={(e) => setC({ ...c, category: e.target.value })} className="st-big-input">{['STAFF', 'CONTRACT'].map((k) => <option key={k} value={k}>{t(`dpr.cat.${k}`)}</option>)}</select></Field>
        {c.category === 'CONTRACT' && <Field label={t('dpr.contractor')} name="contractor"><select value={c.contractorId} onChange={(e) => setC({ ...c, contractorId: e.target.value })} className="st-big-input"><option value="">—</option>{contractors.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>}
        <Field label={t('dpr.trade')} name="trade"><input value={c.trade} onChange={(e) => setC({ ...c, trade: e.target.value })} className="st-big-input" maxLength={60} data-testid="dpr-add-trade" /></Field>
      </div>
      <button type="button" className="btn st-big-btn" disabled={c.trade.trim().length < 2 || (c.category === 'CONTRACT' && !c.contractorId)} onClick={() => { const k = contractors.find((x) => String(x.id) === String(c.contractorId)); onAdd({ category: c.category, contractorId: c.category === 'CONTRACT' ? Number(c.contractorId) : null, contractor: k?.name ?? null, trade: c.trade.trim(), offerHeadcount: null, offerManDays: null, headcount: '0', manDays: '0', otHours: '0', reason: '' }); setC({ ...c, trade: '' }); }} data-testid="dpr-add-labour">{t('dpr.add')}</button>
    </details>
  );
}
function AddMaterial({ t, items, onAdd }) {
  const [id, setId] = useState('');
  return (
    <details className="mdm-panel"><summary className="st-summary">{t('dpr.addMaterial')}</summary>
      <Field label={t('dpr.item')} name="item"><select value={id} onChange={(e) => setId(e.target.value)} className="st-big-input"><option value="">—</option>{items.map((x) => <option key={x.id} value={x.id}>{x.code} {x.name}</option>)}</select></Field>
      <button type="button" className="btn st-big-btn" disabled={!id} onClick={() => { const x = items.find((i) => String(i.id) === id); onAdd({ itemId: x.id, item: `${x.code} ${x.name}`, uom: x.uom, waId: null, issueRef: null, offerQty: null, qty: '0', reason: '' }); setId(''); }}>{t('dpr.add')}</button>
    </details>
  );
}
function AddEquipment({ t, onAdd }) {
  const [label, setLabel] = useState('');
  return (
    <details className="mdm-panel"><summary className="st-summary">{t('dpr.addEquipment')}</summary>
      <Field label={t('dpr.equipment')} name="equipment"><input value={label} onChange={(e) => setLabel(e.target.value)} className="st-big-input" maxLength={120} /></Field>
      <button type="button" className="btn st-big-btn" disabled={label.trim().length < 2} onClick={() => { onAdd({ equipmentKey: null, label: label.trim(), logRef: null, offerHours: null, hoursWorked: '0', hoursIdle: '0', hoursBreakdown: '0', reason: '' }); setLabel(''); }}>{t('dpr.add')}</button>
    </details>
  );
}
function AddNote({ t, onAdd }) {
  const [type, setType] = useState('HINDRANCE');
  return (
    <div className="actions-row st-big"><label className="st-inline-label">{t('dpr.noteKind')}<select value={type} onChange={(e) => setType(e.target.value)} className="st-big-input" data-testid="dpr-note-kind">{NOTE_TYPES.filter((k) => k !== 'NEXT_DAY').map((k) => <option key={k} value={k}>{t(`dpr.n.${k}`)}</option>)}</select></label><button type="button" className="btn st-big-btn" onClick={() => onAdd({ type, text: '' })} data-testid="dpr-add-note">{t('dpr.addNote')}</button></div>
  );
}
