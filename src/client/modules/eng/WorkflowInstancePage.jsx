import { useEngLabels } from './useEngLabels.js';
import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import { useLiveRefresh } from '../../platform/realtime/socket.js';
import { useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ConfirmDialog } from '../../platform/feedback/Dialogs.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import StepDiagram from '../../platform/workflow/StepDiagram.jsx';
import { findDocument, useAct, useAssign, useDocTypes, useInstance, useInstanceAction, useTasks } from '../../platform/workflow/api.js';
import { AttachmentList, FileUploader } from '../core/components/Attachments.jsx';
import { Link, errorInfo, navigateTo, useOneAtATime, usePageTitle } from '../core/pages/ui.jsx';
import { EVENT, INST_STATUS, TASK_STATUS, useSearch } from './common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Workflow Instance (part 04.01, section 7.3): one document's approval as an Object Page. Header with the document, status and the actions this person may
// take; tabs for the steps and tasks (where the decisions are taken), the timeline, attachments, related documents and details. Every document's
// Approvals tab links here.
const TABS = [['steps', 'engTab.stepsandtasks'], ['timeline', 'engTab.timeline'], ['attachments', 'engTab.attachments'], ['related', 'engTab.related'], ['details', 'engTab.details']];

export function TaskCard({ task, wf, step, onDone, onError }) {
  const t = useT('eng');
  const taskStatusLabels = useEngLabels(TASK_STATUS);
  const act = useAct();
  const assign = useAssign();
  const [comment, setComment] = useState('');
  const [delegateTo, setDelegateTo] = useState('');
  const [returnTo, setReturnTo] = useState('originator');
  const [checked, setChecked] = useState([]);
  const [assignee, setAssignee] = useState('');
  const earlier = wf.steps.slice(0, wf.steps.findIndex((s) => s.code === task.step));
  const once = useOneAtATime();
  const go = once(async (action, extra = {}) => {
    try {
      const r = await act.mutateAsync({ taskId: task.id, action, comment: comment || undefined, version: task.version, ...extra });
      setComment('');
      setChecked([]);
      onDone(`Done: ${action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : action === 'return' ? 'returned' : action === 'clarify' ? 'question asked' : action === 'answer' ? 'answer sent' : 'delegated'}.`, r);
    } catch (err) { onError(errorInfo(err)); }
  });
  const open = task.status === 'OPEN';
  return (
    <li className="card" data-testid={`wf-task-${task.id}`}>
      <p><strong>{step?.name ?? task.step}</strong> · {task.assigneeUser ?? task.assigneeRole?.replace(/\|/g, ' or ') ?? t('workflowInstance.nobodyYet')} · <StatusBadge status={taskStatusLabels[task.status][0]} label={taskStatusLabels[task.status][1]} />
        {task.overdue && <> · <span className="field-error">{t('workflowInstance.overdue')}</span></>}{task.clarification === 'ASKED' && <> · <StatusBadge status="returned" label={t('workflowInstance.questionWaiting')} /></>}</p>
      <p className="muted small">{task.dueAt && open ? t('engDetail.due', { a: formatDateTime(task.dueAt) }) : ''}{task.delegatedFrom ? t('engDetail.from', { a: task.delegatedFrom }) : ''}{task.onBehalfOf ? t('engDetail.instead', { a: task.onBehalfOf }) : ''}{task.escalatedAt ? " " + t('workflowInstance.escalated') : ''}</p>
      {task.action && <p>{task.action === 'approve' ? t('workflowInstance.approved') : task.action === 'reject' ? t('workflowInstance.rejected') : t('workflowInstance.returned')} {formatDateTime(task.actedAt)}{task.comment ? `: ${task.comment}` : ''}</p>}
      {task.status === 'ADMIN_QUEUE' && (
        <>
          <p role="note" className="notice">{t('workflowInstance.noEligibleApproverWas')}</p>
          {wf.actions.assign && (
            <form className="wf-inline" onSubmit={(e) => { e.preventDefault(); assign.mutate({ taskId: task.id, user: assignee }, { onSuccess: () => onDone(t('engMessage.assigned')), onError: (er) => onError(errorInfo(er)) }); }}>
              <label className="field"><span>{t('workflowInstance.assignToUserName')}</span><input value={assignee} onChange={(e) => setAssignee(e.target.value)} required maxLength={60} /></label>
              <button type="submit" className="btn btn-primary" disabled={assign.isPending}><Truncate text={t('workflowInstance.assign')} /></button>
            </form>
          )}
        </>
      )}
      {open && task.canAnswer && (
        <form onSubmit={(e) => { e.preventDefault(); go('answer'); }}>
          <label className="field"><span>{t('workflowInstance.answerTheQuestion')}</span><textarea rows="2" value={comment} onChange={(e) => setComment(e.target.value)} required minLength={5} maxLength={2000} /></label>
          <button type="submit" className="btn btn-primary" disabled={act.isPending}><Truncate text={t('workflowInstance.sendTheAnswer')} /></button>
        </form>
      )}
      {open && task.canAct && (
        <form onSubmit={(e) => e.preventDefault()} aria-label={t('engDetail.decide', { a: step?.name ?? task.step })}>
          {step?.checklist?.length > 0 && (
            <fieldset><legend>{t('workflowInstance.checklist')}</legend>
              {step.checklist.map((c) => <label key={c} className="check"><input type="checkbox" checked={checked.includes(c)} onChange={(e) => setChecked(e.target.checked ? [...checked, c] : checked.filter((x) => x !== c))} /> {c}</label>)}
            </fieldset>
          )}
          <label className="field"><span>{t('workflowInstance.comment')}{step?.requireAttachment ? '' : " " + t('workflowInstance.neededToRejectReturn')}</span><textarea rows="2" value={comment} maxLength={2000} onChange={(e) => setComment(e.target.value)} /></label>
          <details><summary>{step?.requireAttachment ? t('workflowInstance.attachTheFileThis') : t('workflowInstance.attachAFile')}</summary>
            <FileUploader entity="wf_task" entityId={task.id} />
          </details>
          <ActionBar>
            <button type="button" className="btn btn-primary" disabled={act.isPending} onClick={() => go('approve', { checked })}><Truncate text={t('workflowInstance.approve')} /></button>
            <button type="button" className="btn btn-danger" disabled={act.isPending} onClick={() => go('reject')}><Truncate text={t('workflowInstance.reject')} /></button>
            <button type="button" className="btn" disabled={act.isPending} onClick={() => go('clarify')}><Truncate text={t('workflowInstance.askAQuestion')} /></button>
          </ActionBar>
          <div className="wf-inline">
            <label className="field"><span>{t('workflowInstance.returnTo')}</span><select value={returnTo} onChange={(e) => setReturnTo(e.target.value)}><option value="originator">{t('workflowInstance.thePersonWhoRaised')}</option>{earlier.map((s) => <option key={s.code} value={s.code}>{t('workflowInstance.step', { name: s.name ?? '' })}</option>)}</select></label>
            <button type="button" className="btn" disabled={act.isPending} onClick={() => go('return', { returnToStep: returnTo })}><Truncate text={t('workflowInstance.return')} /></button>
          </div>
          <div className="wf-inline">
            <label className="field"><span>{t('workflowInstance.delegateToUserName')}</span><input value={delegateTo} maxLength={60} onChange={(e) => setDelegateTo(e.target.value)} /></label>
            <button type="button" className="btn" disabled={act.isPending || !delegateTo} onClick={() => go('delegate', { delegateTo })}><Truncate text={t('workflowInstance.delegate')} /></button>
          </div>
        </form>
      )}
      {open && !task.canAct && !task.canAnswer && task.whyNot && <p className="muted small">{task.whyNot}</p>}
    </li>
  );
}

