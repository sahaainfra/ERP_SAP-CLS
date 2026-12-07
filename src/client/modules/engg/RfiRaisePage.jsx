import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { Field, Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { RFI_PRIORITIES, DISCIPLINES, dayIST, eg, rf, uploadToRfi } from './api.js';
import { checkRfi } from './checks.js';
import { ProjectSelect } from './parts.jsx';
import { FormSummary, useAct, writeParam } from '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import './engg-cls.css';

// Raise RFI with photo markup (part 11.02, FR-01, mobile): big fields, a photo from the camera or the gallery with the problem circled on it with a finger, and the RFI sent to the design coordinator from the same screen.
// P343: the project in the address (the register's Raise opens it for its project); the RFI checked before anything is sent (the project, a subject of 3 to 200, a question of at least 10, a date) in a
// summary linked to the field, the values and the marked-up photo kept (Save and Send were greyed out without saying why); what the server refuses said in the same summary with its reference; saving,
// attaching the photo and sending said step by step, and a step that fails is taken up again from where it stopped (a second press no longer raises a second RFI); with no connection the page says so and
// nothing is sent; the fields and boxes 44 px from the tokens (inline sizes before). Numbering, routing and the ball in court stay the server's.
const mineOf = (t, f) => ({ form: t('cls.fixFirst'), fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, t(`check.${v}`)])) });
const FIELD = { projectId: 'raise-project', subject: 'raise-subject', question: 'raise-question', discipline: 'raise-discipline', priority: 'raise-priority', requiredBy: 'raise-requiredBy', locationId: 'raise-location', drawingId: 'raise-drawing', activityRef: 'raise-activity', specRef: 'raise-spec', proposedSolution: 'raise-proposed' };
function Markup({ onChange }) {
  const t = useT('engg');
  const canvas = useRef(null); const drawing = useRef(false); const history = useRef([]); const [has, setHas] = useState(false);
  const load = (file) => {
    if (!file) return;
    const img = new Image();
    img.onload = () => { const c = canvas.current; const scale = Math.min(1, 1280 / img.width); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale); const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height); history.current = [g.getImageData(0, 0, c.width, c.height)]; setHas(true); onChange(c); URL.revokeObjectURL(img.src); };
    img.src = URL.createObjectURL(file);
  };
  const pos = (e) => { const c = canvas.current; const b = c.getBoundingClientRect(); return { x: ((e.clientX - b.left) / b.width) * c.width, y: ((e.clientY - b.top) / b.height) * c.height }; };
  const down = (e) => { if (!has) return; drawing.current = true; const g = canvas.current.getContext('2d'); g.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--erp-color-status-error-fg').trim() || 'red'; g.lineWidth = Math.max(4, canvas.current.width / 160); g.lineCap = 'round'; g.lineJoin = 'round'; const p = pos(e); g.beginPath(); g.moveTo(p.x, p.y); canvas.current.setPointerCapture?.(e.pointerId); };
  const move = (e) => { if (!drawing.current) return; const g = canvas.current.getContext('2d'); const p = pos(e); g.lineTo(p.x, p.y); g.stroke(); };
  const up = () => { if (!drawing.current) return; drawing.current = false; const c = canvas.current; history.current.push(c.getContext('2d').getImageData(0, 0, c.width, c.height)); onChange(c); };
  const undo = () => { if (history.current.length < 2) return; history.current.pop(); const c = canvas.current; c.getContext('2d').putImageData(history.current[history.current.length - 1], 0, 0); onChange(c); };
  return (
    <fieldset className="mdm-panel" data-testid="rfi-markup"><legend>{t('raise.photo')}</legend>
      <div className="actions-row">
        <label className="btn">{t('raise.takePhoto')}<input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => load(e.target.files?.[0])} data-testid="raise-camera" /></label>
        <label className="btn">{t('raise.choosePhoto')}<input type="file" accept="image/*" className="sr-only" onChange={(e) => load(e.target.files?.[0])} data-testid="raise-photo" /></label>
        {has && <button type="button" className="btn" onClick={undo} data-testid="raise-undo">{t('raise.undo')}</button>}
      </div>
      {has && <p className="muted">{t('raise.markHint')}</p>}
      <canvas ref={canvas} hidden={!has} className="eg-canvas" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} data-testid="raise-canvas" aria-label={t('raise.photo')} />
    </fieldset>
  );
}
export default function RfiRaisePage() {
  const t = useT('engg');
  usePageTitle(t('raise.title'));
  const act = useAct('engg'); const { error, busy } = act;
  const [f, setF] = useState(() => ({ projectId: new URLSearchParams(window.location.search).get('projectId') ?? '', subject: '', question: '', discipline: 'STRUCTURAL', priority: 'MEDIUM', requiredBy: dayIST(7), locationId: '', drawingId: '', activityRef: '', activityCritical: false, holdActivity: false, specRef: '', proposedSolution: '', costImpactFlag: false, timeImpactFlag: false }));
  const [online, setOnline] = useState(navigator.onLine); const [step, setStep] = useState(null); const canvasRef = useRef(null);
  const made = useRef(null); // what went through already: { rfi, photo } so a retry takes up from the step that failed
  useEffect(() => { const on = () => setOnline(true); const off = () => setOnline(false); window.addEventListener('online', on); window.addEventListener('offline', off); return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); }; }, []);
  const set = (k, v) => { setF((x) => ({ ...x, [k]: v })); if (k === 'projectId') writeParam('projectId', v); };
  const st = useQuery({ queryKey: ['engg', 'structure', f.projectId], queryFn: () => eg.structure(f.projectId), enabled: Boolean(f.projectId), retry: false });
  const dr = useQuery({ queryKey: ['engg', 'pick', f.projectId], queryFn: () => eg.drawings(f.projectId), enabled: Boolean(f.projectId), retry: false });
  const label = { projectId: t('f.project'), subject: t('rfi.subject'), question: t('rfi.question'), discipline: t('col.discipline'), priority: t('rfi.priority'), requiredBy: t('rfi.requiredBy'), locationId: t('f.location'), drawingId: t('rfi.drawing'), activityRef: t('f.activity'), specRef: t('rfi.spec'), proposedSolution: t('rfi.proposed') };
  const go = async (send) => {
    if (!online) { act.setError({ form: t('raise.offline') }); return; }
    const bad = checkRfi(f); if (Object.keys(bad).length) { act.setError(mineOf(t, bad)); return; }
    const key = send ? 'send' : 'draft';
    const r = await act.run(key, async () => {
      if (!made.current) {
        setStep('save');
        const x = await rf.create({ projectId: Number(f.projectId), subject: f.subject.trim(), question: f.question.trim(), discipline: f.discipline, priority: f.priority, requiredBy: f.requiredBy, locationId: f.locationId ? Number(f.locationId) : null, drawingId: f.drawingId ? Number(f.drawingId) : null, activityRef: f.activityRef.trim() || null, activityCritical: f.activityCritical, holdActivity: f.holdActivity, specRef: f.specRef.trim() || null, proposedSolution: f.proposedSolution.trim() || null, costImpactFlag: f.costImpactFlag, timeImpactFlag: f.timeImpactFlag });
        made.current = { rfi: x, photo: false };
      }
      const m = made.current;
      if (canvasRef.current && !m.photo) { setStep('photo'); const blob = await new Promise((res) => canvasRef.current.toBlob(res, 'image/png')); if (blob) await uploadToRfi(m.rfi.id, blob, `${m.rfi.rfiNo}-markup.png`); m.photo = true; }
      if (send) { setStep('send'); await rf.act(m.rfi.id, 'submit'); }
      return m.rfi;
    }, null);
    setStep(null);
    if (r?.id) navigateTo(`/engg/rfi?id=${r.id}`, { force: true });
  };
  const items = Object.entries(error?.fields ?? {}).map(([k, m]) => [FIELD[k.split('.')[0]] ?? 'raise-subject', label[k.split('.')[0]] ?? k, m]);
  const sel = (k, text, opts, tk, id) => <Field label={text} name={k}><select id={id} value={f[k]} onChange={(e) => set(k, e.target.value)} data-testid={`raise-${k}`}>{opts.map((o) => <option key={o} value={o}>{t(`${tk}.${o}`)}</option>)}</select></Field>;
  const chk = (k, text) => <label className="eg-check"><input type="checkbox" checked={f[k]} onChange={(e) => set(k, e.target.checked)} data-testid={`raise-${k}`} /> {text}</label>;
  const word = (send) => (busy === (send ? 'send' : 'draft') ? t(`raise.step.${step ?? 'save'}`) : send ? t('raise.send') : t('raise.saveDraft'));
  return (
    <section aria-labelledby="raise-h" data-testid="rfi-raise" className="hr-cls bd-pages eg-raise" aria-busy={Boolean(busy)}>
      <PageHeader id="raise-h" title={t('raise.title')} />
      {st.isLoading && <Skeleton label={t('f.location')} rows={2} />}{st.isError && st.error?.status !== 403 && <ErrorState error={st.error} onRetry={st.refetch} />}{dr.isLoading && <Skeleton label={t('rfi.drawing')} rows={2} />}{dr.isError && dr.error?.status !== 403 && <ErrorState error={dr.error} onRetry={dr.refetch} />}
      <p className={online ? 'muted' : 'mdm-banner'} role="status" data-testid="raise-online">{online ? t('raise.online') : t('raise.offline')}</p>
      <form className="mdm-panel" onSubmit={(e) => { e.preventDefault(); go(true); }} data-testid="raise-form" noValidate>
        <FormSummary title={error?.form ?? ''} items={items} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="raise-error" />
        {made.current && <p className="mdm-banner" role="status" data-testid="raise-kept">{t('raise.kept', { no: made.current.rfi.rfiNo })}</p>}
        <div className="form-grid">
          <ProjectSelect value={f.projectId} onChange={(v) => set('projectId', v)} required testId="raise-project" id="raise-project" />
          <Field label={t('rfi.subject')} name="subject"><input id="raise-subject" value={f.subject} onChange={(e) => set('subject', e.target.value)} required maxLength={200} data-testid="raise-subject" /></Field>
          <Field label={t('rfi.question')} name="question"><textarea id="raise-question" value={f.question} onChange={(e) => set('question', e.target.value)} rows={4} maxLength={4000} required data-testid="raise-question" /></Field>
          {sel('discipline', t('col.discipline'), DISCIPLINES, 'disc', 'raise-discipline')}{sel('priority', t('rfi.priority'), RFI_PRIORITIES, 'prio', 'raise-priority')}
          <Field label={t('rfi.requiredBy')} name="requiredBy"><input id="raise-requiredBy" type="date" required value={f.requiredBy} onChange={(e) => set('requiredBy', e.target.value)} data-testid="raise-requiredBy" /></Field>
          <Field label={t('f.location')} name="locationId"><select id="raise-location" value={f.locationId} onChange={(e) => set('locationId', e.target.value)} data-testid="raise-location"><option value="">—</option>{(st.data?.locations ?? []).map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select></Field>
          <Field label={t('rfi.drawing')} name="drawingId"><select id="raise-drawing" value={f.drawingId} onChange={(e) => set('drawingId', e.target.value)} data-testid="raise-drawing"><option value="">—</option>{(dr.data ?? []).map((d) => <option key={d.id} value={d.id}>{d.drawingNo} · {d.title}</option>)}</select></Field>
          <Field label={t('f.activity')} name="activityRef"><input id="raise-activity" value={f.activityRef} onChange={(e) => set('activityRef', e.target.value)} maxLength={120} data-testid="raise-activity" /></Field>
          <Field label={t('rfi.spec')} name="specRef"><input id="raise-spec" value={f.specRef} onChange={(e) => set('specRef', e.target.value)} maxLength={200} data-testid="raise-spec" /></Field>
          <Field label={t('rfi.proposed')} name="proposedSolution"><textarea id="raise-proposed" value={f.proposedSolution} onChange={(e) => set('proposedSolution', e.target.value)} rows={2} maxLength={2000} data-testid="raise-proposed" /></Field>
        </div>
        <fieldset className="eg-checks"><legend className="sr-only">{t('raise.flags')}</legend>{chk('activityCritical', t('raise.critical'))}{chk('holdActivity', t('raise.hold'))}{chk('costImpactFlag', t('raise.costFlag'))}{chk('timeImpactFlag', t('raise.timeFlag'))}</fieldset>
        <Markup onChange={(c) => { canvasRef.current = c; }} />
        <div className="actions">
          <button type="button" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'draft'} onClick={() => go(false)} data-testid="raise-draft">{word(false)}</button>
          <button type="submit" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'send'} data-testid="raise-send">{word(true)}</button>
        </div>
      </form>
      <p className="no-print hr-links"><Link to={f.projectId ? `/engg/rfis?filter[projectId]=${f.projectId}` : '/engg/rfis'}>{t('nav.rfis')}</Link></p>
    </section>
  );
}
