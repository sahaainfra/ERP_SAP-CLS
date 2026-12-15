import { useEngLabels } from './useEngLabels.js';
import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import { useEffect, useRef, useState } from 'react';
import './TaskPage.css';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate, formatDateTime } from '../../platform/format.js';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { useUnsavedGuard } from '../../platform/forms/guard.js';
import { ErrorSummary } from '../../platform/forms/layout.jsx';
import { fieldId } from '../../platform/forms/useForm.js';
import { useTask, useTaskAct, useTaskChecklist, useTaskComment, useTaskDepend, useTaskPeople, useUpdateTask } from '../../platform/tasks/api.js';
import { AttachmentList, FileUploader } from '../core/components/Attachments.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from './common.js';
import { ACTION_LABEL, NEEDS_REASON, ORIGIN, PRIORITY, STATUS, taskLink } from './tasks-common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Task (part 04.08, section 7.2): one task as an Object Page. The header says where it stands and offers what this person may do next; the tabs hold the details (and how an instruction was routed),
// the checklist, the evidence, what it depends on, the discussion and the history with its escalations. A task that needs evidence does not close without a file; one that needs
// verification does not close before the person who gave it has checked it.
const TABS = [['details', 'engTab.details'], ['checklist', 'engTab.checklist'], ['evidence', 'engTab.evidence'], ['depends', 'engTab.dependencies'], ['discussion', 'engTab.discussion'], ['history', 'engTab.history']];
const ORDER = ['accept', 'start', 'unblock', 'complete', 'verify', 'close', 'block', 'reopen', 'cancel'];

const editable = (t) => ({ title: t.title, description: t.description ?? '', priority: t.priority, dueDate: t.dueDate ?? '' });

