import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../platform/api/index.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { Bot, Mic } from 'lucide-react';
import Icon from '../../platform/design/Icon.jsx';
import { useStoredFlag } from '../../platform/shell/ShellParts.jsx';
import PhoneDialog from '../../platform/shell/PhoneDialog.jsx';
import { useShellWidth } from '../../platform/shell/useShellWidth.js';
import { useFormat, useLang, useT } from '../../platform/i18n/index.js';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { todayIst } from '../../platform/forms/dates.js';
import { FormErrors, Tabs, check, summary, useAiAct } from './aiParts.jsx';

// Part 28.02 (FR-01): the assistant panel — in the shell on every page (a dock that knows the page and its project) and as a full page.
// Every answer comes from the 28.01 gateway with its label, the query it ran and the records it cites; drafts become DRAFT records of their
// module only when the person saves them; thumbs keep the person's feedback. P737: each form is checked on submit with a summary (no
// silently disabled button), what the answers cover is said, a failed question can be asked again, and every action says what it did.

const post = async (path, body, idem = false) => (await api.post(path, body, idem ? { headers: { 'idempotency-key': globalThis.crypto.randomUUID() } } : undefined)).data;
const pageProject = () => { const v = Number(new URLSearchParams(window.location.search).get('projectId')); return Number.isSafeInteger(v) && v > 0 ? v : null; };

export function Answer({ a }) {
  const t = useT('aa');
  const [rated, setRated] = useState(null);
  const rate = useMutation({ mutationFn: (rating) => post('/ai/feedback', { logId: a.logId, rating }), onSuccess: (_d, rating) => setRated(rating) });
  const n = a.sources?.length ?? 0;
  return <div className="aa-answer" data-testid="aa-answer" aria-live="polite">
    <StatusBadge status="AT_RISK" label={a.label} size="sm" />{a.unsure && <> <StatusBadge status="DRAFT" label={t('unsure')} size="sm" /></>}
    <p className="aa-text">{a.text}</p>
    {a.meta?.query && <p className="muted small" data-testid="aa-query">{t('query')}: <code>{a.meta.query}</code></p>}
    <p className="muted small" data-testid="aa-provenance">{a.unsure ? t('prov.unsure') : t('prov.cited', { n })}{a.logId ? ` · ${t('prov.logged', { id: a.logId })}` : ''}</p>
    {a.sources?.length > 0 && <ul className="aa-sources" data-testid="aa-sources">{a.sources.map((s) => <li key={`${s.type}:${s.id}`}>{s.route ? <Link to={s.route}>{s.label}</Link> : s.label}</li>)}</ul>}
    <div className="actions-row aa-rate" role="group" aria-label={t('rate')}>
      <button type="button" className={`btn${rated === 1 ? ' btn-primary' : ''}`} aria-pressed={rated === 1} disabled={rate.isPending} onClick={() => rate.mutate(1)} data-testid="aa-up"><span aria-hidden="true">👍</span> {t('useful')}</button>
      <button type="button" className={`btn${rated === -1 ? ' btn-primary' : ''}`} aria-pressed={rated === -1} disabled={rate.isPending} onClick={() => rate.mutate(-1)} data-testid="aa-down"><span aria-hidden="true">👎</span> {t('notUseful')}</button>
    </div>
    {rated != null && <p role="status" className="muted small" data-testid="aa-rated">{t('rated')}</p>}
    {rate.error && <p role="alert" className="field-error" data-testid="aa-rate-error">{t('rateFailed', { why: rate.error.message })}</p>}
  </div>;
}

// Dictation only fills the field. Keep speech on-device and let the user review before sending.
function Dictate({ onText }) {
  const lang = useLang();
  const t = useT('aa');
  const speech = useRef(null);
  const [listening, setListening] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => () => speech.current?.abort(), []);
  const toggle = () => {
    if (listening) { speech.current?.stop(); return; }
    const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!Recognition || !('processLocally' in Recognition.prototype)) { setFailed(true); return; }
    const recognition = new Recognition();
    speech.current = recognition;
    recognition.processLocally = true;
    recognition.lang = lang + '-IN';
    recognition.onresult = (e) => onText(e.results[0][0].transcript.slice(0, 500));
    recognition.onerror = () => setFailed(true);
    recognition.onend = () => setListening(false);
    setFailed(false);
    try { recognition.start(); setListening(true); } catch { setFailed(true); }
  };
  return <>
    <button type="button" className="btn" aria-pressed={listening} title={t('dictate')} aria-label={t('dictate')} onClick={toggle}><Mic aria-hidden="true" size={20} /></button>
    {failed && <small role="status">{t('noVoice')}</small>}
  </>;
}

