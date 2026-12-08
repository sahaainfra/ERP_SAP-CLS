import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { an, fmtDate, fmtRs, saveCsv } from './api.js';
import { Bars, ReportParams, ReportScope, useReportParams } from './AnaParts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { AsOf, useAct } from '../bd/cls.js';
import { Region } from '../site/records-parts.jsx';
import { Act, Related, Said } from './proc-parts.jsx';

// Spend analysis (part 15.10, FR-02, FR-04): the value of approved purchase orders by category, vendor, project or month in a period, with the share of each row, the orders behind it and a CSV export.
// P441: the project, period, grouping and the row whose orders are open are kept in the address, so a reload or Back shows the same; a period that ends before it starts is said and not asked for
// (the last figures stay); the page says when it was read, the project (or all) and period the server used and that amounts are in rupees. The table's rows are named by their row header, the foot
// adds the rows up again against the server's total, and the orders behind a row say how many of the row's count are listed (an empty one is said). The CSV names the period and says when it is
// ready. Every figure stays the server's.
const rs = (paise) => fmtRs((paise ?? 0) / 100);
const GROUPS = ['category', 'vendor', 'project', 'month'];

export default function SpendAnalysisPage() {
  const t = useT('proc'); usePageTitle(t('n.spendTitle')); const act = useAct('proc');
  const p = useReportParams({ groupBy: 'category', pick: '' }); const { a, setA } = p;
  const groupBy = GROUPS.includes(a.groupBy) ? a.groupBy : 'category';
  const q = useQuery({ queryKey: ['proc', 'an-spend', p.f, groupBy], queryFn: () => an.spend({ ...p.f, groupBy }), enabled: p.ok, retry: false, placeholderData: (x) => x });
  const d = q.data; const row = a.pick && d ? d.rows.find((r) => String(r.key) === a.pick) : null;
  const dq = useQuery({ queryKey: ['proc', 'an-spend-detail', p.f, groupBy, a.pick], queryFn: () => an.spendDetail({ ...p.f, groupBy, key: a.pick }), enabled: p.ok && Boolean(row), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('n.spendTitle')} permission="proc.analytics.view" />;
  const head = <><PageHeader id="sp-h" title={t('n.spendTitle')} subtitle={t('n.spendLead')} />
    <Related t={t} links={[{ to: '/proc/dashboard', text: t('n.dashTitle'), testid: 'sp-dash' }, { to: '/proc/purchase-orders', text: t('n.openList'), testid: 'sp-pos' }, { to: '/proc/cycle-time', text: t('n.cycleTitle'), testid: 'sp-cycle' }, { to: '/proc/procurement-compliance', text: t('n.complianceTitle'), testid: 'sp-compliance' }]} />
    <ReportParams t={t} p={p} label={t('n.spendTitle')} reset={{ pick: '' }} fallback="sp-h" testid="sp-error">
      <Field label={t('n.groupBy')} name="groupBy"><select id="sp-group-i" value={groupBy} onChange={(ev) => setA({ groupBy: ev.target.value, pick: '' })} data-testid="sp-group">{GROUPS.map((g) => <option key={g} value={g}>{t(`n.g.${g}`)}</option>)}</select></Field>
    </ReportParams></>;
  if (!p.ok && !d) return <section className="hr-cls bd-pages" aria-labelledby="sp-h" data-testid="proc-sp">{head}</section>;
  if (q.isPending) return <Skeleton label={t('n.spendTitle')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const label = t(`n.g.${groupBy}`); const orders = d.rows.reduce((s, r) => s + r.count, 0); const sum = d.rows.reduce((s, r) => s + r.value, 0);
  const file = `spend-by-${groupBy}-${d.period.from}-to-${d.period.to}.csv`;
  const exportCsv = () => act.run('csv', async () => saveCsv(file, [[label, t('n.orders'), t('n.spendRs'), t('n.sharePct')], ...d.rows.map((r) => [r.label, r.count, r.value / 100, r.sharePct ?? '']), [t('n.total'), orders, d.total / 100, '']]), t('cls.fileReady'));
  const listed = dq.data?.rows ?? [];
  return (
    <section className="hr-cls bd-pages" aria-labelledby="sp-h" data-testid="proc-sp">{head}
      <AsOf query={q} t={t} testid="sp-asof" />
      <ReportScope t={t} d={d} testid="sp-scope" />
      {d.rows.length === 0 ? <section aria-labelledby="sp-empty-h" data-testid="sp-empty"><h2 id="sp-empty-h">{t('n.emptyTitle')}</h2><p className="muted">{t('n.spendEmptyBody')}</p><Related t={t} links={[{ to: '/proc/purchase-orders', text: t('n.openList'), testid: 'sp-empty-list' }]} testid="sp-empty-links" /></section>
        : <>
          <h2>{t('n.spendBy', { by: label.toLowerCase() })}</h2>
          <p className="muted" data-testid="sp-chart-note">{t('n.chartsExact')}{d.rows.length > 12 ? ` ${t('n.chartTop', { n: 12, of: d.rows.length })}` : ''}</p>
          <Bars rows={d.rows.slice(0, 12)} format={rs} testId="sp-bars" label={label} />
          <Region label={label} testid="sp-region"><table className="data-table" data-testid="sp-table"><caption>{t('n.spendBy', { by: label.toLowerCase() })}</caption>
            <thead><tr><th scope="col">{label}</th><th scope="col" className="num">{t('n.orders')}</th><th scope="col" className="num">{t('n.spendRs')}</th><th scope="col" className="num">{t('n.sharePct')}</th><th scope="col"><span className="sr-only">{t('n.records')}</span></th></tr></thead>
            <tbody>{d.rows.map((r) => { const open = String(r.key) === a.pick; return <tr key={r.key} data-testid="sp-row" className={open ? 'pr-selected' : undefined}><th scope="row">{r.label}</th><td className="num">{r.count}</td><td className="num" data-testid="sp-value">{rs(r.value)}</td><td className="num">{r.sharePct == null ? '—' : `${r.sharePct}%`}</td>
              <td><button type="button" className="btn" onClick={() => setA({ pick: open ? '' : String(r.key) })} aria-expanded={open} aria-controls="sp-detail" aria-label={`${t('n.records')}: ${r.label}`} data-testid="sp-open">{t('n.records')}</button></td></tr>; })}</tbody>
            <tfoot><tr><th scope="row">{t('n.total')}</th><td className="num" data-testid="sp-orders">{orders}</td><td className="num" data-testid="sp-total">{rs(d.total)}</td><td /><td /></tr></tfoot></table></Region>
          {sum !== d.total && <p className="field-error" role="alert" data-testid="sp-mismatch">{t('n.totalMismatch', { rows: rs(sum), total: rs(d.total) })}</p>}
          {d.concentration && <p className="muted" data-testid="sp-concentration">{t('n.concentration', { hhi: d.concentration.hhi, top5: d.concentration.top5Pct })}</p>}
          {row && <section className="mdm-panel" id="sp-detail" aria-labelledby="sp-detail-h" data-testid="sp-detail"><h2 id="sp-detail-h">{t('n.ordersBehind')} · {row.label}</h2>
            {dq.isPending ? <Skeleton label={t('n.records')} rows={2} /> : dq.isError ? <ErrorState error={dq.error} onRetry={dq.refetch} /> : <>
              <p className="muted" data-testid="sp-detail-count">{t('n.listedOf', { n: listed.length, of: row.count })}</p>
              {listed.length === 0 ? <p className="muted" data-testid="sp-detail-none">{t('n.noRecordsHere')}</p>
                : <Region label={`${t('n.ordersBehind')} · ${row.label}`} testid="sp-detail-region"><table className="data-table"><caption className="sr-only">{t('n.ordersBehind')} · {row.label}</caption><thead><tr><th scope="col">{t('n.record')}</th><th scope="col">{t('n.detail')}</th><th scope="col">{t('n.date')}</th><th scope="col" className="num">{t('n.valueRs')}</th></tr></thead>
                  <tbody>{listed.map((r) => <tr key={r.id} data-testid="sp-detail-row"><th scope="row"><Link to={r.link}>{r.docNo}</Link></th><td>{r.label}</td><td>{fmtDate(r.date)}</td><td className="num">{rs(r.value)}</td></tr>)}</tbody></table></Region>}</>}
          </section>}
          <Said t={t} act={act} fallback="sp-h" testid="sp" />
          <div className="pr-actions pr-big pr-form no-print"><Act t={t} act={act} k="csv" label={t('n.exportCsv')} onClick={exportCsv} testid="sp-export" /></div>
        </>}
    </section>
  );
}
