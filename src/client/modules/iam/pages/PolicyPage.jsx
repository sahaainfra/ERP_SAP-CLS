import QueryState from '../components/QueryState.jsx';
import { iamLabel } from '../labels.js';
import Truncate from '../../../platform/design/Truncate.jsx';
import { ActionBar } from '../../../platform/forms/layout.jsx';
import SettingsLink from '../components/SettingsLink.jsx';
import '../iam.css';
import { useRef, useState } from 'react';
import { formatDateTime } from '../../../platform/format.js';
import { Field, FormDialog, Link, can, downloadCsv, errorInfo, useOneAtATime, usePageTitle } from '../../core/pages/ui.jsx';
import { usePolicy, useRequestPolicyChange } from '../api/index.js';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';
import { ErrorSummary } from '../../../platform/forms/layout.jsx';
import { fieldId } from '../../../platform/forms/useForm.js';
import { policyChanges, policyIssues } from '../../../../shared/authPolicy.js';
import './PolicyPage.css';

/** [section, key, label, kind, hint] */
const FIELDS = [
  ['password', 'minLength', 'policy.field.minLength', 'number', 'policy.hint.minLength'],
  ['password', 'expiryDays', 'policy.field.expiryDays', 'number', 'policy.hint.expiryDays'],
  ['password', 'historyCount', 'policy.field.historyCount', 'number', 'policy.hint.historyCount'],
  ['password', 'breachedCheck', 'policy.field.breachedCheck', ['off', 'local', 'hibp'], 'policy.hint.breachedCheck'],
  ['lockout', 'threshold', 'policy.field.threshold', 'number', 'policy.hint.threshold'],
  ['lockout', 'baseDelayMinutes', 'policy.field.baseDelayMinutes', 'number', 'policy.hint.baseDelayMinutes'],
  ['lockout', 'maxDelayMinutes', 'policy.field.maxDelayMinutes', 'number', ''],
  ['lockout', 'captchaAfter', 'policy.field.captchaAfter', 'number', 'policy.hint.captchaAfter'],
  ['mfa', 'enforced', 'policy.field.enforced', 'bool', ''],
  ['mfa', 'requiredRoles', 'policy.field.requiredRoles', 'list', 'policy.hint.requiredRoles'],
  ['mfa', 'rememberDeviceDays', 'policy.field.rememberDeviceDays', 'number', 'policy.hint.rememberDeviceDays'],
  ['mfa', 'rememberForPrivileged', 'policy.field.rememberForPrivileged', 'bool', 'policy.hint.rememberForPrivileged'],
  ['mfa', 'challengeMinutes', 'policy.field.challengeMinutes', 'number', ''],
  ['session', 'idleMinutes', 'policy.field.idleMinutes', 'number', ''],
  ['session', 'absoluteHours', 'policy.field.absoluteHours', 'number', ''],
  ['session', 'maxConcurrent', 'policy.field.maxConcurrent', 'number', 'policy.hint.maxConcurrent'],
  ['session', 'accessMinutes', 'policy.field.accessMinutes', 'number', ''],
  ['alerts', 'newDevice', 'policy.field.newDevice', 'bool', ''],
  ['alerts', 'newCountry', 'policy.field.newCountry', 'bool', 'policy.hint.newCountry'],
  ['alerts', 'impossibleTravelHours', 'policy.field.impossibleTravelHours', 'number', 'policy.hint.impossibleTravelHours'],
  ['notify', 'connector', 'policy.field.connector', 'text', 'policy.hint.connector'],
  ['notify', 'smsConnector', 'policy.field.smsConnector', 'text', ''],
  ['notify', 'whatsappConnector', 'policy.field.whatsappConnector', 'text', ''],
  ['sso', 'enabled', 'policy.field.enabled', 'bool', 'policy.hint.enabled'],
];
const SECTION_TITLE = { password: 'policy.section.password', lockout: 'policy.section.lockout', mfa: 'policy.section.mfa', session: 'policy.section.session', alerts: 'policy.section.alerts', notify: 'policy.section.notify', sso: 'policy.section.sso' }; // secret-scan:allow label text, not a credential

