import { useEngLabels } from './useEngLabels.js';
import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import PlainTable from '../../platform/list/TableTools.jsx';
import './ApprovalForms.css';
import { useMemo, useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ConfirmDialog } from '../../platform/feedback/Dialogs.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useUnsavedGuard } from '../../platform/forms/guard.js';
import { useActivateMatrix, useDefinitionOptions, useDeleteMatrix, useMatrix, useMatrixCompare, useMatrixHistory, useSaveMatrix, validateMatrix } from '../../platform/workflow/api.js';
import { Field, Link, can, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { DEF_STATUS, useSearch } from './common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { todayIst } from '../../platform/forms/dates.js';
import { useT } from '../../platform/i18n/index.js';

// Matrix Rule Editor (part 04.02, section 7.2): the decision table of one version. Rules in priority order, each with its conditions on the facts of the document
// and the steps to take; checks for gaps (a document no rule fits) and for rules that can never be reached; a comparison with another version; the request to
// activate from a date. A version in force or waiting for approval is shown and not changed.
const OPS = [['eq', 'controlPoints.is'], ['ne', 'engChoice.IsNot'], ['gt', 'engChoice.IsAbove'], ['gte', 'engChoice.IsAtLeast'], ['lt', 'engChoice.IsBelow'], ['lte', 'engChoice.IsAtMost'], ['in', 'engChoice.IsOneOf']];
const show = (v) => (Array.isArray(v) ? v.join(', ') : String(v));
const parseValue = (text, op) => {
  if (op === 'in') return text.split(',').map((x) => x.trim()).filter(Boolean).map((x) => (Number.isNaN(Number(x)) ? x : Number(x)));
  if (text === 'true') return true;
  if (text === 'false') return false;
  return text !== '' && !Number.isNaN(Number(text)) ? Number(text) : text;
};
const blankRule = (n) => ({ priority: n, name: `Rule ${n / 10}`, conditions: [], steps: [{ role: 'PM' }] });

function Steps({ rule, set, roles, disabled, i }) {
  const t = useT('eng');
  const patch = (j, p) => set({ steps: rule.steps.map((s, k) => (k === j ? { ...s, ...p } : s)) });
  return (
    <div role="group" aria-label={t('engDetail.ruleSteps', { a: i + 1 })}>
      {rule.steps.map((s, j) => (
        <div className="wf-inline" key={j}>
          <label className="field"><span>{t('matrixEditor.stepRole', { v: j + 1 })}</span>
            <select value={s.role} disabled={disabled} onChange={(e) => patch(j, { role: e.target.value })}>
              <option value="MANAGER">{t('matrixEditor.theReportingManager')}</option>{s.role.includes('|') && <option value={s.role}>{s.role.replace('|', ' or ')}</option>}
              {roles.map((r) => <option key={r.code} value={r.code}>{r.code} {r.name}</option>)}</select></label>
          <label className="field"><span>{t('matrixEditor.hoursAllowed')}</span><input type="number" min={1} max={720} disabled={disabled} value={s.slaHours ?? ''} onChange={(e) => patch(j, { slaHours: e.target.value === '' ? null : Number(e.target.value) })} /></label>
          <label className="field"><span>{t('matrixEditor.parallelGroup')}</span><input disabled={disabled} maxLength={20} value={s.group ?? ''} placeholder={t('matrixEditor.none')} onChange={(e) => patch(j, { group: e.target.value || undefined })} /></label>
          {s.group && <label className="field"><span>{t('matrixEditor.groupNeeds')}</span><select disabled={disabled} value={s.groupMode ?? 'all'} onChange={(e) => patch(j, { groupMode: e.target.value })}><option value="all">{t('matrixEditor.allOfThem')}</option><option value="any">{t('matrixEditor.anyOne')}</option></select></label>}
          <label className="check"><input type="checkbox" disabled={disabled} checked={s.authority ?? j === rule.steps.length - 1} onChange={(e) => patch(j, { authority: e.target.checked })} />{' '}{t('matrixEditor.finalAuthorityItsLimit')}</label>
          {!disabled && <button type="button" className="btn btn-small" disabled={rule.steps.length === 1} onClick={() => set({ steps: rule.steps.filter((_, k) => k !== j) })}>{t('matrixEditor.remove')}<span className="sr-only">{' '}{t('matrixEditor.stepOfRule', { v: j + 1, v2: i + 1 })}</span></button>}
        </div>
      ))}
      {!disabled && <button type="button" className="btn btn-small" onClick={() => set({ steps: [...rule.steps, { role: 'PM' }] })}>{t('matrixEditor.addAStep')}<span className="sr-only">{' '}{t('matrixEditor.toRule', { v: i + 1 })}</span></button>}
    </div>
  );
}

function Conditions({ rule, set, disabled, i }) {
  const t = useT('eng');
  const opsLabels = useEngLabels(OPS);
  const patch = (j, p) => set({ conditions: rule.conditions.map((c, k) => (k === j ? { ...c, ...p } : c)) });
  return (
    <div role="group" aria-label={t('engDetail.conditions', { a: i + 1 })}>
      {rule.conditions.length === 0 && <p className="muted small">{t('matrixEditor.noConditionThisRule')}</p>}
      {rule.conditions.map((c, j) => (
        <div className="wf-inline" key={j}>
          <label className="field"><span>{t('matrixEditor.whenField')}</span><input value={c.field} disabled={disabled} maxLength={60} placeholder={t('matrixEditor.amount')} onChange={(e) => patch(j, { field: e.target.value })} /></label>
          <label className="field"><span>{t('matrixEditor.is')}</span><select value={c.op} disabled={disabled} onChange={(e) => patch(j, { op: e.target.value, value: parseValue(show(c.value), e.target.value) })}>{opsLabels.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="field"><span>{t('matrixEditor.value')}</span><input value={show(c.value)} disabled={disabled} onChange={(e) => patch(j, { value: parseValue(e.target.value, c.op) })} /></label>
          {!disabled && <button type="button" className="btn btn-small" onClick={() => set({ conditions: rule.conditions.filter((_, k) => k !== j) })}>{t('matrixEditor.remove')}<span className="sr-only">{' '}{t('matrixEditor.conditionOfRule', { v: j + 1, v2: i + 1 })}</span></button>}
        </div>
      ))}
      {!disabled && <button type="button" className="btn btn-small" onClick={() => set({ conditions: [...rule.conditions, { field: 'amount', op: 'lte', value: 0 }] })}>{t('matrixEditor.addACondition')}<span className="sr-only">{' '}{t('matrixEditor.toRule', { v: i + 1 })}</span></button>}
    </div>
  );
}

export default function MatrixEditorPage({ session }) {
  const t = useT('eng');
  const defStatusLabels = useEngLabels(DEF_STATUS);
  const changeColumns = useMemo(() => [
    { key: 'priority', label: t('matrixEditor.priority'), type: 'number' },
    { key: 'name', label: t('matrixEditor.rule2'), value: r => (r.to ?? r.from).name },
    { key: 'change', order: ['SAME', 'CHANGED', 'ADDED', 'REMOVED'], labels: { SAME: t('engTable.noChange'), CHANGED: t('engTable.changed'), ADDED: t('engTable.added'), REMOVED: t('engTable.removed') }, label: t('matrixEditor.changeFromThatVersion'), type: 'status' },
  ], [t]);
  usePageTitle(t('matrixEditor.matrixRuleEditor'));
  const id = Number(useSearch().get('id')) || null;
  const query = useMatrix(id);
  const options = useDefinitionOptions();
  const save = useSaveMatrix();
  const activate = useActivateMatrix();
  const remove = useDeleteMatrix();
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [checks, setChecks] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [from, setFrom] = useState(todayIst(Date.now() + 86_400_000));
  const dirty = Boolean(draft && draft.id === id);
  const [compareWith, setCompareWith] = useState('');
  useUnsavedGuard(dirty);
  const m = query.data;
  const history = useMatrixHistory(m?.docType);
  const compare = useMatrixCompare(compareWith, m?.id);
  const form = dirty ? draft : m;
  const editable = Boolean(m && can(session, 'eng.matrix.manage') && ['DRAFT', 'REJECTED'].includes(m.status));
  const change = (patch) => { setNotice(''); setChecks(null); setDraft({ ...form, ...patch }); };
  const setRule = (i, p) => change({ rules: form.rules.map((r, k) => (k === i ? { ...r, ...p } : r)) });
  if (!id) return <section className="eng-workspace" aria-labelledby="me-title"><PageHeader id="me-title" title={t('matrixEditor.matrixRuleEditor')} /><EmptyState title={t('matrixEditor.noVersionChosen')} message={t('engMessage.openAVersionFromTheApproval')} action={{ label: t('engDetail.openMatrix'), onClick: () => navigateTo('/admin/approval-matrix') }} /></section>;
  if (query.error?.status === 403) return <NoPermission what={t('engWhat.theApprovalMatrix')} permission="eng.matrix.view" />;
  const body = () => ({ id, name: form.name, rules: form.rules.map(({ id: _i, version: _v, ...r }) => r), version: form.rowVersion });
  const doSave = () => save.mutateAsync(body()).then(() => { setDraft(null); setNotice('Saved.'); setError(null); return true; }).catch((e) => { setError(errorInfo(e)); return false; });
  const check = async () => { if (dirty && !(await doSave())) return; try { setChecks(await validateMatrix(id)); } catch (e) { setError(errorInfo(e)); } };
  const request = async () => {
    if (dirty && !(await doSave())) throw new Error('not saved');
    const out = await activate.mutateAsync({ id, effectiveFrom: from });
    setDraft(null);
    setConfirm(null);
    navigateTo(`/workflow/instance?id=${out.instance.id}`, { force: true });
  };
  return (
    <section className="eng-workspace" aria-labelledby="me-title" data-testid="matrix-editor">
      <PageHeader id="me-title" title={t('matrixEditor.matrixRuleEditor')} />
      {query.isPending && <Skeleton label={t('matrixEditor.loadingTheMatrix')} rows={4} />}
      {query.isError && query.error?.status !== 403 && <ErrorState title={t('matrixEditor.theMatrixCouldNot')} error={query.error} onRetry={() => query.refetch()} />}
      {m && form && (
        <>
          <p><strong>{m.docLabel}</strong> <code className="small">{m.docType}</code>{' '}{t('matrixEditor.version', { version: m.version ?? '' })} · <StatusBadge status={defStatusLabels[m.status][0]} label={defStatusLabels[m.status][1]} /> · {m.effectiveFrom ? `from ${m.effectiveFrom}${m.effectiveTo ? ` to ${m.effectiveTo}` : ''}` : t('matrixEditor.noDateYet')}
            {m.status === 'PENDING' && m.instanceId && <> · <Link to={`/workflow/instance?id=${m.instanceId}`}><Truncate text={t('matrixEditor.seeItsApproval')} /></Link></>} · <Link to={`/admin/approval-simulator?docType=${m.docType}&matrixId=${m.id}`}><Truncate text={t('matrixEditor.tryItInThe')} /></Link></p>
          {!editable && <p className="notice" role="note">{m.status === 'PENDING' ? t('matrixEditor.thisVersionWaitsFor') : t('matrixEditor.aVersionInForce')}</p>}
          {notice && <p role="status" className="notice" data-testid="me-notice">{notice}</p>}
          {error && <div role="alert" className="state state-error"><p>{error.form}</p>{error.correlationId && <p className="muted small">{t('matrixEditor.correlationId')}{' '}<code>{error.correlationId}</code></p>}{Object.entries(error.fields ?? {}).map(([k, v]) => <p key={k} className="small">{k}: {v}</p>)}</div>}
          <form onSubmit={(e) => { e.preventDefault(); if (editable && dirty && !save.isPending) doSave(); }} aria-label={t('matrixEditor.rules')} aria-busy={save.isPending} noValidate>
            <fieldset className="matrix-fields" disabled={save.isPending}>
            <Field label={t('matrixEditor.nameOfThisVersion')} name="name" error={error}><input value={form.name} disabled={!editable} maxLength={120} onChange={(e) => change({ name: e.target.value })} /></Field>
            <h2><Truncate text={t('matrixEditor.rules')} lines={2} /></h2>
            <p className="muted small">{t('matrixEditor.theRulesAreRead')}</p>
            {form.rules.map((r, i) => (
              <fieldset className="wf-editor-step" key={i} disabled={!editable} data-testid={`me-rule-${i}`}>
                <legend>{t('matrixEditor.rule', { v: i + 1 })}: {r.name}</legend>
                <div className="form-grid">
                  <Field label={t('matrixEditor.priority')} name={`rules.${i}.priority`} error={error}><input type="number" min={1} value={r.priority} onChange={(e) => setRule(i, { priority: Number(e.target.value) })} /></Field>
                  <Field label={t('matrixEditor.nameOfTheRule')} name={`rules.${i}.name`} error={error}><input value={r.name} maxLength={100} onChange={(e) => setRule(i, { name: e.target.value })} /></Field>
                </div>
                <Conditions rule={r} set={(p) => setRule(i, p)} disabled={!editable} i={i} />
                <Steps rule={r} set={(p) => setRule(i, p)} roles={options.data?.roles ?? []} disabled={!editable} i={i} />
                {editable && <div className="actions"><button type="button" className="btn btn-small btn-danger" disabled={form.rules.length === 1} onClick={() => change({ rules: form.rules.filter((_, k) => k !== i) })}>{t('matrixEditor.removeRule')}<span className="sr-only"> {i + 1}</span></button></div>}
              </fieldset>
            ))}
            {editable && <div className="actions"><button type="button" className="btn" onClick={() => change({ rules: [...form.rules, blankRule((form.rules.reduce((n, r) => Math.max(n, r.priority), 0) || 0) + 10)] })}><Truncate text={t('matrixEditor.addARule')} /></button></div>}
            {editable && (
              <ActionBar>
                <label className="field"><span>{t('matrixEditor.takesEffectFrom')}</span><input type="date" value={from} min={todayIst()} onChange={(e) => setFrom(e.target.value)} /></label>
                <button type="submit" className="btn" disabled={!dirty || save.isPending}><Truncate text={t('matrixEditor.saveDraft')} /></button>
                <button type="button" className="btn" onClick={check}><Truncate text={t('matrixEditor.checkForGaps')} /></button>
                <button type="button" className="btn btn-primary" onClick={() => setConfirm('activate')}><Truncate text={t('matrixEditor.requestActivation')} /></button>
                <button type="button" className="btn btn-danger" onClick={() => setConfirm('delete')}><Truncate text={t('matrixEditor.deleteThisDraft')} /></button>
              </ActionBar>
            )}
            </fieldset>
          </form>
          {checks && (
            <div className={checks.ok ? 'notice' : 'state state-error'} role="status" data-testid="me-checks">
              {checks.ok ? <p>{t('matrixEditor.noDocumentCanFall', { tested: checks.tested ?? '' })}</p> : <p>{t('matrixEditor.theseRulesLeaveGaps')}</p>}
              {checks.problems.map((p, i) => <p key={i} className="small">{p.field}: {p.message}</p>)}
              {checks.gaps.map((g, i) => <p key={i} className="small">{t('matrixEditor.aDocumentLike')}{' '}{JSON.stringify(g)}{' '}{t('matrixEditor.wouldMatchNoRule')}</p>)}
              {checks.shadowed.length > 0 && <p className="small">{t('matrixEditor.neverReachedAnEarlier', { v: checks.shadowed.map((s) => s.name).join(', ') })}.</p>}
            </div>
          )}
          <h2><Truncate text={t('matrixEditor.compareWithAnotherVersion')} lines={2} /></h2>
          <label className="field"><span>{t('matrixEditor.version2')}</span><select value={compareWith} onChange={(e) => setCompareWith(e.target.value)}><option value="">{t('matrixEditor.chooseAVersion')}</option>{(history.data ?? []).filter((v) => v.id !== m.id).map((v) => <option key={v.id} value={v.id}>{t('matrixEditor.version3', { version: v.version ?? '' })} ({defStatusLabels[v.status][1]})</option>)}</select></label>
          {compare.data && (
            <PlainTable title={t('matrixEditor.differences')} rows={compare.data} columns={changeColumns}>
              {(c) => <tr key={c.priority}><td className="num" data-label={t('matrixEditor.priority')}>{c.priority}</td><th scope="row" data-label={t('matrixEditor.rule2')}>{(c.to ?? c.from).name}</th><td data-label={t('engTable.change')}>{t({ SAME: 'engTable.noChange', CHANGED: 'engTable.changed', ADDED: 'engTable.added', REMOVED: 'engTable.removed' }[c.change])}</td></tr>}
            </PlainTable>
          )}
          <p className="muted small">{t('matrixEditor.activationIsARequest')}</p>
        </>
      )}
      <ConfirmDialog open={confirm === 'activate'} title={t('matrixEditor.requestActivationOfThis')} text={t('engText.theRulesAreCheckedForGaps')} confirmLabel={t('engConfirmLabel.requestActivation')} onConfirm={request} onCancel={() => setConfirm(null)} />
      <ConfirmDialog open={confirm === 'delete'} title={t('matrixEditor.deleteThisDraft2')} text={t('engText.theDraftIsRemovedVersionsThat')} confirmLabel={t('engConfirmLabel.delete')} danger onConfirm={async () => { await remove.mutateAsync(id); setDraft(null); setConfirm(null); navigateTo('/admin/approval-matrix', { force: true }); }} onCancel={() => setConfirm(null)} />
    </section>
  );
}
