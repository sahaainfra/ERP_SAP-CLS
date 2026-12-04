import { useRef, useState } from 'react';
import { formatDateTime } from '../../../platform/format.js';
import { Field, FormDialog, Link, QueryState, can, downloadCsv, errorInfo, useOneAtATime, usePageTitle } from '../../core/pages/ui.jsx';
import { usePolicy, useRequestPolicyChange } from '../api/index.js';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';
import { ErrorSummary } from '../../../platform/forms/layout.jsx';
import { fieldId } from '../../../platform/forms/useForm.js';
import { policyChanges, policyIssues } from '../../../../shared/authPolicy.js';
import './PolicyPage.css';

/** [section, key, label, kind, hint] */
const FIELDS = [
  ['password', 'minLength', 'Minimum length', 'number', 'Never below 10'],
  ['password', 'expiryDays', 'Password expires after (days)', 'number', '0 means never'],
  ['password', 'historyCount', 'Passwords remembered', 'number', 'At least 5'],
  ['password', 'breachedCheck', 'Breached-password check', ['off', 'local', 'hibp'], 'local = common-password list; hibp = also ask the Pwned Passwords service (5 characters of a hash leave the server)'],
  ['lockout', 'threshold', 'Lock after failed attempts', 'number', '3 to 20'],
  ['lockout', 'baseDelayMinutes', 'First lock (minutes)', 'number', 'Doubles with each further failure'],
  ['lockout', 'maxDelayMinutes', 'Longest lock (minutes)', 'number', ''],
  ['lockout', 'captchaAfter', 'Ask a question after failures', 'number', 'Not above the lock threshold'],
  ['mfa', 'enforced', 'Second step required for the roles below', 'bool', ''],
  ['mfa', 'requiredRoles', 'Roles that need a second step', 'list', 'Role codes separated by commas'],
  ['mfa', 'rememberDeviceDays', 'Remember a device for (days)', 'number', '0 to 30'],
  ['mfa', 'rememberForPrivileged', 'Remembered devices skip the second step for those roles', 'bool', 'Off is safer'],
  ['mfa', 'challengeMinutes', 'Time to finish the second step (minutes)', 'number', ''],
  ['session', 'idleMinutes', 'Sign out after idle minutes', 'number', ''],
  ['session', 'absoluteHours', 'Longest session (hours)', 'number', ''],
  ['session', 'maxConcurrent', 'Sessions at once per person', 'number', 'The oldest ends when exceeded'],
  ['session', 'accessMinutes', 'Access token life (minutes)', 'number', ''],
  ['alerts', 'newDevice', 'Alert on a new device', 'bool', ''],
  ['alerts', 'newCountry', 'Alert on a new country', 'bool', 'Needs the country header from the proxy'],
  ['alerts', 'impossibleTravelHours', 'Impossible travel window (hours)', 'number', '0 turns it off'],
  ['notify', 'connector', 'Email connector for codes and alerts', 'text', 'A connector under Integrations'],
  ['notify', 'smsConnector', 'SMS connector', 'text', ''],
  ['notify', 'whatsappConnector', 'WhatsApp connector', 'text', ''],
  ['sso', 'enabled', 'Single sign-on enabled', 'bool', 'Configuration only until the provider flow is built'],
];
const SECTION_TITLE = { password: 'Passwords', lockout: 'Lockout', mfa: 'Second step (MFA)', session: 'Sessions', alerts: 'Suspicious sign-ins', notify: 'Where messages are sent', sso: 'Single sign-on' }; // secret-scan:allow label text, not a credential

const fieldLabel = path => FIELDS.find(([section, key]) => path === section + '.' + key)?.[2] ?? 'Providers (JSON)';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function draftFrom(settings) {
  const d = structuredClone(settings);
  d.mfa.requiredRoles = d.mfa.requiredRoles.join(', ');
  d.sso.providersJson = JSON.stringify(d.sso.providers, null, 2);
  return d;
}

/** The changes between the saved settings and the form, in the shape the API takes. */
function diffOf(settings, draft) {
  const next = structuredClone(draft);
  next.mfa.requiredRoles = String(draft.mfa.requiredRoles).split(',').map((r) => r.trim().toUpperCase()).filter(Boolean);
  try {
    next.sso.providers = JSON.parse(draft.sso.providersJson || '[]');
  } catch {
    return { fields: { 'sso.providers': 'Enter a valid JSON array of providers.' } };
  }
  delete next.sso.providersJson;
  const changes = {};
  for (const section of Object.keys(settings)) {
    for (const [k, v] of Object.entries(next[section])) if (!same(v, settings[section][k])) (changes[section] ??= {})[k] = v;
  }
  if (!Object.keys(changes).length) return { changes };
  const parsed = policyChanges.safeParse(changes);
  const fields = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) fields[issue.path.slice(0, 2).join('.')] ??= issue.message;
  } else {
    for (const { field, message } of policyIssues(next)) fields[field] ??= message;
  }
  return Object.keys(fields).length ? { fields } : { changes };
}

