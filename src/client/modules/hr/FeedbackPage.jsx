import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { dayIST, perf } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import AsOf from './AsOf.jsx';
import FormSummary from './FormSummary.jsx';
import { whenIST, writeParam } from './hrAddress.js';
import './hr-pages.css';

// Feedback & One-to-One (HR, part 07.11, FR-04): what colleagues and the manager wrote about the person (recognition, feedback, one-to-one notes they share), and what the person wrote. Anybody can recognise anybody; feedback and one-to-one notes
// go from a manager to the people who report to them, and a note can be kept private to the manager (HR can read it). The person gets a notification of what is shared.
// P245: the kind of note (`kind=`) and the person whose notes are read (`about=`) are in the address; what is wrong is said in a summary before anything is sent (each line moves to its field), with
// the server's refusals (feedback only to one's own team), and what was typed stays; Send says it is working and cannot be pressed twice; each note dated in India time; "Read on …" with Refresh.
const KINDS = ['RECOGNITION', 'FEEDBACK', 'ONE_TO_ONE'];
const IDS = { employeeId: 'fb-person', kind: 'fb-f-kind', body: 'fb-f-body', meetingDate: 'fb-f-date' };
/** What is wrong with a note before it is sent: a person, at least 3 characters, and for a one-to-one the day of the meeting. Returns { field: code }. */
export function checkFeedback(v) {
  const out = {};
  if (!v.employeeId) out.employeeId = 'person';
  if ((v.body ?? '').trim().length < 3) out.body = 'body';
  if (v.kind === 'ONE_TO_ONE' && !/^\d{4}-\d{2}-\d{2}$/.test(v.meetingDate ?? '')) out.meetingDate = 'date';
  return out;
}
/** The kind of note the address asks for, or a recognition. */
export const feedbackKindOf = (search) => { const k = new URLSearchParams(search).get('kind'); return KINDS.includes(k) ? k : 'RECOGNITION'; };
const aboutOf = (search) => { const n = Number(new URLSearchParams(search).get('about')); return Number.isInteger(n) && n > 0 ? String(n) : ''; };
export default function FeedbackPage() {
  const t = useT('prf');
  usePageTitle(t('fb.title'));
  const qc = useQueryClient();
  const [who, setWho0] = useState(() => aboutOf(window.location.search));
  const setWho = (x) => { setWho0(x ? String(x) : ''); writeParam('about', x ? String(x) : ''); };
  const q = useQuery({ queryKey: ['perf', 'feedback', who], queryFn: () => perf.feedback(who || undefined), retry: false });
  const [v, setV] = useState(() => ({ employeeId: '', kind: feedbackKindOf(window.location.search), body: '', shared: true, meetingDate: dayIST(0) }));
  const [error, setError] = useState(null); const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false); const busyRef = useRef(false);
  if (q.error?.status === 403) return <NoPermission what={t('fb.title')} permission="hr.perf.own" />;
  const labels = { employeeId: t('team.person'), kind: t('fb.kindLabel'), body: t('fb.body'), meetingDate: t('fb.meeting') };
  const setKind = (k) => { setV({ ...v, kind: k }); writeParam('kind', k, 'RECOGNITION'); };
  const send = async (e) => {
    e.preventDefault();
    if (busyRef.current) return;
    setNote(null);
    const local = checkFeedback(v);
    if (Object.keys(local).length) { setError({ form: t('fb.fixFirst'), fields: Object.fromEntries(Object.entries(local).map(([k, m]) => [k, t(`fb.check.${m}`)])) }); return; }
    busyRef.current = true; setBusy(true); setError(null);
    try { await perf.give({ employeeId: Number(v.employeeId), kind: v.kind, body: v.body.trim(), shared: v.shared, meetingDate: v.kind === 'ONE_TO_ONE' ? v.meetingDate : null }); setNote(t('fb.sent')); setV({ ...v, body: '' }); qc.invalidateQueries({ queryKey: ['perf'] }); } catch (x) { setError(errorInfo(x)); } finally { busyRef.current = false; setBusy(false); }
  };
  return (
    <section aria-labelledby="fb-title" data-testid="feedback" className="hr-cls hr-workspace">
      <PageHeader id="fb-title" title={t('fb.title')} />
      <form className="mdm-panel mdm-fields" noValidate onSubmit={send} data-testid="fb-form" aria-label={t('fb.give')}>
        <h3><Truncate text={t('fb.give')} lines={2} /></h3>
        <div className="hr-full" data-testid="fb-error-summary"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? IDS.body, labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="fb-summary" /></div>
        <LookupField id={IDS.employeeId} label={labels.employeeId} lookup="hr/employees" value={v.employeeId} onChange={(x) => setV({ ...v, employeeId: x })} error={error?.fields?.employeeId} required />
        <Field label={labels.kind} name="kind" error={error}><select id={IDS.kind} value={v.kind} onChange={(e) => setKind(e.target.value)} data-testid="fb-kind">{KINDS.map((k) => <option key={k} value={k}>{t(`fb.kind.${k}`)}</option>)}</select></Field>
        {v.kind === 'ONE_TO_ONE' && <Field label={labels.meetingDate} name="meetingDate" error={error}><input id={IDS.meetingDate} type="date" value={v.meetingDate} onChange={(e) => setV({ ...v, meetingDate: e.target.value })} required data-testid="fb-date" /></Field>}
        <Field label={labels.body} name="body" error={error} hint={v.kind === 'RECOGNITION' ? t('fb.anyone') : t('fb.teamOnly')}><textarea id={IDS.body} rows="3" value={v.body} maxLength={1000} onChange={(e) => setV({ ...v, body: e.target.value })} required data-testid="fb-body" /></Field>
        {v.kind !== 'RECOGNITION' && <label className="check"><input type="checkbox" checked={v.shared} onChange={(e) => setV({ ...v, shared: e.target.checked })} data-testid="fb-shared" /> {t('fb.shared')}</label>}
        <ActionBar><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="fb-send"><Truncate text={busy ? t('goal.working') : t('act.send')} /></button></ActionBar>
      </form>
      {note && <p className="mdm-banner" role="status" data-testid="fb-note">{note}</p>}
      <div className="mdm-fields no-print"><LookupField id="fb-about" label={t('fb.about')} lookup="hr/employees" value={who} onChange={setWho} hint={t('goal.forHint')} /></div>
      <h2><Truncate text={t('fb.list')} lines={2} /></h2>
      <AsOf query={q} t={t} testid="fb-asof" />
      {q.isPending ? <Skeleton label={t('fb.list')} rows={3} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : q.data.length === 0 ? <EmptyState title={t('fb.none')} message={t('fb.noneHint')} /> : (
        <ul className="mdm-list" data-testid="fb-list">{q.data.map((f) => (
          <li key={f.id} data-testid="fb-row" data-kind={f.kind}><span className="muted small">{t(`fb.kind.${f.kind}`)} · {f.direction === 'RECEIVED' ? t('fb.from', { name: f.author }) : t('fb.to', { name: f.person })} · {whenIST(f.at)}{f.meetingDate ? ` · ${t('fb.meeting')} ${f.meetingDate}` : ''}{f.shared ? '' : ` · ${t('fb.private')}`}</span><br />{f.body}</li>))}</ul>
      )}
      <p className="small hr-links"><Link to="/performance"><Truncate text={t('my.title')} /></Link></p>
    </section>
  );
}