const fieldLabel = path => FIELDS.find(([section, key]) => path === section + '.' + key)?.[2] ?? 'policy.providersJson';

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
    if (!Object.keys(changes).length) { setNotice(t('feedback.unchanged')); return; }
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
        setProblems({ form: t('feedback.settings') });
        return;
      }
      const merged = structuredClone(p.settings);
      for (const section of Object.keys(merged)) Object.assign(merged[section], settings[section] ?? {});
      setDraft({ version: p.version, values: draftFrom(merged) });
      setNotice(t('feedback.imported', { name: file.name }));
    } catch {
      setProblems({ form: t('feedback.badFile') });
    }
  };

  return (
    <section className="iam-page iam-security authentication-policy" aria-labelledby="page-title">
      <nav aria-label={t('policy.breadcrumb')} className="breadcrumb">{t('policy.administrationSecurityAuthenticationPolicy')}</nav>
      <SettingsLink />
      <PageHeader id="page-title" title={t('policy.authenticationPolicy')} actions={<><div className="actions">
          <button type="button" className="btn btn-primary" disabled={!p} onClick={() => downloadCsv('authentication-policy.json', JSON.stringify({ exportedAt: new Date().toISOString(), settings: p.settings }, null, 2), 'application/json')}><Truncate text={t('policy.exportSettings')} /></button>
          <button type="button" className="btn" disabled={!canManage || !p} onClick={() => fileInput.current?.click()}><Truncate text={t('policy.importSettings')} /></button>
          <input ref={fileInput} type="file" disabled={!canManage || !p} tabIndex={-1} accept="application/json,.json" className="sr-only" aria-label={t('policy.importSettingsFile')} onChange={e => { const file = e.target.files[0]; e.target.value = ''; if (file) importFile(file); }} />
        </div></>} subtitle={<>{t('policy.appliesToEveryoneIn')}{' '}<Link to="/admin/approvals">{t('policy.approvals')}</Link>{t('policy.andItIsAudited')}{' '}<Link to="/admin/security/login-history">{t('policy.loginHistory')}</Link></>} />
      <p role="status" className="notice" data-testid="policy-notice">{notice}</p>
      <QueryState query={policy} what={t('query.theAuthenticationPolicy')} permission="iam.security.view" />
      {p && form && (
        <>
          {p.openRequest && <p className="state state-warn" role="status">{t('policy.aPolicyChangeIs')}{' '}<Link to="/admin/approvals">{t('policy.openApprovals')}</Link></p>}
          <form onSubmit={(e) => { e.preventDefault(); review(); }} className="form-grid" aria-label={t('policy.authenticationPolicy2')}>
            <ErrorSummary errors={problems?.fields} formError={problems?.form ? problems : null} labelOf={path => t(fieldLabel(path))} />
            {Object.keys(SECTION_TITLE).map((section) => (
              <fieldset key={section} data-testid={`policy-${section}`}>
                <legend>{t(SECTION_TITLE[section])}</legend>
                <div className="row">
                  {FIELDS.filter((f) => f[0] === section).map(([, key, label, kind, hint]) => (
                    <Field key={key} label={t(label)} name={section + '.' + key} error={problems} hint={hint && t(hint)}>
                      {kind === 'bool' ? (
                        <input type="checkbox" id={fieldId(section + '.' + key)} name={`${section}.${key}`} checked={Boolean(form[section][key])} disabled={!canManage} onChange={(e) => set(section, key, e.target.checked)} />
                      ) : Array.isArray(kind) ? (
                        <select id={fieldId(section + '.' + key)} name={`${section}.${key}`} value={form[section][key]} disabled={!canManage} onChange={(e) => set(section, key, e.target.value)}>{kind.map((o) => <option key={o} value={o}>{iamLabel(t, o)}</option>)}</select>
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
            <ActionBar>
              <button type="button" className="btn" disabled={!draft} onClick={() => { setDraft(null); setProblems(null); setNotice(''); }}><Truncate text={t('policy.discardEdits')} /></button>
              <button type="submit" className="btn btn-primary" disabled={!canManage || p.openRequest || checking || request.isPending} title={canManage ? '' : t('policy.needsIamSecurityManage')}><Truncate text={t('policy.requestChange')} /></button>
            </ActionBar>
          </form>

          <h2><Truncate lines={2} text={t('policy.changeHistory')} /></h2>
          {p.history.length === 0 ? <p className="muted">{t('policy.theDefaultPolicyHas')}</p> : (
            <div className="table-wrap">
              <table>
                <caption className="sr-only">{t('policy.policyChangeHistory')}</caption>
                <thead><tr><th>{t('policy.whenIst')}</th><th>{t('policy.action')}</th><th>{t('policy.by')}</th><th>{t('policy.reason')}</th></tr></thead>
                <tbody>{p.history.map((h, i) => <tr key={i}><td data-label={t('elevation.when')}>{formatDateTime(h.at)}</td><td data-label={t('policy.action')}>{h.action.replace('_', ' ')}</td><td data-label={t('policy.by')}>{h.actor}</td><td data-label={t('elevation.reason')}>{h.reason}</td></tr>)}</tbody>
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
        submitLabel={t('policy.requestChange')}
        onSubmit={once(async (f) => {
          setError(null);
          setChecking(true);
          try {
            const latest = await policy.refetch({ throwOnError: true });
            if (!dialog.current?.open) return;
            if (latest.data.version !== draft.version || latest.data.openRequest) {
              setError({ form: latest.data.openRequest ? t('feedback.pendingPolicy') : t('feedback.stalePolicy') });
              return;
            }
            await request.mutateAsync({ changes: pending, reason: String(f.get('reason')) });
            dialog.current?.close();
            setDraft(null);
            setNotice(t('feedback.requested'));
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
