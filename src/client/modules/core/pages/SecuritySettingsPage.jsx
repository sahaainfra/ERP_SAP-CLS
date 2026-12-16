import './setup.css';
import Truncate from '../../../platform/design/Truncate.jsx';
import { ActionBar } from '../../../platform/forms/layout.jsx';
import SectionNav from '../components/SectionNav.jsx';
import { useEffect, useRef, useState } from 'react';
import { formatDateTime } from '../../../platform/format.js';
import RecordHistory from '../../../platform/audit/RecordHistory.jsx';
import { useRequestSettingsChange, useSecuritySettings } from '../api/security.js';
import { Field, Link, QueryState, downloadCsv, errorInfo, usePageTitle } from './ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { settingsSchema, settingsChangeSchema } from '../../../../shared/forms/security-settings.js';
import './security-settings.css';
import { useT } from '../../../platform/i18n/index.js';

const CLASSES = [['auth', 'Sign-in (password, captcha, reset, PIN)'], ['otp', 'Second step (code, enrolment, backup codes)'], ['export', 'Exports'], ['write', 'Changes to data'], ['read', 'Reading data'], ['webhook', 'Incoming webhooks']];
const REFERRER = ['no-referrer', 'same-origin', 'strict-origin', 'strict-origin-when-cross-origin'];

