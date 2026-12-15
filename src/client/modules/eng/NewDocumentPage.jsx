import { useEngLabels } from './useEngLabels.js';
import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import { useState } from 'react';
import { ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { useCreateDocument, useDocAction, useDocTypes, useDocument } from '../../platform/documents/api.js';
import { AttachmentList, FileUploader } from '../core/components/Attachments.jsx';
import { Field, Link, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSearch } from './common.js';
import { LEVELS, RETENTION, docLink } from './documents-common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Upload / New Revision (part 04.10, section 7.3): a new controlled document, or the file of the open revision of an existing one. The file goes to the file service (it is scanned for
// viruses first); then the revision is sent for approval along the chain of the document type.
function Attach({ id }) {
  const t = useT('eng');
  const q = useDocument(id);
  const act = useDocAction();
  const [error, setError] = useState(null);
  const [replacing, setReplacing] = useState(null);
  if (q.isLoading) return <Skeleton />;
  if (q.isError || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const d = q.data;
  const v = d.versions.find((x) => x.id === d.draftVersionId);
  if (!v || !d.allowed.upload) return (
    <section className="eng-workspace" aria-labelledby="nd-title">
      <PageHeader id="nd-title" title={d.docNo} subtitle={d.title} />
      <p role="status" className="notice">{t(v ? 'newDocument.readOnlyRevision' : 'newDocument.thisDocumentHasNo')}</p>
      {v && <AttachmentList entity="doc_version" entityId={v.id} />}
      <Link to={docLink(id)}><Truncate text={t('newDocument.backToTheDocument')} /></Link>
    </section>
  );
  const send = () => { setError(null); act.mutate({ id, action: 'submit' }, { onSuccess: () => navigateTo(docLink(id)), onError: (er) => setError(errorInfo(er)) }); };
  return (
    <section className="eng-workspace" aria-labelledby="nd-title" data-testid="attach-revision">
      <PageHeader id="nd-title" title={<>{t('newDocument.revisionOf', { revision: v.revision ?? '', docNo: d.docNo ?? '' })}</>} subtitle={<>{d.title}{t('newDocument.attachTheFileOf')}</>} />
      <div aria-busy={act.isPending}>
        <FileUploader key={replacing?.id ?? 'new'} entity="doc_version" entityId={v.id} supersedes={replacing} disabled={act.isPending} onDone={() => { setReplacing(null); q.refetch(); }} />
        {replacing && <button type="button" className="btn" onClick={() => setReplacing(null)}><Truncate text={t('newDocument.cancel')} /></button>}
        <AttachmentList entity="doc_version" entityId={v.id} canEdit={!act.isPending} onReplace={setReplacing} />
      </div>
      {error?.form && <p role="alert" className="error">{error.form}</p>}
      <div className="actions"><button type="button" className="btn btn-primary" disabled={act.isPending || !d.allowed.submit} onClick={send}><Truncate text={t(act.isPending ? 'newDocument.sending' : 'newDocument.sendForApproval')} /></button><Link to={docLink(id)}><Truncate text={t('newDocument.backToTheDocument')} /></Link></div>
    </section>
  );
}

export default function NewDocumentPage() {
  const tt = useT('eng');
  usePageTitle(tt('newDocument.newDocument'));
  const search = useSearch();
  const existing = Number(search.get('document')) || null;
  return existing ? <Attach key={existing} id={existing} /> : <Register />;
}

function Register() {
  const tt = useT('eng');
  const levelsLabels = useEngLabels(LEVELS);
  const retentionLabels = useEngLabels(RETENTION);
  const types = useDocTypes();
  const create = useCreateDocument();
  const [f, setF] = useState({ title: '', docType: '', projectId: '', discipline: '', confidentiality: '', retentionClass: '', validUntil: '', owner: '', tags: '' });
  const [error, setError] = useState(null);
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const type = (types.data?.types ?? []).find((t) => t.code === f.docType);
  const submit = (e) => {
    e.preventDefault();
    setError(null);
    const body = {
      title: f.title, docType: f.docType, ...(f.projectId ? { projectId: Number(f.projectId) } : {}), ...(f.discipline ? { discipline: f.discipline } : {}), ...(f.confidentiality ? { confidentiality: f.confidentiality } : {}),
      ...(f.retentionClass ? { retentionClass: f.retentionClass } : {}), ...(type?.hasValidity && f.validUntil ? { validUntil: f.validUntil } : {}), ...(f.owner ? { owner: f.owner } : {}),
      ...(f.tags.trim() ? { tags: f.tags.split(',').map((x) => x.trim()).filter(Boolean) } : {}),
    };
    create.mutate(body, { onSuccess: (r) => navigateTo(`/documents/new?document=${r.id}`), onError: (er) => setError(errorInfo(er)) });
  };
  return (
    <section className="eng-workspace" aria-labelledby="nd-title" data-testid="new-document">
      <PageHeader id="nd-title" title={tt('newDocument.newDocument')} subtitle={tt('newDocument.giveTheDetailsFirst')} />
      {types.isLoading && <Skeleton label={tt('newDocument.loadingTypes')} rows={7} />}
      {types.isError && <ErrorState error={types.error} onRetry={() => types.refetch()} />}
      {types.isSuccess && !types.data.types.length && <p role="status">{tt('newDocument.noTypes')}</p>}
      {!types.isLoading && <form className="form-grid" aria-busy={create.isPending} onSubmit={submit} aria-label={tt('newDocument.registerADocument')} data-testid="document-form">
        <Field label={tt('newDocument.title')} name="title" error={error}><input value={f.title} maxLength={200} minLength={3} required onChange={(e) => set({ title: e.target.value })} /></Field>
        <Field label={tt('newDocument.documentType')} name="docType" error={error}>
          <select value={f.docType} disabled={!types.isSuccess} required onChange={(e) => set({ docType: e.target.value })}><option value="">{tt('newDocument.chooseAType')}</option>{(types.data?.types ?? []).map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}</select>
        </Field>
        {type && <p className="small muted">{type.requiresReview ? tt('engDetail.reviewed', { a: type.reviewerRole.split('|').join(' or ') }) : ''}{tt('newDocument.approvedBy', { approverRole: type.approverRole ?? '' })}.</p>}
        <LookupField id="nd-project" label={tt('newDocument.project')} lookup="iam/projects" value={f.projectId} onChange={(v) => set({ projectId: v })} />
        <div className="wf-inline">
          <Field label={tt('newDocument.discipline')} name="discipline" error={error}><input value={f.discipline} maxLength={60} onChange={(e) => set({ discipline: e.target.value })} /></Field>
          <Field label={tt('newDocument.owner')} name="owner" error={error}><input value={f.owner} maxLength={60} onChange={(e) => set({ owner: e.target.value })} /></Field>
        </div>
        <div className="wf-inline">
          <label className="field"><span>{tt('newDocument.confidentiality')}</span><select value={f.confidentiality} onChange={(e) => set({ confidentiality: e.target.value })}><option value="">{tt('newDocument.typeDefault')}{type ? ` (${levelsLabels[type.defaultConfidentiality] ?? ''})` : ''}</option>{Object.entries(levelsLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="field"><span>{tt('newDocument.retention')}</span><select value={f.retentionClass} onChange={(e) => set({ retentionClass: e.target.value })}><option value="">{tt('newDocument.typeDefault')}</option>{Object.entries(retentionLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        </div>
        {(type?.hasValidity ?? false) && <Field label={tt('newDocument.validUntil')} name="validUntil" error={error}><input type="date" required value={f.validUntil} onChange={(e) => set({ validUntil: e.target.value })} /></Field>}
        <Field label={tt('newDocument.tagsSeparatedByCommas')} name="tags" error={error}><input value={f.tags} onChange={(e) => set({ tags: e.target.value })} /></Field>
        {error?.form && <p role="alert" className="error">{error.form}</p>}
        <ActionBar><button type="submit" className="btn btn-primary" disabled={create.isPending || f.title.trim().length < 3 || !types.isSuccess || !type || (type.hasValidity && !f.validUntil)}><Truncate text={tt(create.isPending ? 'newDocument.registering' : 'newDocument.registerAndGoOn')} /></button><Link to="/documents"><Truncate text={tt('newDocument.cancel')} /></Link></ActionBar>
      </form>}
    </section>
  );
}
