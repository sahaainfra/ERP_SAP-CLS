import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, usePageTitle } from '../core/pages/ui.jsx';
import { Bars } from '../proc/AnaParts.jsx';
import { Region, useAddressParams } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { fmtRs, iv, saveCsv, today } from './api.js';
import { Act, Related, Said, useInvAct } from './inv-cls.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Stock valuation (part 16.01, FR-05): the value of the stock by store, project (owner) or item category, at the moving weighted average or FIFO value of each store.
// P448: the grouping is kept in the address (a reload, a shared link and Back show the same). The page says when it was read, that it is the stock on hand now in every store the person may see,
// and that values are in rupees at each store's valuation method. The chart says it shows the biggest groups and draws no bar for zero; the table names each group by its row header and its foot
// adds the rows up again against the server's total (a difference is said). The CSV names the grouping and the day, carries the total and says when it is ready. Every value stays the server's.
const GROUPS = ['store', 'project', 'category'];

export default function StockValuationPage() {
  const t = useT('inv'); usePageTitle(t('valuationTitle')); const [a, setA] = useAddressParams({ groupBy: 'store' }); const act = useInvAct();
  const groupBy = GROUPS.includes(a.groupBy) ? a.groupBy : 'store';
  const q = useQuery({ queryKey: ['inv', 'valuation', groupBy], queryFn: () => iv.valuation({ groupBy }), retry: false, placeholderData: (x) => x });
  if (q.error?.status === 403) return <NoPermission what={t('valuationTitle')} permission="inv.stock.values" />;
  if (q.isPending) return <Skeleton label={t('valuationTitle')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const label = t(`g.${groupBy}`); const sum = d.rows.reduce((s, r) => s + r.value, 0); const shown = d.rows.filter((r) => r.value !== 0).slice(0, 12);
  const exportCsv = () => act.run('csv', async () => saveCsv(`stock-valuation-by-${groupBy}-${today()}.csv`, [[label, t('items'), t('valueRs'), t('sharePct')], ...d.rows.map((r) => [r.label, r.items, r.value / 100, r.sharePct]), [t('total'), d.lines, d.total / 100, '']]), t('cls.fileReady'));
  return (
    <section className="hr-cls bd-pages" aria-labelledby="vl-h" data-testid="inv-vl"><PageHeader id="vl-h" title={t('valuationTitle')} subtitle={t('valuationIntro')} />
      <Related t={t} links={[{ to: '/inv/dashboard', text: t('dashTitle'), testid: 'vl-dash' }, { to: '/inv/balances', text: t('balancesTitle'), testid: 'vl-balances' }, { to: '/inv/ledger', text: t('ledgerTitle'), testid: 'vl-ledger' }]} />
      <form className="mdm-panel no-print pr-form" onSubmit={(e) => e.preventDefault()} aria-label={t('valuationTitle')} data-testid="vl-params"><div className="form-grid">
        <Field label={t('groupBy')} name="groupBy"><select id="vl-group-i" value={groupBy} onChange={(ev) => setA({ groupBy: ev.target.value })} data-testid="vl-group">{GROUPS.map((g) => <option key={g} value={g}>{t(`g.${g}`)}</option>)}</select></Field></div></form>
      <AsOf query={q} t={t} testid="vl-asof" />
      <p className="muted" data-testid="vl-scope">{t('valuationScope')}</p>
      {d.rows.length === 0 ? <section aria-labelledby="vl-empty-h" data-testid="vl-empty"><h2 id="vl-empty-h">{t('emptyTitle')}</h2><p className="muted">{t('noStockValue')}</p><Related t={t} links={[{ to: '/inv/posting', text: t('postingTitle'), testid: 'vl-empty-posting' }]} testid="vl-empty-links" /></section> : <>
        <h2>{t('valueBy', { by: label.toLowerCase() })}</h2>
        <p className="muted" data-testid="vl-chart-note">{t('chartExact')}{d.rows.length > 12 ? ` ${t('chartTop', { n: 12, of: d.rows.length })}` : ''}</p>
        {shown.length > 0 && <Bars rows={shown} format={fmtRs} testId="vl-bars" label={label} />}
        <Region label={label} testid="vl-region"><table className="data-table" data-testid="vl-table"><caption className="sr-only">{t('valueBy', { by: label.toLowerCase() })}</caption><thead><tr><th scope="col">{label}</th><th scope="col" className="num">{t('items')}</th><th scope="col" className="num">{t('valueRs')}</th><th scope="col" className="num">{t('sharePct')}</th></tr></thead>
          <tbody>{d.rows.map((r) => <tr key={r.key} data-testid="vl-row"><th scope="row">{r.label}</th><td className="num">{r.items}</td><td className="num" data-testid="vl-value">{fmtRs(r.value)}</td><td className="num">{r.sharePct}%</td></tr>)}</tbody>
          <tfoot><tr><th scope="row">{t('total')}</th><td className="num" data-testid="vl-lines">{d.lines} <span className="muted small">{t('linesUnit')}</span></td><td className="num" data-testid="vl-total">{fmtRs(d.total)}</td><td /></tr></tfoot></table></Region>
        {sum !== d.total && <p className="field-error" role="alert" data-testid="vl-mismatch">{t('totalMismatch', { rows: fmtRs(sum), total: fmtRs(d.total) })}</p>}
        <Said t={t} act={act} fallback="vl-h" testid="vl" />
        <div className="pr-actions pr-big pr-form no-print"><Act t={t} act={act} k="csv" label={t('exportCsv')} onClick={exportCsv} testid="vl-export" /></div></>}
    </section>
  );
}
