import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import Chart from '../../platform/charts/Chart.jsx';
import { ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { mto, qty } from './api.js';
import { useSearch } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import AsOf from '../hr/AsOf.jsx';
import '../hr/hr-pages.css';

// Revision Delta Report (part 09.02, FR-05, BR-02, T-02): a revision of a take-off (by BOQ item) or of a bar bending schedule (by bar mark, and the weight by diameter) against the previous released revision: added, removed
// and changed quantities.
// P299: what is compared said first (this revision and drawing revision against which, or that it is the first); read in India time; the counts in words, each change in words (not only by the highlight), the
// unit beside each figure; "no change" said when every line is the same; the tables labelled scroll regions with captions; both revisions, the explosion and the lists linked by right; 44 px targets. Every
// figure is the server's.
const sign = (v) => (v == null ? '—' : Number(v) > 0 ? `+${qty(v)}` : qty(v));
export default function MtoDeltaPage() {
  const t = useT('est');
  usePageTitle(t('delta.title'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const sp = useSearch(); const kind = sp.get('kind') === 'bbs' ? 'bbs' : 'takeoff'; const id = Number(sp.get('id')) || null; const withId = Number(sp.get('with')) || null;
  const q = useQuery({ queryKey: ['est', 'delta', kind, id, withId], queryFn: () => mto.delta(kind, id, withId), enabled: Boolean(id), retry: false });
  const d = q.data;
  const href = (x) => (kind === 'bbs' ? `/est/bbs/sheet?id=${x}` : `/est/takeoff?id=${x}`);
  const chart = d && kind === 'bbs' && d.byDia.length > 0 && { categories: d.byDia.map((x) => t('mtoDelta.mm', { dia: x.dia ?? '' })), series: [{ name: t('delta.change'), values: d.byDia.map((x) => Number(x.delta)) }] };
  const changed = d ? d.counts.added + d.counts.removed + d.counts.changed : 0;
  const lists = <>{perms.includes('est.takeoff.view') && <Link to="/est/takeoffs">{t('to.list')}</Link>}{perms.includes('est.takeoff.view') && perms.includes('est.bb.view') && ' · '}{perms.includes('est.bb.view') && <Link to="/est/bbs">{t('bbs.list')}</Link>}</>;
  return (
    <section aria-labelledby="delta-h" data-testid="mto-delta" className="hr-cls bd-pages">
      <PageHeader id="delta-h" title={t('delta.title')} />
      {!id ? <p className="muted" data-testid="delta-choose">{t('delta.choose')} {lists}</p> : q.isPending ? <Skeleton label={t('delta.title')} rows={4} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : (<>
        <p data-testid="delta-head"><Link to={href(d.current.id)}>{d.current.ref}</Link> ({t('delta.drawingRev', { rev: d.current.drawingRev ?? '–' })}) {d.base ? <>{t('delta.against')} <Link to={href(d.base.id)}>{d.base.ref}</Link> ({t('delta.drawingRev', { rev: d.base.drawingRev ?? '–' })})</> : t('delta.first')}</p>
        <p className="small muted" data-testid="delta-scope">{kind === 'bbs' ? t('delta.scopeBbs') : t('delta.scopeTakeoff')}</p>
        <AsOf query={q} t={t} testid="delta-asof" />
        <dl className="op-figures" data-testid="delta-counts">{['added', 'removed', 'changed', 'same'].map((k) => <div key={k}><dt>{t(`chg.${k.toUpperCase()}`)}</dt><dd data-testid={`delta-${k}`}>{d.counts[k]}</dd></div>)}</dl>
        {changed === 0 && <p className="muted" role="status" data-testid="delta-no-change">{t('delta.noChange')}</p>}
        {chart && <Chart type="bar" data={chart} title={t('delta.byDia')} exportName="bbs-delta" />}
        {d.rows.length > 0 && <div className="table-wrap" role="region" aria-label={t('delta.title')} tabIndex={0}><table className="data-table" data-testid="delta-table"><caption className="sr-only">{t('delta.caption', { n: d.rows.length })}</caption><thead><tr><th scope="col">{kind === 'bbs' ? t('bbs.mark') : t('to.boqRef')}</th><th scope="col">{t('items.description')}</th><th scope="col">{t('cmp.change')}</th><th scope="col">{t('delta.before')}</th><th scope="col">{t('delta.now')}</th><th scope="col">{t('delta.change')}</th><th scope="col">{t('items.uom')}</th></tr></thead>
          <tbody>{d.rows.map((r) => <tr key={`${r.ref}|${r.uom}|${r.description}`} data-change={r.change} data-testid={`delta-row-${r.ref ?? r.description}`} className={r.change === 'SAME' ? '' : 'row-highlight'}><th scope="row" data-label={kind === 'bbs' ? t('bbs.mark') : t('to.boqRef')}>{r.ref ?? '—'}</th><td data-label={t('items.description')}>{r.description}</td><td data-label={t('cmp.change')}><strong>{t(`chg.${r.change}`)}</strong></td><td data-label={t('delta.before')}>{r.from == null ? '—' : qty(r.from)}</td><td data-label={t('delta.now')}>{r.to == null ? '—' : qty(r.to)}</td><td data-label={t('delta.change')} data-testid={`delta-d-${r.ref ?? r.description}`}>{sign(r.delta)}</td><td data-label={t('items.uom')}>{r.uom}</td></tr>)}</tbody></table></div>}
        {kind === 'bbs' && d.byDia.length > 0 && <div className="table-wrap" role="region" aria-label={t('delta.byDia')} tabIndex={0}><table className="data-table" data-testid="delta-dia"><caption>{t('delta.byDia')}</caption><thead><tr><th scope="col">{t('bbs.dia')}</th><th scope="col">{t('delta.beforeKg')}</th><th scope="col">{t('delta.nowKg')}</th><th scope="col">{t('delta.changeKg')}</th></tr></thead><tbody>{d.byDia.map((x) => <tr key={x.dia}><th scope="row" data-label={t('bbs.dia')}>{t('mtoDelta.mm', { dia: x.dia ?? '' })}</th><td data-label={t('delta.beforeKg')}>{qty(x.from)}</td><td data-label={t('delta.nowKg')}>{qty(x.to)}</td><td data-label={t('delta.changeKg')}>{sign(x.delta)}</td></tr>)}</tbody></table></div>}
        <p className="small hr-links" data-testid="delta-links"><Link to={href(d.current.id)}>{d.current.ref}</Link>{kind === 'takeoff' && <> · <Link to={`/est/mto-explosion?kind=takeoff&id=${d.current.id}`}>{t('exp.title')}</Link></>}{kind === 'bbs' && <> · <Link to={`/est/bbs-summary?bbsId=${d.current.id}`}>{t('bbs.summary')}</Link></>} · {lists}</p>
      </>)}
    </section>
  );
}
