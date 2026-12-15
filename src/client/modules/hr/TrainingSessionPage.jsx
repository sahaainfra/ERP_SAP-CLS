import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { statusOptions } from './HrTables.jsx';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { api } from '../../platform/api/index.js';
import { trn } from './api.js';
import { SESSION_TONE, SessionForm } from './TrainingCalendarPage.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './hr-pages.css';
import AsOf from './AsOf.jsx';
import { readAt } from './hrAddress.js';

// Training Session (HR, part 07.10, FR-01 and FR-05): one session with its nominations and attendance. Managers nominate the people of their team; on the day the trainer shows the QR code and people sign in with their phones (or the trainer marks
// them), enters the post-test scores and closes the session: those who passed a course that carries a certificate type are given that certificate. A draft is edited, sent, deleted; an open session is cancelled, with a reason.
// P234: the session is dated in India time with a way to read it again; withdrawing or cancelling asks its reason on the page (not a browser prompt) and keeps it when the server refuses; a delete
// and the completion (which issues the certificates) are asked first; every action shows it is working and only one runs at a time; a score outside 0 to 100 is refused before it is sent; the
// history is in India time; 44 px; the texts in en, hi and te.
/** A post-test score: blank, or a whole number from 0 to 100. */
export const scoreOk = (x) => x === undefined || x === '' || (Number.isInteger(Number(x)) && Number(x) >= 0 && Number(x) <= 100);
const ATT_TONE = { NOMINATED: 'IN_REVIEW', ATTENDED: 'COMPLETED', ABSENT: 'OVERDUE' };
export default function TrainingSessionPage() {
  const t = useT('trn');
  const columns = useMemo(() => [
    { key: 'name', label: t('ses.person') },
    { key: 'attendance', label: t('ses.attendance'), ...statusOptions(ATT_TONE, code => t(`att.${code}`)) },
    { key: 'method', label: t('ses.method'), value: row => row.method ? t(`method.${row.method}`) : '' },
    { key: 'score', label: t('ses.score'), type: 'number', sortable: false, filterable: false },
  ], [t]);
  const qc = useQueryClient();
  const id = Number(new URLSearchParams(window.location.search).get('id')) || null;
  const q = useQuery({ queryKey: ['trn', 'session', id], queryFn: () => trn.session(id), enabled: Boolean(id), retry: false });
  const [error, setError] = useState(null); const [note, setNote] = useState(null); const [editing, setEditing] = useState(false); const [qr, setQr] = useState(null);
  const [who, setWho] = useState({ kind: 'EMPLOYEE', id: '' }); const [scores, setScores] = useState({});
  const [busy, setBusy] = useState(false); const [mode, setMode] = useState(null); const [reason, setReason] = useState('');
  const s = q.data;
  usePageTitle(s ? `${s.docNo} ${s.course}` : t('ses.title'));
  if (!id) return <ErrorState error={new Error(t('ses.noId'))} />;
  if (q.error?.status === 403) return <NoPermission what={t('ses.title')} permission="hr.session.view" />;
  if (q.isPending) return <Skeleton label={t('ses.title')} rows={5} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const refresh = () => qc.invalidateQueries({ queryKey: ['trn'] });
  const run = async (fn, done) => { if (busy) return false; setBusy(true); setError(null); setNote(null); try { await fn(); if (done) setNote(done); refresh(); return true; } catch (e) { setError(errorInfo(e)); return false; } finally { setBusy(false); } };
  const open = (m) => { setMode(m); setReason(''); setError(null); setNote(null); };
  const sendReason = async () => {
    if (reason.trim().length < 5) { setError({ form: t('ses.reasonShort'), fields: { reason: t('ses.reasonShort') } }); return; }
    if (await run(() => trn.sessionAct(id, mode, { reason: reason.trim() }), t(mode === 'cancel' ? 'ses.cancelled' : 'ses.withdrawn'))) { setMode(null); setReason(''); }
  };
  const mark = (a, attendance) => {
    if (attendance === 'ATTENDED' && !scoreOk(scores[a.id])) { setNote(null); setError({ form: t('ses.scoreBad', { name: a.name }), fields: {} }); return; }
    run(() => trn.mark(id, [{ attendanceId: a.id, attendance, ...(attendance === 'ATTENDED' && scores[a.id] !== undefined && scores[a.id] !== '' ? { score: Number(scores[a.id]) } : {}) }]), t('ses.marked'));
  };
  return (
    <section aria-labelledby="ts-title" data-testid="training-session" data-status={s.status} className="hr-cls hr-workspace">
      <PageHeader id="ts-title" title={<>{s.course} <StatusBadge status={SESSION_TONE[s.status]} label={t(`status.${s.status}`)} /></>} />
      <AsOf query={q} t={t} testid="ts-asof" />
      <dl className="op-figures" data-testid="ts-facts">
        <div><dt><Truncate text={t('s.session')} lines={2} /></dt><dd>{s.docNo}</dd></div><div><dt><Truncate text={t('s.starts')} lines={2} /></dt><dd>{s.startAt.replace('T', ' ')}</dd></div><div><dt><Truncate text={t('s.ends')} lines={2} /></dt><dd>{s.endAt.replace('T', ' ')}</dd></div>
        <div><dt><Truncate text={t('s.venue')} lines={2} /></dt><dd>{s.venue ?? '—'}</dd></div><div><dt><Truncate text={t('s.trainer')} lines={2} /></dt><dd>{s.trainer ?? '—'}</dd></div><div><dt><Truncate text={t('s.seats')} lines={2} /></dt><dd data-testid="ts-seats">{s.seatsTaken}/{s.capacity}</dd></div>
        <div><dt><Truncate text={t('s.site')} lines={2} /></dt><dd>{s.site ?? s.project ?? '—'}</dd></div>{s.cost > 0 && <div><dt><Truncate text={t('s.fee')} lines={2} /></dt><dd>₹ {Number(s.cost).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</dd></div>}
      </dl>
      {error?.form && !mode && <p className="field-error" role="alert" data-testid="ts-error">{error.form}{error.fields ? ` ${Object.values(error.fields).join('; ')}` : ''}</p>}
      {note && <p className="mdm-banner" role="status" data-testid="ts-note">{note}</p>}
      <div className="actions-row no-print" data-testid="ts-actions">
        {s.can.edit && <button type="button" className="btn" disabled={busy} onClick={() => setEditing(true)} data-testid="ts-edit"><Truncate text={t('act.edit')} /></button>}
        {s.can.submit && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run(() => trn.sessionAct(id, 'submit', {}), t('ses.sent'))} data-testid="ts-submit"><Truncate text={t('act.send')} /></button>}
        {s.can.delete && <button type="button" className="btn" disabled={busy} onClick={() => { if (window.confirm(t('ses.deleteAsk', { no: s.docNo }))) run(async () => { await trn.removeSession(id); navigateTo('/training', { force: true }); }); }} data-testid="ts-delete"><Truncate text={t('act.delete')} /></button>}
        {s.can.withdraw && <button type="button" className="btn" disabled={busy} onClick={() => open('withdraw')} data-testid="ts-withdraw"><Truncate text={t('act.withdraw')} /></button>}
        {s.can.cancel && <button type="button" className="btn" disabled={busy} onClick={() => open('cancel')} data-testid="ts-cancel"><Truncate text={t('act.cancel')} /></button>}
        {s.can.complete && <button type="button" className="btn btn-primary" disabled={busy} aria-busy={busy} onClick={() => { if (window.confirm(t('ses.completeAsk', { no: s.docNo }))) run(async () => { const r = await trn.sessionAct(id, 'complete', {}); setNote(t('ses.completed', { n: r.certificatesIssued ?? 0 })); }); }} data-testid="ts-complete"><Truncate text={t('act.complete')} /></button>}
        {s.can.print && <a className="btn" href={`/api/v1/hr/sessions/${id}/print`} target="_blank" rel="noreferrer" data-testid="ts-print"><Truncate text={t('act.sheet')} /></a>}
        {s.can.qr && <button type="button" className="btn" disabled={busy} onClick={() => run(async () => setQr(await trn.qr(id)))} data-testid="ts-qr-show"><Truncate text={t('act.qr')} /></button>}
      </div>
      {mode && (
        <form className="mdm-panel" noValidate aria-label={t(mode === 'cancel' ? 'act.cancel' : 'act.withdraw')} onSubmit={(e) => { e.preventDefault(); sendReason(); }} data-testid="ts-reason-form">
          <p><strong>{t(mode === 'cancel' ? 'act.cancel' : 'act.withdraw')} · {s.docNo}</strong></p>
          {error?.form && <p className="field-error" role="alert" data-testid="ts-reason-error">{error.form}</p>}
          <Field label={t('ses.why')} name="reason" error={error}><textarea id="ts-f-reason" rows="2" required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="ts-reason" /></Field>
          <ActionBar><button type="button" className="btn" onClick={() => { setMode(null); setError(null); }}><Truncate text={t('act.close')} /></button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="ts-reason-go"><Truncate text={busy ? t('ses.working') : t(mode === 'cancel' ? 'act.cancel' : 'act.withdraw')} /></button></ActionBar>
        </form>
      )}
      {editing && <SessionForm existing={s} close={() => { setEditing(false); refresh(); }} />}
      {qr && (
        <div className="mdm-panel trn-qr" data-testid="ts-qr"><h2><Truncate text={t('ses.qrTitle')} lines={2} /></h2><div className="trn-qr-img" dangerouslySetInnerHTML={{ __html: qr.svg }} /><p className="small" data-testid="ts-qr-url">{qr.url}</p><p className="muted small">{t('ses.qrHint')}</p></div>
      )}
      <h2><Truncate text={t('ses.people')} lines={2} /></h2>
      {s.can.nominate && (
        <form className="mdm-panel mdm-fields no-print" onSubmit={(e) => { e.preventDefault(); if (!who.id) return; run(async () => { await trn.nominate(id, [{ personType: who.kind, personId: Number(who.id) }]); setWho({ ...who, id: '' }); }, t('ses.nominated')); }} data-testid="ts-nominate" aria-label={t('ses.nominate')}>
          <label>{t('ses.kind')} <select value={who.kind} onChange={(e) => setWho({ kind: e.target.value, id: '' })} data-testid="ts-kind"><option value="EMPLOYEE">{t('ses.employee')}</option><option value="WORKER">{t('ses.worker')}</option></select></label>
          <LookupField id={`ts-who-${who.kind}`} label={t('ses.person')} lookup={who.kind === 'EMPLOYEE' ? 'hr/employees' : 'hr/workers'} value={who.id} onChange={(x) => setWho({ ...who, id: x })} />
          <ActionBar><button type="submit" className="btn btn-primary" disabled={!who.id || busy} data-testid="ts-add"><Truncate text={t('ses.nominate')} /></button></ActionBar>
        </form>
      )}
      {s.attendance.length === 0 ? <div data-testid="ts-none"><EmptyState compact title={t('ses.noPeople')} /></div> : (
        <PlainTable title={t('ses.people')} rows={s.attendance} testId="ts-table" actions={t('ses.actions')} columns={columns}>
          {(a) => (
              <tr key={a.id} data-testid="ts-row" data-code={a.code} data-attendance={a.attendance}>
                <th scope="row" data-label={t('ses.person')}><Truncate text={a.name} /> <span className="muted small">{a.code}{a.personType === 'WORKER' ? ` · ${t('ses.worker')}` : ''}</span></th>
                <td data-label={t('ses.attendance')}><StatusBadge status={ATT_TONE[a.attendance]} label={t(`att.${a.attendance}`)} />{a.passed != null && ` · ${a.passed ? t('ses.passed') : t('ses.failed')}`}</td>
                <td data-label={t('ses.method')}>{a.method ? t(`method.${a.method}`) : '—'}</td>
                <td data-label={t('ses.score')}>{s.can.mark && a.attendance !== 'ABSENT' ? <input type="number" min="0" max="100" step="1" inputMode="numeric" aria-invalid={!scoreOk(scores[a.id]) || undefined} aria-label={`${t('ses.score')} ${a.name}`} defaultValue={a.score ?? ''} onChange={(e) => setScores({ ...scores, [a.id]: e.target.value })} data-testid="ts-score" /> : a.score ?? '—'}</td>
                <td data-label={t('ses.actions')}>
                  {s.can.mark && <>
                    <button type="button" className="btn btn-small" disabled={busy} onClick={() => mark(a, 'ATTENDED')} data-testid="ts-present"><Truncate text={t('ses.present')} /></button>{' '}
                    <button type="button" className="btn btn-small" disabled={busy} onClick={() => mark(a, 'ABSENT')} data-testid="ts-absent"><Truncate text={t('ses.absent')} /></button>{' '}
                  </>}
                  {s.status === 'APPROVED' && a.attendance === 'NOMINATED' && (s.can.nominate || s.can.mark) && <button type="button" className="btn btn-small" disabled={busy} aria-label={`${t('ses.remove')} ${a.name}`} onClick={() => { if (window.confirm(t('ses.removeAsk', { name: a.name }))) run(() => trn.unnominate(id, a.id)); }} data-testid="ts-remove">×</button>}
                </td>
              </tr>)}
        </PlainTable>
      )}
      <History id={id} />
      <p className="small hr-links"><Link to={`/training?month=${s.startAt.slice(0, 7)}`}><Truncate text={t('cal.title')} /></Link></p>
    </section>
  );
}

