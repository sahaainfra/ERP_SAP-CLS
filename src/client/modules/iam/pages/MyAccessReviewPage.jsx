import { useCallback, useRef, useState } from 'react';
import { formatDate, formatDateTime } from '../../../platform/format.js';
import { Field, FormDialog, Pager, QueryState, errorInfo, useOneAtATime, usePageTitle } from '../../core/pages/ui.jsx';
import AuditListFilters from '../../core/pages/AuditListFilters.jsx';
import { useAuditListLocation, useAuditPageBounds } from '../../core/pages/useAuditListLocation.js';
import { useDecideReview, useMyReviewItems } from '../api/privileged.js';
import { StatusChip } from '../components/privilegedCommon.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

const editable = line => !line.appliedAt && line.user !== line.reviewer;

/** The reviewer's worklist: certify or revoke each line, one by one or many at once. */
export function MyAccessReviewPage() {
  const t = useT('iam');
  usePageTitle(t('accessReviews.myAccessReview'));
  const [picked, setPicked] = useState([]);
  const [targets, setTargets] = useState([]);
  const [mode, setMode] = useState('CERTIFY');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(null);
  const resetSelection = useCallback(() => setPicked([]), []);
  const { page, value, update, setPage } = useAuditListLocation(resetSelection);
  const filter = value('decision');
  const decision = filter === 'ALL' ? '' : ['CERTIFY', 'REVOKE'].includes(filter) ? filter : 'PENDING';
  const list = useMyReviewItems({ page, pageSize: 50, sort: 'user', filters: { decision } });
  useAuditPageBounds(list, page, update);
  const loading = list.isPlaceholderData || (list.isSuccess && page > Math.max(1, list.data.meta.totalPages));
  const result = list.isSuccess && !loading ? list.data : null;
  const rows = result?.data ?? [];
  const eligible = rows.filter(editable).map(line => line.id);
  const selected = eligible.filter(id => picked.includes(id));
  const decide = useDecideReview();
  const once = useOneAtATime();
  const dialog = useRef(null);
  const open = (action, ids) => {
    setTargets(ids);
    setMode(action);
    setError(null);
    dialog.current?.showModal();
  };
  const toggle = id => setPicked(current => current.includes(id) ? current.filter(x => x !== id) : [...current, id]);
  const certify = once(async id => {
    try {
      const out = await decide.mutateAsync({ ids: [id], decision: 'CERTIFY' });
      setPicked(current => current.filter(item => item !== id));
      setNotice(`${out.decided} line certified.`);
    } catch (err) { setNotice(errorInfo(err).form); }
  });
  const submit = once(async form => {
    setError(null);
    try {
      const comment = String(form.get('comment') ?? '');
      const out = await decide.mutateAsync({ ids: targets, decision: mode, comment: comment || undefined });
      setPicked(current => current.filter(id => !targets.includes(id)));
      setNotice(`${out.decided} line(s) ${mode === 'CERTIFY' ? 'certified' : 'marked to be revoked when the campaign closes'}.`);
      dialog.current?.close();
    } catch (err) { setError(errorInfo(err)); }
  });
  return (
    <section className="audit-list" aria-labelledby="page-title">
      <nav aria-label={t('accessReviews.breadcrumb')} className="breadcrumb">{t('accessReviews.myAccountAccessReview')}</nav>
      <PageHeader id="page-title" title={t('accessReviews.myAccessReview')} />
      {result?.campaigns?.length > 0 && <p className="muted">{t('accessReviews.openCertifyWhatIs', { v: result.campaigns.map((c) => `${c.code} (due ${formatDate(c.due_date)})`).join(', ') })}</p>}
      <p role="status" className="notice" data-testid="myreview-notice">{notice}</p>
      <div className="toolbar">
        <AuditListFilters>
          <label className="field field-inline"><span className="sr-only">{t('accessReviews.decision')}</span>
            <select aria-label={t('accessReviews.decision')} value={decision} onChange={e => update({ decision: e.target.value || 'ALL', page: 1 })}><option value="PENDING">{t('accessReviews.undecided')}</option><option value="">{t('accessReviews.allLines')}</option><option value="CERTIFY">{t('accessReviews.certified')}</option><option value="REVOKE">{t('accessReviews.toRevoke')}</option></select>
          </label>
        </AuditListFilters>
        <button type="button" className="btn btn-primary" disabled={!selected.length || decide.isPending} onClick={() => open('CERTIFY', selected)}>{t('accessReviews.certifySelected', { pickedCount: selected.length })})</button>
        <button type="button" className="btn" disabled={!selected.length || decide.isPending} onClick={() => open('REVOKE', selected)}>{t('accessReviews.revokeSelected', { pickedCount: selected.length })})</button>
      </div>
      <QueryState query={loading ? { isPending: true } : list} what="your review lines" permission="iam.review.decide" />
      {result && rows.length === 0 && <div className="state" role="status"><h2>{t('accessReviews.nothingToReview')}</h2><p>{decision === 'PENDING' ? t('accessReviews.youHaveNoUndecided') : t('accessReviews.noLinesMatch')}</p></div>}
      {rows.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <caption className="sr-only">{t('accessReviews.accessToReview')}</caption>
              <thead><tr><th><input type="checkbox" aria-label={t('accessReviews.selectAllLinesOn')} disabled={!eligible.length || decide.isPending} checked={eligible.length > 0 && selected.length === eligible.length} ref={el => { if (el) el.indeterminate = selected.length > 0 && selected.length < eligible.length; }} onChange={(e) => setPicked(e.target.checked ? eligible : [])} /></th><th>{t('accessReviews.person')}</th><th>{t('accessReviews.role')}</th><th>{t('accessReviews.heldFor')}</th><th>{t('accessReviews.lastSignIn')}</th><th>{t('accessReviews.decision')}</th><th><span className="sr-only">{t('accessReviews.actions')}</span></th></tr></thead>
              <tbody>
                {rows.map((i) => (
                  <tr key={i.id} data-testid={`review-line-${i.id}`}>
                    <td data-label="Select"><input type="checkbox" aria-label={`Select ${i.roleCode} of ${i.user}`} checked={selected.includes(i.id)} onChange={() => toggle(i.id)} disabled={!editable(i) || decide.isPending} /></td>
                    <td data-label="Person">{i.displayName} <span className="muted">({i.user})</span></td>
                    <td data-label="Role"><code>{i.roleCode}</code> {i.roleName}{i.privileged ? " " + t('accessReviews.privileged') : ''}</td>
                    <td data-label="Held for">{i.scope}</td>
                    <td data-label="Last sign-in">{i.lastLoginAt ? formatDateTime(i.lastLoginAt) : t('accessReviews.never')}</td>
                    <td data-label="Decision"><StatusChip status={i.decision} />{i.comment ? ` ${i.comment}` : ''}</td>
                    <td data-label="Actions" className="actions">
                      <button type="button" className="btn btn-small" aria-label={`Certify ${i.roleCode} of ${i.user}`} disabled={!editable(i) || decide.isPending} onClick={() => certify(i.id)}>{t('accessReviews.certify')}</button>
                      <button type="button" className="btn btn-small" aria-label={`Revoke ${i.roleCode} of ${i.user}`} disabled={!editable(i) || decide.isPending} onClick={() => open('REVOKE', [i.id])}>{t('accessReviews.revoke')}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager meta={result.meta} page={page} setPage={setPage} noun="lines" />
        </>
      )}
      <FormDialog
        dialogRef={dialog}
        title={`${mode === 'CERTIFY' ? 'Certify' : 'Revoke'} ${targets.length} line(s)`}
        submitLabel={mode === 'CERTIFY' ? 'Certify' : 'Mark to revoke'}
        error={error}
        busy={decide.isPending}
        reason={false}
        canSubmit={targets.length > 0 && targets.every(id => eligible.includes(id))}
        onSubmit={submit}
      >
        <Field label={mode === 'CERTIFY' ? t('accessReviews.commentOptional') : t('accessReviews.whyShouldThisAccess')} name="comment" error={error}><textarea name="comment" rows="2" maxLength={500} required={mode === 'REVOKE'} minLength={mode === 'REVOKE' ? 5 : undefined} /></Field>
        {mode === 'REVOKE' && <p className="muted">{t('accessReviews.theAccessIsTaken')}</p>}
      </FormDialog>
    </section>
  );
}
