import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { deviceInfo, publicApi, rememberDevice, rememberedDevice, setSession } from '../../../platform/api/index.js';
import { errorInfo } from '../../core/pages/ui.jsx';
import { LANGUAGE_NAMES, STRINGS } from '../strings.js';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

const LANG_KEY = 'erp.lang';
const loadLang = () => {
  try {
    return localStorage.getItem(LANG_KEY) === 'hi' ? 'hi' : 'en';
  } catch {
    return 'en';
  }
};

function Problem({ error }) {
  if (!error?.form) return null;
  return (
    <p className="field-error" role="alert" data-testid="login-error" id="login-error" tabIndex={-1}>
      {error.form}
      {error.correlationId && <> (<code>{error.correlationId}</code>)</>}
    </p>
  );
}

const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, k) => String(values[k] ?? ''));

/** The first field of a form that cannot be sent as it is, and what is wrong with it (the form is checked here, not by the browser's bubbles). */
function firstProblem(form, t) {
  for (const el of form.querySelectorAll('input:not([type=checkbox]):not([type=hidden])')) {
    const label = el.closest('label')?.querySelector('span')?.textContent?.replace(/\s*\(.*\)$/, '') ?? el.name;
    const value = String(el.value ?? '');
    if (el.required && !value.trim()) return { field: el.name, form: fill(t.missing, { field: label }) };
    if (el.minLength > 0 && value.length < el.minLength) return { field: el.name, form: fill(t.tooShort, { field: label, n: el.minLength }) };
    if (el.pattern && !new RegExp(`^(?:${el.pattern})$`).test(value)) return { field: el.name, form: fill(t.pinForm, { field: label }) };
  }
  return null;
}

/**
 * The sign-in screen (FR-01, FR-02, FR-04, FR-05, FR-10): password, the second step, authenticator set-up, a forced password change,
 * forgotten password, and PIN unlock on a remembered device. English or Hindi. It never says which part of a sign-in was wrong.
 * P758: each step names the tab and the page's language; a form is checked when it is sent, and the field that needs something is
 * named, marked and focused; a refusal is focused so it is read out; a step that is working says so on its button.
 */
