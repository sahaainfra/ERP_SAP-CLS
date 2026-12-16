import CollectionTable from '../components/CollectionTable.jsx';
import './setup.css';
import Truncate from '../../../platform/design/Truncate.jsx';
import { flushSync } from 'react-dom';
import { useRef, useState } from 'react';
import { useParameterDefinitions, useParameters, useSetParameter } from '../api/index.js';
import { formatDate } from '../../../platform/format.js';
import { Field, FormDialog, QueryState, can, errorInfo, useOneAtATime, usePageTitle } from './ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

import { todayIST } from '../../../../shared/dates.js';
import './ParametersPage.css';

const defsDataFields = [
  { key: 'key', label: 'parameters.parameter', value: row => [row.key, row.description].join(' ') },
  { key: 'dataType', label: 'parameters.type', type: 'status' },
  { key: 'default', label: 'parameters.default', value: row => JSON.stringify(row.default) },
  { key: 'range', label: 'parameters.allowedRange', value: row => row.allowed?.join(', ') ?? [row.min, row.max].join(' ') },
];
const rowsDataFields = [
  { key: 'scopeType', label: 'parameters.scope' },
  { key: 'value', label: 'parameters.value' },
  { key: 'effectiveFrom', label: 'parameters.from', type: 'date' },
  { key: 'effectiveTo', label: 'parameters.to', type: 'date' },
  { key: 'state', label: 'parameters.state', type: 'status' },
  { key: 'changedBy', label: 'parameters.setBy' },
  { key: 'reason', label: 'parameters.reason' },
];

function valueFor(def, raw) {
  if (def.dataType === 'integer') return Number(raw);
  if (def.dataType === 'boolean') return raw === 'true';
  return raw;
}

