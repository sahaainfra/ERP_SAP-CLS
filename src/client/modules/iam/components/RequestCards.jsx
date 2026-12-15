import { iamLabel } from '../labels.js';
import { EmptyState } from '../../../platform/feedback/states.jsx';
import { formatDateTime } from '../../../platform/format.js';
import { Link } from '../../core/pages/ui.jsx';
import { useT } from '../../../platform/i18n/index.js';

const STATUS = { SUBMITTED: ['Waiting', 'chip-not_applicable'], APPROVED: ['Approved', 'chip-pass'], REJECTED: ['Rejected', 'chip-fail'], RETURNED: ['Returned', 'chip-fail'], CANCELLED: ['Withdrawn', 'chip-never'] };

/** Approval requests with each step and who decided it. A step written 'ITADM|DIR' is decided by either role. */
export default function RequestCards({ requests, emptyTitle = 'No approval requests', emptyText = 'A request appears here with each approver\'s decision.' }) {
  const t = useT('iam');
  return (
    <div>
      {requests.length === 0 && <EmptyState title={iamLabel(t, emptyTitle)} message={iamLabel(t, emptyText)} />}
      {requests.map((r) => {
        const [label, cls] = STATUS[r.status] ?? [r.status, 'chip-not_applicable'];
        return (
          <article key={r.id} className="card" data-testid={`request-${r.id}`}>
            <h3>{r.title} <span className={`chip ${cls}`}>{iamLabel(t, label)}</span></h3>
            <p className="muted">{t('requestCards.raisedByOnReason', { requestedBy: r.requestedBy ?? '', requestedAt: formatDateTime(r.requestedAt), reason: r.reason ?? '' })}</p>
            <ol className="steps">
              {r.chain.map((role, i) => {
                const s = r.steps.find((x) => x.stepNo === i + 1);
                return <li key={`${role}-${i}`}>{role.replace('|', t('detail.or'))}: {s ? t('detail.decision', { decision: s.decision.toLowerCase(), name: s.decidedBy, comment: s.comment ? ` (${s.comment})` : '' }) : r.status === 'SUBMITTED' && r.currentStep === i + 1 ? t('requestCards.waitingForADecision') : t('requestCards.notReached')}</li>;
              })}
            </ol>
          </article>
        );
      })}
      <p className="muted small">{t('requestCards.approversDecideOnThe')}{' '}<Link to="/admin/approvals">{t('requestCards.approvals')}</Link>{' '}{t('requestCards.page')}</p>
    </div>
  );
}
