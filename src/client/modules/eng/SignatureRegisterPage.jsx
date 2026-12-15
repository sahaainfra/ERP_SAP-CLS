import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import { useEffect, useRef, useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { authHeaders, registerUrl, useProposeSigConfig, useRemoveProfile, useRevoke, useSaveProfile, useSigConfig, useSigProfile, useSigRegister } from '../../platform/signatures/api.js';
import { Field, Link, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import { generatedLink } from './templates-common.js';
import AuditListFilters from '../core/pages/AuditListFilters.jsx';
import { useAuditListLocation } from '../core/pages/useAuditListLocation.js';
import './SignatureRegisterPage.css';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Signature Register (part 04.12, section 7.2): every signature with its document, signer, method, time and the number of times the document was checked; filters, count by method, drill-down to the document,
// revoking (the system administrator), export, my own signature picture, and the settings (which fields the public check shows, where the stamps go), changed by an approved change.
const EMPTY = { method: '', status: '', docType: '', signer: '', from: '', to: '', q: '', sort: 'newest' };
const PAGES = [25, 50, 100];

function Profile() {
  const t = useT('eng');
  const q = useSigProfile();
  const save = useSaveProfile();
  const remove = useRemoveProfile();
  const [error, setError] = useState(null);
  const ref = useRef(null);
  if (q.isPending || q.isError) return null; // a person who cannot sign has no picture
  const pick = (file) => {
    if (!file) return;
    setError(null);
    if (!/^image\/(png|jpeg)$/.test(file.type) || file.size > 150_000) { setError({ form: t('engMessage.picture') }); return; }
    const r = new FileReader();
    r.onload = () => save.mutate(String(r.result), { onError: (e) => setError(errorInfo(e)) });
    r.readAsDataURL(file);
    if (ref.current) ref.current.value = '';
  };
  return (
    <section className="card" aria-labelledby="sig-profile" data-testid="sig-profile">
      <h2 id="sig-profile"><Truncate text={t('signatureRegister.mySignaturePicture')} lines={2} /></h2>
      <p className="muted">{t('signatureRegister.usedWhenYouSign')}</p>
      {q.data.has ? <img className="sig-preview" src={q.data.image} alt={t('signatureRegister.yourSignaturePicture')} data-testid="sig-image" /> : <p className="muted" data-testid="sig-none">{t('signatureRegister.youHaveNotAdded')}</p>}
      {error?.form && <p role="alert" className="error">{error.form}</p>}
      <div className="actions">
        <label className="field"><span>{t('signatureRegister.pngOrJpegAt')}</span><input ref={ref} type="file" accept="image/png,image/jpeg" onChange={(e) => pick(e.target.files?.[0])} data-testid="sig-file" /></label>
        {q.data.has && <button type="button" className="btn" disabled={remove.isPending} onClick={() => { setError(null); remove.mutate(undefined, { onError: (e) => setError(errorInfo(e)) }); }}><Truncate text={t('signatureRegister.removeThePicture')} /></button>}
      </div>
    </section>
  );
}

function Settings() {
  const t = useT('eng');
  const q = useSigConfig();
  const propose = useProposeSigConfig();
  const [fields, setFields] = useState(null);
  const [auto, setAuto] = useState(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [sent, setSent] = useState(false);
  if (q.isPending || q.isError) return null;
  const c = q.data;
  const cur = fields ?? c.config.publicFields;
  const send = (e) => {
    e.preventDefault(); setError(null);
    propose.mutate({ publicFields: cur, signApprovals: auto ?? c.config.signApprovals, placements: Object.fromEntries(Object.entries(c.config.placements).filter(([k]) => k !== 'DEFAULT')), reason }, { onSuccess: () => { setSent(true); setReason(''); }, onError: (er) => setError(errorInfo(er)) });
  };
  return (
    <section className="card" aria-labelledby="sig-settings" data-testid="sig-settings">
      <h2 id="sig-settings"><Truncate text={t('signatureRegister.settings')} lines={2} /></h2>
      {c.pending && <p role="status" className="notice" data-testid="sig-pending">{t('signatureRegister.aChangeIsWaiting', { by: c.pending.by ?? '' })}: {c.pending.reason}).{c.pending.instanceId ? <> <Link to={`/workflow/instance?id=${c.pending.instanceId}`}><Truncate text={t('signatureRegister.openTheApproval')} /></Link></> : ''}</p>}
      {sent && <p role="status" className="notice" data-testid="sig-sent">{t('signatureRegister.sentForApprovalThe')}</p>}
      <form className="form-grid" onSubmit={send} aria-label={t('signatureRegister.changeTheSignatureSettings')}>
        <fieldset disabled={!c.canEdit} className="form-section">
          <legend>{t('signatureRegister.whatAnybodyWhoScans')}</legend>
          <p className="muted small">{t('signatureRegister.theResultIsAlways')}</p>
          {c.choices.map((f) => <label key={f} className="field"><span><input type="checkbox" checked={cur.includes(f)} onChange={(e) => setFields(e.target.checked ? [...cur, f] : cur.filter((x) => x !== f))} /> {f}</span></label>)}
          <label className="field"><span><input type="checkbox" checked={auto ?? c.config.signApprovals} onChange={(e) => setAuto(e.target.checked)} />{' '}{t('signatureRegister.signADocumentWith')}</span></label>
        </fieldset>
        {c.canEdit && <>
          <Field label={t('signatureRegister.reasonForTheChange')} name="reason" error={error}><input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} data-testid="sig-reason" /></Field>
          {error?.form && <p role="alert" className="error">{error.form}</p>}
          <ActionBar><button type="submit" className="btn btn-primary" disabled={propose.isPending || reason.trim().length < 5 || Boolean(c.pending)}><Truncate text={t('signatureRegister.sendForApproval')} /></button></ActionBar>
        </>}
      </form>
    </section>
  );
}

export default function SignatureRegisterPage() {
  const t = useT('eng');
  usePageTitle(t('signatureRegister.signatureRegister'));
  const { page, value, update, setPage } = useAuditListLocation();
  const filters = Object.fromEntries(Object.entries(EMPTY).map(([key, fallback]) => [key, value(key) || fallback]));
  const limit = PAGES.includes(Number(value('limit'))) ? Number(value('limit')) : PAGES[0];
  const [exporting, setExporting] = useState(false);
  const [revoking, setRevoking] = useState(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const revoke = useRevoke();
  const list = useSigRegister({ ...filters, limit, offset: (page - 1) * limit });
  const d = list.isPlaceholderData ? undefined : list.data;
  const pages = d ? Math.max(1, Math.ceil(d.total / limit)) : 1;
  useEffect(() => {
    if (d && page > pages) update({ page: pages });
  }, [d, page, pages, update]);
  if (list.error?.status === 403) return <section className="eng-workspace"><PageHeader title={t('signatureRegister.signatureRegister')} /><NoPermission what={t('engWhat.theSignatureRegister')} permission="sig.register.view" /><Profile /></section>;
  const set = (patch) => update({ ...patch, page: 1 });
  const download = async (format) => {
    setExporting(true);
    setNotice(t('signatureRegister.preparingExport'));
    try {
      const res = await fetch(registerUrl(format, { ...filters, sort: undefined }), { headers: { ...authHeaders(), 'x-correlation-id': globalThis.crypto.randomUUID() } });
      if (!res.ok) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      Object.assign(document.createElement('a'), { href: url, download: `signatures.${format}` }).click();
      URL.revokeObjectURL(url);
      setNotice('');
    } catch {
      setNotice(t('signatureRegister.exportFailed'));
    } finally {
      setExporting(false);
    }
  };
  const doRevoke = (e) => { e.preventDefault(); setError(null); revoke.mutate({ id: revoking, reason }, { onSuccess: () => { setRevoking(null); setReason(''); setNotice(t('engMessage.revoked')); }, onError: (er) => setError(errorInfo(er)) }); };
  const max = Math.max(1, ...(d?.summary.byMethod ?? []).map((x) => x.n));
  return (
    <section className="audit-list signature-register eng-workspace" aria-labelledby="sr-title" data-testid="signature-register">
      <PageHeader id="sr-title" title={t('signatureRegister.signatureRegister')} subtitle={t('signatureRegister.everySignatureOnA')} />
      {notice && <p role="status" className="notice" data-testid="sr-notice">{notice}</p>}
      <div className="srch-tools"><button type="button" className="btn" disabled={exporting || !d} onClick={() => download('xlsx')}><Truncate text={t('signatureRegister.exportXlsx')} /></button><button type="button" className="btn" disabled={exporting || !d} onClick={() => download('csv')}><Truncate text={t('signatureRegister.exportCsv')} /></button><button type="button" className="btn" disabled={exporting || !d} onClick={() => download('pdf')}><Truncate text={t('signatureRegister.exportPdf')} /></button></div>
      {d?.total > 100 && <p className="muted">{t('signatureRegister.exportScope')}</p>}
      <AuditListFilters>
        <form className="srch-form" role="search" aria-label={t('signatureRegister.filters')} onSubmit={(e) => e.preventDefault()}>
          <label className="field"><span>{t('signatureRegister.method')}</span><select value={filters.method} onChange={(e) => set({ method: e.target.value })}><option value="">{t('signatureRegister.anyMethod')}</option>{(d?.methods ?? []).map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}</select></label>
          <label className="field"><span>{t('signatureRegister.status')}</span><select value={filters.status} onChange={(e) => set({ status: e.target.value })}><option value="">{t('signatureRegister.any')}</option><option value="SIGNED">{t('signatureRegister.signed')}</option><option value="REVOKED">{t('signatureRegister.revoked')}</option></select></label>
          <label className="field"><span>{t('signatureRegister.signer')}</span><input type="search" value={filters.signer} onChange={(e) => set({ signer: e.target.value })} /></label>
          <label className="field"><span>{t('signatureRegister.from')}</span><input type="date" value={filters.from} onChange={(e) => set({ from: e.target.value })} /></label>
          <label className="field"><span>{t('signatureRegister.to')}</span><input type="date" value={filters.to} onChange={(e) => set({ to: e.target.value })} /></label>
          <label className="field"><span>{t('signatureRegister.numberOrCode')}</span><input type="search" value={filters.q} onChange={(e) => set({ q: e.target.value })} /></label>
          <label className="field"><span>{t('signatureRegister.order')}</span><select value={filters.sort} onChange={(e) => set({ sort: e.target.value })}><option value="newest">{t('signatureRegister.newestFirst')}</option><option value="oldest">{t('signatureRegister.oldestFirst')}</option><option value="number">{t('signatureRegister.documentNumber')}</option><option value="signer">{t('signatureRegister.signer')}</option></select></label>
          {JSON.stringify(filters) !== JSON.stringify(EMPTY) && <button type="button" className="btn" onClick={() => set(EMPTY)}><Truncate text={t('signatureRegister.clearFilters')} /></button>}
        </form>
      </AuditListFilters>
      {d && d.summary.total > 0 && (
        <section className="card" aria-label={t('signatureRegister.countByMethod')} data-testid="sr-summary">
          <p><strong>{d.summary.total}</strong>{' '}{t('signatureRegister.signatureSTheDocuments')}{' '}<strong>{d.summary.checks}</strong>{' '}{t('signatureRegister.timeS')}{' '}<strong>{d.summary.mismatches}</strong>{' '}{t('signatureRegister.withAFileThat')}</p>
          <ul className="tpl-bars">{d.summary.byMethod.map((x) => <li key={x.method}><button type="button" className="btn btn-small" onClick={() => set({ method: x.method })} title={t('engDetail.showOnly', { a: x.label })}>{x.label}</button><span className="tpl-bar" style={{ width: `${(x.n / max) * 100}%` }} aria-hidden="true" /> <span>{x.n}</span></li>)}</ul>
        </section>)}
      {(list.isPending || list.isPlaceholderData) && <Skeleton label={t('signatureRegister.loadingTheSignatures')} rows={4} />}
      {list.isError && list.error?.status !== 403 && <ErrorState title={t('signatureRegister.theSignaturesCouldNot')} error={list.error} onRetry={() => list.refetch()} />}
      {d && (d.rows.length === 0 ? <EmptyState title={t('signatureRegister.noSignature')} message={t('engMessage.signaturesAppearHereWhenDocumentsAre')} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('signatureRegister.signatures')}>
          <table className="grid" data-testid="signature-register-table">
            <thead><tr><th>{t('signatureRegister.document')}</th><th>{t('signatureRegister.signer')}</th><th>{t('signatureRegister.method')}</th><th>{t('signatureRegister.signed')}</th><th>{t('signatureRegister.status')}</th><th>{t('signatureRegister.checked')}</th>{d.canRevoke && <th><span className="sr-only">{t('signatureRegister.action')}</span></th>}</tr></thead>
            <tbody>{d.rows.map((r) => (
              <tr key={r.id} data-testid={`sig-${r.id}`}>
                <th scope="row" data-label={t('signatureRegister.document')}><Link to={generatedLink(r.documentId)}>{r.docNo}</Link> <span className="muted small">{t('signatureRegister.version', { version: r.version ?? '' })}</span><br /><span className="muted small">{r.typeLabel}{r.documentStatus === 'CANCELLED' ? t('signatureRegister.cancelled') : r.current ? '' : t('signatureRegister.superseded')}</span></th>
                <td data-label={t('signatureRegister.signer')}><Truncate text={r.name} /></td><td data-label={t('signatureRegister.method')}>{r.methodLabel}</td><td data-label={t('signatureRegister.signed')}>{formatDateTime(r.signedAt)}</td>
                <td data-label={t('signatureRegister.status')}><StatusBadge status={r.status === 'REVOKED' ? 'rejected' : 'approved'} label={r.status === 'REVOKED' ? t('signatureRegister.revoked') : t('signatureRegister.signed')} /></td><td data-label={t('signatureRegister.checked')}>{r.verifications}</td>
                {d.canRevoke && <td data-label={t('signatureRegister.action')}>{r.status === 'SIGNED' && <button type="button" className="btn btn-small" onClick={() => { setRevoking(r.id); setReason(''); setError(null); }}><Truncate text={t('signatureRegister.revoke')} /></button>}</td>}
              </tr>))}</tbody>
          </table>
        </div>))}
      {revoking && (
        <form className="card form-grid" onSubmit={doRevoke} aria-label={t('signatureRegister.revokeASignature')} data-testid="revoke-form">
          <h2>{t('signatureRegister.revokeSignature', { revoking: revoking ?? '' })}</h2>
          <Field label={t('signatureRegister.reasonAtLeast5')} name="reason" error={error}><input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} data-testid="revoke-reason" /></Field>
          {error?.form && <p role="alert" className="error">{error.form}</p>}
          <ActionBar><button type="submit" className="btn btn-primary" disabled={revoke.isPending || reason.trim().length < 5} data-testid="revoke-go"><Truncate text={t('signatureRegister.revoke')} /></button><button type="button" className="btn" onClick={() => setRevoking(null)}><Truncate text={t('signatureRegister.cancel')} /></button></ActionBar>
        </form>)}
      {d && <div className="pager"><span>{d.total}{' '}{t('signatureRegister.signatureSPageOf', { page: page ?? '' })}{' '}{pages}</span>
        <select aria-label={t('signatureRegister.rowsOnAPage')} value={limit} onChange={(e) => update({ limit: e.target.value, page: 1 })}>{PAGES.map((n) => <option key={n} value={n}>{t('signatureRegister.aPage', { n: n ?? '' })}</option>)}</select>
        <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}><Truncate text={t('signatureRegister.previous')} /></button><button type="button" className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}><Truncate text={t('signatureRegister.next')} /></button></div>}
      <Profile />
      <Settings />
    </section>
  );
}
