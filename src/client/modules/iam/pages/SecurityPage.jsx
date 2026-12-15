import QueryState from '../components/QueryState.jsx';
import Truncate from '../../../platform/design/Truncate.jsx';
import { ActionBar } from '../../../platform/forms/layout.jsx';
import SettingsLink from '../components/SettingsLink.jsx';
import '../iam.css';
import { useRef, useState } from 'react';
import { formatDateTime } from '../../../platform/format.js';
import { Field, usePageTitle } from '../../core/pages/ui.jsx';
import { useChangePassword, useMe, usePhoneBegin, usePhoneConfirm, useRegenerateBackup, useRemoveFactor, useTotpBegin, useTotpConfirm } from '../api/index.js';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';
import { ErrorSummary } from '../../../platform/forms/layout.jsx';
import { fieldId, serverErrors } from '../../../platform/forms/useForm.js';
import './SecurityPage.css';

function useSecurityAction() {
  const active = useRef(false);
  const [error, setError] = useState(null);
  const run = async (fn) => {
    if (active.current) return;
    active.current = true;
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(serverErrors(err));
    } finally {
      active.current = false;
    }
  };
  const invalid = e => {
    e.preventDefault();
    const fields = {};
    for (const input of e.target.form.elements) {
      if (input.name && input.validity && !input.validity.valid) fields[input.name] = input.validationMessage;
    }
    setError({ fields });
  };
  return { run, error, clear: () => setError(null), invalid };
}

function ActionError({ error, section, labels }) {
  if (!error) return null;
  const entries = Object.entries(error.fields).filter(([name]) => labels[name]);
  const fields = Object.fromEntries(entries.map(([name, message]) => [section + '-' + name, message]));
  return <ErrorSummary formError={error.form ? error : null} errors={fields}
    labelOf={key => labels[key.slice(section.length + 1)]} />;
}

function BackupCodes({ codes }) {
  const t = useT('iam');
  return (
    <div className="card" data-testid="backup-codes">
      <h3><Truncate lines={2} text={t('security.saveYourBackupCodes')} /></h3>
      <p className="muted small">{t('security.eachWorksOnceIf')}</p>
      <ul className="plain codes">{codes.map((c) => <li key={c}><code>{c}</code></li>)}</ul>
    </div>
  );
}

function Authenticator({ me }) {
  const t = useT('iam');
  const begin = useTotpBegin();
  const confirm = useTotpConfirm();
  const regenerate = useRegenerateBackup();
  const remove = useRemoveFactor();
  const [setup, setSetup] = useState(null);
  const [codes, setCodes] = useState(null);
  const { run, error, clear, invalid } = useSecurityAction();
  const totp = me.mfa.factors.find((f) => f.type === 'totp');
  const busy = begin.isPending || confirm.isPending || regenerate.isPending || remove.isPending;
  const required = me.mfaRequired && me.mfa.factors.length === 1;

  return (
    <section aria-labelledby="totp-title" className="card">
      <h2 id="totp-title"><Truncate lines={2} text={t('security.authenticatorApp')} /></h2>
      <ActionError error={error} section="totp" labels={{ code: t('security.codeFromTheApp') }} />
      {totp ? (
        <>
          <p><span className="chip chip-pass"><Truncate text={t('security.setUp')} /></span>{' '}{t('security.confirmed', { verifiedAt: formatDateTime(totp.verifiedAt) })}{totp.lastUsedAt ? t('feedback.used', { value: formatDateTime(totp.lastUsedAt) }) : ''}{t('security.backupCodesLeft')}{' '}<strong data-testid="backup-left">{me.mfa.backupCodesLeft}</strong>.</p>
          <div className="actions">
            <button type="button" className="btn" disabled={busy} onClick={() => run(async () => {
              setCodes(null);
              setCodes((await regenerate.mutateAsync()).backupCodes);
            })}><Truncate text={t('security.newBackupCodes')} /></button>
            <button type="button" className="btn" disabled={busy || required} onClick={() => run(async () => { await remove.mutateAsync(totp.id); setCodes(null); })}><Truncate text={t('security.remove')} /></button>
          </div>
          {required && <p className="muted small">{t('security.lastFactor')}</p>}
        </>
      ) : !setup ? (
        <>
          <p className="muted">{me.mfaRequired ? t('security.yourRoleNeedsA2') : t('security.addsASecondStep')}</p>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run(async () => setSetup(await begin.mutateAsync()))}><Truncate text={t('security.setUpAnAuthenticator')} /></button>
        </>
      ) : (
        <form onInvalid={invalid}
          onSubmit={(e) => {
            e.preventDefault();
            const code = String(new FormData(e.currentTarget).get('code'));
            void run(async () => {
              setCodes((await confirm.mutateAsync(code)).backupCodes);
              setSetup(null);
            });
          }}
          className="form-grid"
        >
          <p className="muted">{t('security.scanThePictureWith')}</p>
          <img src={setup.qr} alt={t('security.qrCodeForThe')} width="200" height="200" className="qr" />
          <p>{t('security.keyToTypeBy')}{' '}<code data-testid="totp-secret">{setup.secret}</code></p>
          <Field label={t('security.codeFromTheApp')} name="code" error={error}><input id={fieldId('totp-code')} disabled={busy} name="code" inputMode="numeric" autoComplete="one-time-code" required minLength={6} maxLength={8} /></Field>
          <ActionBar>
            <button type="button" className="btn" disabled={busy} onClick={() => { setSetup(null); clear(); }}><Truncate text={t('security.cancel')} /></button>
            <button type="submit" className="btn btn-primary" disabled={busy}><Truncate text={t('security.confirm')} /></button>
          </ActionBar>
        </form>
      )}
      {busy && <p role="status">{t('security.working')}</p>}
      {totp && codes && <BackupCodes codes={codes} />}
    </section>
  );
}

