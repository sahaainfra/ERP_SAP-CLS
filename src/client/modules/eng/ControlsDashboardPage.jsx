import { useMemo } from 'react';
import Chart from '../../platform/charts/Chart.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { useSearch } from './common.js';
import { useOnline } from '../../platform/device/layout.js';
import './ControlsDashboardPage.css';
import { formatDateTime, formatINR } from '../../platform/format.js';
import { useControlsDashboard } from '../../platform/protocol/api.js';
import { Link, Tile, usePageTitle } from '../core/pages/ui.jsx';
import { MODE } from './ControlPointsPage.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../platform/design/Kpi.jsx';
import { useT } from '../../platform/i18n/index.js';

// Controls Dashboard (part 04.04, section 7.4): exceptions over time, the controls that fail most, the value at risk, how long open exceptions have waited, and how far
// the company has taken its controls from OFF to ENFORCE. Every figure leads to the list of records behind it.
export default function ControlsDashboardPage({ session }) {
  const tt = useT('eng');
  usePageTitle(tt('controlsDashboard.controlsDashboard'));
  const sp = useSearch();
  const days = Number(sp.get('days'));
  const projectId = sp.get('projectId') ?? '';
  const filters = { projectId, days: [30, 90, 180, 365].includes(days) ? days : 90 };
  const online = useOnline();
  const setFilters = next => {
    const params = new URLSearchParams();
    if (next.projectId) params.set('projectId', next.projectId);
    if (next.days !== 90) params.set('days', String(next.days));
    window.history.replaceState(window.history.state, '', '/controls/dashboard' + (params.size ? '?' + params : ''));
    window.dispatchEvent(new PopStateEvent('popstate'));
  };
  const register = params => '/controls/exceptions?' + new URLSearchParams({ ...params, ...(projectId ? { projectId } : {}) });
  const q = useControlsDashboard(filters, [session.companyId, session.user, session.roles]);
  const d = q.isSuccess ? q.data : null;
  const trend = useMemo(() => d && ({ categories: d.trend.map((t) => t.from), series: [{ name: 'Exceptions raised', values: d.trend.map((t) => t.raised) }], unit: 'exceptions' }), [d]);
  const failing = useMemo(() => d && ({ categories: d.topFailing.map((t) => t.control), series: [{ name: 'Times it failed', values: d.topFailing.map((t) => t.fails) }], unit: 'failures' }), [d]);
  if (q.error?.status === 403) return <NoPermission what="the controls dashboard" permission="eng.pcs.view" />;
  return (
    <section aria-labelledby="cd-title" data-testid="controls-dashboard">
      <PageHeader id="cd-title" title={tt('controlsDashboard.controlsDashboard')} />
      <form className="srch-form" role="search" aria-label={tt('controlsDashboard.filterTheDashboard')} onSubmit={(e) => e.preventDefault()}>
        <label className="field"><span>{tt('controlsDashboard.project')}</span><select value={filters.projectId} onChange={(e) => setFilters({ ...filters, projectId: e.target.value })}><option value="">{tt('controlsDashboard.allProjects')}</option>{(d?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}</select></label>
        <label className="field"><span>{tt('controlsDashboard.period')}</span><select value={filters.days} onChange={(e) => setFilters({ ...filters, days: Number(e.target.value) })}><option value="30">{tt('controlsDashboard.last30Days')}</option><option value="90">{tt('controlsDashboard.last90Days')}</option><option value="180">{tt('controlsDashboard.last180Days')}</option><option value="365">{tt('controlsDashboard.lastYear')}</option></select></label>
      </form>
      {!online && <p role="status">{tt(d ? 'controlsDashboard.cached' : 'controlsDashboard.offline')}</p>}
      {online && q.isPending && <Skeleton label={tt('controlsDashboard.loadingTheDashboard')} rows={4} />}
      {q.isError && q.error?.status !== 403 && <ErrorState title={tt('controlsDashboard.theDashboardCouldNot')} error={q.error} onRetry={() => q.refetch()} />}
      {d && (
        <>
          <KpiRow data-testid="cd-tiles">
            <Tile label={tt('controlsDashboard.openExceptions')} value={d.tiles.open} status={d.tiles.open ? 'warn' : 'ok'} to={register({ status: 'DASHBOARD_OPEN' })} testId="cd-open" />
            <Tile label={tt('controlsDashboard.valueAtRisk')} value={formatINR(d.tiles.valueAtRisk)} status={Number(d.tiles.valueAtRisk) > 0 ? 'warn' : 'ok'} to={register({ status: 'DASHBOARD_OPEN' })} testId="cd-value" />
            <Tile label={tt('controlsDashboard.waitingForApproval')} value={d.tiles.awaitingApproval} to={register({ status: 'PENDING' })} testId="cd-pending" />
            <Tile label={tt('controlsDashboard.emergencyPastTheTime')} value={d.tiles.emergencyOverdue} status={d.tiles.emergencyOverdue ? 'bad' : 'ok'} to={register({ status: 'OVERDUE_EMERGENCY' })} testId="cd-emergency" />
            <Tile label={tt('controlsDashboard.oldestOpenDays')} value={d.tiles.oldestDays} testId="cd-oldest" />
          </KpiRow>
          <p className="muted">{tt('controlsDashboard.asOf', { time: formatDateTime(d.asOf) })}</p>
          <h2>{tt('controlsDashboard.howFarTheControls')}</h2>
          <ul className="srch-meta" aria-label={tt('controlsDashboard.rollout')} data-testid="cd-rollout">{Object.entries(d.rollout).map(([m, n]) => <li key={m}>{MODE[m][1]} <strong>{n}</strong></li>)}<li><Link to="/admin/controls">{tt('controlsDashboard.controlPoints')}</Link></li></ul>
          <h2>{tt('controlsDashboard.exceptionsOverTime')}</h2>
          {d.trend.length === 0 ? <EmptyState title={tt('controlsDashboard.noExceptionInThis')} message="Exceptions raised in the period appear here by week." /> : <Chart tableSwitch type="bar" data={trend} title={tt('controlsDashboard.exceptionsRaisedByWeek')} exportName="exceptions-by-week" />}
          <h2>{tt('controlsDashboard.controlsThatFailMost')}</h2>
          {d.topFailing.length === 0 ? <EmptyState title={tt('controlsDashboard.noControlHasFailed')} message="A control that blocks, warns or would have blocked appears here." /> : (
            <>
              <Chart tableSwitch type="bar" data={failing} title={tt('controlsDashboard.failuresByControl')} exportName="failing-controls" />
              <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('controlsDashboard.topFailingControls')}>
                <table className="grid"><thead><tr><th>{tt('controlsDashboard.control')}</th><th>{tt('controlsDashboard.mode')}</th><th className="num">{tt('controlsDashboard.failures')}</th><th className="num">{tt('controlsDashboard.valueAtRisk')}</th></tr></thead>
                  <tbody>{d.topFailing.map((f) => <tr key={f.control}><th scope="row" data-label="Control"><Link to={register({ control: f.control })}>{f.control}</Link><br /><span className="muted small">{f.description}</span></th><td data-label="Mode">{MODE[f.mode][1]}</td><td className="num" data-label="Failures">{f.fails}</td><td className="num" data-label="Value at risk">{formatINR(f.valueAtRisk)}</td></tr>)}</tbody></table>
              </div>
            </>
          )}
          <h2>{tt('controlsDashboard.howLongOpenExceptions')}</h2>
          <div className="table-wrap" tabIndex={0} role="region" aria-label={tt('controlsDashboard.ageing')}>
            <table className="grid"><thead><tr><th>{tt('controlsDashboard.age')}</th><th className="num">{tt('controlsDashboard.exceptions')}</th><th className="num">{tt('controlsDashboard.valueAtRisk')}</th></tr></thead>
              <tbody>{d.ageing.map((a) => <tr key={a.label}><th scope="row" data-label="Age">{a.label}</th><td className="num" data-label="Exceptions">{a.count}</td><td className="num" data-label="Value at risk">{formatINR(a.valueAtRisk)}</td></tr>)}</tbody></table>
          </div>
          <div className="pcs-two">
            <div>
              <h2>{tt('controlsDashboard.openByControl')}</h2>
              {d.byControl.length === 0 ? <p className="muted">{tt('controlsDashboard.noneOpen')}</p> : <ul className="lp-list">{d.byControl.map((c) => <li key={c.control}><Link to={register({ control: c.control, status: 'DASHBOARD_OPEN' })}>{c.control}</Link>: {c.count} ({formatINR(c.valueAtRisk)})</li>)}</ul>}
            </div>
            <div>
              <h2>{tt('controlsDashboard.raisedMostByPerson')}</h2>
              {d.byUser.length === 0 ? <p className="muted">{tt('controlsDashboard.noneInThisPeriod')}</p> : <ul className="lp-list">{d.byUser.map((u) => <li key={u.user}>{u.user}: {u.count} ({formatINR(u.valueAtRisk)})</li>)}</ul>}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
