import { useEffect, useRef, useState } from 'react';
import { createApiClient } from '../../platform/api/client.js';
import { Card } from '../../platform/design/Card.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { applyAppearance, deviceDefaults, LANGUAGES, THEMES } from '../../platform/design/appearance.js';
import { portalLabel } from './labels.js';
import SupplierWorkspace from './SupplierWorkspace.jsx';
import SubcontractorWorkspace, { SUBCONTRACTOR_SECTIONS } from './SubcontractorWorkspace.jsx';
import ClientWorkspace, { CLIENT_SECTIONS } from './ClientWorkspace.jsx';
import VendorRegistration from './VendorRegistration.jsx';
import './portal.css';
import { useT } from '../../platform/i18n/index.js';

const api = createApiClient({ getAuthHeaders: () => ({}) });
/** The request could not be made at all: no answer, or the server is down or busy. Anything else is the server's answer. */
const passing = (err) => !err?.status || err.status === 429 || err.status >= 500;

// P766: the forms are checked on the page (the message by the field, the field marked and focused) instead of the browser's bubbles; the buttons keep the focus while a request works
// and a second press is ignored; a session the server no longer knows (it ended, or the account was revoked) returns to the sign-in card and says so; a request that could not be made says
// so in the portal's words; the heading of each new screen, and each answer, takes the focus; the tab names the screen.
function Field({ label, name, error, ...props }) {
  return <label>{label}<input name={name} id={`portal-${name}`} aria-invalid={error ? 'true' : undefined} aria-describedby={error ? `portal-${name}-error` : undefined} {...props} />
    {error && <span id={`portal-${name}-error`} className="portal-error">{error}</span>}</label>;
}

function ErrorNotice({ error, focus }) {
  const t = useT('portal');
  const box = useRef(null);
  useEffect(() => { if (error && focus) box.current?.focus(); }, [error, focus]);
  if (!error) return null;
  return <p ref={box} tabIndex={-1} role="alert" className="portal-alert" data-testid="portal-error">{error.message}{error.correlationId && <>{' '}{t('portal.reference', { correlationId: error.correlationId ?? '' })}</>}</p>;
}