function PhoneCode({ me }) {
  const t = useT('iam');
  const begin = usePhoneBegin();
  const confirm = usePhoneConfirm();
  const remove = useRemoveFactor();
  const [pending, setPending] = useState(null);
  const { run, error, clear, invalid } = useSecurityAction();
  const [notice, setNotice] = useState('');
  const [phone, setPhone] = useState('');
  const [channel, setChannel] = useState('sms');
  const phones = me.mfa.factors.filter((f) => f.type !== 'totp');
  const required = me.mfaRequired && me.mfa.factors.length === 1;
  const busy = begin.isPending || confirm.isPending || remove.isPending;

  return (
    <section aria-labelledby="phone-title" className="card">
      <h2 id="phone-title"><Truncate lines={2} text={t('security.textMessageOrWhatsapp')} /></h2>
      <p className="muted small">{t('security.aCodeIsSent')}</p>
      <ActionError error={error} section="phone" labels={{ phone: t('security.mobileNumberWithCountry'), channel: t('security.sendCodesBy'), code: t('security.codeYouReceived') }} />
      <ul className="plain">
        {phones.map((f) => (
          <li key={f.id} data-testid={`phone-${f.type}`}>
            {f.type === 'sms' ? t('security.textMessage') : t('security.whatsapp')}{' '}{t('security.to')}{' '}<code>{f.phone}</code>
            <button type="button" className="link" disabled={busy || required} onClick={() => run(() => remove.mutateAsync(f.id))}><Truncate text={t('security.remove')} /></button>
          </li>
        ))}
      </ul>
      {required && phones.length > 0 && <p className="muted small">{t('security.lastFactor')}</p>}
      {!pending ? (
        <form key="phone-number" onInvalid={invalid}
          onSubmit={(e) => {
            e.preventDefault();
            setNotice('');
            void run(async () => {
              await begin.mutateAsync({ phone: phone.trim(), channel });
              setPending({ channel });
              setNotice(t('feedback.sentCode'));
            });
          }}
          className="row"
        >
          <Field label={t('security.sendCodesBy')} name="channel" error={error}><select id={fieldId('phone-channel')} name="channel" value={channel} disabled={busy} onChange={e => setChannel(e.target.value)}><option value="sms">{t('security.textMessage')}</option><option value="whatsapp">{t('security.whatsapp')}</option></select></Field>
          <Field label={t('security.mobileNumberWithCountry')} name="phone" error={error}><input id={fieldId('phone-phone')} name="phone" type="tel" autoComplete="tel" pattern="\s*[+]?[0-9]{10,15}\s*" value={phone} disabled={busy} onChange={e => setPhone(e.target.value)} inputMode="tel" placeholder="+919876543210" required /></Field>
          <button type="submit" className="btn" disabled={busy}><Truncate text={t('security.sendACode')} /></button>
        </form>
      ) : (
        <form key="phone-code" onInvalid={invalid}
          onSubmit={(e) => {
            e.preventDefault();
            const code = String(new FormData(e.currentTarget).get('code'));
            void run(async () => {
              await confirm.mutateAsync({ channel: pending.channel, code });
              setPending(null);
              setPhone('');
              setChannel('sms');
              setNotice(t('feedback.phone'));
            });
          }}
          className="row"
        >
          <Field label={t('security.codeYouReceived')} name="code" error={error}><input id={fieldId('phone-code')} disabled={busy} name="code" inputMode="numeric" autoComplete="one-time-code" required minLength={6} maxLength={8} /></Field>
          <button type="button" className="btn" disabled={busy} onClick={() => { setPending(null); setNotice(''); clear(); }}><Truncate text={t('security.cancel')} /></button>
          <button type="submit" className="btn btn-primary" disabled={busy}><Truncate text={t('security.verify')} /></button>
        </form>
      )}
      <p role="status" className="notice">{notice}</p>
      {busy && <p role="status">{t('security.working')}</p>}
    </section>
  );
}