/** A moment of the history in India time (dd-Mon-yyyy HH:MM). */
const whenIST = (at) => { const ms = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(String(at)) ? at : `${String(at).replace(' ', 'T')}Z`); if (Number.isNaN(ms)) return String(at ?? ''); const r = readAt(ms); return `${r.at} ${r.time}`; };
function History({ id }) {
  const t = useT('trn');
  const h = useQuery({ queryKey: ['trn', 'history', id], queryFn: async () => (await api.get(`/hr/sessions/${id}/history`)).data, retry: false });
  if (h.isError && h.error?.status !== 403) return <ErrorState error={h.error} onRetry={h.refetch} />;
  if (h.isPending) return <Skeleton label={t('ses.history')} rows={2} />;
  if (!h.data) return null;
  const all = [...h.data.approvals.map((a) => ({ at: a.at, text: `${a.event} · ${a.actor}${a.comment ? `: ${a.comment}` : ''}` })), ...h.data.audit.map((a) => ({ at: a.at, text: `${a.action} · ${a.by}${a.reason ? `: ${a.reason}` : ''}` }))].sort((x, y) => String(x.at).localeCompare(String(y.at)));
  return <><h2><Truncate text={t('ses.history')} lines={2} /></h2><ul className="mdm-list" data-testid="ts-history">{all.map((x, i) => <li key={i}><span className="muted small">{whenIST(x.at)}</span> {x.text}</li>)}</ul></>;
}
