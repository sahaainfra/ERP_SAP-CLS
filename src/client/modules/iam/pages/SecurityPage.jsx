import { useState } from 'react';
import { formatDateTime } from '../../../platform/format.js';
import { Field, QueryState, errorInfo, usePageTitle } from '../../core/pages/ui.jsx';
import { useChangePassword, useMe, usePhoneBegin, usePhoneConfirm, useRegenerateBackup, useRemoveFactor, useTotpBegin, useTotpConfirm } from '../api/index.js';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

function BackupCodes({ codes }) {
  const t = useT('iam');
  return (
    <div className="card" data-testid="backup-codes">
      <h3>{t('security.saveYourBackupCodes')}</h3>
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
  const [error, setError] = useState(null);
  const totp = me.mfa.factors.find((f) => f.type === 'totp');
  const act = async (fn) => {
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(errorInfo(err));
    }
  };

  return (
    <section aria-labelledby="totp-title" className="card">
      <h2 id="totp-title">{t('security.authenticatorApp')}</h2>
      {totp ? (
        <>
          <p><span className="chip chip-pass">{t('security.setUp')}</span>{' '}{t('security.confirmed', { verifiedAt: formatDateTime(totp.verifiedAt) })}{totp.lastUsedAt ? `, last used ${formatDateTime(totp.lastUsedAt)}` : ''}{t('security.backupCodesLeft')}{' '}<strong data-testid="backup-left">{me.mfa.backupCodesLeft}</strong>.</p>
          <div className="actions">
            <button type="button" className="btn" disabled={regenerate.isPending} onClick={() => act(async () => setCodes((await regenerate.mutateAsync()).backupCodes))}>{t('security.newBackupCodes')}</button>
            <button type="button" className="btn" disabled={remove.isPending} onClick={() => act(() => remove.mutateAsync(totp.id))}>{t('security.remove')}</button>
          </div>
        </>
      ) : !setup ? (
        <>
          <p className="muted">{me.mfaRequired ? t('security.yourRoleNeedsA2') : t('security.addsASecondStep')}</p>
          <button type="button" className="btn btn-primary" disabled={begin.isPending} onClick={() => act(async () => setSetup(await begin.mutateAsync()))}>{t('security.setUpAnAuthenticator')}</button>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const code = String(new FormData(e.currentTarget).get('code'));
            void act(async () => {
              setCodes((await confirm.mutateAsync(code)).backupCodes);
              setSetup(null);
            });
          }}
          className="form-grid"
        >
          <p className="muted">{t('security.scanThePictureWith')}</p>
          <img src={setup.qr} alt={t('security.qrCodeForThe')} width="200" height="200" className="qr" />
          <p>{t('security.keyToTypeBy')}{' '}<code data-testid="totp-secret">{setup.secret}</code></p>
          <Field label={t('security.codeFromTheApp')} name="code" error={error}><input name="code" inputMode="numeric" autoComplete="one-time-code" required minLength={6} maxLength={8} /></Field>
          <div className="actions">
            <button type="button" className="btn" onClick={() => setSetup(null)}>{t('security.cancel')}</button>
            <button type="submit" className="btn btn-primary" disabled={confirm.isPending}>{t('security.confirm')}</button>
          </div>
        </form>
      )}
      {error?.form && <p className="field-error" role="alert">{error.form}{error.correlationId && <>{' '}{t('security.correlationId')}{' '}<code>{error.correlationId}</code>)</>}</p>}
      {codes && <BackupCodes codes={codes} />}
    </section>
  );
}

