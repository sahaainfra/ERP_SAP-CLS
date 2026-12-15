import { EmptyState } from '../../platform/feedback/states.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useMemo, useEffect, useRef, useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { formatDateTime } from '../../platform/format.js';
import { verifyCode, verifyFile } from '../../platform/signatures/api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// The public verification page (part 04.12, section 7.1): outside the application shell and before anybody is signed in. The QR code of a document leads here (/verify/<code>). It shows only what the company
// chose to make public; the person can also drop the file they hold to see whether it is exactly what was issued.
// P762–P763: the labels come from the catalogue; a check that could not be made (no network, the server down or busy) offers Try again instead of the browser's own error;
// a code typed here moves the address to /verify/<code>, so a refresh or a shared link shows the same result; the outcome of each action gets the focus.
const TONE = { VALID: ['approved', 'verify.genuine'], SUPERSEDED: ['returned', 'verify.superseded'], CANCELLED: ['rejected', 'verify.cancelled'], INVALID: ['rejected', 'verify.doNotRely'], UNKNOWN: ['rejected', 'verify.notFound'] };
const SHAPE = /^[A-Z0-9]{8,24}$/;
const codeFromPath = () => decodeURIComponent((window.location.pathname.split('/')[2] ?? '').trim());
/** The check could not be made at all: no answer, or the server is down or busy. Anything else is the server's answer about the code. */
const passing = (err) => !err?.status || err.status === 429 || err.status >= 500;

