import './login.css';
import { Eye, EyeOff, UserRound } from 'lucide-react';
import Icon from '../../../platform/design/Icon.jsx';
import { cloneElement, useEffect, useState } from 'react';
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

const LOGIN_COPY = {
  en: {
    brand: 'CLS', tagline: 'One workspace for the site and the office.',
    projects: 'Projects and sites', finance: 'Finance and billing', safety: 'Safety and HR',
    subtitle: 'Use your work account to continue.', show: 'Show password', hide: 'Hide password',
    minimum: 'At least 10 characters', scan: 'Scan the QR code or enter the key in your authenticator app.',
    enter: 'Enter the code from the app.', confirm: 'Verify your account',
  },
  hi: {
    brand: 'CLS', tagline: 'साइट और कार्यालय के लिए एक साझा कार्यस्थल।',
    projects: 'परियोजनाएँ और साइटें', finance: 'वित्त और बिलिंग', safety: 'सुरक्षा और मानव संसाधन',
    subtitle: 'आगे बढ़ने के लिए अपने कार्य खाते का उपयोग करें।', show: 'पासवर्ड दिखाएँ', hide: 'पासवर्ड छिपाएँ',
    minimum: 'कम से कम 10 अक्षर', scan: 'अपने ऑथेंटिकेटर ऐप में QR कोड स्कैन करें या कुंजी डालें।',
    enter: 'ऐप से मिला कोड डालें।', confirm: 'खाता सत्यापित करें',
  },
};

