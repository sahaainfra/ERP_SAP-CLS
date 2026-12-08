import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from '../site/parts.jsx';
import { Region } from '../site/records-parts.jsx';
import { AsOf } from '../bd/cls.js';
import { cn, fmtQty, fmtRs, saveCsv } from './api.js';
import { Act, Related, Said, useAddress, useInvAct } from './inv-cls.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Count Variance Report (part 16.06, FR-03): book, count, recount, final count and the difference in quantity, value and per cent for every count line. A counter sees nothing here: the book stays hidden from them.
// P469: the plan and whether lines without a difference are shown are kept in the address (a reload or Back shows the same report), named with the time the figures were read. The table foot adds the
// differences up again and checks them against the server's loss and gain, a difference said; a loss is marked in words as well as colour. The CSV names the plan and the filter and says when it is ready.
const sum = (rows, k) => rows.reduce((s, x) => s + Number(x[k] || 0), 0);
export default function CountVariancePage() {
  const t = useT('inv'); usePageTitle(t('cn.varianceTitle')); const sp = useSearch(); const planId = Number(sp.get('planId')) || ''; const session = useSession(); const perms = session.data?.permissions ?? []; const [p, setP] = useAddress({ all: '' }); const only = p.all !== '1'; const act = useInvAct();
  const q = useQuery({ queryKey: ['inv', 'variance', planId], queryFn: () => cn.variance(planId ? { planId } : {}), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('cn.varianceTitle')} permission="inv.count_plan.view" />;
  const d = q.data; const all = d?.rows ?? []; const rows = all.filter((r) => !only || r.varianceQty !== 0); const plan = planId && all[0] ? all[0].plan : null;
  const withVar = all.filter((r) => r.varianceQty !== 0); const valued = withVar.every((r) => r.varianceValue != null);
  const loss = withVar.filter((r) => r.varianceValue < 0).reduce((s, r) => s + r.varianceValue, 0); const gain = withVar.filter((r) => r.varianceValue > 0).reduce((s, r) => s + r.varianceValue, 0);
  const off = d && d.canReview && d.totals.lossValue != null && valued && (Math.abs(Math.abs(loss) - Math.abs(d.totals.lossValue)) > 0.5 || Math.abs(gain - d.totals.gainValue) > 0.5 || withVar.length !== d.totals.withVariance);
  const csv = () => act.run('csv', async () => saveCsv(`count-variance-${plan ? plan.replaceAll('/', '-') : 'all'}${only ? '-differences' : ''}.csv`, [[t('cn.title'), t('tr.store'), t('item'), t('cn.book'), t('cn.counted'), t('cn.recount'), t('cn.final'), t('cn.variance'), t('r.valueRs'), t('cn.reason')], ...rows.map((r) => [r.plan, r.store, r.item, r.bookQty, r.countedQty, r.recountQty, r.finalQty, r.varianceQty, r.varianceValue == null ? '' : r.varianceValue / 100, r.reason])]), t('cls.fileReady'));
  return (
    <section className="hr-cls bd-pages" aria-labelledby="cv-h" data-testid="count-variance"><PageHeader id="cv-h" title={t('cn.varianceTitle')} subtitle={t('cn.varianceIntro')} />
      <Related t={t} links={[{ to: '/inv/count-plans', text: t('cn.title'), testid: 'cv-plans' }, { to: `/inv/count-plans?id=${planId}`, text: plan ?? '', testid: 'cv-plan', show: Boolean(plan) }, { to: '/inv/count-variance', text: t('cn.allPlans'), testid: 'cv-all-plans', show: Boolean(planId) }]} />
      <div className="mdm-panel pr-form no-print"><Said t={t} act={act} fieldOf={{}} fallback="cv-h" testid="cv" />
        <label className="check"><input type="checkbox" checked={only} onChange={(ev) => setP('all', ev.target.checked ? '' : '1')} data-testid="cv-only" /> {t('cn.onlyVariance')}</label>
        {d?.canReview && rows.length > 0 && perms.includes('inv.count_plan.export') && <div className="pr-actions pr-big"><Act t={t} act={act} k="csv" label={t('i.exportCsv')} onClick={csv} testid="cv-export" /></div>}</div>
      <p className="muted" data-testid="cv-scope">{t('cn.varianceScope', { plan: plan ?? t('cn.allPlans'), filter: only ? t('cn.onlyVariance') : t('cn.everyLine') })}</p>
      <AsOf query={q} t={t} testid="cv-asof" />
      {q.isPending ? <Skeleton label={t('cn.varianceTitle')} rows={3} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : !d.canReview ? <div className="mdm-panel" data-testid="cv-blind"><h2>{t('cn.blindOnlyTitle')}</h2><p>{t('cn.blindOnlyBody')}</p></div> : rows.length === 0 ? <div className="mdm-panel" data-testid="cv-empty"><h2>{t('cn.varEmptyTitle')}</h2><p>{t('cn.varEmptyBody')}</p></div> : (<>
        <ul className="kpi-row iv-rows-reset" aria-label={t('cn.varianceTotals')} data-testid="cv-totals"><li><div className="kpi-tile"><span className="kpi-value" data-testid="cv-with">{d.totals.withVariance}</span><span className="kpi-label">{t('cn.linesWithVariance')}</span></div></li>{d.totals.lossValue != null && <><li><div className="kpi-tile" data-testid="cv-loss"><span className="kpi-value">{fmtRs(d.totals.lossValue)}</span><span className="kpi-label">{t('cn.lossValueRs')}</span></div></li><li><div className="kpi-tile" data-testid="cv-gain"><span className="kpi-value">{fmtRs(d.totals.gainValue)}</span><span className="kpi-label">{t('cn.gainValueRs')}</span></div></li></>}</ul>
        {off && <p className="mdm-banner" role="alert" data-testid="cv-off">{t('i.totalsDiffer')}</p>}
        <Region label={t('cn.varianceTitle')} testid="cv-table-region"><table className="data-table" data-testid="cv-table"><caption>{t('cn.varianceTitle')} <span className="muted">({rows.length})</span></caption><thead><tr><th scope="col">{t('cn.title')}</th><th scope="col">{t('item')}</th><th scope="col" className="num">{t('cn.book')}</th><th scope="col" className="num">{t('cn.counted')}</th><th scope="col" className="num">{t('cn.recount')}</th><th scope="col" className="num">{t('cn.final')}</th><th scope="col" className="num">{t('cn.variance')}</th><th scope="col" className="num">{t('cn.variancePct')}</th><th scope="col" className="num">{t('r.valueRs')}</th><th scope="col">{t('cn.reason')}</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.lineId} data-testid={`cv-row-${r.lineId}`} className={r.varianceQty < 0 ? 'is-warn' : ''}><th scope="row" data-label={t('cn.title')}><Link to={`/inv/count-plans?id=${r.planId}`}>{r.plan}</Link></th><td data-label={t('item')}>{r.item}{r.batchNo ? ` · ${r.batchNo}` : ''}</td><td className="num" data-label={t('cn.book')}>{fmtQty(r.bookQty)}</td><td className="num" data-label={t('cn.counted')}>{r.countedQty == null ? '—' : fmtQty(r.countedQty)}</td><td className="num" data-label={t('cn.recount')}>{r.recountQty == null ? '—' : fmtQty(r.recountQty)}</td><td className="num" data-label={t('cn.final')}>{r.finalQty == null ? '—' : fmtQty(r.finalQty)}</td><td className="num" data-label={t('cn.variance')}>{fmtQty(r.varianceQty)}{r.varianceQty < 0 ? ` · ${t('cn.loss')}` : r.varianceQty > 0 ? ` · ${t('cn.gain')}` : ''}</td><td className="num" data-label={t('cn.variancePct')}>{r.variancePct ?? '—'}</td><td className="num" data-label={t('r.valueRs')}>{r.varianceValue == null ? '—' : fmtRs(r.varianceValue)}</td><td data-label={t('cn.reason')}>{r.reason ?? ''}</td></tr>)}</tbody>
          {rows.length > 1 && <tfoot><tr data-testid="cv-total"><th scope="row" colSpan={6}>{t('total')}</th><td className="num">{fmtQty(sum(rows, 'varianceQty'))}</td><td /><td className="num">{rows.some((r) => r.varianceValue == null) ? '—' : fmtRs(sum(rows, 'varianceValue'))}</td><td /></tr></tfoot>}</table></Region></>)}
    </section>
  );
}
