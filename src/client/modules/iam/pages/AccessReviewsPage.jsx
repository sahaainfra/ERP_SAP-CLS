import QueryState from '../components/QueryState.jsx';
import Truncate from '../../../platform/design/Truncate.jsx';
import { iamLabel } from '../labels.js';
import PlainTable from '../../../platform/list/TableTools.jsx';
import { EmptyState } from '../../../platform/feedback/states.jsx';
import SettingsLink from '../components/SettingsLink.jsx';
import '../iam.css';
import { useEffect, useRef, useState } from 'react';
import { formatDate, formatDateTime, toCsv } from '../../../platform/format.js';
import { Field, FormDialog, Link, Pager, can, downloadCsv, errorInfo, usePageTitle } from '../../core/pages/ui.jsx';
import { useCampaign, useCampaignItems, useCampaigns, useCancelCampaign, useCloseCampaign, useReassignReview, useStartCampaign } from '../api/privileged.js';
import { useOrgTree } from '../api/org.js';
import { useUsers } from '../api/users.js';
import { statusLabel, StatusChip } from '../components/privilegedCommon.jsx';
import PageHeader from '../../../platform/design/PageHeader.jsx';
import { useT } from '../../../platform/i18n/index.js';

import AuditListFilters from '../../core/pages/AuditListFilters.jsx';
import { useAuditListLocation, useAuditPageBounds } from '../../core/pages/useAuditListLocation.js';

const SCOPES = [['PRIVILEGED', 'Privileged roles only'], ['ALL', 'Every role of everyone'], ['DEPARTMENT', 'One department']];
const flatten = (nodes) => nodes.flatMap((n) => [n, ...flatten(n.children ?? [])]);

function Progress({ c }) {
  const t = useT('iam');
  const done = c.total - c.pending;
  return <><progress max={c.total || 1} value={done} aria-label={t('accessReviews.decidedCount', { done, total: c.total })} /> <span>{t('accessReviews.of', { done: done ?? '', total: c.total ?? '' })}</span></>;
}

