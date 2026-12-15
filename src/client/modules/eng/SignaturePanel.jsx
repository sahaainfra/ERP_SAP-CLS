import { EmptyState } from '../../platform/feedback/states.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useMemo, useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { formatDateTime } from '../../platform/format.js';
import { fetchSigned, useCancelDoc, useSigDoc, useSign } from '../../platform/signatures/api.js';
import { Field, Link, errorInfo } from '../core/pages/ui.jsx';
import { showBlob } from './templates-common.js';
import { useT } from '../../platform/i18n/index.js';

// Signatures of one generated document (part 04.12): who signed and how, sign it, open the signed copy, cancel it, and the address of the public check. Shown on the Generated Documents page.
const DOC_TONE = { VALID: ['approved', 'verify.genuine'], SUPERSEDED: ['returned', 'signaturePanel.replaced'], CANCELLED: ['rejected', 'verify.cancelled'], INVALID: ['rejected', 'signaturePanel.mismatch'] };
export default function SignaturePanel({ docId }) {
  const t = useT('eng');
  const signatureColumns = useMemo(() => [
    { key: 'name', label: t('signaturePanel.signedBy') },
    { key: 'methodLabel', label: t('signaturePanel.how') },
    { key: 'signedAt', label: t('signaturePanel.when'), type: 'date' },
    { key: 'status', label: t('signaturePanel.status'), type: 'status' },
  ], [t]);
  const q = useSigDoc(docId);
  const sign = useSign();
  const cancel = useCancelDoc();
  const [method, setMethod] = useState('APPROVAL');
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  if (q.isPending || q.isError) return null; // not enabled for the company, or the person has no right to see signatures
  const d = q.data;
  const tone = DOC_TONE[d.status] ?? DOC_TONE.VALID;
  const go = () => { setError(null); setNotice(''); sign.mutate({ id: d.documentId, method }, { onSuccess: () => setNotice('Signed.'), onError: (e) => setError(errorInfo(e)) }); };
  const open = async () => { setError(null); try { const out = await fetchSigned(d.documentId); showBlob(out.blob, out.name); } catch (e) { setError({ form: e.message }); } };
  const stop = (e) => { e.preventDefault(); setError(null); cancel.mutate({ id: d.documentId, reason }, { onSuccess: () => { setReason(''); setNotice(t('engMessage.cancelled')); }, onError: (er) => setError(errorInfo(er)) }); };
  return (
    <section aria-labelledby="sp-title" data-testid="signature-panel">
      <h3 id="sp-title"><Truncate text={t('signaturePanel.signatures')} lines={2} /></h3>
      <p><StatusBadge status={tone[0]} label={t(tone[1])} />{' '}{t('signaturePanel.checkedTimeS', { count: d.verifications.count ?? '' })}{d.verifications.mismatches ? t('engDetail.mismatch', { a: d.verifications.mismatches }) : ''}. <a href={d.verifyUrl} target="_blank" rel="noopener noreferrer"><Truncate text={t('signaturePanel.publicCheck')} /></a>{!d.chainIntact && <span className="error">{' '}{t('signaturePanel.theRecordOfThe')}</span>}</p>
      {d.cancelled && <p className="error" data-testid="sp-cancelled">{t('signaturePanel.cancelledByOn', { by: d.cancelled.by ?? '', at: formatDateTime(d.cancelled.at) })}: {d.cancelled.reason}</p>}
      {notice && <p role="status" className="notice" data-testid="sp-notice">{notice}</p>}
      {error?.form && <p role="alert" className="error" data-testid="sp-error">{error.form}{error.correlationId ? ` (reference ${error.correlationId})` : ''}</p>}
      {d.signatures.length === 0 ? <EmptyState compact title={t('signaturePanel.nobodyHasSignedThis')} /> : (
        <PlainTable title={t('signaturePanel.signaturesOfTheDocument')} rows={d.signatures} columns={signatureColumns} testId="signature-table">
          {(s) => <tr key={s.id}><th scope="row" data-label={t('signaturePanel.signedBy')}><Truncate text={s.name} /></th><td data-label={t('signaturePanel.how')}>{s.methodLabel}{s.label ? ` (${s.label})` : ''}</td><td data-label={t('signaturePanel.when')}>{formatDateTime(s.signedAt)}</td><td data-label={t('signaturePanel.status')}>{s.status === 'REVOKED' ? t('engDetail.revoked', { a: s.revokedBy, b: s.revokeReason }) : t('signaturePanel.signed')}</td></tr>}
        </PlainTable>)}
      <div className="actions"><button type="button" className="btn" onClick={open} data-testid="open-signed"><Truncate text={t('signaturePanel.openTheSignedCopy')} /></button><Link to="/admin/signatures"><Truncate text={t('signaturePanel.signatureRegister')} /></Link></div>
      {d.canSign && (
        <form className="srch-form" aria-label={t('signaturePanel.signThisDocument')} onSubmit={(e) => { e.preventDefault(); go(); }}>
          <label className="field"><span>{t('signaturePanel.signBy')}</span><select value={method} onChange={(e) => setMethod(e.target.value)} data-testid="sign-method"><option value="APPROVAL">{t('signaturePanel.electronicApprovalMySign')}</option><option value="IMAGE" disabled={!d.hasProfile}>{t('signaturePanel.mySignaturePicture')}{d.hasProfile ? '' : " " + t('signaturePanel.addItOnThe')}</option><option value="ESIGN" disabled={!d.providers.ESIGN}>{t('signaturePanel.aadhaarEsign')}{d.providers.ESIGN ? '' : " " + t('signaturePanel.noProvider')}</option><option value="DSC" disabled={!d.providers.DSC}>{t('signaturePanel.digitalSignatureCertificate')}{d.providers.DSC ? '' : " " + t('signaturePanel.noProvider')}</option></select></label>
          <button type="submit" className="btn btn-primary" disabled={sign.isPending} data-testid="sign-go"><Truncate text={t('signaturePanel.sign')} /></button>
        </form>)}
      {d.canCancel && (
        <form className="form-grid" onSubmit={stop} aria-label={t('signaturePanel.cancelTheDocument')}>
          <Field label={t('signaturePanel.cancelThisDocumentThe')} name="reason" error={error}><input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} data-testid="cancel-reason" /></Field>
          <ActionBar><button type="submit" className="btn" disabled={cancel.isPending || reason.trim().length < 5} data-testid="cancel-go"><Truncate text={t('signaturePanel.cancelTheDocument')} /></button></ActionBar>
        </form>)}
    </section>
  );
}