function Ask({ me }) {
  const t = useT('aa'); const tf = useT('fin');
  const [q, setQ] = useState('');
  const [history, setHistory] = useState([]);
  const act = useAiAct([]);
  const ask = async (question) => {
    const a = await act.go(() => post('/ai/assistant/ask', { question, ...(pageProject() ? { projectId: pageProject() } : {}), route: window.location.pathname }));
    if (a) { setHistory((h) => [{ question, a }, ...h].slice(0, 10)); setQ(''); }
  };
  if (!me.ask) return <EmptyState compact title={t('notEnabled')} message={t('notEnabledBody')} />;
  const bad = act.error?.fields?.['aa-q'];
  const submit = (e) => { e.preventDefault(); const v = q.trim(); if (!check(act.setError, { 'aa-q': v.length < 3 ? t('v.question') : null }, summary(tf))) return; ask(v); };
  // a question the server could not answer (or a lost connection) stays in the box and can be asked again
  return <>
    <form className="aa-ask" noValidate onSubmit={submit} aria-busy={act.busy}>
      <FormErrors error={act.error} labels={{ 'aa-q': t('question') }} testid="aa-errors"
        action={act.error && !act.error.fields && q.trim().length >= 3 ? <button type="button" className="btn" onClick={() => ask(q.trim())} data-testid="aa-retry">{t('askAgain')}</button> : null} />
      {!history.length && <div className="aa-prompts">
        {['prompt.status', 'prompt.stock'].map((key) => <button type="button" className="btn" key={key} onClick={() => { setQ(t(key)); document.getElementById('aa-q')?.focus(); }}>{t(key)}</button>)}
      </div>}
      <Field name="aa-q" label={t('question')} hint={t('questionHint')} error={act.error}><input id="aa-q" name="aa-q" value={q} onChange={(e) => setQ(e.target.value)} maxLength={500} enterKeyHint="send" autoComplete="off" aria-invalid={Boolean(bad)} /></Field>
      <div className="aa-send">
        <Dictate onText={setQ} />
        <button type="submit" className="btn btn-primary" disabled={act.busy} data-testid="aa-ask"><Icon name="erp.action.submit" size={20} />{act.busy ? t('asking') : t('ask')}</button>
      </div>
    </form>
    {act.busy && <p role="status" className="muted small" data-testid="aa-asking">{t('askingNote')}</p>}
    {history.length > 0 && <p className="muted small" data-testid="aa-count">{t('answers', { n: history.length })}</p>}
    {history.map((h, i) => <div key={i} className="aa-turn"><p className="aa-q"><strong>{h.question}</strong></p><Answer a={h.a} /></div>)}
  </>;
}

function Copilots({ me }) {
  const t = useT('aa'); const tf = useT('fin');
  const [kind, setKind] = useState(me.copilots[0] ?? '');
  const [vendor, setVendor] = useState('');
  const [out, setOut] = useState(null);
  const act = useAiAct([]);
  if (!me.copilots.length) return <EmptyState compact title={t('noCopilot')} message={t('noCopilotBody')} />;
  const needsProject = kind !== 'procurement' && !pageProject();
  const bad = act.error?.fields ?? {};
  const submit = async (e) => {
    e.preventDefault();
    if (!check(act.setError, { 'aa-vendor': kind === 'procurement' && vendor.trim().length < 2 ? t('v.vendor') : null, 'aa-copilot': needsProject ? t('openProject') : null }, summary(tf))) return;
    const r = await act.go(() => post(`/ai/copilots/${kind}`, kind === 'procurement' ? { vendor: vendor.trim() } : { projectId: pageProject() }));
    if (r) setOut(r);
  };
  return <form noValidate onSubmit={submit} aria-busy={act.busy}>
    <FormErrors error={act.error} labels={{ 'aa-vendor': t('vendor'), 'aa-copilot': t('copilot') }} testid="aa-copilot-errors" />
    <Field name="aa-copilot" label={t('copilot')} error={act.error}><select id="aa-copilot" name="aa-copilot" value={kind} onChange={(e) => { setKind(e.target.value); setOut(null); act.setError(null); }}>{me.copilots.map((k) => <option key={k} value={k}>{t(`c.${k}`)}</option>)}</select></Field>
    {kind === 'procurement' && <Field name="aa-vendor" label={`${t('vendor')} *`} error={act.error}><input id="aa-vendor" name="aa-vendor" value={vendor} onChange={(e) => setVendor(e.target.value)} aria-invalid={Boolean(bad['aa-vendor'])} /></Field>}
    <p className="muted small" data-testid="aa-copilot-scope">{kind === 'procurement' ? t('scope.vendor') : needsProject ? t('openProject') : t('scope.project', { id: pageProject() })}</p>
    <button type="submit" className="btn btn-primary" disabled={act.busy} data-testid="aa-copilot-run">{act.busy ? t('asking') : t('run')}</button>
    {out && <Answer a={out} />}
  </form>;
}

