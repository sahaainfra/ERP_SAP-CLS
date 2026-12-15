import { useEngLabels } from './useEngLabels.js';
import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import { useEffect, useRef, useState } from 'react';
import { EmptyState } from '../../platform/feedback/states.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { ErrorSummary } from '../../platform/forms/layout.jsx';
import { fieldId } from '../../platform/forms/useForm.js';
import { useCreateTask, useInstruct, useRoutePreview } from '../../platform/tasks/api.js';
import { Field, Link, can, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { PRIORITY, taskLink } from './tasks-common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './NewTask.css';

// New Task / Senior Instruction (part 04.08, section 7.3): a task for yourself or, with the right, for someone else; or an instruction by topic, where the department responsibility matrix
// names the department, the role and the person, and the form shows that routing before it is sent. The person given an instruction must accept it.
const BLANK = { title: '', description: '', priority: 'MEDIUM', dueDate: '', topicCode: '', projectId: '', departmentId: '', assignee: '', checklist: '', requiresEvidence: false, requiresVerification: false, repeat: '', interval: '1' };
const TOPIC = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/;
const MODES = ['task', 'instruction'];
// P099: the draft on this device belongs to one person in one company; the key every person shared before is dropped, since it cannot be told whose it was.
const LEGACY_DRAFT = 'erp.task.draft';
const draftKey = (session) => `${LEGACY_DRAFT}:${session?.companyId ?? ''}:${session?.user ?? ''}`;
const same = (a, b) => Object.keys(BLANK).every((k) => a[k] === b[k]);
function loadDraft(key) {
  try {
    globalThis.localStorage.removeItem(LEGACY_DRAFT);
    const raw = JSON.parse(globalThis.localStorage.getItem(key) ?? 'null');
    if (!raw || typeof raw !== 'object') return null;
    const f = Object.fromEntries(Object.entries(BLANK).map(([k, v]) => [k, typeof raw[k] === typeof v ? raw[k] : v]));
    return same(f, BLANK) ? null : { f, mode: raw.mode === 'instruction' ? 'instruction' : 'task' };
  } catch { return null; }
}
/** Server field paths (assignees.0, recurrence.interval, checklist.3) to the field of the form that shows them. */
const fieldOf = (path) => ({ assignees: 'assignee', recurrence: 'interval', checklist: 'checklist' })[path.split('.')[0]] ?? path;

export default function NewTaskPage({ session }) {
  const tt = useT('eng');
  const priorityLabels = useEngLabels(PRIORITY);
  usePageTitle(tt('newTask.newTask'));
  const senior = can(session, 'tsk.instruction.create');
  const assign = can(session, 'tsk.task.assign');
  const key = draftKey(session);
  const [restored, setRestored] = useState(() => loadDraft(key));
  const owner = useRef(key);
  const [mode, setMode] = useState(() => (senior && restored?.mode === 'instruction' ? 'instruction' : 'task'));
  const [f, setF] = useState(() => restored?.f ?? BLANK);
  const [error, setError] = useState(null);
  const create = useCreateTask();
  const instruct = useInstruct();
  const sending = useRef(false); // a second press while the request is out sends nothing
  const attempt = useRef(null); // { body, key }: the same request is sent again with the same idempotency key
  const set = (patch) => setF((x) => ({ ...x, ...patch }));
  useEffect(() => {
    if (owner.current !== key) { // another person or company in the same tab: their own draft, never the form on screen
      owner.current = key;
      const d = loadDraft(key);
      setRestored(d);
      setF(d?.f ?? BLANK);
      setMode(senior && d?.mode === 'instruction' ? 'instruction' : 'task');
      setError(null);
      attempt.current = null;
      return;
    }
    try {
      if (same(f, BLANK)) globalThis.localStorage.removeItem(key);
      else globalThis.localStorage.setItem(key, JSON.stringify({ ...f, mode }));
    } catch { /* a draft is a convenience */ }
  }, [f, mode, key, senior]);
  const instruction = mode === 'instruction';
  const preview = useRoutePreview({ topicCode: f.topicCode, projectId: f.projectId, departmentId: f.departmentId }, instruction && TOPIC.test(f.topicCode));
  const lines = f.checklist.split('\n').map((x) => x.trim()).filter(Boolean);
  const body = () => ({
    title: f.title, ...(f.description ? { description: f.description } : {}), priority: f.priority, ...(f.dueDate ? { dueDate: f.dueDate } : {}),
    ...(f.projectId ? { projectId: Number(f.projectId) } : {}), ...(f.departmentId ? { departmentId: Number(f.departmentId) } : {}),
    ...(lines.length ? { checklist: lines } : {}), requiresEvidence: f.requiresEvidence, requiresVerification: f.requiresVerification,
  });
  const check = () => {
    const fields = {};
    if (f.title.trim().length < 3) fields.title = tt('newTask.titleTooShort');
    if (instruction && !f.topicCode) fields.topicCode = tt('newTask.topicRequired');
    else if (instruction && !TOPIC.test(f.topicCode)) fields.topicCode = tt('newTask.topicFormat');
    if (lines.length > 50) fields.checklist = tt('newTask.checklistTooMany');
    else if (lines.some((x) => x.length > 300)) fields.checklist = tt('newTask.checklistItemTooLong');
    if (!instruction && f.repeat) {
      const n = Number(f.interval);
      if (!Number.isInteger(n) || n < 1 || n > 52) fields.interval = tt('newTask.intervalRange');
      if (!f.dueDate) fields.dueDate = tt('newTask.recurringNeedsDueDate');
    }
    return fields;
  };
  const done = (t) => { try { globalThis.localStorage.removeItem(key); } catch { /* ignore */ } attempt.current = null; navigateTo(taskLink(t.id)); };
  const failed = (er) => {
    const info = errorInfo(er);
    setError({ ...info, fields: Object.fromEntries(Object.entries(info.fields).map(([k, v]) => [fieldOf(k), v])) });
  };
  const submit = (e) => {
    e.preventDefault();
    if (sending.current) return;
    const fields = check();
    if (Object.keys(fields).length) { setError({ fields }); return; }
    setError(null);
    const vars = instruction
      ? { ...body(), topicCode: f.topicCode }
      : { ...body(), ...(assign && f.assignee ? { assignees: [f.assignee], requiresAcceptance: true } : {}), ...(f.repeat ? { recurrence: { freq: f.repeat, interval: Number(f.interval) || 1 } } : {}) };
    const sig = JSON.stringify([mode, vars]);
    if (attempt.current?.sig !== sig) attempt.current = { sig, key: globalThis.crypto.randomUUID() };
    sending.current = true;
    (instruction ? instruct : create).mutate({ ...vars, key: attempt.current.key }, { onSuccess: done, onError: failed, onSettled: () => { sending.current = false; } });
  };
  const clear = () => { setF(BLANK); setError(null); setRestored(null); attempt.current = null; };
  const choose = (m) => { setMode(m); setError(null); };
  const onTabKey = (e) => {
    const i = MODES.indexOf(mode);
    const to = { ArrowRight: (i + 1) % 2, ArrowLeft: (i + 1) % 2, Home: 0, End: 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    choose(MODES[to]);
    document.getElementById(`nt-tab-${MODES[to]}`)?.focus();
  };
  const r = preview.data;
  const pending = create.isPending || instruct.isPending;
  const label = { title: tt('newTask.title'), description: tt('newTask.description'), topicCode: tt('newTask.topicForExampleSafety'), priority: tt('newTask.priority'), dueDate: tt('newTask.dueDate'), projectId: tt('newTask.project'), departmentId: tt('newTask.department'), assignee: tt('newTask.giveItToLeave'), checklist: tt('newTask.checklistOneItemOn'), interval: tt('newTask.everyHowMany') };
  const tab = (m, text) => <button id={`nt-tab-${m}`} type="button" role="tab" aria-selected={mode === m} aria-controls="nt-panel" tabIndex={mode === m ? 0 : -1} className={mode === m ? 'op-tab is-active' : 'op-tab'} onClick={() => choose(m)}><Truncate text={text} /></button>;
  const formEl = (
    <form className="form-grid" noValidate onSubmit={submit} aria-label={instruction ? tt('newTask.raiseAnInstruction') : tt('newTask.makeATask')} data-testid="task-form">
      <ErrorSummary formError={error?.form ? error : null} errors={error?.fields} labelOf={(k) => label[k] ?? k} />
      {restored && <p role="status" className="notice" data-testid="draft-restored">{tt('newTask.draftRestored')}</p>}
      <Field label={tt('newTask.title')} name="title" error={error}><input id={fieldId('title')} value={f.title} maxLength={200} required onChange={(e) => set({ title: e.target.value })} /></Field>
      <Field label={tt('newTask.description')} name="description" error={error}><textarea id={fieldId('description')} rows="3" value={f.description} maxLength={4000} onChange={(e) => set({ description: e.target.value })} /></Field>
      {instruction && <Field label={tt('newTask.topicForExampleSafety')} name="topicCode" error={error}><input id={fieldId('topicCode')} value={f.topicCode} maxLength={60} required onChange={(e) => set({ topicCode: e.target.value.trim() })} /></Field>}
      <div className="wf-inline">
        <Field label={tt('newTask.priority')} name="priority" error={error}><select id={fieldId('priority')} value={f.priority} onChange={(e) => set({ priority: e.target.value })}>{Object.entries(priorityLabels).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label={tt('newTask.dueDate')} name="dueDate" error={error}><input id={fieldId('dueDate')} type="date" value={f.dueDate} onChange={(e) => set({ dueDate: e.target.value })} /></Field>
      </div>
      <div className="wf-inline">
        <LookupField id={fieldId('projectId')} label={tt('newTask.project')} lookup="iam/projects" value={f.projectId} error={error?.fields?.projectId} onChange={(v) => set({ projectId: v })} />
        <LookupField id={fieldId('departmentId')} label={instruction ? tt('newTask.departmentIfTheTopic') : tt('newTask.department')} lookup="iam/departments" value={f.departmentId} error={error?.fields?.departmentId} onChange={(v) => set({ departmentId: v })} />
      </div>
      {!instruction && assign && <LookupField id={fieldId('assignee')} label={tt('newTask.giveItToLeave')} lookup="iam/users" valueKey="code" value={f.assignee} error={error?.fields?.assignee} onChange={(v) => set({ assignee: v })} />}
      <Field label={tt('newTask.checklistOneItemOn')} name="checklist" error={error}><textarea id={fieldId('checklist')} rows="3" value={f.checklist} onChange={(e) => set({ checklist: e.target.value })} /></Field>
      <div className="wf-inline">
        <label className="field nt-check"><span><input type="checkbox" checked={f.requiresEvidence} onChange={(e) => set({ requiresEvidence: e.target.checked })} />{' '}{tt('newTask.needsEvidenceAPhoto')}</span></label>
        <label className="field nt-check"><span><input type="checkbox" checked={f.requiresVerification} onChange={(e) => set({ requiresVerification: e.target.checked })} />{' '}{tt('newTask.iWillVerifyIt')}</span></label>
      </div>
      {!instruction && <div className="wf-inline">
        <Field label={tt('newTask.repeats')} name="repeat" error={error}><select id={fieldId('repeat')} value={f.repeat} onChange={(e) => set({ repeat: e.target.value })}><option value="">{tt('newTask.doesNotRepeat')}</option><option value="DAILY">{tt('newTask.daily')}</option><option value="WEEKLY">{tt('newTask.weekly')}</option><option value="MONTHLY">{tt('newTask.monthly')}</option></select></Field>
        {f.repeat && <Field label={tt('newTask.everyHowMany')} name="interval" error={error}><input id={fieldId('interval')} type="number" min="1" max="52" value={f.interval} onChange={(e) => set({ interval: e.target.value })} /></Field>}
      </div>}
      {instruction && (
        <section className="card" aria-live="polite" aria-label={tt('newTask.whereThisInstructionGoes')} data-testid="route-preview">
          <h2><Truncate text={tt('newTask.whereItGoes')} lines={2} /></h2>
          {preview.isError && <p role="alert" className="error" data-testid="route-error">{tt('newTask.routeFailed', { message: errorInfo(preview.error).form })}</p>}
          {!r && !preview.isError && <p className="muted">{preview.isFetching ? tt('newTask.workingOutTheRoute') : tt('newTask.enterATopicTo')}</p>}
          {r && !preview.isError && <>
            <p>{tt('newTask.department')}{' '}<strong>{r.department?.name ?? '—'}</strong>{' '}{tt('newTask.role')}{' '}<strong>{r.role ?? '—'}</strong>{' '}{tt('newTask.person')}{' '}<strong data-testid="route-employee">{r.employeeName ?? r.employee ?? tt('newTask.nobodyFound')}</strong></p>
            {r.failed && <p role="status" className="notice" data-testid="route-failed">{r.failed} {r.employee ? tt('newTask.itGoesToThe') : tt('newTask.chooseADepartmentSo')}</p>}
            <ol>{r.trail.map((x, i) => <li key={i} className="small">{x}</li>)}</ol>
          </>}
        </section>)}
      <ActionBar><button type="submit" className="btn btn-primary" disabled={pending}><Truncate text={pending ? tt('newTask.sending') : instruction ? tt('newTask.sendTheInstruction') : tt('newTask.makeTheTask')} /></button><Link to="/tasks"><Truncate text={tt('newTask.cancel')} /></Link>
        <button type="button" className="btn" disabled={pending} onClick={clear}><Truncate text={tt('newTask.clearTheForm')} /></button></ActionBar>
    </form>
  );
  return (
    <section className="eng-workspace" aria-labelledby="nt-title" data-testid="new-task">
      <PageHeader id="nt-title" title={tt('newTask.newTaskSeniorInstruction')} />
      {senior && <div role="tablist" aria-label={tt('newTask.whatToMake')} className="op-tabs" onKeyDown={onTabKey}>
        {tab('task', tt('newTask.task'))}{tab('instruction', tt('newTask.seniorInstructionByTopic'))}</div>}
      <p className="muted">{instruction ? tt('newTask.nameTheTopicThe') : tt('engDetail.self') + (assign ? tt('engDetail.someone') : '.')}</p>
      {senior ? <div role="tabpanel" id="nt-panel" aria-labelledby={`nt-tab-${mode}`}>{formEl}</div> : formEl}
      {!senior && instruction && <EmptyState title={tt('newTask.instructionsAreForSeniors')} message={tt('engMessage.youMayMakeTasksForYourself')} />}
    </section>
  );
}
