import { useEffect, useState } from 'react';
import { publicApi } from '../../../platform/api/index.js';
import { errorInfo } from '../../core/pages/ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

/** The page an invitation link opens (no sign-in yet): confirm the link, choose a password, then go to the sign-in screen. */
export default function AcceptInvitePage() {
  const t = useT('iam');
  const token = new URLSearchParams(window.location.search).get('token') ?? '';
  const [info, setInfo] = useState(null);
  const [gone, setGone] = useState('');
  const [done, setDone] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = 'Accept your invitation - ERP';
    let live = true;
    publicApi.get(`/invitations/${encodeURIComponent(token)}`).then((r) => { if (live) setInfo(r.data); }).catch((err) => { if (live) setGone(err.status === 410 ? err.message : 'This invitation link is not valid. Check that you copied the whole link, or ask your administrator to send a new one.'); });
    return () => { live = false; };
  }, [token]);

  const submit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (f.get('password') !== f.get('again')) return setError({ form: '', fields: { again: 'The two passwords are not the same.' } });
    setBusy(true);
    setError(null);
    try {
      setDone((await publicApi.post(`/invitations/${encodeURIComponent(token)}/accept`, { password: String(f.get('password')) })).data);
    } catch (err) {
      setError(errorInfo(err));
      if (err.status === 410) setGone(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="login-page" id="main">
      <div className="login-card">
        <PageHeader title={t('acceptInvite.welcomeToTheErp')} />
        {!info && !gone && <p role="status">{t('acceptInvite.checkingYourInvitation')}</p>}
        {gone && !done && <p className="field-error" role="alert" data-testid="invite-gone">{gone}</p>}
        {done && (
          <div role="status" data-testid="invite-done">
            <p>{t('acceptInvite.yourPasswordIsSet')}{' '}{info?.displayName}{t('acceptInvite.yourUsernameIs')}{' '}<strong>{done.username}</strong>.</p>
            <p className="muted">{done.status === 'ONBOARDING' ? t('acceptInvite.youCanSignIn') : t('acceptInvite.youCanSignIn2')}</p>
            <a className="btn btn-primary" href="/">{t('acceptInvite.goToSignIn')}</a>
          </div>
        )}
        {info && !done && !gone && (
          <form onSubmit={submit} aria-label={t('acceptInvite.chooseYourPassword')}>
            <p>{t('acceptInvite.helloChooseAPassword', { displayName: info.displayName ?? '' })}{' '}<strong>{info.username}</strong>.</p>
            <label className="field"><span>{t('acceptInvite.newPassword')}</span>
              <input type="password" name="password" autoComplete="new-password" required minLength={info.minPasswordLength} aria-describedby="pw-hint" aria-invalid={Boolean(error?.fields?.password)} />
              <span id="pw-hint" className="muted small">{t('acceptInvite.atLeastCharactersNot', { minPasswordLength: info.minPasswordLength ?? '' })}</span>
              {error?.fields?.password && <span className="field-error">{error.fields.password}</span>}
            </label>
            <label className="field"><span>{t('acceptInvite.typeItAgain')}</span>
              <input type="password" name="again" autoComplete="new-password" required />
              {error?.fields?.again && <span className="field-error">{error.fields.again}</span>}
            </label>
            {error?.form && <p className="field-error" role="alert">{error.form}{error.correlationId && <> (<code>{error.correlationId}</code>)</>}</p>}
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? t('acceptInvite.saving') : t('acceptInvite.setMyPassword')}</button>
            <p className="muted small">{t('acceptInvite.ifYourRoleNeeds')}</p>
          </form>
        )}
      </div>
    </main>
  );
}
