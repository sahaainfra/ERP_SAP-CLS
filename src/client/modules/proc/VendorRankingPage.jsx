import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { AVL_TONE, RATING_TONE, pct, pv8 } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { AsOf } from '../bd/cls.js';
import { Region, useAddressParams } from '../site/records-parts.jsx';
import { Related } from './proc-parts.jsx';

// Vendor ranking by category (part 15.08): the vendors on the approved list for a category ordered by their score of a period, with the three headline measures; each row opens the vendor's scorecard.
// P436: the category and the period are kept in the address (a reload or Back shows the same ranking) and the page says when it was read and what it shows (category, period); the vendor is the row
// header and opens the scorecard; the table foot counts the vendors shown and those with a score, so a vendor not yet rated is told apart from a low score; no category, no vendor on the list and no
// score in the period each say so. The order, the scores and who is on the list stay the server's.
export default function VendorRankingPage() {
  const t = useT('proc'); usePageTitle(t('v.rankTitle'));
  const [a, setA] = useAddressParams({ categoryId: '', period: '' });
  const qs = [a.categoryId && `categoryId=${a.categoryId}`, a.categoryId && a.period && `period=${a.period}`].filter(Boolean).join('&');
  const q = useQuery({ queryKey: ['proc', 'vendor-ranking', qs], queryFn: () => pv8.ranking(qs), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('v.rankTitle')} permission="proc.vendor_score.view" />;
  if (q.isPending) return <Skeleton label={t('v.rankTitle')} rows={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const d = q.data; const rated = d.rows.filter((r) => r.total != null).length;
  return (
    <section className="hr-cls bd-pages" aria-labelledby="vr-h" data-testid="proc-vr"><PageHeader id="vr-h" title={t('v.rankTitle')} subtitle={t('v.rankIntro')} />
      <Related t={t} links={[{ to: '/proc/vendor-scorecards', text: t('v.scoreTitle'), testid: 'vr-cards' }, { to: '/proc/avl', text: t('v.avlTitle'), testid: 'vr-avl' }, { to: '/proc/prequalifications', text: t('v.preqTitle'), testid: 'vr-preq' }]} />
      <form className="mdm-panel no-print pr-form" onSubmit={(e) => e.preventDefault()} aria-label={t('v.rankTitle')} data-testid="vr-params"><div className="form-grid">
        <Field label={t('v.category')} name="categoryId"><select id="vr-category-i" value={a.categoryId} onChange={(ev) => setA({ categoryId: ev.target.value, period: '' })} data-testid="vr-category"><option value="">{t('x.choose')}</option>{d.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label={t('v.period')} name="period"><select id="vr-period-i" value={a.period || d.period || ''} disabled={!a.categoryId} onChange={(ev) => setA({ period: ev.target.value })} data-testid="vr-period">{d.periods.length === 0 && <option value="">—</option>}{d.periods.map((p) => <option key={p} value={p}>{p}</option>)}</select></Field></div></form>
      <AsOf query={q} t={t} testid="vr-asof" />
      {!a.categoryId ? <p className="muted" data-testid="vr-pick">{t('v.pickCategory')}</p>
        : <>
          <p className="muted" data-testid="vr-scope">{d.category?.name ?? ''} · {d.period ?? t('v.noPeriod')}</p>
          {d.rows.length === 0 ? <section aria-labelledby="vr-empty-h" data-testid="vr-empty"><h2 id="vr-empty-h">{t('v.rankEmptyTitle')}</h2><p className="muted">{t('v.rankEmptyBody')}</p><Related t={t} links={[{ to: '/proc/prequalifications?new=1', text: t('v.newPreq'), testid: 'vr-new-preq' }]} testid="vr-empty-links" /></section>
            : <Region label={t('v.rankTitle')} testid="vr-region"><table className="data-table" data-testid="vr-table"><caption>{d.category.name} · {d.period ?? '—'}</caption><thead><tr><th scope="col" className="num">#</th><th scope="col">{t('x.vendor')}</th><th scope="col">{t('v.region')}</th><th scope="col">{t('x.status')}</th><th scope="col" className="num">{t('v.total')}</th><th scope="col">{t('v.rating')}</th><th scope="col" className="num">{t('v.m.onTime')}</th><th scope="col" className="num">{t('v.m.quality')}</th><th scope="col" className="num">{t('v.m.price')}</th></tr></thead>
              <tbody>{d.rows.map((r) => <tr key={r.partnerId} data-testid="vr-row" data-rated={r.total == null ? 'no' : 'yes'}><td className="num">{r.rank ?? '—'}</td><th scope="row"><Link to={`/proc/vendor-scorecards?partner=${r.partnerId}`}>{r.vendor}</Link></th><td>{r.regions.join(', ')}</td><td><StatusBadge status={AVL_TONE[r.avlStatus]} label={t(`v.avl.${r.avlStatus}`)} /></td><td className="num">{r.total == null ? <span className="muted">{t('v.notRated')}</span> : pct(r.total)}</td><td><StatusBadge status={RATING_TONE[r.rating]} label={r.rating === 'NA' ? t('v.notRated') : r.rating} /></td><td className="num">{pct(r.onTime)}</td><td className="num">{pct(r.quality)}</td><td className="num">{pct(r.price)}</td></tr>)}</tbody>
              <tfoot><tr><th scope="row" colSpan={2}>{t('cls.shown')}</th><td data-testid="vr-shown">{d.rows.length}</td><th scope="row" colSpan={2}>{t('v.rated')}</th><td data-testid="vr-rated">{rated}</td><td colSpan={3} /></tr></tfoot></table></Region>}
        </>}
    </section>
  );
}
