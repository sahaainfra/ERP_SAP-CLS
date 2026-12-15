import { useEngLabels } from './useEngLabels.js';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import { slaKeys } from './ApprovalChips.jsx';
import { useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { useEvidence, useInstance, useIssueLink } from '../../platform/workflow/api.js';
import { AttachmentList } from '../core/components/Attachments.jsx';
import { Link, errorInfo, navigateTo, useOneAtATime, usePageTitle } from '../core/pages/ui.jsx';
import Evidence, { EvidenceTable, Flags, show } from './Evidence.jsx';
import { SLA } from './InboxPage.jsx';
import { EVENT, INST_STATUS, useSearch } from './common.js';
import { TaskCard } from './WorkflowInstancePage.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Approval Task (part 04.03, section 7.2): one task as an Object Page. The document at a glance, the risk flags, the evidence panel (computed when opened), what has
// happened so far, the attachments, and the decision: approve, reject, return, ask, delegate, with a comment and files. Nothing is decided for the approver.
const TABS = [['evidence', 'engTab.evidence'], ['document', 'engTab.document'], ['history', 'engTab.history'], ['attachments', 'engTab.attachments']];
const slaOf = (t) => (t.escalatedAt ? 'ESCALATED' : t.dueAt && Date.now() >= Date.parse(t.dueAt) ? 'OVERDUE' : t.remindedAt || (t.remindAt && Date.now() >= Date.parse(t.remindAt)) ? 'DUE_SOON' : 'ON_TRACK');

export default function ApprovalTaskPage({ session }) {
  const taskId = Number(useSearch().get('id')) || null;
  const scope = JSON.stringify([session.companyId, session.user, session.roles]);
  return <ApprovalTask key={JSON.stringify([taskId, scope])} taskId={taskId} scope={scope} />;
}

function ApprovalTask({ taskId, scope }) {
  const tt = useT('eng');
  const instStatusLabels = useEngLabels(INST_STATUS);
  const eventLabels = useEngLabels(EVENT);
  usePageTitle(tt('approvalTask.approvalTask'));
  const ev = useEvidence(taskId, scope);
  const wf = useInstance(ev.isSuccess && ev.data.instance.id, scope);
  const link = useIssueLink();
  const [tab, setTab] = useState('evidence');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(null);
  const [made, setMade] = useState(null);
  const once = useOneAtATime();
  const issueLink = once(async () => {
    setError(null);
    try { setMade(await link.mutateAsync(taskId)); }
    catch (err) { setError(errorInfo(err)); }
  });
  const moveTab = (event, index) => {
    const next = { Home: 0, End: TABS.length - 1, ArrowRight: (index + 1) % TABS.length, ArrowLeft: (index + TABS.length - 1) % TABS.length }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setTab(TABS[next][0]);
    event.currentTarget.parentElement.children[next].focus();
  };
  if (!taskId) return <section className="eng-workspace" aria-labelledby="at-title"><PageHeader id="at-title" title={tt('approvalTask.approvalTask')} /><EmptyState title={tt('approvalTask.noTaskChosen')} message={tt('engMessage.openATaskFromYourApprovals')} action={{ label: tt('approveLink.openMyApprovals'), onClick: () => navigateTo('/approvals') }} /></section>;
  if (ev.error?.status === 404) return <section className="eng-workspace" aria-labelledby="at-title"><PageHeader id="at-title" title={tt('approvalTask.approvalTask')} /><EmptyState title={tt('approvalTask.thisTaskWasNot')} message={tt('engMessage.itDoesNotExistOrYou')} action={{ label: tt('approveLink.openMyApprovals'), onClick: () => navigateTo('/approvals') }} /></section>;
  const d = ev.isSuccess && ev.data;
  const decided = d && !d.canAct;
  return (
    <section aria-labelledby="at-title" className="approval-task eng-workspace" data-testid="approval-task">
      <PageHeader id="at-title" title={tt('approvalTask.approvalTask')} />
      {ev.isPending && <Skeleton label={tt('approvalTask.loadingTheTask')} rows={4} />}
      {ev.isError && ev.error?.status !== 404 && <ErrorState title={tt('approvalTask.theTaskCouldNot')} error={ev.error} onRetry={() => ev.refetch()} />}
      {d && (
        <>
          <header className="card">
            <h2>{d.instance.docLabel} {d.instance.docRef ?? d.instance.docId}{d.instance.title ? `: ${d.instance.title}` : ''}</h2>
            <p><StatusBadge status={instStatusLabels[d.instance.status][0]} label={instStatusLabels[d.instance.status][1]} /> <StatusBadge status={SLA[slaOf(d.task)][0]} label={tt(slaKeys[slaOf(d.task)])} />
              {d.task.dueAt && <span className="muted small">{' '}{tt('approvalTask.due', { dueAt: formatDateTime(d.task.dueAt) })}</span>}{' '}{tt('approvalTask.step')}{' '}<strong>{d.step?.name ?? d.task.step}</strong>{' '}{tt('approvalTask.raisedBy')}{' '}<strong className="eng-requester">{d.instance.submittedBy}</strong></p>
            <Flags flags={d.flags} />
            <div className="actions">
              {d.instance.route && <Link to={d.instance.route}><Truncate text={tt('approvalTask.openTheDocument')} /></Link>}
              <Link to={`/workflow/instance?id=${d.instance.id}`}><Truncate text={tt('approvalTask.openTheWholeApproval')} /></Link>
              {d.link.eligible && d.canAct && <button type="button" className="btn" disabled={link.isPending} aria-busy={link.isPending} onClick={issueLink}><Truncate text={tt('approvalTask.makeASecureLink')} /></button>}
            </div>
            {made && d.canAct && d.link.eligible && (
              <p role="status" className="notice" data-testid="at-link">{tt('approvalTask.openThisOnYour', { expiryMinutes: d.link.expiryMinutes ?? '' })}{made.reauthRequired ? " " + tt('approvalTask.andAsksYouTo') : ''}: <code>{window.location.origin}{made.url}</code></p>
            )}
          </header>
          {notice && <p role="status" className="notice" data-testid="at-notice">{notice} <Link to="/approvals"><Truncate text={tt('approvalTask.backToMyApprovals')} /></Link></p>}
          {error && <div role="alert" className="state state-error"><p>{error.form}</p>{error.correlationId && <p className="muted small">{tt('approvalTask.correlationId')}{' '}<code>{error.correlationId}</code></p>}</div>}
          {decided && <p className="notice" role="note" data-testid="at-readonly">{d.whyNot ?? tt('approvalTask.youCannotDecideThis')}</p>}
          <div role="tablist" aria-label={tt('approvalTask.taskSections')} className="op-tabs">
            {TABS.map(([k, l], index) => <button key={k} type="button" role="tab" id={`at-tab-${k}`} aria-selected={tab === k} aria-controls="at-panel" tabIndex={tab === k ? 0 : -1} onKeyDown={(e) => moveTab(e, index)} className={tab === k ? 'op-tab is-active' : 'op-tab'} onClick={() => setTab(k)}><Truncate text={tt(l)} /></button>)}
          </div>
          <div id="at-panel" tabIndex={0} role="tabpanel" aria-labelledby={`at-tab-${tab}`}>
            {tab === 'evidence' && <Evidence data={d} />}
            {tab === 'document' && (d.summary ? (
              <>
                <dl className="kv">{d.summary.fields.map((f) => <div key={f.label}><dt><Truncate text={f.label} lines={2} /></dt><dd className={f.format === 'inr' ? 'eng-amount' : undefined}>{show(f.value, f.format, tt)}</dd></div>)}</dl>
                {d.summary.lines && d.summary.lines.rows.length > 0 && (
                  <EvidenceTable title={tt('approvalTask.lines')} data={d.summary.lines}>
                    {(r, i) => <tr key={i}>{d.summary.lines.columns.map((c) => <td data-label={c.label} key={c.key}>{show(r[c.key], c.format, tt)}</td>)}</tr>}
                  </EvidenceTable>
                )}
              </>
            ) : <EmptyState compact title={tt('approvalTask.noSummary')} message={tt('engMessage.theModuleThatOwnsThisDocument')} />)}
            {tab === 'history' && !wf.isError && (wf.data ? (
              <ol className="wf-timeline" aria-label={tt('approvalTask.history')}>{wf.data.history.map((h) => <li key={h.id}><strong>{eventLabels[h.event] ?? h.event}</strong>{h.step ? ` · ${h.step}` : ''} <span className="muted small">{h.actor} · {formatDateTime(h.at)}</span>{h.comment && <><br />{h.comment}</>}</li>)}</ol>
            ) : <Skeleton label={tt('approvalTask.loadingTheHistory')} rows={2} />)}
            {tab === 'attachments' && !wf.isError && (wf.data ? (
              wf.data.tasks.filter((t) => t.attachments.length > 0).length === 0 ? <EmptyState compact title={tt('approvalTask.noAttachments')} message={tt('engMessage.filesAnApproverAddsToA')} /> :
                <ul className="lp-list">{wf.data.tasks.filter((t) => t.attachments.length).map((t) => <li key={t.id}><strong>{t.step}</strong><AttachmentList entity="wf_task" entityId={t.id} /></li>)}</ul>
            ) : <Skeleton label={tt('approvalTask.loadingTheAttachments')} rows={2} />)}
          </div>
          <h2><Truncate text={tt('approvalTask.yourDecision')} lines={2} /></h2>
          {wf.isError ? <ErrorState title={tt('approvalTask.theTaskCouldNot')} error={wf.error} onRetry={() => wf.refetch()} /> : wf.data ? (
            <ul className="lp-list" aria-label={tt('approvalTask.decision')}>
              <TaskCard task={wf.data.tasks.find((t) => t.id === taskId) ?? d.task} wf={wf.data} step={wf.data.steps.find((s) => s.code === d.task.step)} onDone={(m) => { setNotice(m); setError(null); ev.refetch(); wf.refetch(); }} onError={setError} />
            </ul>
          ) : <Skeleton label={tt('approvalTask.loadingTheDecisionForm')} rows={2} />}
        </>
      )}
    </section>
  );
}
