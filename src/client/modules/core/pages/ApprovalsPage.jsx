import { EmptyState } from '../../../platform/feedback/states.jsx';
import './setup.css';
import Truncate from '../../../platform/design/Truncate.jsx';
import './ApprovalsPage.css';
import { useEffect, useState } from 'react';
import { useActOnRequest, usePendingRequests } from '../api/index.js';
import { formatDateTime } from '../../../platform/format.js';
import { Pager, QueryState, errorInfo, usePageTitle } from './ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

const KIND = {
  period_reopen: 'Reopen a closed period',
  number_series_change: 'Change a numbering series',
  connector_change: 'Create or change a connector',
  schedule_change: 'Change a schedule',
  file_settings_change: 'Change file storage settings',
  formula_activation: 'Activate a formula version',
};

/** What a reviewer needs to see to decide, by kind of request. */
function Summary({ r }) {
  const t = useT('core');
  const p = r.payload;
  if (r.type === 'formula_activation') {
    return (
      <div>
        <div className="muted small">{t('approvals.formula', { ownerModule: p.ownerModule ?? '' })}{p.financial ? " " + t('approvals.financial') : ''}{t('approvals.effective', { effectiveFrom: p.effectiveFrom ?? '' })}; {p.tests}{' '}{t('approvals.passingTestCaseS', { runs: p.shadow.runs ?? '', differing: p.shadow.differing ?? '' })}</div>
        <details><summary>{t('approvals.showTheFormula')}</summary><pre className="payload">{p.expression}</pre></details>
      </div>
    );
  }
  return <details><summary>{t('approvals.showTheDetails')}</summary><pre className="payload">{JSON.stringify(p, null, 2)}</pre></details>;
}

/**
 * A stand-in approvals inbox (the workflow engine of part 04.01 will replace it): every request waiting for a decision, and
 * Approve and Reject for the one whose turn it is for you. Nobody can decide their own request.
 */
export default function ApprovalsPage({ session }) {
  const t = useT('core');
  usePageTitle(t('approvals.approvals'));
  const [page, setPage] = useState(1);
  const pending = usePendingRequests(page);
  const act = useActOnRequest();
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState('');
  const [invalid, setInvalid] = useState(null);
  const [comment, setComment] = useState({});
  const roles = [session?.roles ?? []].flat().join(',').split(',');
  const rows = pending.data?.data ?? [];

  const pages = pending.data?.meta?.totalPages;
  useEffect(() => {
    if (pages && page > pages) setPage(pages);
  }, [page, pages]);

  const decide = async (r, action) => {
    setFailure('');
    const text = comment[r.id]?.trim();
    if (action === 'reject' && !text) {
      setMessage('');
      setInvalid(r.id);
      document.getElementById(`approval-comment-${r.id}`)?.focus();
      return;
    }
    setInvalid(null);
    setMessage(t('approvals.recording'));
    try {
      await act.mutateAsync({ id: r.id, action, comment: text || 'Approved', version: r.version });
      setMessage(action === 'approve'
        ? (r.currentStep < r.chain.length ? t('approvals.waitingNotice', { title: r.title }) : t('approvals.completedNotice', { title: r.title }))
        : t('approvals.declinedNotice', { title: r.title }));
    } catch (err) {
      const detail = errorInfo(err);
      setMessage('');
      setFailure([detail.form, detail.correlationId].filter(Boolean).join(' · '));
    }
  };

  return (
    <section data-setup-page="" className="admin-approvals" aria-labelledby="page-title">
      <nav aria-label={t('approvals.breadcrumb')} className="breadcrumb">{t('approvals.administrationApprovals')}</nav>
      <PageHeader id="page-title" title={t('approvals.approvals')} subtitle={t('approvals.changesThatNeedA')} />
      <p role="status" className="notice">{message}</p>
      {failure && <p role="alert" className="field-error">{failure}</p>}
      <QueryState query={pending} what={t('ui.theApprovals')} permission="core.requests.view" />
      {pending.data?.meta.total === 0 && <EmptyState title={t('approvals.nothingIsWaiting')} message={t('approvals.requestsForApprovalAppear')} />}
      {rows.length > 0 && (
        <ul className="plain" aria-label={t('approvals.requestsWaitingForA')}>
          {rows.map((r) => {
            const step = r.chain[r.currentStep - 1];
            const mine = roles.includes(step) && r.requestedBy !== session?.user;
            return (
              <li key={r.id} className="card" data-testid={`request-${r.id}`}>
                <div className="page-head">
                  <strong>{r.title}</strong>
                  <span className="chip chip-status-soft-closed">{KIND[r.type] ?? r.type}</span>
                </div>
                <p>{r.reason}</p>
                <Summary r={r} />
                <p className="muted small">{t('approvals.raisedBy', { requestedBy: r.requestedBy ?? '' })}, {formatDateTime(r.requestedAt)}{t('approvals.chain')}{' '}{r.chain.map((c, i) => <span key={c + i} className={`chip ${i + 1 < r.currentStep ? 'chip-on' : i + 1 === r.currentStep ? 'chip-status-open' : 'chip-off'}`}>{c}</span>)}{' '}{t('approvals.waitingFor')}{' '}<strong>{step}</strong>.
                </p>
                {mine ? (
                  <div className="row">
                    <label className="field">
                      <span>{t('approvals.commentRequiredToReject')}</span>
                      <input
                        id={`approval-comment-${r.id}`}
                        maxLength={500}
                        aria-invalid={invalid === r.id || undefined}
                        aria-describedby={invalid === r.id ? `approval-error-${r.id}` : undefined}
                        value={comment[r.id] ?? ''}
                        onChange={(e) => {
                          setComment({ ...comment, [r.id]: e.target.value });
                          if (invalid === r.id) setInvalid(null);
                        }}
                      />
                      {invalid === r.id && <span className="field-error" role="alert" id={`approval-error-${r.id}`}>{t('approvals.giveReason')}</span>}
                    </label>
                    <button type="button" className="btn btn-primary" disabled={act.isPending} onClick={() => decide(r, 'approve')} aria-label={`Approve ${r.title}`}><Truncate text={t('approvals.approve')} /></button>
                    <button type="button" className="btn" disabled={act.isPending} onClick={() => decide(r, 'reject')} aria-label={`Reject ${r.title}`}><Truncate text={t('approvals.reject')} /></button>
                  </div>
                ) : (
                  <p className="muted small">{r.requestedBy === session?.user ? t('approvals.youRaisedThisRequest') : `It is not your turn: it needs the ${step} role.`}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {pending.data?.meta.total > 0 && <Pager meta={pending.data.meta} page={page} setPage={setPage} noun={t(pending.data.meta.total === 1 ? 'approvals.requestNoun' : 'approvals.requestsNoun')} />}
    </section>
  );
}
