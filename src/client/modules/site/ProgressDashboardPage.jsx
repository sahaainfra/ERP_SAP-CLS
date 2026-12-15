import { DashboardFilters, RangePresets } from '../../platform/dashboard/DashboardTools.jsx';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import Chart from '../../platform/charts/Chart.jsx';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Link, Tile, usePageTitle } from '../core/pages/ui.jsx';
import { fmtDate, fmtPct, fmtRatio, fmtRs, st, today } from './api.js';
import { ProjectDay, useProjects } from './progress-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { Region, useAddressParams } from './records-parts.jsx';
import './site-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow } from '../../platform/design/Kpi.jsx';

// Progress Dashboard (part 14.05, FR-05, FR-06): physical progress planned against actual and forecast, the schedule and cost performance indexes, the S-curves (physical and financial), the variance of each WBS node
// and the milestones. Every tile and row opens the report behind it; money is shown only to those who may see it.
// P399: the project, the day and the curve shown in the address (a reload, a shared link and Back show the same); "Read on … at …" (India time) with Refresh; the decision figures first; the S-curve's
// exact values in a table beside the chart, with its unit; the WBS and milestones with row headers in labelled regions, the WBS levels indented by class; a day after today not asked for. Each figure,
// index and threshold stays the server's.
const tone = (v, limit) => (v == null ? 'neutral' : v >= limit ? 'success' : v >= limit - 0.1 ? 'warning' : 'danger');
export default function ProgressDashboardPage() {
  const t = useT('site'); usePageTitle(t('cnd.prg.title'));
  const [p, setP] = useAddressParams({ projectId: '', asOf: today(), mode: 'physical' });
  const projectId = Number(p.projectId) || null; const asOf = p.asOf > today() ? today() : p.asOf; const mode = p.mode === 'financial' ? 'financial' : 'physical';
  const pq = useProjects();
  const q = useQuery({ queryKey: ['site', 'prg-dashboard', projectId, asOf], queryFn: () => st.prgDashboard(`projectId=${projectId}&asOf=${asOf}`), enabled: Boolean(projectId), retry: false });
  if (pq.error?.status === 403 || q.error?.status === 403) return <NoPermission what={t('cnd.prg.title')} permission="site.period.view" />;
  const d = q.data; const base = `projectId=${projectId}&asOf=${asOf}`; const fin = mode === 'financial' && Boolean(d?.canSeeCost) && Boolean(d?.curve?.planned?.financial);
  const curve = d && (() => { const c = d.curve; const useFin = fin; const pick = (o) => (useFin ? o.financial : o.physical); return { categories: c.dates.map((x) => x.slice(2)), dates: c.dates, series: useFin && c.actualCost ? [{ name: t('cnd.prg.pv'), values: c.planned.financial }, { name: t('cnd.prg.ev'), values: c.earned.financial }, { name: t('cnd.prg.ac'), values: c.actualCost.financial }, { name: t('cnd.prg.forecast'), values: c.forecast.financial }] // PACK-20: PV, EV and AC on one curve
    : [{ name: t('cnd.prg.planned'), values: pick(c.planned) }, { name: t('cnd.prg.actual'), values: pick(c.actual) }, { name: t('cnd.prg.forecast'), values: pick(c.forecast) }] }; })();
  const unit = fin ? '₹' : '%'; const val = (v) => (v == null ? '—' : fin ? fmtRs(v) : fmtPct(v));
  const project = (pq.data ?? []).find((x) => x.id === projectId);
  return (
    <section className="hr-cls bd-pages db-detail" aria-labelledby="prg-h" data-testid="site-progress">
      <PageHeader id="prg-h" title={t('cnd.prg.title')} />
      <DashboardFilters>
        <RangePresets precision="day" from={asOf} to={asOf} onChange={({ from }) => setP({ asOf: from })} />
        <ProjectDay projectId={projectId} asOf={asOf} onProject={(v) => setP({ projectId: v ?? '' })} onAsOf={(v) => setP({ asOf: v })} max={today()} />
      </DashboardFilters>
      {pq.isSuccess && (pq.data ?? []).length === 0 && <p className="muted" data-testid="prg-no-projects">{t('cnd.prg.noProjects')}</p>}
      {q.isPending && projectId && <Skeleton label={t('cnd.prg.title')} rows={6} />}
      {q.isError && q.error?.status !== 403 && <ErrorState error={q.error} onRetry={q.refetch} />}
      {d && (
        <>
          <p className="muted" data-testid="prg-basis">{project ? `${project.code} · ` : ''}{t('cnd.prg.basis', { s: d.schedule.docNo, b: d.baseline?.docNo ?? t('cnd.prg.noBaseline'), d: fmtDate(d.asOf) })}{d.baselineMissing && <> · <strong>{t('cnd.prg.baselineMissing')}</strong></>}</p>
          <AsOf query={q} t={t} testid="prg-read" />
          <KpiRow data-testid="prg-tiles">
            <Tile label={t('cnd.prg.physical')} value={fmtPct(d.project.physical)} to={`/site/progress-report?${base}`} testId="prg-physical" />
            <Tile label={t('cnd.prg.planned')} value={fmtPct(d.project.planned)} to={`/site/progress-report?${base}`} testId="prg-planned" />
            <Tile label={t('cnd.prg.spi')} value={fmtRatio(d.project.spi)} status={tone(d.project.spi, d.spiLimit)} hint={t('cnd.prg.target', { n: fmtRatio(d.spiLimit) })} to={`/site/progress-report?${base}`} testId="prg-spi" />
            <Tile label={t('cnd.prg.finish')} value={d.project.forecastFinish ? fmtDate(d.project.forecastFinish) : '—'} hint={t('cnd.prg.baselineFinish', { d: d.project.baselineFinish ? fmtDate(d.project.baselineFinish) : '—' })} testId="prg-finish" />
            {d.canSeeCost && <Tile label={t('cnd.prg.cpi')} value={fmtRatio(d.project.cpi)} status={tone(d.project.cpi, 1)} testId="prg-cpi" />}
            {d.canSeeCost && <Tile label={t('cnd.prg.sv')} value={fmtRs(d.project.sv)} status={d.project.sv < 0 ? 'danger' : 'success'} testId="prg-sv" />}
            {d.canSeeCost && <Tile label={t('cnd.prg.cv')} value={fmtRs(d.project.cv)} status={d.project.cv == null ? 'neutral' : d.project.cv < 0 ? 'danger' : 'success'} testId="prg-cv" />}
            {d.canSeeCost && <Tile label={t('cnd.prg.eac')} value={fmtRs(d.project.eac)} hint={`BAC ${fmtRs(d.project.bac)}`} testId="prg-eac" />}
          </KpiRow>
          <section className="mdm-panel" aria-labelledby="prg-curve-h" data-testid="prg-curve-panel"><h2 id="prg-curve-h">{t('cnd.prg.scurve')} ({unit})</h2>
            <div className="actions-row no-print st-row-actions" role="group" aria-label={t('cnd.prg.mode')}>
              <button type="button" className={`btn ${mode === 'physical' ? 'btn-primary' : ''}`} aria-pressed={mode === 'physical'} onClick={() => setP({ mode: 'physical' })} data-testid="prg-mode-physical">{t('cnd.prg.physical')}</button>
              {d.canSeeCost && <button type="button" className={`btn ${mode === 'financial' ? 'btn-primary' : ''}`} aria-pressed={mode === 'financial'} onClick={() => setP({ mode: 'financial' })} data-testid="prg-mode-financial">{t('cnd.prg.financial')}</button>}
            </div>
            <Chart type="line" data={{ categories: curve.categories, series: curve.series }} title={`${t('cnd.prg.scurve')} (${unit})`} />
            <details className="st-values" data-testid="prg-curve-values"><summary className="st-summary">{t('prg.values', { u: unit })}</summary>
              <Region label={t('prg.values', { u: unit })}><table className="data-table"><caption className="sr-only">{t('prg.values', { u: unit })}</caption>
                <thead><tr><th scope="col">{t('f.date')}</th>{curve.series.map((s) => <th scope="col" key={s.name} className="num">{s.name}</th>)}</tr></thead>
                <tbody>{curve.dates.map((x, i) => <tr key={x} data-testid="prg-curve-row"><th scope="row">{fmtDate(x)}</th>{curve.series.map((s) => <td key={s.name} className="num">{val(s.values[i])}</td>)}</tr>)}</tbody></table></Region>
            </details>
          </section>
          <section className="mdm-panel" aria-labelledby="prg-exc-h" data-testid="prg-exceptions"><h2 id="prg-exc-h">{t('cnd.prg.exceptions')}</h2>
            {d.exceptions.length === 0 ? <p className="muted">{t('cnd.prg.noExceptions')}</p> : <ul>{d.exceptions.map((x, i) => <li key={i} data-testid="prg-exception"><StatusBadge status="OVERDUE" label={t(`cnd.prg.x.${x.kind}`)} /> {x.code} {x.name}{x.spi != null ? ` · SPI ${fmtRatio(x.spi)}` : ''}{x.slipDays != null ? ` · ${t('cnd.prg.slip', { n: x.slipDays })}` : ''}{x.kind !== 'MILESTONE_LATE' && <> · <Link to={`/site/progress-report?${base}`} aria-label={t('prg.openOf', { c: x.code })}>{t('cnd.prg.open')}</Link></>}</li>)}</ul>}
          </section>
          <section className="mdm-panel" aria-labelledby="prg-pend-h" data-testid="prg-pending"><h2 id="prg-pend-h">{t('cnd.prg.pending')}</h2>
            {d.pending.length === 0 ? <p className="muted">{t('cnd.prg.nonePending')}</p> : <ul>{d.pending.map((x) => <li key={x.id}><Link to={`/site/periods?id=${x.id}`}>{x.docNo}</Link> · {t(`cnd.prg.pa.${x.action}`)}</li>)}</ul>}
            {d.lastClosed && <p className="muted">{t('cnd.prg.lastClosed')}: <Link to={`/site/periods?id=${d.lastClosed.id}`}>{d.lastClosed.docNo}</Link> ({fmtDate(d.lastClosed.periodEnd)}) · {fmtPct(d.lastClosed.physical)} / {fmtPct(d.lastClosed.planned)}{d.lastClosed.spi != null ? ` · SPI ${fmtRatio(d.lastClosed.spi)}` : ''}</p>}
          </section>
          <section className="mdm-panel" aria-labelledby="prg-wbs-h" data-testid="prg-wbs"><h2 id="prg-wbs-h">{t('cnd.prg.byWbs')}</h2>
            {d.wbs.length === 0 ? <p className="muted">{t('prg.noWbs')}</p> : <Region label={t('cnd.prg.byWbs')}><table className="data-table"><caption className="sr-only">{t('cnd.prg.byWbs')}</caption><thead><tr><th scope="col">{t('cnd.prg.wbs')}</th><th scope="col" className="num">{t('cnd.prg.planned')}</th><th scope="col" className="num">{t('cnd.prg.actual')}</th><th scope="col" className="num">{t('cnd.prg.variance')}</th><th scope="col" className="num">{t('progressDashboard.spi')}</th></tr></thead>
              <tbody>{d.wbs.map((n) => <tr key={n.id} data-testid="prg-wbs-row" data-behind={n.behind ? '1' : undefined}><th scope="row" className="st-indent" style={{ '--st-level': n.level }}><Link to={`/site/progress-report?${base}&wbsId=${n.id}`}>{n.code} {n.name}</Link></th><td className="num">{fmtPct(n.planned)}</td><td className="num">{fmtPct(n.physical)}</td><td className="num">{n.behind ? <StatusBadge status="OVERDUE" label={fmtPct(-n.varianceBehind || 0)} /> : fmtPct(-n.varianceBehind || 0)}</td><td className="num">{fmtRatio(n.spi)}</td></tr>)}</tbody></table></Region>}
          </section>
          <section className="mdm-panel" aria-labelledby="prg-ms-h" data-testid="prg-milestones"><h2 id="prg-ms-h">{t('cnd.prg.milestones')}</h2>
            {d.milestones.length === 0 ? <p className="muted">{t('cnd.prg.noMilestones')}</p> : <Region label={t('cnd.prg.milestones')}><table className="data-table"><caption className="sr-only">{t('cnd.prg.milestones')}</caption><thead><tr><th scope="col">{t('cnd.prg.activity')}</th><th scope="col">{t('cnd.prg.baselineDate')}</th><th scope="col">{t('cnd.prg.forecastDate')}</th><th scope="col">{t('cnd.prg.achieved')}</th><th scope="col" className="num">{t('cnd.prg.slipCol')}</th></tr></thead>
              <tbody>{d.milestones.map((m) => <tr key={m.code} data-testid="prg-milestone-row"><th scope="row">{m.code} {m.name}</th><td>{m.baselineFinish ? fmtDate(m.baselineFinish) : '—'}</td><td>{m.forecastFinish ? fmtDate(m.forecastFinish) : '—'}</td><td>{m.actualFinish ? fmtDate(m.actualFinish) : '—'}</td><td className="num">{m.slipDays ?? '—'}</td></tr>)}</tbody></table></Region>}
          </section>
        </>
      )}
    </section>
  );
}
