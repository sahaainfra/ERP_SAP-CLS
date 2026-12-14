import { useEffect, useRef, useState } from 'react';
import { Card } from '../../platform/design/Card.jsx';
import { useT } from '../../platform/i18n/index.js';
import { portalFailure } from './failure.js';

const CONSTITUTIONS = [
  ['PROPRIETORSHIP', 'Proprietorship'], ['PARTNERSHIP', 'Partnership'], ['LLP', 'Limited liability partnership'],
  ['PRIVATE_LIMITED', 'Private limited company'], ['PUBLIC_LIMITED', 'Public limited company'], ['TRUST', 'Trust'],
  ['SOCIETY', 'Society'], ['GOVERNMENT', 'Government body'], ['HUF', 'Hindu undivided family'],
  ['INDIVIDUAL', 'Individual'], ['OTHER', 'Other'],
];

// P768: the page checks what the server checks (the same lengths and an email address), says each problem by its field and focuses the first, instead of
// the browser's bubbles; the server's own answer about a field is said there too. A press while a request works is ignored and the button says it is busy.
const LENGTH = (min, max) => (v) => v.trim().length >= min && v.trim().length <= max;
const RULES = {
  companyCode: [LENGTH(1, 40), 'Enter the ERP company code you were given.'],
  legalName: [LENGTH(3, 160), 'Enter the legal business name, at least 3 characters.'],
  contactName: [LENGTH(2, 80), 'Enter the contact name, at least 2 characters.'],
  email: [(v) => v.trim().length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()), 'Enter an email address, such as name@example.com.'],
  address: [LENGTH(5, 300), 'Enter the registered address, at least 5 characters.'],
  stateCode: [LENGTH(2, 3), 'Enter the state code of 2 or 3 characters.'],
};
const RECEIPT_RULE = [LENGTH(1, 43), 'Enter the access receipt you were given when you registered.'];

function newReceipt() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function Field({ label, name, problem, as: Tag = 'input', ...props }) {
  return <label>{label}<Tag name={name} id={`reg-${name}`} aria-invalid={problem ? 'true' : undefined} aria-describedby={problem ? `reg-${name}-error` : undefined} {...props} />
    {problem && <span id={`reg-${name}-error`} className="portal-error">{problem}</span>}</label>;
}

