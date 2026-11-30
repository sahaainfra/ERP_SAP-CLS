import { useEffect, useState } from 'react';
import { formatDateTime } from '../../../platform/format.js';
import RecordHistory from '../../../platform/audit/RecordHistory.jsx';
import { useRequestSettingsChange, useSecuritySettings } from '../api/security.js';
import { Field, Link, QueryState, downloadCsv, errorInfo, usePageTitle } from './ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

const CLASSES = [['auth', 'Sign-in (password, captcha, reset, PIN)'], ['otp', 'Second step (code, enrolment, backup codes)'], ['export', 'Exports'], ['write', 'Changes to data'], ['read', 'Reading data'], ['webhook', 'Incoming webhooks']];
const REFERRER = ['no-referrer', 'same-origin', 'strict-origin', 'strict-origin-when-cross-origin'];

/** The rate limits, security headers, CORS allow-list and export threshold. A change is a request the system administrator or the director approves. */
export default function SecuritySettingsPage() {
  const t = useT('core');
  usePageTitle(t('securitySettings.securitySettings'));
  const q = useSecuritySettings();
  const request = useRequestSettingsChange();
  const [form, setForm] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const d = q.data;
  useEffect(() => { if (d && !form) setForm(structuredClone(d.settings)); }, [d, form]);
  const set = (path, value) => setForm((f) => { const next = structuredClone(f); let o = next; const keys = path.split('.'); for (const k of keys.slice(0, -1)) o = o[k]; o[keys.at(-1)] = value; return next; });
  const num = (path) => (e) => set(path, e.target.value === '' ? '' : Number(e.target.value));

  const submit = async (e) => {
    e.preventDefault();
    const formEl = e.currentTarget; // React drops currentTarget once the handler awaits
    setError(null); setNotice('');
    try {
      const reason = String(new FormData(formEl).get('reason'));
      const out = await request.mutateAsync({ settings: { ...form, cors: { allowedOrigins: form.cors.allowedOrigins } }, reason });
      setNotice(`Request ${out.id} was raised. It needs the system administrator or the director to approve it on the Approvals page; the settings stay as they are until then.`);
      formEl.reset();
    } catch (err) { setError(errorInfo(err)); }
  };
  const loadFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try { setForm(JSON.parse(await file.text())); setNotice(`Loaded ${file.name}. Check it and send it for approval.`); } catch { setNotice('That file is not valid JSON.'); }
    e.target.value = '';
  };

  return (
    <section aria-labelledby="page-title">
      <nav aria-label={t('securitySettings.breadcrumb')} className="breadcrumb">{t('securitySettings.administrationSecuritySettings')}</nav>
      <PageHeader id="page-title" title={t('securitySettings.securitySettings')} subtitle={t('securitySettings.howManyRequestsOf')} />
      <p role="status" className="notice" data-testid="settings-notice">{notice}</p>
      <QueryState query={q} what="the security settings" permission="core.routes.view" />
      {d && form && (
        <>
          {d.pending && <p className="notice" role="status" data-testid="pending-change">{t('securitySettings.changeRequest', { id: d.pending.id ?? '' })} ({d.pending.title}{t('securitySettings.is')}{' '}{d.pending.status.toLowerCase()}{t('securitySettings.itNeeds')}{' '}{d.pending.chain[d.pending.currentStep - 1]?.replace('|', ' or ')}{t('securitySettings.see')}{' '}<Link to="/admin/approvals">{t('securitySettings.approvals')}</Link>.</p>}
          <p className="muted small">{t('securitySettings.version', { version: d.version ?? '' })}{d.updatedAt ? `, changed ${formatDateTime(d.updatedAt)} by ${d.updatedBy}` : t('securitySettings.theBuiltInValues')}. {d.customised ? t('securitySettings.someValuesDifferFrom') : t('securitySettings.noValueHasBeen')}</p>
          <form className="card" aria-labelledby="settings-title" onSubmit={submit}>
            <h2 id="settings-title">{t('securitySettings.rateLimitsRequestsPer')}</h2>
            <div className="table-wrap"><table><caption className="sr-only">{t('securitySettings.rateLimits')}</caption>
              <thead><tr><th>{t('securitySettings.kindOfRequest')}</th><th>{t('securitySettings.perAddress')}</th><th>{t('securitySettings.perPerson')}</th></tr></thead>
              <tbody>{CLASSES.map(([c, label]) => (
                <tr key={c}><td data-label="Kind">{label}</td>
                  <td data-label="Per address"><input type="number" min="1" max="100000" aria-label={`${label}, per address`} value={form.rateLimits[c].ipPerMinute} onChange={num(`rateLimits.${c}.ipPerMinute`)} disabled={!d.canConfigure} /></td>
                  <td data-label="Per person"><input type="number" min="1" max="100000" aria-label={`${label}, per person`} value={form.rateLimits[c].userPerMinute} onChange={num(`rateLimits.${c}.userPerMinute`)} disabled={!d.canConfigure} /></td></tr>
              ))}</tbody></table></div>

            <h2>{t('securitySettings.securityHeaders')}</h2>
            <div className="form-grid">
              <Field label={t('securitySettings.contentSecurityPolicy')} name="csp" error={error} hint="Scripts only from this application. A policy that allows inline scripts is refused."><textarea rows="4" value={form.headers.csp} onChange={(e) => set('headers.csp', e.target.value)} disabled={!d.canConfigure} /></Field>
              <Field label={t('securitySettings.hstsDays')} name="hstsMaxAgeDays" error={error}><input type="number" min="1" max="730" value={form.headers.hstsMaxAgeDays} onChange={num('headers.hstsMaxAgeDays')} disabled={!d.canConfigure} /></Field>
              <label className="field"><span>{t('securitySettings.hstsCoversSubDomains')}</span><input type="checkbox" checked={form.headers.hstsIncludeSubDomains} onChange={(e) => set('headers.hstsIncludeSubDomains', e.target.checked)} disabled={!d.canConfigure} /></label>
              <Field label={t('securitySettings.referrerPolicy')} name="referrerPolicy" error={error}><select value={form.headers.referrerPolicy} onChange={(e) => set('headers.referrerPolicy', e.target.value)} disabled={!d.canConfigure}>{REFERRER.map((r) => <option key={r} value={r}>{r}</option>)}</select></Field>
              <Field label={t('securitySettings.permissionsPolicy')} name="permissionsPolicy" error={error}><input value={form.headers.permissionsPolicy} onChange={(e) => set('headers.permissionsPolicy', e.target.value)} disabled={!d.canConfigure} /></Field>
            </div>

            <h2>{t('securitySettings.otherSitesAllowedTo')}</h2>
            <Field label={t('securitySettings.allowedOriginsOnePer')} name="allowedOrigins" error={error} hint="Only the site's own address is allowed unless it is listed. Use the origin only, such as https://erp.example.com.">
              <textarea rows="3" value={form.cors.allowedOrigins.join('\n')} onChange={(e) => set('cors.allowedOrigins', e.target.value.split('\n').map((x) => x.trim()).filter(Boolean))} disabled={!d.canConfigure} />
            </Field>

            <h2>{t('securitySettings.exports')}</h2>
            <Field label={t('securitySettings.exportOfPeopleS')} name="personalApprovalThreshold" error={error}><input type="number" min="1" max="1000000" value={form.exports.personalApprovalThreshold} onChange={num('exports.personalApprovalThreshold')} disabled={!d.canConfigure} /></Field>

            {d.canConfigure ? (
              <>
                <Field label={t('securitySettings.reasonRequiredMin5')} name="reason" error={error}><textarea name="reason" rows="2" required minLength={5} maxLength={500} /></Field>
                {error?.form && <p className="field-error" role="alert">{error.form}{error.correlationId && <>{' '}{t('securitySettings.correlationId')}{' '}<code>{error.correlationId}</code>)</>}</p>}
                <div className="actions">
                  <button type="button" className="btn" onClick={() => setForm(structuredClone(d.defaults))}>{t('securitySettings.useTheBuiltIn')}</button>
                  <button type="button" className="btn" onClick={() => downloadCsv('security-settings.json', JSON.stringify(form, null, 2), 'application/json')}>{t('securitySettings.exportAsJson')}</button>
                  <label className="btn">{t('securitySettings.loadFromAFile')}<input type="file" accept="application/json" onChange={loadFile} className="sr-only" /></label>
                  <button type="submit" className="btn btn-primary" disabled={request.isPending}>{request.isPending ? t('securitySettings.sending') : t('securitySettings.sendForApproval')}</button>
                </div>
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
