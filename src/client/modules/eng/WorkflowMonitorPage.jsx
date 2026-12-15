import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import PlainTable from '../../platform/list/TableTools.jsx';
import { useMemo, useState } from 'react';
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
  const monitorColumns = useMemo(() => [
    { key: 'label', label: tt('workflowMonitor.documentType') },
    { key: 'running', label: tt('workflowMonitor.running2'), type: 'number' },
    { key: 'stuck', label: tt('workflowMonitor.waitingForAnAdministrator2'), type: 'number' },
    { key: 'overdue', label: tt('workflowMonitor.overdue2'), type: 'number' },
    { key: 'approved', label: tt('workflowMonitor.approved2'), type: 'number' },
    { key: 'rejected', label: tt('workflowMonitor.rejected2'), type: 'number' },
    { key: 'returned', label: tt('workflowMonitor.returned2'), type: 'number' },
    { key: 'cancelled', label: tt('workflowMonitor.cancelledOrWithdrawn'), type: 'number' },
    { key: 'avgCycleHours', label: tt('workflowMonitor.averageHoursToApprove'), type: 'number' },
  ], [tt]);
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
    series: [['running', tt('engMessage.running')], ['approved', tt('engMessage.approved')], ['rejected', tt('engMessage.rejected')], ['returned', tt('engMessage.returned')], ['cancelled', tt('engMessage.cancelledOrWithdrawn')]].map(([k, name]) => ({ name, values: data.byType.map((r) => r[k]) })),
    unit: tt('engMessage.documents'),
  }), [data, tt]);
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
  if (monitor.error?.status === 403) return <NoPermission what={tt('engWhat.theWorkflowMonitor')} permission="eng.workflow.view" />;
  const t = data?.totals;
  return (
    <section className="eng-workspace" aria-labelledby="wm-title" data-testid="workflow-monitor">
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
          <KpiRow aria-label={tt('workflowMonitor.totals')} data-testid="wm-totals">
            <KpiTile kind="count" label={tt('workflowMonitor.running')} value={t.running} valueTestid="wm-running" />
            <KpiTile kind="risk" label={tt('workflowMonitor.waitingForAnAdministrator')} value={t.stuck} valueTestid="wm-stuck" />
            <KpiTile kind="risk" label={tt('workflowMonitor.overdue')} value={t.overdue} valueTestid="wm-overdue" />
            <KpiTile kind="count" label={tt('workflowMonitor.approved')} value={t.approved} />
            <KpiTile kind="risk" label={tt('workflowMonitor.rejected')} value={t.rejected} />
            <KpiTile kind="count" label={tt('workflowMonitor.returned')} value={t.returned} />
            <KpiTile kind="count" label={tt('workflowMonitor.cancelledOrWithdrawn')} value={t.cancelled} />
            <KpiTile kind="time" label={tt('workflowMonitor.averageTimeToApprove')} value={t.avgCycleHours == null ? <Truncate className="small" text={tt('workflowMonitor.noFigureYet')} /> : `${t.avgCycleHours} h`} />
          </KpiRow>
          {data.byType.length === 0 ? <EmptyState title={tt('workflowMonitor.nothingHasBeenSubmitted')} message={tt('engMessage.documentsAppearHereAsSoonAs')} /> : (
            <>
              <div className="wd-body eng-monitor-chart"><Chart type="stacked" data={chart} title={tt('workflowMonitor.documentsByTypeAnd')} exportName="workflow-monitor" /></div>
              <div className="srch-tools">
                <button type="button" className="btn" disabled={exporting} onClick={() => download('xlsx')}><Icon name="erp.action.export" size={16} />{' '}<Truncate text={tt('workflowMonitor.exportXlsx')} /></button>
                <button type="button" className="btn" disabled={exporting} onClick={() => download('csv')}><Icon name="erp.action.export" size={16} />{' '}<Truncate text={tt('workflowMonitor.exportCsv')} /></button>
              </div>
              <PlainTable title={tt('workflowMonitor.byDocumentType')} rows={data.byType} columns={monitorColumns}
                footer={shown => shown.length === data.byType.length ? <tfoot><tr><th scope="row">{tt('workflowMonitor.total')}</th><td className="num">{t.running}</td><td className="num">{t.stuck}</td><td className="num">{t.overdue}</td><td className="num">{t.approved}</td><td className="num">{t.rejected}</td><td className="num">{t.returned}</td><td className="num">{t.cancelled}</td><td className="num">{t.avgCycleHours ?? ''}</td></tr></tfoot> : null}>
                {(r) => (
                  <tr key={r.docType}>
                    <th scope="row" data-label={tt('workflowMonitor.documentType')}><Link to={`/admin/workflows?docType=${r.docType}`}>{r.label}</Link></th>
                    <td className="num" data-label={tt('workflowMonitor.running2')}>{r.running}</td><td className="num" data-label={tt('workflowMonitor.waitingForAnAdministrator2')}>{r.stuck}</td><td className="num" data-label={tt('workflowMonitor.overdue2')}>{r.overdue}</td>
                    <td className="num" data-label={tt('workflowMonitor.approved2')}>{r.approved}</td><td className="num" data-label={tt('workflowMonitor.rejected2')}>{r.rejected}</td><td className="num" data-label={tt('workflowMonitor.returned2')}>{r.returned}</td><td className="num" data-label={tt('engTable.cancelled')}>{r.cancelled}</td><td className="num" data-label={tt('workflowMonitor.averageHoursToApprove')}>{r.avgCycleHours ?? tt('workflowMonitor.noFigure')}</td>
                  </tr>
                )}
              </PlainTable>
            </>
          )}
          <h2><Truncate text={tt('workflowMonitor.needingAttention')} lines={2} /></h2>
          {data.attention.length === 0 ? <p className="muted" data-testid="wm-clear">{tt('workflowMonitor.nothingIsStuckOr')}</p> : (
            <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('workflowMonitor.stuckAndOverdueDocuments')}>
              <table className="grid">
                <thead><tr><th>{tt('workflowMonitor.document')}</th><th>{tt('workflowMonitor.raisedBy')}</th><th>{tt('workflowMonitor.atStep')}</th><th>{tt('workflowMonitor.why')}</th><th>{tt('workflowMonitor.due')}</th></tr></thead>
                <tbody>
                  {data.attention.map((a) => (
                    <tr key={a.id} data-testid={`wm-attention-${a.id}`}>
                      <th scope="row" data-label={tt('workflowMonitor.document')}><Link to={`/workflow/instance?id=${a.id}`}>{a.docRef ?? a.title ?? a.id}</Link></th>
                      <td data-label={tt('workflowMonitor.raisedBy')}>{a.submittedBy}</td><td data-label={tt('workflowMonitor.atStep')}>{a.currentStep}</td><td data-label={tt('workflowMonitor.why')}>{a.reason}</td><td data-label={tt('workflowMonitor.due')}>{a.dueAt ? formatDateTime(a.dueAt) : ''}</td>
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