export default function VendorRegistration({ api, t }) {
  const tt = useT('portal');
  const [status, setStatus] = useState(null);
  const [receipt, setReceipt] = useState('');
  const [error, setError] = useState(null);
  const [problems, setProblems] = useState({});
  const [pending, setPending] = useState(null);
  const request = useRef(null);
  const focusNext = useRef(null);
  const alertBox = useRef(null);
  const statusBox = useRef(null);
  useEffect(() => {
    const target = focusNext.current; if (!target) return;
    const el = target === 'alert' ? alertBox.current : target === 'status' ? statusBox.current : document.getElementById(target);
    if (el) { el.focus(); focusNext.current = null; }
  });

  async function run(action, name) {
    setError(null);
    setPending(name);
    try {
      await action();
    } catch (err) {
      const failure = portalFailure(err, t);
      const fields = (failure?.details ?? []).filter((d) => RULES[d.field] || ['pan', 'cin', 'receipt'].includes(d.field));
      setProblems(Object.fromEntries(fields.map((d) => [d.field, d.message])));
      // an Error's message is not an own enumerable property: named, not spread
      setError({ message: failure?.message, correlationId: failure?.correlationId, details: (failure?.details ?? []).filter((d) => !fields.includes(d)) });
      focusNext.current = fields.length ? `reg-${fields[0].field}` : 'alert';
    } finally {
      setPending(null);
    }
  }

  /** Checks the fields named by `rules` on the page; with none wrong, sends. */
  function check(event, rules, action, name) {
    event.preventDefault();
    if (pending) return; // a second press while the first works is ignored
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const found = {};
    for (const [field, [test, message]] of Object.entries(rules)) if (!test(String(data[field] ?? ''))) found[field] = t(message);
    setProblems(found);
    if (Object.keys(found).length) { setError(null); focusNext.current = `reg-${Object.keys(found)[0]}`; return; }
    void run(() => action(data), name);
  }

  const submit = (event) => check(event, RULES, async (data) => {
    if (status?.status === 'RETURNED') {
      const result = await api.post('/portal/registrations/revise', { ...data, version: status.version }, {
        headers: { Authorization: `Bearer ${receipt}` },
      });
      setStatus(result.data);
      focusNext.current = 'status';
      return;
    }
    const serialized = JSON.stringify(data);
    if (request.current?.serialized !== serialized) request.current = { serialized, receipt: newReceipt() };
    const current = request.current;
    const result = await api.post('/portal/registrations', data, { headers: { 'Idempotency-Key': current.receipt } });
    setReceipt(current.receipt);
    setStatus(result.data);
    request.current = null;
    focusNext.current = 'status';
  }, 'submit');
  const busy = (name) => ({ 'aria-disabled': pending ? 'true' : undefined, 'aria-busy': pending === name ? 'true' : undefined });

  return <Card title={t('Vendor registration')}>
    {error && <div ref={alertBox} tabIndex={-1} role="alert" className="portal-alert" data-testid="registration-error">
      <p>{error.message}{error.correlationId && <>{' '}{tt('vendorRegistration.reference', { correlationId: error.correlationId ?? '' })}</>}</p>
      {error.details?.length > 0 && <ul>{error.details.map(({ field, message }, i) => <li key={i}>{field} {message}</li>)}</ul>}
    </div>}
    {status && <div ref={statusBox} tabIndex={-1} role="status" data-testid="registration-status">
      <p>{status.reference} · {status.status}</p>
      <p>{tt('vendorRegistration.keepThisAccessReceipt')}</p>
      <output className="portal-reference">{receipt}</output>
    </div>}
    {(!status || status.status === 'RETURNED') && <form className="portal-form" noValidate onSubmit={submit}>
      <Field label={t('ERP company code')} name="companyCode" maxLength={40} problem={problems.companyCode} />
      <Field label={t('Legal business name')} name="legalName" maxLength={160} problem={problems.legalName} />
      <label>{t('Constitution')}<select name="constitution" id="reg-constitution">{CONSTITUTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <Field label={tt('vendorRegistration.pan')} name="pan" maxLength={10} autoComplete="off" problem={problems.pan} />
      <Field label={tt('vendorRegistration.cinIfApplicable')} name="cin" maxLength={21} autoComplete="off" problem={problems.cin} />
      <Field label={t('Contact name')} name="contactName" maxLength={80} autoComplete="name" problem={problems.contactName} />
      <Field label={t('Contact email')} name="email" type="email" maxLength={120} autoComplete="email" problem={problems.email} />
      <Field label={t('Registered address')} name="address" as="textarea" maxLength={300} problem={problems.address} />
      <Field label={t('State code')} name="stateCode" maxLength={3} problem={problems.stateCode} />
      <button type="submit" className="btn btn-primary" {...busy('submit')}>{t(status ? 'Resubmit registration' : 'Submit for approval')}</button>
    </form>}
    <form className="portal-form" noValidate onSubmit={(event) => check(event, { receipt: RECEIPT_RULE }, async (data) => {
      const entered = String(data.receipt).trim();
      const result = await api.post('/portal/registrations/status', { receipt: entered });
      setReceipt(entered);
      setStatus(result.data);
      focusNext.current = 'status';
    }, 'status')}>
      <Field label={t('Registration access receipt')} name="receipt" maxLength={43} autoComplete="off" defaultValue={receipt} key={receipt} problem={problems.receipt} />
      <button type="submit" className="btn" {...busy('status')}>{t('Check status')}</button>
    </form>
  </Card>;
}
