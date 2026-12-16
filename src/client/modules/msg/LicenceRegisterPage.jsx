import '../core/pages/setup.css';
import Truncate from '../../platform/design/Truncate.jsx';
import { ActionBar } from '../../platform/forms/layout.jsx';
import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate } from '../../platform/format.js';
import { authHeaders } from '../../platform/api/index.js';
import { secApi } from '../../platform/secure/engine.js';
import { Field, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import { ErrorSummary } from '../../platform/forms/index.js';
import './LicenceRegisterPage.css';

// Open-Source Licence Register (Administration, part 05.03, FR-01): every component, its licence and its obligations, the decisions of the licence review, and the gate: secure messaging stays off until the review of the
// end-to-end library is approved by the IT administrator and then the director.
// The search, status, licence kind and page live in the address, so a reload, a shared link or Back opens the same list. Opening a component adds a step to the history: Back closes it and the list is as it was.
// The server filters (the rows and the export use the same filters); the page shows the server's rows PAGE at a time.
const STATUS = { TO_REVIEW: ['DRAFT', 'To review'], IN_REVIEW: ['IN_REVIEW', 'In review'], APPROVED: ['COMPLETED', 'Approved'], REJECTED: ['REJECTED', 'Not allowed'], NOT_USED: ['DRAFT', 'Not used'] };
const RV = { PENDING: ['IN_REVIEW', 'Waiting for approval'], APPROVED: ['COMPLETED', 'Approved'], REJECTED: ['REJECTED', 'Rejected'] };
const PAGE = 25;
const KINDS = ['copyleft', 'permissive'];
const LABEL = { component: 'Component', version: 'Version', licence: 'Licence', usage: 'How it is used', obligations: 'Obligations', reason: 'Reason for this change', comment: 'What the approvers should know' };
const EMPTY = { component: '', version: '', licence: '', usage: '', obligations: '', reason: '' };
const fromUrl = () => {
  const s = new URLSearchParams(window.location.search);
  return {
    q: (s.get('q') ?? '').slice(0, 80),
    status: STATUS[s.get('status')] ? s.get('status') : '',
    licence: KINDS.includes(s.get('licence')) ? s.get('licence') : '',
    page: Math.max(1, Number.parseInt(s.get('page') ?? '1', 10) || 1),
    edit: /^(\d+|new)$/.test(s.get('edit') ?? '') ? s.get('edit') : '',
  };
};
const toUrl = (f) => {
  const s = new URLSearchParams();
  if (f.q) s.set('q', f.q);
  if (f.status) s.set('status', f.status);
  if (f.licence) s.set('licence', f.licence);
  if (f.page > 1) s.set('page', String(f.page));
  if (f.edit) s.set('edit', f.edit);
  const search = s.toString();
  return `${window.location.pathname}${search ? `?${search}` : ''}`;
};
/** The server's limits (parseRegisterEntry), checked before sending. */
function check(form) {
  const fields = {};
  const len = (k) => String(form[k] ?? '').trim().length;
  if (len('component') < 2 || len('component') > 120) fields.component = 'Give the component name (2 to 120 characters)';
  if (len('version') > 40) fields.version = 'At most 40 characters';
  if (len('licence') < 2 || len('licence') > 80) fields.licence = 'Give the licence, for example MIT (2 to 80 characters)';
  if (len('usage') > 400) fields.usage = 'At most 400 characters';
  if (len('obligations') > 1000) fields.obligations = 'At most 1000 characters';
  if (len('reason') < 5 || len('reason') > 300) fields.reason = 'Give the reason (5 to 300 characters)';
  return fields;
}
const trimmed = (form) => Object.fromEntries(Object.keys(EMPTY).map((k) => [k, String(form[k] ?? '').trim()]));
// one key per request body: sending the same thing again after a lost answer repeats the request, and the server answers it once
const keyFor = (ref, body) => { const s = JSON.stringify(body); if (ref.current.body !== s) ref.current = { body: s, key: globalThis.crypto.randomUUID() }; return ref.current.key; };

export default function LicenceRegisterPage() {
  const t = useT('msg');
  usePageTitle(t('licenceRegister.openSourceLicenceRegister'));
  const qc = useQueryClient();
  const initial = useRef(fromUrl()).current;
  const [f, setFilters] = useState(initial);
  const [typed, setTyped] = useState(initial.q);
  const filters = { q: f.q, status: f.status, licence: f.licence };
  const q = useQuery({ queryKey: ['sec', 'licences', filters], queryFn: () => secApi.licences(filters), retry: false, placeholderData: (p) => p });
  const [form, setForm] = useState(null);
  const [comment, setComment] = useState('');
  const [error, setError] = useState(null);
  const [reviewError, setReviewError] = useState(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(null);
  const noticeRef = useRef(null);
  const heading = useRef(null);
  const saveKey = useRef({ body: '', key: '' });
  const reviewKey = useRef({ body: '', key: '' });
  const pushed = useRef(false);
  useEffect(() => { const url = toUrl(f); if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, '', url); }, [f]);
  useEffect(() => { const back = () => { const u = fromUrl(); setFilters(u); setTyped(u.q); pushed.current = false; }; window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  // one request when the person stops typing, not one for each letter
  useEffect(() => { if (typed === f.q) return undefined; const id = setTimeout(() => setFilters((c) => ({ ...c, q: typed.slice(0, 80), page: 1 })), 300); return () => clearTimeout(id); }, [typed, f.q]);
  useEffect(() => { if (notice) noticeRef.current?.focus(); }, [notice]);
  const d = q.data;
  // the form follows the address: ?edit=<id> opens that component, ?edit=new an empty one; Back closes it
  useEffect(() => {
    if (!d) return;
    if (!f.edit || !d.canEdit) { setForm(null); return; }
    if (form?.key === f.edit) return;
    const row = f.edit === 'new' ? null : d.rows.find((r) => String(r.id) === f.edit);
    if (f.edit !== 'new' && !row) { setForm(null); return; }
    setError(null);
    setForm(row ? { key: f.edit, component: row.component, version: row.version, licence: row.licence, usage: row.usage, obligations: row.obligations, reason: '' } : { key: 'new', ...EMPTY });
  }, [d, f.edit, form?.key]);
  const rows = d?.rows ?? [];
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  // a page past the end (a shared link after the register changed) goes to the last page
  useEffect(() => { if (d && f.page > pages) setFilters((c) => ({ ...c, page: pages })); }, [d, f.page, pages]);

  if (q.error?.status === 403) return <NoPermission what={t('ui.theLicenceRegister')} permission="sec.licence.view" />;
  if (q.isError && !d) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={t('licenceRegister.loadingTheRegister')} rows={4} />;
  const refresh = () => qc.invalidateQueries({ queryKey: ['sec', 'licences'] });
  const setF = (p) => setFilters((c) => ({ ...c, ...p, page: 1 }));
  const clear = () => { setTyped(''); setFilters((c) => ({ ...c, q: '', status: '', licence: '', page: 1 })); };
  const openForm = (key) => { setNotice(''); const next = { ...f, edit: key }; window.history.pushState(window.history.state, '', toUrl(next)); pushed.current = true; setFilters(next); };
  const closeForm = () => { if (pushed.current) { window.history.back(); return; } setFilters((c) => ({ ...c, edit: '' })); setForm(null); };
  const goPage = (p) => { setFilters((c) => ({ ...c, page: p })); heading.current?.focus(); };
  const failed = (er, fallback) => (er?.status ? errorInfo(er) : { form: fallback, fields: {} });

  const exportCsv = async () => {
    setExporting(true); setExportError(null);
    try {
      const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString();
      const res = await fetch(`/api/v1/sec/licences/export${qs ? `?${qs}` : ''}`, { headers: authHeaders() });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error?.message ?? t('licenceRegister.exportFailed'));
      const url = URL.createObjectURL(await res.blob());
      Object.assign(document.createElement('a'), { href: url, download: 'open-source-licence-register.csv' }).click();
      URL.revokeObjectURL(url);
    } catch (er) { setExportError(er?.message && er.name !== 'TypeError' ? er.message : t('licenceRegister.exportFailed')); } finally { setExporting(false); }
  };
  const save = async (e) => {
    e.preventDefault(); setError(null); setNotice('');
    if (busy) return;
    const wrong = check(form);
    if (Object.keys(wrong).length) { setError({ form: t('licenceRegister.correctTheFields'), fields: wrong }); return; }
    const body = trimmed(form);
    setBusy('save');
    try {
      const r = await secApi.saveLicence(body, keyFor(saveKey, body));
      saveKey.current = { body: '', key: '' };
      refresh(); closeForm();
      setNotice(r.created ? t('licenceRegister.added', { component: body.component }) : t('licenceRegister.saved', { component: body.component }));
    } catch (er) { setError(failed(er, t('licenceRegister.notSent'))); } finally { setBusy(''); }
  };
  const scan = async () => {
    setError(null); setNotice(''); setBusy('scan');
    try { const r = await secApi.scan(); refresh(); setNotice(t('licenceRegister.scanned', { added: r.added, updated: r.updated, total: r.total })); } catch (er) { setError(failed(er, t('licenceRegister.notSent'))); } finally { setBusy(''); }
  };
  const sendReview = async (e) => {
    e.preventDefault(); setReviewError(null); setNotice('');
    if (busy) return;
    const text = comment.trim();
    if (text.length < 5) { setReviewError({ form: t('licenceRegister.correctTheFields'), fields: { comment: 'Say what the reviewer should know (at least 5 characters)' } }); return; }
    setBusy('review');
    try {
      await secApi.review(text, keyFor(reviewKey, { comment: text }));
      reviewKey.current = { body: '', key: '' };
      setComment(''); refresh(); setNotice(t('licenceRegister.reviewSent'));
    } catch (er) {
      if (er?.status === 409) { refresh(); setReviewError({ form: er.message, fields: {} }); } else setReviewError(failed(er, t('licenceRegister.notSent')));
    } finally { setBusy(''); }
  };

  const counts = d.counts;
  const all = Object.values(counts).reduce((a, b) => a + b, 0);
  const filtered = Boolean(f.q || f.status || f.licence);
  const first = rows.length ? (Math.min(f.page, pages) - 1) * PAGE : 0;
  const shown = rows.slice(first, first + PAGE);
  return (
    <section data-setup-page="" aria-labelledby="lr-title" data-testid="licence-register">
      <PageHeader id="lr-title" title={t('licenceRegister.openSourceLicenceRegister')} />
      <p className={d.approved ? 'notice' : 'notice is-warning'} role="status" data-testid="licence-gate">{d.approved ? t('licenceRegister.theLicenceReviewIs') : t('licenceRegister.theLicenceReviewIs2')}</p>
      <p className="muted small">{t('licenceRegister.libsignalAndTheSignal')}{' '}<code>docs/erp/LICENCE_REVIEW_05.03.md</code>).</p>
      {!d.canEdit && <p className="muted small" data-testid="lr-readonly">{t('licenceRegister.readOnly')}</p>}
      {notice && <p role="status" className="notice" tabIndex={-1} ref={noticeRef} data-testid="lr-notice">{notice}</p>}
      {error?.form && !form && <p className="field-error" role="alert" data-testid="lr-error">{error.form}{error.correlationId && <>{' '}{t('licenceRegister.correlationId')}{' '}<code>{error.correlationId}</code>)</>}</p>}
      {q.isError && <p className="field-error" role="alert" data-testid="lr-stale">{t('licenceRegister.stale')}{' '}<button type="button" className="btn btn-small" onClick={() => q.refetch()}><Truncate text={t('licenceRegister.tryAgain')} /></button></p>}
      <form className="srch-form lr-filters" role="search" aria-label={t('licenceRegister.filterTheRegister')} onSubmit={(e) => e.preventDefault()}>
        <Field label={t('licenceRegister.search')} name="q" error={null}><input type="search" value={typed} maxLength={80} onChange={(e) => setTyped(e.target.value)} data-testid="lr-q" /></Field>
        <Field label={t('licenceRegister.status')} name="status" error={null}><select value={f.status} onChange={(e) => setF({ status: e.target.value })} data-testid="lr-status"><option value="">{t('licenceRegister.all')}{all})</option>{Object.keys(STATUS).map((k) => <option key={k} value={k}>{t(`licenceReview.${k}`)} ({counts[k] ?? 0})</option>)}</select></Field>
        <Field label={t('licenceRegister.licenceKind')} name="licence" error={null}><select value={f.licence} onChange={(e) => setF({ licence: e.target.value })} data-testid="lr-kind"><option value="">{t('licenceRegister.all2')}</option><option value="copyleft">{t('licenceRegister.copyleft')}</option><option value="permissive">{t('licenceRegister.permissive')}</option></select></Field>
        <button type="button" className="btn" onClick={exportCsv} disabled={exporting} aria-busy={exporting} data-testid="lr-export">{exporting ? t('licenceRegister.exporting') : exportError ? t('licenceRegister.exportAgain') : t('licenceRegister.exportRows', { n: rows.length })}</button>
      </form>
      {exportError && <p className="field-error" role="alert" data-testid="lr-export-error">{exportError}</p>}
      <div className="lr-summary">
        <h2 id="lr-results" tabIndex={-1} ref={heading} className="lr-results-title">{t('licenceRegister.components')}</h2>
        <p className="muted small" role="status" data-testid="lr-totals">
          {q.fetchStatus === 'paused' ? t('licenceRegister.offline') : q.isFetching ? t('licenceRegister.updating') : rows.length ? t('licenceRegister.showingRange', { first: first + 1, last: first + shown.length, total: rows.length, all }) : t('licenceRegister.noneShown', { all })}
        </p>
        {filtered && <button type="button" className="btn" onClick={clear} data-testid="lr-clear"><Truncate text={t('licenceRegister.clearFilters')} /></button>}
      </div>
      {rows.length === 0 ? <EmptyState compact title={t('licenceRegister.nothingMatches')} message={filtered ? t('licenceRegister.nothingMatchesFiltered') : t('licenceRegister.nothingMatchesEmpty')} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('licenceRegister.components')}><table className="grid"><thead><tr><th>{t('licenceRegister.component')}</th><th>{t('licenceRegister.version')}</th><th>{t('licenceRegister.licence')}</th><th>{t('licenceRegister.usage')}</th><th>{t('licenceRegister.obligations')}</th><th>{t('licenceRegister.status')}</th><th>{t('licenceRegister.reviewed')}</th>{d.canEdit && <th><span className="sr-only">{t('licenceRegister.actions')}</span></th>}</tr></thead>
          <tbody>{shown.map((r) => <tr key={r.id} data-testid="lr-row"><th scope="row" data-label={t('licenceRegister.component')}>{r.component}</th><td data-label={t('licenceRegister.version')}>{r.version || '—'}</td><td data-label={t('licenceRegister.licence')}>{r.licence}{r.copyleft && <span className="muted small">{' '}{t('licenceRegister.copyleft2')}</span>}</td><td data-label={t('licenceRegister.usage')}><Truncate text={r.usage} lines={2} /></td><td data-label={t('licenceRegister.obligations')}><Truncate text={r.obligations} lines={2} /></td><td data-label={t('licenceRegister.status')}><StatusBadge status={STATUS[r.status][0]} label={t(`licenceReview.${r.status}`)} /></td><td data-label={t('licenceRegister.reviewed')}>{r.reviewedBy ? `${r.reviewedBy}, ${formatDate(r.reviewedAt)}` : '—'}</td>{d.canEdit && <td><button type="button" className="btn btn-small" onClick={() => openForm(String(r.id))} aria-label={t('licenceRegister.editComponent', { component: r.component })} data-testid="lr-edit"><Truncate text={t('licenceRegister.edit')} /></button></td>}</tr>)}</tbody></table></div>
      )}
      {rows.length === 0 && filtered && <p><button type="button" className="btn" onClick={clear} data-testid="lr-clear-empty"><Truncate text={t('licenceRegister.clearFilters')} /></button></p>}
      {rows.length > PAGE && (
        <nav className="pager" aria-label={t('licenceRegister.pages')} data-testid="lr-pager">
          <span>{t('licenceRegister.pageOf', { page: Math.min(f.page, pages), pages })}</span>
          <button type="button" className="btn" disabled={f.page <= 1} onClick={() => goPage(f.page - 1)} data-testid="lr-prev"><Truncate text={t('licenceRegister.previous')} /></button>
          <button type="button" className="btn" disabled={f.page >= pages} onClick={() => goPage(f.page + 1)} data-testid="lr-next"><Truncate text={t('licenceRegister.next')} /></button>
        </nav>
      )}
      {d.canEdit && (
        <div className="actions">
          <button type="button" className="btn" onClick={() => openForm('new')} data-testid="lr-add"><Truncate text={t('licenceRegister.addAComponent')} /></button>
          <button type="button" className="btn" onClick={scan} disabled={Boolean(busy)} aria-busy={busy === 'scan'} data-testid="lr-scan">{busy === 'scan' ? t('licenceRegister.reading') : t('licenceRegister.refreshFromTheProject')}</button>
        </div>
      )}
      {form && (
        <form className="card form-grid" onSubmit={save} noValidate aria-label={form.key === 'new' ? t('licenceRegister.addAComponent') : t('licenceRegister.editComponent', { component: form.component })} data-testid="lr-form">
          <ErrorSummary formError={error?.form ? { form: error.form, correlationId: error.correlationId } : null} errors={error?.fields} labelOf={(k) => LABEL[k] ?? k} />
          <Field label={t('licenceRegister.component2')} name="component" error={error}><input id="f-component" value={form.component} maxLength={120} readOnly={form.key !== 'new'} onChange={(e) => setForm({ ...form, component: e.target.value })} data-testid="lr-component" /></Field>
          <Field label={t('licenceRegister.version')} name="version" error={error}><input id="f-version" value={form.version} maxLength={40} onChange={(e) => setForm({ ...form, version: e.target.value })} /></Field>
          <Field label={t('licenceRegister.licenceForExampleMit')} name="licence" error={error}><input id="f-licence" value={form.licence} maxLength={80} onChange={(e) => setForm({ ...form, licence: e.target.value })} data-testid="lr-licence" /></Field>
          <Field label={t('licenceRegister.howItIsUsed')} name="usage" error={error}><input id="f-usage" value={form.usage} maxLength={400} onChange={(e) => setForm({ ...form, usage: e.target.value })} /></Field>
          <Field label={t('licenceRegister.obligations')} name="obligations" error={error}><textarea id="f-obligations" rows="2" value={form.obligations} maxLength={1000} onChange={(e) => setForm({ ...form, obligations: e.target.value })} /></Field>
          <Field label={t('licenceRegister.reasonForThisChange')} name="reason" error={error}><input id="f-reason" value={form.reason} maxLength={300} onChange={(e) => setForm({ ...form, reason: e.target.value })} data-testid="lr-reason" /></Field>
          <p className="muted small">{t('licenceRegister.statusByReview')}</p>
          <ActionBar><button type="submit" className="btn btn-primary" disabled={busy === 'save'} aria-busy={busy === 'save'} data-testid="lr-save">{busy === 'save' ? t('licenceRegister.saving') : t('licenceRegister.save')}</button><button type="button" className="btn" onClick={closeForm} data-testid="lr-cancel"><Truncate text={t('licenceRegister.cancel')} /></button></ActionBar>
        </form>
      )}
      <h2>{t('licenceRegister.licenceReview')}</h2>
      {d.pendingReview && <p role="status" className="notice" data-testid="lr-pending">{t('licenceRegister.reviewWaitsForApproval', { version: d.pendingReview.version ?? '', by: d.pendingReview.by ?? '' })}</p>}
      {d.canEdit && !d.pendingReview && !d.approved && (
        <form className="card form-grid" onSubmit={sendReview} noValidate aria-label={t('licenceRegister.sendTheLicenceReview')} data-testid="lr-review-form">
          <ErrorSummary formError={reviewError?.form ? { form: reviewError.form, correlationId: reviewError.correlationId } : null} errors={reviewError?.fields} labelOf={(k) => LABEL[k] ?? k} />
          <Field label={t('licenceRegister.whatTheApproversShould')} name="comment" error={reviewError}><textarea id="f-comment" rows="2" value={comment} maxLength={1000} onChange={(e) => setComment(e.target.value)} data-testid="lr-comment" /></Field>
          <ActionBar><button type="submit" className="btn btn-primary" disabled={busy === 'review'} aria-busy={busy === 'review'} data-testid="lr-review-send">{busy === 'review' ? t('licenceRegister.sending') : t('licenceRegister.sendTheReviewFor')}</button></ActionBar>
        </form>
      )}
      {d.reviews.length === 0 ? <p className="muted">{t('licenceRegister.noReviewHasBeen')}</p> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('licenceRegister.reviews')}><table className="grid"><thead><tr><th>{t('licenceRegister.review')}</th><th>{t('licenceRegister.subject')}</th><th>{t('licenceRegister.status')}</th><th>{t('licenceRegister.sentBy')}</th><th>{t('licenceRegister.decided')}</th></tr></thead>
          <tbody>{d.reviews.map((r) => <tr key={r.id} data-testid="lr-review-row"><th scope="row" data-label={t('licenceRegister.review')}>{r.version}</th><td data-label={t('licenceRegister.subject')}>{r.subject}</td><td data-label={t('licenceRegister.status')}><StatusBadge status={RV[r.status][0]} label={RV[r.status][1]} /></td><td data-label={t('licenceRegister.sentBy')}>{r.by}</td><td data-label={t('licenceRegister.decided')}>{r.decidedAt ? formatDate(r.decidedAt) : '—'}</td></tr>)}</tbody></table></div>
      )}
    </section>
  );
}
