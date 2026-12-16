import './setup.css';
import Truncate from '../../../platform/design/Truncate.jsx';
import AuditListFilters from './AuditListFilters.jsx';
import { useAuditListLocation, useAuditPageBounds } from './useAuditListLocation.js';
import { useRef, useState } from 'react';
import { useCreateSampleDocument, useSampleDocuments, useSubmitSampleDocument } from '../api/index.js';
import { AttachmentList, FileUploader } from '../components/Attachments.jsx';
import { formatDate } from '../../../platform/format.js';
import { Field, FormDialog, Pager, QueryState, errorInfo, navigateTo, usePageTitle } from './ui.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

/**
 * The reference record page: a numbered sample document with an attachments panel (part 01.05). A real module's record
 * page embeds the same two components with its own entity name; whoever may edit the record may attach files to it.
 */
export default function SampleDocumentsPage() {
  const t = useT('core');
  usePageTitle(t('sampleDocuments.sampleDocuments2'));
  const { page, value, update } = useAuditListLocation();
  const statuses = ['DRAFT', 'SUBMITTED', 'CANCELLED'];
  const status = statuses.includes(value('filter[status]')) ? value('filter[status]') : '';
  const sort = value('sort') === 'id' ? 'id' : '-id';
  const list = useSampleDocuments({ page, status, sort });
  useAuditPageBounds(list, page, update);
  const loading = list.isPlaceholderData || (list.isSuccess && page > list.data.meta.totalPages);
  const result = list.isSuccess && !loading ? list.data : null;
  const changeView = fields => update({ page: 1, entry: '', ...fields });
  const create = useCreateSampleDocument();
  const submit = useSubmitSampleDocument();
  const selectedId = Number(value('entry'));
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  const dialog = useRef(null);
  const rows = result?.data ?? [];
  const selected = rows.find((d) => d.id === selectedId) ?? rows[0] ?? null;
  const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

  const submitNew = async (f) => {
    setError(null);
    try {
      const doc = await create.mutateAsync({ title: String(f.get('title')), docDate: String(f.get('docDate')) });
      dialog.current?.close();
      changeView({ entry: doc.id, sort: '', 'filter[status]': '' });
      setNotice(`Created ${doc.docNo ?? doc.title}.`);
    } catch (err) {
      setError(errorInfo(err));
    }
  };
  const submitDoc = async (d) => {
    setNotice('');
    try {
      await submit.mutateAsync({ id: d.id, version: d.version });
      setNotice(`${d.docNo ?? d.title} submitted. Its files are now locked: they can be replaced by a new version but not removed.`);
    } catch (err) {
      setNotice(err.message);
    }
  };

  return (
    <section data-setup-page="" className="audit-list" aria-labelledby="page-title">
      <nav aria-label={t('sampleDocuments.breadcrumb')} className="breadcrumb">{t('sampleDocuments.administrationReferenceSampleDocuments')}</nav>
      <PageHeader id="page-title" title={t('sampleDocuments.sampleDocuments2')} actions={<><button type="button" className="btn btn-primary" onClick={() => { setError(null); dialog.current?.showModal(); }}><Truncate text={t('sampleDocuments.newSampleDocument')} /></button></>} subtitle={t('sampleDocuments.aSmallNumberedDocument')} />
      <AuditListFilters>
        <div className="toolbar">
          <label className="field field-inline">{t('sampleDocuments.status')}
            <select value={status} onChange={e => changeView({ 'filter[status]': e.target.value })}>
              <option value="">{t('jobs.all')}</option>
              {statuses.map(s => <option key={s}>{s}</option>)}
            </select>
          </label>
          <label className="field field-inline">{t('integrationLog.sortBy')}
            <select value={sort} onChange={e => changeView({ sort: e.target.value })}>
              <option value="-id">{t('integrationLog.newest')}</option>
              <option value="id">{t('integrationLog.oldest')}</option>
            </select>
          </label>
        </div>
      </AuditListFilters>
      <p role="status" className="notice">{notice}</p>
      <QueryState query={loading ? { isPending: true } : list} what={t('ui.sampleDocuments')} permission="core.sample.use" />
      {result && !rows.length && status && <div className="state"><h2>{t('sampleDocuments.noMatches')}</h2><button className="btn" onClick={() => changeView({ 'filter[status]': '' })}><Truncate text={t('about.clearFilters')} /></button></div>}
      {result && !status && rows.length === 0 && <div className="state"><h2>{t('sampleDocuments.noSampleDocumentsYet')}</h2><p>{t('sampleDocuments.createOneToTry')}</p><button type="button" className="btn btn-primary" onClick={() => dialog.current?.showModal()}><Truncate text={t('sampleDocuments.newSampleDocument')} /></button></div>}
      {rows.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <caption className="sr-only">{t('sampleDocuments.sampleDocuments')}</caption>
              <thead><tr><th>{t('sampleDocuments.number')}</th><th>{t('sampleDocuments.title')}</th><th>{t('sampleDocuments.date')}</th><th>{t('sampleDocuments.status')}</th><th><span className="sr-only">{t('sampleDocuments.actions')}</span></th></tr></thead>
              <tbody>
                {rows.map((d) => (
                  <tr key={d.id} className={selected?.id === d.id ? 'row-selected' : ''} data-testid={`doc-${d.id}`}>
                    <td data-label={t('sampleDocuments.number')}><button type="button" className="link" onClick={() => { update({ entry: d.id }, true); }} aria-pressed={d.id === selected?.id} aria-label={`Open ${d.docNo ?? d.title}`}>{d.docNo ?? d.title}</button></td>
                    <td data-label={t('sampleDocuments.title')}><Truncate text={d.title} lines={2} /></td>
                    <td data-label={t('sampleDocuments.date')}>{formatDate(d.docDate)}</td>
                    <td data-label={t('sampleDocuments.status')}><span className={`chip ${d.status === 'DRAFT' ? 'chip-off' : 'chip-on'}`}>{d.status}</span></td>
                    <td data-label={t('sampleDocuments.actions')}>
                      {d.status === 'DRAFT' && <button type="button" className="link" disabled={submit.isPending} onClick={() => submitDoc(d)} aria-label={`Submit ${d.docNo ?? d.title}`}>{submit.isPending && submit.variables?.id === d.id ? t('sampleDocuments.submitting') : t('sampleDocuments.submit')}</button>}
                      {d.status !== 'CANCELLED' && <> <button type="button" className="link" onClick={() => navigateTo(`/admin/sample-requests?new=1&source=core.sample_document&id=${d.id}`)} aria-label={`Start a material request from ${d.docNo ?? d.title}`}><Truncate text={t('sampleDocuments.startAMaterialRequest')} /></button></>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager meta={result.meta} page={page} setPage={next => changeView({ page: next })} noun="documents" />
        </>
      )}

      {selected && (
        <DocumentAttachments key={selected.id} selected={selected} />
      )}

      <FormDialog dialogRef={dialog} title={t('sampleDocuments.newSampleDocument')} reason={false} error={error} busy={create.isPending} submitLabel={t('ui.create')} onSubmit={submitNew}>
        <Field label={t('sampleDocuments.title')} name="title" error={error}><input name="title" required minLength={2} maxLength={120} /></Field>
        <Field label={t('sampleDocuments.documentDate')} name="docDate" error={error} hint={t('ui.mustFallInAnOpenFinancial')}><input name="docDate" type="date" defaultValue={today} required /></Field>
      </FormDialog>
    </section>
  );
}

function DocumentAttachments({ selected }) {
  const t = useT('core');
  const [replacing, setReplacing] = useState(null);
  return (
    <section aria-labelledby="att-title" className="card" data-testid="attachments-panel">
      <h2 id="att-title">{t('sampleDocuments.attachmentsOf', { docNo: selected.docNo ?? selected.title })}</h2>
      <FileUploader key={replacing?.id ?? 'new'} entity="sample_document" entityId={selected.id} supersedes={replacing} onDone={() => setReplacing(null)} />
      {replacing && <p className="small">{t('sampleDocuments.replacing', { name: replacing.name ?? '' })}. <button type="button" className="link" onClick={() => setReplacing(null)}><Truncate text={t('sampleDocuments.cancel')} /></button></p>}
      <AttachmentList entity="sample_document" entityId={selected.id} canEdit onReplace={setReplacing} />
    </section>
  );
}