function Drafts({ me }) {
  const t = useT('aa'); const tf = useT('fin');
  const cache = useQueryClient();
  const act = useAiAct([]);
  const [notice, setNotice] = useState(null);
  const [at, setAt] = useState(null); // the form an error belongs to: the brief (make), the save (keep) or the discard (drop)
  const [saved, setSaved] = useState(null);
  const [form, setForm] = useState({ kind: 'RFI', brief: '' });
  const [save, setSave] = useState({ subject: '', discipline: 'STRUCTURAL', requiredBy: '', party: '', letterDate: todayIst() });
  const list = useQuery({ queryKey: ['ai', 'drafts'], queryFn: async () => (await api.get('/ai/drafts')).data, retry: false, enabled: me.draft });
  if (!me.draft) return <EmptyState compact title={t('notEnabled')} message={t('notEnabledBody')} />;
  const latest = list.data?.find((d) => d.status === 'PROPOSED');
  const err = (where) => (at === where ? act.error : null);
  const bad = (where, k) => err(where)?.fields?.[k];
  const run = async (where, fn, done) => {
    setAt(where); setNotice(null);
    const r = await act.go(fn);
    if (r) { await cache.invalidateQueries({ queryKey: ['ai', 'drafts'] }); if (done) setNotice(done(r)); }
    return r;
  };
  const make = (e) => {
    e.preventDefault(); setAt('make'); setSaved(null);
    if (!check(act.setError, { 'aa-brief': form.brief.trim().length < 10 ? t('v.brief') : null }, summary(tf))) return;
    run('make', () => post('/ai/drafts', { ...form, brief: form.brief.trim(), ...(pageProject() ? { projectId: pageProject() } : {}) }), () => t('n.drafted'));
  };
  const keep = async (e) => {
    e.preventDefault(); setAt('keep');
    const rfi = latest.kind === 'RFI';
    if (!check(act.setError, { 'aa-subject': save.subject.trim().length < 3 ? t('v.subject') : null, 'aa-required': rfi && !save.requiredBy ? t('v.requiredBy') : null, 'aa-party': !rfi && save.party.trim().length < 2 ? t('v.party') : null }, summary(tf))) return;
    const r = await run('keep', () => post(`/ai/drafts/${latest.id}/save`, rfi ? { subject: save.subject.trim(), discipline: save.discipline, requiredBy: save.requiredBy } : { subject: save.subject.trim(), party: save.party.trim(), letterDate: save.letterDate }, true));
    if (r) setSaved(r);
  };
  const drop = (d) => run('drop', () => post(`/ai/drafts/${d.id}/discard`, {}), () => t('n.discarded', { title: d.title }));
  const labels = { 'aa-brief': t('brief'), 'aa-subject': t('subject'), 'aa-required': t('requiredBy'), 'aa-party': t('party') };
  return <>
    <form noValidate onSubmit={make} aria-busy={act.busy && at === 'make'} data-testid="aa-draft-form">
      <FormErrors error={err('make')} labels={labels} testid="aa-draft-errors" />
      <Field name="aa-kind" label={t('draftKind')}><select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>{me.kinds.map((k) => <option key={k} value={k}>{t(`k.${k}`)}</option>)}</select></Field>
      <Field name="aa-brief" label={t('brief')} hint={t('briefHint')} error={err('make')}><textarea id="aa-brief" name="aa-brief" maxLength={1500} value={form.brief} onChange={(e) => setForm({ ...form, brief: e.target.value })} aria-invalid={Boolean(bad('make', 'aa-brief'))} /></Field>
      <p className="muted small" data-testid="aa-draft-scope">{pageProject() ? t('scope.draftProject', { id: pageProject() }) : t('scope.draft')}</p>
      <button type="submit" className="btn btn-primary" disabled={act.busy} data-testid="aa-draft">{act.busy && at === 'make' ? t('writing') : t('makeDraft')}</button>
    </form>
    {notice && <p role="status" className="muted small" data-testid="aa-draft-notice">{notice}</p>}
    {latest && <div className="aa-answer" data-testid="aa-draft-result">
      <StatusBadge status="AT_RISK" label={t('assistant.aiGeneratedVerify')} size="sm" /> <strong>{latest.title}</strong>
      <pre className="ai-pre">{latest.body}</pre>
      {latest.canSave ? <form noValidate onSubmit={keep} aria-busy={act.busy && at === 'keep'}>
        <p className="muted small">{t('confirmNote')}</p>
        <FormErrors error={err('keep') ?? err('drop')} labels={labels} testid="aa-save-errors" />
        <Field name="aa-subject" label={`${t('subject')} *`} error={err('keep')}><input id="aa-subject" name="aa-subject" value={save.subject} onChange={(e) => setSave({ ...save, subject: e.target.value })} aria-invalid={Boolean(bad('keep', 'aa-subject'))} /></Field>
        {latest.kind === 'RFI' ? <>
          <Field name="aa-discipline" label={t('discipline')}><select value={save.discipline} onChange={(e) => setSave({ ...save, discipline: e.target.value })}>{['STRUCTURAL', 'ARCHITECTURAL', 'MEP', 'CIVIL', 'LANDSCAPE'].map((d) => <option key={d} value={d}>{d}</option>)}</select></Field>
          <Field name="aa-required" label={`${t('requiredBy')} *`} error={err('keep')}><input id="aa-required" name="aa-required" type="date" value={save.requiredBy} onChange={(e) => setSave({ ...save, requiredBy: e.target.value })} aria-invalid={Boolean(bad('keep', 'aa-required'))} /></Field>
        </> : <>
          <Field name="aa-party" label={`${t('party')} *`} error={err('keep')}><input id="aa-party" name="aa-party" value={save.party} onChange={(e) => setSave({ ...save, party: e.target.value })} aria-invalid={Boolean(bad('keep', 'aa-party'))} /></Field>
          <Field name="aa-date" label={t('letterDate')}><input type="date" value={save.letterDate} onChange={(e) => setSave({ ...save, letterDate: e.target.value })} /></Field>
        </>}
        <div className="actions-row"><button type="submit" className="btn btn-primary" disabled={act.busy} data-testid="aa-save-draft">{act.busy && at === 'keep' ? t('saving') : t('saveDraft')}</button><button type="button" className="btn" disabled={act.busy} onClick={() => drop(latest)} data-testid="aa-discard">{t('discard')}</button></div>
      </form> : <><FormErrors error={err('drop')} testid="aa-save-errors" /><div className="actions-row"><p className="muted small">{t('copyOnly')}</p><button type="button" className="btn" disabled={act.busy} onClick={() => drop(latest)} data-testid="aa-discard">{t('discard')}</button></div></>}
    </div>}
    {saved && <p role="status" data-testid="aa-saved">{t('saved', { ref: saved.ref })} <Link to={saved.route}>{t('open')}</Link></p>}
    {(list.data ?? []).filter((d) => d.status !== 'PROPOSED').length > 0 && <details><summary>{t('earlier')}</summary><ul className="wd-todo">{list.data.filter((d) => d.status !== 'PROPOSED').map((d) => <li key={d.id}>{d.title} · {t(`st.${d.status}`)}{d.target ? <> · <Link to={d.target.route}>{d.target.ref}</Link></> : null}</li>)}</ul></details>}
  </>;
}