function Password({ me }) {
  const t = useT('iam');
  const change = useChangePassword();
  const { run, error, invalid } = useSecurityAction();
  const [notice, setNotice] = useState('');
  const submit = e => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setNotice('');
    void run(async () => {
      const out = await change.mutateAsync({ currentPassword: String(f.get('currentPassword')), newPassword: String(f.get('newPassword')) });
      form.reset();
      setNotice(t('feedback.password', { value: out.otherSessionsEnded ? t('detail.otherSessions', { count: out.otherSessionsEnded }) : '' }));
    });
  };
  return (
    <section aria-labelledby="password-title" className="card">
      <h2 id="password-title"><Truncate lines={2} text={t('security.password')} /></h2>
      <p className="muted small">{t('security.atLeastCharactersNot', { minPasswordLength: me.policy.minPasswordLength ?? '' })}{' '}{me.passwordExpiresAt ? t('feedback.expires', { value: formatDateTime(me.passwordExpiresAt) }) : ''}</p>
      <form onInvalid={invalid} onSubmit={submit} className="form-grid" aria-label={t('security.changePassword')}>
        <ActionError error={error} section="password" labels={{ currentPassword: t('security.currentPassword'), newPassword: t('security.newPassword') }} />
        <Field label={t('security.currentPassword')} name="currentPassword" error={error}><input id={fieldId('password-currentPassword')} disabled={change.isPending} name="currentPassword" type="password" autoComplete="current-password" required /></Field>
        <Field label={t('security.newPassword')} name="newPassword" error={error}><input id={fieldId('password-newPassword')} disabled={change.isPending} name="newPassword" type="password" autoComplete="new-password" required minLength={me.policy.minPasswordLength} /></Field>
        <ActionBar><button type="submit" className="btn btn-primary" disabled={change.isPending}><Truncate text={t('security.changePassword')} /></button></ActionBar>
      </form>
      <p role="status" className="notice" data-testid="password-notice">{change.isPending ? t('security.working') : notice}</p>
    </section>
  );
}

export default function SecurityPage() {
  const t = useT('iam');
  usePageTitle(t('security.securityMfa'));
  const me = useMe();
  return (
    <section className="iam-page iam-security account-security" aria-labelledby="page-title">
      <nav aria-label={t('security.breadcrumb')} className="breadcrumb">{t('security.accountSecurityMfa')}</nav>
      <SettingsLink />
      <PageHeader id="page-title" title={t('security.securityMfa')} />
      <QueryState query={me} what={t('query.yourSecuritySettings')} permission={t('query.aSignedInAccount')} />
      {me.data && (
        <>
          {me.data.mfaRequired && me.data.mfa.factors.length === 0 && <p className="state state-warn" role="alert">{t('security.yourRoleNeedsA')}</p>}
          <Authenticator me={me.data} />
          <PhoneCode me={me.data} />
          <Password me={me.data} />
        </>
      )}
    </section>
  );
}
