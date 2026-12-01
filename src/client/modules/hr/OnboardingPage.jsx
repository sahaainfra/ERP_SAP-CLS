import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate } from '../../platform/format.js';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { employees, recruit } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Onboarding Checklist (HR, part 07.02): the joining tasks given to the departments (IT access, ID card, PPE, induction, bank details, statutory forms), oldest first with a colour for how late each is. A department sees its
// own tasks; HR sees all. A task is completed with a note (a late one shows how many days), HR may waive one with a reason; once the employee is approved, "Create user account" makes the account from the employee record.
export default function OnboardingPage() {
  const tt = useT('hr');
  usePageTitle(tt('onboarding.onboardingChecklist'));
  const qc = useQueryClient();
  const [status, setStatus] = useState('OPEN');
  const [error, setError] = useState(null);
  const [note, setNote] = useState(null);
  const q = useQuery({ queryKey: ['hr', 'onboarding', status], queryFn: () => recruit.tasks({ status: status || undefined }), retry: false });
  if (q.error?.status === 403) return <NoPermission what="the joining checklist" permission="hr.onboarding.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const run = async (fn, done) => { setError(null); setNote(null); try { await fn(); setNote(done); qc.invalidateQueries({ queryKey: ['hr'] }); } catch (e) { setError(errorInfo(e)); } };
  const finish = (t, waive) => { const text = window.prompt(waive ? 'Why is this task waived? (at least 5 characters)' : 'A note (optional)'); if (text === null) return; if (waive && text.trim().length < 5) return; run(() => recruit.complete(t.id, { note: text.trim() || undefined, waive }), waive ? 'Waived.' : 'Completed.'); };
  const d = q.data;
  return (
    <section aria-labelledby="ob2-title" data-testid="onboarding">
      <PageHeader id="ob2-title" title={tt('onboarding.onboardingChecklist')} />
      <form className="srch-form" aria-label={tt('onboarding.filters')} onSubmit={(e) => e.preventDefault()}>
        <Field label={tt('onboarding.tasks')} name="status" error={null}><select value={status} onChange={(e) => setStatus(e.target.value)} data-testid="on-status"><option value="OPEN">{tt('onboarding.open')}</option><option value="">{tt('onboarding.all')}</option><option value="DONE">{tt('onboarding.done')}</option><option value="WAIVED">{tt('onboarding.waived')}</option></select></Field>
      </form>
      {d && <p className="muted" data-testid="on-counts">{tt('onboarding.openLateClosed', { open: d.counts.open ?? '', overdue: d.counts.overdue ?? '', done: d.counts.done ?? '' })}</p>}
      {error?.form && <p className="field-error" role="alert" data-testid="on-error">{error.form}</p>}{note && <p role="status" className="mdm-banner" data-testid="on-note">{note}</p>}
      {q.isPending ? <Skeleton label={tt('onboarding.loadingTheChecklist')} rows={4} /> : d.rows.length === 0 ? <EmptyState title={tt('onboarding.noJoiningTask')} message="Tasks appear here when a candidate joins." /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('onboarding.joiningTasks')}><table className="grid"><thead><tr><th>{tt('onboarding.task')}</th><th>{tt('onboarding.joiner')}</th><th>{tt('onboarding.for')}</th><th>{tt('onboarding.due')}</th><th>{tt('onboarding.status')}</th><th><span className="sr-only">{tt('onboarding.actions')}</span></th></tr></thead>
          <tbody>{d.rows.map((t) => (
            <tr key={t.id} className={t.tone === 'error' ? 'is-overdue' : t.tone === 'warning' ? 'is-soon' : ''} data-testid="on-row">
              <th scope="row" data-label="Task">{t.title}</th>
              <td data-label="Joiner">{t.employeeId ? <Link to={`/hr/employees/employee?id=${t.employeeId}`}>{t.employeeCode ?? t.candidate}</Link> : <Link to={`/hr/recruitment/candidate?id=${t.candidateId}`}>{t.candidate}</Link>} {t.candidate}</td>
              <td data-label="For">{t.role}</td>
              <td data-label="Due">{formatDate(t.dueDate)}{t.daysLate ? <div className="muted small">{tt('onboarding.daySLate', { daysLate: t.daysLate ?? '' })}</div> : null}</td>
              <td data-label="Status"><StatusBadge status={t.status === 'OPEN' ? (t.overdue ? 'OVERDUE' : 'ACTIVE') : 'COMPLETED'} label={t.status === 'OPEN' ? (t.overdue ? tt('onboarding.late') : tt('onboarding.open')) : t.status === 'DONE' ? tt('onboarding.done') : tt('onboarding.waived')} /></td>
              <td>{t.canComplete && <button type="button" className="btn btn-small" onClick={() => finish(t, false)} data-testid="on-complete">{tt('onboarding.complete')}</button>}
                {t.canComplete && <button type="button" className="btn btn-small" onClick={() => finish(t, true)}>{tt('onboarding.waive')}</button>}
                {t.code === 'IT_ACCESS' && t.employeeApproved && !t.hasUser && <button type="button" className="btn btn-small" onClick={() => run(() => employees.createUser(t.employeeId, { invite: true }), 'The user account was created from the employee record.')} data-testid="on-user">{tt('onboarding.createUserAccount')}</button>}</td>
            </tr>))}</tbody></table></div>
      )}
      <p className="small"><Link to="/hr/recruitment">{tt('onboarding.candidatePipeline')}</Link></p>
    </section>
  );
}
