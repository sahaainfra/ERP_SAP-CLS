import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import Chart from '../../platform/charts/Chart.jsx';
import { ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { Link, usePageTitle } from '../core/pages/ui.jsx';
import { COMPONENT_TYPES, est, inr, qty } from './api.js';
import { EstimatePicker, useParam } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import AsOf from '../hr/AsOf.jsx';
import '../hr/hr-pages.css';

// Resource Summary (part 09.01, FR-06): the cement, steel, aggregates, labour man-days and plant hours of an estimate: every item's quantity times the resources of its rate analysis (with wastage) or of its build-up.
// The amounts are shown only to those allowed to see costs. The approved estimate sends these quantities to the material take-off (09.02).
// P293: the estimate and the kind in the address (`id`, `type`), kept on reload and Back; the four headline figures first (on a phone too), each with its unit, then the chart and the exact table; the figures read
// in India time; "no resources" (an estimate without build-ups or analyses) told apart from a zero; no estimate said as such; each row says how many items use it; the table a labelled scroll region with its caption;
// the estimate and comparison links; 44 px targets. Every figure is the server's.
export default function ResourcesPage() {
  const t = useT('est');
  usePageTitle(t('res.title'));
  const [id, setId] = useParam('id'); const [type, setType] = useParam('type', 'text');
  const lq = useQuery({ queryKey: ['est', 'all'], queryFn: () => est.list({ pageSize: 100 }), retry: false });
  const rq = useQuery({ queryKey: ['est', 'resources', id, type], queryFn: () => est.resources(id, type), enabled: Boolean(id), retry: false });
  const r = rq.data;
  const list = lq.data?.data ?? [];
  const chart = r && r.byType.length > 0 && r.costsVisible && { categories: r.byType.map((x) => x.label), series: [{ name: t('res.amount'), values: r.byType.map((x) => Number(x.amount)) }] };
  const kind = type && COMPONENT_TYPES.includes(type) ? type : '';
  return (
    <section aria-labelledby="res-h" data-testid="resources" className="hr-cls bd-pages">
      <PageHeader id="res-h" title={t('res.title')} subtitle={t('res.help')} />
      {lq.isError && <ErrorState error={lq.error} onRetry={lq.refetch} />}
      {lq.isSuccess && list.length === 0 && <p className="muted" role="status" data-testid="res-no-estimates">{t('cmp.noEstimates')}</p>}
      <form className="filters" onSubmit={(e) => e.preventDefault()} aria-label={t('cmp.params')}>
        <EstimatePicker id="res-estimate" value={id} onChange={setId} rows={list} label={t('imp.estimate')} />
        <label htmlFor="res-type">{t('res.type')} <select id="res-type" value={kind} onChange={(e) => setType(e.target.value)} data-testid="res-type"><option value="">{t('res.all')}</option>{COMPONENT_TYPES.map((k) => <option key={k} value={k}>{t(`ctype.${k}`)}</option>)}</select></label>
      </form>
      {!id ? <p className="muted" data-testid="res-choose">{t('res.choose')}</p> : rq.isPending ? <Skeleton label={t('res.title')} rows={5} /> : rq.isError ? <ErrorState error={rq.error} onRetry={rq.refetch} /> : (<>
        <p className="small" data-testid="res-scope">{t('res.scope', { ref: r.estimate.ref, kind: kind ? t(`ctype.${kind}`) : t('res.all') })}</p>
        <AsOf query={rq} t={t} testid="res-asof" />
        <dl className="op-figures" data-testid="res-headline">
          <div><dt>{t('res.cement')}</dt><dd data-testid="res-cement">{qty(r.headline.cementMt)}{' '}{t('resources.mt')}</dd></div>
          <div><dt>{t('res.steel')}</dt><dd data-testid="res-steel">{qty(r.headline.steelMt)}{' '}{t('resources.mt')}</dd></div>
          <div><dt>{t('res.labour')}</dt><dd data-testid="res-labour">{qty(r.headline.labourManDays)}{' '}{t('res.manDays')}</dd></div>
          <div><dt>{t('res.plant')}</dt><dd data-testid="res-plant">{t('res.plantHoursDays', { h: qty(r.headline.plantHours), d: qty(r.headline.plantDays) })}</dd></div>
        </dl>
        {r.rows.length === 0 ? <p className="muted" role="status" data-testid="res-none">{t('res.none')}</p> : (<>
          {chart && <Chart type="bar" data={chart} title={t('res.chart')} exportName="estimate-resources" />}
          {!r.costsVisible && <p className="small muted" data-testid="res-masked">{t('obj.masked')}</p>}
          <div className="table-wrap" role="region" aria-label={t('res.title')} tabIndex={0}><table className="data-table" data-testid="res-table">
            <caption className="sr-only">{t('res.caption', { ref: r.estimate.ref, n: r.rows.length })}</caption>
            <thead><tr><th scope="col">{t('res.type')}</th><th scope="col">{t('comp.item')}</th><th scope="col">{t('comp.description')}</th><th scope="col">{t('items.uom')}</th><th scope="col">{t('res.qty')}</th><th scope="col">{t('res.items')}</th>{r.costsVisible && <th scope="col">{t('res.amount')}</th>}</tr></thead>
            <tbody>{r.rows.map((x, i) => <tr key={i} data-testid="res-row"><td data-label={t('res.type')}>{t(`ctype.${x.type}`)}</td><td data-label={t('comp.item')}>{x.itemCode ?? '—'}</td><th scope="row" data-label={t('comp.description')}>{x.description}</th><td data-label={t('items.uom')}>{x.uom}</td><td data-label={t('res.qty')}>{qty(x.qty)}</td><td data-label={t('res.items')}>{x.items}</td>{r.costsVisible && <td data-label={t('res.amount')}>{inr(x.amount)}</td>}</tr>)}</tbody>
          </table></div></>)}
      </>)}
      <p className="small hr-links" data-testid="res-links"><Link to="/est/estimates">{t('list.title')}</Link>{r && <> · <Link to={`/est/estimate?id=${id}`}>{r.estimate.ref}</Link></>}</p>
    </section>
  );
}