function Details({ t, edit, onCancel, onSave, saving, saveError, onReload, reloaded }) {
  const tt = useT('eng');
  const priorityLabels = useEngLabels(PRIORITY);
  const originLabels = useEngLabels(ORIGIN);
  const [form, setForm] = useState(() => editable(t));
  const [base, setBase] = useState(() => editable(t));
  const [invalid, setInvalid] = useState(null);
  const [people, setPeople] = useState({ assignee: '', watcher: '' });
  const peopleMut = useTaskPeople();
  const [perr, setPerr] = useState(null);
  // Outside the edit the form follows the task. While editing, a newer version (loaded after a conflict) fills only the fields the person has not changed.
  useEffect(() => {
    const next = editable(t);
    if (!edit) { setForm(next); setInvalid(null); } else setForm((f) => Object.fromEntries(Object.keys(next).map((k) => [k, f[k] === base[k] ? next[k] : f[k]])));
    setBase(next);
  }, [t.version, edit]);
  useUnsavedGuard(edit && Object.keys(base).some((k) => form[k] !== base[k]));
  const check = (f) => {
    const fields = {};
    if (f.title.trim().length < 3) fields.title = tt('task.titleTooShort');
    if (t.dueDate && !f.dueDate) fields.dueDate = tt('task.dueDateCannotBeRemoved');
    else if (f.dueDate && t.startDate && f.dueDate < t.startDate) fields.dueDate = tt('task.dueBeforeStart');
    return fields;
  };
  const submit = (e) => {
    e.preventDefault();
    const fields = check(form);
    if (Object.keys(fields).length) { setInvalid({ fields }); return; }
    setInvalid(null);
    onSave({ id: t.id, ...form, dueDate: form.dueDate || undefined, version: t.version });
  };
  const shown = invalid ?? saveError;
  const label = { title: tt('task.title'), description: tt('task.description'), priority: tt('task.priority'), dueDate: tt('task.dueDate') };
  const addPerson = (role, user) => {
    setPerr(null);
    const now = role === 'assignee' ? t.assignees.map((a) => a.user) : t.watchers;
    if (!user || now.includes(user)) return;
    peopleMut.mutate({ id: t.id, [role === 'assignee' ? 'assignees' : 'watchers']: [...now, user] }, { onError: (e) => setPerr(errorInfo(e)) });
  };
  const removePerson = (role, user) => {
    setPerr(null);
    if (peopleMut.isPending) return;
    const now = role === 'assignee' ? t.assignees.map((a) => a.user) : t.watchers;
    const next = now.filter((u) => u !== user);
    if (role === 'assignee' && next.length === 0) { setPerr({ form: tt('task.needAssignee') }); return; }
    peopleMut.mutate({ id: t.id, [role === 'assignee' ? 'assignees' : 'watchers']: next }, { onError: (e) => setPerr(errorInfo(e)) });
  };
  return (
    <div data-testid="task-details">
      {edit ? (
        <form className="form-grid" aria-label={tt('task.changeTheTask')} noValidate onSubmit={submit}>
          <ErrorSummary formError={shown?.form ? shown : null} errors={shown?.fields} labelOf={(k) => label[k] ?? k} />
          {shown?.conflict && <div className="actions"><button type="button" className="btn" onClick={onReload}><Truncate text={tt('task.loadTheLatestVersion')} /></button></div>}
          {reloaded && !shown && <p role="status" className="notice" data-testid="task-reloaded">{tt('task.latestVersionLoaded')}</p>}
          <Field label={tt('task.title')} name="title" error={shown}><input id={fieldId('title')} value={form.title} maxLength={200} required onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
          <Field label={tt('task.description')} name="description" error={shown}><textarea id={fieldId('description')} rows="4" value={form.description} maxLength={4000} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
          <div className="wf-inline">
            <Field label={tt('task.priority')} name="priority" error={shown}><select id={fieldId('priority')} value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>{Object.entries(priorityLabels).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label={tt('task.dueDate')} name="dueDate" error={shown}><input id={fieldId('dueDate')} type="date" value={form.dueDate} min={t.startDate ?? undefined} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} /></Field>
          </div>
          <ActionBar><button type="submit" className="btn btn-primary" disabled={saving}><Truncate text={saving ? tt('task.saving') : tt('task.save')} /></button><button type="button" className="btn" onClick={onCancel}><Truncate text={tt('task.cancel')} /></button></ActionBar>
        </form>
      ) : (
        <dl className="kv">
          <dt><Truncate text={tt('task.description')} lines={2} /></dt><dd>{t.description || <span className="muted">{tt('task.none')}</span>}</dd>
          <dt><Truncate text={tt('task.record')} lines={2} /></dt><dd>{t.entityLabel ? `${t.entityLabel}` : t.entity ? `${t.entity} ${t.entityId}` : <span className="muted">{tt('task.notLinkedToA')}</span>}</dd>
          <dt><Truncate text={tt('task.givenBy')} lines={2} /></dt><dd>{t.assigner}</dd>
          <dt><Truncate text={tt('task.dates')} lines={2} /></dt><dd>{t.startDate ? `from ${formatDate(t.startDate)} ` : ''}{t.dueDate ? `due ${formatDate(t.dueDate)}` : tt('task.noDueDate')}</dd>
          <dt><Truncate text={tt('task.howItStarted')} lines={2} /></dt><dd>{originLabels[t.origin]}{t.topicCode ? ` (topic ${t.topicCode})` : ''}</dd>
          {t.recurrence && <><dt><Truncate text={tt('task.repeats')} lines={2} /></dt><dd data-testid="task-recurrence">{tt('task.every')}{' '}{t.recurrence.interval > 1 ? `${t.recurrence.interval} ` : ''}{({ DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month' })[t.recurrence.freq]}{t.recurrence.interval > 1 ? 's' : ''}{t.recurrence.until ? tt('engDetail.until', { a: formatDate(t.recurrence.until) }) : ''}</dd></>}
          <dt><Truncate text={tt('task.needs')} lines={2} /></dt><dd>{[t.requiresAcceptance && 'acceptance', t.requiresEvidence && 'evidence', t.requiresVerification && 'verification'].filter(Boolean).join(', ') || tt('task.nothingMoreThanDoing')}</dd>
          {t.blockedReason && <><dt><Truncate text={tt('task.blockedBecause')} lines={2} /></dt><dd data-testid="task-blocked">{t.blockedReason}</dd></>}
        </dl>
      )}
      {t.routing && (
        <section className="card" aria-label={tt('task.howThisInstructionWas')} data-testid="task-routing">
          <h3><Truncate text={tt('task.howItWasRouted')} lines={2} /></h3>
          <p>{tt('task.department')}{' '}<strong>{t.routing.department ?? '—'}</strong>{tt('task.role')}{' '}<strong>{t.routing.role ?? '—'}</strong>{tt('task.person')}{' '}<strong>{t.routing.employee}</strong>{t.routing.failed ? <span className="error small">{' '}{tt('task.theMatrixHadNo', { failed: t.routing.failed ?? '' })})</span> : null}</p>
          <ol>{t.routing.trail.map((x, i) => <li key={i} className="small">{x}</li>)}</ol>
        </section>
      )}
      <section aria-label={tt('task.people')} data-testid="task-people">
        <h3><Truncate text={tt('task.people')} lines={2} /></h3>
        {perr?.form && <p role="alert" className="error">{perr.form}</p>}
        <p>{tt('task.doingIt')}{' '}{t.assignees.map((a) => <span key={a.user} className="chip">{a.user}{a.acceptedAt ? " " + tt('task.accepted') : ''}{t.canEdit && <button type="button" className="btn btn-small" aria-label={tt('engDetail.remove', { a: a.user })} disabled={peopleMut.isPending} onClick={() => removePerson('assignee', a.user)}>×</button>}</span>)}</p>
        <p>{tt('task.watching')}{' '}{t.watchers.length ? t.watchers.map((u) => <span key={u} className="chip">{u}{t.canEdit && <button type="button" className="btn btn-small" aria-label={tt('engDetail.stopWatching', { a: u })} disabled={peopleMut.isPending} onClick={() => removePerson('watcher', u)}>×</button>}</span>) : <span className="muted">{tt('task.nobody')}</span>}</p>
        {t.canEdit && <div className="wf-inline">
          <LookupField id="tk-add-assignee" label={tt('task.giveItTo')} lookup="iam/users" valueKey="code" value={people.assignee} onChange={(v) => setPeople({ ...people, assignee: v })} onPick={(row) => { if (row) { addPerson('assignee', row.code); setPeople({ ...people, assignee: '' }); } }} />
          <LookupField id="tk-add-watcher" label={tt('task.addAWatcher')} lookup="iam/users" valueKey="code" value={people.watcher} onChange={(v) => setPeople({ ...people, watcher: v })} onPick={(row) => { if (row) { addPerson('watcher', row.code); setPeople({ ...people, watcher: '' }); } }} />
        </div>}
      </section>
    </div>
  );
}

export default function TaskPage() {
  const tt = useT('eng');
  const actionLabelLabels = useEngLabels(ACTION_LABEL);
  const statusLabels = useEngLabels(STATUS);
  const priorityLabels = useEngLabels(PRIORITY);
  usePageTitle(tt('task.task'));
  const id = Number(useSearch().get('id')) || null;
  const q = useTask(id);
  const act = useTaskAct();
  const update = useUpdateTask();
  const comment = useTaskComment();
  const checklist = useTaskChecklist();
  const depend = useTaskDepend();
  const [tab, setTab] = useState('details');
  const [edit, setEdit] = useState(false);
  const [asking, setAsking] = useState(null);
  const [reason, setReason] = useState('');
  const [text, setText] = useState('');
  const [item, setItem] = useState('');
  const [dep, setDep] = useState('');
  const [error, setError] = useState(null); // the header's actions
  const [saveError, setSaveError] = useState(null); // the change form
  const [secErr, setSecErr] = useState(null); // { at: 'checklist' | 'depends' | 'discussion', info }: an error stays with its section
  const [reloaded, setReloaded] = useState(false);
  const [notice, setNotice] = useState('');
  const [uploaded, setUploaded] = useState(0);
  const busy = useRef(new Set()); // a second press while the first request is out sends nothing (each request carries its own idempotency key)
  if (!id) return <section className="eng-workspace" aria-labelledby="tk-title"><PageHeader id="tk-title" title={tt('task.task')} /><EmptyState title={tt('task.noTaskChosen')} message={tt('engMessage.openATaskFromMyTasks')} action={{ label: tt('engDetail.openTasks'), onClick: () => navigateTo('/tasks') }} /></section>;
  if (q.error?.status === 404) return <section className="eng-workspace" aria-labelledby="tk-title"><PageHeader id="tk-title" title={tt('task.task')} /><EmptyState title={tt('task.thisTaskWasNot')} message={tt('engMessage.itDoesNotExistOrYou')} action={{ label: tt('engDetail.openTasks'), onClick: () => navigateTo('/tasks') }} /></section>;
  const t = q.data;
  const once = (key, mut, vars, { onSuccess, onError }) => {
    if (busy.current.has(key)) return;
    busy.current.add(key);
    mut.mutate(vars, { onSuccess, onError, onSettled: () => busy.current.delete(key) });
  };
  const run = (action, why) => {
    setError(null);
    once('act', act, { id, action, reason: why }, { onSuccess: (r) => { setAsking(null); setReason(''); setNotice(r.warnings?.length ? `Done. Note: ${r.warnings.join(' ')}` : `${actionLabelLabels[action]}: done.`); }, onError: (e) => { setNotice(''); setError(errorInfo(e)); } });
  };
  const wrap = (at, mut, vars, ok) => { setSecErr(null); once(at, mut, vars, { onSuccess: ok, onError: (e) => setSecErr({ at, info: errorInfo(e) }) }); };
  const errOf = (at) => (secErr?.at === at ? secErr.info : null);
  const sectionAlert = (at) => errOf(at)?.form && <p role="alert" className="error">{errOf(at).form}</p>;
  const closeEdit = () => { setEdit(false); setSaveError(null); setReloaded(false); };
  const save = (vars) => { setSaveError(null); setReloaded(false); once('save', update, vars, { onSuccess: () => { closeEdit(); setNotice('Saved.'); }, onError: (e) => setSaveError({ ...errorInfo(e), conflict: e?.status === 409 }) }); };
  const reload = () => q.refetch().then((r) => { if (r.error) setSaveError({ ...errorInfo(r.error), conflict: true }); else { setSaveError(null); setReloaded(true); } });
  const ended = t && ['CLOSED', 'CANCELLED'].includes(t.status);
  const onTabKey = (e) => {
    const i = TABS.findIndex(([k]) => k === tab);
    const to = { ArrowRight: (i + 1) % TABS.length, ArrowLeft: (i - 1 + TABS.length) % TABS.length, Home: 0, End: TABS.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    setTab(TABS[to][0]);
    document.getElementById(`tk-tab-${TABS[to][0]}`)?.focus();
  };
  return (
    <section className="eng-workspace" aria-labelledby="tk-title" data-testid="task-page">
      <PageHeader id="tk-title" title={tt('task.task')} />
      {q.isPending && <Skeleton label={tt('task.loadingTheTask')} rows={4} />}
      {q.isError && q.error?.status !== 404 && <ErrorState title={tt('task.theTaskCouldNot')} error={q.error} onRetry={() => q.refetch()} />}
      {t && <>
        <header className="card">
          <h2>{t.taskNo}: {t.title}</h2>
          <p><StatusBadge status={statusLabels[t.status][0]} label={statusLabels[t.status][1]} /> <StatusBadge status={priorityLabels[t.priority][0]} label={priorityLabels[t.priority][1]} />
            {t.overdue && <span className="error" data-testid="task-late"> {t.daysLate}{' '}{tt('task.daySLate')}{t.escalationLevel ? tt('engDetail.level', { a: t.escalationLevel }) : ''}</span>}
            {t.dueDate && !t.overdue && <span className="muted small">{' '}{tt('task.due', { dueDate: formatDate(t.dueDate) })}</span>}</p>
          {t.warnings.length > 0 && <p role="status" className="notice" data-testid="task-warnings">{tt('task.itCannotStartUntil', { v: t.warnings.join(' ') })}</p>}
          {notice && <p role="status" className="notice" data-testid="task-notice">{notice}</p>}
          {error?.form && <p role="alert" className="error" data-testid="task-error">{error.form}</p>}
          <div className="actions" role="group" aria-label={tt('task.whatYouCanDo')}>
            {ORDER.filter((a) => t.allowed[a]).map((a) => (NEEDS_REASON.includes(a)
              ? <button key={a} type="button" className="btn" aria-expanded={asking === a} disabled={act.isPending} onClick={() => { setAsking(asking === a ? null : a); setReason(''); }}><Truncate text={actionLabelLabels[a]} /></button>
              : <button key={a} type="button" className={`btn${['accept', 'start', 'complete', 'verify'].find(action => t.allowed[action]) === a ? ' btn-primary' : ''}`} disabled={act.isPending} onClick={() => run(a)}><Truncate text={actionLabelLabels[a]} /></button>))}
            {t.canEdit && !edit && <button type="button" className="btn" onClick={() => { setTab('details'); setEdit(true); }}><Truncate text={tt('task.changeTheTask')} /></button>}
            <Link to="/tasks"><Truncate text={tt('task.backToMyTasks')} /></Link>
          </div>
          {asking && (
            <form className="wf-inline" aria-label={actionLabelLabels[asking]} onSubmit={(e) => { e.preventDefault(); run(asking, reason); }}>
              <Field label={tt('engDetail.why', { a: actionLabelLabels[asking].toLowerCase() })} name="reason" error={error}><input value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} /></Field>
              <button type="submit" className="btn btn-primary" disabled={act.isPending || reason.trim().length < 3}>{actionLabelLabels[asking]}</button>
            </form>)}
        </header>
        <div role="tablist" aria-label={tt('task.taskSections')} className="op-tabs" onKeyDown={onTabKey}>{TABS.map(([k, l]) => <button key={k} id={`tk-tab-${k}`} type="button" role="tab" aria-selected={tab === k} aria-controls="tk-panel" tabIndex={tab === k ? 0 : -1} className={tab === k ? 'op-tab is-active' : 'op-tab'} onClick={() => setTab(k)}><Truncate text={tt(l)} />{k === 'checklist' && t.checklist.total ? ` (${t.checklist.done}/${t.checklist.total})` : ''}{k === 'discussion' && t.comments.length ? ` (${t.comments.length})` : ''}</button>)}</div>
        <div role="tabpanel" id="tk-panel" aria-labelledby={`tk-tab-${tab}`}>
        {tab === 'details' && <Details t={t} edit={edit} onCancel={closeEdit} saving={update.isPending} saveError={saveError} onSave={save} onReload={reload} reloaded={reloaded} />}
        {tab === 'checklist' && (
          <div data-testid="task-checklist">
            {sectionAlert('checklist')}
            {t.checklistItems.length === 0 && <EmptyState compact title={tt('task.noChecklistYet')} />}
            <ul>{t.checklistItems.map((c) => (
              <li key={c.id}><label><input type="checkbox" checked={c.done} disabled={checklist.isPending || ended} onChange={(e) => wrap('checklist', checklist, { id, toggle: { id: c.id, done: e.target.checked } })} /> {c.text}</label>{c.done && <span className="muted small"> {c.doneBy}, {formatDateTime(c.doneAt)}</span>}</li>))}</ul>
            {!ended && <form className="wf-inline" aria-label={tt('task.addAChecklistItem')} onSubmit={(e) => { e.preventDefault(); wrap('checklist', checklist, { id, add: item }, () => setItem('')); }}>
              <Field label={tt('task.newItem')} name="add" error={errOf('checklist')}><input value={item} maxLength={300} onChange={(e) => setItem(e.target.value)} /></Field>
              <button type="submit" className="btn" disabled={checklist.isPending || !item.trim()}><Truncate text={tt('task.add')} /></button></form>}
          </div>)}
        {tab === 'evidence' && (
          <div data-testid="task-evidence">
            <p>{t.requiresEvidence ? (t.evidenceFileIds.length ? <span data-testid="evidence-ok">{tt('task.evidenceAttachedFileS', { evidenceFileIdsCount: t.evidenceFileIds.length ?? '' })}</span> : <span className="error" data-testid="evidence-missing">{tt('task.thisTaskNeedsA')}</span>) : tt('task.thisTaskDoesNot')}</p>
            {!ended && (t.relation.assignee || t.relation.assigner) && <FileUploader entity="tsk_task" entityId={t.id} onDone={() => { setUploaded((n) => n + 1); q.refetch(); }} />}
            <AttachmentList key={uploaded} entity="tsk_task" entityId={t.id} canEdit={!ended} onReplace={() => {}} />
          </div>)}
        {tab === 'depends' && (
          <div data-testid="task-depends">
            {sectionAlert('depends')}
            <h3><Truncate text={tt('task.thisTaskWaitsFor')} lines={2} /></h3>
            {t.dependencies.length === 0 ? <EmptyState compact title={tt('task.nothing')} /> : <ul>{t.dependencies.map((d) => <li key={d.id}><Link to={taskLink(d.id)}>{d.taskNo} {d.title}</Link> <StatusBadge status={statusLabels[d.status][0]} label={statusLabels[d.status][1]} />{t.canEdit && <button type="button" className="btn btn-small" disabled={depend.isPending} onClick={() => wrap('depends', depend, { id, remove: d.id })}><Truncate text={tt('task.remove')} /></button>}</li>)}</ul>}
            <h3><Truncate text={tt('task.waitingForThisTask')} lines={2} /></h3>
            {t.dependents.length === 0 ? <EmptyState compact title={tt('task.nothing')} /> : <ul>{t.dependents.map((d) => <li key={d.id}><Link to={taskLink(d.id)}>{d.taskNo} {d.title}</Link></li>)}</ul>}
            {t.canEdit && <form className="wf-inline" aria-label={tt('task.addADependency')} onSubmit={(e) => { e.preventDefault(); wrap('depends', depend, { id, add: Number(dep) }, () => setDep('')); }}>
              <Field label={tt('task.taskNumberOrId')} name="add" error={errOf('depends')}><input type="number" min="1" value={dep} onChange={(e) => setDep(e.target.value)} /></Field>
              <button type="submit" className="btn" disabled={depend.isPending || !dep}><Truncate text={tt('task.add')} /></button></form>}
          </div>)}
        {tab === 'discussion' && (
          <div data-testid="task-discussion">
            {sectionAlert('discussion')}
            {t.comments.length === 0 && <EmptyState compact title={tt('task.noCommentsYet')} />}
            <ul>{t.comments.map((c) => <li key={c.id}><strong>{c.by}</strong> <span className="muted small">{formatDateTime(c.at)}</span><br />{c.body}</li>)}</ul>
            <form className="form-grid" aria-label={tt('task.addAComment')} onSubmit={(e) => { e.preventDefault(); wrap('discussion', comment, { id, body: text }, () => setText('')); }}>
              <Field label={tt('task.comment')} name="body" error={errOf('discussion')}><textarea rows="3" value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} /></Field>
              <button type="submit" className="btn" disabled={comment.isPending || !text.trim()}><Truncate text={tt('task.comment')} /></button>
            </form>
          </div>)}
        {tab === 'history' && (
          <div data-testid="task-history">
            {t.escalations.length > 0 && <><h3><Truncate text={tt('task.escalations')} lines={2} /></h3><ul>{t.escalations.map((e, i) => <li key={i}>{tt('task.levelTo', { level: e.level ?? '' })}{' '}{e.toRole ?? tt('task.theDepartmentHead')}{e.toUser ? ` (${e.toUser})` : ''}, {e.daysLate}{' '}{tt('task.daySLate2', { at: formatDateTime(e.at) })}</li>)}</ul></>}
            <h3><Truncate text={tt('task.whatHappened')} lines={2} /></h3>
            <ol>{t.history.map((h, i) => <li key={i}><strong>{h.action}</strong>{' '}{tt('task.by', { by: h.by ?? '' })}, {formatDateTime(h.at)}{h.to?.status ? ` → ${statusLabels[h.to.status]?.[1] ?? h.to.status}` : ''}{h.reason ? `: ${h.reason}` : ''}</li>)}</ol>
          </div>)}
        </div>
      </>}
    </section>
  );
}