/** What the panel covers: the person's own data, the project of the page (or every project they may see), what is live for them, and when. */
function Scope({ me, at }) {
  const t = useT('aa'); const { dateTime } = useFormat();
  const live = [me.ask && t('tab.ask'), me.draft && t('tab.drafts'), me.copilots.length > 0 && t('copilotsN', { n: me.copilots.length })].filter(Boolean);
  return <p className="muted small" data-testid="aa-scope">{pageProject() ? t('scope.page', { id: pageProject() }) : t('scope.all')} · {live.length ? t('scope.live', { what: live.join(', ') }) : t('scope.none')} · {t('scope.asOf', { at: dateTime(new Date(at).toISOString()) })}</p>;
}

export function AssistantPanel({ prefix = 'aat' }) {
  const t = useT('aa');
  const me = useQuery({ queryKey: ['ai', 'assistant-me'], queryFn: async () => (await api.get('/ai/assistant/me')).data, retry: false });
  const [tab, setTab] = useState('ask');
  if (me.isPending) return <Skeleton label={t('title')} rows={3} />;
  if (me.error) return <ErrorState error={me.error} onRetry={me.refetch} />;
  if (me.data.killSwitch) return <EmptyState compact title={t('stopped')} message={t('stoppedBody')} />;
  return <div className="aa-panel" data-testid="aa-panel">
    <Scope me={me.data} at={me.dataUpdatedAt} />
    <div data-testid="aa-tabs"><Tabs prefix={prefix} label={t('title')} tabs={['ask', 'copilots', 'drafts'].map((k) => [k, t(`tab.${k}`)])} value={tab} onChange={setTab} /></div>
    <div id={`${prefix}-panel`} role="tabpanel" aria-labelledby={`${prefix}-tab-${tab}`}>
      {tab === 'ask' && <Ask me={me.data} />}
      {tab === 'copilots' && <Copilots me={me.data} />}
      {tab === 'drafts' && <Drafts me={me.data} />}
    </div>
    <p className="muted small">{t('footer')}</p>
  </div>;
}

