import { useEngLabels } from './useEngLabels.js';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import { useState } from 'react';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useDefinitionOptions, useDefinitions, useDraftFrom } from '../../platform/workflow/api.js';
import { Link, can, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { DEF_STATUS } from './common.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Workflow Definitions (part 04.01, section 7.1): the definitions of every document type, their versions and status. A new version starts as a copy of the
// active one and becomes active only after its approval chain (the system administrator, the owner of the process, the IT administrator) has approved it.
const PAGE = 25;

export default function WorkflowDefinitionsPage({ session }) {
  const tt = useT('eng');
  const defStatusLabels = useEngLabels(DEF_STATUS);
  usePageTitle(tt('workflowDefinitions.workflowDefinitions'));
  const [filters, setFilters] = useState({ docType: '', status: '', q: '' });
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(null);
  const list = useDefinitions({ ...filters, limit: PAGE, offset: (page - 1) * PAGE });
  const options = useDefinitionOptions();
  const draft = useDraftFrom();
  const canDefine = can(session, 'eng.workflow.define');
  const set = (patch) => { setFilters((f) => ({ ...f, ...patch })); setPage(1); };
  if (list.error?.status === 403) return <NoPermission what={tt('engWhat.theWorkflowDefinitions')} permission="eng.workflow.view" />;
  const data = list.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE)) : 1;
  const newVersion = (docType) => {
    if (!docType) {
      setAttempt(null);
      draft.reset();
      return;
    }
    const next = attempt?.docType === docType ? attempt : { docType, key: crypto.randomUUID() };
    setAttempt(next);
    draft.mutate(next, { onSuccess: (d) => navigateTo(`/admin/workflows/editor?id=${d.id}`, { force: true }) });
  };
  const error = draft.error && errorInfo(draft.error);
  const clear = Object.values(filters).some(Boolean);
  return (
    <section className="eng-workspace" aria-labelledby="wd-title" data-testid="workflow-definitions">
      <PageHeader id="wd-title" title={tt('workflowDefinitions.workflowDefinitions')} subtitle={tt('workflowDefinitions.howEachKindOf')} />
      {error && <p role="alert" className="error">{error.form}{error.correlationId && <> (<code>{error.correlationId}</code>)</>}</p>}
      {list.isPending && <Skeleton label={tt('workflowDefinitions.loadingTheDefinitions')} rows={4} />}
      {list.isError && list.error?.status !== 403 && <ErrorState title={tt('workflowDefinitions.theDefinitionsCouldNot')} error={list.error} onRetry={() => list.refetch()} />}
      <form className="srch-form" role="search" aria-label={tt('workflowDefinitions.filterTheDefinitions')} onSubmit={(e) => e.preventDefault()}>
        <label className="field"><span>{tt('workflowDefinitions.documentType')}</span><select value={filters.docType} onChange={(e) => set({ docType: e.target.value })}><option value="">{tt('workflowDefinitions.allDocumentTypes')}</option>{(options.data?.docTypes ?? data?.docTypes ?? []).map((t) => <option key={t.docType} value={t.docType}>{t.label}</option>)}</select></label>
        <label className="field"><span>{tt('workflowDefinitions.status')}</span><select value={filters.status} onChange={(e) => set({ status: e.target.value })}><option value="">{tt('workflowDefinitions.anyStatus')}</option>{Object.entries(defStatusLabels).map(([k, [, label]]) => <option key={k} value={k}>{label}</option>)}</select></label>
        <label className="field"><span>{tt('workflowDefinitions.name')}</span><input type="search" value={filters.q} onChange={(e) => set({ q: e.target.value })} /></label>
        {clear && <button type="button" className="btn" onClick={() => { setFilters({ docType: '', status: '', q: '' }); setPage(1); }}><Truncate text={tt('workflowDefinitions.clearFilters')} /></button>}
      </form>
      {data && (
        <>
          {canDefine && (
            <div className="srch-tools">
              <label className="field"><span>{tt('workflowDefinitions.makeANewVersion')}</span>
                <select value={attempt?.docType ?? ''} onChange={(e) => newVersion(e.target.value)} disabled={draft.isPending} data-testid="wd-new"><option value="">{tt('workflowDefinitions.chooseADocumentType')}</option>{data.docTypes.map((t) => <option key={t.docType} value={t.docType}>{t.label}</option>)}</select>
              </label>
              {draft.isPending && <span role="status">{tt('workflowDefinitions.creatingDraft')}</span>}
              {draft.isError && attempt && <button type="button" className="btn" onClick={() => newVersion(attempt.docType)}><Truncate text={tt('workflowDefinitions.retryDraft')} /></button>}
            </div>
          )}
          {data.rows.length === 0 ? (
            <EmptyState title={tt('workflowDefinitions.noDefinitionYet')} message={canDefine ? tt('workflowDefinitions.aDocumentTypeStarts') : tt('workflowDefinitions.definitionsAppearHereOnce')} />
          ) : (
            <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('workflowDefinitions.definitions')}>
              <table className="grid">
                <thead><tr><th>{tt('workflowDefinitions.documentType')}</th><th className="num">{tt('workflowDefinitions.version')}</th><th>{tt('workflowDefinitions.name')}</th><th>{tt('workflowDefinitions.status')}</th><th className="num">{tt('workflowDefinitions.steps')}</th><th className="num">{tt('workflowDefinitions.running')}</th><th>{tt('workflowDefinitions.changed')}</th><th><span className="sr-only">{tt('workflowDefinitions.actions')}</span></th></tr></thead>
                <tbody>
                  {data.rows.map((r) => (
                    <tr key={r.id} data-testid={`wd-row-${r.id}`}>
                      <th scope="row" data-label={tt('workflowDefinitions.documentType')}>{r.docLabel}<br /><code className="small">{r.docType}</code></th>
                      <td className="num" data-label={tt('workflowDefinitions.version')}>{r.version}</td><td data-label={tt('workflowDefinitions.name')}><Truncate text={r.name} /></td>
                      <td data-label={tt('workflowDefinitions.status')}><StatusBadge status={defStatusLabels[r.status][0]} label={defStatusLabels[r.status][1]} /></td>
                      <td className="num" data-label={tt('workflowDefinitions.steps')}>{r.stepCount}</td><td className="num" data-label={tt('workflowDefinitions.running')}>{r.running}</td>
                      <td data-label={tt('workflowDefinitions.changed')}>{(r.updatedAt ?? r.createdAt)?.slice(0, 10)}<br /><span className="muted small">{r.activatedBy ? `activated by ${r.activatedBy}` : r.createdBy}</span></td>
                      <td><Link to={`/admin/workflows/editor?id=${r.id}`}>{canDefine && ['DRAFT', 'REJECTED'].includes(r.status) ? tt('workflowDefinitions.edit') : tt('workflowDefinitions.view')}<span className="sr-only"> {r.docLabel}{' '}{tt('workflowDefinitions.version2', { version: r.version ?? '' })}</span></Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="pager"><span>{tt('workflowDefinitions.definitionSPageOf', { total: data.total ?? '', page: page ?? '' })}{' '}{pages}</span>
            <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}><Truncate text={tt('workflowDefinitions.previous')} /></button>
            <button type="button" className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}><Truncate text={tt('workflowDefinitions.next')} /></button></div>
          <p className="muted small"><Link to="/admin/workflows/monitor"><Truncate text={tt('workflowDefinitions.workflowMonitor')} /></Link>{' '}{tt('workflowDefinitions.showsTheDocumentsRunning')}</p>
        </>
      )}
    </section>
  );
}
