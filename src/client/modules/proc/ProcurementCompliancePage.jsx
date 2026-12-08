import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Link, usePageTitle } from '../core/pages/ui.jsx';
import { an, fmtRs, saveCsv } from './api.js';
import { ReportParams, ReportScope, useReportParams } from './AnaParts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { KpiRow, KpiTile } from '../../platform/design/Kpi.jsx';
import { AsOf, useAct } from '../bd/cls.js';
import { Region } from '../site/records-parts.jsx';
import { Act, Related, Said } from './proc-parts.jsx';

// Procurement compliance (part 15.10, FR-01): orders without competition (direct or a single quote), emergency requisitions, awards that were not the lowest quote (non-L1) and the open control exceptions of the procurement controls.
// P443: the project and period are kept in the address and checked first (an end before the start is said, not asked for); the page says when it was read and the project and period the server
// used. A share with nothing to count says so instead of 0%; each tile says how many of how many, and each section how many of its count are listed, its rows named by their row header, the
// value listed added up against the server's; open exceptions link to the exception. The CSV names the period, keeps each kind and reason, and says when it is ready. Every figure stays the server's.
const rs = (paise) => (paise == null ? '' : fmtRs(paise / 100));
const sum = (rows) => rows.reduce((s, r) => s + (r.value ?? 0), 0);

function Section({ t, id, title, data, cols }) {
  return (
    <section className="mdm-panel" aria-labelledby={`co-${id}-h`} data-testid={`co-${id}`}><h2 id={`co-${id}-h`}>{title}</h2>
      <p className="muted" data-testid={`co-${id}-count`}>{data.total === 0 ? t('n.nothingToCount') : t('n.ofCount', { n: data.count, of: data.total, pct: data.pct ?? 0 })}{data.count > 0 ? ` · ${t('n.listedOf', { n: data.rows.length, of: data.count })}` : ''}</p>
      {data.rows.length === 0 ? <p className="muted" data-testid={`co-${id}-none`}>{t('n.noneInPeriod')}</p> : <Region label={title} testid={`co-${id}-region`}><table className="data-table"><caption className="sr-only">{title}</caption>
        <thead><tr><th scope="col">{t('n.record')}</th><th scope="col">{t('n.detail')}</th>{cols.map((c) => <th scope="col" key={c[0]}>{c[1]}</th>)}<th scope="col" className="num">{t('n.valueRs')}</th></tr></thead>
        <tbody>{data.rows.map((r) => <tr key={r.id} data-testid={`co-${id}-row`}><th scope="row"><Link to={r.link}>{r.docNo}</Link></th><td>{r.label}</td>{cols.map((c) => <td key={c[0]}>{c[2](r)}</td>)}<td className="num">{rs(r.value)}</td></tr>)}</tbody>
        <tfoot><tr><th scope="row">{t('n.total')}</th><td colSpan={cols.length + 1} /><td className="num" data-testid={`co-${id}-sum`}>{rs(sum(data.rows))}</td></tr></tfoot></table></Region>}
    </section>
  );
}