/** One campaign: who must still decide, the lines, and the reassign and close actions. */
function CampaignDetail({ id, session, onClose, notify }) {
  const t = useT('iam');
  const q = useCampaign(id);
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus(); }, [id]);
  const [page, setPage] = useState(1);
  const [decision, setDecision] = useState('');
  const items = useCampaignItems(id, { page, pageSize: 50, sort: 'user', filters: { decision } });
  const users = useUsers({ pageSize: 200, sort: 'displayName' });
  const close = useCloseCampaign();
  const cancel = useCancelCampaign();
  const reassign = useReassignReview();
  const reassignDialog = useRef(null);
  const cancelDialog = useRef(null);
  const [target, setTarget] = useState(null);
  const [error, setError] = useState(null);
  const c = q.data;
  const manage = can(session, 'iam.review.manage');
  const lastPage = items.isPlaceholderData ? undefined : items.data?.meta.totalPages;
  useEffect(() => {
    if (lastPage !== undefined && page > Math.max(1, lastPage)) setPage(Math.max(1, lastPage));
  }, [lastPage, page]);
  const loading = items.isPlaceholderData || (lastPage !== undefined && page > Math.max(1, lastPage));
  const rows = items.isSuccess && !loading ? items.data.data : [];
  return (
    <aside className="card" aria-labelledby="camp-title" data-testid="campaign-detail">
      <div className="page-head"><h2 id="camp-title" ref={heading} tabIndex={-1}><Truncate lines={2} text={c ? `${c.code} ${c.name}` : t('accessReviews.campaign')} /></h2><button type="button" className="btn btn-small" onClick={onClose}><Truncate text={t('accessReviews.closePanel')} /></button></div>
      <QueryState query={q} what={t('query.theCampaign')} permission="iam.review.view" />
      {c && (
        <>
          <dl className="kv">
            <dt>{t('accessReviews.status')}</dt><dd><StatusChip status={c.status} />{c.overdue ? " " + t('accessReviews.overdue') : ''}</dd>
            <dt>{t('accessReviews.due')}</dt><dd>{formatDate(c.dueDate)}</dd>
            <dt>{t('accessReviews.progress')}</dt><dd><Progress c={c} /> ({c.certified}{' '}{t('accessReviews.certifiedToRevoke', { revoked: c.revoked ?? '' })}</dd>
            {c.closedAt && <><dt>{t('accessReviews.closed')}</dt><dd>{t('accessReviews.by', { closedAt: formatDateTime(c.closedAt), closedBy: c.closedBy ?? '' })}: {c.summary.applied}{' '}{t('accessReviews.changeSApplied')}</dd></>}
          </dl>
          <h3><Truncate lines={2} text={t('accessReviews.reviewers')} /></h3>
          <PlainTable title={t('accessReviews.reviewers')} rows={c.reviews} actions={t('orgList.actions')} columns={[
            { key: 'reviewer', label: t('accessReviews.reviewer'), value: row => [row.reviewerName, row.reviewer].join(' ') },
            { key: 'total', label: t('accessReviews.lines'), type: 'number' },
            { key: 'pending', label: t('accessReviews.undecided'), type: 'number' },
            { key: 'status', label: t('accessReviews.status'), value: row => statusLabel(t, row.status) },
          ]}>
            {(r) => (
              <tr key={r.id}><td data-label={t('accessReviews.reviewer')}>{r.reviewerName} ({r.reviewer})</td><td data-label={t('accessReviews.lines')}>{r.total}</td><td data-label={t('accessReviews.undecided')}>{r.pending}</td><td data-label={t('elevation.status')}><StatusChip status={r.status} /></td>
                <td data-label={t('elevation.actions')}>{manage && c.status === 'OPEN' && <button type="button" className="btn btn-small" aria-label={t('accessReviews.reassignLines', { name: r.reviewer })} onClick={() => { setTarget(r); setError(null); reassignDialog.current?.showModal(); }}><Truncate text={t('accessReviews.reassign')} /></button>}</td></tr>
            )}
          </PlainTable>
          {manage && c.status === 'OPEN' && (
            <div className="actions">
              <button type="button" className="btn btn-primary" disabled={close.isPending} onClick={async () => { try { await close.mutateAsync(id); notify(t('feedback.closed', { code: c.code })); } catch (err) { notify(errorInfo(err).form); } }}><Truncate text={t('accessReviews.closeTheCampaign')} /></button>
              <button type="button" className="btn" onClick={() => { setError(null); cancelDialog.current?.showModal(); }}><Truncate text={t('accessReviews.cancelIt')} /></button>
            </div>
          )}
          <h3><Truncate lines={2} text={t('accessReviews.lines')} /></h3>
          <label className="field field-inline"><span className="sr-only">{t('accessReviews.decision')}</span>
            <select aria-label={t('accessReviews.decision')} value={decision} onChange={(e) => { setDecision(e.target.value); setPage(1); }}><option value="">{t('accessReviews.decisionAny')}</option><option value="PENDING">{t('accessReviews.undecided')}</option><option value="CERTIFY">{t('accessReviews.certified')}</option><option value="REVOKE">{t('accessReviews.toRevoke')}</option></select>
          </label>
          <button type="button" className="btn btn-small" disabled={rows.length === 0} onClick={() => downloadCsv(`${c.code}.csv`, toCsv(['Person', 'Role', 'Held for', 'Privileged', 'Reviewer', 'Decision', 'Comment', 'Applied'], rows.map((i) => [i.user, i.roleCode, i.scope, i.privileged ? 'Yes' : 'No', i.reviewer, i.decision, i.comment ?? '', i.appliedNote ?? ''])), undefined, rows.length)}><Truncate text={t('accessReviews.exportCsv')} /></button>
          <QueryState query={loading ? { isPending: true } : items} what={t('query.theLines')} permission="iam.review.view" />
          {items.isSuccess && !loading && rows.length === 0 && <p role="status">{t('accessReviews.noLinesMatch')}</p>}
          {rows.length > 0 && (
            <>
              <div className="table-wrap"><table><caption className="sr-only">{t('accessReviews.campaignLines')}</caption>
                <thead><tr><th>{t('accessReviews.person')}</th><th>{t('accessReviews.role')}</th><th>{t('accessReviews.heldFor')}</th><th>{t('accessReviews.reviewer')}</th><th>{t('accessReviews.decision')}</th><th>{t('accessReviews.applied')}</th></tr></thead>
                <tbody>{rows.map((i) => <tr key={i.id}><td data-label={t('elevation.person')}>{i.user}</td><td data-label={t('elevation.role')}><code>{i.roleCode}</code>{i.privileged ? " " + t('accessReviews.privileged') : ''}</td><td data-label={t('accessReviews.heldFor')}>{i.scope}</td><td data-label={t('accessReviews.reviewer')}>{i.reviewer}</td><td data-label={t('accessReviews.decision')}><StatusChip status={i.decision} />{i.comment ? ` ${i.comment}` : ''}</td><td data-label={t('accessReviews.applied')}>{i.appliedNote ?? ''}</td></tr>)}</tbody></table></div>
              <Pager meta={items.data.meta} page={page} setPage={setPage} noun={t('labels.lines')} />
            </>
          )}
          <FormDialog
            dialogRef={reassignDialog}
            title={target ? t('feedback.reassign', { reviewer: target.reviewer }) : t('accessReviews.reassign')}
            submitLabel={t('accessReviews.reassign')}
            error={error}
            busy={reassign.isPending}
            onSubmit={async (f) => {
              setError(null);
              try {
                await reassign.mutateAsync({ id, reviewId: target.id, reviewerId: Number(f.get('reviewerId')), reason: String(f.get('reason')) });
                reassignDialog.current?.close();
                notify(t('feedback.transferred', { reviewer: target.reviewer }));
              } catch (err) { setError(errorInfo(err)); }
            }}
          >
            <Field label={t('accessReviews.newReviewer')} name="reviewerId" error={error}>
              <select name="reviewerId" required defaultValue=""><option value="">{t('accessReviews.chooseAPerson')}</option>{(users.data?.data ?? []).filter((u) => u.status === 'ACTIVE').map((u) => <option key={u.id} value={u.id}>{u.displayName} ({u.username})</option>)}</select>
            </Field>
          </FormDialog>
          <FormDialog
            dialogRef={cancelDialog}
            title={t('accessReviews.cancelCode', { code: c.code })}
            submitLabel={t('labels.cancelTheCampaign')}
            error={error}
            busy={cancel.isPending}
            onSubmit={async (f) => {
              setError(null);
              try { await cancel.mutateAsync({ id, reason: String(f.get('reason')) }); cancelDialog.current?.close(); notify(t('feedback.cancelCampaign', { code: c.code })); } catch (err) { setError(errorInfo(err)); }
            }}
          >
            <p className="muted">{t('accessReviews.decisionsMadeSoFar')}</p>
          </FormDialog>
        </>
      )}
    </aside>
  );
}

