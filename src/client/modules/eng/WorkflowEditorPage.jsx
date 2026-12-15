import { useEngLabels } from './useEngLabels.js';
import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ConfirmDialog } from '../../platform/feedback/Dialogs.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useUnsavedGuard } from '../../platform/forms/guard.js';
import StepDiagram from '../../platform/workflow/StepDiagram.jsx';
import { useActivate, useCompare, useDefinition, useDefinitionOptions, useDefinitions, useDeleteDefinition, useSaveDefinition } from '../../platform/workflow/api.js';
import { Field, Link, can, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { DEF_STATUS, useSearch } from './common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Workflow Definition Editor (part 04.01, section 7.2): a form-based list of steps with a read-only diagram of what it makes, a comparison with the active
// version, and the request to activate it. An active or retired version is shown but never changed: make a new version instead.
const blankStep = (n) => ({ code: `STEP${n}`, name: `Step ${n}`, type: 'approval', mode: 'single', approvers: [{ kind: 'role', role: 'PM' }], slaHours: null, requireAttachment: false, checklist: [], when: null, notify: [], action: null });
const blankApprover = { kind: 'role', role: 'PM' };

function ApproverRows({ list, onChange, options, disabled, label, prefix, error }) {
  const t = useT('eng');
  const set = (i, patch) => onChange(list.map((a, j) => (j === i ? { ...a, ...patch } : a)));
  const kindChange = (i, kind) => set(i, { kind, role: undefined, user: undefined, resolver: undefined, ...(kind === 'role' ? { role: 'PM' } : kind === 'user' ? { user: '' } : kind === 'resolver' ? { resolver: options.resolvers[0] } : {}) });
  return (
    <div role="group" aria-label={label}>
      {list.map((a, i) => (
        <div className="wf-inline" key={i}>
          <label className="field"><span>{label} {i + 1}</span>
            <select value={a.kind} disabled={disabled} onChange={(e) => kindChange(i, e.target.value)}><option value="role">{t('workflowEditor.aRole')}</option><option value="user">{t('workflowEditor.aPerson')}</option><option value="manager">{t('workflowEditor.theReportingManager')}</option><option value="resolver">{t('workflowEditor.aRule')}</option></select></label>
          {a.kind === 'role' && <label className="field"><span>{t('workflowEditor.role')}</span><select value={a.role} disabled={disabled} onChange={(e) => set(i, { role: e.target.value })}>{options.roles.map((r) => <option key={r.code} value={r.code}>{r.code} {r.name}</option>)}</select></label>}
          {a.kind === 'user' && <label className="field"><span>{t('workflowEditor.userName')}</span><input value={a.user} disabled={disabled} maxLength={60} onChange={(e) => set(i, { user: e.target.value })} /></label>}
          {a.kind === 'resolver' && <label className="field"><span>{t('workflowEditor.rule')}</span><select value={a.resolver} disabled={disabled} onChange={(e) => set(i, { resolver: e.target.value })}>{options.resolvers.map((r) => <option key={r} value={r}>{r}</option>)}</select></label>}
          {!disabled && <button type="button" className="btn btn-small" onClick={() => onChange(list.filter((_, j) => j !== i))}>{t('workflowEditor.remove')}<span className="sr-only"> {label} {i + 1}</span></button>}
        </div>
      ))}
      {error?.fields?.[prefix] && <span className="field-error" role="alert">{error.fields[prefix]}</span>}
      {!disabled && <button type="button" className="btn btn-small" onClick={() => onChange([...list, blankApprover])}>{t('workflowEditor.add')}{' '}{label.toLowerCase()}</button>}
    </div>
  );
}

function StepFields({ step, i, count, set, move, remove, options, disabled, error }) {
  const t = useT('eng');
  const decides = step.type === 'approval' || step.type === 'review';
  return (
    <fieldset className="wf-editor-step" disabled={disabled} data-testid={`wf-edit-step-${i}`}>
      <legend>{t('workflowEditor.step', { v: i + 1 })}: {step.name}</legend>
      <div className="form-grid">
        <Field label={t('workflowEditor.code')} name={`steps.${i}.code`} error={error} hint={t('engHint.lettersAndDigitsUsedInThe')}><input value={step.code} maxLength={24} onChange={(e) => set({ code: e.target.value })} /></Field>
        <Field label={t('workflowEditor.name')} name={`steps.${i}.name`} error={error}><input value={step.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label={t('workflowEditor.kindOfStep')} name={`steps.${i}.type`} error={error}>
          <select value={step.type} onChange={(e) => set({ type: e.target.value, approvers: ['approval', 'review'].includes(e.target.value) ? (step.approvers.length ? step.approvers : [blankApprover]) : [], notify: e.target.value === 'notification' ? (step.notify.length ? step.notify : [blankApprover]) : [], action: e.target.value === 'system' ? (options.systemActions[0] ?? null) : null })}>
            <option value="approval">{t('workflowEditor.approval')}</option><option value="review">{t('workflowEditor.review')}</option><option value="notification">{t('workflowEditor.notification')}</option><option value="system">{t('workflowEditor.systemAction')}</option>
          </select>
        </Field>
        {decides && <Field label={t('workflowEditor.whoMustDecide')} name={`steps.${i}.mode`} error={error}><select value={step.mode} onChange={(e) => set({ mode: e.target.value })}><option value="single">{t('workflowEditor.oneApprover')}</option><option value="parallel_all">{t('workflowEditor.allOfThemIn')}</option><option value="parallel_any">{t('workflowEditor.anyOneOfThem')}</option></select></Field>}
        {decides && <Field label={t('workflowEditor.timeAllowedHours')} name={`steps.${i}.slaHours`} error={error} hint={t('engHint.emptyUsesTheCompanyDefault')}><input type="number" min={1} max={2160} value={step.slaHours ?? ''} onChange={(e) => set({ slaHours: e.target.value === '' ? null : Number(e.target.value) })} /></Field>}
        {step.type === 'system' && <Field label={t('workflowEditor.action')} name={`steps.${i}.action`} error={error}><select value={step.action ?? ''} onChange={(e) => set({ action: e.target.value })}>{options.systemActions.map((a) => <option key={a} value={a}>{a}</option>)}{options.systemActions.length === 0 && <option value="">{t('workflowEditor.noSystemActionIs')}</option>}</select></Field>}
      </div>
      {decides && <ApproverRows list={step.approvers} onChange={(approvers) => set({ approvers })} options={options} disabled={disabled} label={t('workflowEditor.approver')} prefix={`steps.${i}.approvers`} error={error} />}
      {step.type === 'notification' && <ApproverRows list={step.notify} onChange={(notify) => set({ notify })} options={options} disabled={disabled} label={t('workflowEditor.personToTell')} prefix={`steps.${i}.notify`} error={error} />}
      {decides && (
        <div className="form-grid">
          <label className="check"><input type="checkbox" checked={step.requireAttachment} onChange={(e) => set({ requireAttachment: e.target.checked })} />{' '}{t('workflowEditor.theApproverMustAttach')}</label>
          <Field label={t('workflowEditor.checklistOneItemPer')} name={`steps.${i}.checklist`} error={error} hint={t('engHint.everyItemMustBeTickedBefore')}><textarea rows="2" value={step.checklist.join('\n')} onChange={(e) => set({ checklist: e.target.value.split('\n') })} /></Field>
        </div>
      )}
      <div className="wf-inline">
        <label className="field"><span>{t('workflowEditor.onlyWhenField')}</span><input value={step.when?.field ?? ''} placeholder={t('workflowEditor.amount')} maxLength={60} onChange={(e) => set({ when: e.target.value ? { field: e.target.value, op: step.when?.op ?? 'gte', value: step.when?.value ?? '' } : null })} /></label>
        {step.when && (
          <>
            <label className="field"><span>{t('workflowEditor.is')}</span><select value={step.when.op} onChange={(e) => set({ when: { ...step.when, op: e.target.value } })}>{options.operators.map((o) => <option key={o} value={o}>{{ eq: 'equal to', ne: 'not equal to', gt: 'above', gte: 'at least', lt: 'below', lte: 'at most', in: 'one of' }[o]}</option>)}</select></label>
            <label className="field"><span>{t('workflowEditor.value')}</span><input value={Array.isArray(step.when.value) ? step.when.value.join(',') : step.when.value} onChange={(e) => set({ when: { ...step.when, value: step.when.op === 'in' ? e.target.value.split(',').map((x) => x.trim()) : (e.target.value !== '' && !Number.isNaN(Number(e.target.value)) ? Number(e.target.value) : e.target.value) } })} /></label>
          </>
        )}
        <span className="muted small">{step.when ? '' : t('workflowEditor.leaveEmptyToAlways')}</span>
      </div>
      {!disabled && (
        <div className="actions">
          <button type="button" className="btn btn-small" disabled={i === 0} onClick={() => move(-1)}>{t('workflowEditor.moveUp')}<span className="sr-only">{' '}{t('workflowEditor.step2', { v: i + 1 })}</span></button>
          <button type="button" className="btn btn-small" disabled={i === count - 1} onClick={() => move(1)}>{t('workflowEditor.moveDown')}<span className="sr-only">{' '}{t('workflowEditor.step2', { v: i + 1 })}</span></button>
          <button type="button" className="btn btn-small btn-danger" disabled={count === 1} onClick={remove}>{t('workflowEditor.removeStep')}<span className="sr-only"> {i + 1}</span></button>
        </div>
      )}
    </fieldset>
  );
}

export default function WorkflowEditorPage({ session }) {
  const id = Number(useSearch().get('id')) || null;
  return <Editor key={id} id={id} session={session} />;
}

function Editor({ session, id }) {
  const t = useT('eng');
  const defStatusLabels = useEngLabels(DEF_STATUS);
  const stepColumns = useMemo(() => [
    { key: 'name', label: t('workflowEditor.step3'), value: r => (r.to ?? r.from).name },
    { key: 'change', order: ['SAME', 'CHANGED', 'ADDED', 'REMOVED'], labels: { SAME: t('engTable.noChange'), CHANGED: t('engTable.changed'), ADDED: t('engTable.added'), REMOVED: t('engTable.removed') }, label: t('workflowEditor.changeFromThatVersion'), type: 'status' },
  ], [t]);
  usePageTitle(t('workflowEditor.workflowDefinitionEditor'));
  const query = useDefinition(id);
  const options = useDefinitionOptions();
  const save = useSaveDefinition();
  const activate = useActivate();
  const remove = useDeleteDefinition();
  const [draft, setDraft] = useState(null);
  const [saved, setSaved] = useState(null);
  const summary = useRef(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [confirm, setConfirm] = useState(null);
  useUnsavedGuard(Boolean(draft));
  const [compareWith, setCompareWith] = useState('');
  const def = saved && query.data && saved.rowVersion > query.data.rowVersion ? saved : query.data;
  const form = draft ?? def;
  const versions = useDefinitions({ docType: def?.docType ?? '', limit: 100 });
  const compare = useCompare(compareWith, def?.id);
  useEffect(() => {
    if (error && !confirm) summary.current?.focus();
  }, [error, confirm]);
  const editable = Boolean(def && can(session, 'eng.workflow.define') && ['DRAFT', 'REJECTED'].includes(def.status));
  const busy = save.isPending || activate.isPending || remove.isPending;
  const change = (patch) => { setNotice(''); setDraft({ ...form, ...patch }); };
  const setStep = (i, patch) => change({ steps: form.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const preview = useMemo(() => form?.steps.map((s) => ({ ...s, notify: s.notify ?? [] })) ?? [], [form]);
  if (!id) return <section className="eng-workspace" aria-labelledby="we-title"><PageHeader id="we-title" title={t('workflowEditor.workflowDefinitionEditor')} /><EmptyState title={t('workflowEditor.noDefinitionChosen')} message={t('engMessage.openADefinitionFromTheList')} action={{ label: t('engDetail.openWorkflows'), onClick: () => navigateTo('/admin/workflows') }} /></section>;
  if (query.error?.status === 403) return <NoPermission what={t('engWhat.theWorkflowDefinitions')} permission="eng.workflow.view" />;
  const doSave = async () => {
    if (!editable || busy) return false;
    const definition = {
      docType: def.docType, name: form.name, settings: form.settings,
      steps: form.steps.map(step => ({ ...step, checklist: step.checklist.map(line => line.trim()).filter(Boolean) })),
    };
    setNotice('');
    try {
      const result = await save.mutateAsync({ id, definition, version: form.rowVersion });
      setSaved(result);
      setDraft(null);
      setNotice(t('workflowEditor.saved'));
      setError(null);
      return true;
    } catch (e) {
      setConfirm(null);
      setError({ ...errorInfo(e), conflict: e.status === 409 });
      return false;
    }
  };
  const reload = async () => {
    const result = await query.refetch({ throwOnError: true });
    setSaved(result.data);
    setDraft(null);
    setError(null);
    setNotice('');
    setConfirm(null);
  };
  const request = async () => {
    if (!(await doSave())) return;
    const out = await activate.mutateAsync(id);
    setConfirm(null);
    navigateTo(`/workflow/instance?id=${out.instance.id}`, { force: true });
  };
  return (
    <section aria-labelledby="we-title" className="workflow-editor eng-workspace" data-testid="workflow-editor">
      <PageHeader id="we-title" title={t('workflowEditor.workflowDefinitionEditor')} />
      {query.isPending && <Skeleton label={t('workflowEditor.loadingTheDefinition')} rows={4} />}
      {query.isError && query.error?.status !== 403 && <ErrorState title={t('workflowEditor.theDefinitionCouldNot')} error={query.error} onRetry={() => query.refetch()} />}
      {def && form && (
        <>
          <p><strong>{def.docLabel}</strong> <code className="small">{def.docType}</code>{' '}{t('workflowEditor.version', { version: def.version ?? '' })} · <StatusBadge status={defStatusLabels[def.status][0]} label={defStatusLabels[def.status][1]} />
            {def.status === 'PENDING' && def.requestInstanceId && <> · <Link to={`/workflow/instance?id=${def.requestInstanceId}`}><Truncate text={t('workflowEditor.seeItsApproval')} /></Link></>}</p>
          {!editable && <p className="notice" role="note">{['DRAFT', 'REJECTED'].includes(def.status) ? t('workflowEditor.youCanReadThis') : def.status === 'PENDING' ? t('workflowEditor.thisVersionIsWaiting') : t('workflowEditor.anActiveOrRetired')}</p>}
          {def.status === 'REJECTED' && <p className="notice" role="note">{t('workflowEditor.theApprovalOfThis')}</p>}
          {notice && <p role="status" className="notice" data-testid="we-notice">{notice}</p>}
          {error && <div ref={summary} tabIndex={-1} role="alert" className="state state-error"><p>{error.form}</p>{error.correlationId && <p className="muted small">{t('workflowEditor.correlationId')}{' '}<code>{error.correlationId}</code></p>}{Object.entries(error.fields ?? {}).map(([k, m]) => <p key={k} className="small">{k}: {m}</p>)}{error.conflict && <button type="button" className="btn" onClick={() => setConfirm('reload')}><Truncate text={t('workflowEditor.reloadLatest')} /></button>}</div>}
          <form onSubmit={(e) => { e.preventDefault(); doSave(); }} aria-label={t('workflowEditor.definition')} noValidate>
            <fieldset disabled={!editable || busy} className="form-grid">
              <legend>{t('workflowEditor.theDefinition')}</legend>
              <Field label={t('workflowEditor.name')} name="name" error={error}><input value={form.name} maxLength={120} required onChange={(e) => change({ name: e.target.value })} /></Field>
              <Field label={t('workflowEditor.afterAReturnTo')} name="settings" error={error}><select value={form.settings.resubmit} onChange={(e) => change({ settings: { ...form.settings, resubmit: e.target.value } })}><option value="first">{t('workflowEditor.fromTheFirstStep')}</option><option value="returning_step">{t('workflowEditor.fromTheStepThat')}</option></select></Field>
              <label className="check"><input type="checkbox" checked={form.settings.distinctApprovers} onChange={(e) => change({ settings: { ...form.settings, distinctApprovers: e.target.checked } })} />{' '}{t('workflowEditor.onePersonMayDecide')}</label>
            </fieldset>
            <h2><Truncate text={t('workflowEditor.steps')} lines={2} /></h2>
            {form.steps.map((s, i) => (
              <StepFields key={i} step={s} i={i} count={form.steps.length} options={options.data ?? { roles: [], resolvers: [], systemActions: [], operators: [] }} disabled={!editable || busy} error={error}
                set={(patch) => setStep(i, patch)} move={(d) => { const steps = [...form.steps]; [steps[i], steps[i + d]] = [steps[i + d], steps[i]]; change({ steps }); }} remove={() => change({ steps: form.steps.filter((_, j) => j !== i) })} />
            ))}
            {editable && <div className="actions"><button type="button" className="btn" disabled={busy} onClick={() => change({ steps: [...form.steps, blankStep(form.steps.length + 1)] })}><Truncate text={t('workflowEditor.addAStep')} /></button></div>}
            <h2><Truncate text={t('workflowEditor.whatThisMakes')} lines={2} /></h2>
            <StepDiagram steps={preview} label={t('workflowEditor.diagramOfTheWorkflow')} />
            {editable && (
              <ActionBar>
                <button type="submit" className="btn" disabled={busy}><Truncate text={save.isPending ? t('workflowEditor.saving') : t('workflowEditor.saveDraft')} /></button>
                <button type="button" className="btn btn-primary" disabled={busy} onClick={() => setConfirm('activate')}><Truncate text={t('workflowEditor.saveAndRequestActivation')} /></button>
                <button type="button" className="btn btn-danger" disabled={busy} onClick={() => setConfirm('delete')}><Truncate text={t('workflowEditor.deleteThisDraft')} /></button>
              </ActionBar>
            )}
          </form>
          <h2><Truncate text={t('workflowEditor.compareWithAnotherVersion')} lines={2} /></h2>
          <label className="field"><span>{t('workflowEditor.version2')}</span>
            <select value={compareWith} onChange={(e) => setCompareWith(e.target.value)}><option value="">{t('workflowEditor.chooseAVersion')}</option>{(versions.data?.rows ?? []).filter((v) => v.id !== def.id).map((v) => <option key={v.id} value={v.id}>{t('workflowEditor.version3', { version: v.version ?? '' })} ({defStatusLabels[v.status][1]})</option>)}</select></label>
          {compareWith && compare.isPending && <Skeleton label={t('workflowEditor.comparingVersions')} rows={2} />}
          {compareWith && compare.isError && <ErrorState title={t('workflowEditor.compareFailed')} error={compare.error} onRetry={() => compare.refetch()} />}
          {compareWith && compare.isSuccess && (
            <PlainTable title={t('workflowEditor.differences')} rows={compare.data} columns={stepColumns}>
              {(c) => <tr key={c.code}><th scope="row" data-label={t('workflowEditor.step3')}>{(c.to ?? c.from).name} <code className="small">{c.code}</code></th><td data-label={t('engTable.change')}>{t({ SAME: 'engTable.noChange', CHANGED: 'engTable.changed', ADDED: 'engTable.added', REMOVED: 'engTable.removed' }[c.change])}</td></tr>}
            </PlainTable>
          )}
          <p className="muted small">{t('workflowEditor.activationIsARequest')}</p>
        </>
      )}
      <ConfirmDialog open={confirm === 'reload'} title={t('workflowEditor.reloadLatest')} text={t('workflowEditor.discardChanges')} confirmLabel={t('workflowEditor.reloadLatest')} onConfirm={reload} onCancel={() => setConfirm(null)} />
      <ConfirmDialog open={confirm === 'activate'} title={t('workflowEditor.requestActivationOfThis')} text={t('engText.theVersionIsSavedAndSent')} confirmLabel={t('engConfirmLabel.requestActivation')} onConfirm={request} onCancel={() => setConfirm(null)} />
      <ConfirmDialog open={confirm === 'delete'} title={t('workflowEditor.deleteThisDraft2')} text={t('engText.theDraftIsRemovedVersionsThatAlt')} confirmLabel={t('engConfirmLabel.delete')} danger onConfirm={async () => { await remove.mutateAsync(id); setDraft(null); setConfirm(null); navigateTo('/admin/workflows', { force: true }); }} onCancel={() => setConfirm(null)} />
    </section>
  );
}
