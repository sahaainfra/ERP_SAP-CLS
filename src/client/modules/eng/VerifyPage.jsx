import { useEffect, useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { formatDateTime } from '../../platform/format.js';
import { verifyCode, verifyFile } from '../../platform/signatures/api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// The public verification page (part 04.12, section 7.1): outside the application shell and before anybody is signed in. The QR code of a document leads here (/verify/<code>). It shows only what the company
// chose to make public; the person can also drop the file they hold to see whether it is exactly what was issued.
const TONE = { VALID: ['approved', 'Genuine and current'], SUPERSEDED: ['returned', 'Superseded'], CANCELLED: ['rejected', 'Cancelled'], INVALID: ['rejected', 'Do not rely on this'], UNKNOWN: ['rejected', 'Not found'] };
const codeFromPath = () => decodeURIComponent((window.location.pathname.split('/')[2] ?? '').trim());

export default function VerifyPage() {
  const t = useT('eng');
  const [code, setCode] = useState(codeFromPath());
  const [state, setState] = useState({ busy: false, result: null, error: null });
  const [fileState, setFileState] = useState({ busy: false, result: null, error: null });
  useEffect(() => { document.title = 'Verify a document - ERP'; }, []);
  const run = async (c) => {
    const value = c.trim().toUpperCase();
    setFileState({ busy: false, result: null, error: null });
    if (!/^[A-Z0-9]{8,24}$/.test(value)) { setState({ busy: false, result: null, error: { message: 'A code is 8 to 24 letters and digits, printed under the QR code.' } }); return; }
    setState({ busy: true, result: null, error: null });
    try { setState({ busy: false, result: await verifyCode(value), error: null }); } catch (e) { setState({ busy: false, result: null, error: e }); }
  };
  useEffect(() => { if (codeFromPath()) run(codeFromPath()); }, []);
  const compare = async (file) => {
    if (!file) return;
    setFileState({ busy: true, result: null, error: null });
    try { setFileState({ busy: false, result: (await verifyFile(code.trim().toUpperCase(), file)).file, error: null }); } catch (e) { setFileState({ busy: false, result: null, error: e }); }
  };
  const r = state.result;
  const tone = r ? TONE[r.status] ?? TONE.UNKNOWN : null;
  return (
    <main id="main" className="verify-page" data-testid="verify-page">
      <PageHeader title={t('verify.verifyADocument')} />
      <p lang="hi" className="muted">{t('verify.दसतवज')}</p>
      <p className="muted">{t('verify.scanTheQrCode')}</p>
      <form className="srch-form" onSubmit={(e) => { e.preventDefault(); run(code); }} aria-label={t('verify.checkACode')}>
        <label className="field"><span>{t('verify.codeOnTheDocument')}</span><input value={code} maxLength={24} autoComplete="off" spellCheck="false" onChange={(e) => setCode(e.target.value.toUpperCase())} data-testid="verify-code" /></label>
        <button type="submit" className="btn btn-primary" disabled={state.busy || !code.trim()} data-testid="verify-go">{t('verify.check')}</button>
      </form>
      {state.busy && <p role="status" aria-busy="true">{t('verify.checking')}</p>}
      {state.error && <p role="alert" className="error" data-testid="verify-error">{state.error.message}{state.error.correlationId ? ` (reference ${state.error.correlationId})` : ''}</p>}
      {r && (
        <section className="card" aria-labelledby="vr-title" data-testid="verify-result" data-status={r.status}>
          <h2 id="vr-title"><StatusBadge status={tone[0]} label={tone[1]} /></h2>
          <p data-testid="verify-message">{r.message}</p>
          {r.found && (
            <dl className="verify-facts">
              {r.type !== undefined && <><dt>{t('verify.document')}</dt><dd>{r.type}</dd></>}
              {r.docNo !== undefined && <><dt>{t('verify.number')}</dt><dd data-testid="verify-docno">{r.docNo}</dd></>}
              {r.version !== undefined && <><dt>{t('verify.version')}</dt><dd>{r.version}</dd></>}
              {r.issuer !== undefined && <><dt>{t('verify.issuedBy')}</dt><dd>{r.issuer}</dd></>}
              {r.issuedAt !== undefined && <><dt>{t('verify.issuedOn')}</dt><dd>{formatDateTime(r.issuedAt)}</dd></>}
              {r.project !== undefined && <><dt>{t('verify.project')}</dt><dd>{r.project}</dd></>}
              {r.amount !== undefined && <><dt>{t('verify.amount')}</dt><dd>{r.amount}</dd></>}
            </dl>)}
          {r.signers && (r.signers.length === 0 ? <p className="muted">{t('verify.nobodyHasSignedThis')}</p> : (
            <div className="table-wrap" tabIndex={0} role="region" aria-label={t('verify.signatures')}><table className="grid" data-testid="verify-signers"><thead><tr><th>{t('verify.signedBy')}</th><th>{t('verify.how')}</th><th>{t('verify.when')}</th><th>{t('verify.status')}</th></tr></thead>
              <tbody>{r.signers.map((s, i) => <tr key={i}><th scope="row" data-label="Signed by">{s.name}</th><td data-label="How">{s.method}</td><td data-label="When">{formatDateTime(s.at)}</td><td data-label="Status">{s.status}</td></tr>)}</tbody></table></div>))}
          {r.found && (
            <div className="verify-file">
              <h3>{t('verify.compareTheFileYou')}</h3>
              <p className="muted small">{t('verify.chooseThePdfYou')}</p>
              <label className="field"><span>{t('verify.yourFilePdf')}</span><input type="file" accept="application/pdf,.pdf" onChange={(e) => compare(e.target.files?.[0])} data-testid="verify-file" /></label>
              {fileState.busy && <p role="status" aria-busy="true">{t('verify.comparing')}</p>}
              {fileState.error && <p role="alert" className="error">{fileState.error.message}</p>}
              {fileState.result && <p role="status" className={fileState.result.match ? 'notice' : 'error'} data-testid="verify-file-result" data-match={String(fileState.result.match)}>{fileState.result.message} <span className="muted small">{t('verify.fingerprint', { fingerprint: fileState.result.fingerprint ?? '' })}.</span></p>}
            </div>)}
        </section>)}
    </main>
  );
}
