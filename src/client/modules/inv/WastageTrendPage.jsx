import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { Region, mineOf } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { fmtQty, fmtRs, mc, saveCsv, today } from './api.js';
import { Act, Related, Said, useAddress, useInvAct } from './inv-cls.jsx';
import { checkMonths } from './inv-checks.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Wastage Trend by material and site (part 16.10, FR-05): the wastage per cent against the allowed, month by month, and the biggest variances, each opening its reconciliation.
// P483: the material, the site and the months are kept in the address (a reload, a shared link or Back shows the same trend) and the months are checked before they are asked for. The bars are drawn
// with tokens and say their figures in text; the tables name their row by the month and the site, and close with the totals; the export says it is ready or why it failed. Figures stay the server's.
const key = (p) => `${p.period}-${p.siteId}-${p.itemId}`;

export default function WastageTrendPage() {
  const t = useT('inv'); usePageTitle(t('mc.trendTitle')); const session = useSession(); const perms = session.data?.permissions ?? []; const act = useInvAct();
  const [p, set] = useAddress({ itemId: '', siteId: '', from: '', to: '' }); const found = checkMonths(p); const ok = Object.keys(found).length === 0;
  const mq = useQuery({ queryKey: ['inv', 'mrc-materials'], queryFn: mc.materials, retry: false }); const sq = useQuery({ queryKey: ['inv', 'mrc-status', today().slice(0, 7)], queryFn: () => mc.status(today().slice(0, 7)), retry: false });
  const q = useQuery({ queryKey: ['inv', 'mrc-trend', p.itemId, p.siteId, p.from, p.to], queryFn: () => mc.trend({ itemId: p.itemId, siteId: p.siteId, from: p.from, to: p.to }), retry: false, enabled: ok, placeholderData: (x) => x });
  if (q.error?.status === 403) return <NoPermission what={t('mc.trendTitle')} permission="inv.reconciliation.view" />;
  const d = q.data; const pts = d?.points ?? []; const max = Math.max(1, ...pts.map((x) => Math.abs(x.wastagePct ?? 0)), ...pts.map((x) => x.allowedPct ?? 0));
  const sum = (k) => pts.reduce((s, x) => s + Number(x[k] || 0), 0); const over = pts.filter((x) => x.wastagePct != null && x.wastagePct > x.allowedPct).length;
  const exportCsv = () => act.run('export', async () => { saveCsv('wastage-trend.csv', [[t('mc.month'), t('mc.site'), t('item'), t('mc.wastage'), t('mc.allowed'), t('mc.theoretical'), t('mc.actual'), t('mc.variance')], ...pts.map((x) => [x.period, x.site, x.item, x.wastagePct ?? '', x.allowedPct, x.theoretical, x.actual, x.variance]), [t('total'), '', '', '', '', sum('theoretical'), sum('actual'), sum('variance')]]); return true; }, t('cls.fileReady'));
  const err = ok ? null : mineOf(t, found);
  return (
    <section className="hr-cls bd-pages" aria-labelledby="wt-h" data-testid="wastage-trend"><PageHeader id="wt-h" title={t('mc.trendTitle')} subtitle={t('mc.trendIntro')} />
      <Related t={t} links={[{ to: '/inv/reconciliations', text: t('mc.title'), testid: 'wt-recons' }, { to: '/inv/materials-dashboard', text: t('md.title'), testid: 'wt-md', show: perms.includes('inv.dashboard.view') }]} testid="wt-related" />
      <form className="mdm-panel no-print pr-form" onSubmit={(e) => e.preventDefault()} aria-label={t('mc.trendFilters')} data-testid="wt-params"><div className="form-grid">
        <Field label={t('item')} name="itemId" error={null}><select id="wt-item-i" value={p.itemId} onChange={(ev) => set('itemId', ev.target.value)} data-testid="wt-item"><option value="">{t('mc.allMaterials')}</option>{(mq.data ?? []).map((k) => <option key={k.id} value={k.itemId}>{k.item}</option>)}</select></Field>
        <Field label={t('mc.site')} name="siteId" error={null}><select id="wt-site-i" value={p.siteId} onChange={(ev) => set('siteId', ev.target.value)} data-testid="wt-site"><option value="">{t('mc.allSites')}</option>{(sq.data?.rows ?? []).map((r) => <option key={r.siteId} value={r.siteId}>{r.project}/{r.site}</option>)}</select></Field>
        <Field label={t('mc.fromMonth')} name="from" error={err}><input id="wt-from-i" type="month" value={p.from} onChange={(ev) => set('from', ev.target.value)} data-testid="wt-from" /></Field>
        <Field label={t('mc.toMonth')} name="to" error={err}><input id="wt-to-i" type="month" value={p.to} onChange={(ev) => set('to', ev.target.value)} data-testid="wt-to" /></Field></div>
        <div className="pr-actions pr-big">{(p.itemId || p.siteId || p.from || p.to) && <button type="button" className="btn" onClick={() => ['itemId', 'siteId', 'from', 'to'].forEach((k) => set(k, ''))} data-testid="wt-clear">{t('mc.clearFilters')}</button>}
          {d && ok && pts.length > 0 && perms.includes('inv.reconciliation.export') && <Act t={t} act={act} k="export" label={t('i.exportCsv')} onClick={exportCsv} testid="wt-export" />}</div></form>
      <Said t={t} act={act} fallback="wt-h" testid="wt" />
      {!ok ? <p className="field-error" role="alert" data-testid="wt-period-error">{Object.values(err.fields).join(' ')}</p> : q.isPending ? <Skeleton label={t('mc.trendTitle')} rows={3} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : (<>
        <AsOf query={q} t={t} testid="wt-asof" />
        {pts.length === 0 ? <div className="mdm-panel" data-testid="wt-empty"><h2>{t('mc.trendEmptyTitle')}</h2><p>{t('mc.trendEmptyBody')}</p></div> : (<>
          <p role="status" data-testid="wt-summary">{t('mc.trendSummary', { n: pts.length, over })}</p>
          <figure className="mdm-panel" aria-labelledby="wt-chart-h" data-testid="wt-chart"><h2 id="wt-chart-h">{t('mc.trendChart')}</h2>
            <ul className="iv-bars" aria-label={t('mc.trendChart')}>{pts.map((x) => <li key={key(x)} className="iv-bar" data-testid={`wt-bar-${key(x)}`}><span>{x.period} · {x.site} · {x.item}</span><span className="iv-bar-track iv-bar-marked" aria-hidden="true"><span className="iv-bar-fill" style={{ inlineSize: `${(Math.max(0, x.wastagePct ?? 0) / max) * 100}%` }} /><span className="iv-bar-mark" style={{ insetInlineStart: `${((x.allowedPct ?? 0) / max) * 100}%` }} /></span><span className="num">{t('mc.pctOf', { pct: x.wastagePct ?? '—', allowed: x.allowedPct })}</span></li>)}</ul></figure>
          <Region label={t('mc.trendTitle')} testid="wt-region"><table className="data-table" data-testid="wt-table"><caption>{t('mc.trendTitle')} <span className="muted">({t('mc.qtyUnit')})</span></caption><thead><tr><th scope="col">{t('mc.month')}</th><th scope="col">{t('mc.site')}</th><th scope="col">{t('item')}</th><th scope="col" className="num">{t('mc.wastage')}</th><th scope="col" className="num">{t('mc.allowed')}</th><th scope="col" className="num">{t('mc.theoretical')}</th><th scope="col" className="num">{t('mc.actual')}</th><th scope="col" className="num">{t('mc.variance')}</th><th scope="col"><span className="sr-only">{t('mc.open')}</span></th></tr></thead>
            <tbody>{pts.map((x) => <tr key={key(x)} className={x.wastagePct != null && x.wastagePct > x.allowedPct ? 'is-warn' : ''} data-testid={`wt-row-${key(x)}`}><th scope="row" data-label={t('mc.month')}>{x.period}</th><td data-label={t('mc.site')}>{x.site}</td><td data-label={t('item')}>{x.item}</td><td className="num" data-label={t('mc.wastage')}>{x.wastagePct ?? '—'}%</td><td className="num" data-label={t('mc.allowed')}>{x.allowedPct}%</td><td className="num" data-label={t('mc.theoretical')}>{fmtQty(x.theoretical)}</td><td className="num" data-label={t('mc.actual')}>{fmtQty(x.actual)}</td><td className="num" data-label={t('mc.variance')}>{fmtQty(x.variance)}</td><td><Link to={`/inv/reconciliations?id=${x.reconId}`} aria-label={`${t('mc.open')} ${x.period} ${x.site} ${x.item}`}>{t('mc.open')}</Link></td></tr>)}</tbody>
            {!p.itemId && new Set(pts.map((x) => x.itemId)).size > 1 ? null : pts.length > 1 && <tfoot><tr data-testid="wt-total"><th scope="row" colSpan={5}>{t('total')}</th><td className="num">{fmtQty(sum('theoretical'))}</td><td className="num">{fmtQty(sum('actual'))}</td><td className="num">{fmtQty(sum('variance'))}</td><td /></tr></tfoot>}</table></Region>
          {d.top.length > 0 && <Region label={t('mc.topVariances')} testid="wt-top-region"><table className="data-table" data-testid="wt-top"><caption>{t('mc.topVariances')}</caption><thead><tr><th scope="col">{t('mc.month')}</th><th scope="col">{t('mc.site')}</th><th scope="col">{t('item')}</th><th scope="col" className="num">{t('mc.variance')}</th><th scope="col" className="num">{t('r.value')}</th></tr></thead><tbody>{d.top.map((x) => <tr key={`t-${key(x)}`}><th scope="row" data-label={t('mc.month')}>{x.period}</th><td data-label={t('mc.site')}>{x.site}</td><td data-label={t('item')}>{x.item}</td><td className="num" data-label={t('mc.variance')}>{fmtQty(x.variance)}</td><td className="num" data-label={t('r.value')}>{x.valueOfVariance == null ? '—' : fmtRs(x.valueOfVariance)}</td></tr>)}</tbody></table></Region>}</>)}</>)}
    </section>
  );
}
