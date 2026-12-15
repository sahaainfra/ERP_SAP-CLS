import { DashboardFilters, RangePresets } from '../../platform/dashboard/DashboardTools.jsx';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import Chart from '../../platform/charts/Chart.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, Tile, usePageTitle } from '../core/pages/ui.jsx';
import { daysAgo, fmtDate, fmtPct, fmtQty, st, today } from './api.js';
import { checkRange } from './checks.js';
import { AsOf } from '../bd/cls.js';
import { Region, Summary, mineOf, useAddressParams } from './records-parts.jsx';
import './site-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../platform/design/Kpi.jsx';

// Productivity Dashboard (part 14.06, FR-02, FR-04, FR-05): the labour efficiency (the man-days the norm asks for over the man-days used), the man-days lost, by work type, crew and contractor, the weekly trend, the
// worst performers, the alerts and the records to check; every tile and row opens the report behind it.
// P403: the project, site and dates in the address (a tile's link, a reload and Back open the same); the dates checked (the end not before the start, not after today) in a summary linked to the field
// before anything is asked for; "Read on … at …" (India time) with Refresh; each tile with its unit; each chart's exact values in a table under it; the tables with row headers in labelled regions.
// The figures and who may see them stay the server's.
const tone = (v, limit) => (v == null ? 'neutral' : v >= 100 ? 'success' : v >= limit ? 'warning' : 'danger');
export function ProdFilters({ t, f, set, projects, sites, error, testId = 'pd' }) {
  const fieldOf = { from: [`${testId}-from`, t('h.from')], to: [`${testId}-to`, t('h.to')] };
  return (
    <form className="mdm-panel no-print st-params" onSubmit={(e) => e.preventDefault()} aria-label={t('cnd.prd.params')} noValidate>
      <Summary t={t} error={error} fieldOf={fieldOf} fallback={`${testId}-from`} testid={`${testId}-range-error`} />
      <div className="form-grid">
        <Field label={t('cnd.prg.project')} name="projectId"><select id={`${testId}-project`} value={f.projectId} onChange={(e) => set({ projectId: e.target.value, siteId: '' })} data-testid={`${testId}-project`}><option value="">{t('cnd.prd.allProjects')}</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
        <Field label={t('f.site')} name="siteId"><select id={`${testId}-site`} value={f.siteId} onChange={(e) => set({ siteId: e.target.value })} data-testid={`${testId}-site`}><option value="">{t('dpr.allSites')}</option>{sites.filter((s) => !f.projectId || String(s.projectId) === String(f.projectId)).map((s) => <option key={s.id} value={s.id}>{s.code} {s.name}</option>)}</select></Field>
        {testId === 'pd' && <RangePresets from={f.from} to={f.to} max={today()} onChange={set} />}
        <Field label={t('h.from')} name="from" error={error}><input id={`${testId}-from`} type="date" value={f.from} max={today()} onChange={(e) => set({ from: e.target.value })} data-testid={`${testId}-from`} /></Field>
        <Field label={t('h.to')} name="to" error={error}><input id={`${testId}-to`} type="date" value={f.to} max={today()} onChange={(e) => set({ to: e.target.value })} data-testid={`${testId}-to`} /></Field>
      </div>
    </form>
  );
}
export const qsOf = (f, extra = {}) => new URLSearchParams(Object.entries({ projectId: f.projectId, siteId: f.siteId, from: f.from, to: f.to, ...extra }).filter(([, v]) => v)).toString();
/** The filters of the dashboard and the report, kept in the address; `extra` names the page's own (the report's grouping). */
export const useFilters = (extra = {}) => useAddressParams({ projectId: '', siteId: '', from: daysAgo(29), to: today(), ...extra });
/** What is wrong with the dates, worded for the summary, or null: both dates, the end not before the start, neither after today. */
export function rangeError(t, f) {
  const found = checkRange(f, { max: Infinity });
  if (!found.from && f.from > today()) found.from = 'notFuture';
  if (!found.to && f.to > today()) found.to = 'notFuture';
  return Object.keys(found).length ? mineOf(t, found) : null;
}

function Table({ t, title, rows, testId, link }) {
  return (
    <section className="mdm-panel" aria-labelledby={`${testId}-h`} data-testid={testId}><h2 id={`${testId}-h`}>{title}</h2>
      {rows.length === 0 ? <p className="muted">{t('cnd.prd.noData')}</p> : <Region label={title}><table className="data-table"><caption className="sr-only">{title}</caption><thead><tr><th scope="col">{t('cnd.prd.group')}</th><th scope="col" className="num">{t('cnd.prd.output')}</th><th scope="col" className="num">{t('cnd.prd.manDays')}</th><th scope="col" className="num">{t('cnd.prd.perMd')}</th><th scope="col" className="num">{t('cnd.prd.efficiency')}</th><th scope="col" className="num">{t('cnd.prd.lost')}</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.key} data-testid={`${testId}-row`}><th scope="row">{link ? <Link className="st-tab" to={link(r)}>{r.label}</Link> : r.label}</th><td className="num">{fmtQty(r.qty)} {r.uom ?? ''}</td><td className="num">{fmtQty(r.manDays)}</td><td className="num">{r.outputPerMd == null ? '—' : fmtQty(r.outputPerMd)}</td><td className="num">{fmtPct(r.efficiency)}</td><td className="num">{fmtQty(r.lostManDays)}</td></tr>)}</tbody></table></Region>}
    </section>
  );
}