export default function PolicyPage({ session }) {
  const t = useT('iam');
  usePageTitle(t('policy.authenticationPolicy'));
  const policy = usePolicy();
  const request = useRequestPolicyChange();
  const once = useOneAtATime();
  const dialog = useRef(null);
  const fileInput = useRef(null);
  const [draft, setDraft] = useState(null);
  const [problems, setProblems] = useState(null);
  const [pending, setPending] = useState(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const canManage = can(session, 'iam.security.manage');
  const p = policy.data;
  const form = draft?.values ?? (p ? draftFrom(p.settings) : null);

  const set = (section, key, value) => {
    setDraft({ version: draft?.version ?? p.version, values: { ...form, [section]: { ...form[section], [key]: value } } });
    setProblems(null);
    setNotice('');
  };

  const review = () => {
    if (!canManage || p.openRequest || checking || request.isPending) return;
    setError(null);
    setNotice('');
    if (draft && draft.version !== p.version) {
      setProblems({ form: 'The saved policy changed while you were editing. Discard edits to load the current policy.' });
      return;
    }
    const { fields, changes } = diffOf(p.settings, form);
    if (fields) { setProblems({ fields }); return; }
    setProblems(null);
    if (!Object.keys(changes).length) { setNotice('Nothing has been changed.'); return; }
    setPending(changes);
    dialog.current?.showModal();
  };

  const importFile = async (file) => {
    if (!canManage || !p) return;
    setNotice('');
    setProblems(null);
    try {
      const imported = JSON.parse(await file.text());
      const settings = imported.settings ?? imported;
      if (!policyChanges.safeParse(settings).success) {
        setProblems({ form: 'Choose a settings export with valid authentication policy fields.' });
        return;
      }
      const merged = structuredClone(p.settings);
      for (const section of Object.keys(merged)) Object.assign(merged[section], settings[section] ?? {});
      setDraft({ version: p.version, values: draftFrom(merged) });
      setNotice(`Imported ${file.name}. Review the form and press "Request change".`);
    } catch {
      setProblems({ form: 'That file is not a settings export.' });
    }
  };

  return (
    <section className="authentication-policy" aria-labelledby="page-title">
      <nav aria-label={t('policy.breadcrumb')} className="breadcrumb">{t('policy.administrationSecurityAuthenticationPolicy')}</nav>
      <PageHeader id="page-title" title={t('policy.authenticationPolicy')} actions={<><div className="actions">
          <button type="button" className="btn" disabled={!p} onClick={() => downloadCsv('authentication-policy.json', JSON.stringify({ exportedAt: new Date().toISOString(), settings: p.settings }, null, 2), 'application/json')}>{t('policy.exportSettings')}</button>
          <button type="button" className="btn" disabled={!canManage || !p} onClick={() => fileInput.current?.click()}>{t('policy.importSettings')}</button>
          <input ref={fileInput} type="file" disabled={!canManage || !p} tabIndex={-1} accept="application/json,.json" className="sr-only" aria-label={t('policy.importSettingsFile')} onChange={e => { const file = e.target.files[0]; e.target.value = ''; if (file) importFile(file); }} />
        </div></>} subtitle={<>{t('policy.appliesToEveryoneIn')}{' '}<Link to="/admin/approvals">{t('policy.approvals')}</Link>{t('policy.andItIsAudited')}{' '}<Link to="/admin/security/login-history">{t('policy.loginHistory')}</Link></>} />
      <p role="status" className="notice" data-testid="policy-notice">{notice}</p>
      <QueryState query={policy} what="the authentication policy" permission="iam.security.view" />
      {p && form && (
        <>
          {p.openRequest && <p className="state state-warn" role="status">{t('policy.aPolicyChangeIs')}{' '}<Link to="/admin/approvals">{t('policy.openApprovals')}</Link></p>}
          <form onSubmit={(e) => { e.preventDefault(); review(); }} className="form-grid" aria-label={t('policy.authenticationPolicy2')}>
            <ErrorSummary errors={problems?.fields} formError={problems?.form ? problems : null} labelOf={fieldLabel} />
            {Object.keys(SECTION_TITLE).map((section) => (
              <fieldset key={section} data-testid={`policy-${section}`}>
                <legend>{SECTION_TITLE[section]}</legend>
                <div className="row">
                  {FIELDS.filter((f) => f[0] === section).map(([, key, label, kind, hint]) => (
                    <Field key={key} label={label} name={section + '.' + key} error={problems} hint={hint}>
                      {kind === 'bool' ? (
                        <input type="checkbox" id={fieldId(section + '.' + key)} name={`${section}.${key}`} checked={Boolean(form[section][key])} disabled={!canManage} onChange={(e) => set(section, key, e.target.checked)} />
                      ) : Array.isArray(kind) ? (
                        <select id={fieldId(section + '.' + key)} name={`${section}.${key}`} value={form[section][key]} disabled={!canManage} onChange={(e) => set(section, key, e.target.value)}>{kind.map((o) => <option key={o}>{o}</option>)}</select>
                      ) : (
                        <input id={fieldId(section + '.' + key)} name={`${section}.${key}`} type={kind === 'number' ? 'number' : 'text'} value={form[section][key]} disabled={!canManage} onChange={(e) => set(section, key, kind === 'number' && e.target.value !== '' ? Number(e.target.value) : e.target.value)} />
                      )}
                    </Field>
                  ))}
                </div>
                {section === 'sso' && (
                  <Field label={t('policy.providersJson')} name="sso.providers" error={problems} hint='For example [{"id":"microsoft","type":"oidc","issuer":"https://login.microsoftonline.com/<tenant>/v2.0","clientId":"..."}]'>
                    <textarea id={fieldId('sso.providers')} name="sso.providersJson" rows="4" value={form.sso.providersJson} disabled={!canManage} onChange={(e) => set('sso', 'providersJson', e.target.value)} />
                  </Field>
                )}
              </fieldset>
            ))}
            <div className="actions">
              <button type="button" className="btn" disabled={!draft} onClick={() => { setDraft(null); setProblems(null); setNotice(''); }}>{t('policy.discardEdits')}</button>
              <button type="submit" className="btn btn-primary" disabled={!canManage || p.openRequest || checking || request.isPending} title={canManage ? '' : t('policy.needsIamSecurityManage')}>{t('policy.requestChange')}</button>
            </div>
          </form>

          <h2>{t('policy.changeHistory')}</h2>
          {p.history.length === 0 ? <p className="muted">{t('policy.theDefaultPolicyHas')}</p> : (
            <div className="table-wrap">
              <table>
                <caption className="sr-only">{t('policy.policyChangeHistory')}</caption>
                <thead><tr><th>{t('policy.whenIst')}</th><th>{t('policy.action')}</th><th>{t('policy.by')}</th><th>{t('policy.reason')}</th></tr></thead>
                <tbody>{p.history.map((h, i) => <tr key={i}><td data-label="When">{formatDateTime(h.at)}</td><td data-label="Action">{h.action.replace('_', ' ')}</td><td data-label="By">{h.actor}</td><td data-label="Reason">{h.reason}</td></tr>)}</tbody>
              </table>
            </div>
          )}
        </>
      )}

      <FormDialog
        dialogRef={dialog}
        title={t('policy.requestAPolicyChange')}
        error={error}
        busy={checking || request.isPending}
        submitLabel="Request change"
        onSubmit={once(async (f) => {
          setError(null);
          setChecking(true);
          try {
            const latest = await policy.refetch({ throwOnError: true });
            if (!dialog.current?.open) return;
            if (latest.data.version !== draft.version || latest.data.openRequest) {
              setError({ form: latest.data.openRequest ? 'A policy change is already waiting for approval.' : 'The saved policy changed. Cancel this request and review the current policy.' });
              return;
            }
            await request.mutateAsync({ changes: pending, reason: String(f.get('reason')) });
            dialog.current?.close();
            setDraft(null);
            setNotice('Change requested. It takes effect when the other administrator approves it.');
          } catch (err) {
            const issue = errorInfo(err);
            const details = Object.entries(issue.fields).filter(([key]) => key !== 'reason').map(([, message]) => message);
            setError(details.length ? { ...issue, form: details.join(' ') } : issue);
          } finally { setChecking(false); }
        })}
      >
        <p className="muted">{t('policy.thisChanges')}</p>
        <ul data-testid="policy-diff">
          {pending && Object.entries(pending).flatMap(([section, values]) => Object.entries(values).map(([k, v]) => <li key={`${section}.${k}`}><code>{section}.{k}</code>{' '}{t('policy.from')}{' '}<code>{JSON.stringify(p?.settings[section][k])}</code>{' '}{t('policy.to')}{' '}<code>{JSON.stringify(v)}</code></li>))}
        </ul>
      </FormDialog>
    </section>
  );
}