function PhoneCode({ me }) {
  const t = useT('iam');
  const begin = usePhoneBegin();
  const confirm = usePhoneConfirm();
  const remove = useRemoveFactor();
  const [pending, setPending] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const phones = me.mfa.factors.filter((f) => f.type !== 'totp');
  const act = async (fn) => {
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(errorInfo(err));
    }
  };

  return (
    <section aria-labelledby="phone-title" className="card">
      <h2 id="phone-title">{t('security.textMessageOrWhatsapp')}</h2>
      <p className="muted small">{t('security.aCodeIsSent')}</p>
      <ul className="plain">
        {phones.map((f) => (
          <li key={f.id} data-testid={`phone-${f.type}`}>
            {f.type === 'sms' ? t('security.textMessage') : t('security.whatsapp')}{' '}{t('security.to')}{' '}<code>{f.phone}</code>
            <button type="button" className="link" disabled={remove.isPending} onClick={() => act(() => remove.mutateAsync(f.id))}>{t('security.remove')}</button>
          </li>
        ))}
      </ul>
      {!pending ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void act(async () => {
              await begin.mutateAsync({ phone: String(f.get('phone')).trim(), channel: String(f.get('channel')) });
              setPending({ channel: String(f.get('channel')) });
              setNotice('A code was sent. Enter it below.');
            });
          }}
          className="row"
        >
          <Field label={t('security.sendCodesBy')} name="channel" error={error}><select name="channel"><option value="sms">{t('security.textMessage')}</option><option value="whatsapp">{t('security.whatsapp')}</option></select></Field>
          <Field label={t('security.mobileNumberWithCountry')} name="phone" error={error}><input name="phone" inputMode="tel" placeholder="+919876543210" required /></Field>
          <button type="submit" className="btn" disabled={begin.isPending}>{t('security.sendACode')}</button>
        </form>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const code = String(new FormData(e.currentTarget).get('code'));
            void act(async () => {
              await confirm.mutateAsync({ channel: pending.channel, code });
              setPending(null);
              setNotice('Phone verified.');
            });
          }}
          className="row"
        >
          <Field label={t('security.codeYouReceived')} name="code" error={error}><input name="code" inputMode="numeric" required minLength={6} maxLength={8} /></Field>
          <button type="button" className="btn" onClick={() => setPending(null)}>{t('security.cancel')}</button>
          <button type="submit" className="btn btn-primary" disabled={confirm.isPending}>{t('security.verify')}</button>
        </form>
      )}
      <p role="status" className="notice">{notice}</p>
      {error?.form && <p className="field-error" role="alert">{error.form}{error.correlationId && <>{' '}{t('security.correlationId')}{' '}<code>{error.correlationId}</code>)</>}</p>}
    </section>
  );
}

function Password({ me }) {
  const t = useT('iam');
  const change = useChangePassword();
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    setError(null);
    setNotice('');
    try {
      const out = await change.mutateAsync({ currentPassword: String(f.get('currentPassword')), newPassword: String(f.get('newPassword')) });
      form.reset();
      setNotice(`Password changed.${out.otherSessionsEnded ? ` ${out.otherSessionsEnded} other session(s) were signed out.` : ''}`);
    } catch (err) {
      setError(errorInfo(err));
    }
  };
  return (
    <section aria-labelledby="password-title" className="card">
      <h2 id="password-title">{t('security.password')}</h2>
      <p className="muted small">{t('security.atLeastCharactersNot', { minPasswordLength: me.policy.minPasswordLength ?? '' })}{' '}{me.passwordExpiresAt ? `It expires on ${formatDateTime(me.passwordExpiresAt)}.` : ''}</p>
      <form onSubmit={submit} className="form-grid" aria-label={t('security.changePassword')}>
        <Field label={t('security.currentPassword')} name="currentPassword" error={error}><input name="currentPassword" type="password" autoComplete="current-password" required /></Field>
        <Field label={t('security.newPassword')} name="newPassword" error={error}><input name="newPassword" type="password" autoComplete="new-password" required minLength={me.policy.minPasswordLength} /></Field>
        {error?.form && <p className="field-error" role="alert">{error.form}{error.correlationId && <>{' '}{t('security.correlationId')}{' '}<code>{error.correlationId}</code>)</>}</p>}
        <div className="actions"><button type="submit" className="btn btn-primary" disabled={change.isPending}>{t('security.changePassword')}</button></div>
      </form>
      <p role="status" className="notice" data-testid="password-notice">{notice}</p>
    </section>
  );
}

export default function SecurityPage() {
  const t = useT('iam');
  usePageTitle(t('security.securityMfa'));
  const me = useMe();
  return (
    <section aria-labelledby="page-title">
      <nav aria-label={t('security.breadcrumb')} className="breadcrumb">{t('security.accountSecurityMfa')}</nav>
      <PageHeader id="page-title" title={t('security.securityMfa')} />
      <QueryState query={me} what="your security settings" permission="a signed-in account" />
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
