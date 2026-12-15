import { useEngLabels } from './useEngLabels.js';
import { ActionBar } from '../../platform/forms/layout.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import { useEffect, useRef, useState } from 'react';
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
import { ErrorSummary } from '../../platform/forms/index.js';
import { Field, Link, can, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { INST_STATUS } from './common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './SampleDocsPage.css';

// Sample Documents (part 04.01): the reference document type of the workflow engine. A small request for money: drafted, submitted into approval, locked when
// approved, amended by a linked new document. It shows how a module uses the engine; its status is set only by the engine's callbacks.
const STATUS = { DRAFT: ['draft', 'engChoice.Draft'], IN_APPROVAL: ['submitted', 'engChoice.InApproval'], APPROVED: ['approved', 'approveLink.titleApproved'], REJECTED: ['rejected', 'approveLink.titleRejected'], RETURNED: ['returned', 'accountabilityReport.returned'], CANCELLED: ['cancelled', 'verify.cancelled'] };
const PAGE = 25;
const AMOUNT = /^\d{1,12}(\.\d{1,2})?$/;
const newKey = () => globalThis.crypto.randomUUID();
// the filters, the page and the open document live in the address, so a reload, a shared link or Back opens the same list
const fromUrl = () => {
  const s = new URLSearchParams(window.location.search);
  return { status: Object.hasOwn(STATUS, s.get('status') ?? '') ? s.get('status') : '', q: (s.get('q') ?? '').slice(0, 100), page: Math.max(1, Number.parseInt(s.get('page') ?? '1', 10) || 1), open: Number(s.get('open')) || null };
};
const toUrl = ({ status, q, page, open }) => {
  const s = new URLSearchParams();
  if (status) s.set('status', status);
  if (q) s.set('q', q);
  if (page > 1) s.set('page', String(page));
  if (open) s.set('open', String(open));
  const search = s.toString();
  return `/engine/sample-docs${search ? `?${search}` : ''}`;
};
/** The same rules as the server (title 3 to 120 characters; an amount with up to 12 digits and 2 decimals), checked before anything is sent. */
function check(t, { title, amount }) {
  const fields = {};
  if (title.trim().length < 3) fields.title = t('sampleDocs.titleTooShort');
  if (!AMOUNT.test(amount.trim())) fields.amount = amount.trim() ? t('sampleDocs.amountFormat') : t('sampleDocs.amountRequired');
  return fields;
}

function DocForm({ doc, onSaved, onCancel, onReload }) {
  const t = useT('eng');
  const create = useCreateSampleDoc();
  const update = useUpdateSampleDoc();
  const [error, setError] = useState(null);
  // one key for this attempt: pressing Save again after a lost answer is the same request, so the server answers it once; any change to the values starts a new attempt
  const key = useRef(newKey());
  const prefix = doc ? 'sd-edit' : 'sd-new';
  const busy = create.isPending || update.isPending;
  const submit = (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body = { title: String(f.get('title') ?? '').trim(), amount: String(f.get('amount') ?? '').trim() };
    const fields = check(t, body);
    if (Object.keys(fields).length) { setError({ form: t('sampleDocs.correctTheFields'), fields }); return; }
    setError(null);
    const m = doc ? update : create;
    m.mutate(doc ? { id: doc.id, ...body, version: doc.version, key: key.current } : { ...body, key: key.current }, {
      onSuccess: (d) => { key.current = newKey(); onSaved(d); },
      onError: (er) => setError({ ...errorInfo(er), conflict: er?.status === 409 && er?.code !== 'REQUEST_IN_PROGRESS', offline: !er?.status }),
    });
  };
  const summary = Object.fromEntries(Object.entries(error?.fields ?? {}).map(([k, v]) => [`${prefix}-${k}`, v]));
  const labelOf = (path) => (path.endsWith('title') ? t('sampleDocs.title') : t('sampleDocs.amount2'));
  return (
    <form className="form-grid sd-form" onSubmit={submit} onInput={() => { key.current = newKey(); }} noValidate aria-label={doc ? t('sampleDocs.changeTheSampleDocument') : t('sampleDocs.newSampleDocument')} data-testid={doc ? 'sd-edit-form' : 'sd-new-form'}>
      <ErrorSummary formError={error ? { form: error.offline ? t('sampleDocs.notSentOffline') : error.form, correlationId: error.correlationId } : null} errors={summary} labelOf={labelOf} />
      {(create.isPaused || update.isPaused) && <p role="status" className="notice" data-testid="sd-waiting">{t('sampleDocs.waitingForConnection')}</p>}
      {error?.conflict && <p className="actions"><button type="button" className="btn" onClick={onReload} data-testid="sd-reload"><Truncate text={t('sampleDocs.loadTheLatest')} /></button></p>}
      <Field label={t('sampleDocs.title')} name="title" error={error}><input id={`f-${prefix}-title`} name="title" required minLength={3} maxLength={120} defaultValue={doc?.title ?? ''} data-testid="sd-title" /></Field>
      <Field label={t('sampleDocs.amount2')} name="amount" error={error} hint={t('sampleDocs.amountHint')}><input id={`f-${prefix}-amount`} name="amount" required inputMode="decimal" defaultValue={doc?.amount ?? ''} data-testid="sd-amount-input" /></Field>
      <ActionBar><button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="sd-save"><Truncate text={busy ? t('sampleDocs.saving') : doc ? t('sampleDocs.saveChanges') : t('sampleDocs.saveAsDraft')} /></button><button type="button" className="btn" onClick={onCancel}><Truncate text={t('sampleDocs.cancel')} /></button></ActionBar>
    </form>
  );
}

function Detail({ id, session, onClose, setNotice, openUrl }) {
  const t = useT('eng');
  const statusLabels = useEngLabels(STATUS);
  const instStatusLabels = useEngLabels(INST_STATUS);
  const query = useSampleDoc(id);
  const submit = useSubmitSampleDoc();
  const amend = useAmendSampleDoc();
  const [editing, setEditing] = useState(false);
  const [comment, setComment] = useState('');
  const [error, setError] = useState(null);
  const [blocked, setBlocked] = useState(null);
  const [dialog, setDialog] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const submitKey = useRef(newKey());
  const amendKey = useRef(newKey());
  const collab = useFlagOn('ff.eng.p0414');
  const d = query.data;
  if (query.isPending) return <Skeleton label={t('sampleDocs.loadingTheDocument')} rows={3} />;
  if (query.isError) return <ErrorState title={t('sampleDocs.theDocumentCouldNot')} error={query.error} onRetry={() => query.refetch()} />;
  const mine = d.requestedBy === session?.user;
  const w = d.workflow;
  return (
    <article className="card" aria-label={t('engDetail.sample', { a: d.docNo })} data-testid="sd-detail">
      <h2>{d.docNo}: {d.title}</h2>
      <p><StatusBadge status={statusLabels[d.status][0]} label={statusLabels[d.status][1]} />{d.locked && <>{' '}{t('sampleDocs.locked')}</>}</p>
      <ul className="srch-meta"><li>{t('sampleDocs.amount')}{' '}<strong data-testid="sd-amount">{d.amountText}</strong></li><li>{t('sampleDocs.raisedBy')}{' '}<strong>{d.requestedBy}</strong></li>{d.amendsId && <li>{t('sampleDocs.amendsDocument', { amendsId: d.amendsId ?? '' })}</li>}</ul>
      {editing ? <DocForm key={formKey} doc={d} onSaved={() => { setEditing(false); setNotice(t('sampleDocs.saved', { docNo: d.docNo })); }} onCancel={() => setEditing(false)} onReload={async () => { await query.refetch(); setFormKey((k) => k + 1); }} /> : (
        <div className="actions">
          {mine && ['DRAFT', 'RETURNED'].includes(d.status) && <button type="button" className="btn" onClick={() => setEditing(true)}><Truncate text={t('sampleDocs.edit')} /></button>}
          {mine && ['DRAFT', 'RETURNED', 'REJECTED', 'CANCELLED'].includes(d.status) && (
            <>
              <label className="field"><span>{t('sampleDocs.commentForTheApprovers')}</span><input value={comment} maxLength={1000} onChange={(e) => { setComment(e.target.value); submitKey.current = newKey(); }} data-testid="sd-comment" /></label>
              <button type="button" className="btn btn-primary" disabled={submit.isPending} aria-busy={submit.isPending} data-testid="sd-submit" onClick={() => submit.mutate({ id: d.id, comment: comment || undefined, key: submitKey.current }, { onSuccess: (r) => { submitKey.current = newKey(); setNotice(r.controlWarnings?.length ? t('sampleDocs.submittedWithWarning', { docNo: d.docNo, warnings: r.controlWarnings.map((w) => w.message).join('; ') }) : t('sampleDocs.submitted', { docNo: d.docNo })); setError(null); setComment(''); if (r.workflow) navigateTo(`/workflow/instance?id=${r.workflow.id}`, { force: true }); }, onError: (e) => { const x = exceptionFromError(e); if (x) { setBlocked(x); setDialog(true); } setError(errorInfo(e)); query.refetch().then((r) => { if (r.data && r.data.status === 'IN_APPROVAL') { setError(null); submitKey.current = newKey(); setNotice(t('sampleDocs.alreadySubmitted', { docNo: r.data.docNo })); } }); } })}><Truncate text={d.status === 'RETURNED' ? t('sampleDocs.resubmitForApproval') : t('sampleDocs.submitForApproval')} /></button>
            </>
          )}
          {mine && d.status === 'APPROVED' && <button type="button" className="btn" disabled={amend.isPending} aria-busy={amend.isPending} data-testid="sd-amend" onClick={() => amend.mutate({ id: d.id, key: amendKey.current }, { onSuccess: (n) => { amendKey.current = newKey(); setNotice(t('sampleDocs.amendmentMade', { docNo: n.docNo })); navigateTo(openUrl(n.id), { force: true }); }, onError: (e) => { setError(errorInfo(e)); query.refetch(); } })}><Truncate text={t('sampleDocs.amendMakeALinked')} /></button>}
          <button type="button" className="btn" onClick={onClose}><Truncate text={t('sampleDocs.close')} /></button>
        </div>
      )}
      {(submit.isPaused || amend.isPaused) && <p role="status" className="notice" data-testid="sd-waiting">{t('sampleDocs.waitingForConnection')}</p>}
      {error && <p role="alert" className="error" data-testid="sd-error">{error.form}{error.correlationId && <> (<code>{error.correlationId}</code>)</>}</p>}
      {blocked && <p role="alert" className="notice" data-testid="sd-blocked">{t('sampleDocs.aControlStoppedThis')}{' '}<button type="button" className="btn btn-small" onClick={() => setDialog(true)} data-testid="sd-raise"><Truncate text={t('sampleDocs.raiseAnException')} /></button></p>}
      <ControlCycle entity="sample_doc" id={d.id} />
      <RaiseExceptionDialog blocked={dialog ? blocked : null} entityRef={d.docNo} canEmergency={can(session, 'eng.pcs.emergency')} onClose={() => setDialog(false)}
        onDone={(x) => { setBlocked(null); setDialog(false); setNotice(t('sampleDocs.exceptionSent', { no: x.no })); }} />
      <h3><Truncate text={t('sampleDocs.approvals')} lines={2} /></h3>
      {w ? (
        <p data-testid="sd-approval">{t('sampleDocs.theApprovalIs')}{' '}<strong>{instStatusLabels[w.status][1].toLowerCase()}</strong>{w.status === 'RUNNING' ? t('engDetail.atStep', { a: w.steps.find((s) => s.code === w.currentStep)?.name ?? w.currentStep }) : w.completedAt ? ` (${formatDateTime(w.completedAt)})` : ''}. <Link to={`/workflow/instance?id=${w.id}`}><Truncate text={t('sampleDocs.openTheApproval')} /></Link></p>
      ) : <p className="muted">{t('sampleDocs.thisDocumentHasNot')}</p>}
      {collab && <CollabTabs entity="sample_doc" id={d.id} />}
    </article>
  );
}

export default function SampleDocsPage({ session }) {
  const t = useT('eng');
  const statusLabels = useEngLabels(STATUS);
  usePageTitle(t('sampleDocs.sampleDocuments'));
  const [state, setState] = useState(fromUrl);
  const [typed, setTyped] = useState(state.q);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState('');
  const noticeRef = useRef(null);
  const { status, q, page, open } = state;
  // the address follows the list; Back, Forward and a link to another document bring the list back
  useEffect(() => { const url = toUrl(state); if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, '', url); }, [state]);
  useEffect(() => { const back = () => { const u = fromUrl(); setState(u); setTyped(u.q); }; window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  // one request when the person stops typing, not one for each letter
  useEffect(() => { if (typed === q) return undefined; const id = setTimeout(() => setState((s) => ({ ...s, q: typed.trim(), page: 1 })), 300); return () => clearTimeout(id); }, [typed, q]);
  useEffect(() => { if (notice) noticeRef.current?.focus(); }, [notice]);
  const list = useSampleDocs({ status, q, limit: PAGE, offset: (page - 1) * PAGE });
  const data = list.data;
  // the rows on screen follow their records: a change of one of them refreshes the list and the open document
  useLiveRefresh((data?.rows ?? []).map((r) => `record:sample_doc:${r.id}`), [['eng', 'sample-docs'], ['eng', 'sample-doc'], ['workflow']]);
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE)) : 1;
  useEffect(() => { if (data && page > pages) setState((s) => ({ ...s, page: pages })); }, [data, page, pages]);
  if (list.error?.status === 403) return <NoPermission what={t('engWhat.theSampleDocuments')} permission="eng.sample.use" />;
  const openUrl = (id) => toUrl({ status, q, page, open: id });
  const filtered = Boolean(status || q);
  const clear = () => { setTyped(''); setState((s) => ({ ...s, status: '', q: '', page: 1 })); };
  return (
    <section aria-labelledby="sd-title" className="sample-docs eng-workspace" data-testid="sample-docs">
      <PageHeader id="sd-title" title={t('sampleDocs.sampleDocuments')} subtitle={t('sampleDocs.theReferenceDocumentType')} />
      {notice && <p role="status" className="notice" tabIndex={-1} ref={noticeRef} data-testid="sd-notice">{notice}</p>}
      {open && <Detail key={open} id={open} session={session} setNotice={setNotice} openUrl={openUrl} onClose={() => navigateTo(openUrl(null), { force: true })} />}
      <div className="srch-tools">{!creating && <button type="button" className="btn btn-primary" onClick={() => setCreating(true)} data-testid="sd-new"><Truncate text={t('sampleDocs.newSampleDocument')} /></button>}</div>
      {creating && <DocForm onCancel={() => setCreating(false)} onSaved={(d) => { setCreating(false); setNotice(t('sampleDocs.savedAsDraft', { docNo: d.docNo })); navigateTo(openUrl(d.id), { force: true }); }} />}
      <form className="srch-form" role="search" aria-label={t('sampleDocs.filterTheDocuments')} onSubmit={(e) => e.preventDefault()}>
        <label className="field"><span>{t('sampleDocs.status')}</span><select value={status} onChange={(e) => setState((s) => ({ ...s, status: e.target.value, page: 1 }))} data-testid="sd-status"><option value="">{t('sampleDocs.anyStatus')}</option>{Object.entries(statusLabels).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field"><span>{t('sampleDocs.numberOrTitle')}</span><input type="search" value={typed} maxLength={100} onChange={(e) => setTyped(e.target.value)} data-testid="sd-q" /></label>
        {filtered && <button type="button" className="btn" onClick={clear} data-testid="sd-clear"><Truncate text={t('sampleDocs.clearFilters')} /></button>}
      </form>
      {list.isPending && <Skeleton label={t('sampleDocs.loadingTheDocuments')} rows={3} />}
      {list.isError && list.error?.status !== 403 && <ErrorState title={t('sampleDocs.theDocumentsCouldNot')} error={list.error} onRetry={() => list.refetch()} />}
      {data && (data.rows.length === 0 ? (filtered
        ? <EmptyState title={t('sampleDocs.noMatch')} message={t('sampleDocs.noMatchMessage')} action={{ label: t('sampleDocs.clearFilters'), onClick: clear }} />
        : <EmptyState title={t('sampleDocs.noSampleDocument')} message={t('sampleDocs.makeOneMessage')} action={{ label: t('sampleDocs.newSampleDocument'), onClick: () => setCreating(true) }} />) : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('sampleDocs.sampleDocuments2')}>
          <table className="grid">
            <thead><tr><th>{t('sampleDocs.number')}</th><th>{t('sampleDocs.title')}</th><th className="num">{t('sampleDocs.amount2')}</th><th>{t('sampleDocs.status')}</th><th>{t('sampleDocs.raisedBy')}</th></tr></thead>
            <tbody>{data.rows.map((r) => (
              <tr key={r.id} data-testid={`sd-row-${r.id}`}>
                <th scope="row" data-label={t('sampleDocs.number')}><Link to={openUrl(r.id)}>{r.docNo}</Link></th><td data-label={t('sampleDocs.title')}><Truncate text={r.title} /></td><td className="num" data-label={t('sampleDocs.amount2')}>{r.amountText}</td>
                <td data-label={t('sampleDocs.status')}><StatusBadge status={statusLabels[r.status][0]} label={statusLabels[r.status][1]} /></td><td data-label={t('sampleDocs.raisedBy')}>{r.requestedBy}</td>
              </tr>))}</tbody>
          </table>
        </div>
      ))}
      <div className="pager"><span data-testid="sd-count">{data?.total ?? 0}{' '}{t('sampleDocs.documentSPageOf', { page: page ?? '' })}{' '}{pages}</span>
        <button type="button" className="btn" disabled={page <= 1} onClick={() => setState((s) => ({ ...s, page: page - 1 }))}><Truncate text={t('sampleDocs.previous')} /></button><button type="button" className="btn" disabled={page >= pages} onClick={() => setState((s) => ({ ...s, page: page + 1 }))} data-testid="sd-next"><Truncate text={t('sampleDocs.next')} /></button></div>
    </section>
  );
}
