import CollectionTable from '../components/CollectionTable.jsx';
import './setup.css';
import Truncate from '../../../platform/design/Truncate.jsx';
import { ActionBar } from '../../../platform/forms/layout.jsx';
import SectionNav from '../components/SectionNav.jsx';
import { useEffect, useRef, useState } from 'react';
import { useChangeConnector, useConnector, useConnectorCatalog, useCreateConnector, useDisableConnector, useSampleConnector, useTestConnector } from '../api/index.js';
import { formatDateTime } from '../../../platform/format.js';
import { Field, FormDialog, Link, QueryState, can, errorInfo, navigateTo, usePageTitle } from './ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../../platform/design/Kpi.jsx';
import { useT } from '../../../platform/i18n/index.js';

import './connector-config.css';

const cSecretsFields = [
  { key: 'key', label: 'connectorConfig.credential' },
  { key: 'expired', label: 'connectorConfig.state', type: 'boolean' },
  { key: 'rotatedAt', label: 'connectorConfig.lastRotated', type: 'date' },
  { key: 'expiresAt', label: 'connectorConfig.expires', type: 'date' },
];

const LIMITS = [
  ['timeoutMs', 'Timeout (ms)', 100, 120000, 10000],
  ['maxRetries', 'Retries after a failure', 0, 10, 2],
  ['retryBackoffMs', 'First back-off (ms, doubles each retry)', 0, 60000, 500],
  ['rateLimitPerMinute', 'Calls per minute', 1, 100000, 60],
  ['breakerThreshold', 'Failures before the circuit opens', 1, 100, 5],
  ['breakerResetSeconds', 'Seconds before it tries again', 1, 3600, 60],
  ['retentionDays', 'Keep the call log (days)', 7, 3650, 90],
];

function ErrorSummary({ error }) {
  const t = useT('core');
  const summary = useRef(null);
  useEffect(() => { if (error) summary.current?.focus(); }, [error]);
  if (!error?.form) return null;
  return (
    <div ref={summary} role="alert" className="field-error" tabIndex={-1}>
      {error.form}
      {Object.entries(error.fields).map(([field, message]) => <div key={field}>{field}: {message}</div>)}
      {error.correlationId && <p>{t('connectorConfig.correlationId')} <code>{error.correlationId}</code>)</p>}
    </div>
  );
}

function CredentialFields({ secret, current, creating, error }) {
  const t = useT('core');
  const [entered, setEntered] = useState(false);
  return (
    <div className="row">
      <Field label={`${secret.label}${secret.required ? ' *' : ''}`} name={`secrets.${secret.name}`} error={error}>
        <input name={`secret_${secret.name}`} type="password" autoComplete="new-password" minLength={4} maxLength={4000}
          placeholder={current?.secrets?.some((x) => x.key === secret.name) ? t('connectorConfig.setEnterANew') : ''}
          required={creating && secret.required} onChange={(event) => setEntered(Boolean(event.target.value))} />
      </Field>
      <Field label={t('connectorConfig.expiresOn')} name={`secretExpiry.${secret.name}`} error={error}>
        <input name={`expiry_${secret.name}`} type="date" disabled={!entered} />
      </Field>
    </div>
  );
}