/** The rate limits, security headers, CORS allow-list and export threshold. A change is a request the system administrator or the director approves. */
export default function SecuritySettingsPage() {
  const t = useT('core');
  usePageTitle(t('securitySettings.securitySettings'));
  const q = useSecuritySettings();
  const request = useRequestSettingsChange();
  const [draft, setDraft] = useState(null);
  const [origins, setOrigins] = useState(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const summary = useRef(null);
  const confirmation = useRef(null);
  const fileInput = useRef(null);
  const d = q.data;
  const form = draft ?? d?.settings;
  const busy = request.isPending;
  const locked = !d?.canConfigure || busy;
  useEffect(() => { if (error) summary.current?.focus(); }, [error]);

  const set = (path, value) => {
    const [group, field, leaf] = path.split('.');
    setDraft((current) => {
      const next = structuredClone(current ?? d.settings);
      if (leaf) next[group][field][leaf] = value;
      else next[group][field] = value;
      return next;
    });
  };
  const setOriginsText = (text) => {
    setOrigins(text);
    set('cors.allowedOrigins', text.split('\n').map((line) => line.trim()).filter(Boolean));
  };
  const num = (path) => (e) => set(path, e.target.value === '' ? '' : Number(e.target.value));

  const showErrors = ({ form: message, fields, correlationId }) => {
    const controlErrors = {};
    for (const [path, detail] of Object.entries(fields)) {
      const name = path.replace(/^settings\./, '').replace(/\.\d+$/, '');
      controlErrors[name] ??= detail;
    }
    setError({ form: message, fields: controlErrors, correlationId });
  };

  const submit = async (e) => {
    e.preventDefault();
    if (locked || d.pending) return;
    setError(null);
    setNotice('');
    const data = settingsChangeSchema.safeParse({ settings: form, reason });
    if (!data.success) {
      showErrors({
        form: t('securitySettings.correctFields'),
        fields: Object.fromEntries(data.error.issues.map((issue) => [issue.path.join('.'), issue.message])),
      });
      return;
    }
    if (JSON.stringify(data.data.settings) === JSON.stringify(d.settings)) {
      showErrors({ form: t('securitySettings.unchanged'), fields: {} });
      return;
    }
    try {
      const out = await request.mutateAsync(data.data);
      setNotice(t('securitySettings.requestRaised', { id: out.id }));
      setDraft(null);
      setOrigins(null);
      setReason('');
      confirmation.current?.focus();
    } catch (err) { showErrors(errorInfo(err)); }
  };

  const loadFile = async (e) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setNotice('');
    setError(null);
    try {
      const imported = settingsSchema.safeParse(JSON.parse(await file.text()));
      if (!imported.success) {
        showErrors({ form: t('securitySettings.invalidSettingsFile'), fields: {} });
        return;
      }
      setDraft(imported.data);
      setOrigins(null);
      setNotice(t('securitySettings.fileLoaded', { name: file.name }));
    } catch {
      showErrors({ form: t('securitySettings.invalidSettingsFile'), fields: {} });
    } finally {
      input.value = '';
    }
  };

  return (
    <section data-setup-page="" className="security-settings-page" aria-labelledby="page-title">
      <nav aria-label={t('securitySettings.breadcrumb')} className="breadcrumb">{t('securitySettings.administrationSecuritySettings')}</nav>
      <PageHeader id="page-title" title={t('securitySettings.securitySettings')} subtitle={t('securitySettings.howManyRequestsOf')} />
      <p role="status" className="notice" data-testid="settings-notice" ref={confirmation} tabIndex={-1}>{notice}</p>
      <QueryState query={q} what={t('ui.theSecuritySettings')} permission="core.routes.view" />
      {d && form && (
        <>
          {d.pending && <p className="notice" role="status" data-testid="pending-change">{t('securitySettings.changeRequest', { id: d.pending.id ?? '' })} ({d.pending.title}{t('securitySettings.is')}{' '}{d.pending.status.toLowerCase()}{t('securitySettings.itNeeds')}{' '}{d.pending.chain[d.pending.currentStep - 1]?.split('|').join(` ${t('securitySettings.or')} `)}{t('securitySettings.see')}{' '}<Link to="/admin/approvals">{t('securitySettings.approvals')}</Link>.</p>}
          <p className="muted small">{t('securitySettings.version', { version: d.version ?? '' })}{d.updatedAt ? `, changed ${formatDateTime(d.updatedAt)} by ${d.updatedBy}` : t('securitySettings.theBuiltInValues')}. {d.customised ? t('securitySettings.someValuesDifferFrom') : t('securitySettings.noValueHasBeen')}</p>
          <form className="card" aria-labelledby="settings-title" onSubmit={submit} noValidate aria-busy={busy}>
            <SectionNav />
            <h2 id="settings-title">{t('securitySettings.rateLimitsRequestsPer')}</h2>
            <div className="table-wrap"><table><caption className="sr-only">{t('securitySettings.rateLimits')}</caption>
              <thead><tr><th>{t('securitySettings.kindOfRequest')}</th><th>{t('securitySettings.perAddress')}</th><th>{t('securitySettings.perPerson')}</th></tr></thead>
              <tbody>{CLASSES.map(([c, label]) => (
                <tr key={c}><td data-label={t('formulaRegistry.kind')}>{label}</td>
                  <td data-label={t('securitySettings.perAddress')}><input type="number" min="1" max="100000" aria-label={`${label}, per address`} aria-invalid={Boolean(error?.fields[`rateLimits.${c}.ipPerMinute`]) || undefined} aria-describedby={error?.fields[`rateLimits.${c}.ipPerMinute`] ? 'security-settings-errors' : undefined} value={form.rateLimits[c].ipPerMinute} onChange={num(`rateLimits.${c}.ipPerMinute`)} disabled={locked} /></td>
                  <td data-label={t('securitySettings.perPerson')}><input type="number" min="1" max="100000" aria-label={`${label}, per person`} aria-invalid={Boolean(error?.fields[`rateLimits.${c}.userPerMinute`]) || undefined} aria-describedby={error?.fields[`rateLimits.${c}.userPerMinute`] ? 'security-settings-errors' : undefined} value={form.rateLimits[c].userPerMinute} onChange={num(`rateLimits.${c}.userPerMinute`)} disabled={locked} /></td></tr>
              ))}</tbody></table></div>

            <h2>{t('securitySettings.securityHeaders')}</h2>
            <div className="form-grid">
              <Field label={t('securitySettings.contentSecurityPolicy')} name="headers.csp" error={error} hint={t('ui.scriptsOnlyFromThisApplicationA')}><textarea rows="4" value={form.headers.csp} onChange={(e) => set('headers.csp', e.target.value)} disabled={locked} /></Field>
              <Field label={t('securitySettings.hstsDays')} name="headers.hstsMaxAgeDays" error={error}><input type="number" min="1" max="730" value={form.headers.hstsMaxAgeDays} onChange={num('headers.hstsMaxAgeDays')} disabled={locked} /></Field>
              <label className="field security-settings-checkbox"><span>{t('securitySettings.hstsCoversSubDomains')}</span><input type="checkbox" checked={form.headers.hstsIncludeSubDomains} onChange={(e) => set('headers.hstsIncludeSubDomains', e.target.checked)} disabled={locked} /></label>
              <Field label={t('securitySettings.referrerPolicy')} name="headers.referrerPolicy" error={error}><select value={form.headers.referrerPolicy} onChange={(e) => set('headers.referrerPolicy', e.target.value)} disabled={locked}>{REFERRER.map((r) => <option key={r} value={r}>{r}</option>)}</select></Field>
              <Field label={t('securitySettings.permissionsPolicy')} name="headers.permissionsPolicy" error={error}><input value={form.headers.permissionsPolicy} onChange={(e) => set('headers.permissionsPolicy', e.target.value)} disabled={locked} /></Field>
            </div>

            <h2>{t('securitySettings.otherSitesAllowedTo')}</h2>
            <Field label={t('securitySettings.allowedOriginsOnePer')} name="cors.allowedOrigins" error={error} hint={t('ui.onlyTheSiteSOwnAddress')}>
              <textarea rows="3" value={origins ?? form.cors.allowedOrigins.join('\n')} onChange={(e) => setOriginsText(e.target.value)} disabled={locked} />
            </Field>

            <h2>{t('securitySettings.exports')}</h2>
            <Field label={t('securitySettings.exportOfPeopleS')} name="exports.personalApprovalThreshold" error={error}><input type="number" min="1" max="1000000" value={form.exports.personalApprovalThreshold} onChange={num('exports.personalApprovalThreshold')} disabled={locked} /></Field>

            {d.canConfigure ? (
              <>
                <Field label={t('securitySettings.reasonRequiredMin5')} name="reason" error={error}><textarea name="reason" rows="2" required minLength={5} maxLength={500} disabled={locked} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
                {error && <div id="security-settings-errors" className="state state-error" role="alert" ref={summary} tabIndex={-1}>
                  <p>{error.form}{error.correlationId && <>{' '}{t('securitySettings.correlationId')}{' '}<code>{error.correlationId}</code>)</>}</p>
                  {Object.keys(error.fields).length > 0 && <ul>{[...new Set(Object.values(error.fields))].map((detail) => <li key={detail}>{detail}</li>)}</ul>}
                </div>}
                <ActionBar>
                  <button type="button" className="btn" disabled={busy} onClick={() => { setDraft(structuredClone(d.defaults)); setOrigins(null); setError(null); setNotice(''); }}><Truncate text={t('securitySettings.useTheBuiltIn')} /></button>
                  <button type="button" className="btn" onClick={() => downloadCsv('security-settings.json', JSON.stringify(form, null, 2), 'application/json')}><Truncate text={t('securitySettings.exportAsJson')} /></button>
                  <button type="button" className="btn" disabled={busy} onClick={() => fileInput.current.click()}><Truncate text={t('securitySettings.loadFromAFile')} /></button>
                  <input ref={fileInput} type="file" accept="application/json" onChange={loadFile} hidden />
                  <button type="submit" className="btn btn-primary" disabled={busy || Boolean(d.pending)}>{busy ? t('securitySettings.sending') : t('securitySettings.sendForApproval')}</button>
                </ActionBar>
              </>
            ) : <p className="muted">{t('securitySettings.yourRoleCanRead')}</p>}
          </form>

          <section className="card" aria-labelledby="secrets-title" data-testid="secrets">
            <h2 id="secrets-title">{t('securitySettings.secrets')}</h2>
            <p className="muted">{t('securitySettings.secretsLiveInThe', { environment: d.environment ?? '' })}{' '}<code>docs/erp/SECRETS.md</code>.</p>
            <ul>{d.secrets.map((s) => <li key={s.name}><code>{s.name}</code>: {s.set ? t('securitySettings.set') : t('securitySettings.notSet')} <span className="muted">{t('securitySettings.fromThe', { source: s.source ?? '' })})</span></li>)}</ul>
          </section>
          <RecordHistory entity="core_security_settings" id="1" title={t('securitySettings.changeHistory')} />
        </>
      )}
    </section>
  );
}