/** The dock in the shell: a button on every page that opens the panel beside the page (a sheet on a phone). */
export default function AiDock() {
  const t = useT('aa');
  const phone = !useShellWidth(600);
  const wide = useShellWidth(1440);
  const startY = useRef(null);
  const [pinned, setPinned] = useStoredFlag('erp.shell.assistant', true);
  const [drawer, setDrawer] = useState(false);
  const open = wide ? pinned : drawer;
  const setOpen = wide ? setPinned : setDrawer;
  const trigger = useRef(null);
  const ref = useRef(null);
  useEffect(() => { if (wide) setDrawer(false); }, [wide]);
  useEffect(() => { if (!wide && drawer) ref.current?.focus(); }, [wide, drawer]);
  const close = () => { setOpen(false); if (!phone) trigger.current?.focus(); };
  const me = useQuery({ queryKey: ['ai', 'assistant-me'], queryFn: async () => (await api.get('/ai/assistant/me')).data, retry: false, staleTime: 60_000 });
  const m = me.data;
  if (!m || (!m.ask && !m.draft && !m.copilots?.length)) return null;
  if (window.location.pathname === '/ai/assistant') return null;
  const panel = <>
    <div className="aa-dock-head">
      {phone && <div className="aa-handle" aria-hidden="true"
        onPointerDown={(e) => { startY.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerCancel={() => { startY.current = null; }}
        onPointerUp={(e) => {
          if (startY.current !== null && e.clientY - startY.current > e.currentTarget.offsetHeight * 2) close();
          startY.current = null;
        }} />}
      <span className="sh-tile"><Bot size={20} aria-hidden="true" /></span>
      <strong>{t('title')}</strong>
      <button type="button" className="btn" onClick={close} aria-label={t('close')}><Icon name="erp.action.reject" size={20} /></button>
    </div>
    <AssistantPanel prefix="aad" />
  </>;
  return <>
    <button type="button" ref={trigger} className="sh-icon aa-fab" title={t('fab')} aria-label={t('fab')} onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={open ? 'aa-dock' : undefined} data-testid="aa-fab"><Bot size={phone ? 24 : 20} aria-hidden="true" /></button>
    {open && (phone ? (
      <PhoneDialog open returnFocus={trigger} onClose={close} label={t('title')} className="aa-sheet">
        <div id="aa-dock" className="aa-dock">{panel}</div>
      </PhoneDialog>
    ) : (
      <aside id="aa-dock" className="aa-dock" role={wide ? 'complementary' : 'dialog'} aria-label={t('title')} tabIndex={-1} ref={ref}
        onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.stopPropagation(); close(); } }}>
        {panel}
      </aside>
    ))}
  </>;
}

export function AssistantPage() {
  const t = useT('aa');
  usePageTitle(t('title'));
  return <section aria-labelledby="aa-h" className="fin-page fin-masters ai-aa" data-testid="ai-assistant-page"><PageHeader id="aa-h" title={t('title')} subtitle={t('subtitle')} /><AssistantPanel /></section>;
}
