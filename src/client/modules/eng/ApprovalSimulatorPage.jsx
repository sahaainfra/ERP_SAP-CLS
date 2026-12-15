import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import './ApprovalForms.css';
import { useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission } from '../../platform/feedback/states.jsx';
import { simulate, useMatrixHistory, useMatrixList } from '../../platform/workflow/api.js';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from './common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { todayIst } from '../../platform/forms/dates.js';
import { useT } from '../../platform/i18n/index.js';

// Approval Simulator (part 04.02, section 7.4): enter the facts of a document that does not exist and see the chain it would get: the rule that fits, the steps after
// the authority limits, who would be asked. A version that is not yet active can be tried first. The routing of a real document comes from the same function.
const PRESETS = [['amount', '2500000'], ['days', '12'], ['otHours', '5'], ['changePct', '4'], ['severity', 'major'], ['seniorGrade', 'true'], ['partyType', 'client'], ['highRisk', 'true']];
const value = (t) => (t === 'true' ? true : t === 'false' ? false : t !== '' && !Number.isNaN(Number(t)) ? Number(t) : t);

export default function ApprovalSimulatorPage() {
  const tt = useT('eng');
  usePageTitle(tt('approvalSimulator.approvalSimulator'));
  const q = useSearch();
  const types = useMatrixList({ limit: 100 });
  const [docType, setDocType] = useState(q.get('docType') ?? '');
  const [matrixId, setMatrixId] = useState(q.get('matrixId') ?? '');
  const [projectId, setProjectId] = useState('');
  const [date, setDate] = useState(todayIst());
  const [rows, setRows] = useState([{ key: 'amount', value: '' }]);
  const inputKey = JSON.stringify([docType, matrixId, projectId, date, rows]);
  const [submittedKey, setSubmittedKey] = useState(null);
  const [result, setResult] = useState(null);
  const [failure, setError] = useState(null);
  const error = submittedKey === inputKey ? failure : null;
  const [busy, setBusy] = useState(false);
  const versions = useMatrixHistory(docType);
  if (types.error?.status === 403) return <NoPermission what={tt('engWhat.theApprovalSimulator')} permission="eng.matrix.view" />;
  const run = async (e) => {
    e.preventDefault();
    setSubmittedKey(inputKey);
    setResult(null);
    setBusy(true);
    setError(null);
    try {
      const context = Object.fromEntries(rows.filter((r) => r.key.trim()).map((r) => [r.key.trim(), value(r.value.trim())]));
      setResult(await simulate({ docType, context, date, ...(projectId ? { projectId: Number(projectId) } : {}), ...(matrixId ? { matrixId: Number(matrixId) } : {}) }));
    } catch (er) { setError(errorInfo(er)); setResult(null); } finally { setBusy(false); }
  };
  const set = (i, p) => setRows(rows.map((r, k) => (k === i ? { ...r, ...p } : r)));
  return (
    <section className="eng-workspace" aria-labelledby="as-title" data-testid="approval-simulator">
      <PageHeader id="as-title" title={tt('approvalSimulator.approvalSimulator')} subtitle={tt('approvalSimulator.describeADocumentBy')} />
      {types.isError && <ErrorState title={tt('approvalSimulator.documentType')} error={types.error} onRetry={() => types.refetch()} />}
      {versions.isError && <ErrorState title={tt('approvalSimulator.versionToTry')} error={versions.error} onRetry={() => versions.refetch()} />}
      <form aria-busy={busy} onSubmit={run} aria-label={tt('approvalSimulator.simulateAnApproval')} className="form-grid">
        <Field label={tt('approvalSimulator.documentType')} name="docType" error={error}>
          <select required value={docType} onChange={(e) => { setDocType(e.target.value); setMatrixId(''); setResult(null); }}><option value="">{tt('approvalSimulator.chooseADocumentType')}</option>{(types.data?.docTypes ?? []).map((t) => <option key={t.docType} value={t.docType}>{t.label}</option>)}</select>
        </Field>
        <Field label={tt('approvalSimulator.versionToTry')} name="matrixId" error={error} hint={tt('engHint.theOneInForceUnlessYou')}><select value={matrixId} onChange={(e) => setMatrixId(e.target.value)} disabled={!docType}><option value="">{tt('approvalSimulator.theVersionInForce')}</option>{(versions.data ?? []).map((v) => <option key={v.id} value={v.id}>{tt('approvalSimulator.version', { version: v.version ?? '' })} ({v.status.toLowerCase()})</option>)}</select></Field>
        <Field label={tt('approvalSimulator.date')} name="date" error={error}><input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></Field>
        <Field label={tt('approvalSimulator.projectNumberOptional')} name="projectId" error={error} hint={tt('engHint.aProjectMayHaveAMatrix')}><input inputMode="numeric" value={projectId} onChange={(e) => setProjectId(e.target.value.replace(/\D/g, ''))} /></Field>
        <fieldset className="wf-editor-step"><legend>{tt('approvalSimulator.factsOfTheDocument')}</legend>
          {rows.map((r, i) => (
            <div className="wf-inline" key={i}>
              <label className="field"><span>{tt('approvalSimulator.field')}</span><input value={r.key} maxLength={60} onChange={(e) => set(i, { key: e.target.value })} /></label>
              <label className="field"><span>{tt('approvalSimulator.value')}</span><input value={r.value} onChange={(e) => set(i, { value: e.target.value })} /></label>
              <button type="button" className="btn btn-small" onClick={() => setRows(rows.filter((_, k) => k !== i))}>{tt('approvalSimulator.remove')}<span className="sr-only">{' '}{tt('approvalSimulator.fact', { v: i + 1 })}</span></button>
            </div>
          ))}
          <div className="wf-inline">{PRESETS.map(([k, v]) => <button key={k} type="button" className="btn btn-small" onClick={() => setRows([...rows.filter((r) => r.key !== k), { key: k, value: v }])}><Truncate text={tt('approvalSimulator.add', { k: k ?? '' })} /></button>)}
            <button type="button" className="btn btn-small" onClick={() => setRows([...rows, { key: '', value: '' }])}><Truncate text={tt('approvalSimulator.addAnotherFact')} /></button></div>
          <p className="muted small">{tt('approvalSimulator.amountsAreInRupees')}</p>
        </fieldset>
        <ActionBar><button type="submit" className="btn btn-primary" disabled={busy || !docType}><Truncate text={tt('approvalSimulator.showTheChain')} /></button></ActionBar>
      </form>
      {error && <div role="alert" className="state state-error"><p>{error.form}</p>{error.correlationId && <p className="muted small">{tt('approvalSimulator.correlationId')}{' '}<code>{error.correlationId}</code></p>}</div>}
      {submittedKey === inputKey && result && (
        <section aria-labelledby="as-result" data-testid="as-result">
          <h2 id="as-result"><Truncate text={tt('approvalSimulator.theChain')} lines={2} /></h2>
          {!result.found && <p className="notice" role="note">{result.message}</p>}
          {result.found && !result.matched && <p role="alert" className="error">{result.message}</p>}
          {result.matched && (
            <>
              <p>{tt('approvalSimulator.rule')}{' '}<strong data-testid="as-rule">{result.trace.rule}</strong>{' '}{tt('approvalSimulator.priorityOfVersionDecides', { priority: result.trace.priority ?? '', matrixVersion: result.trace.matrixVersion ?? '' })}{' '}<Link to={`/admin/approval-matrix/editor?id=${result.trace.matrixId}`}><Truncate text={tt('approvalSimulator.openThatVersion')} /></Link></p>
              <ol className="wf-diagram" aria-label={tt('approvalSimulator.stepsOfTheChain')} data-testid="as-steps">
                {result.steps.map((s, i) => (
                  <li key={s.code} className={`wf-step${s.applies ? '' : ' wf-step-skipped'}`}>
                    <span className="wf-step-no" aria-hidden="true">{i + 1}</span>
                    <strong><Truncate text={s.name} /></strong>
                    <span className="small">{s.approvers.map((a) => a.label).join(s.mode === 'parallel_all' ? ' and ' : ' / ')}</span>
                    {s.approvers.some((a) => a.holders.length > 0) && <span className="muted small">{s.approvers.flatMap((a) => a.holders).join(', ')}</span>}
                    {s.slaHours && <span className="muted small">{tt('approvalSimulator.workingHours', { slaHours: s.slaHours ?? '' })}</span>}
                    {s.condition && <span className="muted small">{tt('approvalSimulator.onlyWhen', { field: s.condition.field ?? '' })} {s.condition.op} {String(s.condition.value)}</span>}
                    <StatusBadge status={s.applies ? 'submitted' : 'cancelled'} label={s.applies ? tt('approvalSimulator.applies') : tt('approvalSimulator.doesNotApplyTo')} />
                  </li>
                ))}
              </ol>
              {result.trace.skipped?.length > 0 && (
                <div className="notice" role="note" data-testid="as-skipped">
                  {result.trace.skipped.map((k) => <p key={k.step}>{tt('approvalSimulator.wasPassedOver', { role: k.role ?? '', reason: k.reason ?? '' })}. {k.takenBy ? `${k.takenBy} takes the step.` : tt('approvalSimulator.nobodyAboveHasThe')}</p>)}
                </div>
              )}
            </>
          )}
        </section>
      )}
    </section>
  );
}