export default function ProcurementCompliancePage() {
  const t = useT('proc'); usePageTitle(t('n.complianceTitle')); const act = useAct('proc');
  const p = useReportParams();
  const q = useQuery({ queryKey: ['proc', 'an-compliance', p.f], queryFn: () => an.compliance(p.f), enabled: p.ok, retry: false, placeholderData: (x) => x });
  if (q.error?.status === 403) return <NoPermission what={t('n.complianceTitle')} permission="proc.analytics.view" />;
  const head = <><PageHeader id="co-h" title={t('n.complianceTitle')} subtitle={t('n.complianceLead')} />
    <Related t={t} links={[{ to: '/proc/dashboard', text: t('n.dashTitle'), testid: 'co-dash' }, { to: '/proc/spend-analysis', text: t('n.spendTitle'), testid: 'co-spend' }, { to: '/proc/cycle-time', text: t('n.cycleTitle'), testid: 'co-cycle' }]} />
    <ReportParams t={t} p={p} label={t('n.complianceTitle')} fallback="co-h" testid="co-error" /></>;
  const d = q.data;
  if (!p.ok && !d) return <section className="hr-cls bd-pages" aria-labelledby="co-h" data-testid="proc-co">{head}</section>;
  if (q.isPending) return <Skeleton label={t('n.complianceTitle')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const none = d.singleSource.total + d.emergency.total + d.nonL1.total === 0;
  const share = (x) => (x.pct == null ? '—' : `${x.pct}%`);
  const tile = (id, label, x, extra) => <KpiTile kind="percent" tone={x.pct ? 'warning' : 'neutral'} label={label} value={share(x)} testid={`co-${id}-tile`} valueTestid={`co-${id}-pct`}><span className="muted small">{x.pct == null ? t('n.nothingToCount') : `${t('n.ofCount', { n: x.count, of: x.total, pct: x.pct })}${extra ? ` · ${extra}` : ''}`}</span></KpiTile>;
  const kind = (r) => t(`n.k.${r.kind}`);
  const file = `procurement-compliance-${d.period.from}-to-${d.period.to}.csv`;
  const exportCsv = () => act.run('csv', async () => saveCsv(file, [[t('n.section'), t('n.record'), t('n.detail'), t('n.kind'), t('n.reason'), t('n.valueRs')],
    ...d.singleSource.rows.map((r) => [t('n.singleSource'), r.docNo, r.label, kind(r), r.reason ?? '', (r.value ?? 0) / 100]),
    ...d.emergency.rows.map((r) => [t('n.emergency'), r.docNo, r.label, r.regularised ? t('n.regularised') : '', r.reason ?? '', (r.value ?? 0) / 100]),
    ...d.nonL1.rows.map((r) => [t('n.nonL1'), r.docNo, r.label, '', r.reason ?? '', (r.value ?? 0) / 100])]), t('cls.fileReady'));
  return (
    <section className="hr-cls bd-pages" aria-labelledby="co-h" data-testid="proc-co">{head}
      <AsOf query={q} t={t} testid="co-asof" />
      <ReportScope t={t} d={d} testid="co-scope" />
      {none ? <section aria-labelledby="co-empty-h" data-testid="co-empty"><h2 id="co-empty-h">{t('n.emptyTitle')}</h2><p className="muted">{t('n.emptyBody')}</p></section> : <>
        <KpiRow label={t('n.complianceTitle')} testid="co-tiles">
          {tile('single', t('n.singleSource'), d.singleSource, d.singleSource.value != null ? rs(d.singleSource.value) : null)}
          {tile('emergency', t('n.emergency'), d.emergency, d.emergency.value != null ? rs(d.emergency.value) : null)}
          {tile('nonl1', t('n.nonL1'), d.nonL1)}
          <KpiTile kind="risk" tone={d.exceptions.visible && d.exceptions.open ? 'bad' : 'neutral'} label={t('n.exceptions')} value={d.exceptions.visible ? d.exceptions.open : '—'} testid="co-exceptions-tile" valueTestid="co-exceptions-count"><span className="muted small">{d.exceptions.visible ? (d.exceptions.byControl.map((c) => `${c.code}: ${c.count}`).join(' · ') || t('n.none')) : t('n.companyOnly')}</span></KpiTile>
        </KpiRow>
        <Section t={t} id="single" title={t('n.singleSource')} data={d.singleSource} cols={[['kind', t('n.kind'), kind], ['reason', t('n.reason'), (r) => r.reason ?? '']]} />
        <Section t={t} id="emergency" title={t('n.emergency')} data={d.emergency} cols={[['reason', t('n.reason'), (r) => r.reason ?? ''], ['reg', t('n.regularised'), (r) => (r.regularised ? t('x.yes') : t('x.no'))]]} />
        <Section t={t} id="nonl1" title={t('n.nonL1')} data={d.nonL1} cols={[['reason', t('n.reason'), (r) => r.reason ?? '']]} /></>}
      <section className="mdm-panel" aria-labelledby="co-exceptions-h" data-testid="co-exceptions"><h2 id="co-exceptions-h">{t('n.exceptions')}</h2>{!d.exceptions.visible ? <p className="muted">{t('n.companyOnly')}</p> : d.exceptions.rows.length === 0 ? <p className="muted" data-testid="co-exceptions-none">{t('n.noExceptions')}</p>
        : <Region label={t('n.exceptions')} testid="co-exceptions-region"><table className="data-table"><caption className="sr-only">{t('n.exceptions')}</caption><thead><tr><th scope="col">{t('n.record')}</th><th scope="col">{t('n.control')}</th><th scope="col">{t('n.detail')}</th><th scope="col">{t('x.status')}</th><th scope="col" className="num">{t('n.valueAtRiskRs')}</th></tr></thead>
          <tbody>{d.exceptions.rows.map((r) => <tr key={r.id} data-testid="co-exception-row"><th scope="row">{r.link ? <Link to={r.link}>{r.exceptionNo}</Link> : r.exceptionNo}</th><td>{r.control}</td><td>{r.ref ?? ''} {r.reason}</td><td>{r.status}</td><td className="num">{rs(r.valueAtRisk)}</td></tr>)}</tbody></table></Region>}</section>
      <Said t={t} act={act} fallback="co-h" testid="co" />
      <div className="pr-actions pr-big pr-form no-print"><Act t={t} act={act} k="csv" label={t('n.exportCsv')} onClick={exportCsv} testid="co-export" /></div>
    </section>
  );
}
