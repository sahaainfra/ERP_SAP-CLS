import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { an, fmtDate, fmtRs } from './api.js';
import { Bars } from './AnaParts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { Card, CardGrid } from '../../platform/design/Card.jsx';
import OverviewSwitch from '../../platform/dashboard/OverviewSwitch.jsx';
import { AsOf } from '../bd/cls.js';
import { Region, Summary, mineOf, useAddressParams } from '../site/records-parts.jsx';
import { Related } from './proc-parts.jsx';

// Procurement dashboard (part 15.10, FR-01 to FR-04): the open requisitions, cycle time, orders waiting, overdue deliveries, spend, savings, single-source and emergency shares and open control exceptions; charts of spend and concentration; the four work queues.
// Every tile opens the records it counts; the figures are worked out by the server from live procurement data inside the data scope of the person.
// P440: the project, the period and the tile whose records are open are kept in the address, so a reload or Back shows the same view, and switching the project or period moves the tiles, the records
// and the charts together; the page says when it was read and what it shows (project or all, the period). A period whose end is before its start is said and not asked for. Each tile's records say how
// many of its count are listed; a figure the server could not work out shows "—" and "not worked out", apart from a zero; each chart gives its exact values and says when it has nothing, and a
// project or period with no spend says so once. Every figure stays the server's.
const rs = (paise) => fmtRs((paise ?? 0) / 100);
const trend = (t, p) => (p == null ? null : <span className="muted small" data-testid="an-trend"> {p > 0 ? '▲' : p < 0 ? '▼' : '■'} {Math.abs(p)}% {t('n.vsPrevious')}</span>);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function ProcDashboardPageClassic() {
  const t = useT('proc'); usePageTitle(t('n.dashTitle'));
  const [a, setA] = useAddressParams({ projectId: '', from: '', to: '', drill: '' });
  const bad = {};
  if (a.from && !DAY.test(a.from)) bad.from = 'date';
  if (a.to && !DAY.test(a.to)) bad.to = 'date';
  if (!bad.from && !bad.to && a.from && a.to && a.to < a.from) bad.to = 'toBeforeFrom';
  const ok = Object.keys(bad).length === 0; const f = { projectId: a.projectId, from: a.from, to: a.to };
  const pq = useQuery({ queryKey: ['proc', 'an-projects'], queryFn: an.projects, retry: false });
  const q = useQuery({ queryKey: ['proc', 'an-dash', f], queryFn: () => an.dashboard(f), retry: false, enabled: ok, placeholderData: (x) => x }); const tq = useQuery({ queryKey: ['proc', 'an-tasks'], queryFn: an.myTasks, retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('n.dashTitle')} permission="proc.analytics.view" />;
  const params = (
    <form className="mdm-panel no-print pr-form" onSubmit={(e) => e.preventDefault()} aria-label={t('n.dashTitle')} data-testid="an-params"><div className="form-grid">
      <Field label={t('x.project')} name="projectId"><select id="an-project-i" value={a.projectId} onChange={(ev) => setA({ projectId: ev.target.value, drill: '' })} data-testid="an-project"><option value="">{t('n.allProjects')}</option>{(pq.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}</select></Field>
      <Field label={t('n.from')} name="from" error={ok ? null : mineOf(t, bad)}><input id="an-from-i" type="date" value={a.from} onChange={(ev) => setA({ from: ev.target.value, drill: '' })} data-testid="an-from" /></Field>
      <Field label={t('n.to')} name="to" error={ok ? null : mineOf(t, bad)}><input id="an-to-i" type="date" value={a.to} onChange={(ev) => setA({ to: ev.target.value, drill: '' })} data-testid="an-to" /></Field></div>
      {!ok && <Summary t={t} error={mineOf(t, bad)} fieldOf={{ from: ['an-from-i', t('n.from')], to: ['an-to-i', t('n.to')] }} fallback="pd-h" testid="pd-error" />}</form>
  );
  if (!ok && !q.data) return <section className="hr-cls bd-pages" aria-labelledby="pd-h" data-testid="proc-pd"><PageHeader id="pd-h" title={t('n.dashTitle')} subtitle={t('n.dashIntro')} />{params}</section>;
  if (q.isPending) return <Skeleton label={t('n.dashTitle')} rows={5} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const k = d.kpis;
  const tiles = [
    ['openPrs', t('n.openPrs'), k.openPrs.count, 'count', 'neutral', `${rs(k.openPrs.value)} · ${t('n.oldest', { n: k.openPrs.oldestDays })}`, k.openPrs.records, '/proc/requisitions'],
    ['cycle', t('n.cycle'), k.cycleTime.avgDays == null ? null : `${k.cycleTime.avgDays} ${t('n.days')}`, 'time', k.cycleTime.status, `${t('n.target')} ≤ ${k.cycleTime.target} ${t('n.days')}`, null, '/proc/cycle-time', trend(t, k.cycleTime.changePct)],
    ['pending', t('n.posPending'), k.posPending.count, 'count', 'neutral', rs(k.posPending.value), k.posPending.records, '/proc/purchase-orders'],
    ['overdue', t('n.overdue'), k.overdueDeliveries.count, 'count', k.overdueDeliveries.count ? 'bad' : 'ok', t('n.maxLate', { n: k.overdueDeliveries.maxDays }), k.overdueDeliveries.records, '/proc/po-tracker'],
    ['spendMonth', t('n.spendMonth'), rs(k.spendMonth.value), 'money', 'neutral', `${k.spendMonth.count} ${t('n.orders')}`, null, '/proc/spend-analysis', trend(t, k.spendMonth.changePct)],
    ['spendFy', t('n.spendFy'), rs(k.spendFy.value), 'money', 'neutral', `${k.spendFy.count} ${t('n.orders')}`, null, '/proc/spend-analysis'],
    ['savings', t('n.savingsBudget'), k.savingsVsBudget.pct == null ? null : `${k.savingsVsBudget.pct}%`, 'percent', k.savingsVsBudget.status, `${rs(k.savingsVsBudget.value)} · ${t('n.target')} ≥ ${k.savingsVsBudget.target}%`, null, '/proc/comparative-statements'],
    ['savingsL2', t('n.savingsL2'), k.savingsVsL2.pct == null ? null : `${k.savingsVsL2.pct}%`, 'percent', 'neutral', rs(k.savingsVsL2.value), null, '/proc/comparative-statements'],
    ['single', t('n.singleSource'), k.singleSource.pct == null ? null : `${k.singleSource.pct}%`, 'percent', k.singleSource.status, `${k.singleSource.count}/${k.singleSource.total} · ${t('n.target')} ≤ ${k.singleSource.target}%`, k.singleSource.records, '/proc/procurement-compliance'],
    ['emergency', t('n.emergency'), k.emergency.pct == null ? null : `${k.emergency.pct}%`, 'percent', k.emergency.status, `${k.emergency.count}/${k.emergency.total} · ${t('n.target')} ≤ ${k.emergency.target}%`, k.emergency.records, '/proc/procurement-compliance'],
    ['exceptions', t('n.exceptions'), k.controlExceptions.visible ? k.controlExceptions.open : null, 'risk', k.controlExceptions.visible && k.controlExceptions.open ? 'bad' : 'neutral', k.controlExceptions.visible ? k.controlExceptions.byControl.map((c) => `${c.code}: ${c.count}`).join(' · ') || t('n.none') : t('n.companyOnly'), null, '/proc/procurement-compliance'],
  ];
  const shown = tiles.find((x) => x[0] === a.drill);
  const project = (pq.data ?? []).find((p) => String(p.id) === a.projectId);
  const chart = (rows, testId, label, format = rs) => (rows.length === 0 ? <p className="muted" data-testid={`${testId}-none`}>{t('n.chartNone')}</p> : <Bars rows={rows} format={format} testId={testId} label={label} />);
  return (
    <section className="hr-cls bd-pages" aria-labelledby="pd-h" data-testid="proc-pd"><PageHeader id="pd-h" title={<>{t('n.dashTitle')}{d.project ? ` · ${d.project.code}` : ''}</>} subtitle={t('n.dashIntro')} />
      {params}
      <Related t={t} links={[{ to: '/approvals', text: `${t('n.myActions')}${tq.data != null ? ` (${tq.data})` : ''}`, testid: 'pd-approvals' }, { to: '/proc/spend-analysis', text: t('n.spendTitle'), testid: 'pd-spend' }, { to: '/proc/cycle-time', text: t('n.cycleTitle'), testid: 'pd-cycle-link' }, { to: '/proc/procurement-compliance', text: t('n.complianceTitle'), testid: 'pd-compliance' }]} />
      <AsOf query={q} t={t} testid="pd-asof" />
      <p className="muted" data-testid="pd-scope">{project ? `${project.code} · ${project.name}` : t('n.allProjects')} · {fmtDate(d.period.from)} – {fmtDate(d.period.to)}</p>
      <KpiRow label={t('n.dashTitle')} testid="pd-tiles">{tiles.map(([id, label, value, kind, status, hint, records, , tr]) => (
        <div key={id} className="tile-wrap" data-testid={`pd-tile-${id}`}><KpiTile kind={kind} tone={status} label={label} value={value ?? '—'} testid={`pd-${id}-tile`} valueTestid={`pd-${id}`}><span className="muted small">{value == null ? t('n.notWorkedOut') : hint}</span>{tr}</KpiTile>
          {records && <button type="button" className="btn" onClick={() => setA({ drill: a.drill === id ? '' : id })} aria-expanded={a.drill === id} aria-controls="pd-drill" data-testid={`pd-open-${id}`}>{t('n.records')}</button>}</div>))}</KpiRow>
      {shown && <section className="mdm-panel" id="pd-drill" aria-labelledby="pd-drill-h" data-testid="pd-drill"><h2 id="pd-drill-h">{shown[1]}</h2>
        <p className="muted" data-testid="pd-drill-count">{t('n.listedOf', { n: shown[6]?.length ?? 0, of: typeof shown[2] === 'number' ? shown[2] : shown[6]?.length ?? 0 })}</p>
        {shown[6]?.length ? <Region label={shown[1]} testid="pd-drill-region"><table className="data-table"><caption className="sr-only">{shown[1]}</caption><thead><tr><th scope="col">{t('n.record')}</th><th scope="col">{t('n.detail')}</th><th scope="col" className="num">{t('n.value')}</th></tr></thead><tbody>{shown[6].map((r) => <tr key={r.id} data-testid="pd-drill-row"><th scope="row"><Link to={r.link}>{r.docNo}</Link></th><td>{r.label}{r.ageDays != null ? ` · ${r.ageDays} ${t('n.days')}` : ''}{r.daysLate != null ? ` · ${r.daysLate} ${t('n.daysLate')}` : ''}</td><td className="num">{r.value == null ? '' : rs(r.value)}</td></tr>)}</tbody></table></Region> : <p className="muted" data-testid="pd-drill-none">{t('n.noRecordsHere')}</p>}
        <Related t={t} links={[{ to: shown[7], text: t('n.openList'), testid: 'pd-drill-list' }]} testid="pd-drill-links" /></section>}
      <h2>{t('n.queues')}</h2>
      <CardGrid testid="pd-queues">{Object.entries(d.queues).map(([id, qu]) => <Card key={id} level={3} title={qu.label} subtitle={<><strong data-testid={`pd-queue-${id}-count`}>{qu.count}</strong> · {rs(qu.value)}</>} count={qu.count > qu.records.length ? { shown: qu.records.length, total: qu.count } : null} footer={<Link to={qu.route}>{t('n.openList')} ›</Link>} data-testid={`pd-queue-${id}`}>
        {qu.records.length === 0 ? <p className="muted">{t('n.queueEmpty')}</p> : <ul>{qu.records.map((r) => <li key={r.id}><Link to={r.link}>{r.docNo}</Link> <span className="muted">{r.label}{r.ageDays != null ? ` · ${r.ageDays} ${t('n.days')}` : ''}</span></li>)}</ul>}</Card>)}</CardGrid>
      <h2>{t('n.charts')}</h2>
      {d.charts.byCategory.rows.length === 0 && <div data-testid="pd-empty"><p className="muted">{t('n.emptyBody')}</p></div>}
      <p className="muted" data-testid="pd-charts-note">{t('n.chartsExact')}</p>
      <div className="ui-card-grid" data-testid="pd-charts">
        <div className="mdm-panel"><h3>{t('n.byCategory')}</h3>{chart(d.charts.byCategory.rows.slice(0, 8), 'pd-cat', t('n.byCategory'))}</div>
        <div className="mdm-panel"><h3>{t('n.byVendor')}</h3>{chart(d.charts.byVendor.rows, 'pd-vendor', t('n.byVendor'))}{d.charts.byVendor.rows.length > 0 && <p className="muted" data-testid="pd-concentration">{t('n.concentration', { hhi: d.charts.concentration.hhi, top5: d.charts.concentration.top5Pct })}</p>}</div>
        <div className="mdm-panel"><h3>{t('n.byProject')}</h3>{chart(d.charts.byProject.rows.slice(0, 8), 'pd-project', t('n.byProject'))}</div>
        <div className="mdm-panel"><h3>{t('n.trend')}</h3>{chart(d.charts.trend.rows, 'pd-trend', t('n.trend'))}</div>
        <div className="mdm-panel"><h3>{t('n.cycleDistribution')}</h3>{chart(d.charts.cycleDistribution, 'pd-dist', t('n.cycleDistribution'), (v) => String(v))}</div>
      </div>
    </section>
  );
}

/** With ff.ui.p16605 the overview page of cards (part 166.5), else the page as it was. */
export default function ProcDashboardPage() {
  return <OverviewSwitch code="ov-proc" heading="Procurement Dashboard" intro="Spend, open requisitions, late deliveries, savings and the work queues, from the procurement analytics service." Classic={ProcDashboardPageClassic} />;
}
