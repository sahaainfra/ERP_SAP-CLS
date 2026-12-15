import { useEngLabels } from './useEngLabels.js';
import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import PlainTable from '../../platform/list/TableTools.jsx';
import './GeneratedDocuments.css';
import { useMemo, useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate, formatDateTime } from '../../platform/format.js';
import { authHeaders, generatedUrl, openGenerated, useBulkJob, useDeliver, useGenerate, useGenerateBulk, useGenerated, useGeneratedDoc, useTplRecords } from '../../platform/templates/api.js';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from './common.js';
import SignaturePanel from './SignaturePanel.jsx';
import { CHANNEL, DELIVERY_STATUS, PURPOSE, generatedLink, showBlob } from './templates-common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Generated Documents Log (part 04.11, section 7.3): every official document made from approved data, with its version, its verification code, who made it and where it was sent. A filter panel, the count by
// document type, the table (drill down to the document, its earlier versions and its deliveries), generating a document or many as a background job, delivery, and the export of what is listed.
const EMPTY = { docType: '', purpose: '', current: '', from: '', to: '', q: '', sort: 'newest' };
const PAGES = [25, 50, 100];


function Detail({ id, onClose }) {
  const t = useT('eng');
  const channelLabels = useEngLabels(CHANNEL);
  const deliveryStatusLabels = useEngLabels(DELIVERY_STATUS);
  const purposeLabels = useEngLabels(PURPOSE);
  const deliveryColumns = useMemo(() => [
    { key: 'createdAt', label: t('generatedDocuments.when'), type: 'date' },
    { key: 'channel', label: t('generatedDocuments.how'), value: r => channelLabels[r.channel] },
    { key: 'recipient', label: t('generatedDocuments.to') },
    { key: 'status', label: t('generatedDocuments.status'), type: 'status', order: Object.keys(deliveryStatusLabels), labels: Object.fromEntries(Object.entries(deliveryStatusLabels).map(([k, v]) => [k, v[1]])) },
  ], [t, channelLabels, deliveryStatusLabels]);
  const q = useGeneratedDoc(id);
  const deliver = useDeliver();
  const generate = useGenerate();
  const [opening, setOpening] = useState(false);
  const [form, setForm] = useState({ channel: 'EMAIL', recipients: '', message: '' });
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  if (q.isPending) return <Skeleton label={t('generatedDocuments.loadingTheDocument')} rows={3} />;
  if (q.isError) return <ErrorState title={t('generatedDocuments.theDocumentCouldNot')} error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data;
  const open = async (download) => {
    setOpening(true);
    setError(null);
    try {
      const out = await openGenerated(d.id, download);
      showBlob(out.blob, out.name, download);
      q.refetch();
    } catch (err) {
      setError({ form: err.message });
    } finally {
      setOpening(false);
    }
  };
  const send = (e) => {
    e.preventDefault(); setError(null); setNotice('');
    deliver.mutate({ id: d.id, channel: form.channel, recipients: form.recipients.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean), message: form.message || undefined }, { onSuccess: (r) => { setNotice(t('engMessage.deliveries', { value: r.deliveries.length })); setForm({ ...form, recipients: '', message: '' }); }, onError: (er) => setError(errorInfo(er)) });
  };
  const again = () => { setError(null); generate.mutate({ docType: d.docType, entityId: d.entityId, reason, purpose: d.purpose === 'ARCHIVAL' ? 'ARCHIVAL' : undefined }, { onSuccess: (r) => { setReason(''); navigateTo(generatedLink(r.id)); }, onError: (er) => setError(errorInfo(er)) }); };
  return (
    <section className="card" aria-labelledby="gd-title" data-testid="generated-detail">
      <div className="wf-inline"><h2 id="gd-title">{d.docNo} <span className="muted">{t('generatedDocuments.version', { version: d.version ?? '' })}</span></h2><button type="button" className="btn btn-small" onClick={onClose}><Truncate text={t('generatedDocuments.close')} /></button></div>
      <p>{d.typeLabel}. {d.current ? <StatusBadge status="approved" label={t('generatedDocuments.current')} /> : <StatusBadge status="cancelled" label={t('generatedDocuments.replacedByANewer')} />}{' '}{t('generatedDocuments.generatedByFromVersion', { generatedAt: formatDateTime(d.generatedAt), generatedBy: d.generatedBy ?? '', templateCode: d.templateCode ?? '', templateVersion: d.templateVersion ?? '' })}. {d.pages}{' '}{t('generatedDocuments.pageSPurpose')}{' '}{purposeLabels[d.purpose]}.</p>
      <p className="small">{t('generatedDocuments.verificationCode')}{' '}<strong data-testid="verify-code">{d.verifyCode}</strong>{t('generatedDocuments.fingerprint')}{' '}<code>{d.hash.slice(0, 16)}</code>.{d.reason ? t('engDetail.reasonText', { a: d.reason }) : ''}</p>
      {notice && <p role="status" className="notice" data-testid="gd-notice">{notice}</p>}
      {error?.form && <p role="alert" className="error" data-testid="gd-error">{error.form}{error.correlationId ? ` (reference ${error.correlationId})` : ''}</p>}
      {opening && <p role="status">{t('generatedDocuments.loadingTheDocument')}</p>}
      {generate.isPending && <p role="status">{t('generatedDocuments.generating')}</p>}
      <div className="actions"><button type="button" className="btn btn-primary" disabled={opening} onClick={() => open(false)} data-testid="open-pdf"><Truncate text={t('generatedDocuments.openThePdf')} /></button><button type="button" className="btn" disabled={opening} onClick={() => open(true)}><Truncate text={t('generatedDocuments.download')} /></button></div>
      <SignaturePanel docId={d.id} />
      <h3><Truncate text={t('generatedDocuments.versions')} lines={2} /></h3>
      <ul>{d.versions.map((v) => <li key={v.id}>{v.id === d.id ? <strong>{t('generatedDocuments.version2', { version: v.version ?? '' })}</strong> : <Link to={generatedLink(v.id)}><Truncate text={t('generatedDocuments.version2', { version: v.version ?? '' })} /></Link>} {v.current ? t('generatedDocuments.current2') + " " : ''}{t('generatedDocuments.by', { generatedAt: formatDateTime(v.generatedAt), generatedBy: v.generatedBy ?? '' })}{v.reason ? `: ${v.reason}` : ''}</li>)}</ul>
      {d.canDeliver && d.current && (
        <form className="form-grid" onSubmit={send} aria-label={t('generatedDocuments.sendTheDocument')}>
          <h3><Truncate text={t('generatedDocuments.sendIt')} lines={2} /></h3>
          <Field label={t('generatedDocuments.how')} name="channel" error={error}><select disabled={deliver.isPending} value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })}>{['EMAIL', 'WHATSAPP', 'MESSAGE', 'PORTAL'].map((c) => <option key={c} value={c}>{channelLabels[c]}</option>)}</select></Field>
          <Field label={form.channel === 'EMAIL' ? t('generatedDocuments.toEMailAddresses') : form.channel === 'WHATSAPP' ? t('generatedDocuments.toMobileNumbersWith') : t('generatedDocuments.toAConversationOr')} name="recipients" error={error}><textarea disabled={deliver.isPending} rows="2" required value={form.recipients} onChange={(e) => setForm({ ...form, recipients: e.target.value })} data-testid="deliver-to" /></Field>
          <Field label={t('generatedDocuments.message')} name="message" error={error}><input disabled={deliver.isPending} value={form.message} maxLength={1000} onChange={(e) => setForm({ ...form, message: e.target.value })} /></Field>
          <ActionBar><button type="submit" className="btn" disabled={deliver.isPending || !form.recipients.trim()} data-testid="deliver-send"><Truncate text={deliver.isPending ? t('syncStatus.sending') : t('generatedDocuments.send')} /></button></ActionBar>
        </form>)}
      {d.canDeliver && d.current && (
        <form className="form-grid" onSubmit={(e) => { e.preventDefault(); again(); }} aria-label={t('generatedDocuments.generateANewVersion')}>
          <h3><Truncate text={t('generatedDocuments.generateANewVersion')} lines={2} /></h3>
          <p className="muted small">{t('generatedDocuments.theEarlierVersionIs')}</p>
          <Field label={t('generatedDocuments.reasonAtLeast5')} name="reason" error={error}><input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} data-testid="regen-reason" /></Field>
          <ActionBar><button type="submit" className="btn" disabled={generate.isPending || reason.trim().length < 5}><Truncate text={t('generatedDocuments.generateANewVersion')} /></button></ActionBar>
        </form>)}
      <h3><Truncate text={t('generatedDocuments.whereItWasSent')} lines={2} /></h3>
      {d.deliveries.length === 0 ? <EmptyState compact title={t('generatedDocuments.nothingYet')} /> : (
        <PlainTable title={t('generatedDocuments.deliveries')} rows={d.deliveries} columns={deliveryColumns} testId="delivery-table">
          {(x) => <tr key={x.id}><td data-label={t('generatedDocuments.when')}>{formatDateTime(x.createdAt)}</td><td data-label={t('generatedDocuments.how')}>{channelLabels[x.channel]}</td><td data-label={t('generatedDocuments.to')}>{x.recipient}</td><td data-label={t('generatedDocuments.status')}><StatusBadge status={deliveryStatusLabels[x.status][0]} label={deliveryStatusLabels[x.status][1]} />{x.error ? <span className="muted small"> {x.error}</span> : ''}</td></tr>}
        </PlainTable>)}
    </section>
  );
}