function LoginField({ label, error, copy, icon, children }) {
  const input = children.props;
  const [visible, setVisible] = useState(false);
  const password = input.type === 'password' && input.name !== 'pin';
  const id = 'login-' + input.name;
  const message = error?.field === input.name ? error.form : error?.fields?.[input.name];
  const hint = input.minLength ? copy.minimum : null;
  return (
    <div className="login-field">
      <label>
        <span>{label}</span>
        <span className="login-input">
          {icon === 'user' ? <UserRound size={20} aria-hidden="true" /> : icon && <Icon name={icon} size={20} />}
          {cloneElement(children, {
            type: password && visible ? 'text' : input.type,
            'aria-invalid': message ? true : undefined,
            'aria-describedby': [input['aria-describedby'], hint && id + '-hint', message && !input['aria-describedby'] && id + '-error'].filter(Boolean).join(' ') || undefined,
          })}
        </span>
      </label>
      {password && (
        <button type="button" className="login-eye" aria-label={visible ? copy.hide : copy.show}
          aria-pressed={visible} onClick={() => setVisible(!visible)}>
          {visible ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
        </button>
      )}
      {hint && <small className="muted" id={id + '-hint'}>{hint}</small>}
      {message && <span className="field-error" id={id + '-error'}>{message}</span>}
    </div>
  );
}

function Problem({ error }) {
  if (!error?.form) return null;
  return (
    <p className="login-alert" role="alert" data-testid="login-error" id="login-error" tabIndex={-1}>
      <Icon name="erp.state.exception" size={20} />
      <span>
        {error.form}
        {error.correlationId && <> (<code>{error.correlationId}</code>)</>}
      </span>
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
  const copy = LOGIN_COPY[lang];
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
    <main className="login-page" id="main" lang={lang}>
      <div className="login-brand">
        <div>
          <div className="login-identity">
            <span className="login-logo"><Icon name="erp.group.site" size={24} /></span>
            <strong>{copy.brand}<span> {t.subtitle}</span></strong>
          </div>
          <p>{copy.tagline}</p>
          <ul>
            <li><Icon name="erp.group.projects" size={20} />{copy.projects}</li>
            <li><Icon name="erp.group.finance" size={20} />{copy.finance}</li>
            <li><Icon name="erp.group.qhse" size={20} />{copy.safety}</li>
          </ul>
        </div>
      </div>
      <section className="login-card" aria-labelledby="login-title">
        <div className="login-lang" role="group" aria-label={t.language}>
          <button type="button" className={`link${lang === 'en' ? ' is-on' : ''}`} aria-pressed={lang === 'en'} onClick={() => chooseLang('en')} lang="en">{LANGUAGE_NAMES.en}</button>
          <button type="button" className={`link${lang === 'hi' ? ' is-on' : ''}`} aria-pressed={lang === 'hi'} onClick={() => chooseLang('hi')} lang="hi">{LANGUAGE_NAMES.hi}</button>
        </div>
        <Problem error={error} />
        {notice && <p role="status" className="notice">{notice === 'signed-out' ? t.signedOut : notice === 'you-signed-out' ? t.youSignedOut : notice}</p>}
        {info && <p role="status" className="notice" data-testid="login-info">{info}</p>}

        {step === 'credentials' && (
          <form onSubmit={signIn} aria-labelledby="login-title" className="login-form" noValidate>
            <PageHeader id="login-title" title={t.title} subtitle={copy.subtitle} />
            <LoginField label={t.username} error={error} copy={copy} icon="user">
              <input name="username" autoComplete="username" defaultValue={username} required autoFocus {...marked('username')} />
            </LoginField>
            <LoginField label={t.password} error={error} copy={copy} icon="erp.action.lock">
              <input name="password" type="password" autoComplete="current-password" required {...marked('password')} />
            </LoginField>
            {captcha && <LoginField label={<>{captcha.question} ({t.captcha})</>} error={error} copy={copy}>
              <input name="captcha" inputMode="numeric" required {...marked('captcha')} />
            </LoginField>}
            <div className="login-options">
              <label className="check"><input name="remember" type="checkbox" /> {t.remember}</label>
              <button type="button" className="link" onClick={() => { setStep('forgot'); setError(null); setInfo(''); }}>{t.forgot}</button>
            </div>
            <div className="actions">{submit(t.signIn, t.signingIn)}</div>
          </form>
        )}

        {step === 'mfa' && challenge && (
          <form onSubmit={verify} aria-labelledby="login-title" className="login-form" noValidate>
            <PageHeader id="login-title" title={t.mfaTitle} subtitle={method === 'backup' ? t.backupCode : t.mfaHelp} />
            <LoginField label={method === 'backup' ? t.backupCode : t.code} error={error} copy={copy}>
              <input name="code" inputMode={method === 'backup' ? 'text' : 'numeric'} autoComplete="one-time-code" required autoFocus {...marked('code')} />
            </LoginField>
            <div className="login-methods">
              {challenge.factors.some((f) => f.type === 'backup') && method !== 'backup' && <button type="button" className="link" onClick={() => setMethod('backup')}>{t.useBackup}</button>}
              {method !== 'totp' && challenge.factors.some((f) => f.type === 'totp') && <button type="button" className="link" onClick={() => setMethod('totp')}>{t.useApp}</button>}
              {['sms', 'whatsapp'].filter((m) => challenge.factors.some((f) => f.type === m)).map((m) => (
                <button type="button" className="link" key={m} onClick={() => { setMethod(m); void sendCode(); }}>{t.sendCode} ({m === 'sms' ? tt('login.sms') : tt('login.whatsapp')})</button>
              ))}
            </div>
            <label className="check"><input name="remember" type="checkbox" /> {t.remember}</label>
            <div className="actions">{backBtn()}{submit(t.verify)}</div>
          </form>
        )}

        {step === 'enrol' && enrol && (
          <form onSubmit={confirmEnrol} aria-labelledby="login-title" className="login-form" noValidate>
            <PageHeader id="login-title" title={t.enrolTitle} />
            <div className="login-steps">
              <p>{copy.scan}</p>
              <img src={enrol.qr} alt={tt('login.qrCodeForThe')} width="200" height="200" className="qr" />
              <p>{t.manualKey}: <code data-testid="totp-secret">{enrol.secret}</code></p>
              <p>{copy.enter}</p>
              <LoginField label={t.code} error={error} copy={copy}>
                <input name="code" inputMode="numeric" autoComplete="one-time-code" required autoFocus {...marked('code')} />
              </LoginField>
              <label className="check"><input name="remember" type="checkbox" /> {t.remember}</label>
              <p>{copy.confirm}</p>
              <div className="actions">{backBtn()}{submit(t.verify)}</div>
            </div>
          </form>
        )}

        {step === 'backup' && done && (
          <div className="login-form" aria-labelledby="login-title">
            <PageHeader id="login-title" title={t.backupTitle} subtitle={t.backupHelp} />
            <ul className="plain codes" data-testid="backup-codes">{done.backupCodes.map((c) => <li key={c}><code>{c}</code></li>)}</ul>
            <div className="actions"><button type="button" className="btn btn-primary" onClick={() => start(done)}>{t.savedCodes}</button></div>
          </div>
        )}

        {step === 'password' && challenge && (
          <form onSubmit={newPassword} aria-labelledby="login-title" className="login-form" noValidate>
            <PageHeader id="login-title" title={t.passwordTitle} />
            <LoginField label={t.newPassword} error={error} copy={copy} icon="erp.action.lock">
              <input name="newPassword" type="password" autoComplete="new-password" required minLength={10} autoFocus {...marked('newPassword')} />
            </LoginField>
            <div className="actions">{backBtn()}{submit(t.setPassword)}</div>
          </form>
        )}

        {step === 'forgot' && (
          <form onSubmit={forgot} aria-labelledby="login-title" className="login-form" noValidate>
            <PageHeader id="login-title" title={t.resetTitle} />
            <LoginField label={t.username} error={error} copy={copy} icon="user">
              <input name="identifier" required autoFocus {...marked('identifier')} />
            </LoginField>
            <div className="actions">{backBtn()}{submit(t.sendReset)}</div>
          </form>
        )}

        {step === 'reset' && (
          <form onSubmit={reset} aria-labelledby="login-title" className="login-form" noValidate>
            <PageHeader id="login-title" title={t.resetTitle} />
            <LoginField label={t.resetCode} error={error} copy={copy}>
              <input name="code" autoComplete="one-time-code" required autoFocus {...marked('code')} />
            </LoginField>
            <LoginField label={t.newPassword} error={error} copy={copy} icon="erp.action.lock">
              <input name="newPassword" type="password" autoComplete="new-password" required minLength={10} {...marked('newPassword')} />
            </LoginField>
            <div className="actions">{backBtn()}{submit(t.reset)}</div>
          </form>
        )}

        {step === 'pin' && (
          <form onSubmit={unlock} aria-labelledby="login-title" className="login-form" noValidate>
            <PageHeader id="login-title" title={t.pinTitle} subtitle={remembered.user} />
            <LoginField label={t.pin} error={error} copy={copy}>
              <input name="pin" type="password" inputMode="numeric" pattern="\d{4,8}" autoComplete="off" required autoFocus {...marked('pin')} />
            </LoginField>
            <div className="actions">{submit(t.unlock)}</div>
            <p><button type="button" className="link" onClick={() => { setStep('credentials'); setError(null); }}>{t.usePassword}</button></p>
          </form>
        )}
      </section>
    </main>
  );
}
