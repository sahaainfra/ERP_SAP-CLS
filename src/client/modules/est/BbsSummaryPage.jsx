import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import Chart from '../../platform/charts/Chart.jsx';
import { LookupField } from '../../platform/forms/LookupField.jsx';
import { ErrorState, Skeleton } from '../../platform/feedback/states.jsx';
import { Link, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { mto, qty } from './api.js';
import { useParam } from './parts.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import AsOf from '../hr/AsOf.jsx';
import '../hr/hr-pages.css';

// BBS Summary by Diameter (part 09.02, FR-02): the reinforcement steel of the released bar bending schedules of a project (or of one schedule) by diameter: bar marks, bars, total length, weight in kg and tonnes, for the
// procurement of steel; each schedule links back.
// P298: the project (or the one schedule) in the address (`projectId`, `bbsId`), kept on reload and Back; the total weight first (on a phone too), then the chart and the exact table with its total row; read in
// India time; what is summed said in words (released schedules of the project, or this schedule); "no released schedule" told apart from a zero weight; the table a labelled scroll region with its caption; each
// schedule and the list linked, the take-offs by right; 44 px targets. Every figure is the server's (IS 2502 weights, d x d / 162 kg/m, as the BBS editor).
export default function BbsSummaryPage() {
  const t = useT('est');
  usePageTitle(t('bbs.summary'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const [bbsId, setBbsId] = useParam('bbsId');
  const [projectId, setProjectId] = useParam('projectId');
  const q = useQuery({ queryKey: ['est', 'bbs-summary', projectId, bbsId], queryFn: () => mto.summary({ projectId, bbsId }), retry: false });
  const r = q.data;
  const chart = r && r.rows.length > 0 && { categories: r.rows.map((x) => t('bbsSummary.mm', { dia: x.dia ?? '' })), series: [{ name: t('bbs.weightKg'), values: r.rows.map((x) => Number(x.weightKg)) }] };
  return (
    <section aria-labelledby="bsum-h" data-testid="bbs-summary" className="hr-cls bd-pages">
      <PageHeader id="bsum-h" title={t('bbs.summary')} />
      {!bbsId ? <form className="filters" onSubmit={(e) => e.preventDefault()} aria-label={t('cmp.params')}><LookupField id="bsum-project" label={t('new.project')} lookup="iam/projects" value={projectId} onChange={setProjectId} compact /></form>
        : <p className="small"><button type="button" className="btn" onClick={() => setBbsId(null)} data-testid="bsum-all">{t('bbs.allSchedules')}</button></p>}
      <p className="small muted" data-testid="bsum-scope">{bbsId ? t('bbs.oneSchedule') : projectId ? t('bbs.releasedOnly') : t('bbs.releasedAll')}</p>
      {q.isPending ? <Skeleton label={t('bbs.summary')} rows={4} /> : q.isError ? <ErrorState error={q.error} onRetry={q.refetch} /> : (<>
        <AsOf query={q} t={t} testid="bsum-asof" />
        {r.rows.length === 0 ? <p className="muted" role="status" data-testid="bsum-none">{t('bbs.noSummary')}</p> : (<>
          <dl className="op-figures"><div><dt>{t('bbs.weight')}</dt><dd data-testid="bsum-total">{qty(r.totalKg)}{' '}{t('bbsSummary.kgMt', { totalMt: r.totalMt ?? '' })}</dd></div><div><dt>{t('bbs.schedules')}</dt><dd data-testid="bsum-count">{r.schedules.length}</dd></div></dl>
          {chart && <Chart type="bar" data={chart} title={t('bbs.chart')} exportName="bbs-by-diameter" />}
          <div className="table-wrap" role="region" aria-label={t('bbs.summary')} tabIndex={0}><table className="data-table" data-testid="bsum-table">
            <caption className="sr-only">{t('bbs.summaryCaption', { kg: qty(r.totalKg), n: r.rows.length })}</caption>
            <thead><tr><th scope="col">{t('bbs.dia')}</th><th scope="col">{t('bbs.marks')}</th><th scope="col">{t('bbs.nos')}</th><th scope="col">{t('bbs.total')}</th><th scope="col">{t('bbs.weightKg')}</th><th scope="col">{t('bbsSummary.mt')}</th></tr></thead>
            <tbody>{r.rows.map((d) => <tr key={d.dia} data-testid={`bsum-${d.dia}`}><th scope="row" data-label={t('bbs.dia')}>{t('bbsSummary.mm', { dia: d.dia ?? '' })}</th><td data-label={t('bbs.marks')}>{d.marks}</td><td data-label={t('bbs.nos')}>{d.bars}</td><td data-label={t('bbs.total')}>{qty(d.totalLength)}</td><td data-label={t('bbs.weightKg')}>{qty(d.weightKg)}</td><td data-label={t('bbsSummary.mt')}>{d.weightMt}</td></tr>)}</tbody>
            <tfoot><tr data-testid="bsum-total-row"><th scope="row">{t('bbs.totalRow')}</th><td colSpan={3} /><td data-label={t('bbs.weightKg')}>{qty(r.totalKg)}</td><td data-label={t('bbsSummary.mt')}>{r.totalMt}</td></tr></tfoot></table></div>
          <h2>{t('bbs.schedules')}</h2>
          <ul className="mdm-list" data-testid="bsum-schedules">{r.schedules.map((x) => <li key={x.id}><Link to={`/est/bbs/sheet?id=${x.id}`}>{x.ref}</Link> · {x.member} · {qty(x.weightKg)}{' '}{t('bbsSummary.kg')}</li>)}</ul>
        </>)}
      </>)}
      <p className="small hr-links" data-testid="bsum-links"><Link to="/est/bbs">{t('bbs.list')}</Link>{perms.includes('est.takeoff.view') && <> · <Link to="/est/takeoffs">{t('to.list')}</Link></>}</p>
    </section>
  );
}
