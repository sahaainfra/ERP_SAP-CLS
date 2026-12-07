import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { Link, usePageTitle } from '../core/pages/ui.jsx';
import { est, inr, qty } from './api.js';
import { EstimatePicker, useParam } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import AsOf from '../hr/AsOf.jsx';
import '../hr/hr-pages.css';
import { checkPair } from './checks.js';

// Version Comparison (part 09.01, FR-07, T-01): two versions of one estimate, item by item (matched by the BOQ item number): what was added, removed or changed in quantity, cost rate, markup and selling rate, and the totals.
// P292: the two versions and "only changes" in the address (`id`, `with`, `all=1`), kept on reload and Back; the same version twice said and not asked; no estimate said as such; the comparison read in India time;
// each change said in words (not only by the highlight), the table a labelled scroll region with its caption and the counts; amounts as the server works them out; cost, cost rate and margin only to those who see
// costs (as before); links to both versions; 44 px targets.
const sign = (v) => (v == null ? '—' : Number(v) > 0 ? `+${v}` : String(v));
export default function ComparePage() {
  const t = useT('est');
  usePageTitle(t('cmp.title'));
  const [from, setFrom] = useParam('id'); const [to, setTo] = useParam('with'); const [all, setAll] = useParam('all', 'flag');
  const only = !all;
  const same = checkPair(from, to);
  const lq = useQuery({ queryKey: ['est', 'all'], queryFn: () => est.list({ pageSize: 100 }), retry: false });
  const cq = useQuery({ queryKey: ['est', 'compare', from, to], queryFn: () => est.compare(from, to), enabled: Boolean(from && to && !same), retry: false });
  const list = lq.data?.data ?? []; const doc = list.find((r) => r.id === from)?.docNo;
  const c = cq.data;
  const rows = c ? c.rows.filter((r) => !only || r.change !== 'SAME') : [];
  return (
    <section aria-labelledby="cmp-h" data-testid="compare" className="hr-cls bd-pages">
      <PageHeader id="cmp-h" title={t('cmp.title')} subtitle={t('cmp.help')} />
      {lq.isError && <ErrorState error={lq.error} onRetry={lq.refetch} />}
      {lq.isSuccess && list.length === 0 && <p className="muted" role="status" data-testid="cmp-none">{t('cmp.noEstimates')}</p>}
      <form className="filters" onSubmit={(e) => e.preventDefault()} aria-label={t('cmp.params')}>
        <EstimatePicker id="cmp-from" value={from} onChange={setFrom} rows={list} label={t('cmp.from')} />
        <EstimatePicker id="cmp-to" value={to} onChange={setTo} rows={doc ? list.filter((r) => r.docNo === doc && r.id !== from) : list} label={t('cmp.to')} />
        <label><input type="checkbox" checked={only} onChange={(e) => setAll(!e.target.checked)} data-testid="cmp-only" /> {t('cmp.onlyChanges')}</label>
      </form>
      {same ? <p className="field-error" role="alert" data-testid="cmp-same">{t('check.samePair')}</p>
        : !from || !to ? <p className="muted" data-testid="cmp-choose">{t('cmp.choose')}</p> : cq.isPending ? <Skeleton label={t('cmp.title')} rows={5} /> : cq.isError ? <ErrorState error={cq.error} onRetry={cq.refetch} /> : (<>
        <AsOf query={cq} t={t} testid="cmp-asof" />
        <p className="small" data-testid="cmp-scope">{t('cmp.scope', { from: c.from.ref, to: c.to.ref })}</p>
        <dl className="op-figures" data-testid="cmp-totals">
          <div><dt>{t('fig.selling')}</dt><dd>{inr(c.totals.from.selling)} → {inr(c.totals.to.selling)} <strong data-testid="cmp-delta-selling">({sign(c.totals.delta.selling)})</strong></dd></div>
          {c.costsVisible && <div><dt>{t('fig.cost')}</dt><dd>{inr(c.totals.from.cost)} → {inr(c.totals.to.cost)} ({sign(c.totals.delta.cost)})</dd></div>}
          {c.costsVisible && <div><dt>{t('fig.margin')}</dt><dd data-testid="cmp-delta-margin">{c.totals.from.marginPct}% → {c.totals.to.marginPct}% ({sign(c.totals.delta.marginPct)})</dd></div>}
          <div><dt>{t('cmp.counts')}</dt><dd data-testid="cmp-counts">{t('cmp.countText', c.counts)}</dd></div>
        </dl>
        {rows.length === 0 ? <p className="muted" role="status" data-testid="cmp-no-changes">{t('cmp.noChanges')}</p> : (
        <div className="table-wrap" role="region" aria-label={t('cmp.title')} tabIndex={0}><table className="data-table" data-testid="cmp-table">
          <caption className="sr-only">{t('cmp.caption', { from: c.from.ref, to: c.to.ref, n: rows.length })}</caption>
          <thead><tr><th scope="col">{t('items.no')}</th><th scope="col">{t('items.description')}</th><th scope="col">{t('cmp.change')}</th><th scope="col">{t('items.qty')}</th>{c.costsVisible && <th scope="col">{t('items.costRate')}</th>}{c.costsVisible && <th scope="col">{t('items.markup')}</th>}<th scope="col">{t('items.rate')}</th><th scope="col">{t('cmp.deltaAmount')}</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.itemNo} data-testid={`cmp-row-${r.itemNo}`} data-change={r.change} className={r.change === 'SAME' ? '' : 'row-highlight'}>
              <th scope="row" data-label={t('items.no')}>{r.itemNo}</th><td data-label={t('items.description')}>{r.description}</td><td data-label={t('cmp.change')}><strong>{t(`chg.${r.change}`)}</strong></td>
              <td data-label={t('items.qty')}>{qty(r.from?.qty)} → {qty(r.to?.qty)}{r.delta.qty && r.delta.qty !== '0' ? ` (${sign(r.delta.qty)})` : ''}</td>
              {c.costsVisible && <td data-label={t('items.costRate')}>{r.from?.costRate ?? '—'} → {r.to?.costRate ?? '—'}</td>}
              {c.costsVisible && <td data-label={t('items.markup')}>{r.from?.markupPct ?? '—'} → {r.to?.markupPct ?? '—'}</td>}
              <td data-label={t('items.rate')}>{inr(r.from?.sellingRate)} → {inr(r.to?.sellingRate)}</td>
              <td data-label={t('cmp.deltaAmount')} data-testid={`cmp-amount-${r.itemNo}`}>{sign(r.delta.amount)}</td>
            </tr>))}</tbody>
        </table></div>)}
      </>)}
      <p className="small hr-links" data-testid="cmp-links"><Link to="/est/estimates">{t('list.title')}</Link>{c && !same && <> · <Link to={`/est/estimate?id=${c.from.id}`}>{c.from.ref}</Link> · <Link to={`/est/estimate?id=${c.to.id}`}>{c.to.ref}</Link></>}</p>
    </section>
  );
}
