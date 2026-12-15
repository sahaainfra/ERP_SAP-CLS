import { useEngLabels } from './useEngLabels.js';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import { useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useCreateMatrix, useMatrixList } from '../../platform/workflow/api.js';
import { Link, can, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { DEF_STATUS } from './common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Approval Matrix (part 04.02, section 7.1): the routing of each kind of document, its versions and the dates they take effect. A version is a draft until its
// approval chain (the system administrator, then the chief financial officer or the process owner) has approved it; running approvals keep the chain they started with.
const PAGE = 25;
const SCOPE = { COMPANY: 'raciMatrix.theWholeCompany', DEPARTMENT: 'engChoice.ADepartment', PROJECT: 'engChoice.AProject' };

export default function ApprovalMatrixPage({ session }) {
  const tt = useT('eng');
  const defStatusLabels = useEngLabels(DEF_STATUS);
  const scopeLabels = useEngLabels(SCOPE);
  usePageTitle(tt('approvalMatrix.approvalMatrix'));
  const [filters, setFilters] = useState({ docType: '', status: '', scopeType: '', q: '' });
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(null);
  const list = useMatrixList({ ...filters, limit: PAGE, offset: (page - 1) * PAGE });
  const create = useCreateMatrix();
  const canManage = can(session, 'eng.matrix.manage');
  const set = (patch) => { setFilters((f) => ({ ...f, ...patch })); setPage(1); };
  if (list.error?.status === 403) return <NoPermission what={tt('engWhat.theApprovalMatrix')} permission="eng.matrix.view" />;
  const data = list.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE)) : 1;
  const draft = (docType) => {
    if (!docType) {
      setAttempt(null);
      create.reset();
      return;
    }
    const next = attempt?.docType === docType ? attempt : { docType, key: crypto.randomUUID() };
    setAttempt(next);
    create.mutate(next, { onSuccess: (matrix) => navigateTo(`/admin/approval-matrix/editor?id=${matrix.id}`, { force: true }) });
  };
  const error = create.error && errorInfo(create.error);
  const docTypes = data?.docTypes ?? (filters.docType ? [{ docType: filters.docType, label: filters.docType }] : []);
  return (
    <section className="eng-workspace" aria-labelledby="am-title" data-testid="approval-matrix">
      <PageHeader id="am-title" title={tt('approvalMatrix.approvalMatrix')} subtitle={tt('approvalMatrix.whoApprovesEachKind')} />
      {error && <p role="alert" className="error">{error.form}{error.correlationId && <> (<code>{error.correlationId}</code>)</>}</p>}
      {(list.isPending || list.isPlaceholderData) && <Skeleton label={tt('approvalMatrix.loadingTheMatrix')} rows={4} />}
      {list.isError && list.error?.status !== 403 && <ErrorState title={tt('approvalMatrix.theMatrixCouldNot')} error={list.error} onRetry={() => list.refetch()} />}
      <form className="srch-form" role="search" aria-label={tt('approvalMatrix.filterTheMatrix')} onSubmit={(e) => e.preventDefault()}>
        <label className="field"><span>{tt('approvalMatrix.documentType')}</span><select value={filters.docType} onChange={(e) => set({ docType: e.target.value })}><option value="">{tt('approvalMatrix.allDocumentTypes')}</option>{docTypes.map((t) => <option key={t.docType} value={t.docType}>{t.label}</option>)}</select></label>
        <label className="field"><span>{tt('approvalMatrix.status')}</span><select value={filters.status} onChange={(e) => set({ status: e.target.value })}><option value="">{tt('approvalMatrix.anyStatus')}</option>{Object.entries(defStatusLabels).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field"><span>{tt('approvalMatrix.appliesTo')}</span><select value={filters.scopeType} onChange={(e) => set({ scopeType: e.target.value })}><option value="">{tt('approvalMatrix.anywhere')}</option>{Object.entries(scopeLabels).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field"><span>{tt('approvalMatrix.name')}</span><input type="search" maxLength={80} value={filters.q} onChange={(e) => set({ q: e.target.value })} /></label>
        {Object.values(filters).some(Boolean) && <button type="button" className="btn" onClick={() => { setFilters({ docType: '', status: '', scopeType: '', q: '' }); setPage(1); }}><Truncate text={tt('approvalMatrix.clearFilters')} /></button>}
      </form>
      {data && canManage && (
        <div className="srch-tools">
          <label className="field"><span>{tt('approvalMatrix.makeANewVersion')}</span>
            <select value={attempt?.docType ?? ''} disabled={create.isPending} data-testid="am-new" onChange={(e) => draft(e.target.value)}><option value="">{tt('approvalMatrix.chooseADocumentType')}</option>{data.docTypes.map((t) => <option key={t.docType} value={t.docType}>{t.label}</option>)}</select></label>
          {create.isPending && <span role="status">{tt('workflowDefinitions.creatingDraft')}</span>}
          {create.isError && attempt && <button className="btn" type="button" onClick={() => draft(attempt.docType)}><Truncate text={tt('workflowDefinitions.retryDraft')} /></button>}
        </div>
      )}
      {data && !list.isPlaceholderData && !list.isError && (
        <>
          {data.rows.length === 0 ? <EmptyState title={tt('approvalMatrix.noMatrixMatches')} message={tt('engMessage.changeTheFiltersAbove')} action={{ label: tt('notifications.clearFilters'), onClick: () => set({ docType: '', status: '', scopeType: '', q: '' }) }} /> : (
            <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('approvalMatrix.matrixVersions')}>
              <table className="grid">
                <thead><tr><th>{tt('approvalMatrix.documentType')}</th><th>{tt('approvalMatrix.appliesTo')}</th><th className="num">{tt('approvalMatrix.version')}</th><th>{tt('approvalMatrix.status')}</th><th>{tt('approvalMatrix.effectiveFrom')}</th><th>{tt('approvalMatrix.effectiveTo')}</th><th className="num">{tt('approvalMatrix.rules')}</th><th><span className="sr-only">{tt('approvalMatrix.actions')}</span></th></tr></thead>
                <tbody>
                  {data.rows.map((m) => (
                    <tr key={m.id} data-testid={`am-row-${m.id}`}>
                      <th scope="row" data-label={tt('approvalMatrix.documentType')}>{m.docLabel}<br /><code className="small">{m.docType}</code></th>
                      <td data-label={tt('approvalMatrix.appliesTo')}>{scopeLabels[m.scopeType]}{m.scopeId ? ` ${m.scopeId}` : ''}</td><td className="num" data-label={tt('approvalMatrix.version')}>{m.version}</td>
                      <td data-label={tt('approvalMatrix.status')}><StatusBadge status={defStatusLabels[m.status][0]} label={defStatusLabels[m.status][1]} /></td>
                      <td data-label={tt('approvalMatrix.effectiveFrom')}>{m.effectiveFrom ?? tt('approvalMatrix.notSet')}</td><td data-label={tt('approvalMatrix.effectiveTo')}>{m.effectiveTo ?? tt('approvalMatrix.open')}</td><td className="num" data-label={tt('approvalMatrix.rules')}>{m.ruleCount}</td>
                      <td><Link to={`/admin/approval-matrix/editor?id=${m.id}`}>{canManage && ['DRAFT', 'REJECTED'].includes(m.status) ? tt('approvalMatrix.edit') : tt('approvalMatrix.view')}<span className="sr-only"> {m.docLabel}{' '}{tt('approvalMatrix.version2', { version: m.version ?? '' })}</span></Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="pager"><span>{tt('approvalMatrix.versionSPageOf', { total: data.total ?? '', page: page ?? '' })}{' '}{pages}</span>
            <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}><Truncate text={tt('approvalMatrix.previous')} /></button><button type="button" className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}><Truncate text={tt('approvalMatrix.next')} /></button></div>
          <p className="muted small"><Link to="/admin/approval-simulator"><Truncate text={tt('approvalMatrix.approvalSimulator')} /></Link>{' '}{tt('approvalMatrix.showsTheChainA')}{' '}<Link to="/admin/authority-limits"><Truncate text={tt('approvalMatrix.authorityLimits')} /></Link>{' '}{tt('approvalMatrix.and')}{' '}<Link to="/admin/escalation"><Truncate text={tt('approvalMatrix.escalationPathsSla')} /></Link>{' '}{tt('approvalMatrix.areChangedTheSame')}</p>
        </>
      )}
    </section>
  );
}