function Lookup() {
  const tt = useT('eng');
  const instStatusLabels = useEngLabels(INST_STATUS);
  const types = useDocTypes();
  const mine = useTasks('assigned');
  const started = useTasks('started');
  const [form, setForm] = useState({ docType: '', docId: '' });
  const [error, setError] = useState(null);
  const [opening, setOpening] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    setError(null);
    setOpening(true);
    try {
      const record = await findDocument(form.docType, form.docId.trim());
      if (record) navigateTo(`/workflow/instance?id=${record.id}`, { force: true });
      else setError(tt('workflowInstance.notSubmitted'));
    } catch (err) {
      setError(errorInfo(err).form);
    } finally {
      setOpening(false);
    }
  };
  return (
    <>
      <p className="muted">{tt('workflowInstance.openTheApprovalOf')}</p>
      <form className="srch-form" onSubmit={submit} aria-label={tt('workflowInstance.findAnApproval')}>
        <label className="field"><span>{tt('workflowInstance.documentType')}</span><select disabled={opening} value={form.docType} required onChange={(e) => setForm({ ...form, docType: e.target.value })}><option value="">{tt('workflowInstance.choose')}</option>{(types.data ?? []).map((t) => <option key={t.docType} value={t.docType}>{t.label}</option>)}</select></label>
        <label className="field"><span>{tt('workflowInstance.documentId')}</span><input disabled={opening} value={form.docId} required maxLength={60} onChange={(e) => setForm({ ...form, docId: e.target.value })} /></label>
        <button type="submit" className="btn btn-primary" disabled={opening}><Truncate text={opening ? tt('workflowInstance.opening') : tt('workflowInstance.open')} /></button>
      </form>
      {types.isError && <ErrorState error={types.error} onRetry={() => types.refetch()} />}
      {error && <p role="alert" className="error">{error}</p>}
      <h2><Truncate text={tt('workflowInstance.waitingForMyDecision')} lines={2} /></h2>
      {mine.isError ? <ErrorState error={mine.error} onRetry={() => mine.refetch()} /> : mine.isPending ? <Skeleton label={tt('workflowInstance.loadingMyTasks')} rows={2} /> : mine.data?.rows.length ? (
        <ul className="lp-list" data-testid="wf-my-tasks">{mine.data.rows.map((t) => <li key={t.id}><Link to={`/workflow/instance?id=${t.instance.id}`}>{t.instance.docLabel} {t.instance.docRef ?? t.instance.docId}</Link> <span className="muted small">{tt('workflowInstance.due', { step: t.step ?? '' })}{' '}{t.dueAt ? formatDateTime(t.dueAt) : tt('workflowInstance.whenPossible')}</span></li>)}</ul>
      ) : <EmptyState compact title={tt('workflowInstance.nothingIsWaitingFor')} message={tt('engMessage.tasksAppearHereWhenADocument')} />}
      <h2><Truncate text={tt('workflowInstance.documentsIRaised')} lines={2} /></h2>
      {started.isError ? <ErrorState error={started.error} onRetry={() => started.refetch()} /> : started.isPending ? <Skeleton label={tt('workflowInstance.documentsIRaised')} rows={2} /> : started.data?.rows.length ? <ul className="lp-list">{started.data.rows.map((i) => <li key={i.id}><Link to={`/workflow/instance?id=${i.id}`}>{i.docLabel} {i.docRef ?? i.docId}</Link> <StatusBadge status={instStatusLabels[i.status][0]} label={instStatusLabels[i.status][1]} /></li>)}</ul> : <p className="muted">{tt('workflowInstance.youHaveNotSubmitted')}</p>}
    </>
  );
}