export default function VerifyPage() {
  const t = useT('eng');
  const signerColumns = useMemo(() => [
    { key: 'name', label: t('verify.signedBy') },
    { key: 'method', label: t('verify.how') },
    { key: 'at', label: t('verify.when'), type: 'date' },
    { key: 'status', label: t('verify.status'), type: 'status' },
  ], [t]);
  const [code, setCode] = useState(codeFromPath());
  // checked: the code the result belongs to (a code typed afterwards does not change what the file is compared with)
  const [state, setState] = useState({ busy: false, result: null, error: null, down: false, checked: null, codeError: null });
  const [fileState, setFileState] = useState({ busy: false, result: null, error: null, down: false });
  const outcome = useRef(null);
  const fileOutcome = useRef(null);
  const input = useRef(null);
  const lastFile = useRef(null);
  const focusNext = useRef(null);
  const r = state.result;
  const tone = r ? TONE[r.status] ?? TONE.UNKNOWN : null;
  const what = tone ? t(tone[1]) : state.down ? t('verify.titleUnreachable') : state.codeError ? t('verify.titleCode') : null;
  useEffect(() => { document.title = what ? t('verify.titleWith', { what }) : t('verify.title'); }, [what, t]);
  useEffect(() => {
    const target = { outcome, fileOutcome, input }[focusNext.current];
    if (target?.current) { target.current.focus(); focusNext.current = null; }
  });
  const run = async (c, { focus = false } = {}) => {
    if (state.busy) return;
    const value = c.trim().toUpperCase();
    setFileState({ busy: false, result: null, error: null, down: false });
    if (!value || !SHAPE.test(value)) {
      setState({ busy: false, result: null, error: null, down: false, checked: null, codeError: value ? 'verify.codeShape' : 'verify.codeNeeded' });
      if (focus) focusNext.current = 'input';
      return;
    }
    setState({ busy: true, result: null, error: null, down: false, checked: null, codeError: null });
    let next;
    try {
      next = { result: await verifyCode(value), error: null, down: false };
      // the address follows the code, so a refresh or a copied link shows the same result (no new history entry: Back leaves the page as before)
      if (window.location.pathname !== `/verify/${value}`) window.history.replaceState(window.history.state, '', `/verify/${value}`);
    } catch (e) {
      // a code this system does not answer for (or whose company keeps the check off) reads exactly like a code nobody issued
      if (e.status === 404) next = { result: { found: false, status: 'UNKNOWN', message: e.message }, error: null, down: false };
      else next = { result: null, error: passing(e) ? null : e, down: passing(e) };
    }
    setState({ busy: false, checked: value, codeError: null, ...next });
    if (focus) focusNext.current = 'outcome';
  };
  useEffect(() => { if (codeFromPath()) run(codeFromPath()); }, []);
  const compare = async (file) => {
    if (!file || fileState.busy || !state.checked) return;
    lastFile.current = file;
    setFileState({ busy: true, result: null, error: null, down: false });
    let next;
    try { next = { result: (await verifyFile(state.checked, file)).file, error: null, down: false }; } catch (e) { next = { result: null, error: passing(e) ? null : e, down: passing(e) }; }
    setFileState({ busy: false, ...next });
    focusNext.current = 'fileOutcome';
  };
  const reference = (e) => (e?.correlationId ? ` ${t('verify.reference', { id: e.correlationId })}` : '');
  const codeError = state.codeError ? t(state.codeError) : null;
  return (
    <main id="main" className="verify-page eng-workspace" data-testid="verify-page">
      <PageHeader title={t('verify.verifyADocument')} />
      <p lang="hi" className="muted">{t('verify.दसतवज')}</p>
      <p className="muted">{t('verify.scanTheQrCode')}</p>
      <form className="srch-form" noValidate onSubmit={(e) => { e.preventDefault(); run(code, { focus: true }); }} aria-label={t('verify.checkACode')}>
        <label className="field"><span>{t('verify.codeOnTheDocument')}</span>
          <input ref={input} value={code} maxLength={24} autoComplete="off" autoCapitalize="characters" spellCheck="false" onChange={(e) => setCode(e.target.value.toUpperCase())}
            aria-invalid={codeError ? 'true' : undefined} aria-describedby={codeError ? 'verify-code-error' : undefined} data-testid="verify-code" /></label>
        <button type="submit" className="btn btn-primary" aria-disabled={state.busy ? 'true' : undefined} aria-busy={state.busy ? 'true' : undefined} data-testid="verify-go"><Truncate text={state.busy ? t('verify.checking') : t('verify.check')} /></button>
      </form>
      {codeError && <p id="verify-code-error" role="alert" className="error" data-testid="verify-error">{codeError}</p>}
      {state.busy && <p role="status" aria-busy="true">{t('verify.checking')}</p>}
      {state.error && <p ref={outcome} tabIndex={-1} role="alert" className="error" data-testid="verify-error">{state.error.message}{reference(state.error)}</p>}
      {state.down && (
        <div ref={outcome} tabIndex={-1} className="notice is-warning verify-down" role="alert" data-testid="verify-unreachable">
          <p>{t('verify.unreachable')}</p>
          <button type="button" className="btn" onClick={() => run(code || state.checked || '', { focus: true })} data-testid="verify-retry"><Truncate text={t('verify.tryAgain')} /></button>
        </div>)}
      {r && (
        <section className="card" aria-labelledby="vr-title" data-testid="verify-result" data-status={r.status}>
          <h2 id="vr-title" ref={outcome} tabIndex={-1}><StatusBadge status={tone[0]} label={t(tone[1])} /></h2>
          <p data-testid="verify-message">{r.message}</p>
          {r.found && (
            <dl className="verify-facts">
              {r.type !== undefined && <><dt><Truncate text={t('verify.document')} lines={2} /></dt><dd>{r.type}</dd></>}
              {r.docNo !== undefined && <><dt><Truncate text={t('verify.number')} lines={2} /></dt><dd data-testid="verify-docno">{r.docNo}</dd></>}
              {r.version !== undefined && <><dt><Truncate text={t('verify.version')} lines={2} /></dt><dd>{r.version}</dd></>}
              {r.issuer !== undefined && <><dt><Truncate text={t('verify.issuedBy')} lines={2} /></dt><dd>{r.issuer}</dd></>}
              {r.issuedAt !== undefined && <><dt><Truncate text={t('verify.issuedOn')} lines={2} /></dt><dd>{formatDateTime(r.issuedAt)}</dd></>}
              {r.project !== undefined && <><dt><Truncate text={t('verify.project')} lines={2} /></dt><dd>{r.project}</dd></>}
              {r.amount !== undefined && <><dt><Truncate text={t('verify.amount')} lines={2} /></dt><dd>{r.amount}</dd></>}
            </dl>)}
          {r.signers && (r.signers.length === 0 ? <EmptyState compact title={t('verify.nobodyHasSignedThis')} /> : (
            <PlainTable title={t('verify.signatures')} rows={r.signers} columns={signerColumns} testId="verify-signers">
              {(s, i) => <tr key={i}><th scope="row" data-label={t('verify.signedBy')}><Truncate text={s.name} /></th><td data-label={t('verify.how')}>{s.method}</td><td data-label={t('verify.when')}>{formatDateTime(s.at)}</td><td data-label={t('verify.status')}>{s.status}</td></tr>}
            </PlainTable>))}
          {r.found && (
            <div className="verify-file">
              <h3><Truncate text={t('verify.compareTheFileYou')} lines={2} /></h3>
              <p className="muted small" id="verify-file-hint">{t('verify.chooseThePdfYou')}</p>
              <label className="field"><span>{t('verify.yourFilePdf')}</span><input type="file" accept="application/pdf,.pdf" aria-describedby="verify-file-hint" aria-busy={fileState.busy ? 'true' : undefined} onChange={(e) => compare(e.target.files?.[0])} data-testid="verify-file" /></label>
              {fileState.busy && <p role="status" aria-busy="true">{t('verify.comparing')}</p>}
              {fileState.error && <p ref={fileOutcome} tabIndex={-1} role="alert" className="error" data-testid="verify-file-error">{fileState.error.message}{reference(fileState.error)}</p>}
              {fileState.down && (
                <div ref={fileOutcome} tabIndex={-1} className="notice is-warning verify-down" role="alert" data-testid="verify-file-unreachable">
                  <p>{t('verify.fileUnreachable')}</p>
                  <button type="button" className="btn" onClick={() => compare(lastFile.current)} data-testid="verify-file-retry"><Truncate text={t('verify.tryAgain')} /></button>
                </div>)}
              {fileState.result && <p ref={fileOutcome} tabIndex={-1} role="status" className={fileState.result.match ? 'notice' : 'error'} data-testid="verify-file-result" data-match={String(fileState.result.match)}>{fileState.result.message} <span className="muted small">{t('verify.fingerprint', { fingerprint: fileState.result.fingerprint ?? '' })}.</span></p>}
            </div>)}
        </section>)}
    </main>
  );
}
