import { iamLabel } from '../labels.js';
import QueryState from './QueryState.jsx';
import Truncate from '../../../platform/design/Truncate.jsx';
import PlainTable from '../../../platform/list/TableTools.jsx';
import { EmptyState } from '../../../platform/feedback/states.jsx';
import { useState } from 'react';
import { formatDate, formatDateTime } from '../../../platform/format.js';
import { Field, FormDialog, Link, errorInfo } from '../../core/pages/ui.jsx';
import { useOrgAssign, useOrgCancelAssignment, useOrgHistory, useOrgRequests, useOrgUsers } from '../api/org.js';
import { useT } from '../../../platform/i18n/index.js';

const ROLE = { HEAD: 'Head', PROJECT_MANAGER: 'Project manager', IN_CHARGE: 'Site in-charge' };
const REQUEST_STATUS = { SUBMITTED: 'Waiting', APPROVED: 'Approved', REJECTED: 'Rejected', RETURNED: 'Returned', CANCELLED: 'Withdrawn' };
const REQUEST_CHIP = { SUBMITTED: 'chip-not_applicable', APPROVED: 'chip-pass', REJECTED: 'chip-fail', RETURNED: 'chip-fail', CANCELLED: 'chip-never' };
const today = () => new Date(Date.now() + 19_800_000).toISOString().slice(0, 10);

/** The approval requests raised for one record, with each step and who decided it. */
export function RequestsPanel({ entity, id }) {
  const t = useT('iam');
  const q = useOrgRequests(entity, id);
  const rows = q.data ?? [];
  return (
    <>
      <QueryState query={q} what={t('query.approvalRequests')} permission="org.view" />
      {q.data && rows.length === 0 && <EmptyState title={t('objectPanels.noApprovalRequests')} message={t('objectPanels.requestsToActivateThis')} />}
      {rows.map((r) => (
        <article key={r.id} className="card" data-testid={`request-${r.id}`}>
          <h3>{r.title} <span className={`chip ${REQUEST_CHIP[r.status]}`}>{iamLabel(t, REQUEST_STATUS[r.status]) ?? r.status}</span></h3>
          <p className="muted">{t('objectPanels.raisedByOnReason', { requestedBy: r.requestedBy ?? '', requestedAt: formatDateTime(r.requestedAt), reason: r.reason ?? '' })}</p>
          <ol className="steps">
            {r.chain.map((role, i) => {
              const s = r.steps.find((x) => x.stepNo === i + 1);
              return <li key={role}>{role}: {s ? t('detail.decision', { decision: s.decision.toLowerCase(), name: s.decidedBy, comment: s.comment ? ` (${s.comment})` : '' }) : r.status === 'SUBMITTED' && r.currentStep === i + 1 ? t('objectPanels.waitingForADecision') : t('objectPanels.notReached')}</li>;
            })}
          </ol>
        </article>
      ))}
      <p className="muted small">{t('objectPanels.approversDecideOnThe')}{' '}<Link to="/admin/approvals">{t('objectPanels.approvals')}</Link>{' '}{t('objectPanels.page')}</p>
    </>
  );
}

const describe = (a) => {
  const keys = { create: 'Created', update: 'Changed', deactivate: 'Deactivated', activate: 'Activated', activated: 'Activated after approval', status_change: 'Status changed', geofence_change_approved: 'Geofence changed after approval', assignment_scheduled: 'Change scheduled', assignment_applied: 'Change took effect', assignment_cancelled: 'Scheduled change cancelled' };
  return keys[a.action] ?? a.action.replace(/_/g, ' ');
};