export default function WorkflowInstancePage() {
  const tt = useT('eng');
  const instStatusLabels = useEngLabels(INST_STATUS);
  const eventLabels = useEngLabels(EVENT);
  usePageTitle(tt('workflowInstance.workflowInstance'));
  const id = Number(useSearch().get('id')) || null;
  const query = useInstance(id);
  useLiveRefresh(id ? [`record:workflow_instance:${id}`] : [], [['workflow']]);
  const action = useInstanceAction();
  const [tab, setTab] = useState('steps');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(null);
  const [dialog, setDialog] = useState(null);
  const wf = query.data;
  const done = (message) => { setNotice(message); setError(null); };
  if (!id) return <section className="eng-workspace" aria-labelledby="wi-title" data-testid="workflow-instance"><PageHeader id="wi-title" title={tt('workflowInstance.workflowInstance')} /><Lookup /></section>;
  if (query.error?.status === 404) return <section className="eng-workspace" aria-labelledby="wi-title"><PageHeader id="wi-title" title={tt('workflowInstance.workflowInstance')} /><EmptyState title={tt('workflowInstance.thisApprovalWasNot')} message={tt('engMessage.itDoesNotExistOrYou')} action={{ label: tt('engDetail.backToApprovals'), onClick: () => navigateTo('/workflow/instance') }} /></section>;
  if (query.error?.status === 403) return <NoPermission what={tt('engWhat.thisApproval')} permission="eng.workflow.view" />;
  const run = (name, body = {}) => action.mutateAsync({ id, action: name, ...body }).then(() => done({ withdraw: tt('engMessage.withdraw'), cancel: tt('engMessage.cancel'), resubmit: tt('engMessage.resubmit'), watch: tt('engMessage.watch'), unwatch: tt('engMessage.unwatch') }[name])).catch((e) => { setError(errorInfo(e)); throw e; });
  const attachments = wf?.tasks.filter((t) => !t.superseded) ?? [];
  return (
    <section className="eng-workspace" aria-labelledby="wi-title" data-testid="workflow-instance">
      <PageHeader id="wi-title" title={tt('workflowInstance.workflowInstance')} />
      {query.isPending && <Skeleton label={tt('workflowInstance.loadingTheApproval')} rows={4} />}
      {query.isError && ![403, 404].includes(query.error?.status) && <ErrorState title={tt('workflowInstance.theApprovalCouldNot')} error={query.error} onRetry={() => query.refetch()} />}
      {wf && (
        <>
          <header className="card">
            <h2>{wf.docLabel} {wf.docRef ?? wf.docId}{wf.title ? `: ${wf.title}` : ''}</h2>
            <p><StatusBadge status={instStatusLabels[wf.status][0]} label={instStatusLabels[wf.status][1]} data-testid="wi-status" />{wf.needsAdmin && <> · <StatusBadge status="returned" label={tt('workflowInstance.waitingForAnAdministrator')} /></>}</p>
            <ul className="srch-meta" aria-label={tt('workflowInstance.keyFacts')}>
              <li>{tt('workflowInstance.raisedBy')}{' '}<strong>{wf.submittedBy}</strong>{' '}{tt('workflowInstance.on', { submittedAt: formatDateTime(wf.submittedAt) })}</li><li>{tt('workflowInstance.definitionVersion')}{' '}<strong>{wf.definitionVersion}</strong></li><li>{tt('workflowInstance.round')}{' '}<strong>{wf.cycle}</strong></li>
              {wf.currentStep && wf.status === 'RUNNING' && <li>{tt('workflowInstance.atStep')}{' '}<strong>{wf.steps.find((s) => s.code === wf.currentStep)?.name ?? wf.currentStep}</strong></li>}
              {wf.completedAt && <li>{tt('workflowInstance.finished', { completedAt: formatDateTime(wf.completedAt) })}</li>}
            </ul>
            <div className="actions">
              {wf.route && <Link to={wf.route}><Truncate text={tt('workflowInstance.openTheDocument')} /></Link>}
              {wf.actions.withdraw && <button type="button" className="btn" onClick={() => setDialog('withdraw')}><Truncate text={tt('workflowInstance.withdraw')} /></button>}
              {wf.actions.resubmit && <button type="button" className="btn btn-primary" onClick={() => setDialog('resubmit')}><Truncate text={tt('workflowInstance.resubmit')} /></button>}
              {wf.actions.cancel && <button type="button" className="btn btn-danger" onClick={() => setDialog('cancel')}><Truncate text={tt('workflowInstance.cancelTheApproval')} /></button>}
              <button type="button" className="btn" disabled={action.isPending} onClick={() => run(wf.watching ? 'unwatch' : 'watch').catch(() => {})}><Truncate text={wf.watching ? tt('workflowInstance.stopWatching') : tt('workflowInstance.watch')} /></button>
            </div>
          </header>
          {notice && <p role="status" className="notice" data-testid="wi-notice">{notice}</p>}
          {error && <div role="alert" className="state state-error"><p>{error.form}</p>{Object.keys(error.fields ?? {}).length > 0 && <ul>{Object.entries(error.fields).map(([field, message]) => <li key={field}>{field} · {message}</li>)}</ul>}{error.correlationId && <p className="muted small">{tt('workflowInstance.correlationId')}{' '}<code>{error.correlationId}</code></p>}</div>}
          <div role="tablist" aria-label={tt('workflowInstance.approvalSections')} className="op-tabs">
            {TABS.map(([k, l]) => <button key={k} type="button" role="tab" id={`wi-tab-${k}`} aria-selected={tab === k} className={tab === k ? 'op-tab is-active' : 'op-tab'} onClick={() => setTab(k)}><Truncate text={tt(l)} /></button>)}
          </div>
          <div role="tabpanel" aria-labelledby={`wi-tab-${tab}`}>
            {tab === 'steps' && (
              <>
                <StepDiagram steps={wf.steps} label={tt('workflowInstance.stepsOfThisApproval')} />
                <h3><Truncate text={tt('workflowInstance.tasks')} lines={2} /></h3>
                <ul className="lp-list" aria-label={tt('workflowInstance.tasks')}>
                  {wf.tasks.filter((t) => !t.superseded).map((t) => <TaskCard key={t.id} task={t} wf={wf} step={wf.steps.find((s) => s.code === t.step)} onDone={done} onError={setError} />)}
                </ul>
                {wf.tasks.some((t) => t.superseded) && <p className="muted small">{tt('workflowInstance.taskSOfEarlier', { nCount: wf.tasks.filter((t) => t.superseded).length ?? '' })}</p>}
              </>
            )}
            {tab === 'timeline' && (
              <ol className="wf-timeline" aria-label={tt('workflowInstance.timeline')} data-testid="wi-timeline">
                {wf.history.map((h) => (
                  <li key={h.id}><strong>{eventLabels[h.event] ?? h.event}</strong>{h.step ? ` · ${wf.steps.find((s) => s.code === h.step)?.name ?? h.step}` : ''} <span className="muted small">{h.actor} · {formatDateTime(h.at)}{' '}{tt('workflowInstance.round2', { cycle: h.cycle ?? '' })}</span>{h.comment && <><br />{h.comment}</>}</li>
                ))}
              </ol>
            )}
            {tab === 'attachments' && (
              attachments.every((t) => t.attachments.length === 0) ? <EmptyState compact title={tt('workflowInstance.noAttachments')} message={tt('engMessage.filesAnApproverAttachesToA')} /> : (
                <ul className="lp-list">{attachments.filter((t) => t.attachments.length).map((t) => <li key={t.id}><strong>{wf.steps.find((s) => s.code === t.step)?.name}</strong><AttachmentList entity="wf_task" entityId={t.id} /></li>)}</ul>
              )
            )}
            {tab === 'related' && (
              <ul className="lp-list">
                {wf.route && <li>{tt('workflowInstance.theDocument')}{' '}<Link to={wf.route}>{wf.docRef ?? wf.docId}</Link></li>}
                {wf.previous && <li>{tt('workflowInstance.amends')}{' '}<Link to={`/workflow/instance?id=${wf.previous.id}`}>{wf.previous.docRef ?? wf.previous.docId}</Link> ({instStatusLabels[wf.previous.status][1]})</li>}
                {wf.amendments.map((a) => <li key={a.id}>{tt('workflowInstance.amendedBy')}{' '}<Link to={`/workflow/instance?id=${a.id}`}>{a.docRef ?? a.docId}</Link> ({instStatusLabels[a.status][1]})</li>)}
                <li>{tt('workflowInstance.definition')}{' '}<Link to={`/admin/workflows/editor?id=${wf.definitionId}`}><Truncate text={tt('workflowInstance.version', { definitionVersion: wf.definitionVersion ?? '' })} /></Link></li>
                {!wf.previous && wf.amendments.length === 0 && <li className="muted">{tt('workflowInstance.noAmendmentIsLinked')}</li>}
              </ul>
            )}
            {tab === 'details' && (
              <dl className="kv"><dt><Truncate text={tt('workflowInstance.documentType')} lines={2} /></dt><dd>{wf.docType}</dd><dt><Truncate text={tt('workflowInstance.documentId')} lines={2} /></dt><dd>{wf.docId}</dd><dt><Truncate text={tt('workflowInstance.watching')} lines={2} /></dt><dd>{wf.watchers.join(', ') || tt('workflowInstance.nobody')}</dd><dt><Truncate text={tt('workflowInstance.resubmissionRestarts')} lines={2} /></dt><dd>{wf.settings.resubmit === 'first' ? tt('workflowInstance.fromTheFirstStep') : tt('workflowInstance.fromTheStepThat')}</dd>
                {Object.entries(wf.context).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{String(v)}</dd></div>)}</dl>
            )}
          </div>
        </>
      )}
      <ConfirmDialog open={dialog === 'withdraw'} title={tt('workflowInstance.withdrawThisDocument')} text={tt('engText.nobodyHasActedOnItYet')} confirmLabel={tt('engConfirmLabel.withdraw')} commentOptional onConfirm={({ reason } = {}) => run('withdraw', { comment: reason || undefined }).then(() => setDialog(null))} onCancel={() => setDialog(null)} />
      <ConfirmDialog open={dialog === 'resubmit'} title={tt('workflowInstance.resubmitThisDocument')} text={tt('engText.itGoesBackIntoApprovalThe')} confirmLabel={tt('engConfirmLabel.resubmit')} commentOptional onConfirm={({ reason } = {}) => run('resubmit', { comment: reason || undefined }).then(() => setDialog(null))} onCancel={() => setDialog(null)} />
      <ConfirmDialog open={dialog === 'cancel'} title={tt('workflowInstance.cancelThisApproval')} text={tt('engText.theDocumentIsClosedSayWhy')} confirmLabel={tt('engConfirmLabel.cancelTheApproval')} danger reasonFor="cancel" onConfirm={({ reason }) => run('cancel', { reason }).then(() => setDialog(null))} onCancel={() => setDialog(null)} />
    </section>
  );
}