function GeneratePanel({ docTypes }) {
  const tt = useT('eng');
  const [docType, setDocType] = useState('');
  const [picked, setPicked] = useState([]);
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [bulkId, setBulkId] = useState(null);
  const recs = useTplRecords({ docType, approved: '1', limit: 100 });
  const gen = useGenerate();
  const bulk = useGenerateBulk();
  const job = useBulkJob(bulkId);
  const rows = (recs.isPlaceholderData ? [] : recs.data?.rows ?? []).filter((r) => !r.sample);
  const selected = rows.filter(row => picked.includes(row.id));
  const busy = gen.isPending || bulk.isPending;
  const one = () => { setError(null); gen.mutate({ docType, entityId: selected[0].entityId, reason: reason || undefined }, { onSuccess: (r) => navigateTo(generatedLink(r.id)), onError: (er) => setError(errorInfo(er)) }); };
  const many = () => { setError(null); bulk.mutate({ docType, entityIds: selected.map(row => row.entityId), reason: reason || undefined }, { onSuccess: (r) => setBulkId(r.id), onError: (er) => setError(errorInfo(er)) }); };
  return (
    <section className="card" aria-labelledby="gen-title" data-testid="generate-panel">
      <h2 id="gen-title"><Truncate text={tt('generatedDocuments.generateDocuments')} lines={2} /></h2>
      <p className="muted">{tt('generatedDocuments.anOfficialDocumentIs')}</p>
      <div className="srch-form">
        <label className="field"><span>{tt('generatedDocuments.document')}</span><select disabled={busy} value={docType} onChange={(e) => { setDocType(e.target.value); setPicked([]); }} data-testid="gen-type"><option value="">{tt('generatedDocuments.chooseTheDocument')}</option>{docTypes.map((t) => <option key={t.code} value={t.code}>{t.label}</option>)}</select></label>
        <label className="field"><span>{tt('generatedDocuments.reasonToMakeA')}</span><input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></label>
      </div>
      {docType && (recs.isPending || recs.isPlaceholderData) && <Skeleton label={tt('generatedDocuments.loadingTheRecords')} rows={2} />}
      {docType && recs.isError && <ErrorState title={tt('generatedDocuments.theRecordsCouldNot')} error={recs.error} onRetry={() => recs.refetch()} />}
      {docType && !recs.isPlaceholderData && recs.data && (rows.length === 0 ? <EmptyState compact title={tt('generatedDocuments.noApprovedRecord')} message={tt('engMessage.aModuleHandsItsApprovedData')} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('generatedDocuments.approvedRecords')}>
          <table className="grid"><thead><tr><th><span className="sr-only">{tt('generatedDocuments.choose')}</span></th><th>{tt('generatedDocuments.number')}</th><th>{tt('generatedDocuments.lastChanged')}</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.id}><td data-label={tt('generatedDocuments.choose')}><input type="checkbox" aria-label={tt('engDetail.choose', { a: r.docNo })} disabled={busy} checked={picked.includes(r.id)} onChange={() => setPicked(picked.includes(r.id) ? picked.filter((x) => x !== r.id) : [...picked, r.id])} /></td><th scope="row" data-label={tt('generatedDocuments.number')}>{r.docNo}</th><td data-label={tt('generatedDocuments.lastChanged')}>{formatDate(r.updatedAt)}</td></tr>)}</tbody></table>
        </div>))}
      {error?.form && <p role="alert" className="error" data-testid="gen-error">{error.form}{error.correlationId ? ` (reference ${error.correlationId})` : ''}</p>}
      <div className="actions">
        <button type="button" className="btn btn-primary" disabled={busy || selected.length !== 1 || selected.length !== picked.length} onClick={one} data-testid="gen-one"><Truncate text={tt('generatedDocuments.generateTheChosenDocument')} /></button>
        <button type="button" className="btn" disabled={busy || selected.length < 2 || selected.length !== picked.length} onClick={many} data-testid="gen-many">{tt('generatedDocuments.generate')}{' '}{picked.length > 1 ? picked.length : tt('generatedDocuments.several')}{' '}{tt('generatedDocuments.asABackgroundJob')}</button>
      </div>
      {busy && <p role="status">{tt('generatedDocuments.generating')}</p>}
      {bulkId && job.isError && <ErrorState error={job.error} onRetry={() => job.refetch()} />}
      {bulkId && job.data && (
        <p role="status" data-testid="bulk-status">{job.data.status === 'DONE' || job.data.status === 'FAILED' ? tt('engDetail.finished', { a: job.data.done, b: job.data.failed }) : tt('engDetail.working', { a: job.data.done + job.data.failed, b: job.data.total })} <Link to={`/documents/generated?bulk=${bulkId}`}><Truncate text={tt('generatedDocuments.seeThem')} /></Link></p>)}
    </section>
  );
}

