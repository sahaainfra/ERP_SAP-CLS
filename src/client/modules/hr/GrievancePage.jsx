import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { ext } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import AsOf from './AsOf.jsx';
import FormSummary from './FormSummary.jsx';
import ReasonPanel from './ReasonPanel.jsx';
import { whenIST } from './hrAddress.js';
import './hr-pages.css';

// Grievance (HR, part 07.13, FR-06): one grievance with its status, the officer, the date to resolve by (red when passed), the notes (the complainant sees those shared with them), the resolution; the officer assigns, writes notes, resolves or
// closes it as not a grievance; the complainant accepts the resolution or reopens it with a reason, or withdraws it while it is open.
// P260: each action asks for its own text on the page (the resolution, why it is not a grievance, why it is reopened or withdrawn) instead of one shared box; a note of fewer than 3 characters and an
// officer of fewer than 2 are said before anything is sent, with what was typed kept; accepting the resolution and sending a draft ask first; one action at a time, the button saying it is working;
// the notes and "Read on …" in India time; the register's link only to people who may open it.
const TONE = { DRAFT: 'DRAFT', SUBMITTED: 'IN_REVIEW', IN_REVIEW: 'IN_REVIEW', RESOLVED: 'APPROVED', CLOSED: 'COMPLETED', REJECTED: 'REJECTED', CANCELLED: 'CANCELLED' };
/** What is wrong with a note (at least 3 characters) or an officer (at least 2) before it is sent. Returns { field: code }. */
export function checkGrievanceInput({ note, officer } = {}) {
  const out = {};
  if (note !== undefined && note.trim().length < 3) out.note = 'note';
  if (officer !== undefined && officer.trim().length < 2) out.officer = 'officer';
  return out;
}
export default function GrievancePage() {
  const t = useT('sep');
  const qc = useQueryClient();
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const id = Number(new URLSearchParams(window.location.search).get('id')) || null;
  const q = useQuery({ queryKey: ['ext', 'grievance', id], queryFn: () => ext.grievance(id), enabled: Boolean(id), retry: false });
  const [txt, setTxt] = useState(''); const [shared, setShared] = useState(true); const [officer, setOfficer] = useState('');
  const [error, setError] = useState(null); const [note, setNote] = useState(null);
  const [asking, setAsking] = useState(null); const [askError, setAskError] = useState(null);
  const [busy, setBusy] = useState(null); const busyRef = useRef(false);
  const g = q.data;
  usePageTitle(g ? g.docNo : t('grv.title'));
  if (!id) return <ErrorState error={new Error(t('grv.noId'))} />;
  if (q.error?.status === 403) return <NoPermission what={t('grv.title')} permission="hr.grievance.view" />;
  if (q.isPending) return <Skeleton label={t('grv.title')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  /** One action at a time; its result said above. Resolves true when the server took it. */
  const run = async (key, fn, done, onError = setError) => {
    if (busyRef.current) return false;
    busyRef.current = true; setBusy(key); setNote(null);
    try { await fn(); setNote(done); qc.invalidateQueries({ queryKey: ['ext'] }); return true; } catch (e) { onError(errorInfo(e)); return false; } finally { busyRef.current = false; setBusy(null); }
  };
  const ASKS = {
    resolve: { title: t('grv.resolve'), label: t('grv.resolution'), go: t('grv.resolve'), send: (x) => ext.grvAct(id, 'resolve', { resolution: x }), done: t('grv.resolved') },
    reject: { title: t('grv.notGrievance'), label: t('act.reason'), go: t('grv.notGrievance'), send: (x) => ext.grvAct(id, 'reject', { reason: x }), done: t('grv.rejected') },
    reopen: { title: t('grv.reopen'), label: t('grv.reopenWhy'), go: t('grv.reopen'), send: (x) => ext.grvAct(id, 'respond', { accept: false, reason: x }), done: t('grv.reopened') },
    withdraw: { title: t('act.withdraw'), label: t('act.reason'), go: t('act.withdraw'), send: (x) => ext.grvAct(id, 'withdraw', { reason: x }), done: t('grv.withdrawn') },
  };
  const ask = (k) => { setAskError(null); setError(null); setAsking(k); };
  const addNote = async (e) => {
    e.preventDefault();
    const local = checkGrievanceInput({ note: txt });
    if (local.note) { setError({ form: t('grv.fixFirst'), fields: { note: t('grv.check.note') } }); return; }
    setError(null);
    if (await run('note', () => ext.grvAct(id, 'note', { text: txt.trim(), shared }), t('grv.noted'))) setTxt('');
  };
  const assign = async (e) => {
    e.preventDefault();
    const local = checkGrievanceInput({ officer });
    if (local.officer) { setError({ form: t('grv.fixFirst'), fields: { officer: t('grv.check.officer') } }); return; }
    setError(null);
    if (await run('assign', () => ext.grvAct(id, 'assign', { officer: officer.trim() }), t('grv.assigned'))) setOfficer('');
  };
  const confirmRun = (key, question, fn, done) => { if (busyRef.current || !window.confirm(question)) return; setError(null); run(key, fn, done); };
  const labels = { note: t('grv.text'), officer: t('grv.officerUser') };
  const IDS = { note: 'gv-text', officer: 'gv-officer' };
  const a = asking && ASKS[asking];
  const busyLabel = (k, label) => (busy === k ? t('act.working') : label);
  return (
    <section aria-labelledby="gv-title" data-testid="grievance" data-status={g.status} className="hr-cls hr-workspace">
      <PageHeader id="gv-title" title={<>{g.subject} <StatusBadge status={TONE[g.status]} label={t(`gst.${g.status}`)} /></>} subtitle={<>{g.docNo} · {t(`gcat.${g.category}`)} · {g.anonymous ? t('grv.anon') : g.complainant ?? ''} · {t('grv.raised', { date: g.raisedOn })} · <span className={g.overdue ? 'field-error' : ''} data-testid="gv-sla">{t('grv.by', { date: g.slaDue ?? '—' })}</span>{g.assignedTo ? ` · ${t('grv.officer')} ${g.assignedTo}` : ''}</>} />
      <AsOf query={q} t={t} testid="gv-asof" />
      <div className="hr-full" data-testid="gv-error-summary"><FormSummary title={error?.form ?? ''} items={Object.entries(error?.fields ?? {}).map(([k, m]) => [IDS[k] ?? IDS.note, labels[k] ?? k, m])} correlationId={error?.correlationId} correlationLabel={t('cls.correlationId')} testid="gv-summary" /></div>
      {error?.form && !error.fields && <p className="field-error" role="alert" data-testid="gv-error">{error.form}</p>}
      {note && <p className="mdm-banner" role="status" data-testid="gv-note">{note}</p>}
      <p data-testid="gv-description">{g.description}</p>
      {g.notes.length > 0 && <><h2><Truncate text={t('grv.notes')} lines={2} /></h2><ul className="mdm-list" data-testid="gv-notes">{g.notes.map((n, i) => <li key={i}><span className="muted small">{whenIST(n.at)} · {n.by}{n.shared ? '' : ` · ${t('grv.internal')}`}</span><br />{n.text}</li>)}</ul></>}
      {g.resolution && <><h2><Truncate text={t('grv.resolution')} lines={2} /></h2><p data-testid="gv-resolution">{g.resolution}</p></>}
      {g.can.note && (
        <form className="mdm-panel mdm-fields no-print" noValidate onSubmit={addNote} data-testid="gv-note-form" aria-label={t('grv.addNote')}>
          <Field label={labels.note} name="note" error={error}><textarea id={IDS.note} rows="3" value={txt} maxLength={2000} onChange={(e) => setTxt(e.target.value)} data-testid="gv-text" /></Field>
          <label className="check hr-wide"><input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} data-testid="gv-shared" /> {t('grv.share')}</label>
          <ActionBar><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'note'} data-testid="gv-note-add"><Truncate text={busyLabel('note', t('grv.addNote'))} /></button></ActionBar>
        </form>
      )}
      {a && <ReasonPanel title={`${a.title}: ${g.docNo}`} label={a.label} short={t('act.why')} go={a.go} working={t('act.working')} close={t('act.close')} busy={Boolean(busy)} error={askError?.form}
        onSend={(x) => run(asking, () => a.send(x), a.done, setAskError)} onClose={() => { setAsking(null); setAskError(null); }} testid="gv-reason" />}
      {(g.can.resolve || g.can.reject || g.can.accept || g.can.reopen || g.can.cancel || g.can.submit) && (
        <div className="actions no-print" data-testid="gv-actions">
          {g.can.submit && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'submit'} onClick={() => confirmRun('submit', t('grv.sendAsk', { no: g.docNo }), () => ext.grvAct(id, 'submit'), t('grv.sent'))} data-testid="gv-submit"><Truncate text={busyLabel('submit', t('act.send'))} /></button>}
          {g.can.resolve && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} onClick={() => ask('resolve')} data-testid="gv-resolve"><Truncate text={t('grv.resolve')} /></button>}
          {g.can.reject && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => ask('reject')} data-testid="gv-reject"><Truncate text={t('grv.notGrievance')} /></button>}
          {g.can.accept && <button type="button" className="btn btn-primary" disabled={Boolean(busy)} aria-busy={busy === 'accept'} onClick={() => confirmRun('accept', t('grv.acceptAsk', { no: g.docNo }), () => ext.grvAct(id, 'respond', { accept: true }), t('grv.closed'))} data-testid="gv-accept"><Truncate text={busyLabel('accept', t('grv.accept'))} /></button>}
          {g.can.reopen && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => ask('reopen')} data-testid="gv-reopen"><Truncate text={t('grv.reopen')} /></button>}
          {g.can.cancel && <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => ask('withdraw')} data-testid="gv-withdraw"><Truncate text={t('act.withdraw')} /></button>}
        </div>
      )}
      {g.can.assign && (
        <form className="mdm-panel mdm-fields no-print" noValidate onSubmit={assign} data-testid="gv-assign" aria-label={t('grv.assign')}>
          <Field label={labels.officer} name="officer" error={error} hint={t('grv.officerHint')}><input id={IDS.officer} value={officer} maxLength={60} autoComplete="off" onChange={(e) => setOfficer(e.target.value)} data-testid="gv-officer" /></Field>
          <ActionBar><button type="submit" className="btn" disabled={Boolean(busy)} aria-busy={busy === 'assign'} data-testid="gv-assign-go"><Truncate text={busyLabel('assign', t('grv.assign'))} /></button></ActionBar>
        </form>
      )}
      <p className="small hr-links no-print" data-testid="gv-links">
        {g.can.print && <a href={`/api/v1/hr/grievances/${id}/print`} target="_blank" rel="noreferrer"><Truncate text={t('act.print')} /></a>}
        {g.can.print && perms.includes('hr.grievance.view') && ' · '}
        {perms.includes('hr.grievance.view') && <Link to="/grievances"><Truncate text={t('grv.title')} /></Link>}
      </p>
    </section>
  );
}
