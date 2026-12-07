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

// Material Requirement Explosion (part 09.02, FR-04, FR-06): the materials a take-off revision needs: each BOQ quantity times the components of its work item's bill of resources (06.03) with their wastage, or the material
// item of an engineering MTO line as given; the steel of a bar bending schedule by diameter. A released revision shows the requirements stored for estimation and MRP; a draft shows them worked out live.
// P300: what is exploded said first (the revision, stored for MRP or worked out live from a draft); read in India time; each row with its net quantity, wastage, gross quantity and unit, the table a labelled
// scroll region with its caption; the lines that could not be exploded (no work item, no bill of resources) flagged in their own panel with the reason, so no quantity is assumed; "nothing to explode" said;
// the sheet, its delta and the lists linked by right; 44 px targets. Every figure is the server's.
export default function MtoExplosionPage() {
  const t = useT('est');
  usePageTitle(t('exp.title'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const sp = useSearch(); const kind = sp.get('kind') === 'bbs' ? 'bbs' : 'takeoff'; const id = Number(sp.get('id')) || null;
  const q = useQuery({ queryKey: ['est', 'explosion', kind, id], queryFn: () => mto.explosion(kind, id), enabled: Boolean(id), retry: false });
  const r = q.data;
  const href = (x) => (kind === 'bbs' ? `/est/bbs/sheet?id=${x}` : `/est/takeoff?id=${x}`);
  const chart = r && r.rows.length > 0 && r.rows.length <= 30 && { categories: r.rows.map((x) => x.itemCode ?? x.description), series: [{ name: t('exp.net'), values: r.rows.map((x) => Number(x.net)) }, { name: t('exp.wastage'), values: r.rows.map((x) => Math.round((Number(x.qty) - Number(x.net)) * 1000) / 1000) }] };
  return (
    <section aria-labelledby="exp-h" data-testid="mto-explosion" className="hr-cls bd-pages">
      <PageHeader id="exp-h" title={t('exp.title')} />
      {!id ? <p className="muted" data-testid="exp-choose">{t('delta.choose')} {perms.includes('est.takeoff.view') && <Link to="/est/takeoffs">{t('to.list')}</Link>}</p> : q.isPending ? <Skeleton label={t('exp.title')} rows={4} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : (<>
        <p data-testid="exp-head"><Link to={href(r.source.id)}>{r.source.ref}</Link> · {r.stored ? t('exp.stored') : t('exp.live')}</p>
        <AsOf query={q} t={t} testid="exp-asof" />
        {r.unexploded.length > 0 && <div className="mdm-panel" role="note" data-testid="exp-unexploded"><h2>{t('exp.unexploded')}</h2><p className="small muted">{t('exp.unexplodedHelp')}</p><ul className="mdm-list">{r.unexploded.map((u, i) => <li key={i}>{u.ref ?? u.description}: {qty(u.qty)} {u.uom} · {u.reason}</li>)}</ul></div>}
        {r.rows.length === 0 ? <p className="muted" role="status" data-testid="exp-none">{t('exp.none')}</p> : (<>
          {chart && <Chart type="stacked" data={chart} title={t('exp.chart')} exportName="material-requirements" />}
          <div className="table-wrap" role="region" aria-label={t('exp.title')} tabIndex={0}><table className="data-table" data-testid="exp-table"><caption className="sr-only">{t('exp.caption', { ref: r.source.ref, n: r.rows.length })}</caption><thead><tr><th scope="col">{t('comp.item')}</th><th scope="col">{t('comp.description')}</th><th scope="col">{t('exp.net')}</th><th scope="col">{t('exp.wastagePct')}</th><th scope="col">{t('exp.qty')}</th><th scope="col">{t('items.uom')}</th><th scope="col">{t('exp.from')}</th></tr></thead>
            <tbody>{r.rows.map((x, i) => <tr key={i} data-testid={`exp-row-${x.itemCode ?? x.description}`}><td data-label={t('comp.item')}>{x.itemCode ?? '—'}</td><th scope="row" data-label={t('comp.description')}>{x.description}</th><td data-label={t('exp.net')}>{qty(x.net)}</td><td data-label={t('exp.wastagePct')}>{x.wastagePct}%</td><td data-label={t('exp.qty')} data-testid={`exp-qty-${x.itemCode ?? x.description}`}>{qty(x.qty)}</td><td data-label={t('items.uom')}>{x.uom}</td><td data-label={t('exp.from')}>{x.from}</td></tr>)}</tbody></table></div>
        </>)}
        <p className="small hr-links" data-testid="exp-links"><Link to={href(r.source.id)}>{r.source.ref}</Link> · <Link to={`/est/mto-delta?kind=${kind}&id=${r.source.id}`}>{t('to.delta')}</Link>{perms.includes('est.takeoff.view') && <> · <Link to="/est/takeoffs">{t('to.list')}</Link></>}{perms.includes('est.bb.view') && <> · <Link to="/est/bbs">{t('bbs.list')}</Link></>}</p>
      </>)}
    </section>
  );
}
