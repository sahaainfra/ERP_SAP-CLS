import Truncate from '../../platform/design/Truncate.jsx';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { regs } from './api.js';
import RequestForm from './RequestForm.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT, translate } from '../../platform/i18n/index.js';
import { focusField, readAt, writeParam } from './hrAddress.js';
import './hr-pages.css';

// Attendance Approvals (HR, part 07.06, FR-03 to FR-05): the regularisations, overtime requests and manual entries waiting for the person, in one worklist. Tick several and approve them together, or reject or return them with a reason; each is decided
// on its own, so one that cannot be decided does not stop the others. A person never decides what they raised. HR also enters attendance by hand here (a second person approves it).
// P212: the kind shown is in the address (`kind=`), so a reload, a shared link or Back opens the same worklist; "Waiting: n of m · read on …" says what is shown against what the server sent; a return or
// rejection without a reason of 5 characters says so at the note and moves there; a decision asks first and cannot be pressed twice; the ticks are kept for the rows still shown; 44 px targets; the texts in en, hi and te.
const KINDS = ['', 'regularisation', 'overtime', 'manual'];
/** The kind of request shown, from the address: every kind when absent or unknown. */
export const approvalKindOf = (search) => { const k = new URLSearchParams(search).get('kind') ?? ''; return KINDS.includes(k) ? k : ''; };
export default function AttendanceApprovalsPage() {
  const t = useT('hr');
  usePageTitle(t('attendanceApprovals.attendanceApprovals'));
  const qc = useQueryClient();
  const session = useSession();
  const [kind, setKind0] = useState(() => approvalKindOf(window.location.search));
  useEffect(() => { const back = () => setKind0(approvalKindOf(window.location.search)); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const [picked, setPicked] = useState([]);
  const [comment, setComment] = useState('');
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);
  const [manual, setManual] = useState(false);
  const q = useQuery({ queryKey: ['att', 'approvals'], queryFn: regs.approvals, retry: false });
  if (q.error?.status === 403) return <NoPermission what={translate('hr', 'people.attendanceApprovals')} permission="att.register.view" />;
  const all = q.data ?? [];
  const rows = kind ? all.filter((r) => r.kind === kind) : all;
  const shownIds = new Set(rows.map((r) => r.taskId));
  const ticked = picked.filter((id) => shownIds.has(id));
  const canManual = (session.data?.permissions ?? []).includes('att.manual.create');
  const setKind = (k) => { setKind0(k); writeParam('kind', k); setError(null); setDone(null); };
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const decide = async (decision) => {
    if (busy || !ticked.length) return;
    setError(null); setDone(null);
    if (decision !== 'APPROVE' && comment.trim().length < 5) { setError({ form: t('attendanceApprovals.reasonFirst'), fields: { comment: t('requisition.reasonTooShort') } }); focusField('ap-f-comment'); return; }
    if (!window.confirm(t(`attendanceApprovals.confirm${decision}`, { n: ticked.length }))) return;
    setBusy(true);
    try {
      const r = await regs.bulk({ taskIds: ticked, decision, comment: comment.trim() || undefined });
      setDone(r.failed ? t('attendanceApprovals.doneSome', { done: r.done, failed: r.failed, why: r.results.filter((x) => !x.ok).map((x) => x.error).join('; ') }) : t('attendanceApprovals.doneAll', { done: r.done }));
      setPicked([]); setComment(''); qc.invalidateQueries({ queryKey: ['att'] });
    } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); }
  };
  return (
    <section aria-labelledby="ap-title" data-testid="approvals" className="hr-cls hr-workspace">
      <PageHeader id="ap-title" title={t('attendanceApprovals.attendanceApprovals')} />
      <form className="srch-form" aria-label={t('attendanceApprovals.filters')} onSubmit={(e) => e.preventDefault()}>
        <Field label={t('attendanceApprovals.kind')} name="kind" error={null}><select value={kind} onChange={(e) => setKind(e.target.value)} data-testid="ap-kind">{KINDS.map((k) => <option key={k} value={k}>{t(`attendanceApprovals.k.${k || 'all'}`)}</option>)}</select></Field>
        <Field label={t('attendanceApprovals.noteForTheDecision')} name="comment" error={error}><input id="ap-f-comment" maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} data-testid="ap-comment" /></Field>
      </form>
      {q.data && <p className="muted small hr-asof" data-testid="ap-asof">{t('attendanceApprovals.waitingRead', { n: rows.length, m: all.length, ...readAt(q.dataUpdatedAt) })}</p>}
      {error?.form && <p className="field-error" role="alert" data-testid="ap-error">{error.form}</p>}
      {done && <p className="mdm-banner" role="status" data-testid="ap-done">{done}</p>}
      {rows.length > 0 && (
        <div className="actions-row" data-testid="ap-bulk">
          <button type="button" className="btn" disabled={busy} onClick={() => setPicked(ticked.length === rows.length ? [] : rows.map((r) => r.taskId))} data-testid="ap-all">{ticked.length === rows.length ? t('attendanceApprovals.clear') : t('attendanceApprovals.pickAll')}</button>
          <button type="button" className="btn btn-primary" disabled={!ticked.length || busy} aria-busy={busy} onClick={() => decide('APPROVE')} data-testid="ap-approve">{t('attendanceApprovals.approve')}{' '}{ticked.length || ''}{' '}{t('attendanceApprovals.ticked')}</button>
          <button type="button" className="btn" disabled={!ticked.length || busy} onClick={() => decide('RETURN')} data-testid="ap-return"><Truncate text={t('attendanceApprovals.return')} /></button>
          <button type="button" className="btn" disabled={!ticked.length || busy} onClick={() => decide('REJECT')} data-testid="ap-reject"><Truncate text={t('attendanceApprovals.reject')} /></button>
        </div>
      )}
      {q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : q.isPending ? <Skeleton label={t('attendanceApprovals.loadingTheApprovals')} rows={4} /> : rows.length === 0 ? <EmptyState title={kind && all.length ? t('attendanceApprovals.noneOfKind') : t('attendanceApprovals.nothingWaitsForYou')} message={kind && all.length ? t('attendanceApprovals.noneOfKindText', { m: all.length }) : t('attendanceApprovals.emptyText')} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('attendanceApprovals.waitingForApproval')}>
          <table className="grid" data-testid="ap-table"><thead><tr><th><span className="sr-only">{t('attendanceApprovals.pick')}</span></th><th>{t('attendanceApprovals.kind')}</th><th>{t('attendanceApprovals.request')}</th><th>{t('attendanceApprovals.employee')}</th><th>{t('attendanceApprovals.day')}</th><th>{t('attendanceApprovals.reason')}</th><th>{t('attendanceApprovals.goesTo')}</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.taskId} data-testid="ap-row" data-kind={r.kind}>
                <td data-label={t('attendanceApprovals.pick')}><input type="checkbox" checked={picked.includes(r.taskId)} disabled={busy} onChange={() => toggle(r.taskId)} aria-label={t('attendanceApprovals.pickRow', { docNo: r.docNo, employee: r.employee ?? '' })} data-testid="ap-pick" /></td>
                <td data-label={t('attendanceApprovals.kind')}>{t(`attendanceApprovals.k.${r.kind}`)}</td><td data-label={t('attendanceApprovals.request')}>{r.docNo}{r.arrears ? ` ${t('attendanceApprovals.arrears')}` : ''}</td><td data-label={t('attendanceApprovals.employee')}>{r.employee} <span className="muted small">{r.employeeCode}</span></td>
                <td data-label={t('attendanceApprovals.day')}>{r.workDate}</td><td data-label={t('attendanceApprovals.reason')}>{r.reason}</td><td data-label={t('attendanceApprovals.goesTo')}>{t(`attendanceApprovals.band.${r.band ?? 'STANDARD'}`)}</td>
              </tr>))}</tbody></table>
        </div>
      )}
      {canManual && (
        <>
          <h2>{t('attendanceApprovals.manualAttendanceEntry')}</h2>
          {manual ? <RequestForm kind="manual" testid="ap-manual" /> : <button type="button" className="btn" onClick={() => setManual(true)} data-testid="ap-manual-open"><Truncate text={t('attendanceApprovals.enterAttendanceByHand')} /></button>}
        </>
      )}
      <p className="small hr-links"><Link to="/att/register"><Truncate text={t('attendanceApprovals.monthlyAttendanceRegister')} /></Link> · <Link to="/att/anomalies"><Truncate text={t('attendanceApprovals.attendanceAnomalies')} /></Link></p>
    </section>
  );
}