/** Settings, limits and credentials of one connector: the same fields to create one and to ask for a change. */
function SettingsFields({ provider, current, error, creating, credentialRevision = 0 }) {
  const t = useT('core');
  return (
    <>
      <fieldset>
        <legend>{t('connectorConfig.providerSettings')}</legend>
        {provider.configFields.map((f) => (
          <Field key={f.name} label={`${f.label}${f.required ? ' *' : ''}`} name="config" error={error} hint={f.help}>
            <input name={`cfg_${f.name}`} defaultValue={current?.config?.[f.name] ?? ''} required={f.required} maxLength={500} />
          </Field>
        ))}
      </fieldset>
      <fieldset>
        <legend>{t('connectorConfig.limitsAndRetryPolicy')}</legend>
        <div className="row">
          {LIMITS.map(([name, label, min, max, dflt]) => (
            <Field key={name} label={label} name={name} error={error}>
              <input name={name} type="number" min={min} max={max} defaultValue={current?.[name] ?? dflt} required />
            </Field>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>{t('connectorConfig.credentialsWriteOnly')}</legend>
        <p className="muted small">{creating ? t('connectorConfig.valuesAreEncryptedWhen') : t('connectorConfig.leaveABoxEmpty')}</p>
        {provider.secrets.map((secret) => (
          <CredentialFields key={`${secret.name}-${credentialRevision}`} secret={secret} current={current} creating={creating} error={error} />
        ))}
      </fieldset>
    </>
  );
}

function readForm(f, provider) {
  const config = Object.fromEntries(provider.configFields.map((c) => [c.name, String(f.get(`cfg_${c.name}`) ?? '').trim()]).filter(([, v]) => v !== ''));
  const secrets = Object.fromEntries(provider.secrets.map((s) => [s.name, String(f.get(`secret_${s.name}`) ?? '')]).filter(([, v]) => v !== ''));
  const secretExpiry = Object.fromEntries(provider.secrets.map((s) => [s.name, String(f.get(`expiry_${s.name}`) ?? '')]).filter(([k, v]) => v !== '' && secrets[k]));
  const limits = Object.fromEntries(LIMITS.map(([name]) => [name, Number(f.get(name))]));
  return { config, secrets, secretExpiry, limits };
}

function CreateConnector() {
  const tt = useT('core');
  usePageTitle(tt('connectorConfig.newConnector'));
  const catalog = useConnectorCatalog();
  const create = useCreateConnector();
  const [type, setType] = useState('email');
  const [providerName, setProviderName] = useState('');
  const [error, setError] = useState(null);
  const typeInfo = (catalog.data ?? []).find((t) => t.type === type);
  const provider = typeInfo?.providers.find((p) => p.provider === (providerName || typeInfo.providers[0]?.provider));

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    const f = new FormData(e.currentTarget);
    const { config, secrets, secretExpiry, limits } = readForm(f, provider);
    try {
      await create.mutateAsync({ code: String(f.get('code')).trim(), type, name: String(f.get('name')).trim(), provider: provider.provider, environment: String(f.get('environment')), config, ...limits, enabled: f.get('enabled') === 'on', secrets, secretExpiry, reason: String(f.get('reason')) });
      navigateTo('/admin/integrations');
    } catch (err) {
      setError(errorInfo(err));
    }
  };

  return (
    <section data-setup-page="" className="connector-config" aria-labelledby="page-title">
      <nav aria-label={tt('connectorConfig.breadcrumb')} className="breadcrumb">{tt('connectorConfig.administrationIntegrationsNewConnector')}</nav>
      <PageHeader id="page-title" title={tt('connectorConfig.newConnector2')} subtitle={<>{tt('connectorConfig.theConnectorIsCreated')}{typeInfo?.needsCfo ? tt('connectorConfig.andThenTheCfo') : ''}. <Link to="/admin/integrations">{tt('connectorConfig.cancel')}</Link></>} />
      <QueryState query={catalog} what={tt('ui.theConnectorCatalogue')} permission="core.connectors.view" />
      {typeInfo && provider && (
        <form onSubmit={submit} className="form-grid" aria-label={tt('connectorConfig.newConnector2')} aria-busy={create.isPending}>
          <SectionNav />
          <fieldset className="connector-draft" disabled={create.isPending}>
            <fieldset>
              <legend>{tt('connectorConfig.connector')}</legend>
              <div className="row">
                <Field label={tt('connectorConfig.type')} name="type" error={error}>
                  <select name="type" value={type} onChange={(e) => { setType(e.target.value); setProviderName(''); }}>
                    {catalog.data.map((t) => <option key={t.type} value={t.type}>{t.label}</option>)}
                  </select>
                </Field>
                <Field label={tt('connectorConfig.provider2')} name="provider" error={error}>
                  <select name="provider" value={provider.provider} onChange={(e) => setProviderName(e.target.value)}>
                    {typeInfo.providers.map((p) => <option key={p.provider} value={p.provider}>{p.label}</option>)}
                  </select>
                </Field>
              </div>
              <p className="muted small">{provider.description}</p>
              <div className="row">
                <Field label={tt('connectorConfig.code')} name="code" error={error} hint={tt('ui.lowerCaseForExampleMailMain')}><input name="code" required minLength={3} maxLength={41} pattern="[a-z][a-z0-9_.\-]{2,40}" /></Field>
                <Field label={tt('connectorConfig.name')} name="name" error={error}><input name="name" required minLength={2} maxLength={100} /></Field>
                <Field label={tt('connectorConfig.environment')} name="environment" error={error}>
                  <select name="environment" defaultValue="development"><option value="development">{tt('connectorConfig.development')}</option><option value="staging">{tt('connectorConfig.staging')}</option><option value="production">{tt('connectorConfig.production')}</option></select>
                </Field>
              </div>
            </fieldset>
            <SettingsFields key={`${type}-${provider.provider}`} provider={provider} error={error} creating />
            <label className="check"><input name="enabled" type="checkbox" />{' '}{tt('connectorConfig.switchItOnAs')}</label>
            <Field label={tt('connectorConfig.reasonRequiredMin5')} name="reason" error={error}><textarea name="reason" rows="2" required minLength={5} maxLength={500} /></Field>
            <ErrorSummary error={error} />
            <ActionBar>
              <button type="button" className="btn" onClick={() => navigateTo('/admin/integrations')}><Truncate text={tt('connectorConfig.cancel')} /></button>
              <button type="submit" className="btn btn-primary" disabled={create.isPending}>{create.isPending ? tt('connectorConfig.sending') : tt('connectorConfig.requestConnector')}</button>
            </ActionBar>
          </fieldset>
        </form>
      )}
    </section>
  );
}

function ViewConnector({ id, session }) {
  const tt = useT('core');
  const connector = useConnector(id);
  const catalog = useConnectorCatalog();
  const change = useChangeConnector();
  const test = useTestConnector();
  const sample = useSampleConnector();
  const disable = useDisableConnector();
  const dialog = useRef(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const [disableError, setDisableError] = useState(null);
  const [credentialRevision, setCredentialRevision] = useState(0);
  const canConfigure = can(session, 'core.connectors.configure');
  const c = connector.data;
  usePageTitle(c ? `Connector ${c.code}` : tt('connectorConfig.connector'));
  const typeInfo = (catalog.data ?? []).find((t) => t.type === c?.type);
  const [providerName, setProviderName] = useState('');
  const provider = typeInfo?.providers.find((p) => p.provider === (providerName || c?.provider));

  const run = async (label, fn) => {
    setNotice('');
    try {
      setNotice(await fn());
    } catch (err) {
      const info = errorInfo(err);
      setNotice(tt('connectorConfig.failedNotice', { label, error: info.form, reference: info.correlationId ? tt('connectorConfig.errorReference', { id: info.correlationId }) : '' }));
    }
  };

  const submitChange = async (e) => {
    e.preventDefault();
    setError(null);
    const formEl = e.currentTarget; // React drops currentTarget once the handler awaits
    const f = new FormData(formEl);
    if (c.openRequest || change.isPending) return;
    const { config, secrets, secretExpiry, limits } = readForm(f, provider);
    const changes = {};
    const fields = { name: String(f.get('name')).trim(), provider: provider.provider, environment: String(f.get('environment')), ...limits, enabled: f.get('enabled') === 'on' };
    for (const [key, value] of Object.entries(fields)) {
      if (value !== (key === 'enabled' ? c.status === 'ENABLED' : c[key])) changes[key] = value;
    }
    // The configuration can include settings absent from the provider form.
    if (changes.provider || provider.configFields.some(({ name }) => String(c.config?.[name] ?? '') !== (config[name] ?? ''))) {
      const retained = { ...c.config };
      for (const field of c.providerInfo?.configFields ?? provider.configFields) delete retained[field.name];
      changes.config = { ...retained, ...config };
    }
    if (!Object.keys(changes).length && !Object.keys(secrets).length) {
      setNotice(tt('connectorConfig.noChanges'));
      return;
    }
    try {
      await change.mutateAsync({ id, changes, secrets, secretExpiry, reason: String(f.get('reason')) });
      setNotice(tt('connectorConfig.requestSent'));
      // the requested values stay on screen while the change waits for approval; only the secret and the reason are cleared
      setCredentialRevision((revision) => revision + 1);
      formEl.elements.namedItem('reason').value = '';
    } catch (err) {
      setError(errorInfo(err));
    }
  };

  return (
    <section data-setup-page="" className="connector-config" aria-labelledby="page-title">
      <nav aria-label={tt('connectorConfig.breadcrumb')} className="breadcrumb">{tt('connectorConfig.administrationIntegrationsConnector')}</nav>
      <PageHeader id="page-title" title={c ? c.code : tt('connectorConfig.connector')} subtitle={<><Link to="/admin/integrations">{tt('connectorConfig.backToConnectors')}</Link> &middot; <Link to="/admin/integrations/log">{tt('connectorConfig.integrationLog')}</Link></>} />
      <p role="status" className="notice" data-testid="config-notice">{test.isPending ? tt('connectorConfig.testing') : sample.isPending ? tt('connectorConfig.sending') : notice}</p>
      <QueryState query={connector} what={tt('ui.theConnector')} permission="core.connectors.view" />
      {c && (
        <>
          <KpiRow role="group" aria-label={tt('connectorConfig.connectorState')}>
            <div className="tile tile-neutral"><span className="tile-value" data-testid="state-status">{{ PENDING: 'Waiting', DISABLED: 'Off', ENABLED: 'On' }[c.status]}</span><span className="tile-label">{tt('connectorConfig.status')}</span></div>
            <div className={`tile ${c.health.status === 'ok' ? 'tile-ok' : c.health.status ? 'tile-error' : 'tile-neutral'}`}><span className="tile-value" data-testid="state-health">{c.health.status === 'ok' ? tt('connectorConfig.healthy') : c.health.status ? tt('connectorConfig.failing') : tt('connectorConfig.notTested')}</span><span className="tile-label">{tt('connectorConfig.health')}</span>{c.health.message && <span className="muted small">{c.health.message}</span>}</div>
            <div className={`tile ${c.breaker?.state === 'open' ? 'tile-error' : 'tile-neutral'}`}><span className="tile-value">{c.breaker ? { closed: 'Closed', open: 'Open', half_open: 'Testing' }[c.breaker.state] : '-'}</span><span className="tile-label">{tt('connectorConfig.circuitBreaker')}</span></div>
            <div className="tile tile-neutral"><span className="tile-value">{c.callsLastMinute} / {c.rateLimitPerMinute}</span><span className="tile-label">{tt('connectorConfig.callsInTheLast')}</span></div>
          </KpiRow>
          <div className="actions">
            <button type="button" className="btn" disabled={!canConfigure || c.status === 'PENDING' || test.isPending} onClick={() => run(tt('connectorConfig.testLabel'), async () => { const o = await test.mutateAsync(id); const result = { message: o.message, ms: o.durationMs }; return o.status === 'ok' ? tt('connectorConfig.testOk', result) : tt('connectorConfig.testFailed', result); })}><Truncate text={tt('connectorConfig.testConnection')} /></button>
            {c.providerInfo?.canSample && <button type="button" className="btn" disabled={!canConfigure || c.status !== 'ENABLED' || sample.isPending} onClick={() => run(tt('connectorConfig.sampleLabel'), async () => { const o = await sample.mutateAsync(id); return tt('connectorConfig.sampleSent', { ms: o.durationMs, count: o.attempts }); })}><Truncate text={tt('connectorConfig.sendSampleMessage')} /></button>}
            <button type="button" className="btn" disabled={!canConfigure || c.status !== 'ENABLED'} onClick={() => { setDisableError(null); dialog.current?.showModal(); }}><Truncate text={tt('connectorConfig.switchOffNow')} /></button>
          </div>
          {c.openRequest && <p className="state state-warn" role="status">{tt('connectorConfig.aChangeRequestFor')}{' '}<Link to="/admin/approvals">{tt('connectorConfig.openApprovals')}</Link>{c.pendingSecrets.length ? ` (new credential: ${c.pendingSecrets.join(', ')})` : ''}</p>}

          <h2>{tt('connectorConfig.credentials')}</h2>
          {c.secrets.length === 0 ? <p>{tt('connectorConfig.noCredentialIsSet')}</p> : <CollectionTable t={tt} title={tt('connectorConfig.credentialsOfThisConnector')} rows={c.secrets}
            fields={cSecretsFields}>
            {(s) => (
                <tr key={s.key} data-testid={`secret-${s.key}`}>
                  <td data-label={tt('connectorConfig.credential')}><code>{s.key}</code></td>
                  <td data-label={tt('connectorConfig.state')}><span className={`chip ${s.expired ? 'chip-fail' : 'chip-pass'}`}>{s.expired ? tt('connectorConfig.expired') : tt('connectorConfig.setHidden')}</span></td>
                  <td data-label={tt('connectorConfig.lastRotated')}>{s.rotatedAt ? formatDateTime(s.rotatedAt) : '-'}</td>
                  <td data-label={tt('connectorConfig.expires')}>{s.expiresAt ? formatDateTime(s.expiresAt) : tt('connectorConfig.noExpiry')}</td>
                </tr>
              )}
          </CollectionTable>}
          <p className="muted small">{tt('connectorConfig.valuesAreEncryptedAt')}</p>

          <details className="card">
            <summary><strong>{tt('connectorConfig.inboundWebhook')}</strong></summary>
            <p>{tt('connectorConfig.sendSignedJsonTo')}{' '}<code>{c.webhook.path}</code>{' '}{tt('connectorConfig.with')}{' '}<code>x-timestamp</code>{' '}{tt('connectorConfig.secondsAnd')}{' '}<code>x-signature</code>{' '}{tt('connectorConfig.hmacSha256Of')}{' '}<code>&lt;timestamp&gt;.&lt;body&gt;</code>{' '}{tt('connectorConfig.usingTheWebhookSigning')}{' '}<code>x-delivery-id</code>{' '}{tt('connectorConfig.makesARetryHarmless')}{' '}{c.webhook.ready ? tt('connectorConfig.aSigningSecretIs') : tt('connectorConfig.noSigningSecretIs')}</p>
          </details>

          <h2>{tt('connectorConfig.askForAChange')}</h2>
          <p className="muted small">{c.needsCfo ? tt('connectorConfig.needsTheSystemAdministrator') : tt('connectorConfig.needsTheSystemAdministrator2')}{' '}{tt('connectorConfig.provider')}{' '}{c.providerInfo?.label ?? c.provider}{tt('connectorConfig.environmentCreatedBy', { environment: c.environment ?? '', createdBy: c.createdBy ?? '' })}.</p>
          {canConfigure && <QueryState query={catalog} what={tt('ui.theConnectorCatalogue')} permission="core.connectors.view" />}
          {canConfigure && provider ? (
            <form onSubmit={submitChange} className="form-grid" aria-label={tt('connectorConfig.changeConnector')} aria-busy={change.isPending}>
              <SectionNav />
              <fieldset className="connector-draft" disabled={change.isPending}>
                <fieldset>
                  <legend>{tt('connectorConfig.connector')}</legend>
                  <div className="row">
                    <Field label={tt('connectorConfig.name')} name="name" error={error}><input name="name" defaultValue={c.name} required minLength={2} maxLength={100} /></Field>
                    <Field label={tt('connectorConfig.provider')} name="provider" error={error}>
                      <select value={provider.provider} onChange={(e) => setProviderName(e.target.value)}>
                        {typeInfo.providers.map((p) => <option key={p.provider} value={p.provider}>{p.label}</option>)}
                      </select>
                    </Field>
                    <Field label={tt('connectorConfig.environment2')} name="environment" error={error}>
                      <select name="environment" defaultValue={c.environment}><option value="development">{tt('connectorConfig.development')}</option><option value="staging">{tt('connectorConfig.staging')}</option><option value="production">{tt('connectorConfig.production')}</option></select>
                    </Field>
                  </div>
                </fieldset>
                <SettingsFields key={provider.provider} provider={provider} current={c} error={error} credentialRevision={credentialRevision} />
                <label className="check"><input name="enabled" type="checkbox" defaultChecked={c.status === 'ENABLED'} />{' '}{tt('connectorConfig.switchedOn')}</label>
                <Field label={tt('connectorConfig.reasonRequiredMin5')} name="reason" error={error}><textarea name="reason" rows="2" required minLength={5} maxLength={500} /></Field>
                <ErrorSummary error={error} />
                <ActionBar><button type="submit" className="btn btn-primary" disabled={change.isPending || Boolean(c.openRequest)}>{change.isPending ? tt('connectorConfig.sending') : tt('connectorConfig.requestChange')}</button></ActionBar>
              </fieldset>
            </form>
          ) : !canConfigure && <p className="muted">{tt('connectorConfig.onlyTheItAdministrator')}</p>}

          <FormDialog dialogRef={dialog} title={tt('connectorConfig.switchOffCode', { code: c.code })} error={disableError} busy={disable.isPending} submitLabel={tt('connectors.switchOff')}
            onSubmit={async (f) => { setDisableError(null); try { await disable.mutateAsync({ id, reason: String(f.get('reason')) }); dialog.current?.close(); setNotice(tt('connectorConfig.switchedOff')); } catch (err) { setDisableError(errorInfo(err)); } }}>
            <p className="muted">{tt('connectorConfig.modulesThatUseIt')}</p>
          </FormDialog>
        </>
      )}
    </section>
  );
}

export default function ConnectorConfigPage({ session }) {
  const t = useT('core');
  const params = new URLSearchParams(window.location.search);
  const id = params.get('id');
  if (params.get('new') === '1') {
    return can(session, 'core.connectors.configure') ? <CreateConnector /> : (
      <section data-setup-page="" className="connector-config" aria-labelledby="page-title"><PageHeader id="page-title" title={t('connectorConfig.newConnector2')} /><div className="state" role="alert"><h2>{t('connectorConfig.youDoNotHave')}</h2><p>{t('connectorConfig.thisNeedsTheCore')}{' '}<Link to="/admin/integrations">{t('connectorConfig.backToConnectors')}</Link></p></div></section>
    );
  }
  if (!id) {
    return <section data-setup-page="" className="connector-config" aria-labelledby="page-title"><PageHeader id="page-title" title={t('connectorConfig.connector')} /><div className="state"><h2>{t('connectorConfig.noConnectorChosen')}</h2><p><Link to="/admin/integrations">{t('connectorConfig.chooseOneFromThe')}</Link>.</p></div></section>;
  }
  return <ViewConnector key={`${session.companyId}-${id}`} id={id} session={session} />;
}
