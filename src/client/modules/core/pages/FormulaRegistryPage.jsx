import CollectionTable from '../components/CollectionTable.jsx';
import './setup.css';
import Truncate from '../../../platform/design/Truncate.jsx';
import { ActionBar } from '../../../platform/forms/layout.jsx';
import { useMemo, useRef, useState } from 'react';
import {
  useConversions, useConvertUnits, useCreateConversion, useCreateFormula, useCreateVersion, useFormula, useFormulas, useRemoveConversion, useRequestActivation,
  useStartShadow, useStopShadow, useTestFormula, useUoms, useUpdateVersion,
} from '../api/index.js';
import { TraceView } from '../components/TraceView.jsx';
import { toCsv } from '../../../platform/format.js';
import { todayIST } from '../../../../shared/dates.js';
import { Field, FormDialog, Link, QueryState, can, downloadCsv, errorInfo, navigateTo, usePageTitle } from './ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

import './FormulaRegistryPage.css';

const conversionsDataFields = [
  { key: 'from', label: 'formulaRegistry.n1Of' },
  { key: 'factor', label: 'formulaRegistry.equals', type: 'number' },
  { key: 'to', label: 'formulaRegistry.of' },
  { key: 'scope', label: 'formulaRegistry.appliesTo', value: row => [row.scope, row.itemCode].join(' ') },
];
const versionsFields = [
  { key: 'version', label: 'formulaRegistry.version', type: 'number' },
  { key: 'state', label: 'formulaRegistry.state', type: 'status' },
  { key: 'effectiveFrom', label: 'formulaRegistry.from', type: 'date' },
  { key: 'effectiveTo', label: 'formulaRegistry.to', type: 'date' },
  { key: 'activatedBy', label: 'formulaRegistry.activatedBy' },
];

const POLICIES = [['half_up', 'Half up (commercial)'], ['bankers', "Banker's (half even, statutory)"], ['down', 'Down'], ['up', 'Up']];
const OWNERS = ['boq', 'billing', 'stores', 'tax', 'payroll', 'finance', 'projects', 'core'];
const STATE_CHIP = { current: 'chip-on', future: 'chip-status-soft-closed', past: 'chip-off', draft: 'chip-status-soft-closed', shadow: 'chip-status-open', retired: 'chip-off' };
const json = (v) => JSON.stringify(v, null, 2);