/** A chart's exact values, folded under a 44 px summary: one row a point, its label the row's header. */
function Values({ t, title, head, rows, testid }) {
  const name = t('prd.valuesOf', { c: title });
  return (
    <details className="st-values" data-testid={testid}><summary className="st-summary">{name}</summary>
      <Region label={name}><table className="data-table"><caption className="sr-only">{name}</caption><thead><tr><th scope="col">{head}</th><th scope="col" className="num">{t('cnd.prd.efficiency')}</th></tr></thead>
        <tbody>{rows.map(([k, v]) => <tr key={k}><th scope="row">{k}</th><td className="num">{v == null ? '—' : fmtPct(v)}</td></tr>)}</tbody></table></Region>
    </details>
  );
}

export default function ProductivityDashboardPage() {
  const t = useT('site'); usePageTitle(t('cnd.prd.title')); const [f, set] = useFilters(); const bad = rangeError(t, f);
  const q = useQuery({ queryKey: ['site', 'prod-dashboard', qsOf(f)], queryFn: () => st.prodDashboard(qsOf(f)), enabled: !bad, retry: false, placeholderData: (x) => x });
  if (q.error?.status === 403) return <NoPermission what={t('cnd.prd.title')} permission="site.productivity.view" />;
  const d = q.data; const rep = `/site/productivity-report?${qsOf(f)}`;
  return (
    <section className="hr-cls bd-pages db-detail" aria-labelledby="pd-h" data-testid="site-productivity">
      <PageHeader id="pd-h" title={t('cnd.prd.title')} />
      <DashboardFilters>
        <ProdFilters t={t} f={f} set={set} projects={d?.projects ?? []} sites={d?.sites ?? []} error={bad} />
      </DashboardFilters>
      {q.isPending && !bad && <Skeleton label={t('cnd.prd.title')} rows={6} />}
      {q.isError && q.error?.status !== 403 && <ErrorState error={q.error} onRetry={q.refetch} />}
      {d && !bad && (
        <>
          <AsOf query={q} t={t} testid="pd-read" />
          {d.records === 0 && d.outlierCount === 0 ? <section className="mdm-panel" aria-labelledby="pd-empty-h" data-testid="pd-empty"><h2 id="pd-empty-h">{t('cnd.prd.emptyTitle')}</h2><p className="muted">{t('cnd.prd.emptyBody')}</p><nav className="st-row-actions st-tabs" aria-label={t('prd.whereNext')}><Link className="st-tab" to="/site/dprs">{t('dpr.register')}</Link> <Link className="st-tab" to="/site/productivity-norms">{t('cnd.prd.norms')}</Link></nav></section> : null}
          <KpiRow label={t('cnd.prd.title')} testid="pd-tiles">
            <Tile label={t('cnd.prd.efficiency')} kind="percent" value={fmtPct(d.efficiency)} status={tone(d.efficiency, d.limit)} hint={t('cnd.prd.limit', { n: d.limit })} to={rep} testId="pd-efficiency" />
            <Tile label={t('cnd.prd.machineEfficiency')} kind="percent" value={fmtPct(d.machineEfficiency)} status={tone(d.machineEfficiency, d.limit)} to={rep} testId="pd-machine" />
            <Tile label={t('cnd.prd.lost')} kind="people" unit={t('prd.manDaysUnit')} value={fmtQty(d.lostManDays)} status={d.lostManDays ? 'warning' : 'success'} to={rep} testId="pd-lost" />
            <Tile label={t('cnd.prd.belowNorm')} kind="count" unit={t('prd.recordsUnit')} value={`${d.belowNorm} / ${d.records}`} to={rep} testId="pd-below" />
            <Tile label={t('cnd.prd.alerts')} kind="risk" value={d.alerts.length} status={d.alerts.length ? 'danger' : 'success'} testId="pd-alerts-count" />
            <Tile label={t('cnd.prd.toCheck')} kind="quality" value={d.outlierCount} status={d.outlierCount ? 'warning' : 'success'} testId="pd-outliers-count" />
          </KpiRow>
          <section className="mdm-panel" aria-labelledby="pd-trend-h" data-testid="pd-trend"><h2 id="pd-trend-h">{t('cnd.prd.trend')}</h2>
            {d.trend.length === 0 ? <p className="muted">{t('cnd.prd.noData')}</p> : <><Chart type="line" data={{ categories: d.trend.map((w) => w.week.slice(5)), series: [{ name: t('cnd.prd.efficiency'), values: d.trend.map((w) => w.efficiency) }] }} title={`${t('cnd.prd.trend')} (%)`} />
              <Values t={t} title={t('cnd.prd.trend')} head={t('prd.week')} rows={d.trend.map((w) => [fmtDate(w.week), w.efficiency])} testid="pd-trend-values" /></>}
          </section>
          <section className="mdm-panel" aria-labelledby="pd-wt-h" data-testid="pd-worktype-chart"><h2 id="pd-wt-h">{t('cnd.prd.byWorkType')}</h2>
            {d.byWorkType.length === 0 ? <p className="muted">{t('cnd.prd.noData')}</p> : <><Chart type="bar" data={{ categories: d.byWorkType.map((r) => r.label.replace('UOM:', '')), series: [{ name: t('cnd.prd.efficiency'), values: d.byWorkType.map((r) => r.efficiency ?? 0) }] }} title={`${t('cnd.prd.byWorkType')} (%)`} />
              <Values t={t} title={t('cnd.prd.byWorkType')} head={t('cnd.prd.group')} rows={d.byWorkType.map((r) => [r.label.replace('UOM:', ''), r.efficiency])} testid="pd-worktype-values" /></>}
          </section>
          <section className="mdm-panel" aria-labelledby="pd-alerts-h" data-testid="pd-alerts"><h2 id="pd-alerts-h">{t('cnd.prd.alertList')}</h2>
            {d.alerts.length === 0 ? <p className="muted">{t('cnd.prd.noAlerts')}</p> : <ul>{d.alerts.map((a) => <li key={a.id} data-testid="pd-alert"><StatusBadge status="OVERDUE" label={t('cnd.prd.low')} /> {a.site} · {a.activityCode}: {t('cnd.prd.alertText', { p: fmtPct(a.avgPctOfNorm), n: a.days, a: fmtDate(a.fromDate), b: fmtDate(a.toDate) })} · <Link className="st-tab" to={`/site/productivity-records?filter[activity]=${a.activityCode}`} aria-label={t('prg.openOf', { c: a.activityCode })}>{t('cnd.prg.open')}</Link></li>)}</ul>}
          </section>
          <section className="mdm-panel" aria-labelledby="pd-worst-h" data-testid="pd-worst"><h2 id="pd-worst-h">{t('cnd.prd.worst')}</h2>
            {d.worst.length === 0 ? <p className="muted">{t('cnd.prd.noData')}</p> : <ol>{d.worst.map((w) => <li key={w.key} data-testid="pd-worst-row"><Link className="st-tab" to={`/site/productivity-records?filter[activity]=${w.key}`}>{w.label}</Link> · {fmtPct(w.efficiency)} · {t('cnd.prd.lostN', { n: fmtQty(w.lostManDays) })}</li>)}</ol>}
          </section>
          <Table t={t} title={t('cnd.prd.byCrew')} rows={d.byCrew} testId="pd-crew" link={() => `/site/productivity-report?${qsOf(f, { groupBy: 'CREW' })}`} />
          <Table t={t} title={t('cnd.prd.byContractor')} rows={d.byContractor} testId="pd-contractor" link={() => `/site/productivity-report?${qsOf(f, { groupBy: 'CONTRACTOR' })}`} />
          <section className="mdm-panel" aria-labelledby="pd-reasons-h" data-testid="pd-reasons"><h2 id="pd-reasons-h">{t('cnd.prd.reasons')}</h2>
            {d.reasons.length === 0 ? <p className="muted">{t('cnd.prd.noLoss')}</p> : <ul>{d.reasons.map((r) => <li key={r.reason}>{t(`cnd.prd.r.${r.reason}`)}: {fmtQty(r.lostManDays)} ({fmtPct(r.sharePct)})</li>)}</ul>}<p><Link className="st-tab" to={rep}>{t('cnd.prd.reportLink')}</Link></p>
          </section>
          <section className="mdm-panel" aria-labelledby="pd-out-h" data-testid="pd-outliers"><h2 id="pd-out-h">{t('cnd.prd.dataCheck')}</h2><p className="muted">{t('cnd.prd.dataCheckHelp')}</p>
            {d.outliers.length === 0 ? <p className="muted">{t('cnd.prd.noOutliers')}</p> : <ul>{d.outliers.map((o) => <li key={o.id}>{fmtDate(o.date)} · {o.site} · {o.activityCode}: {fmtQty(o.qty)} / {fmtQty(o.manDays)} = {t('cnd.prd.timesNorm', { n: o.timesNorm })} · <Link className="st-tab" to={`/site/dprs?id=${o.dprId}`}>{o.dprNo}</Link></li>)}</ul>}
          </section>
        </>
      )}
    </section>
  );
}
