import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Link, usePageTitle } from '../core/pages/ui.jsx';
import { an, saveCsv } from './api.js';
import { Bars, ReportParams, ReportScope, useReportParams } from './AnaParts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { AsOf, useAct } from '../bd/cls.js';
import { Region } from '../site/records-parts.jsx';
import { Act, Related, Said } from './proc-parts.jsx';

// Procurement cycle time (part 15.10, FR-01, FR-02): the days from an approved requisition to an approved purchase order, the stages between, the distribution and the slowest orders.
// P442: the project and period are kept in the address and checked first (an end before the start is said, not asked for); the page says when it was read and the project and period the server
// used. The tiles say their unit (days) and a figure the server could not work out says so instead of a number; a stage no order went through says so; the distribution draws no bar for zero and
// its counts add up to the orders; the slowest orders say how many of all are listed and show each stage. The CSV names the period and says when it is ready. Every figure stays the server's.
export default function CycleTimePage() {
  const t = useT('proc'); usePageTitle(t('n.cycleTitle')); const act = useAct('proc');
  const p = useReportParams();
  const q = useQuery({ queryKey: ['proc', 'an-cycle', p.f], queryFn: () => an.cycle(p.f), enabled: p.ok, retry: false, placeholderData: (x) => x });
  if (q.error?.status === 403) return <NoPermission what={t('n.cycleTitle')} permission="proc.analytics.view" />;
  const head = <><PageHeader id="ct-h" title={t('n.cycleTitle')} subtitle={t('n.cycleLead')} />
    <Related t={t} links={[{ to: '/proc/dashboard', text: t('n.dashTitle'), testid: 'ct-dash' }, { to: '/proc/spend-analysis', text: t('n.spendTitle'), testid: 'ct-spend' }, { to: '/proc/procurement-compliance', text: t('n.complianceTitle'), testid: 'ct-compliance' }]} />
    <ReportParams t={t} p={p} label={t('n.cycleTitle')} fallback="ct-h" testid="ct-error" /></>;
  const d = q.data;
  if (!p.ok && !d) return <section className="hr-cls bd-pages" aria-labelledby="ct-h" data-testid="proc-ct">{head}</section>;
  if (q.isPending) return <Skeleton label={t('n.cycleTitle')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const day = (v) => (v == null ? '—' : `${v} ${t('n.days')}`);
  const tile = (id, label, v, extra = {}) => <KpiTile kind="time" label={label} value={day(v)} testid={`ct-${id}-tile`} valueTestid={`ct-${id}`} {...extra}>{v == null && <span className="muted small">{t('n.notWorkedOut')}</span>}{extra.hint && v != null && <span className="muted small">{extra.hint}</span>}</KpiTile>;
  const inDist = d.distribution.reduce((s, b) => s + (b.count ?? b.value ?? 0), 0);
  const stageCell = (v) => (v == null ? '—' : v);
  const file = `procurement-cycle-time-${d.period.from}-to-${d.period.to}.csv`;
  const exportCsv = () => act.run('csv', async () => saveCsv(file, [[t('n.record'), t('n.detail'), t('n.daysCol'), ...d.stages.filter((s) => s.key !== 'total').map((s) => s.label)], ...d.rows.map((r) => [r.docNo, r.label, r.days, r.prToRfq ?? '', r.rfqToCs ?? '', r.csToPo ?? ''])]), t('cls.fileReady'));
  return (
    <section className="hr-cls bd-pages" aria-labelledby="ct-h" data-testid="proc-ct">{head}
      <AsOf query={q} t={t} testid="ct-asof" />
      <ReportScope t={t} d={d} unit={false} testid="ct-scope" />
      {d.count === 0 ? <section aria-labelledby="ct-empty-h" data-testid="ct-empty"><h2 id="ct-empty-h">{t('n.emptyTitle')}</h2><p className="muted">{t('n.cycleEmptyBody')}</p><Related t={t} links={[{ to: '/proc/purchase-orders', text: t('n.openList'), testid: 'ct-empty-list' }]} testid="ct-empty-links" /></section>
        : <>
          <KpiRow label={t('n.cycleTitle')} testid="ct-tiles">
            {tile('avg', t('n.avg'), d.avgDays, { tone: d.avgDays == null ? 'neutral' : d.avgDays > d.target ? 'bad' : 'ok', hint: `${t('n.target')} ≤ ${d.target} ${t('n.days')}${d.avgDays > d.target ? ` · ${t('n.overTarget')}` : ` · ${t('n.withinTarget')}`}` })}
            {tile('median', t('n.median'), d.medianDays)}
            {tile('max', t('n.slowest'), d.maxDays)}
            <KpiTile kind="count" label={t('n.ordersTraced')} value={d.count} testid="ct-count-tile" valueTestid="ct-count" />
          </KpiRow>
          <Region label={t('n.stages')} testid="ct-stages-region"><table className="data-table" data-testid="ct-stages"><caption>{t('n.stages')}</caption><thead><tr><th scope="col">{t('n.stage')}</th><th scope="col" className="num">{t('n.avgDays')}</th></tr></thead>
            <tbody>{d.stages.map((s) => <tr key={s.key} data-testid="ct-stage"><th scope="row">{s.label}</th><td className="num">{s.avgDays ?? <span className="muted">{t('n.noStage')}</span>}</td></tr>)}</tbody></table></Region>
          <section className="mdm-panel" aria-labelledby="ct-dist-h"><h2 id="ct-dist-h">{t('n.cycleDistribution')}</h2>
            <p className="muted" data-testid="ct-dist-note">{t('n.distCounted', { n: inDist, of: d.count })}</p>
            <Bars rows={d.distribution} format={(v) => String(v)} testId="ct-dist" label={t('n.cycleDistribution')} /></section>
          <h2>{t('n.slowestOrders')}</h2>
          <p className="muted" data-testid="ct-rows-count">{t('n.listedOf', { n: d.rows.length, of: d.count })}</p>
          <Region label={t('n.slowestOrders')} testid="ct-rows-region"><table className="data-table" data-testid="ct-rows"><caption className="sr-only">{t('n.slowestOrders')}</caption>
            <thead><tr><th scope="col">{t('n.record')}</th><th scope="col">{t('n.detail')}</th><th scope="col" className="num">{t('n.daysCol')}</th><th scope="col" className="num">{t('n.prToRfq')}</th><th scope="col" className="num">{t('n.rfqToCs')}</th><th scope="col" className="num">{t('n.csToPo')}</th></tr></thead>
            <tbody>{d.rows.map((r) => <tr key={r.id} data-testid="ct-row"><th scope="row"><Link to={r.link}>{r.docNo}</Link></th><td>{r.label}</td><td className="num" data-testid="ct-row-days">{r.days}</td><td className="num">{stageCell(r.prToRfq)}</td><td className="num">{stageCell(r.rfqToCs)}</td><td className="num">{stageCell(r.csToPo)}</td></tr>)}</tbody></table></Region>
          <p className="muted small" data-testid="ct-dash-note">{t('n.stageDash')}</p>
          <Said t={t} act={act} fallback="ct-h" testid="ct" />
          <div className="pr-actions pr-big pr-form no-print"><Act t={t} act={act} k="csv" label={t('n.exportCsv')} onClick={exportCsv} testid="ct-export" /></div>
        </>}
    </section>
  );
}