/** The fields of a formula version, shared by "new formula", "new version" and "edit draft". Values arrive and leave as text. */
function VersionFields({ base, error, withCode = false }) {
  const t = useT('core');
  return (
    <>
      {withCode && (
        <>
          <Field label={t('formulaRegistry.code')} name="code" error={error} hint={t('ui.moduleNameInLowerCaseFor')}><input name="code" required /></Field>
          <Field label={t('formulaRegistry.owningModule')} name="ownerModule" error={error}><select name="ownerModule" defaultValue="boq">{OWNERS.map((o) => <option key={o}>{o}</option>)}</select></Field>
          <label className="check"><input name="financial" type="checkbox" />{' '}{t('formulaRegistry.financialFormulaTheCfo')}</label>
        </>
      )}
      <Field label={t('formulaRegistry.description')} name="description" error={error}><input name="description" required minLength={5} maxLength={300} defaultValue={base?.description ?? ''} /></Field>
      <Field label={t('formulaRegistry.formula')} name="expression" error={error} hint={t('ui.oneStepPerLineNameExpression')}>
        <textarea name="expression" rows="7" required className="mono" defaultValue={base?.expression ?? ''} />
      </Field>
      <Field label={t('formulaRegistry.inputsJson')} name="inputs" error={error} hint={t('ui.nameQuantityTypeQuantityMin0')}>
        <textarea name="inputs" rows="5" required className="mono" defaultValue={json(base?.inputs ?? [])} />
      </Field>
      <Field label={t('formulaRegistry.outputsJson')} name="outputs" error={error} hint={t('ui.nameAmountTypeMoneyEachMust')}>
        <textarea name="outputs" rows="3" required className="mono" defaultValue={json(base?.outputs ?? [])} />
      </Field>
      <div className="row">
        <Field label={t('formulaRegistry.rounding')} name="roundingPolicy" error={error}><select name="roundingPolicy" defaultValue={base?.roundingPolicy ?? 'half_up'}>{POLICIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        <Field label={t('formulaRegistry.effectiveFrom')} name="effectiveFrom" error={error} hint={t('ui.todayOrLater')}><input name="effectiveFrom" type="date" required defaultValue={base?.effectiveFrom && base.effectiveFrom >= todayIST() ? base.effectiveFrom : todayIST()} /></Field>
      </div>
      <Field label={t('formulaRegistry.testCasesJson')} name="tests" error={error} hint={t('ui.inputsExpectAmount126543A')}>
        <textarea name="tests" rows="5" className="mono" defaultValue={json(base?.tests ?? [])} />
      </Field>
    </>
  );
}

/** Turn the form into the API body; JSON fields that do not parse are reported at the field. */
function readVersionForm(f, withCode, t) {
  const fieldErrors = {};
  const parse = (name) => {
    try {
      const value = JSON.parse(String(f.get(name)) || '[]');
      if (!Array.isArray(value)) fieldErrors[name] = t('formulaRegistry.jsonArray');
      else if (name === 'outputs' && !value.length) fieldErrors[name] = t('formulaRegistry.outputRequired');
      return value;
    } catch {
      fieldErrors[name] = t('formulaRegistry.invalidJson');
      return [];
    }
  };
  const body = {
    description: String(f.get('description')), expression: String(f.get('expression')), inputs: parse('inputs'), outputs: parse('outputs'),
    roundingPolicy: String(f.get('roundingPolicy')), effectiveFrom: String(f.get('effectiveFrom')), tests: parse('tests'), reason: String(f.get('reason')),
  };
  if (withCode) Object.assign(body, { code: String(f.get('code')), ownerModule: String(f.get('ownerModule')), financial: f.get('financial') === 'on' });
  return { body, fieldErrors };
}

function TestBench({ code, version }) {
  const t = useT('core');
  const test = useTestFormula();
  const [values, setValues] = useState({});
  const [error, setError] = useState(null);
  const set = (name) => (e) => setValues((v) => ({ ...v, [name]: e.target.value }));
  const run = async (e) => {
    e.preventDefault();
    setError(null);
    const inputs = {};
    for (const i of version.inputs) {
      const raw = values[i.name];
      if (raw === undefined || raw === '') continue;
      inputs[i.name] = i.type === 'boolean' ? raw === 'true' : raw;
    }
    try {
      await test.mutateAsync({ code, version: version.version, inputs });
    } catch (err) {
      setError({ form: err.message, correlationId: err.correlationId, fields: {} });
    }
  };
  return (
    <section aria-labelledby="bench-title" className="card">
      <h3 id="bench-title">{t('formulaRegistry.testBenchVersion', { version: version.version ?? '' })}</h3>
      <form onSubmit={run} className="form-grid" aria-label={t('formulaRegistry.testBench')}>
        {version.inputs.map((i) => (
          <Field key={i.name} label={`${i.label ?? i.name} (${i.type})`} name={i.name} error={error}>
            {i.allowed ? (
              <select value={values[i.name] ?? ''} onChange={set(i.name)} data-testid={`bench-${i.name}`}><option value="">{t('formulaRegistry.select')}</option>{i.allowed.map((a) => <option key={a}>{a}</option>)}</select>
            ) : i.type === 'boolean' ? (
              <select value={values[i.name] ?? ''} onChange={set(i.name)} data-testid={`bench-${i.name}`}><option value="">{t('formulaRegistry.select')}</option><option value="true">{t('formulaRegistry.true')}</option><option value="false">{t('formulaRegistry.false')}</option></select>
            ) : (
              <input value={values[i.name] ?? ''} onChange={set(i.name)} inputMode={i.type === 'string' ? 'text' : 'decimal'} data-testid={`bench-${i.name}`} />
            )}
          </Field>
        ))}
        <ActionBar><button type="submit" className="btn btn-primary" disabled={test.isPending}>{test.isPending ? t('formulaRegistry.calculating') : t('formulaRegistry.calculate')}</button></ActionBar>
      </form>
      {error && <p className="field-error" role="alert">{error.form}{error.correlationId && <>{' '}{t('formulaRegistry.correlationId')}{' '}<code>{error.correlationId}</code>)</>}</p>}
      {test.data && !error && (
        <div data-testid="bench-result">
          <h4>{t('formulaRegistry.result')}</h4>
          <ul className="plain">{Object.entries(test.data.result).map(([k, v]) => <li key={k}><code>{k}</code> = <strong data-testid={`result-${k}`}>{v}</strong></li>)}</ul>
          <details open><summary>{t('formulaRegistry.showCalculation')}</summary><TraceView trace={test.data.trace} /></details>
        </div>
      )}
    </section>
  );
}

