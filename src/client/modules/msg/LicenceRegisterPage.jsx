import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate } from '../../platform/format.js';
import { authHeaders } from '../../platform/api/index.js';
import { secApi } from '../../platform/secure/engine.js';
import { Field, errorInfo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Open-Source Licence Register (Administration, part 05.03, FR-01): every component, its licence and its obligations, the decisions of the licence review, and the gate: secure messaging stays off until the review of the
// end-to-end library is approved by the IT administrator and then the director.
const STATUS = { TO_REVIEW: ['DRAFT', 'To review'], IN_REVIEW: ['IN_REVIEW', 'In review'], APPROVED: ['COMPLETED', 'Approved'], REJECTED: ['REJECTED', 'Not allowed'], NOT_USED: ['DRAFT', 'Not used'] };
const RV = { PENDING: ['IN_REVIEW', 'Waiting for approval'], APPROVED: ['COMPLETED', 'Approved'], REJECTED: ['REJECTED', 'Rejected'] };

export default function LicenceRegisterPage() {
  const t = useT('msg');
  usePageTitle(t('licenceRegister.openSourceLicenceRegister'));
  const qc = useQueryClient();
  const [f, setF] = useState({ q: '', status: '', licence: '' });
  const q = useQuery({ queryKey: ['sec', 'licences', f], queryFn: () => secApi.licences(f), retry: false, placeholderData: (p) => p });
  const [form, setForm] = useState(null);
  const [comment, setComment] = useState('');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState('');
  if (q.error?.status === 403) return <NoPermission what="the licence register" permission="sec.licence.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={t('licenceRegister.loadingTheRegister')} rows={4} />;
  const d = q.data;
  const refresh = () => qc.invalidateQueries({ queryKey: ['sec', 'licences'] });
  const run = async (fn, ok) => { setError(null); setNotice(''); try { const r = await fn(); setNotice(ok(r)); refresh(); } catch (e) { setError(errorInfo(e)); } };
  const exportCsv = async () => { const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString(); const res = await fetch(`/api/v1/sec/licences/export?${qs}`, { headers: authHeaders() }); const url = URL.createObjectURL(await res.blob()); Object.assign(document.createElement('a'), { href: url, download: 'open-source-licence-register.csv' }).click(); URL.revokeObjectURL(url); };
  const save = (e) => { e.preventDefault(); run(() => secApi.saveLicence(form), () => { setForm(null); return 'The component was saved. Its status changes only through an approved review.'; }); };
  const counts = d.counts;
  return (
    <section aria-labelledby="lr-title" data-testid="licence-register">
      <PageHeader id="lr-title" title={t('licenceRegister.openSourceLicenceRegister')} />
      <p className={d.approved ? 'notice' : 'notice is-warning'} role="status" data-testid="licence-gate">{d.approved ? t('licenceRegister.theLicenceReviewIs') : t('licenceRegister.theLicenceReviewIs2')}</p>
      <p className="muted small">{t('licenceRegister.libsignalAndTheSignal')}{' '}<code>docs/erp/LICENCE_REVIEW_05.03.md</code>).</p>
      {notice && <p role="status" className="notice" data-testid="lr-notice">{notice}</p>}
      {error?.form && <p className="field-error" role="alert" data-testid="lr-error">{error.form}{error.correlationId && <>{' '}{t('licenceRegister.correlationId')}{' '}<code>{error.correlationId}</code>)</>}</p>}
      <form className="srch-form" role="search" aria-label={t('licenceRegister.filterTheRegister')} onSubmit={(e) => e.preventDefault()}>
        <Field label={t('licenceRegister.search')} name="q" error={null}><input type="search" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} data-testid="lr-q" /></Field>
        <Field label={t('licenceRegister.status')} name="status" error={null}><select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} data-testid="lr-status"><option value="">{t('licenceRegister.all')}{Object.values(counts).reduce((a, b) => a + b, 0)})</option>{Object.entries(STATUS).map(([k, [, l]]) => <option key={k} value={k}>{l} ({counts[k] ?? 0})</option>)}</select></Field>
        <Field label={t('licenceRegister.licenceKind')} name="licence" error={null}><select value={f.licence} onChange={(e) => setF({ ...f, licence: e.target.value })}><option value="">{t('licenceRegister.all2')}</option><option value="copyleft">{t('licenceRegister.copyleft')}</option><option value="permissive">{t('licenceRegister.permissive')}</option></select></Field>
        <button type="button" className="btn" onClick={exportCsv} data-testid="lr-export">{t('licenceRegister.exportCsv')}</button>
      </form>
      {d.rows.length === 0 ? <EmptyState compact title={t('licenceRegister.nothingMatches')} message="Change the filters, or refresh the register from the project." /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('licenceRegister.components')}><table className="grid"><thead><tr><th>{t('licenceRegister.component')}</th><th>{t('licenceRegister.version')}</th><th>{t('licenceRegister.licence')}</th><th>{t('licenceRegister.usage')}</th><th>{t('licenceRegister.obligations')}</th><th>{t('licenceRegister.status')}</th><th>{t('licenceRegister.reviewed')}</th>{d.canEdit && <th><span className="sr-only">{t('licenceRegister.actions')}</span></th>}</tr></thead>
          <tbody>{d.rows.map((r) => <tr key={r.id} data-testid="lr-row"><th scope="row" data-label="Component">{r.component}</th><td data-label="Version">{r.version || '—'}</td><td data-label="Licence">{r.licence}{r.copyleft && <span className="muted small">{' '}{t('licenceRegister.copyleft2')}</span>}</td><td data-label="Usage">{r.usage}</td><td data-label="Obligations">{r.obligations}</td><td data-label="Status"><StatusBadge status={STATUS[r.status][0]} label={STATUS[r.status][1]} /></td><td data-label="Reviewed">{r.reviewedBy ? `${r.reviewedBy}, ${formatDate(r.reviewedAt)}` : '—'}</td>{d.canEdit && <td><button type="button" className="btn btn-small" onClick={() => setForm({ component: r.component, version: r.version, licence: r.licence, usage: r.usage, obligations: r.obligations, reason: '' })}>{t('licenceRegister.edit')}</button></td>}</tr>)}</tbody></table></div>
      )}
      {d.canEdit && (
        <div className="actions">
          <button type="button" className="btn" onClick={() => setForm({ component: '', version: '', licence: '', usage: '', obligations: '', reason: '' })} data-testid="lr-add">{t('licenceRegister.addAComponent')}</button>
          <button type="button" className="btn" onClick={() => run(secApi.scan, (r) => `Read the project: ${r.added} new component(s), ${r.updated} updated, ${r.total} in the register.`)} data-testid="lr-scan">{t('licenceRegister.refreshFromTheProject')}</button>
        </div>
      )}
      {form && (
        <form className="card form-grid" onSubmit={save} noValidate aria-label={t('licenceRegister.component')} data-testid="lr-form">
          <Field label={t('licenceRegister.component2')} name="component" error={error}><input value={form.component} onChange={(e) => setForm({ ...form, component: e.target.value })} data-testid="lr-component" /></Field>
          <Field label={t('licenceRegister.version')} name="version" error={error}><input value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })} /></Field>
          <Field label={t('licenceRegister.licenceForExampleMit')} name="licence" error={error}><input value={form.licence} onChange={(e) => setForm({ ...form, licence: e.target.value })} data-testid="lr-licence" /></Field>
          <Field label={t('licenceRegister.howItIsUsed')} name="usage" error={error}><input value={form.usage} onChange={(e) => setForm({ ...form, usage: e.target.value })} /></Field>
          <Field label={t('licenceRegister.obligations')} name="obligations" error={error}><textarea rows="2" value={form.obligations} onChange={(e) => setForm({ ...form, obligations: e.target.value })} /></Field>
          <Field label={t('licenceRegister.reasonForThisChange')} name="reason" error={error}><input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} data-testid="lr-reason" /></Field>
          <div className="actions"><button type="submit" className="btn btn-primary" disabled={!form.component || !form.licence || form.reason.trim().length < 5} data-testid="lr-save">{t('licenceRegister.save')}</button><button type="button" className="btn" onClick={() => setForm(null)}>{t('licenceRegister.cancel')}</button></div>
        </form>
      )}
      <h2>{t('licenceRegister.licenceReview')}</h2>
      {d.pendingReview && <p role="status" className="notice" data-testid="lr-pending">{t('licenceRegister.reviewWaitsForApproval', { version: d.pendingReview.version ?? '', by: d.pendingReview.by ?? '' })}</p>}
      {d.canEdit && !d.pendingReview && !d.approved && (
        <form className="card form-grid" onSubmit={(e) => { e.preventDefault(); run(() => secApi.review(comment), () => { setComment(''); return 'The review was sent for approval to the IT administrator and then the director.'; }); }} noValidate aria-label={t('licenceRegister.sendTheLicenceReview')} data-testid="lr-review-form">
          <Field label={t('licenceRegister.whatTheApproversShould')} name="comment" error={error}><textarea rows="2" value={comment} maxLength={1000} onChange={(e) => setComment(e.target.value)} data-testid="lr-comment" /></Field>
          <div className="actions"><button type="submit" className="btn btn-primary" disabled={comment.trim().length < 5} data-testid="lr-review-send">{t('licenceRegister.sendTheReviewFor')}</button></div>
        </form>
      )}
      {d.reviews.length === 0 ? <p className="muted">{t('licenceRegister.noReviewHasBeen')}</p> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('licenceRegister.reviews')}><table className="grid"><thead><tr><th>{t('licenceRegister.review')}</th><th>{t('licenceRegister.subject')}</th><th>{t('licenceRegister.status')}</th><th>{t('licenceRegister.sentBy')}</th><th>{t('licenceRegister.decided')}</th></tr></thead>
          <tbody>{d.reviews.map((r) => <tr key={r.id} data-testid="lr-review-row"><th scope="row" data-label="Review">{r.version}</th><td data-label="Subject">{r.subject}</td><td data-label="Status"><StatusBadge status={RV[r.status][0]} label={RV[r.status][1]} /></td><td data-label="Sent by">{r.by}</td><td data-label="Decided">{r.decidedAt ? formatDate(r.decidedAt) : '—'}</td></tr>)}</tbody></table></div>
      )}
    </section>
  );
}