function valueControl(def, t) {
  if (def.dataType === 'boolean') {
    return (
      <select name="value" defaultValue={String(def.default)}>
        <option value="true">{t('parameters.true')}</option>
        <option value="false">{t('parameters.false')}</option>
      </select>
    );
  }
  if (def.allowed?.length) {
    return (
      <select name="value" defaultValue={String(def.default)}>
        {def.allowed.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    );
  }
  if (def.dataType === 'integer') {
    return <input name="value" type="number" step="1" min={def.min ?? undefined} max={def.max ?? undefined} required />;
  }
  return <input name="value" type={def.dataType === 'date' ? 'date' : 'text'} required />;
}

export default function ParametersPage({ session }) {
  const t = useT('core');
  usePageTitle(t('parameters.systemParameters'));
  const defs = useParameterDefinitions();
  const [key, setKey] = useState('');
  const rows = useParameters(key);
  const setParam = useSetParameter();
  const [target, setTarget] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [scope, setScope] = useState('');
  const [initialScope, setInitialScope] = useState('');
  const [dialogKey, setDialogKey] = useState(0);
  const once = useOneAtATime();
  const dialog = useRef(null);
  const canCompany = can(session, 'core.param.configure');
  const canSystem = can(session, 'core.param.configure_system');

  const permitted = (scopeType) => scopeType === 'system' ? canSystem : canCompany;
  const edit = (def) => {
    const defaultScope = def.scopes.includes('company') && canCompany ? 'company' : def.scopes.find(permitted);
    flushSync(() => {
      setTarget(def);
      setScope(defaultScope);
      setInitialScope(defaultScope);
      setError(null);
      setDialogKey((n) => n + 1);
    });
    dialog.current?.showModal();
  };
  const submit = once(async (f) => {
    const submittedDialog = dialog.current;
    setError(null);
    const scopeType = String(f.get('scopeType'));
    try {
      await setParam.mutateAsync({
        key: target.key,
        value: valueFor(target, String(f.get('value'))),
        scopeType,
        scopeId: scopeType === 'company' ? Number(session.companyId) : scopeType === 'system' ? null : Number(f.get('scopeId')),
        effectiveFrom: String(f.get('effectiveFrom')),
        reason: String(f.get('reason')),
      });
      submittedDialog.close();
      setNotice(`Saved. ${target.key} changes from ${formatDate(String(f.get('effectiveFrom')))}; the earlier value is kept as history.`);
    } catch (err) {
      if (submittedDialog.open && submittedDialog === dialog.current) setError(errorInfo(err));
    }
  });

  return (
    <section data-setup-page="" className="parameters-page" aria-labelledby="page-title">
      <nav aria-label={t('parameters.breadcrumb')} className="breadcrumb">{t('parameters.administrationConfigurationSystemParameters')}</nav>
      <PageHeader id="page-title" title={t('parameters.systemParameters')} subtitle={t('parameters.eachParameterHasA')} />
      <p role="status" className="notice">{notice}</p>
      <QueryState query={defs} what={t('ui.parameters')} permission="core.param.view" />
      {defs.data && (
        <CollectionTable t={t} title={t('parameters.parameterDefinitions')} rows={defs.data}
          fields={defsDataFields} actions={t('ui.actions')}>
          {(d) => (
              <tr key={d.key} data-testid={`param-${d.key}`}>
                <td data-label={t('parameters.parameter')}><code>{d.key}</code><div className="muted small">{d.description}</div></td>
                <td data-label={t('parameters.type')}>{d.dataType}</td>
                <td data-label={t('parameters.default')}><code>{JSON.stringify(d.default)}</code></td>
                <td data-label={t('parameters.allowedRange')}>{d.min != null || d.max != null ? t('parameters.range', { min: d.min ?? '...', max: d.max ?? '...' }) : d.allowed ? d.allowed.join(', ') : '-'}</td>
                <td>
                  <button type="button" className="link" onClick={() => setKey(key === d.key ? '' : d.key)} aria-expanded={key === d.key} aria-controls={key === d.key ? 'parameter-history' : undefined} aria-label={`${key === d.key ? 'Hide' : 'Show'} history of ${d.key}`}>{key === d.key ? t('parameters.hideHistory') : t('parameters.history')}</button>
                  {d.scopes.some(permitted) && <button type="button" className="link" onClick={() => edit(d)} aria-label={`Set a value for ${d.key}`}><Truncate text={t('parameters.setValue')} /></button>}
                </td>
              </tr>
            )}
        </CollectionTable>
      )}

      {key && (
        <div id="parameter-history">
          <h2>{t('parameters.valuesOf')}{' '}<code>{key}</code></h2>
          <QueryState query={rows} what={t('ui.parameterValues')} permission="core.param.view" />
          {rows.data?.length === 0 && <p className="muted">{t('parameters.noValueHasBeen')}</p>}
          {rows.data?.length > 0 && (
            <CollectionTable t={t} title={t('ui.parameterValues')} rows={rows.data}
              fields={rowsDataFields}>
              {(r) => (
                  <tr key={r.id}>
                    <td data-label={t('parameters.scope')}>{r.scopeType}{r.scopeId ? ` ${r.scopeId}` : ''}</td><td data-label={t('parameters.value')}><code>{r.value}</code></td>
                    <td data-label={t('parameters.from')}>{formatDate(r.effectiveFrom)}</td><td data-label={t('parameters.to')}>{r.effectiveTo ? formatDate(r.effectiveTo) : t('parameters.open')}</td>
                    <td data-label={t('parameters.state')}><span className={`chip chip-state-${r.state}`}>{r.state}</span></td>
                    <td data-label={t('parameters.setBy')}>{r.changedBy}</td><td data-label={t('parameters.reason')}><Truncate text={r.reason} lines={2} /></td>
                  </tr>
                )}
            </CollectionTable>
          )}
        </div>
      )}

      <FormDialog key={dialogKey} dialogRef={dialog} title={target ? t('parameters.setKey', { key: target.key }) : ''} error={error} busy={setParam.isPending} onSubmit={submit}>
        {target && (
          <>
            <Field label={t('parameters.scope')} name="scopeType" error={error}>
              <select name="scopeType" defaultValue={initialScope} onChange={(event) => setScope(event.target.value)}>
                {target.scopes.includes('system') && <option value="system" disabled={!canSystem}>{t('parameters.wholeSystem')}{canSystem ? '' : " " + t('parameters.itAdministratorOnly')}</option>}
                {target.scopes.includes('company') && <option value="company" disabled={!canCompany}>{t('parameters.thisCompany')}</option>}
                {target.scopes.includes('project') && <option value="project" disabled={!canCompany}>{t('parameters.oneProject')}</option>}
                {target.scopes.includes('site') && <option value="site" disabled={!canCompany}>{t('parameters.oneSite')}</option>}
              </select>
            </Field>
            {(scope === 'project' || scope === 'site') && <Field key={scope} label={t('parameters.projectOrSiteId')} name="scopeId" error={error}><input name="scopeId" type="number" min="1" required /></Field>}
            <Field label={t('parameters.value')} name="value" error={error} hint={target.dataType === 'json' ? t('parameters.jsonForExample0') : target.description || target.dataType}>
              {valueControl(target, t)}
            </Field>
            <Field label={t('parameters.effectiveFrom')} name="effectiveFrom" error={error} hint={t('ui.todayOrLaterThePastIs')}><input name="effectiveFrom" type="date" min={todayIST()} defaultValue={todayIST()} required /></Field>
          </>
        )}
      </FormDialog>
    </section>
  );
}