/** Who held a role and when (effective-dated), and the audit trail of the record. */
export function HistoryPanel({ entity, id, canManage }) {
  const t = useT('iam');
  const q = useOrgHistory(entity, id);
  const cancel = useOrgCancelAssignment(entity);
  const [error, setError] = useState('');
  const h = q.data;
  return (
    <>
      <QueryState query={q} what={t('query.theHistory')} permission="org.view" />
      {h && (
        <>
          {h.assignments.length > 0 && (
            <>
              <h3><Truncate lines={2} text={t('objectPanels.assignments')} /></h3>
              <PlainTable title={t('objectPanels.effectiveDatedAssignments')} rows={h.assignments} actions={t('orgList.actions')} columns={[
                { key: 'role', label: t('objectPanels.role'), value: row => iamLabel(t, ROLE[row.role]) },
                { key: 'user', label: t('objectPanels.person'), value: row => row.userName ?? row.user ?? t('objectPanels.vacant') },
                { key: 'effectiveFrom', label: t('objectPanels.from'), type: 'date' },
                { key: 'effectiveTo', label: t('objectPanels.to'), type: 'date' },
                { key: 'reason', label: t('objectPanels.why') },
              ]}>
                {(a) => (
                  <tr key={a.id} data-testid={`assignment-${a.id}`}>
                    <td data-label={t('elevation.role')}>{iamLabel(t, ROLE[a.role])}</td>
                    <td data-label={t('elevation.person')}>{a.userName ?? a.user ?? t('objectPanels.vacant')}</td>
                    <td data-label={t('loginHistory.from')}>{formatDate(a.effectiveFrom)}{a.pending && <> <span className="chip chip-not_applicable"><Truncate text={t('objectPanels.scheduled')} /></span></>}</td>
                    <td data-label={t('loginHistory.to')}>{a.effectiveTo ? formatDate(a.effectiveTo) : a.pending ? '' : t('objectPanels.current')}</td>
                    <td data-label={t('effective.why')}><Truncate lines={2} text={a.reason} /></td>
                    <td>{a.pending && canManage && <button type="button" className="btn btn-small" onClick={() => cancel.mutateAsync({ id, assignmentId: a.id }).catch((e) => setError(e.message))}><Truncate text={t('objectPanels.cancel')} /></button>}</td>
                  </tr>
                )}
              </PlainTable>
              {error && <p className="field-error" role="alert">{error}</p>}
            </>
          )}
          <h3><Truncate lines={2} text={t('objectPanels.auditTrail')} /></h3>
          {h.audit.length === 0 ? <p className="muted">{t('objectPanels.nothingRecordedYet')}</p> : (
            <div className="table-wrap">
              <table>
                <caption className="sr-only">{t('objectPanels.auditTrail')}</caption>
                <thead><tr><th>{t('objectPanels.whenIst')}</th><th>{t('objectPanels.what')}</th><th>{t('objectPanels.by')}</th><th>{t('objectPanels.reason')}</th></tr></thead>
                <tbody>
                  {h.audit.map((a, i) => (
                    <tr key={i}><td data-label={t('elevation.when')}>{formatDateTime(a.at)}</td><td data-label={t('sessions.what')}>{iamLabel(t, describe(a))}</td><td data-label={t('policy.by')}><Truncate text={a.actor} /></td><td data-label={t('elevation.reason')}>{a.reason ?? ''}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </>
  );
}

/** Change who holds a role from a date; a later date waits until it comes. */
export function AssignDialog({ dialogRef, entity, row, role, onDone }) {
  const t = useT('iam');
  const users = useOrgUsers('');
  const assign = useOrgAssign(entity);
  const [error, setError] = useState(null);
  return (
    <FormDialog
      dialogRef={dialogRef}
      title={t('objectPanels.changeHolder', { role: iamLabel(t, ROLE[role]).toLowerCase(), code: row?.code ?? '' })}
      error={error}
      busy={assign.isPending}
      onSubmit={async (f) => {
        setError(null);
        try {
          const userId = String(f.get('userId'));
          const out = await assign.mutateAsync({ id: row.id, userId: userId ? Number(userId) : null, effectiveFrom: String(f.get('effectiveFrom')), reason: String(f.get('reason')) });
          dialogRef.current?.close();
          onDone?.(out.applied ? t('feedback.effective') : t('feedback.scheduled', { value: formatDate(out.effectiveFrom) }));
        } catch (err) {
          setError(errorInfo(err));
        }
      }}
    >
      <Field label={iamLabel(t, ROLE[role])} name="userId" error={error}>
        <select name="userId" defaultValue="">
          <option value="">{t('objectPanels.vacant')}</option>
          {(users.data ?? []).map((u) => <option key={u.id} value={u.id}>{u.displayName} ({u.username})</option>)}
        </select>
      </Field>
      <Field label={t('objectPanels.effectiveFrom')} name="effectiveFrom" error={error} hint={t('labels.todayOrEarlierTakesEffectNowA')}>
        <input type="date" name="effectiveFrom" required defaultValue={today()} />
      </Field>
    </FormDialog>
  );
}

/** A dialog that asks only for a reason (and shows a short explanation) before running an action. */
export function ReasonDialog({ dialogRef, title, submitLabel, onRun, children, onDone }) {
  const t = useT('iam');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  return (
    <FormDialog
      dialogRef={dialogRef}
      title={title}
      submitLabel={submitLabel}
      error={error}
      busy={busy}
      onSubmit={async (f) => {
        setError(null);
        setBusy(true);
        try {
          const out = await onRun(String(f.get('reason')), f);
          dialogRef.current?.close();
          onDone?.(out);
        } catch (err) {
          setError({ ...errorInfo(err), blockers: (err.details ?? []).filter((d) => d.field === 'blockers') });
        } finally {
          setBusy(false);
        }
      }}
    >
      {children}
      {error?.blockers?.length > 0 && (
        <div className="state state-error" role="alert" data-testid="blockers"><h3><Truncate lines={2} text={t('objectPanels.blockedByOpenRecords')} /></h3><ul>{error.blockers.map((b, i) => <li key={i}>{b.message}</li>)}</ul></div>
      )}
    </FormDialog>
  );
}