/** Access review campaigns (quarterly): started by the auditor or the director, decided by reviewers, closed when every line is decided. */
export default function AccessReviewsPage({ session }) {
  const t = useT('iam');
  usePageTitle(t('accessReviews.accessReviews'));
  const manage = can(session, 'iam.review.manage');
  const { page, value, update, setPage } = useAuditListLocation();
  const status = ['OPEN', 'CLOSED', 'CANCELLED'].includes(value('status')) ? value('status') : '';
  const campaignId = Number(value('campaignId'));
  const selected = Number.isSafeInteger(campaignId) && campaignId > 0 ? campaignId : null;
  const listRegion = useRef(null);
  const previous = useRef(null);
  useEffect(() => {
    if (!selected && previous.current) {
      const opener = listRegion.current?.querySelector(`[data-campaign-id="${previous.current}"]`);
      (opener ?? listRegion.current)?.focus();
    }
    previous.current = selected;
  }, [selected]);
  const openCampaign = id => {
    update({ campaignId: id }, !selected);
    if (!selected) window.history.replaceState({ ...window.history.state, campaignFromList: true }, '');
  };
  const closeCampaign = () => {
    if (window.history.state?.campaignFromList) window.history.back();
    else update({ campaignId: '' });
  };
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(null);
  const [scope, setScope] = useState('PRIVILEGED');
  const list = useCampaigns({ page, pageSize: 25, sort: '-code', filters: { status } });
  useAuditPageBounds(list, page, update);
  const start = useStartCampaign();
  const tree = useOrgTree();
  const dialog = useRef(null);
  const loading = list.isPlaceholderData || (list.isSuccess && page > Math.max(1, list.data.meta.totalPages));
  const result = list.isSuccess && !loading ? list.data : null;
  const rows = result?.data ?? [];
  const departments = flatten(tree.data?.departments ?? []);
  const quarterEnd = (() => { const d = new Date(); const m = Math.floor(d.getMonth() / 3) * 3 + 3; return new Date(d.getFullYear(), m, 0).toISOString().slice(0, 10); })();

  return (
    <section className="iam-page iam-security audit-list" aria-labelledby="page-title">
      <nav aria-label={t('accessReviews.breadcrumb')} className="breadcrumb">{t('accessReviews.administrationAccessReviews')}</nav>
      <SettingsLink />
      <PageHeader id="page-title" title={t('accessReviews.accessReviews')} actions={<>{manage && <button type="button" className="btn btn-primary" onClick={() => { setError(null); dialog.current?.showModal(); }}><Truncate text={t('accessReviews.startACampaign')} /></button>}</>} subtitle={<>{t('accessReviews.eachQuarterEveryReviewer')}{' '}<Link to="/account/access-review">{t('accessReviews.myAccessReview')}</Link>.</>} />
      <p role="status" className="notice" data-testid="review-notice">{notice}</p>
      <div className="toolbar">
        <AuditListFilters>
          <label className="field field-inline"><span className="sr-only">{t('accessReviews.status')}</span>
            <select aria-label={t('accessReviews.status')} value={status} onChange={e => update({ status: e.target.value, page: 1, campaignId: '' })}><option value="">{t('accessReviews.statusAny')}</option><option value="OPEN">{t('accessReviews.open')}</option><option value="CLOSED">{t('accessReviews.closed')}</option><option value="CANCELLED">{t('accessReviews.cancelled')}</option></select>
          </label>
        </AuditListFilters>
      </div>
      <QueryState query={loading ? { isPending: true } : list} what={t('query.theCampaigns')} permission="iam.review.view" />
      {result && rows.length === 0 && <div role="status"><EmptyState title={t('accessReviews.noCampaigns')} message={!status && (manage ? t('accessReviews.startTheFirstReview') : t('accessReviews.noReviewHasBeen'))} /></div>}
      <div ref={listRegion} tabIndex={-1} role="region" aria-label={t('accessReviews.accessReviewCampaigns')}>
        {rows.length > 0 && (
          <>
            <div className="table-wrap">
              <table>
                <caption className="sr-only">{t('accessReviews.accessReviewCampaigns')}</caption>
                <thead><tr><th>{t('accessReviews.code')}</th><th>{t('accessReviews.name')}</th><th>{t('accessReviews.scope')}</th><th>{t('accessReviews.due')}</th><th>{t('accessReviews.progress')}</th><th>{t('accessReviews.status')}</th><th><span className="sr-only">{t('accessReviews.actions')}</span></th></tr></thead>
                <tbody>
                  {rows.map((c) => (
                    <tr key={c.id} data-testid={`campaign-${c.code}`}>
                      <td data-label={t('accessReviews.code')}><code>{c.code}</code></td>
                      <td data-label={t('accessReviews.name')}>{c.name}</td>
                      <td data-label={t('accessReviews.scope')}>{SCOPES.find(([v]) => v === c.scope)?.[1]}</td>
                      <td data-label={t('accessReviews.due')}>{formatDate(c.dueDate)}{c.overdue ? " " + t('accessReviews.overdue') : ''}</td>
                      <td data-label={t('accessReviews.progress')}><Progress c={c} /></td>
                      <td data-label={t('elevation.status')}><StatusChip status={c.status} /></td>
                      <td data-label={t('elevation.actions')}><button type="button" className="btn btn-small" aria-label={t('accessReviews.openCode', { code: c.code })} data-campaign-id={c.id} aria-expanded={selected === c.id} onClick={() => openCampaign(c.id)}><Truncate text={t('accessReviews.open')} /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager meta={list.data.meta} page={page} setPage={setPage} noun={t('labels.campaigns')} />
          </>
        )}
      </div>
      {selected && <CampaignDetail key={selected} id={selected} session={session} onClose={closeCampaign} notify={setNotice} />}

      <FormDialog
        dialogRef={dialog}
        title={t('accessReviews.startAReviewCampaign')}
        submitLabel={t('labels.startTheCampaign')}
        error={error}
        busy={start.isPending}
        reason={false}
        onSubmit={async (f) => {
          setError(null);
          try {
            const out = await start.mutateAsync({ name: String(f.get('name')), scope, departmentId: scope === 'DEPARTMENT' ? Number(f.get('departmentId')) : undefined, dueDate: String(f.get('dueDate')) });
            dialog.current?.close();
            openCampaign(out.id);
            setNotice(t('feedback.started', { code: out.code, total: out.total, length: out.reviews.length, more: out.unassigned ? t('detail.unassigned', { count: out.unassigned }) : '' }));
          } catch (err) { setError(errorInfo(err)); }
        }}
      >
        <div className="form-grid">
          <Field label={t('accessReviews.name2')} name="name" error={error}><input name="name" required minLength={3} maxLength={120} defaultValue="Quarterly access review" /></Field>
          <Field label={t('accessReviews.whatToReview')} name="scope" error={error}><select name="scope" value={scope} onChange={(e) => setScope(e.target.value)}>{SCOPES.map(([v, l]) => <option key={v} value={v}>{iamLabel(t, l)}</option>)}</select></Field>
          {scope === 'DEPARTMENT' && <Field label={t('accessReviews.department')} name="departmentId" error={error}><select name="departmentId" required defaultValue=""><option value="">{t('accessReviews.choose')}</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.code} {d.name}</option>)}</select></Field>}
          <Field label={t('accessReviews.dueDate')} name="dueDate" error={error}><input name="dueDate" type="date" required defaultValue={quarterEnd} /></Field>
        </div>
        <p className="muted small">{t('accessReviews.eachPersonSAccess')}</p>
      </FormDialog>
    </section>
  );
}

export { MyAccessReviewPage } from './MyAccessReviewPage.jsx';