export default function LoginPage({ notice = '' }) {
  const tt = useT('iam');
  const qc = useQueryClient();
  const [lang, setLang] = useState(loadLang);
  const t = STRINGS[lang];
  const remembered = rememberedDevice();
  const [step, setStep] = useState(remembered.token ? 'pin' : 'credentials');
  const [username, setUsername] = useState(remembered.user ?? '');
  const [challenge, setChallenge] = useState(null); // { token, factors }
  const [enrol, setEnrol] = useState(null); // { secret, qr }
  const [method, setMethod] = useState('totp');
  const [captcha, setCaptcha] = useState(null);
  const [done, setDone] = useState(null); // a finished sign-in held back while the backup codes are shown
  const [error, setError] = useState(null);
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  const heading = { credentials: t.title, mfa: t.mfaTitle, enrol: t.enrolTitle, backup: t.backupTitle, password: t.passwordTitle, forgot: t.resetTitle, reset: t.resetTitle, pin: t.pinTitle }[step] ?? t.title;
  // the tab says which step this is, not the page that was open before (or the page the person is signed in to next)
  useEffect(() => { document.title = `${heading} - ERP`; }, [heading]);
  // the page is read out in the language it is written in
  useEffect(() => {
    const root = document.documentElement;
    const before = root.lang;
    root.lang = lang;
    return () => { root.lang = before; };
  }, [lang]);
  // what went wrong gets the focus: the field that needs something, or the refusal
  useEffect(() => {
    if (!error) return;
    const target = error.field ? document.querySelector(`.login-page [name="${error.field}"]`) : document.getElementById('login-error');
    target?.focus();
  }, [error]);
  const marked = (name) => (error?.field === name ? { 'aria-invalid': true, 'aria-describedby': 'login-error' } : {});

  const chooseLang = (l) => {
    setLang(l);
    try {
      localStorage.setItem(LANG_KEY, l);
    } catch {
      /* the choice lasts for this page load */
    }
  };

  /** Nothing cached for the last person may reach the next one, so the cache is emptied before the new session is announced. */
  const start = (result) => {
    qc.clear();
    setSession(result);
  };

  const finish = (result, who) => {
    if (result.deviceToken) rememberDevice(result.deviceToken, who);
    if (result.backupCodes?.length) {
      setDone(result);
      setStep('backup');
    } else {
      start(result);
    }
  };

  async function advance(result, who) {
    setError(null);
    if (result.status === 'ok') return finish(result, who);
    if (result.status === 'mfa_required') {
      setChallenge({ token: result.challengeToken, factors: result.factors });
      setMethod(result.factors.some((f) => f.type === 'totp') ? 'totp' : result.factors[0]?.type === 'backup' ? 'backup' : result.factors[0]?.type ?? 'totp');
      return setStep('mfa');
    }
    if (result.status === 'mfa_enrolment_required') {
      const begin = await publicApi.post('/auth/mfa/enrol/begin', { challengeToken: result.challengeToken });
      setChallenge({ token: result.challengeToken, factors: [] });
      setEnrol(begin.data);
      return setStep('enrol');
    }
    setChallenge({ token: result.challengeToken, factors: [] });
    setInfo(result.message ?? '');
    return setStep('password');
  }

  const run = (fn) => async (e) => {
    e.preventDefault();
    if (busy) return; // one request at a time: a second press while it works is ignored (the button keeps the focus, so it is not disabled)
    const problem = firstProblem(e.currentTarget, t);
    if (problem) {
      setError(problem);
      return;
    }
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await fn(f);
    } catch (err) {
      setError(errorInfo(err));
      if (step === 'credentials' || step === 'pin') {
        try {
          const c = await publicApi.post('/auth/captcha', { username: String(f.get('username') ?? username) });
          setCaptcha(c.data.required ? c.data.challenge : null);
        } catch {
          setCaptcha(null);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const signIn = run(async (f) => {
    const who = String(f.get('username')).trim();
    setUsername(who);
    const out = await publicApi.post('/auth/login', {
      username: who, password: String(f.get('password')), rememberDevice: f.get('remember') === 'on', ...deviceInfo(),
      ...(captcha ? { captchaToken: captcha.token, captchaAnswer: String(f.get('captcha')) } : {}),
    });
    setCaptcha(null);
    await advance(out.data, who);
  });
  const verify = run(async (f) => {
    const out = await publicApi.post('/auth/mfa/verify', { challengeToken: challenge.token, method, code: String(f.get('code')), ...(method === 'sms' || method === 'whatsapp' ? { factorId: challenge.factors.find((x) => x.type === method)?.id } : {}), rememberDevice: f.get('remember') === 'on', ...deviceInfo() });
    await advance(out.data, username);
  });
  const sendCode = async () => {
    setError(null);
    try {
      const factor = challenge.factors.find((x) => x.type === method);
      const out = await publicApi.post('/auth/mfa/send', { challengeToken: challenge.token, factorId: factor.id });
      setInfo(out.data.sent ? t.codeSent : out.data.message);
    } catch (err) {
      setError(errorInfo(err));
    }
  };
  const confirmEnrol = run(async (f) => {
    const out = await publicApi.post('/auth/mfa/enrol/confirm', { challengeToken: challenge.token, code: String(f.get('code')), rememberDevice: f.get('remember') === 'on', ...deviceInfo() });
    finish(out.data, username);
  });
  const newPassword = run(async (f) => {
    const out = await publicApi.post('/auth/password/required-change', { challengeToken: challenge.token, newPassword: String(f.get('newPassword')), ...deviceInfo() });
    await advance(out.data, username);
  });
  const forgot = run(async (f) => {
    setUsername(String(f.get('identifier')));
    await publicApi.post('/auth/password/forgot', { identifier: String(f.get('identifier')).trim() });
    setInfo(t.resetSent);
    setStep('reset');
  });
  const reset = run(async (f) => {
    await publicApi.post('/auth/password/reset', { identifier: username, code: String(f.get('code')), newPassword: String(f.get('newPassword')) });
    setInfo('');
    setStep('credentials');
    setInfo(t.passwordChanged);
  });
  const unlock = run(async (f) => {
    const out = await publicApi.post('/auth/pin-unlock', { deviceToken: remembered.token, pin: String(f.get('pin')), ...deviceInfo() });
    finish(out.data, remembered.user);
  });

  const submit = (label, working = t.working) => <button type="submit" className="btn btn-primary" aria-disabled={busy || undefined} aria-busy={busy || undefined}>{busy ? working : label}</button>;
  const backBtn = (to = 'credentials') => <button type="button" className="btn" onClick={() => { setStep(to); setError(null); setInfo(''); }}>{t.back}</button>;

  return (
    <main className="login-page" id="main">
      <section className="login-card" aria-labelledby="login-title">
        <div className="login-lang" role="group" aria-label={t.language}>
          <button type="button" className={`link${lang === 'en' ? ' is-on' : ''}`} aria-pressed={lang === 'en'} onClick={() => chooseLang('en')} lang="en">{LANGUAGE_NAMES.en}</button>
          <button type="button" className={`link${lang === 'hi' ? ' is-on' : ''}`} aria-pressed={lang === 'hi'} onClick={() => chooseLang('hi')} lang="hi">{LANGUAGE_NAMES.hi}</button>
        </div>
        <p className="muted">{t.subtitle}</p>
        {notice && <p role="status" className="notice">{notice === 'signed-out' ? t.signedOut : notice === 'you-signed-out' ? t.youSignedOut : notice}</p>}
        {info && <p role="status" className="notice" data-testid="login-info">{info}</p>}

        {step === 'credentials' && (
          <form onSubmit={signIn} aria-labelledby="login-title" className="form-grid" noValidate>
            <PageHeader id="login-title" title={t.title} />
            <label className="field"><span>{t.username}</span><input name="username" autoComplete="username" defaultValue={username} required autoFocus {...marked('username')} /></label>
            <label className="field"><span>{t.password}</span><input name="password" type="password" autoComplete="current-password" required {...marked('password')} /></label>
            {captcha && <label className="field"><span>{captcha.question} ({t.captcha})</span><input name="captcha" inputMode="numeric" required {...marked('captcha')} /></label>}
            <label className="check"><input name="remember" type="checkbox" /> {t.remember}</label>
            <Problem error={error} />
            <div className="actions">{submit(t.signIn, t.signingIn)}</div>
            <p><button type="button" className="link" onClick={() => { setStep('forgot'); setError(null); setInfo(''); }}>{t.forgot}</button></p>
          </form>
        )}

        {step === 'mfa' && challenge && (
          <form onSubmit={verify} aria-labelledby="login-title" className="form-grid" noValidate>
            <PageHeader id="login-title" title={t.mfaTitle} subtitle={method === 'backup' ? t.backupCode : t.mfaHelp} />
            <label className="field"><span>{method === 'backup' ? t.backupCode : t.code}</span><input name="code" inputMode={method === 'backup' ? 'text' : 'numeric'} autoComplete="one-time-code" required autoFocus {...marked('code')} /></label>
            <label className="check"><input name="remember" type="checkbox" /> {t.remember}</label>
            <Problem error={error} />
            <div className="actions">{backBtn()}{submit(t.verify)}</div>
            <p>
              {challenge.factors.some((f) => f.type === 'backup') && method !== 'backup' && <button type="button" className="link" onClick={() => setMethod('backup')}>{t.useBackup}</button>}
              {method !== 'totp' && challenge.factors.some((f) => f.type === 'totp') && <button type="button" className="link" onClick={() => setMethod('totp')}>{t.useApp}</button>}
              {['sms', 'whatsapp'].filter((m) => challenge.factors.some((f) => f.type === m)).map((m) => (
                <button type="button" className="link" key={m} onClick={() => { setMethod(m); void sendCode(); }}>{t.sendCode} ({m === 'sms' ? tt('login.sms') : tt('login.whatsapp')})</button>
              ))}
            </p>
          </form>
        )}

        {step === 'enrol' && enrol && (
          <form onSubmit={confirmEnrol} aria-labelledby="login-title" className="form-grid" noValidate>
            <PageHeader id="login-title" title={t.enrolTitle} subtitle={t.enrolHelp} />
            <img src={enrol.qr} alt={tt('login.qrCodeForThe')} width="200" height="200" className="qr" />
            <p>{t.manualKey}: <code data-testid="totp-secret">{enrol.secret}</code></p>
            <label className="field"><span>{t.code}</span><input name="code" inputMode="numeric" autoComplete="one-time-code" required autoFocus {...marked('code')} /></label>
            <label className="check"><input name="remember" type="checkbox" /> {t.remember}</label>
            <Problem error={error} />
            <div className="actions">{backBtn()}{submit(t.verify)}</div>
          </form>
        )}

        {step === 'backup' && done && (
          <div className="form-grid" aria-labelledby="login-title">
            <PageHeader id="login-title" title={t.backupTitle} subtitle={t.backupHelp} />
            <ul className="plain codes" data-testid="backup-codes">{done.backupCodes.map((c) => <li key={c}><code>{c}</code></li>)}</ul>
            <div className="actions"><button type="button" className="btn btn-primary" onClick={() => start(done)}>{t.savedCodes}</button></div>
          </div>
        )}

        {step === 'password' && challenge && (
          <form onSubmit={newPassword} aria-labelledby="login-title" className="form-grid" noValidate>
            <PageHeader id="login-title" title={t.passwordTitle} />
            <label className="field"><span>{t.newPassword}</span><input name="newPassword" type="password" autoComplete="new-password" required minLength={10} autoFocus {...marked('newPassword')} /></label>
            <Problem error={error} />
            <div className="actions">{backBtn()}{submit(t.setPassword)}</div>
          </form>
        )}

        {step === 'forgot' && (
          <form onSubmit={forgot} aria-labelledby="login-title" className="form-grid" noValidate>
            <PageHeader id="login-title" title={t.resetTitle} />
            <label className="field"><span>{t.username}</span><input name="identifier" required autoFocus {...marked('identifier')} /></label>
            <Problem error={error} />
            <div className="actions">{backBtn()}{submit(t.sendReset)}</div>
          </form>
        )}

        {step === 'reset' && (
          <form onSubmit={reset} aria-labelledby="login-title" className="form-grid" noValidate>
            <PageHeader id="login-title" title={t.resetTitle} />
            <label className="field"><span>{t.resetCode}</span><input name="code" autoComplete="one-time-code" required autoFocus {...marked('code')} /></label>
            <label className="field"><span>{t.newPassword}</span><input name="newPassword" type="password" autoComplete="new-password" required minLength={10} {...marked('newPassword')} /></label>
            <Problem error={error} />
            <div className="actions">{backBtn()}{submit(t.reset)}</div>
          </form>
        )}

        {step === 'pin' && (
          <form onSubmit={unlock} aria-labelledby="login-title" className="form-grid" noValidate>
            <PageHeader id="login-title" title={t.pinTitle} subtitle={remembered.user} />
            <label className="field"><span>{t.pin}</span><input name="pin" type="password" inputMode="numeric" pattern="\d{4,8}" autoComplete="off" required autoFocus {...marked('pin')} /></label>
            <Problem error={error} />
            <div className="actions">{submit(t.unlock)}</div>
            <p><button type="button" className="link" onClick={() => { setStep('credentials'); setError(null); }}>{t.usePassword}</button></p>
          </form>
        )}
      </section>
    </main>
  );
}
