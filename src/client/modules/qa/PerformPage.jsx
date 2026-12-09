import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { ErrorSummary, FormSection } from '../../platform/forms/layout.jsx';
import { fieldId } from '../../platform/forms/useForm.js';
import { authHeaders } from '../../platform/api/index.js';
import { enqueue, useOffline } from '../../platform/offline/engine.js';
import { browserTransport, uploadFile } from '../../platform/files/upload.js';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { qa } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Perform Inspection (part 18.01, FR-04, on a phone): choose the checklist in force, answer large controls, take the photographs, sign, and send. Numbers show their tolerance but only the server judges the result.
// With the offline engine (04.15) the whole inspection is one command and its photographs, named by question, follow it; without a signal it waits on the phone.
const transport = browserTransport(authHeaders);
const big = { minHeight: 'var(--erp-target-large)', minWidth: 0, maxWidth: '100%', fontSize: '1rem' };
const inTol = (q, v) => { if (v === '' || v == null) return null; const n = Number(v); const lo = q.min != null ? q.min : q.target != null ? q.target - (q.tolMinus ?? 0) : null; const hi = q.max != null ? q.max : q.target != null ? q.target + (q.tolPlus ?? 0) : null; return (lo == null || n >= lo) && (hi == null || n <= hi); };
export default function PerformPage() {
  const t = useT('qa');
  const common = useT('common');
  const eng = useT('eng');
  usePageTitle(t('perf.title'));
  const offline = useOffline();
  const online = offline.online !== false && navigator.onLine;
  const oq = useQuery({ queryKey: ['qa', 'options'], queryFn: () => qa.options({}), retry: false, enabled: online });
  const templates = oq.data?.templates ?? offline.masters?.qa_templates ?? []; const projects = oq.data?.projects ?? []; const sites = oq.data?.sites ?? [];
  const [tid, setTid] = useState(''); const [projectId, setProjectId] = useState(''); const [siteId, setSiteId] = useState(''); const [subject, setSubject] = useState(''); const [ans, setAns] = useState({}); const [photos, setPhotos] = useState({}); const [signer, setSigner] = useState(''); const [gps, setGps] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [cmd, setCmd] = useState(null);
  const [draftId, setDraftId] = useState(null);
  const [checkingDraft, setCheckingDraft] = useState(false);
  const attempt = useRef(null);
  const photoInput = useRef({});
  const offlineForm = offline.ready && offline.forms?.some((f) => f.code === 'inspection_checklist' && f.available !== false);
  const tpl = useMemo(() => templates.find((x) => String(x.id) === String(tid)), [templates, tid]); const queued = cmd ? offline.queue?.find((c) => c.id === cmd.id) : null;
  if (oq.error?.status === 403) return <NoPermission what={t('perf.title')} permission="qa.inspection.create" />; if (oq.isPending && online && !offline.masters?.qa_templates) return <Skeleton label={t('perf.title')} rows={4} />;
  const labels = { templateId: t('perf.checklist'), projectId: t('project'), siteId: t('site'), signatures: t('perf.signature') };
  const set = (code, patch) => {
    setError(null);
    setAns((a) => ({ ...a, [code]: { ...a[code], ...patch } }));
  };
  const qs = tpl?.sections.flatMap((s) => s.questions) ?? [];
  const answers = () => qs.filter((q) => q.type === 'YESNO' || q.type === 'NUMERIC' || q.type === 'TEXT').map((q) => ({ questionCode: q.code, ...(q.type === 'YESNO' ? { answer: ans[q.code]?.v ?? null } : {}), ...(q.type === 'NUMERIC' ? { numValue: ans[q.code]?.v === '' || ans[q.code]?.v == null ? null : Number(ans[q.code].v) } : {}), ...(q.type === 'TEXT' ? { textValue: ans[q.code]?.v || null } : {}) })).filter((a) => a.answer != null || a.numValue != null || a.textValue != null);
  const locate = () => navigator.geolocation?.getCurrentPosition((p) => setGps({ lat: Number(p.coords.latitude.toFixed(6)), lng: Number(p.coords.longitude.toFixed(6)) }), () => setGps(null), { enableHighAccuracy: true, timeout: 8000 });
  const named = () => Object.entries(photos).flatMap(([code, files]) => files.map((f) => new File([f], `${code}__${f.name}`, { type: f.type })));
  const send = async (submit) => {
    if (busy || attempt.current?.pending) return;
    const fields = {};
    if (!tpl) fields.templateId = t('form.required');
    if (!projectId) fields.projectId = t('form.required');
    if (signer && signer.trim().length < 2) fields.signatures = t('perf.signatureLength');
    if (submit) {
      if (!signer.trim()) fields.signatures = t('form.required');
      else if (tpl?.scoring?.consultantSignature) fields.signatures = t('perf.consultantDraft');
      for (const q of qs) {
        const value = ans[q.code]?.v;
        const answered = q.type === 'YESNO' ? value && value !== 'NA' : q.type === 'NUMERIC' && value != null && value !== '';
        const answerRequired = (q.type === 'YESNO' || q.type === 'NUMERIC') ? q.required !== false : q.type === 'TEXT' && q.required;
        if (answerRequired && !String(value ?? '').trim()) fields[`answers.${q.code}`] = t('form.required');
        else if (((q.type === 'PHOTO' && q.required !== false) || (q.photoRequired && answered)) && !photos[q.code]?.length) {
          fields[`photos.${q.code}`] = t('perf.photoNeeded');
        }
      }
    }
    if (Object.keys(fields).length) { setError({ fields }); return; }
    if (!online && !offlineForm) { setError({ form: t('perf.connectionRequired') }); return; }

    const body = {
      templateId: Number(tid), projectId: Number(projectId), siteId: siteId ? Number(siteId) : null,
      subject: subject || null, ...(gps ?? {}), answers: answers(),
      signatures: signer ? [{ role: 'INSPECTOR', name: signer.trim() }] : [],
    };
    const fingerprint = JSON.stringify(body);
    if (!attempt.current || (!attempt.current.id && !checkingDraft && attempt.current.fingerprint !== fingerprint)) {
      attempt.current = { fingerprint, createKey: globalThis.crypto.randomUUID(), submitKey: globalThis.crypto.randomUUID(), uploads: new Map() };
    }
    const request = attempt.current;
    request.pending = true;
    setError(null);
    setBusy(true);
    try {
      if (offlineForm && !request.id && !request.startedOnline) {
        const c = await enqueue({ type: 'inspection_checklist', values: body, label: `${tpl.name} ${subject}`.trim(), photos: named() });
        setCmd(c);
        setPhotos({});
        return;
      }
      request.startedOnline = true;
      if (!request.id) {
        const d = await qa.make('/inspections', body, request.createKey);
        request.id = d.id;
        setDraftId(d.id);
        setCheckingDraft(false);
      }
      for (const [code, files] of Object.entries(photos)) {
        for (const file of files) {
          const upload = request.uploads.get(file) ?? {};
          request.uploads.set(file, upload);
          if (!upload.fileId) {
            const up = await uploadFile(file, {
              transport, entity: 'qa_inspections', entityId: request.id,
              resumeFrom: upload.sessionId, onSession: (id) => { upload.sessionId = id; },
            });
            upload.fileId = up.id;
          }
          if (!upload.linked) {
            await qa.photo(request.id, { questionCode: code, fileId: upload.fileId });
            upload.linked = true;
          }
        }
      }
      if (submit) await qa.act('/inspections', request.id, 'submit', undefined, request.submitKey);
      navigateTo(`/qa/inspections?id=${request.id}`);
    } catch (e) {
      setError(Array.isArray(e?.errors)
        ? { form: e.message, fields: Object.fromEntries(e.errors.map(({ field, message }) => [field, message])) }
        : errorInfo(e));
      if (request.startedOnline && !request.id) setCheckingDraft(!e?.status || e.status >= 500);
    } finally {
      request.pending = false;
      setBusy(false);
    }
  };
  if (cmd) {
    const syncError = queued?.error ?? (online ? offline.lastError : null);
    return (
      <section aria-labelledby="pf-h" data-testid="qa-perform-sent">
        <PageHeader id="pf-h" title={t('perf.title')} />
        <p className="mdm-banner" role={syncError ? 'alert' : 'status'} data-testid="perf-queued">
          {queued ? (syncError?.message ?? (offline.syncing ? common('working') : t('perf.waiting'))) : t('perf.sent')}
        </p>
        <div className="actions-row">
          <Link className="btn" style={big} to="/qa/inspections">{t('ins.title')}</Link>
          {queued && <Link className="btn" style={big} to="/field/sync">{eng('syncStatus.syncStatus')}</Link>}
          <button type="button" className="btn" style={big} onClick={() => {
            attempt.current = null;
            setCmd(null);
            setAns({});
            setSubject('');
            setSigner('');
            setGps(null);
          }} data-testid="perf-another">{t('perf.another')}</button>
        </div>
      </section>
    );
  }
  const locked = busy || Boolean(draftId) || checkingDraft;
  return (
    <section aria-labelledby="pf-h" data-testid="qa-perform"><PageHeader id="pf-h" title={t('perf.title')} subtitle={online ? t('perf.online') : t('perf.offline')} />
      {oq.isError && <ErrorState error={oq.error} onRetry={oq.refetch} />}
      {oq.isSuccess && (!templates.length || !projects.length) && <p className="mdm-banner" role="status">{t(templates.length ? 'form.noProjects' : 'perf.noChecklists')}</p>}
      <form noValidate onChangeCapture={() => setError(null)} onSubmit={(e) => { e.preventDefault(); void send(true); }} aria-labelledby="pf-h" aria-busy={busy}>
        <ErrorSummary formError={error?.form ? error : null} errors={error?.fields} labelOf={(key) => labels[key] ?? key.replace(/^(answers|photos)\./, '')} />
        {draftId && !busy && <p className="mdm-banner"><Link to={`/qa/inspections?id=${draftId}`}>{t('perf.openDraft')}</Link></p>}
        <fieldset disabled={locked} style={{ minWidth: 0, border: 0, margin: 0, padding: 0 }}>
          <FormSection title={t('perf.details')} id="perf-details">
            <Field label={labels.templateId} name="templateId" error={error}>
              <select id={fieldId('templateId')} required value={tid} style={big} data-testid="perf-template" onChange={(e) => {
                setTid(e.target.value);
                setAns({});
                setPhotos({});
              }}>
                <option value="">—</option>{templates.map((x) => <option key={x.id} value={x.id}>{x.name} v{x.versionNo}</option>)}
              </select>
            </Field>
            <Field label={labels.projectId} name="projectId" error={error}>
              <select id={fieldId('projectId')} required value={projectId} style={big} data-testid="perf-project" onChange={(e) => {
                setProjectId(e.target.value);
                setSiteId('');
              }}>
                <option value="">—</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}
              </select>
            </Field>
            <Field label={labels.siteId} name="siteId" error={error}>
              <select id={fieldId('siteId')} disabled={!projectId} value={siteId} onChange={(e) => setSiteId(e.target.value)} style={big} data-testid="perf-site">
                <option value="">—</option>{sites.filter((s) => String(s.projectId) === projectId).map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}
              </select>
            </Field>
            <Field label={t('perf.subject')} name="subject" error={error}>
              <input id={fieldId('subject')} value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={300} style={big} data-testid="perf-subject" />
            </Field>
          </FormSection>
          <div className="actions-row">
            <button type="button" className="btn" style={big} onClick={locate} data-testid="perf-gps">{t('perf.gps')}</button>
            {gps && <span className="muted" data-testid="perf-gps-value">{gps.lat}, {gps.lng}</span>}
          </div>
        </fieldset>
        {tpl && qs.map((q) => {
          const v = ans[q.code]?.v; const tol = q.type === 'NUMERIC' ? inTol(q, v) : null;
          return (
            <div className="mdm-panel" key={q.code} data-testid="perf-question" data-field={fieldId(`answers.${q.code}`)}>
              <strong id={`perf-question-${q.code}`}>{q.code} {q.text}</strong>{q.critical && <span className="muted"> · {t('tpl.critical')}</span>}
              {q.type === 'YESNO' && <div className="actions-row" role="group" aria-labelledby={`perf-question-${q.code}`}>{['YES', 'NO', 'NA'].map((o) => <button key={o} type="button" className={v === o ? 'btn btn-primary' : 'btn'} style={big} disabled={locked} aria-pressed={v === o} onClick={() => set(q.code, { v: o })} data-testid={`perf-${q.code}-${o}`}>{t(o === 'YES' ? 'yes' : o === 'NO' ? 'no' : 'na')}</button>)}</div>}
              {q.type === 'NUMERIC' && <div><input type="number" inputMode="decimal" step="any" aria-labelledby={`perf-question-${q.code}`} disabled={locked} aria-invalid={Boolean(error?.fields?.[`answers.${q.code}`])} value={v ?? ''} onChange={(e) => set(q.code, { v: e.target.value })} style={big} data-testid={`perf-${q.code}`} /> <span className="muted">{q.target != null ? `${q.target} +${q.tolPlus ?? 0}/-${q.tolMinus ?? 0}` : `${q.min ?? ''}…${q.max ?? ''}`} {q.unit ?? ''}</span>{tol === false && <p className="field-error" role="status" data-testid={`perf-${q.code}-out`}>{t('perf.outOfTolerance')}</p>}</div>}
              {q.type === 'TEXT' && <textarea aria-labelledby={`perf-question-${q.code}`} disabled={locked} aria-invalid={Boolean(error?.fields?.[`answers.${q.code}`])} rows={2} value={v ?? ''} onChange={(e) => set(q.code, { v: e.target.value })} style={{ ...big, width: '100%' }} maxLength={2000} />}
              {(q.photoRequired || q.type === 'PHOTO') && <div className="actions-row" data-field={fieldId(`photos.${q.code}`)}>
                <button type="button" className="btn" style={big} disabled={busy} onClick={() => photoInput.current[q.code]?.click()}>
                  {t('perf.photo')}{q.photoRequired ? ` (${t('perf.required')})` : ''}
                </button>
                <input ref={(el) => { photoInput.current[q.code] = el; }} type="file" accept="image/*" capture="environment" hidden onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setPhotos((p) => ({ ...p, [q.code]: [...(p[q.code] ?? []), f] }));
                  e.target.value = '';
                }} data-testid={`perf-${q.code}-photo`} />
                <span className="muted" role="status" data-testid={`perf-${q.code}-photos`}>{(photos[q.code] ?? []).length}</span>
              </div>}
              {error?.fields?.[`answers.${q.code}`] && <p className="field-error">{error.fields[`answers.${q.code}`]}</p>}
              {error?.fields?.[`photos.${q.code}`] && <p className="field-error">{error.fields[`photos.${q.code}`]}</p>}
            </div>
          );
        })}
        {tpl && <div className="mdm-panel"><Field label={t('perf.signature')} name="signatures" error={error}><input id={fieldId('signatures')} disabled={locked} value={signer} onChange={(e) => setSigner(e.target.value)} maxLength={120} style={big} data-testid="perf-signer" /></Field>
          <div className="actions-row"><button type="button" className="btn" style={big} disabled={busy} onClick={() => send(false)} data-testid="perf-save">{t('perf.saveDraft')}</button><button type="submit" className="btn btn-primary" style={big} disabled={busy} data-testid="perf-send">{t('perf.send')}</button></div></div>}
        {busy && <p className="mdm-banner" role="status">{common('working')}</p>}
      </form>
    </section>
  );
}