export default function GeneratedDocumentsPage({ session }) {
  return <GeneratedLog key={JSON.stringify([session.companyId, session.user])} />;
}

function GeneratedLog() {
  const tt = useT('eng');
  const purposeLabels = useEngLabels(PURPOSE);
  usePageTitle(tt('generatedDocuments.generatedDocuments'));
  const [filters, setFilters] = useState(EMPTY);
  const [limit, setLimit] = useState(25);
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState('');
  const [exporting, setExporting] = useState(false);
  const search = useSearch();
  const sel = Number(search.get('id')) || null;
  const bulkJob = Number(search.get('bulk')) || '';
  const query = useMemo(() => ({ ...filters, bulkJobId: bulkJob, limit, offset: (page - 1) * limit }), [filters, bulkJob, limit, page]);
  const list = useGenerated(query);
  if (list.error?.status === 403) return <NoPermission what={tt('engWhat.theGeneratedDocuments')} permission="tpl.document.view" />;
  const d = list.data;
  const pages = d ? Math.max(1, Math.ceil(d.total / limit)) : 1;
  const set = (patch) => { setFilters((f) => ({ ...f, ...patch })); setPage(1); };
  const download = async (format) => {
    setExporting(true);
    setNotice('');
    try {
      const res = await fetch(generatedUrl(format, { ...filters, bulkJobId: bulkJob }), { headers: { ...authHeaders(), 'x-correlation-id': globalThis.crypto.randomUUID() } });
      if (!res.ok) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      Object.assign(document.createElement('a'), { href: url, download: `generated-documents.${format}` }).click();
      URL.revokeObjectURL(url);
    } catch {
      setNotice(tt('workflowMonitor.exportFailed'));
    } finally {
      setExporting(false);
    }
  };
  const max = Math.max(1, ...(d?.summary.byType ?? []).map((x) => x.n));
  return (
    <section className="eng-workspace" aria-labelledby="gl-title" data-testid="generated-log">
      <PageHeader id="gl-title" title={tt('generatedDocuments.generatedDocuments')} subtitle={<>{tt('generatedDocuments.everyOfficialDocumentMade')}{bulkJob ? `; this list is the documents of background job ${bulkJob}` : ''}.</>} />
      {exporting && <p role="status">{tt('workflowMonitor.preparing')}</p>}
      {notice && <p role="status" className="notice" data-testid="gl-notice">{notice}</p>}
      <div className="srch-tools">
        <button type="button" className="btn" disabled={exporting || !d || list.isPlaceholderData} onClick={() => download('xlsx')}><Truncate text={tt('generatedDocuments.exportXlsx')} /></button>
        <button type="button" className="btn" disabled={exporting || !d || list.isPlaceholderData} onClick={() => download('csv')}><Truncate text={tt('generatedDocuments.exportCsv')} /></button>
        <button type="button" className="btn" disabled={exporting || !d || list.isPlaceholderData} onClick={() => download('pdf')}><Truncate text={tt('generatedDocuments.exportPdf')} /></button>
        {bulkJob && <button type="button" className="btn" onClick={() => navigateTo('/documents/generated')}><Truncate text={tt('generatedDocuments.showAllDocuments')} /></button>}
      </div>
      <form className="srch-form" role="search" aria-label={tt('generatedDocuments.filters')} onSubmit={(e) => e.preventDefault()}>
        <label className="field"><span>{tt('generatedDocuments.document')}</span><select value={filters.docType} onChange={(e) => set({ docType: e.target.value })}><option value="">{tt('generatedDocuments.anyDocument')}</option>{(d?.docTypes ?? []).map((t) => <option key={t.code} value={t.code}>{t.label}</option>)}</select></label>
        <label className="field"><span>{tt('generatedDocuments.purpose')}</span><select value={filters.purpose} onChange={(e) => set({ purpose: e.target.value })}><option value="">{tt('generatedDocuments.any')}</option>{Object.entries(purposeLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field"><span>{tt('generatedDocuments.versions')}</span><select value={filters.current} onChange={(e) => set({ current: e.target.value })}><option value="">{tt('generatedDocuments.allVersions')}</option><option value="1">{tt('generatedDocuments.currentOnly')}</option></select></label>
        <label className="field"><span>{tt('generatedDocuments.from')}</span><input type="date" value={filters.from} onChange={(e) => set({ from: e.target.value })} /></label>
        <label className="field"><span>{tt('generatedDocuments.to')}</span><input type="date" value={filters.to} onChange={(e) => set({ to: e.target.value })} /></label>
        <label className="field"><span>{tt('generatedDocuments.numberCodeOrPerson')}</span><input type="search" value={filters.q} onChange={(e) => set({ q: e.target.value })} /></label>
        <label className="field"><span>{tt('generatedDocuments.order')}</span><select value={filters.sort} onChange={(e) => set({ sort: e.target.value })}><option value="newest">{tt('generatedDocuments.newestFirst')}</option><option value="oldest">{tt('generatedDocuments.oldestFirst')}</option><option value="number">{tt('generatedDocuments.number')}</option><option value="type">{tt('generatedDocuments.document')}</option></select></label>
        {JSON.stringify(filters) !== JSON.stringify(EMPTY) && <button type="button" className="btn" onClick={() => set(EMPTY)}><Truncate text={tt('generatedDocuments.clearFilters')} /></button>}
      </form>
      {d && d.summary.total > 0 && (
        <section className="card" aria-label={tt('generatedDocuments.countByDocument')} data-testid="gl-summary">
          <p><strong>{d.summary.total}</strong>{' '}{tt('generatedDocuments.documentS')}{' '}<strong>{d.summary.delivered}</strong>{' '}{tt('generatedDocuments.deliveryIesSent')}</p>
          <ul className="tpl-bars">{d.summary.byType.map((x) => <li key={x.docType}><button type="button" className="btn btn-small" onClick={() => set({ docType: x.docType })} title={tt('engDetail.showOnly', { a: x.label })}>{x.label}</button><span className="tpl-bar" style={{ width: `${(x.n / max) * 100}%` }} aria-hidden="true" /> <span>{x.n}</span></li>)}</ul>
        </section>)}
      {d?.canGenerate && <GeneratePanel docTypes={d.docTypes} />}
      {sel && <Detail key={sel} id={sel} onClose={() => navigateTo('/documents/generated')} />}
      {list.isPending && <Skeleton label={tt('generatedDocuments.loadingTheDocuments')} rows={4} />}
      {list.isError && list.error?.status !== 403 && <ErrorState title={tt('generatedDocuments.theDocumentsCouldNot')} error={list.error} onRetry={() => list.refetch()} />}
      {d && (d.rows.length === 0 ? <EmptyState title={tt('generatedDocuments.noGeneratedDocument')} message={tt('engMessage.documentsAppearHereWhenTheyAreAlt')} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('generatedDocuments.generatedDocuments2')}>
          <table className="grid" data-testid="generated-table">
            <thead><tr><th>{tt('generatedDocuments.number')}</th><th>{tt('generatedDocuments.document')}</th><th>{tt('generatedDocuments.version3')}</th><th>{tt('generatedDocuments.purpose')}</th><th>{tt('generatedDocuments.project')}</th><th>{tt('generatedDocuments.generated')}</th><th>{tt('generatedDocuments.sent')}</th></tr></thead>
            <tbody>{d.rows.map((r) => (
              <tr key={r.id} data-testid={`gen-${r.id}`}>
                <th scope="row" data-label={tt('generatedDocuments.number')}><Link to={generatedLink(r.id)}>{r.docNo}</Link></th><td data-label={tt('generatedDocuments.document')}>{r.typeLabel}</td>
                <td data-label={tt('generatedDocuments.version3')}>{r.version} {r.current ? <StatusBadge status="approved" label={tt('generatedDocuments.current')} /> : <StatusBadge status="cancelled" label={tt('generatedDocuments.replaced')} />}</td><td data-label={tt('generatedDocuments.purpose')}>{purposeLabels[r.purpose]}</td><td data-label={tt('generatedDocuments.project')}>{r.projectName ?? ''}</td>
                <td data-label={tt('generatedDocuments.generated')}>{formatDateTime(r.generatedAt)}<br /><span className="muted small">{r.generatedBy}</span></td><td data-label={tt('generatedDocuments.sent')}>{r.deliveries}</td>
              </tr>))}</tbody>
          </table>
        </div>))}
      <div className="pager"><span>{d?.total ?? 0}{' '}{tt('generatedDocuments.documentSPageOf', { page: page ?? '' })}{' '}{pages}</span>
        <select aria-label={tt('generatedDocuments.rowsOnAPage')} value={limit} onChange={(e) => { setLimit(Number(e.target.value)); setPage(1); }}>{PAGES.map((n) => <option key={n} value={n}>{tt('generatedDocuments.aPage', { n: n ?? '' })}</option>)}</select>
        <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}><Truncate text={tt('generatedDocuments.previous')} /></button><button type="button" className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}><Truncate text={tt('generatedDocuments.next')} /></button></div>
    </section>
  );
}
