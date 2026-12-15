import Truncate from '../../platform/design/Truncate.jsx';
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { lv } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT, translate } from '../../platform/i18n/index.js';
import { focusField, readAt, writeParam } from './hrAddress.js';
import './hr-pages.css';

// Leave Approvals (HR, part 07.07, FR-04): the leave applications waiting for the person (the reporting manager, and the HR manager for more than 10 days or a special type), each with the people of the team away on the same days. Tick
// several and approve them together, or return or reject with a reason; each is decided on its own. A person never decides their own leave.
// P216: the leave type shown is in the address (`type=`), so a reload, a shared link or Back opens the same worklist; "Waiting: n of m · read on …" says what is shown against what the server sent; a return
// or rejection without a reason of 5 characters says so at the note and moves there; a decision asks first and cannot be pressed twice; only the rows still shown are decided; 44 px targets; the texts in en, hi and te.
export const leaveTypeOf = (search) => new URLSearchParams(search).get('type') ?? '';
export default function LeaveApprovalsPage() {
  const t = useT('hr');
  usePageTitle(t('leaveApprovals.leaveApprovals'));
  const qc = useQueryClient();
  const [type, setType0] = useState(() => leaveTypeOf(window.location.search));
  useEffect(() => { const back = () => setType0(leaveTypeOf(window.location.search)); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const [picked, setPicked] = useState([]);
  const [comment, setComment] = useState('');
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);
  const q = useQuery({ queryKey: ['lv', 'approvals'], queryFn: lv.approvals, retry: false });
  if (q.error?.status === 403) return <NoPermission what={translate('hr', 'people.leaveApprovals')} permission="hr.application.approve" />;
  const all = q.data ?? [];
  const types = [...new Set(all.map((r) => r.leaveType).concat(type ? [type] : []))].sort();
  const rows = type ? all.filter((r) => r.leaveType === type) : all;
  const shownIds = new Set(rows.map((r) => r.taskId));
  const ticked = picked.filter((id) => shownIds.has(id));
  const setType = (k) => { setType0(k); writeParam('type', k); setError(null); setDone(null); };
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const decide = async (decision) => {
    if (busy || !ticked.length) return;
    setError(null); setDone(null);
    if (decision !== 'APPROVE' && comment.trim().length < 5) { setError({ form: t('leaveApprovals.reasonFirst'), fields: { comment: t('requisition.reasonTooShort') } }); focusField('la-f-comment'); return; }
    if (!window.confirm(t(`leaveApprovals.confirm${decision}`, { n: ticked.length }))) return;
    setBusy(true);
    try {
      const r = await lv.bulk({ taskIds: ticked, decision, comment: comment.trim() || undefined });
      setDone(r.failed ? t('attendanceApprovals.doneSome', { done: r.done, failed: r.failed, why: r.results.filter((x) => !x.ok).map((x) => x.error).join('; ') }) : t('attendanceApprovals.doneAll', { done: r.done }));
      setPicked([]); setComment(''); qc.invalidateQueries({ queryKey: ['lv'] });
    } catch (e) { setError(errorInfo(e)); } finally { setBusy(false); }
  };
  return (
    <section aria-labelledby="la-title" data-testid="leave-approvals" className="hr-cls hr-workspace">
      <PageHeader id="la-title" title={t('leaveApprovals.leaveApprovals')} />
      <form className="srch-form" aria-label={t('leaveApprovals.filters')} onSubmit={(e) => e.preventDefault()}>
        <Field label={t('leaveApprovals.type')} name="type" error={null}><select value={type} onChange={(e) => setType(e.target.value)} data-testid="la-type"><option value="">{t('leaveApprovals.allTypes')}</option>{types.map((k) => <option key={k} value={k}>{k}</option>)}</select></Field>
        <Field label={t('leaveApprovals.noteForTheDecision')} name="comment" error={error}><input id="la-f-comment" maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} data-testid="la-comment" /></Field>
      </form>
      {q.data && <p className="muted small hr-asof" data-testid="la-asof">{t('attendanceApprovals.waitingRead', { n: rows.length, m: all.length, ...readAt(q.dataUpdatedAt) })}</p>}
      {error?.form && <p className="field-error" role="alert" data-testid="la-error">{error.form}</p>}
      {done && <p className="mdm-banner" role="status" data-testid="la-done">{done}</p>}
      {rows.length > 0 && (
        <div className="actions-row" data-testid="la-bulk">
          <button type="button" className="btn" disabled={busy} onClick={() => setPicked(ticked.length === rows.length ? [] : rows.map((r) => r.taskId))} data-testid="la-all">{ticked.length === rows.length ? t('leaveApprovals.clear') : t('leaveApprovals.pickAll')}</button>
          <button type="button" className="btn btn-primary" disabled={!ticked.length || busy} aria-busy={busy} onClick={() => decide('APPROVE')} data-testid="la-approve">{t('leaveApprovals.approve')}{' '}{ticked.length || ''}{' '}{t('leaveApprovals.ticked')}</button>
          <button type="button" className="btn" disabled={!ticked.length || busy} onClick={() => decide('RETURN')} data-testid="la-return"><Truncate text={t('leaveApprovals.return')} /></button>
          <button type="button" className="btn" disabled={!ticked.length || busy} onClick={() => decide('REJECT')} data-testid="la-reject"><Truncate text={t('leaveApprovals.reject')} /></button>
        </div>
      )}
      {q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : q.isPending ? <Skeleton label={t('leaveApprovals.loadingTheApprovals')} rows={4} /> : rows.length === 0 ? <EmptyState title={type && all.length ? t('leaveApprovals.noneOfType') : t('leaveApprovals.nothingWaitsForYou')} message={type && all.length ? t('attendanceApprovals.noneOfKindText', { m: all.length }) : t('leaveApprovals.emptyText')} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('leaveApprovals.waitingForApproval')}>
          <table className="grid" data-testid="la-table"><thead><tr><th><span className="sr-only">{t('leaveApprovals.pick')}</span></th><th>{t('leaveApprovals.application')}</th><th>{t('leaveApprovals.employee')}</th><th>{t('leaveApprovals.type')}</th><th>{t('leaveApprovals.from')}</th><th>{t('leaveApprovals.to')}</th><th className="num">{t('leaveApprovals.days')}</th><th>{t('leaveApprovals.reason')}</th><th>{t('leaveApprovals.teamAway')}</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.taskId} data-testid="la-row">
                <td data-label={t('leaveApprovals.pick')}><input type="checkbox" checked={picked.includes(r.taskId)} disabled={busy} onChange={() => toggle(r.taskId)} aria-label={t('attendanceApprovals.pickRow', { docNo: r.docNo, employee: r.employee ?? '' })} data-testid="la-pick" /></td>
                <td data-label={t('leaveApprovals.application')}>{r.docNo}{r.band === 'EXTENDED' ? ` ${t('leaveApprovals.hrManagerToo')}` : ''}</td><td data-label={t('leaveApprovals.employee')}>{r.employee} <span className="muted small">{r.employeeCode}</span></td><td data-label={t('leaveApprovals.type')}>{r.leaveType}</td>
                <td data-label={t('leaveApprovals.from')}>{r.fromDate}</td><td data-label={t('leaveApprovals.to')}>{r.toDate}</td><td className="num" data-label={t('leaveApprovals.days')}>{r.days}</td><td data-label={t('leaveApprovals.reason')}>{r.reason}</td>
                <td data-label={t('leaveApprovals.teamAway')}>{r.clashes.length ? r.clashes.map((c) => c.name).join(', ') : t('leaveApprovals.noOne')}</td>
              </tr>))}</tbody></table>
        </div>
      )}
      <p className="small hr-links"><Link to="/leave/calendar"><Truncate text={t('leaveApprovals.teamLeaveCalendar')} /></Link> · <Link to="/leave/my"><Truncate text={t('leaveApprovals.myLeave')} /></Link></p>
    </section>
  );
}