export default function Portal({ invitationToken, strayed: openedElsewhere = false }) {
  const tt = useT('portal');
  const [invitation, setInvitation] = useState(null);
  const [account, setAccount] = useState('');
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState(null);
  const [problems, setProblems] = useState({});
  const [pending, setPending] = useState(null); // null, or the name of the action that is working
  const [completed, setCompleted] = useState(false);
  const [leftInvitation, setLeftInvitation] = useState(false);
  const [ended, setEnded] = useState(false);
  const [strayed, setStrayed] = useState(openedElsewhere); // P767: opened at an address under /portal/ that is not the portal's
  const [register, setRegister] = useState(false);
  const [section, setSection] = useState('home');
  const [documents, setDocuments] = useState([]);
  const [messages, setMessages] = useState([]);
  const [receipt, setReceipt] = useState(null);
  const request = useRef(null);
  const heading = useRef(null);
  const answer = useRef(null);
  const focusNext = useRef(null);
  const [theme, setTheme] = useState(() => deviceDefaults().theme);
  const [language, setLanguage] = useState('en');
  const [largeText, setLargeText] = useState(false);
  const t = (label) => portalLabel(language, label);
  useEffect(() => {
    applyAppearance({ theme, language }, { remember: false });
  }, [theme, language]);
  useEffect(() => {
    const target = focusNext.current; if (!target) return;
    const el = target === 'heading' ? heading.current : target === 'answer' ? answer.current : document.getElementById(target);
    if (el) { el.focus(); focusNext.current = null; }
  });

  const sections = profile ? [['home', 'Home'], ['profile', 'My company'], ['messages', 'Inbox'], ['documents', 'Documents'],
    ...(profile.supplierEnabled ? [['rfqs', 'RFQs & Quotations'], ['orders', 'Purchase Orders & ASN']] : []),
    ...(profile.supplierInvoices ? [['invoices', 'Invoices and payments']] : []),
    ...(profile.supplierVdr ? [['vendor-documents', 'Vendor document review']] : []),
    ...(profile.supplierCompliance ? [['compliance', 'Compliance documents']] : []),
    ...(profile.supplierScorecards ? [['scorecards', 'My Scorecard']] : []),
    ...(profile.subcontractorEnabled ? SUBCONTRACTOR_SECTIONS : []),
    ...(profile.clientEnabled ? CLIENT_SECTIONS : [])] : [];
  const inviting = invitationToken && !completed && !leftInvitation;
  const screen = profile ? `${t(sections.find(([key]) => key === section)?.[1] ?? 'Home')} - ${profile.companyName}`
    : register ? t('Register as a vendor') : inviting ? t('Activate your invitation') : t('Sign in');
  useEffect(() => { document.title = `${screen} - ${t('Partner portal')}`; }, [screen, language]);

  const appearance = <div className="portal-appearance">
    <label>{tt('portal.language')}<select value={language} onChange={(event) => setLanguage(event.target.value)}>
      {LANGUAGES.map((code) => <option key={code} value={code}>{{ en: 'English', hi: 'हिन्दी', te: 'తెలుగు' }[code]}</option>)}
    </select></label>
    <label>{tt('portal.theme')}<select value={theme} onChange={(event) => setTheme(event.target.value)}>
      {THEMES.map((value) => <option key={value} value={value}>{{ light: 'Light', dark: 'Dark', 'high-contrast': 'High contrast' }[value]}</option>)}
    </select></label>
    <label>{tt('portal.largeText')}<input type="checkbox" checked={largeText} onChange={(event) => setLargeText(event.target.checked)} /></label>
  </div>;

  /** Back to the sign-in card: the session is forgotten with everything it showed. */
  function forget() {
    setSession(null);
    setProfile(null);
    setSection('home');
    setDocuments([]);
    setMessages([]);
    setReceipt(null);
    setProblems({});
    request.current = null;
  }

  async function run(action, name = 'work') {
    if (pending) return; // a second press while the first works is ignored
    setPending(name);
    setError(null);
    try {
      await action();
    } catch (err) {
      if (err?.status === 401 && session) {
        // the server no longer knows this session (it ended, or the account was revoked): back to signing in, saying why
        forget();
        setEnded(true);
        focusNext.current = 'heading';
      } else {
        setError(passing(err) ? { message: t('Could not reach the portal. Check your connection and try again.'), correlationId: err?.correlationId } : err);
        const field = (err?.details ?? []).map((d) => d.field).find((f) => document.getElementById(`portal-${f}`));
        if (field) { setProblems({ [field]: err.details.find((d) => d.field === field).message }); focusNext.current = `portal-${field}`; }
      }
    } finally {
      setPending(null);
    }
  }

  /** The form's fields are checked on the page first: each problem is said by its field, and the first field with one takes the focus. */
  function submit(event, action, rules = {}, name = 'work') {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    const found = {};
    for (const [field, [test, message]] of Object.entries(rules)) if (!test(fields[field] ?? '', form)) found[field] = t(message);
    setProblems(found);
    if (Object.keys(found).length) { setError(null); focusNext.current = `portal-${Object.keys(found)[0]}`; return; }
    void run(() => action(fields), name);
  }
  const codeRule = [(v) => /^[0-9]{6}$/.test(v.trim()), 'Enter the 6-digit code from your authenticator app.'];
  const busy = (name) => ({ 'aria-disabled': pending ? 'true' : undefined, 'aria-busy': pending === name ? 'true' : undefined });

  const authenticated = (token) => ({ headers: { Authorization: `Bearer ${token}` } });
  const begin = () => run(async () => {
    const result = await api.post('/portal/invitation', { token: invitationToken });
    setInvitation(result.data);
    focusNext.current = 'portal-password';
  }, 'begin');

  function openSection(next) {
    return run(async () => {
      if (next === 'documents') setDocuments((await api.get('/portal/documents', authenticated(session))).data);
      if (next === 'messages') setMessages((await api.get('/portal/messages', authenticated(session))).data);
      setSection(next);
    }, `open-${next}`);
  }

  async function download(id) {
    const { data } = await api.get(`/portal/documents/${id}/ticket`, authenticated(session));
    const response = await fetch(`/api/v1/portal/documents/${id}/content`, {
      headers: { ...authenticated(session).headers, 'X-Portal-Download': data.ticket }, cache: 'no-store',
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      throw Object.assign(new Error(result.error?.message ?? t('The document could not be downloaded.')), {
        status: response.status, correlationId: result.error?.correlationId,
      });
    }
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') ?? '')?.[1] ?? 'shared-document';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (profile) return (
    <main className="portal-shell" data-portal-text={largeText ? 'large' : undefined}>
      <PageHeader title={profile.companyName} subtitle={t('Partner portal')} titleProps={{ ref: heading, tabIndex: -1 }} />
      {appearance}
      <nav aria-label={tt('portal.partnerPortal')} className="portal-nav">
        {sections.map(([key, label]) =>
          <button key={key} className="btn" type="button" aria-current={section === key ? 'page' : undefined}
            {...busy(`open-${key}`)} onClick={() => openSection(key)}>{t(label)}</button>)}
      </nav>
      <ErrorNotice error={error} focus />
      {profile.supplierEnabled && ['rfqs', 'orders', 'invoices', 'vendor-documents', 'scorecards', 'compliance'].includes(section) &&
        <SupplierWorkspace key={section} kind={section} api={api} session={session} language={language} />}
      {profile.subcontractorEnabled && section.startsWith('sub-') &&
        <SubcontractorWorkspace key={section} kind={section} api={api} session={session} language={language} />}
      {profile.clientEnabled && section.startsWith('cli-') &&
        <ClientWorkspace key={section} kind={section} api={api} session={session} language={language} consultant={Boolean(profile.consultant)} />}
      {section === 'home' && <Card title={profile.partnerName} subtitle={profile.contactName}>
        <p>{tt('portal.signedInAs', { role: profile.role ?? '' })}</p>
        <p className="portal-reference">{profile.account}</p>
      </Card>}
      {section === 'profile' && <Card title={t('My company')}>
        <dl>
          <dt>{t('Business partner')}</dt><dd>{profile.partnerName}</dd>
          <dt>{t('Partner code')}</dt><dd>{profile.partnerCode}</dd>
          <dt>{t('Contact')}</dt><dd>{profile.contactName}</dd>
        </dl>
        <h3>{t('Request a change')}</h3>
        {receipt && <p ref={answer} tabIndex={-1} role="status" className="portal-reference">{tt('portal.requestReceived', { reference: receipt.reference ?? '' })}</p>}
        <form className="portal-form" noValidate onSubmit={(event) => {
          const form = event.currentTarget;
          submit(event, async (fields) => {
            const contents = JSON.stringify(fields);
            // the same request sent again (a retry after a lost answer) keeps its key, so the server records it once
            if (request.current?.contents !== contents) request.current = { contents, key: crypto.randomUUID() };
            const result = await api.post('/portal/profile/requests', fields, {
              headers: { ...authenticated(session).headers, 'Idempotency-Key': request.current.key },
            });
            setReceipt(result.data);
            request.current = null;
            form.reset();
            focusNext.current = 'answer';
          }, {
            subject: [(v) => v.trim().length >= 3, 'Write a subject of at least 3 characters.'],
            body: [(v) => v.trim().length >= 5, 'Describe the change in at least 5 characters.'],
          }, 'request');
        }}>
          <Field label={t('Subject')} name="subject" maxLength={120} error={problems.subject} />
          <label>{t('Requested changes')}<textarea name="body" id="portal-body" maxLength={1500} aria-invalid={problems.body ? 'true' : undefined} aria-describedby={problems.body ? 'portal-body-error' : undefined} />
            {problems.body && <span id="portal-body-error" className="portal-error">{problems.body}</span>}</label>
          <button className="btn btn-primary" {...busy('request')}>{pending === 'request' ? t('Sending…') : t('Send request')}</button>
        </form>
      </Card>}
      {section === 'messages' && <Card title={t('Inbox')}>
        {!messages.length && <p>{tt('portal.noMessagesOrRequests')}</p>}
        {messages.map((message) => <article key={message.id} className="portal-item">
          <h3 id={`portal-message-${message.id}`} tabIndex={-1}>{message.subject}</h3><p>{message.body}</p><p>{message.status}</p>
          {message.status === 'UNREAD' && <button type="button" className="btn" {...busy(`read-${message.id}`)} onClick={() => run(async () => {
            await api.post(`/portal/messages/${message.id}/read`, {}, authenticated(session));
            setMessages((current) => current.map((item) => item.id === message.id ? { ...item, status: 'READ' } : item));
            focusNext.current = `portal-message-${message.id}`; // the button goes: the focus stays on its message
          }, `read-${message.id}`)}>{t('Mark read')}</button>}
        </article>)}
      </Card>}
      {section === 'documents' && <Card title={t('Shared documents')}>
        {!documents.length && <p>{tt('portal.noDocumentsHaveBeen')}</p>}
        {documents.map((document) => <article key={document.id} className="portal-item">
          <h3>{document.title}</h3><p>{tt('portal.revision', { revision: document.revision ?? '' })}</p>
          <button type="button" className="btn" {...busy(`download-${document.id}`)} onClick={() => run(() => download(document.id), `download-${document.id}`)}>{t('Download')}</button>
        </article>)}
      </Card>}
      <button type="button" className="btn" {...busy('signout')} onClick={() => run(async () => {
        try {
          await api.delete('/portal/session', authenticated(session));
        } catch (err) {
          if (err.status !== 401) throw err;
        }
        forget();
        setEnded(false);
        focusNext.current = 'heading';
      }, 'signout')}>{t('Sign out')}</button>
    </main>
  );

  return (
    <main className="portal-shell" data-portal-text={largeText ? 'large' : undefined}>
      <PageHeader title={t('Partner portal')} titleProps={{ ref: heading, tabIndex: -1 }} />
      {appearance}
      {register ? <>
        <VendorRegistration api={api} t={t} />
        <button type="button" className="btn" onClick={() => { setRegister(false); focusNext.current = 'heading'; }}>{t('Back to sign in')}</button>
      </> : inviting ? (
        <Card title={t('Activate your invitation')}>
          <ErrorNotice error={error} focus />
          {error?.status === 401 && <div className="portal-recover">
            <p>{t('Ask the person who invited you to send a new invitation.')}</p>
            <button type="button" className="btn" onClick={() => { setLeftInvitation(true); setError(null); focusNext.current = 'heading'; }}>{t('Back to sign in')}</button>
          </div>}
          {invitation ? (
            <form className="portal-form" noValidate onSubmit={(event) => submit(event, async ({ password, code }) => {
              const result = await api.post('/portal/activation', {
                token: invitationToken, password, code, termsVersion: invitation.termsVersion,
              });
              setAccount(result.data.account);
              setInvitation(null);
              setCompleted(true);
              focusNext.current = 'answer';
            }, {
              password: [(v) => v.length >= 10, 'Choose a password of at least 10 characters.'],
              code: codeRule,
              terms: [(v, form) => form.elements.terms.checked, 'Agree to the terms to continue.'],
            }, 'activate')}>
              <p>{tt('portal.addATimeBased')}</p>
              <code className="portal-reference">{invitation.secret}</code>
              <Field label={t('New password')} name="password" type="password" autoComplete="new-password" maxLength={128} error={problems.password} />
              <Field label={t('Authenticator code')} name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} error={problems.code} />
              <label className="portal-terms"><input type="checkbox" name="terms" id="portal-terms" aria-invalid={problems.terms ? 'true' : undefined} aria-describedby={problems.terms ? 'portal-terms-error' : undefined} />{' '}{tt('portal.iAgreeToUse')}</label>
              {problems.terms && <span id="portal-terms-error" className="portal-error">{problems.terms}</span>}
              <button className="btn btn-primary" {...busy('activate')}>{pending === 'activate' ? t('Activating…') : t('Activate account')}</button>
            </form>
          ) : error?.status !== 401 && <button type="button" className="btn btn-primary" {...busy('begin')} onClick={begin}>{t('Set up account')}</button>}
        </Card>
      ) : (
        <Card title={t('Sign in')}>
          {completed && <p ref={answer} tabIndex={-1} role="status">{tt('portal.accountActivatedSaveYour')}</p>}
          {ended && <p role="status" className="portal-alert" data-testid="portal-ended">{t('Your session has ended. Sign in again to continue.')}</p>}
          {strayed && !ended && !completed && <p role="status" className="portal-note" data-testid="portal-strayed">{t('The address you opened is not a page of the portal. Sign in to continue.')}</p>}
          <ErrorNotice error={error} focus />
          <form className="portal-form" noValidate onSubmit={(event) => submit(event, async (fields) => {
            const result = await api.post('/portal/session', fields);
            const details = await api.get('/portal/profile', authenticated(result.data.token));
            setSession(result.data.token);
            setProfile(details.data);
            setEnded(false);
            setStrayed(false);
            setProblems({});
            focusNext.current = 'heading';
          }, {
            account: [(v) => v.trim().length > 0, 'Enter your portal account reference.'],
            password: [(v) => v.length > 0, 'Enter your password.'],
            code: codeRule,
          }, 'signin')}>
            <Field label={t('Portal account reference')} name="account" autoComplete="username" value={account} onChange={(event) => setAccount(event.target.value)} error={problems.account} />
            <Field label={t('Password')} name="password" type="password" autoComplete="current-password" maxLength={128} error={problems.password} />
            <Field label={t('Authenticator code')} name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} error={problems.code} />
            <button className="btn btn-primary" {...busy('signin')}>{pending === 'signin' ? t('Signing in…') : t('Sign in')}</button>
          </form>
          <button className="btn" type="button" onClick={() => { setRegister(true); setStrayed(false); setError(null); focusNext.current = 'heading'; }}>{t('Register as a vendor')}</button>
        </Card>
      )}
    </main>
  );
}
