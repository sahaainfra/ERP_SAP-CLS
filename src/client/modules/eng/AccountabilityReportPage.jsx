import { useMemo, useState } from 'react';
import './AccountabilityPages.css';
import Chart from '../../platform/charts/Chart.jsx';
import Icon from '../../platform/design/Icon.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDateTime } from '../../platform/format.js';
import { authHeaders, scoresUrl, useLedger, useScores } from '../../platform/accountability/api.js';
import { Link, usePageTitle } from '../core/pages/ui.jsx';
import { ACTION } from './MyAccountabilityPage.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Accountability Report (part 04.05, section 7.3): by person, role or project, how many actions were taken, how many on time, what was returned or rejected, the exceptions raised and the
// items past their time, with a figure that is an input to a review. A row opens the actions behind it. Exports honour the filters; the figure is never an automatic penalty.
const EMPTY = { by: 'person', projectId: '', processCode: '', from: '', to: '' };

export default function AccountabilityReportPage() {
  const tt = useT('eng');
  usePageTitle(tt('accountabilityReport.accountabilityReport'));
  const [filters, setFilters] = useState(EMPTY);
  const [drill, setDrill] = useState(null);
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState('');
  const [exporting, setExporting] = useState('');
  const [projectLabel, setProjectLabel] = useState('');
  const invalidDates = Boolean(filters.from && filters.to && filters.from > filters.to);
  const q = useScores(filters, !invalidDates);
  const ledgerFilters = drill ? { report: 'true', ...(filters.by === 'role' ? { role: drill.key } : {}), ...(filters.by === 'person' ? { user: drill.key } : {}), ...(filters.by === 'project' ? { project: drill.key } : {}), ...(filters.projectId && filters.by !== 'project' ? { project: filters.projectId } : {}), process: filters.processCode, from: filters.from, to: filters.to, limit: 25, offset: (page - 1) * 25 } : null;
  const ledger = useLedger(ledgerFilters);
  const d = q.data;
  const chart = useMemo(() => d && d.rows.length > 0 && ({ categories: d.rows.slice(0, 12).map((r) => r.label), series: [{ name: 'Score', values: d.rows.slice(0, 12).map((r) => r.score) }], unit: 'points' }), [d]);
  const download = async (format) => {
    setExporting(format);
    setNotice('');
    try {
      const res = await fetch(scoresUrl(format, filters), { headers: { ...authHeaders(), 'x-correlation-id': globalThis.crypto.randomUUID() } });
      if (!res.ok) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      Object.assign(document.createElement('a'), { href: url, download: `accountability.${format}` }).click();
      URL.revokeObjectURL(url);
    } catch {
      setNotice(tt('workflowMonitor.exportFailed'));
    } finally {
      setExporting('');
    }
  };
  if (q.error?.status === 403) return <NoPermission what="the accountability report" permission="acc.report.view" />;
  const set = (patch) => { setFilters((f) => ({ ...f, ...patch })); setDrill(null); setNotice(''); setPage(1); };
  const t = d?.totals;
  return (
    <section aria-labelledby="ar-title" data-testid="accountability-report">
      <PageHeader id="ar-title" title={tt('accountabilityReport.accountabilityReport')} subtitle={d?.note ?? tt('accountabilityReport.howActionsWereTaken')} />
      {notice && <p role="status" className="notice">{notice}</p>}
      <form className="srch-form" role="search" aria-label={tt('accountabilityReport.reportParameters')} onSubmit={(e) => e.preventDefault()}>
        <label className="field"><span>{tt('accountabilityReport.by')}</span><select value={filters.by} onChange={(e) => set({ by: e.target.value })}><option value="person">{tt('accountabilityReport.person')}</option><option value="role">{tt('accountabilityReport.role')}</option><option value="project">{tt('accountabilityReport.project')}</option></select></label>
        <label className="field"><span>{tt('accountabilityReport.project')}</span><select value={filters.projectId} onChange={(e) => { setProjectLabel(e.target.selectedOptions[0].text); set({ projectId: e.target.value }); }}><option value="">{tt('accountabilityReport.allProjects')}</option>{filters.projectId && !d?.projects.some(p => String(p.id) === filters.projectId) && <option value={filters.projectId}>{projectLabel}</option>}{(d?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></label>
        <label className="field"><span>{tt('accountabilityReport.from')}</span><input type="date" value={filters.from} onChange={(e) => set({ from: e.target.value })} /></label>
        <label className="field"><span>{tt('accountabilityReport.to')}</span><input type="date" value={filters.to} onChange={(e) => set({ to: e.target.value })} /></label>
        {JSON.stringify(filters) !== JSON.stringify(EMPTY) && <button type="button" className="btn" onClick={() => set(EMPTY)}>{tt('accountabilityReport.clearFilters')}</button>}
      </form>
      {invalidDates && <p role="alert" className="error">{tt('accountabilityReport.dateOrder')}</p>}
      {d && <p className="muted" role="status">{filters.projectId ? projectLabel : tt('accountabilityReport.allProjects')} · {tt('accountabilityReport.periodFrom', { date: d.from })}{d.to && ` · ${tt('accountabilityReport.periodTo', { date: d.to })}`}</p>}
      {exporting && <p role="status">{tt('workflowMonitor.preparing')}</p>}
      <div className="srch-tools">
        <button type="button" className="btn" disabled={!d || Boolean(exporting) || invalidDates} onClick={() => download('xlsx')}><Icon name="erp.action.export" size={16} />{' '}{tt('accountabilityReport.exportXlsx')}</button>
        <button type="button" className="btn" disabled={!d || Boolean(exporting) || invalidDates} onClick={() => download('csv')}>{tt('accountabilityReport.exportCsv')}</button>
        <button type="button" className="btn" disabled={!d || Boolean(exporting) || invalidDates} onClick={() => download('pdf')}>{tt('accountabilityReport.exportPdf')}</button>
        <Link to="/admin/raci">{tt('accountabilityReport.raciMatrix')}</Link>
      </div>
      {q.isPending && !invalidDates && <Skeleton label={tt('accountabilityReport.loadingTheReport')} rows={5} />}
      {q.isError && q.error?.status !== 403 && <ErrorState title={tt('accountabilityReport.theReportCouldNot')} error={q.error} onRetry={() => q.refetch()} />}
      {d && (d.rows.length === 0 ? <EmptyState title={tt('accountabilityReport.noActionRecordedIn')} message="Actions are recorded as people create, submit, approve and return documents. Change the period or the filters." /> : (
        <>
          {chart && <Chart type="bar" data={chart} title={`Score by ${filters.by}`} exportName="accountability-scores" />}
          <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('accountabilityReport.scores')}>
            <table className="grid" data-testid="ar-table">
              <thead><tr><th>{{ person: 'Person', role: 'Role', project: 'Project' }[d.by]}</th><th className="num">{tt('accountabilityReport.actions')}</th><th className="num">{tt('accountabilityReport.onTime')}</th><th className="num">{tt('accountabilityReport.late')}</th><th className="num">{tt('accountabilityReport.onTime2')}</th><th className="num">{tt('accountabilityReport.exceptionsRaised')}</th><th className="num">{tt('accountabilityReport.returned')}</th><th className="num">{tt('accountabilityReport.rejected')}</th><th className="num">{tt('accountabilityReport.openAndOverdue')}</th><th className="num">{tt('accountabilityReport.score')}</th></tr></thead>
              <tbody>{d.rows.map((r) => (
                <tr key={r.key} data-testid={`ar-row-${r.key}`}>
                  <th scope="row" data-label="Who"><button type="button" className="link" onClick={() => { setDrill(r); setPage(1); }} aria-label={`Show the actions of ${r.label}`}>{r.label}</button></th>
                  <td className="num" data-label="Actions">{r.actions}</td><td className="num" data-label="On time">{r.onTime}</td><td className="num" data-label="Late">{r.late}</td><td className="num" data-label="On time %">{r.onTimePct ?? '—'}</td>
                  <td className="num" data-label="Exceptions raised">{r.exceptionsRaised}</td><td className="num" data-label="Returned">{r.returnsReceived}</td><td className="num" data-label="Rejected">{r.rejectsReceived}</td><td className="num" data-label="Open and overdue">{r.overdueOpen}</td><td className="num" data-label="Score">{r.score}</td>
                </tr>))}</tbody>
              <tfoot><tr><th scope="row">{tt('accountabilityReport.allShown')}</th><td className="num" data-label={tt('accountabilityReport.actions')}>{t.actions}</td><td className="num" data-label={tt('accountabilityReport.onTime')}>{t.onTime}</td><td className="num" data-label={tt('accountabilityReport.late')}>{t.late}</td><td className="num" data-label={tt('accountabilityReport.onTime')}>{t.onTimePct ?? '—'}</td><td className="num" data-label={tt('accountabilityReport.exceptionsRaised')}>{t.exceptionsRaised}</td><td className="num" data-label={tt('accountabilityReport.returned')}>{t.returnsReceived}</td><td className="num" data-label={tt('accountabilityReport.rejected')}>{t.rejectsReceived}</td><td className="num" data-label={tt('accountabilityReport.openAndOverdue')}>{t.overdueOpen}</td><td className="num" data-label={tt('accountabilityReport.score')}>{t.score}</td></tr></tfoot>
            </table>
          </div>
        </>
      ))}
      {drill && (
        <section className="card" aria-labelledby="ar-drill" data-testid="ar-drill">
          <h2 id="ar-drill">{tt('accountabilityReport.actionsOf')}{' '}{drill.label}</h2>
          {ledger.isPending && <Skeleton label={tt('accountabilityReport.loadingTheActions')} rows={3} />}
          {ledger.isError && <ErrorState title={tt('accountabilityReport.theActionsCouldNot')} error={ledger.error} onRetry={() => ledger.refetch()} />}
          {ledger.data && (ledger.data.rows.length === 0 ? <p className="muted">{tt('accountabilityReport.noActionInThis')}</p> : (
            <>
              <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('accountabilityReport.actions')}>
                <table className="grid"><thead><tr><th>{tt('accountabilityReport.when')}</th><th>{tt('accountabilityReport.by')}</th><th>{tt('accountabilityReport.action')}</th><th>{tt('accountabilityReport.on')}</th><th>{tt('accountabilityReport.result')}</th><th>{tt('accountabilityReport.time')}</th></tr></thead>
                  <tbody>{ledger.data.rows.map((e) => <tr key={e.id}><td data-label="When">{formatDateTime(e.at)}</td><td data-label="By">{e.actor}{e.role ? ` (${e.role})` : ''}</td><td data-label="Action">{ACTION[e.action]}</td><th scope="row" data-label="On">{e.entityRef ?? `${e.entity} ${e.entityId}`}</th><td data-label="Result">{e.outcome.replaceAll('_', ' ').toLowerCase()}</td><td data-label="Time">{e.onTime == null ? '' : e.onTime ? tt('accountabilityReport.onTime') : tt('accountabilityReport.late')}</td></tr>)}</tbody></table>
              </div>
              <div className="pager"><span>{tt('accountabilityReport.actionSPage', { total: ledger.data.total ?? '', page: page ?? '' })}</span>
                <button type="button" className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>{tt('accountabilityReport.previous')}</button><button type="button" className="btn" disabled={page * 25 >= ledger.data.total} onClick={() => setPage(page + 1)}>{tt('accountabilityReport.next')}</button></div>
            </>
          ))}
          <button type="button" className="btn" onClick={() => setDrill(null)}>{tt('accountabilityReport.closeTheActions')}</button>
        </section>
      )}
    </section>
  );
}
