import { useEffect, useRef, useState } from 'react';
import { publicApi } from '../../../platform/api/index.js';
import { errorInfo } from '../../core/pages/ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

// A failure to load that says nothing about the link: no answer, a server fault or too many attempts. The link may still be good, so the
// person is told so and can try again; a link the server refuses (410) or cannot read (400, 404) is not valid.
const passing = (err) => !err?.status || err.status === 429 || err.status >= 500;

/**
 * The page an invitation link opens (part 02.03, FR-02; no sign-in yet): confirm the link, choose a password, then go to the sign-in screen.
 * The token is the proof: the page shows the name and username the server gives for it, and nothing else of the account.
 * P759: the tab names the state; a lost connection is not called an invalid link and can be tried again; the form is checked when it is
 * sent (the field is named, marked and focused) instead of by the browser's bubbles; the working button says so and keeps the focus; an
 * answer (done, refused, not valid) takes the focus so it is read out; a link that cannot be used offers the way to the sign-in screen.
 */
export default function AcceptInvitePage() {
  const t = useT('iam');
  const token = new URLSearchParams(window.location.search).get('token') ?? '';
  const [info, setInfo] = useState(null);
  const [gone, setGone] = useState(token ? '' : t('acceptInvite.notValid'));
  const [down, setDown] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [done, setDone] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const outcome = useRef(null);
  const heading = useRef(null);

  const title = done ? t('acceptInvite.titleDone') : gone ? t('acceptInvite.titleGone') : down ? t('acceptInvite.titleUnreachable') : t('acceptInvite.title');
  useEffect(() => { document.title = `${title} - ERP`; }, [title]);

  useEffect(() => {
    if (!token) return undefined; // nothing to ask the server about
    let live = true;
    publicApi.get(`/invitations/${encodeURIComponent(token)}`)
      .then((r) => { if (live) { setInfo(r.data); setDown(null); if (attempt > 0) heading.current?.focus(); } })
      .catch((err) => {
        if (!live) return;
        if (passing(err)) setDown(err);
        else setGone(err.status === 410 ? err.message : t('acceptInvite.notValid'));
      });
    return () => { live = false; };
  }, [token, attempt]);

  // the answer is read out: the finished, refused or unreachable state, once it is drawn
  useEffect(() => { if (done || gone || down) outcome.current?.focus(); }, [done, gone, down]);
  // what went wrong when sending gets the focus: the field that needs something, or the message
  useEffect(() => {
    if (!error) return;
    const field = Object.keys(error.fields ?? {})[0];
    (field ? document.querySelector(`.login-page [name="${field}"]`) : document.getElementById('invite-error'))?.focus();
  }, [error]);

  const fieldError = (name) => error?.fields?.[name];
  const marked = (name, hint) => {
    const ids = [hint, fieldError(name) ? `invite-${name}-error` : null].filter(Boolean).join(' ');
    return { 'aria-invalid': fieldError(name) ? true : undefined, 'aria-describedby': ids || undefined };
  };

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return; // one request at a time: a second press while it works is ignored (the button keeps the focus, so it is not disabled)
    const f = new FormData(e.currentTarget);
    const password = String(f.get('password') ?? '');
    const again = String(f.get('again') ?? '');
    const min = info?.minPasswordLength ?? 0;
    if (!password) return setError({ form: '', fields: { password: t('acceptInvite.passwordNeeded') } });
    if (password.length < min) return setError({ form: '', fields: { password: t('acceptInvite.passwordTooShort', { n: min }) } });
    if (!again) return setError({ form: '', fields: { again: t('acceptInvite.typeItAgainNeeded') } });
    if (password !== again) return setError({ form: '', fields: { again: t('acceptInvite.notTheSame') } });
    setBusy(true);
    setError(null);
    try {
      setDone((await publicApi.post(`/invitations/${encodeURIComponent(token)}/accept`, { password })).data);
    } catch (err) {
      if (err.status === 410) setGone(err.message);
      else setError(errorInfo(err));
    } finally {
      setBusy(false);
    }
  };

  const toSignIn = <a className="btn" href="/" data-testid="invite-sign-in">{t('acceptInvite.goToSignIn')}</a>;
  return (
    <main className="login-page" id="main">
      <div className="login-card">
        <PageHeader title={t('acceptInvite.welcomeToTheErp')} titleProps={{ ref: heading, tabIndex: -1 }} />
        {!info && !gone && !down && <p role="status">{t('acceptInvite.checkingYourInvitation')}</p>}
        {down && !gone && (
          <div className="invite-state" data-testid="invite-unreachable">
            <p className="field-error" role="alert" tabIndex={-1} ref={outcome}>
              {down.status === 429 ? down.message : t('acceptInvite.unreachable')}
              {down.correlationId && <> (<code>{down.correlationId}</code>)</>}
            </p>
            <button type="button" className="btn btn-primary" onClick={() => { setDown(null); setAttempt((n) => n + 1); }}>{t('acceptInvite.tryAgain')}</button>
          </div>
        )}
        {gone && !done && (
          <div className="invite-state">
            <p className="field-error" role="alert" data-testid="invite-gone" tabIndex={-1} ref={outcome}>{gone}</p>
            <p className="muted">{t('acceptInvite.alreadySet')}</p>
            {toSignIn}
          </div>
        )}
        {done && (
          <div role="status" data-testid="invite-done" className="invite-state">
            <p tabIndex={-1} ref={outcome}>{t('acceptInvite.yourPasswordIsSet')}{' '}{info?.displayName}{t('acceptInvite.yourUsernameIs')}{' '}<strong>{done.username}</strong>.</p>
            <p className="muted">{done.status === 'ONBOARDING' ? t('acceptInvite.youCanSignIn') : t('acceptInvite.youCanSignIn2')}</p>
            <a className="btn btn-primary" href="/">{t('acceptInvite.goToSignIn')}</a>
          </div>
        )}
        {info && !done && !gone && (
          <form onSubmit={submit} aria-label={t('acceptInvite.chooseYourPassword')} noValidate>
            <p>{t('acceptInvite.helloChooseAPassword', { displayName: info.displayName ?? '' })}{' '}<strong>{info.username}</strong>.</p>
            <label className="field"><span>{t('acceptInvite.newPassword')}</span>
              <input type="password" name="password" autoComplete="new-password" required minLength={info.minPasswordLength} {...marked('password', 'pw-hint')} />
              <span id="pw-hint" className="muted small">{t('acceptInvite.atLeastCharactersNot', { minPasswordLength: info.minPasswordLength ?? '' })}</span>
              {fieldError('password') && <span className="field-error" id="invite-password-error">{fieldError('password')}</span>}
            </label>
            <label className="field"><span>{t('acceptInvite.typeItAgain')}</span>
              <input type="password" name="again" autoComplete="new-password" required {...marked('again')} />
              {fieldError('again') && <span className="field-error" id="invite-again-error">{fieldError('again')}</span>}
            </label>
            {error?.form && <p className="field-error" role="alert" id="invite-error" tabIndex={-1}>{error.form}{error.correlationId && <> (<code>{error.correlationId}</code>)</>}</p>}
            <button type="submit" className="btn btn-primary" aria-disabled={busy || undefined} aria-busy={busy || undefined}>{busy ? t('acceptInvite.saving') : t('acceptInvite.setMyPassword')}</button>
            <p className="muted small">{t('acceptInvite.ifYourRoleNeeds')}</p>
          </form>
        )}
      </div>
    </main>
  );
}
