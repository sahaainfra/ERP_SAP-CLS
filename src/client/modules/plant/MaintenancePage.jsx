import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { Region } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { Bars } from '../proc/AnaParts.jsx';
import { fmtDate, fmtQty, fmtRs, mt, pl } from './api.js';
import { ExportButton } from './PlantParts.jsx';
import { Related, useAddress } from './plant-cls.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Maintenance dashboard (part 17.05): services due and overdue, open job cards and breakdowns, MTBF and MTTR, the cost of the month and the warranty claims. Every tile opens the records behind it.
// P504: decision first. The tiles lead with what needs action (overdue services, critical ones, open breakdowns and those still without a job card), then the work open, then reliability and cost.
// The project is kept in the address (the server filters by project only, so no site is offered). MTBF and MTTR are the total row of the reliability table for the period the server works on (said
// with its dates), so the tiles and the table agree; with no failure or no closed repair a dash is shown and why, never a division by zero. Each figure has its unit; costs only for those who may
// see them; when the dashboard was read is shown.
const left = (t, r) => (r.leftUnit === 'DAYS' ? `${r.left} ${t('m.days')}` : `${fmtQty(r.left)} ${r.leftUnit === 'KM' ? 'km' : 'h'}`);
export default function MaintenancePage() {
  const t = useT('plant'); usePageTitle(t('m.dashTitle')); const session = useSession(); const perms = session.data?.permissions ?? [];
  const [f, set] = useAddress({ projectId: '' }); const scope = { projectId: f.projectId || undefined };
  const oq = useQuery({ queryKey: ['plant', 'options'], queryFn: pl.options, retry: false });
  const q = useQuery({ queryKey: ['plant', 'maint-dash', f.projectId], queryFn: () => mt.dashboard(scope), retry: false });
  const mq = useQuery({ queryKey: ['plant', 'maint-metrics', f.projectId], queryFn: () => mt.metrics(scope), retry: false, enabled: q.isSuccess });
  if (q.error?.status === 403) return <NoPermission what={t('m.dashTitle')} permission="plant.maint.report" />;
  const d = q.data; const x = d?.figures; const m = mq.data; const project = (oq.data?.projects ?? []).find((p) => String(p.id) === f.projectId);
  const hours = (v) => (v == null ? '—' : fmtQty(v));
  return (
    <section className="hr-cls bd-pages" aria-labelledby="md-h" data-testid="plant-maintenance"><PageHeader id="md-h" title={t('m.dashTitle')} subtitle={t('m.dashIntro')} />
      <Related t={t} links={[{ to: '/plant/pm-schedule', text: t('m.scheduleTitle'), testid: 'md-schedule' }, { to: '/plant/job-cards', text: t('m.jobsTitle'), testid: 'md-jobs' }, { to: '/plant/job-cards?new=1', text: t('m.newJob'), testid: 'md-new-job', show: perms.includes('plant.job_card.create') }, { to: '/plant/fleet-tower', text: t('t.towerTitle'), testid: 'md-tower', show: perms.includes('plant.fleet.view') }]} testid="md-related" />
      <form className="mdm-panel pr-form no-print" noValidate onSubmit={(e) => e.preventDefault()} aria-label={t('filters')} data-testid="md-filters"><div className="form-grid">
        <Field label={t('project')} name="projectId" error={null}><select id="md-project-i" value={f.projectId} onChange={(ev) => set('projectId', ev.target.value)} data-testid="md-project"><option value="">{t('allProjects')}</option>{(oq.data?.projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field></div>
        {f.projectId && <div className="pr-actions pr-big"><button type="button" className="btn" onClick={() => set('projectId', '')} data-testid="md-filters-clear">{t('clearFilters')}</button></div>}</form>
      {perms.includes('plant.job_card.export') && <div className="pr-actions pr-big no-print"><ExportButton query={{ kind: 'metrics', ...(f.projectId ? { projectId: f.projectId } : {}) }} name="maintenance-mtbf-mttr.csv" path="/maintenance/export" testId="md-export" /></div>}
      {q.isPending ? <Skeleton label={t('m.dashTitle')} rows={5} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : <>
        <AsOf query={q} t={t} testid="md-asof" />
        <p className="muted small" data-testid="md-scope">{project ? `${project.code} · ${project.name}` : t('allProjects')}{m ? ` · ${t('m.reliabilityPeriod', { from: fmtDate(m.from), to: fmtDate(m.to) })}` : ''}</p>
        <KpiRow testid="md-tiles" label={t('m.dashTitle')}>
          <KpiTile label={t('m.tile.overdue')} value={String(x.overdue)} tone={x.overdue ? 'error' : 'neutral'} to="/plant/pm-schedule?state=OVERDUE" testid="md-tile-overdue" valueTestid="md-tile-overdue-v" />
          <KpiTile label={t('m.tile.criticalOverdue')} value={String(x.criticalOverdue)} tone={x.criticalOverdue ? 'error' : 'neutral'} to="/plant/pm-schedule?state=OVERDUE" testid="md-tile-criticalOverdue" />
          <KpiTile label={t('m.tile.openBreakdowns')} value={String(x.openBreakdowns)} tone={x.breakdownsWithoutJob ? 'warning' : 'neutral'} to="/plant/logs?tab=breakdowns" testid="md-tile-openBreakdowns">{x.breakdownsWithoutJob > 0 && <span className="small">{t('m.withoutJob', { n: x.breakdownsWithoutJob })}</span>}</KpiTile>
          <KpiTile label={t('m.tile.due')} value={String(x.due)} tone={x.due ? 'warning' : 'neutral'} to="/plant/pm-schedule?state=DUE" testid="md-tile-due" valueTestid="md-tile-due-v" />
          <KpiTile label={t('m.tile.openJobs')} value={String(x.openJobs)} to="/plant/job-cards" testid="md-tile-openJobs" />
          <KpiTile label={t('m.tile.mtbf')} kind="time" value={hours(x.mtbf)} unit={x.mtbf == null ? undefined : 'h'} to="#mtbf" testid="md-tile-mtbf" valueTestid="md-tile-mtbf-v" />
          <KpiTile label={t('m.tile.mttr')} kind="time" value={hours(x.mttr)} unit={x.mttr == null ? undefined : 'h'} to="#mtbf" testid="md-tile-mttr" valueTestid="md-tile-mttr-v" />
          {d.canCosts && <KpiTile label={t('m.tile.monthCost')} value={x.monthCost == null ? '—' : fmtRs(x.monthCost)} to="/plant/job-cards" testid="md-tile-monthCost" />}
          <KpiTile label={t('m.tile.warranty')} value={String(x.warrantyOpen)} to="/plant/job-cards" testid="md-tile-warranty">{d.canCosts && x.warrantyAmount ? <span className="small">{fmtRs(x.warrantyAmount)}</span> : null}</KpiTile>
        </KpiRow>
        <p className="muted small" data-testid="md-basis">{t('m.reliabilityBasis')}</p>
        <section className="mdm-panel" aria-labelledby="md-due-h"><h2 id="md-due-h">{t('m.dueNow')}</h2>{d.due.length === 0 ? <p className="muted" data-testid="md-due-empty">{t('m.dueNone')}</p> :
          <Region label={t('m.dueNow')} testid="md-due-region"><table className="data-table" data-testid="md-due"><caption>{t('m.dueNow')}</caption><thead><tr><th scope="col">{t('assetCode')}</th><th scope="col">{t('m.task')}</th><th scope="col">{t('m.state')}</th><th scope="col" className="num">{t('m.left')}</th><th scope="col">{t('m.job')}</th></tr></thead><tbody>{d.due.map((r) => <tr key={r.id} data-testid="md-due-row" data-state={r.state}><th scope="row" data-label={t('assetCode')}><Link to={`/plant/equipment?id=${r.equipmentId}`}>{r.assetCode}</Link></th><td data-label={t('m.task')}>{r.task}{r.critical ? ` · ${t('m.critical')}` : ''}</td><td data-label={t('m.state')} className={r.state === 'OVERDUE' ? 'field-error' : undefined}>{t(`m.ps.${r.state}`)}</td><td className="num" data-label={t('m.left')}>{left(t, r)}</td><td data-label={t('m.job')}>{r.openJob ? <Link to={`/plant/job-cards?id=${r.openJob.id}`}>{r.openJob.docNo}</Link> : r.can.jobCard ? <Link to={`/plant/job-cards?new=1&equipmentId=${r.equipmentId}&pm=${r.id}`}>{t('m.raiseJob')}</Link> : '—'}</td></tr>)}</tbody></table></Region>}</section>
        {d.breakdowns.length > 0 && <section className="mdm-panel" aria-labelledby="md-bd-h"><h2 id="md-bd-h">{t('m.openBreakdowns')}</h2><Region label={t('m.openBreakdowns')} testid="md-bd-region"><table className="data-table" data-testid="md-breakdowns"><caption>{t('m.openBreakdowns')}</caption><thead><tr><th scope="col">{t('m.breakdown')}</th><th scope="col">{t('assetCode')}</th><th scope="col">{t('m.what')}</th><th scope="col" className="num">{t('m.age')}</th><th scope="col">{t('m.job')}</th></tr></thead><tbody>{d.breakdowns.map((b) => <tr key={b.id}><th scope="row" data-label={t('m.breakdown')}>{b.docNo}</th><td data-label={t('assetCode')}>{b.assetCode}</td><td data-label={t('m.what')}>{b.description}</td><td className="num" data-label={t('m.age')}>{t('f.ageDays', { n: b.ageDays })}</td><td data-label={t('m.job')}>{b.jobCard ?? <span className="field-error">{t('m.noJob')}</span>}</td></tr>)}</tbody></table></Region></section>}
        <section className="mdm-panel" aria-labelledby="md-open-h"><h2 id="md-open-h">{t('m.openJobs')}</h2>{d.open.length === 0 ? <p className="muted" data-testid="md-open-empty">{t('m.openNone')}</p> :
          <Region label={t('m.openJobs')} testid="md-open-region"><table className="data-table" data-testid="md-open"><caption>{t('m.openJobs')}</caption><thead><tr><th scope="col">{t('m.job')}</th><th scope="col">{t('assetCode')}</th><th scope="col">{t('m.type')}</th><th scope="col">{t('m.work')}</th><th scope="col">{t('m.opened')}</th></tr></thead><tbody>{d.open.map((r) => <tr key={r.id}><th scope="row" data-label={t('m.job')}><Link to={`/plant/job-cards?id=${r.id}`}>{r.docNo}</Link></th><td data-label={t('assetCode')}>{r.assetCode}</td><td data-label={t('m.type')}>{t(`m.jt.${r.type}`)}</td><td data-label={t('m.work')}>{t(`m.js.${r.jobStatus}`)} · {t(`rs.${r.status}`)}</td><td data-label={t('m.opened')}>{fmtDate(r.openedAt.slice(0, 10))}</td></tr>)}</tbody></table></Region>}</section>
        <section className="mdm-panel" id="mtbf" aria-labelledby="md-mtbf-h"><h2 id="md-mtbf-h">{t('m.mtbfTitle')}</h2>
          {mq.isPending ? <Skeleton label={t('m.mtbfTitle')} rows={3} /> : mq.isError ? <ErrorState error={mq.error} onRetry={mq.refetch} /> : m.rows.length === 0 ? <p className="muted" data-testid="md-mtbf-empty">{t('m.mtbfNone')}</p> : <>
            {m.chart.length > 0 && <Bars rows={m.chart} format={(n) => `${fmtQty(n)} h`} testId="md-bars" label={t('m.mtbfTitle')} />}
            <Region label={t('m.mtbfTitle')} testid="md-metrics-region"><table className="data-table" data-testid="md-metrics"><caption>{t('m.mtbfTitle')} · {fmtDate(m.from)} – {fmtDate(m.to)}</caption><thead><tr><th scope="col">{t('assetCode')}</th><th scope="col" className="num">{t('m.workingHrs')} (h)</th><th scope="col" className="num">{t('m.failures')}</th><th scope="col" className="num">{t('maintenance.mtbf')} (h)</th><th scope="col" className="num">{t('maintenance.mttr')} (h)</th><th scope="col" className="num">{t('m.downtime')} (h)</th>{m.canCosts && <th scope="col" className="num">{t('m.cost')}</th>}</tr></thead>
              <tbody>{m.rows.map((r) => <tr key={r.key} data-testid="md-metrics-row"><th scope="row" data-label={t('assetCode')}>{r.assetCode}</th><td className="num" data-label={t('m.workingHrs')}>{fmtQty(r.workingHrs)}</td><td className="num" data-label={t('m.failures')}>{r.failures}</td><td className="num" data-label={t('maintenance.mtbf')}>{hours(r.mtbf)}</td><td className="num" data-label={t('maintenance.mttr')}>{hours(r.mttr)}</td><td className="num" data-label={t('m.downtime')}>{fmtQty(r.downtimeHrs)}</td>{m.canCosts && <td className="num" data-label={t('m.cost')}>{r.cost == null ? '—' : fmtRs(r.cost)}</td>}</tr>)}</tbody>
              <tfoot><tr data-testid="md-metrics-total"><th scope="row">{t('l.total2')}</th><td className="num">{fmtQty(m.total.workingHrs)}</td><td className="num">{m.total.failures}</td><td className="num" data-testid="md-total-mtbf">{hours(m.total.mtbf)}</td><td className="num" data-testid="md-total-mttr">{hours(m.total.mttr)}</td><td className="num">{fmtQty(m.total.downtimeHrs)}</td>{m.canCosts && <td className="num">{m.total.cost == null ? '—' : fmtRs(m.total.cost)}</td>}</tr></tfoot></table></Region></>}</section></>}
    </section>
  );
}
