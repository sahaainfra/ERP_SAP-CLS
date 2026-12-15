import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate } from '../../platform/format.js';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { employees, recruit } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT, translate } from '../../platform/i18n/index.js';
import { readAt, writeParam } from './hrAddress.js';
import './hr-pages.css';

// Onboarding Checklist (HR, part 07.02): the joining tasks given to the departments (IT access, ID card, PPE, induction, bank details, statutory forms), oldest first with a colour for how late each is. A department sees its
// own tasks; HR sees all. A task is completed with a note (a late one shows how many days), HR may waive one with a reason; once the employee is approved, "Create user account" makes the account from the employee record.
// P187: the status shown is in the address (`status=`, Open by default), so a reload, a shared link or Back opens the same tasks; completing or waiving a task opens a panel on the page (no browser prompt):
// the note is optional, a waiver needs a reason of at least 5 characters, said on the page before anything is sent; an action shows it is working and cannot be pressed twice; the time the list was read
// is said with the counts; 44 px targets; the texts in en, hi and te.
const STATUSES = ['OPEN', '', 'DONE', 'WAIVED'];
/** The status filter in the address: OPEN when absent, '' (all) as `status=ALL`. */
export function onboardingStatusOf(search) {
  const s = new URLSearchParams(search).get('status');
  if (s === 'ALL') return '';
  return STATUSES.includes(s) && s ? s : 'OPEN';
}
export default function OnboardingPage() {
  const tt = useT('hr');
  usePageTitle(tt('onboarding.onboardingChecklist'));
  const qc = useQueryClient();
  const [status, setStatus0] = useState(() => onboardingStatusOf(window.location.search));
  useEffect(() => { const back = () => setStatus0(onboardingStatusOf(window.location.search)); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  const setStatus = (s) => { setStatus0(s); writeParam('status', s === '' ? 'ALL' : s, 'OPEN'); };
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const [acting, setActing] = useState(null);
  const q = useQuery({ queryKey: ['hr', 'onboarding', status], queryFn: () => recruit.tasks({ status: status || undefined }), retry: false });
  if (q.error?.status === 403) return <NoPermission what={translate('hr', 'people.theJoiningChecklist')} permission="hr.onboarding.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const run = async (fn, done) => {
    if (busy) return false;
    setError(null); setNote(null); setBusy(true);
    try { await fn(); setNote(done); await qc.invalidateQueries({ queryKey: ['hr'] }); return true; } catch (e) { setError(errorInfo(e)); return false; } finally { setBusy(false); }
  };
  const d = q.data;
  const who = (t) => (t.employeeCode ? `${t.employeeCode} ${t.candidate}` : t.candidate);
  return (
    <section aria-labelledby="ob2-title" data-testid="onboarding" className="hr-cls hr-workspace">
      <PageHeader id="ob2-title" title={tt('onboarding.onboardingChecklist')} />
      <form className="srch-form" aria-label={tt('onboarding.filters')} onSubmit={(e) => e.preventDefault()}>
        <Field label={tt('onboarding.tasks')} name="status" error={null}><select value={status} onChange={(e) => setStatus(e.target.value)} data-testid="on-status"><option value="OPEN">{tt('onboarding.open')}</option><option value="">{tt('onboarding.all')}</option><option value="DONE">{tt('onboarding.done')}</option><option value="WAIVED">{tt('onboarding.waived')}</option></select></Field>
      </form>
      {d && <p className="muted" data-testid="on-counts">{tt('onboarding.openLateClosed', { open: d.counts.open ?? '', overdue: d.counts.overdue ?? '', done: d.counts.done ?? '' })}</p>}
      {d && <p className="muted small hr-asof" data-testid="on-asof">{tt('onboarding.shownRead', { n: d.rows.length, ...readAt(q.dataUpdatedAt) })}</p>}
      {error?.form && !acting && <p className="field-error" role="alert" data-testid="on-error">{error.form}</p>}{note && <p role="status" className="mdm-banner" data-testid="on-note">{note}</p>}
      {acting && <Finish key={`${acting.task.id}-${acting.waive}`} task={acting.task} waive={acting.waive} who={who(acting.task)} busy={busy} error={error} setError={setError} close={() => { setActing(null); setError(null); }}
        go={async (text) => { if (await run(() => recruit.complete(acting.task.id, { note: text || undefined, waive: acting.waive }), acting.waive ? tt('onboarding.noteWaived', { title: acting.task.title }) : tt('onboarding.noteCompleted', { title: acting.task.title }))) setActing(null); }} />}
      {q.isPending ? <Skeleton label={tt('onboarding.loadingTheChecklist')} rows={4} /> : d.rows.length === 0 ? <EmptyState title={tt('onboarding.noJoiningTask')} message={status === 'OPEN' ? tt('onboarding.emptyOpen') : tt('onboarding.emptyHelp')} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('onboarding.joiningTasks')}><table className="grid"><thead><tr><th>{tt('onboarding.task')}</th><th>{tt('onboarding.joiner')}</th><th>{tt('onboarding.for')}</th><th>{tt('onboarding.due')}</th><th>{tt('onboarding.status')}</th><th><span className="sr-only">{tt('onboarding.actions')}</span></th></tr></thead>
          <tbody>{d.rows.map((t) => (
            <tr key={t.id} className={t.tone === 'error' ? 'is-overdue' : t.tone === 'warning' ? 'is-soon' : ''} data-testid="on-row">
              <th scope="row" data-label={tt('onboarding.task')}>{t.title}</th>
              <td data-label={tt('onboarding.joiner')}>{t.employeeId ? <Link to={`/hr/employees/employee?id=${t.employeeId}`}>{t.employeeCode ?? t.candidate}</Link> : <Link to={`/hr/recruitment/candidate?id=${t.candidateId}`}>{t.candidate}</Link>} {t.candidate}</td>
              <td data-label={tt('onboarding.for')}>{t.role}</td>
              <td data-label={tt('onboarding.due')}>{formatDate(t.dueDate)}{t.daysLate ? <div className="muted small">{tt('onboarding.daySLate', { daysLate: t.daysLate ?? '' })}</div> : null}</td>
              <td data-label={tt('onboarding.status')}><StatusBadge status={t.status === 'OPEN' ? (t.overdue ? 'OVERDUE' : 'ACTIVE') : 'COMPLETED'} label={t.status === 'OPEN' ? (t.overdue ? tt('onboarding.late') : tt('onboarding.open')) : t.status === 'DONE' ? tt('onboarding.done') : tt('onboarding.waived')} /></td>
              <td>{t.canComplete && <button type="button" className="btn btn-small" disabled={busy} onClick={() => { setError(null); setActing({ task: t, waive: false }); }} aria-label={tt('onboarding.completeTask', { title: t.title })} data-testid="on-complete"><Truncate text={tt('onboarding.complete')} /></button>}
                {t.canComplete && <button type="button" className="btn btn-small" disabled={busy} onClick={() => { setError(null); setActing({ task: t, waive: true }); }} aria-label={tt('onboarding.waiveTask', { title: t.title })} data-testid="on-waive"><Truncate text={tt('onboarding.waive')} /></button>}
                {t.code === 'IT_ACCESS' && t.employeeApproved && !t.hasUser && <button type="button" className="btn btn-small" disabled={busy} aria-busy={busy} onClick={() => run(() => employees.createUser(t.employeeId, { invite: true }), tt('onboarding.noteUser'))} data-testid="on-user"><Truncate text={tt('onboarding.createUserAccount')} /></button>}</td>
            </tr>))}</tbody></table></div>
      )}
      <p className="small hr-links"><Link to="/hr/recruitment"><Truncate text={tt('onboarding.candidatePipeline')} /></Link></p>
    </section>
  );
}