function Units({ canManage }) {
  const t = useT('core');
  const uoms = useUoms();
  const [item, setItem] = useState('');
  const conversions = useConversions(item);
  const convert = useConvertUnits();
  const create = useCreateConversion();
  const remove = useRemoveConversion();
  const [bench, setBench] = useState({ quantity: '100', from: 'BAG', to: 'MT', itemCode: '' });
  const [error, setError] = useState(null);
  const [addError, setAddError] = useState(null);
  const [notice, setNotice] = useState('');
  const dialog = useRef(null);
  const codes = uoms.data?.map((u) => u.code) ?? [];
  const run = async (e) => {
    e.preventDefault();
    setError(null);
    try {
      await convert.mutateAsync({ quantity: bench.quantity, from: bench.from, to: bench.to, ...(bench.itemCode ? { itemCode: bench.itemCode } : {}) });
    } catch (err) {
      setError(errorInfo(err));
    }
  };
  const add = async (f) => {
    setAddError(null);
    try {
      await create.mutateAsync({ from: String(f.get('from')), to: String(f.get('to')), factor: String(f.get('factor')), itemCode: String(f.get('itemCode')) || undefined, reason: String(f.get('reason')) });
      dialog.current?.close();
      setNotice('Conversion added.');
    } catch (err) {
      setAddError(errorInfo(err));
    }
  };
  return (
    <details className="card" data-testid="units-panel">
      <summary><strong>{t('formulaRegistry.unitsOfMeasureAnd')}</strong></summary>
      <p className="muted small">{t('formulaRegistry.anItemSpecificFactor')}</p>
      <QueryState query={uoms} what={t('ui.unitsOfMeasure')} permission="core.calc.view" />
      <form onSubmit={run} className="row" aria-label={t('formulaRegistry.convertUnits')}>
        <Field label={t('formulaRegistry.quantity')} name="quantity" error={error}><input value={bench.quantity} onChange={(e) => setBench({ ...bench, quantity: e.target.value })} inputMode="decimal" /></Field>
        <Field label={t('formulaRegistry.from')} name="from" error={error}><select value={bench.from} onChange={(e) => setBench({ ...bench, from: e.target.value })} data-testid="conv-from">{codes.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label={t('formulaRegistry.to')} name="to" error={error}><select value={bench.to} onChange={(e) => setBench({ ...bench, to: e.target.value })} data-testid="conv-to">{codes.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label={t('formulaRegistry.itemCodeOptional')} name="itemCode" error={error}><input value={bench.itemCode} onChange={(e) => setBench({ ...bench, itemCode: e.target.value })} data-testid="conv-item" /></Field>
        <button type="submit" className="btn btn-primary" disabled={convert.isPending || !codes.length}>{convert.isPending ? t('formulaRegistry.calculating') : t('formulaRegistry.convert')}</button>
      </form>
      {error && <p className="field-error" role="alert">{error.form}</p>}
      {convert.data && !error && (
        <p data-testid="conv-result" role="status">
          <strong>{convert.data.result}</strong> {convert.variables.to}
          <span className="muted small">{' '}{t('formulaRegistry.via')}{' '}{convert.data.path.length === 0 ? t('formulaRegistry.noConversionNeeded') : convert.data.path.map((p) => `${p.from} x ${p.factor} = ${p.to} (${p.source})`).join(', then ')}</span>
        </p>
      )}
      <div className="toolbar">
        <label className="field field-inline"><span>{t('formulaRegistry.showFactorsForItem')}</span><input value={item} onChange={(e) => setItem(e.target.value)} placeholder={t('formulaRegistry.allGenericFactors')} /></label>
        <button type="button" className="btn" disabled={!canManage || !codes.length} title={canManage ? '' : t('formulaRegistry.needsCoreCalcManage')} onClick={() => { setAddError(null); dialog.current?.showModal(); }}><Truncate text={t('formulaRegistry.addConversion')} /></button>
      </div>
      <p role="status" className="notice">{notice}</p>
      {remove.isError && <p role="alert" className="field-error">{remove.error.message}</p>}
      <QueryState query={conversions} what={t('ui.conversions')} permission="core.calc.view" />
      {conversions.data && (
        <CollectionTable t={t} title={t('formulaRegistry.conversionFactors')} rows={conversions.data}
          fields={conversionsDataFields} actions={t('ui.actions')}>
          {(c) => (
              <tr key={c.id}>
                <td data-label={t('formulaRegistry.n1Of')}>{c.from}</td><td data-label={t('formulaRegistry.equals')} className="num">{c.factor}</td><td data-label={t('formulaRegistry.of')}>{c.to}</td>
                <td data-label={t('formulaRegistry.appliesTo')}><span className={`chip ${c.scope === 'item' ? 'chip-status-open' : 'chip-off'}`}>{c.scope === 'item' ? c.itemCode : t('formulaRegistry.everyItem')}</span></td>
                <td>{canManage && <button type="button" className="link" disabled={remove.isPending} onClick={() => remove.mutate(c.id)} aria-label={`Remove ${c.from} to ${c.to} for ${c.itemCode ?? 'every item'}`}><Truncate text={t('formulaRegistry.remove')} /></button>}</td>
              </tr>
            )}
        </CollectionTable>
      )}
      <FormDialog dialogRef={dialog} title={t('formulaRegistry.addAConversionFactor')} error={addError} busy={create.isPending} submitLabel={t('ui.add')} onSubmit={add}>
        <Field label={t('formulaRegistry.fromUnit')} name="from" error={addError}><select name="from" defaultValue={bench.from}>{codes.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label={t('formulaRegistry.toUnit')} name="to" error={addError}><select name="to" defaultValue={bench.to}>{codes.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label={t('formulaRegistry.n1FromUnitEquals')} name="factor" error={addError} hint={t('ui.forExample50For1Bag')}><input name="factor" required inputMode="decimal" /></Field>
        <Field label={t('formulaRegistry.itemCodeLeaveEmpty')} name="itemCode" error={addError}><input name="itemCode" maxLength={40} /></Field>
      </FormDialog>
    </details>
  );
}

export default function FormulaRegistryPage({ session }) {
  const t = useT('core');
  usePageTitle(t('formulaRegistry.formulaRegistry'));
  const canManage = can(session, 'core.calc.manage');
  const [q, setQ] = useState('');
  const [owner, setOwner] = useState('');
  const [code, setCode] = useState(null);
  const [versionNo, setVersionNo] = useState(null);
  const list = useFormulas({ q, owner });
  const detail = useFormula(code);
  const createFormula = useCreateFormula();
  const createVersion = useCreateVersion();
  const updateVersion = useUpdateVersion();
  const startShadow = useStartShadow();
  const stopShadow = useStopShadow();
  const requestActivation = useRequestActivation();
  const [editor, setEditor] = useState({ kind: 'formula', base: null });
  const dialogKind = editor.kind;
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const formDialog = useRef(null);
  const reasonDialog = useRef(null);
  const [reasonAction, setReasonAction] = useState(null);

  const formulas = list.isSuccess && !list.isPlaceholderData ? list.data.data : [];
  const versions = detail.data?.versions ?? [];
  const selected = useMemo(() => versions.find((v) => v.version === versionNo) ?? versions.find((v) => v.state === 'current') ?? versions[0] ?? null, [versions, versionNo]);

  const openForm = (kind) => {
    setEditor({ kind, base: kind === 'formula' ? null : selected });
    setError(null);
    formDialog.current?.showModal();
  };
  const submitForm = async (f) => {
    setError(null);
    const { body, fieldErrors } = readVersionForm(f, dialogKind === 'formula', t);
    const firstInvalid = Object.keys(fieldErrors)[0];
    if (firstInvalid) {
      setError({ form: t('formulaRegistry.correctFields'), fields: fieldErrors });
      formDialog.current.querySelector(`[name="${firstInvalid}"]`)?.focus();
      return;
    }
    try {
      let out;
      if (dialogKind === 'formula') out = await createFormula.mutateAsync(body);
      else if (dialogKind === 'version') out = await createVersion.mutateAsync({ code, ...body });
      else out = await updateVersion.mutateAsync({ code, versionNo: editor.base.version, rowVersion: editor.base.rowVersion, ...body });
      formDialog.current?.close();
      setCode(out.code);
      setVersionNo(out.version);
      setNotice(`Version ${out.version} of ${out.code} saved as a draft. Add tests, try it on the bench, compare it in shadow mode, then ask for activation.`);
    } catch (err) {
      const failure = errorInfo(err);
      // The engine reports expression problems under "formula" and schema errors under nested JSON paths.
      const fields = {};
      for (const [path, message] of Object.entries(failure.fields)) {
        const field = path === 'formula' ? 'expression' : path.split(/[.[]/)[0];
        fields[field] ??= message;
      }
      setError({ ...failure, fields });
      formDialog.current.querySelector('form')?.elements.namedItem(Object.keys(fields)[0])?.focus();
    }
  };
  const askReason = (kind) => {
    setReasonAction(kind);
    setError(null);
    reasonDialog.current?.showModal();
  };
  const submitReason = async (f) => {
    setError(null);
    const reason = String(f.get('reason'));
    try {
      if (reasonAction === 'shadow') await startShadow.mutateAsync({ code, version: selected.version, reason });
      else if (reasonAction === 'stop') await stopShadow.mutateAsync({ code, version: selected.version, reason });
      else await requestActivation.mutateAsync({ code, version: selected.version, reason });
      reasonDialog.current?.close();
      setNotice(
        reasonAction === 'shadow' ? `Version ${selected.version} now runs beside the active version; differences are collected.` : reasonAction === 'stop' ? 'Shadow mode stopped.' : `Activation requested. It needs approval by ${detail.data.approvalChain.join(', then ')}: open Approvals to decide.`,
      );
    } catch (err) {
      setError(errorInfo(err));
    }
  };
  const exportCsv = () =>
    downloadCsv('formulas.csv', toCsv(['Code', 'Description', 'Owner', 'Financial', 'Current version', 'Latest version', 'Rounding'], formulas.map((f) => [f.code, f.description, f.ownerModule, f.financial ? 'Yes' : 'No', f.currentVersion ?? '', f.latestVersion, f.roundingPolicy])), undefined, formulas.length);

  return (
    <section data-setup-page="" className="formula-registry" aria-labelledby="page-title">
      <nav aria-label={t('formulaRegistry.breadcrumb')} className="breadcrumb">{t('formulaRegistry.administrationCalculationsFormulaRegistry')}</nav>
      <PageHeader id="page-title" title={t('formulaRegistry.formulaRegistry')} actions={<><Link to="/admin/formulas/shadow">{t('formulaRegistry.shadowComparison')}</Link><button type="button" className="btn" onClick={exportCsv} disabled={formulas.length === 0}><Truncate text={t('formulaRegistry.exportCsv')} /></button><button type="button" className="btn btn-primary" disabled={!canManage} title={canManage ? '' : t('formulaRegistry.needsCoreCalcManage2')} onClick={() => openForm('formula')}><Truncate text={t('formulaRegistry.newFormula')} /></button></>} subtitle={t('formulaRegistry.everyBusinessCalculationIs')} />
      <p role="status" className="notice">{notice}</p>

      <div className="toolbar">
        <label className="field field-inline"><span className="sr-only">{t('formulaRegistry.searchFormulas')}</span><input type="search" placeholder={t('formulaRegistry.searchCodeOrDescription')} value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <label className="field field-inline"><span>{t('formulaRegistry.owner')}</span><select value={owner} onChange={(e) => setOwner(e.target.value)}><option value="">{t('formulaRegistry.all')}</option>{OWNERS.map((o) => <option key={o}>{o}</option>)}</select></label>
      </div>
      <QueryState query={list.isPlaceholderData ? { isPending: true } : list} what={t('ui.theFormulaRegistry')} permission="core.calc.view" />
      {list.isSuccess && !list.isPlaceholderData && formulas.length === 0 && <div className="state"><h2>{t('formulaRegistry.noFormulasMatch')}</h2><p>{q || owner ? t('formulaRegistry.nothingMatchesThoseFilters') : t('formulaRegistry.noFormulaIsRegistered')}</p>{(q || owner) && <button type="button" className="btn" onClick={() => { setQ(''); setOwner(''); }}><Truncate text={t('formulaRegistry.clearFilters')} /></button>}</div>}
      {formulas.length > 0 && (
        <div className="table-wrap">
          <table>
            <caption className="sr-only">{t('formulaRegistry.registeredFormulas')}</caption>
            <thead><tr><th>{t('formulaRegistry.formula')}</th><th>{t('formulaRegistry.owner')}</th><th>{t('formulaRegistry.rounding')}</th><th className="num">{t('formulaRegistry.inForce')}</th><th className="num">{t('formulaRegistry.latest')}</th><th>{t('formulaRegistry.pending')}</th><th /></tr></thead>
            <tbody>
              {formulas.map((f) => (
                <tr key={f.code} className={code === f.code ? 'row-selected' : ''} data-testid={`formula-${f.code}`}>
                  <td data-label={t('formulaRegistry.formula')}><code>{f.code}</code>{f.financial && <span className="chip chip-off">{' '}{t('formulaRegistry.financial')}</span>}<div className="muted small">{f.description}</div></td>
                  <td data-label={t('formulaRegistry.owner')}>{f.ownerModule}</td>
                  <td data-label={t('formulaRegistry.rounding')}>{f.roundingPolicy === 'bankers' ? t('formulaRegistry.bankerS') : f.roundingPolicy.replace('_', ' ')}</td>
                  <td data-label={t('formulaRegistry.inForce')} className="num">{f.currentVersion ? `v${f.currentVersion}` : '-'}</td>
                  <td data-label={t('formulaRegistry.latest')} className="num">v{f.latestVersion}</td>
                  <td data-label={t('formulaRegistry.pending')}>{f.hasDraft && <span className="chip chip-status-soft-closed">{t('formulaRegistry.draft')}</span>} {f.hasShadow && <span className="chip chip-status-open">{t('formulaRegistry.shadow')}</span>}</td>
                  <td><button type="button" className="link" onClick={() => { setCode(f.code); setVersionNo(null); }} aria-label={`Open ${f.code}`}><Truncate text={t('formulaRegistry.open')} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {code && (
        <section aria-labelledby="detail-title" className="card" data-testid="formula-detail">
          <QueryState query={detail} what={t('ui.theFormula')} permission="core.calc.view" />
          {detail.data && selected && (
            <>
              <div className="page-head">
                <h2 id="detail-title"><code>{detail.data.code}</code></h2>
                <button type="button" className="btn" disabled={!canManage} onClick={() => openForm('version')} title={canManage ? '' : t('formulaRegistry.needsCoreCalcManage')}><Truncate text={t('formulaRegistry.newVersion')} /></button>
              </div>
              <p className="muted">{detail.data.description}{t('formulaRegistry.ownerNewVersionsAre', { ownerModule: detail.data.ownerModule ?? '' })}{' '}<strong>{detail.data.approvalChain.join(', then ')}</strong>.</p>
              <CollectionTable t={t} title={t('formulaRegistry.versionsOf', { code: detail.data.code ?? '' })} rows={versions}
                fields={versionsFields} actions={t('ui.actions')}>
                {(v) => (
                    <tr key={v.version} className={v.version === selected.version ? 'row-selected' : ''} data-testid={`version-${v.version}`}>
                      <td data-label={t('formulaRegistry.version')}><button type="button" className="link" onClick={() => setVersionNo(v.version)} aria-label={`Show version ${v.version}`}>v{v.version}</button></td>
                      <td data-label={t('formulaRegistry.state')}><span className={`chip ${STATE_CHIP[v.state]}`}>{v.state}</span>{v.activationRequestId ? <div className="muted small">{t('formulaRegistry.activationRequested')}</div> : null}</td>
                      <td data-label={t('formulaRegistry.from')}>{v.effectiveFrom}</td><td data-label={t('formulaRegistry.to')}>{v.effectiveTo ?? t('formulaRegistry.open2')}</td><td data-label={t('formulaRegistry.activatedBy')}>{v.activatedBy ?? '-'}</td>
                      <td />
                    </tr>
                  )}
              </CollectionTable>

              <h3>{t('formulaRegistry.version2', { version: selected.version ?? '' })}</h3>
              <p>{selected.description}</p>
              <pre className="payload" data-testid="expression">{selected.expression}</pre>
              <div className="table-wrap">
                <table>
                  <caption className="sr-only">{t('formulaRegistry.inputsAndOutputs')}</caption>
                  <thead><tr><th>{t('formulaRegistry.kind')}</th><th>{t('formulaRegistry.name')}</th><th>{t('formulaRegistry.type')}</th><th>{t('formulaRegistry.rule')}</th></tr></thead>
                  <tbody>
                    {selected.inputs.map((i) => <tr key={`i-${i.name}`}><td data-label={t('formulaRegistry.kind')}>{t('formulaRegistry.input')}</td><td data-label={t('formulaRegistry.name')}><code>{i.name}</code></td><td data-label={t('formulaRegistry.type')}>{i.type}</td><td data-label={t('formulaRegistry.rule')}>{[i.min !== undefined && `min ${i.min}`, i.max !== undefined && `max ${i.max}`, i.allowed && `one of ${i.allowed.join(', ')}`].filter(Boolean).join('; ') || '-'}</td></tr>)}
                    {selected.outputs.map((o) => <tr key={`o-${o.name}`}><td data-label={t('formulaRegistry.kind')}>{t('formulaRegistry.output')}</td><td data-label={t('formulaRegistry.name')}><code>{o.name}</code></td><td data-label={t('formulaRegistry.type')}>{o.type}</td><td data-label={t('formulaRegistry.rule')}>{o.label ?? '-'}</td></tr>)}
                  </tbody>
                </table>
              </div>
              <p className="muted small">{t('formulaRegistry.testCaseSRounding', { testsCount: selected.tests.length ?? '' })}{' '}{POLICIES.find(([p]) => p === selected.roundingPolicy)?.[1]}.</p>

              {canManage && (
                <div className="actions">
                  {selected.status === 'DRAFT' && <button type="button" className="btn" onClick={() => openForm('edit')}><Truncate text={t('formulaRegistry.editDraft')} /></button>}
                  {selected.status === 'DRAFT' && <button type="button" className="btn" onClick={() => askReason('shadow')}><Truncate text={t('formulaRegistry.startShadowMode')} /></button>}
                  {selected.status === 'SHADOW' && <button type="button" className="btn" onClick={() => askReason('stop')}><Truncate text={t('formulaRegistry.stopShadowMode')} /></button>}
                  {['DRAFT', 'SHADOW'].includes(selected.status) && <button type="button" className="btn btn-primary" disabled={Boolean(selected.activationRequestId)} onClick={() => askReason('activate')}><Truncate text={t('formulaRegistry.requestActivation')} /></button>}
                  {selected.status === 'SHADOW' && <button type="button" className="btn" onClick={() => navigateTo(`/admin/formulas/shadow?code=${detail.data.code}&candidate=${selected.version}`)}><Truncate text={t('formulaRegistry.seeTheComparison')} /></button>}
                </div>
              )}
              <TestBench key={`${detail.data.code}-${selected.version}`} code={detail.data.code} version={selected} />
            </>
          )}
        </section>
      )}

      <Units canManage={canManage} />

      <FormDialog
        dialogRef={formDialog}
        title={dialogKind === 'formula' ? t('formulaRegistry.newFormula') : dialogKind === 'version' ? `New version of ${code}` : `Edit draft version ${selected?.version ?? ''}`}
        error={error}
        busy={createFormula.isPending || createVersion.isPending || updateVersion.isPending}
        submitLabel={t('ui.saveDraft')}
        onSubmit={submitForm}
      >
        <VersionFields key={`${dialogKind}-${code}-${editor.base?.version}-${editor.base?.rowVersion}`} base={editor.base} error={error} withCode={dialogKind === 'formula'} />
      </FormDialog>

      <FormDialog
        dialogRef={reasonDialog}
        title={reasonAction === 'shadow' ? t('formulaRegistry.startShadowMode') : reasonAction === 'stop' ? t('formulaRegistry.stopShadowMode') : t('formulaRegistry.requestActivation')}
        error={error}
        busy={startShadow.isPending || stopShadow.isPending || requestActivation.isPending}
        submitLabel={reasonAction === 'activate' ? 'Send for approval' : 'Confirm'}
        onSubmit={submitReason}
      >
        <p>
          {reasonAction === 'shadow' && t('formulaRegistry.theDraftRunsBeside')}
          {reasonAction === 'stop' && t('formulaRegistry.theVersionStopsBeing')}
          {reasonAction === 'activate' && `The version must pass its own tests and start today or later. It needs approval by ${detail.data?.approvalChain.join(', then ')}. Nothing changes until the last approver agrees.`}
        </p>
      </FormDialog>
    </section>
  );
}
