import { useState } from 'react';
import { CollabTabs } from '../../platform/collab/CollabTabs.jsx';
import { useFlagOn } from '../../platform/shell/api.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { useAmendSampleDoc, useCreateSampleDoc, useSampleDoc, useSampleDocs, useSubmitSampleDoc, useUpdateSampleDoc } from '../../platform/workflow/api.js';
import ControlCycle from '../../platform/protocol/ControlCycle.jsx';
import RaiseExceptionDialog from '../../platform/protocol/RaiseExceptionDialog.jsx';
import { exceptionFromError } from '../../platform/protocol/api.js';
import { useLiveRefresh } from '../../platform/realtime/socket.js';
import { Field, Link, can, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { INST_STATUS, useSearch } from './common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Sample Documents (part 04.01): the reference document type of the workflow engine. A small request for money: drafted, submitted into approval, locked when
// approved, amended by a linked new document. It shows how a module uses the engine; its status is set only by the engine's callbacks.
const STATUS = { DRAFT: ['draft', 'Draft'], IN_APPROVAL: ['submitted', 'In approval'], APPROVED: ['approved', 'Approved'], REJECTED: ['rejected', 'Rejected'], RETURNED: ['returned', 'Returned'], CANCELLED: ['cancelled', 'Cancelled'] };
const PAGE = 25;

function DocForm({ doc, onSaved, onCancel }) {
  const t = useT('eng');
  const create = useCreateSampleDoc();
  const update = useUpdateSampleDoc();
  const [error, setError] = useState(null);
  const submit = (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body = { title: String(f.get('title')), amount: String(f.get('amount')) };
    const m = doc ? update : create;
    m.mutate(doc ? { id: doc.id, ...body, version: doc.version } : body, { onSuccess: (d) => onSaved(d), onError: (er) => setError(errorInfo(er)) });
  };
  return (
    <form className="form-grid" onSubmit={submit} aria-label={doc ? t('sampleDocs.changeTheSampleDocument') : t('sampleDocs.newSampleDocument')}>
      <Field label={t('sampleDocs.title')} name="title" error={error}><input name="title" required minLength={3} maxLength={120} defaultValue={doc?.title ?? ''} /></Field>
      <Field label={t('sampleDocs.amount2')} name="amount" error={error} hint="For example 250000.00. From ₹10,00,000 the chief financial officer also approves."><input name="amount" required inputMode="decimal" pattern="\d{1,12}(\.\d{1,2})?" defaultValue={doc?.amount ?? ''} /></Field>
      {error && <p role="alert" className="error">{error.form}{error.correlationId && <> (<code>{error.correlationId}</code>)</>}</p>}
      <div className="actions"><button type="submit" className="btn btn-primary" disabled={create.isPending || update.isPending}>{doc ? t('sampleDocs.saveChanges') : t('sampleDocs.saveAsDraft')}</button><button type="button" className="btn" onClick={onCancel}>{t('sampleDocs.cancel')}</button></div>
    </form>
  );
}

function Detail({ id, session, onClose, setNotice }) {
  const t = useT('eng');
  const query = useSampleDoc(id);
  const submit = useSubmitSampleDoc();
  const amend = useAmendSampleDoc();
  const [editing, setEditing] = useState(false);
  const [comment, setComment] = useState('');
  const [error, setError] = useState(null);
  const [blocked, setBlocked] = useState(null);
  const [dialog, setDialog] = useState(false);
  const collab = useFlagOn('ff.eng.p0414');
  const d = query.data;
  if (query.isPending) return <Skeleton label={t('sampleDocs.loadingTheDocument')} rows={3} />;
  if (query.isError) return <ErrorState title={t('sampleDocs.theDocumentCouldNot')} error={query.error} onRetry={() => query.refetch()} />;
  const mine = d.requestedBy === session?.user;
  const w = d.workflow;
  return (
    <article className="card" aria-label={`Sample document ${d.docNo}`} data-testid="sd-detail">
      <h2>{d.docNo}: {d.title}</h2>
      <p><StatusBadge status={STATUS[d.status][0]} label={STATUS[d.status][1]} />{d.locked && <>{' '}{t('sampleDocs.locked')}</>}</p>
      <ul className="srch-meta"><li>{t('sampleDocs.amount')}{' '}<strong data-testid="sd-amount">{d.amountText}</strong></li><li>{t('sampleDocs.raisedBy')}{' '}<strong>{d.requestedBy}</strong></li>{d.amendsId && <li>{t('sampleDocs.amendsDocument', { amendsId: d.amendsId ?? '' })}</li>}</ul>
      {editing ? <DocForm doc={d} onSaved={() => { setEditing(false); setNotice('Saved.'); }} onCancel={() => setEditing(false)} /> : (
        <div className="actions">
          {mine && ['DRAFT', 'RETURNED'].includes(d.status) && <button type="button" className="btn" onClick={() => setEditing(true)}>{t('sampleDocs.edit')}</button>}
          {mine && ['DRAFT', 'RETURNED', 'REJECTED', 'CANCELLED'].includes(d.status) && (
            <>
              <label className="field"><span>{t('sampleDocs.commentForTheApprovers')}</span><input value={comment} maxLength={1000} onChange={(e) => setComment(e.target.value)} /></label>
              <button type="button" className="btn btn-primary" disabled={submit.isPending} onClick={() => submit.mutate({ id: d.id, comment: comment || undefined }, { onSuccess: (r) => { setNotice(r.controlWarnings?.length ? `Submitted into approval. Warning: ${r.controlWarnings.map((w) => w.message).join('; ')}.` : `Submitted into approval.`); setError(null); setComment(''); if (r.workflow) navigateTo(`/workflow/instance?id=${r.workflow.id}`, { force: true }); }, onError: (e) => { const x = exceptionFromError(e); if (x) { setBlocked(x); setDialog(true); } setError(errorInfo(e)); } })}>{d.status === 'RETURNED' ? t('sampleDocs.resubmitForApproval') : t('sampleDocs.submitForApproval')}</button>
            </>
          )}
          {mine && d.status === 'APPROVED' && <button type="button" className="btn" disabled={amend.isPending} onClick={() => amend.mutate(d.id, { onSuccess: (n) => { setNotice(`Amendment ${n.docNo} made. Change it and submit it for approval.`); navigateTo(`/engine/sample-docs?open=${n.id}`, { force: true }); }, onError: (e) => setError(errorInfo(e)) })}>{t('sampleDocs.amendMakeALinked')}</button>}
          <button type="button" className="btn" onClick={onClose}>{t('sampleDocs.close')}</button>
        </div>
      )}
      {error && <p role="alert" className="error">{error.form}{error.correlationId && <> (<code>{error.correlationId}</code>)</>}</p>}
      {blocked && <p role="alert" className="notice" data-testid="sd-blocked">{t('sampleDocs.aControlStoppedThis')}{' '}<button type="button" className="btn btn-small" onClick={() => setDialog(true)} data-testid="sd-raise">{t('sampleDocs.raiseAnException')}</button></p>}
      <ControlCycle entity="sample_doc" id={d.id} />
      <RaiseExceptionDialog blocked={dialog ? blocked : null} entityRef={d.docNo} canEmergency={can(session, 'eng.pcs.emergency')} onClose={() => setDialog(false)}
        onDone={(x) => { setBlocked(null); setDialog(false); setNotice(`${x.no} sent for approval. Submit the document again once it is approved.`); }} />
      <h3>{t('sampleDocs.approvals')}</h3>
      {w ? (
        <p data-testid="sd-approval">{t('sampleDocs.theApprovalIs')}{' '}<strong>{INST_STATUS[w.status][1].toLowerCase()}</strong>{w.status === 'RUNNING' ? `, at step ${w.steps.find((s) => s.code === w.currentStep)?.name ?? w.currentStep}` : w.completedAt ? ` (${formatDateTime(w.completedAt)})` : ''}. <Link to={`/workflow/instance?id=${w.id}`}>{t('sampleDocs.openTheApproval')}</Link></p>
      ) : <p className="muted">{t('sampleDocs.thisDocumentHasNot')}</p>}
      {collab && <CollabTabs entity="sample_doc" id={d.id} />}
    </article>
  );
}

export default function SampleDocsPage({ session }) {
  const t = useT('eng');
  usePageTitle(t('sampleDocs.sampleDocuments'));
  const open = Number(useSearch().get('open')) || null;
  const [filters, setFilters] = useState({ status: '', q: '' });
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState('');
  const list = useSampleDocs({ ...filters, limit: PAGE, offset: (page - 1) * PAGE });
  const data = list.data;
  // the rows on screen follow their records: a change of one of them refreshes the list and the open document
  useLiveRefresh((data?.rows ?? []).map((r) => `record:sample_doc:${r.id}`), [['eng', 'sample-docs'], ['eng', 'sample-doc'], ['workflow']]);
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE)) : 1;
  if (list.error?.status === 403) return <NoPermission what="the sample documents" permission="eng.sample.use" />;
  return (
    <section aria-labelledby="sd-title" data-testid="sample-docs">
      <PageHeader id="sd-title" title={t('sampleDocs.sampleDocuments')} subtitle={t('sampleDocs.theReferenceDocumentType')} />
      {notice && <p role="status" className="notice" data-testid="sd-notice">{notice}</p>}
      {open && <Detail key={open} id={open} session={session} setNotice={setNotice} onClose={() => navigateTo('/engine/sample-docs', { force: true })} />}
      <div className="srch-tools">{!creating && <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>{t('sampleDocs.newSampleDocument')}</button>}</div>
      {creating && <DocForm onCancel={() => setCreating(false)} onSaved={(d) => { setCreating(false); setNotice(`${d.docNo} saved as a draft.`); navigateTo(`/engine/sample-docs?open=${d.id}`, { force: true }); }} />}
      <form className="srch-form" role="search" aria-label={t('sampleDocs.filterTheDocuments')} onSubmit={(e) => e.preventDefault()}>
        <label className="field"><span>{t('sampleDocs.status')}</span><select value={filters.status} onChange={(e) => { setFilters({ ...filters, status: e.target.value }); setPage(1); }}><option value="">{t('sampleDocs.anyStatus')}</option>{Object.entries(STATUS).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field"><span>{t('sampleDocs.numberOrTitle')}</span><input type="search" value={filters.q} onChange={(e) => { setFilters({ ...filters, q: e.target.value }); setPage(1); }} /></label>
      </form>
      {list.isPending && <Skeleton label={t('sampleDocs.loadingTheDocuments')} rows={3} />}
      {list.isError && list.error?.status !== 403 && <ErrorState title={t('sampleDocs.theDocumentsCouldNot')} error={list.error} onRetry={() => list.refetch()} />}
      {data && (data.rows.length === 0 ? <EmptyState title={t('sampleDocs.noSampleDocument')} message="Make one, submit it, and follow it through its approval." action={{ label: 'New sample document', onClick: () => setCreating(true) }} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('sampleDocs.sampleDocuments2')}>
          <table className="grid">
            <thead><tr><th>{t('sampleDocs.number')}</th><th>{t('sampleDocs.title')}</th><th className="num">{t('sampleDocs.amount2')}</th><th>{t('sampleDocs.status')}</th><th>{t('sampleDocs.raisedBy')}</th></tr></thead>
            <tbody>{data.rows.map((r) => (
              <tr key={r.id} data-testid={`sd-row-${r.id}`}>
                <th scope="row" data-label="Number"><Link to={`/engine/sample-docs?open=${r.id}`}>{r.docNo}</Link></th><td data-label="Title">{r.title}</td><td className="num" data-label="Amount (₹)">{r.amountText}</td>
                <td data-label="Status"><StatusBadge status={STATUS[r.status][0]} label={STATUS[r.status][1]} /></td><td data-label="Raised by">{r.requestedBy}</td>
              </tr>))}</tbody>
          </table>
        </div>
      ))}
      <div className="pager"><span>{data?.total ?? 0}{' '}{t('sampleDocs.documentSPageOf', { page: page ?? '' })}{' '}{pages}</span>
        <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('sampleDocs.previous')}</button><button type="button" className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}>{t('sampleDocs.next')}</button></div>
    </section>
  );
}