/** The panel that completes or waives one task: a note (optional) or a reason (at least 5 characters). */
function Finish({ task, waive, who, busy, error, setError, close, go }) {
  const tt = useT('hr');
  const [text, setText] = useState('');
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const submit = (e) => {
    e.preventDefault();
    if (waive && text.trim().length < 5) { setError({ fields: { note: tt('requisition.reasonTooShort') } }); return; }
    go(text.trim());
  };
  return (
    <form className="mdm-panel hr-reason" noValidate onSubmit={submit} aria-label={waive ? tt('onboarding.waiveTitle', { title: task.title, who }) : tt('onboarding.completeTitle', { title: task.title, who })} data-testid="on-act-form">
      <h2 className="h3">{waive ? tt('onboarding.waiveTitle', { title: task.title, who }) : tt('onboarding.completeTitle', { title: task.title, who })}</h2>
      <Field label={waive ? tt('onboarding.whyWaived') : tt('onboarding.noteOptional')} name="note" error={error}><textarea ref={ref} rows="2" maxLength={300} value={text} onChange={(e) => setText(e.target.value)} required={waive} data-testid="on-act-note" /></Field>
      {error?.form && <p className="field-error" role="alert" data-testid="on-act-error">{error.form}</p>}
      <ActionBar><button type="button" className="btn" onClick={close} data-testid="on-act-close"><Truncate text={tt('offerBuilder.close')} /></button><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="on-act-go"><Truncate text={busy ? tt('requisition.working') : waive ? tt('onboarding.waive') : tt('onboarding.complete')} /></button></ActionBar>
    </form>
  );
}
