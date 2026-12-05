import { useMemo, useState } from 'react';
import './WorkflowScreens.css';
import Chart from '../../platform/charts/Chart.jsx';
import Icon from '../../platform/design/Icon.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { authHeaders } from '../../platform/api/index.js';
import { formatDateTime } from '../../platform/format.js';
import { monitorUrl, useDocTypes, useMonitor } from '../../platform/workflow/api.js';
import { Link, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Workflow Monitor (part 04.01, section 7.4): the documents running through the workflows by type, the ones that are stuck or overdue and how long an
// approval takes. Every figure leads to the instances behind it; the table can be exported.
export default function WorkflowMonitorPage() {
  const tt = useT('eng');
  usePageTitle(tt('workflowMonitor.workflowMonitor'));
  const [filters, setFilters] = useState({ docType: '', from: '', to: '' });
  const [notice, setNotice] = useState('');
  const [exporting, setExporting] = useState(false);
  const monitor = useMonitor(filters);
  const options = useDocTypes();
  const data = monitor.data;
  const period = [filters.from && tt('workflowMonitor.submittedFrom') + ' ' + filters.from, filters.to && tt('workflowMonitor.submittedTo') + ' ' + filters.to].filter(Boolean).join(' · ') || tt('workflowMonitor.allDates');
  const chart = useMemo(() => data && ({
    categories: data.byType.map((r) => r.label),
    series: [['running', 'Running'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['returned', 'Returned'], ['cancelled', 'Cancelled or withdrawn']].map(([k, name]) => ({ name, values: data.byType.map((r) => r[k]) })),
    unit: 'documents',
  }), [data]);
  const download = async (format) => {
    setExporting(true);
    setNotice(tt('workflowMonitor.preparing'));
    try {
      const res = await fetch(monitorUrl(format, filters), { headers: { ...authHeaders(), 'x-correlation-id': globalThis.crypto.randomUUID() } });
      if (!res.ok) throw new Error(String(res.status));
      const url = URL.createObjectURL(await res.blob());
      Object.assign(document.createElement('a'), { href: url, download: `workflow-monitor.${format}` }).click();
      URL.revokeObjectURL(url);
      setNotice('');
    } catch {
      setNotice(tt('workflowMonitor.exportFailed'));
    } finally {
      setExporting(false);
    }
  };
  if (monitor.error?.status === 403) return <NoPermission what="the workflow monitor" permission="eng.workflow.view" />;
  const t = data?.totals;
  return (
    <section aria-labelledby="wm-title" data-testid="workflow-monitor">
      <PageHeader id="wm-title" title={tt('workflowMonitor.workflowMonitor')} subtitle={tt('workflowMonitor.documentsInApprovalBy')} />
      {notice && <p role="status" className="notice">{notice}</p>}
      <form className="srch-form" role="search" aria-label={tt('workflowMonitor.reportParameters')} onSubmit={(e) => e.preventDefault()}>
        <label className="field"><span>{tt('workflowMonitor.documentType')}</span><select value={filters.docType} onChange={(e) => setFilters({ ...filters, docType: e.target.value })}><option value="">{tt('workflowMonitor.allDocumentTypes')}</option>{(options.data ?? []).map((d) => <option key={d.docType} value={d.docType}>{d.label}</option>)}</select></label>
        <label className="field"><span>{tt('workflowMonitor.submittedFrom')}</span><input type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} /></label>
        <label className="field"><span>{tt('workflowMonitor.submittedTo')}</span><input type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} /></label>
      </form>
      {options.isError && <ErrorState error={options.error} onRetry={() => options.refetch()} />}
      <p className="muted small">{tt('workflowMonitor.period')} · {period} · {options.data?.find(d => d.docType === filters.docType)?.label || filters.docType || tt('workflowMonitor.allDocumentTypes')}</p>
      {monitor.isPending && <Skeleton label={tt('workflowMonitor.loadingTheMonitor')} rows={4} />}
      {monitor.isError && monitor.error?.status !== 403 && <ErrorState title={tt('workflowMonitor.theMonitorCouldNot')} error={monitor.error} onRetry={() => monitor.refetch()} />}
      {data && (
        <>
          <ul className="srch-meta" aria-label={tt('workflowMonitor.totals')} data-testid="wm-totals">
            <li><strong data-testid="wm-running">{t.running}</strong>{' '}{tt('workflowMonitor.running')}</li><li><strong data-testid="wm-stuck">{t.stuck}</strong>{' '}{tt('workflowMonitor.waitingForAnAdministrator')}</li><li><strong data-testid="wm-overdue">{t.overdue}</strong>{' '}{tt('workflowMonitor.overdue')}</li>
            <li><strong>{t.approved}</strong>{' '}{tt('workflowMonitor.approved')}</li><li><strong>{t.rejected}</strong>{' '}{tt('workflowMonitor.rejected')}</li><li><strong>{t.returned}</strong>{' '}{tt('workflowMonitor.returned')}</li><li><strong>{t.cancelled}</strong>{' '}{tt('workflowMonitor.cancelledOrWithdrawn')}</li>
            <li><strong>{t.avgCycleHours == null ? tt('workflowMonitor.noFigureYet') : `${t.avgCycleHours} h`}</strong>{' '}{tt('workflowMonitor.averageTimeToApprove')}</li>
          </ul>
          {data.byType.length === 0 ? <EmptyState title={tt('workflowMonitor.nothingHasBeenSubmitted')} message="Documents appear here as soon as one is submitted into approval." /> : (
            <>
              <div className="wd-body" style={{ maxWidth: '44rem' }}><Chart type="stacked" data={chart} title={tt('workflowMonitor.documentsByTypeAnd')} exportName="workflow-monitor" /></div>
              <div className="srch-tools">
                <button type="button" className="btn" disabled={exporting} onClick={() => download('xlsx')}><Icon name="erp.action.export" size={16} />{' '}{tt('workflowMonitor.exportXlsx')}</button>
                <button type="button" className="btn" disabled={exporting} onClick={() => download('csv')}><Icon name="erp.action.export" size={16} />{' '}{tt('workflowMonitor.exportCsv')}</button>
              </div>
              <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('workflowMonitor.byDocumentType')}>
                <table className="grid">
                  <thead><tr><th>{tt('workflowMonitor.documentType')}</th><th className="num">{tt('workflowMonitor.running2')}</th><th className="num">{tt('workflowMonitor.waitingForAnAdministrator2')}</th><th className="num">{tt('workflowMonitor.overdue2')}</th><th className="num">{tt('workflowMonitor.approved2')}</th><th className="num">{tt('workflowMonitor.rejected2')}</th><th className="num">{tt('workflowMonitor.returned2')}</th><th className="num">{tt('workflowMonitor.cancelledOrWithdrawn')}</th><th className="num">{tt('workflowMonitor.averageHoursToApprove')}</th></tr></thead>
                  <tbody>
                    {data.byType.map((r) => (
                      <tr key={r.docType}>
                        <th scope="row" data-label="Document type"><Link to={`/admin/workflows?docType=${r.docType}`}>{r.label}</Link></th>
                        <td className="num" data-label="Running">{r.running}</td><td className="num" data-label="Waiting for an administrator">{r.stuck}</td><td className="num" data-label="Overdue">{r.overdue}</td>
                        <td className="num" data-label="Approved">{r.approved}</td><td className="num" data-label="Rejected">{r.rejected}</td><td className="num" data-label="Returned">{r.returned}</td><td className="num" data-label="Cancelled or withdrawn">{r.cancelled}</td><td className="num" data-label="Average hours to approve">{r.avgCycleHours ?? tt('workflowMonitor.noFigure')}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr><th scope="row">{tt('workflowMonitor.total')}</th><td className="num">{t.running}</td><td className="num">{t.stuck}</td><td className="num">{t.overdue}</td><td className="num">{t.approved}</td><td className="num">{t.rejected}</td><td className="num">{t.returned}</td><td className="num">{t.cancelled}</td><td className="num">{t.avgCycleHours ?? ''}</td></tr></tfoot>
                </table>
              </div>
            </>
          )}
          <h2>{tt('workflowMonitor.needingAttention')}</h2>
          {data.attention.length === 0 ? <p className="muted" data-testid="wm-clear">{tt('workflowMonitor.nothingIsStuckOr')}</p> : (
            <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('workflowMonitor.stuckAndOverdueDocuments')}>
              <table className="grid">
                <thead><tr><th>{tt('workflowMonitor.document')}</th><th>{tt('workflowMonitor.raisedBy')}</th><th>{tt('workflowMonitor.atStep')}</th><th>{tt('workflowMonitor.why')}</th><th>{tt('workflowMonitor.due')}</th></tr></thead>
                <tbody>
                  {data.attention.map((a) => (
                    <tr key={a.id} data-testid={`wm-attention-${a.id}`}>
                      <th scope="row" data-label="Document"><Link to={`/workflow/instance?id=${a.id}`}>{a.docRef ?? a.title ?? a.id}</Link></th>
                      <td data-label="Raised by">{a.submittedBy}</td><td data-label="At step">{a.currentStep}</td><td data-label="Why">{a.reason}</td><td data-label="Due">{a.dueAt ? formatDateTime(a.dueAt) : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="muted small">{tt('workflowMonitor.schedulingThisReportBy')}</p>
        </>
      )}
    </section>
  );
}
