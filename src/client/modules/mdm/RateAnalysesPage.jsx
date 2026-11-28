import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate } from '../../platform/format.js';
import { Link, Pager, downloadCsv, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { ANALYSIS_STATUS, SCOPE_LABEL, rates } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Rate Analyses (Administration, part 06.06): the register of analysed unit rates, one row per version, with search and filters (status, scope, latest version only), New (from a template such as M25
// concrete or brickwork, from a work item's bill of resources, or blank) and the CSV export. Each row opens the analysis with its components, add-ons, SOR comparison and versions.
// PACK-29 (D-874): the text comes from the `est` catalogue (rap.*) in en, hi and te.
const PAGE = 50;
export const inr = (v) => (v == null ? '—' : Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
export default function RateAnalysesPage() {
  const t = useT('est'); usePageTitle(t('rap.title'));
  const [f, setF] = useState({ q: '', status: '', scope: '', current: 'true' });
  const [page, setPage] = useState(1);
  const [tpl, setTpl] = useState('');
  const [error, setError] = useState(null);
  const q = useQuery({ queryKey: ['mdm', 'rates', 'analyses', f, page], queryFn: () => rates.analyses({ ...f, limit: PAGE, offset: (page - 1) * PAGE }), retry: false });
  if (q.error?.status === 403) return <NoPermission what={t('rap.what')} permission="mdm.analyse.view" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (q.isPending) return <Skeleton label={t('rap.loading')} rows={6} />;
  const d = q.data;
  const set = (p) => { setF({ ...f, ...p }); setPage(1); };
  const exportCsv = async () => { setError(null); try { downloadCsv('rate-analyses.csv', await rates.fetchText(`/mdm/analyses/export?${new URLSearchParams(Object.entries(f).filter(([, v]) => v))}`)); } catch (err) { setError(errorInfo(err)); } };
  return (
    <section aria-labelledby="ra-title" data-testid="rate-analyses" className="fin-page">
      <PageHeader id="ra-title" title={t('rap.title')} actions={<><div className="actions-row">
          {d.canCreate && <><label className="sr-only" htmlFor="ra-tpl">{t('rap.startFrom')}</label><select id="ra-tpl" value={tpl} onChange={(e) => setTpl(e.target.value)} data-testid="ra-template"><option value="">{t('rap.blankOrWork')}</option>{d.templates.map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}</select>
            <button type="button" className="btn btn-primary btn-small" onClick={() => navigateTo(`/admin/rate-analyses/analysis?new=1${tpl ? `&template=${tpl}` : ''}`)} data-testid="ra-new">{t('rap.new')}</button></>}
          {d.canExport && <button type="button" className="btn btn-small" onClick={exportCsv} data-testid="ra-export">{t('rap.export')}</button>}
          <Link to="/admin/rate-analyses/impact">{t('rap.impact')}</Link>
        </div></>} />
      {error?.form && <p className="field-error" role="alert">{error.form}</p>}
      <div className="filters" role="search">
        <label>{t('rap.search')} <input type="search" value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder={t('rap.searchHint')} data-testid="ra-q" /></label>
        <label>{t('rap.status')} <select value={f.status} onChange={(e) => set({ status: e.target.value })} data-testid="ra-status"><option value="">{t('rap.all')}</option>{Object.keys(ANALYSIS_STATUS).map((k) => <option key={k} value={k}>{t(`rap.status.${k}`)}</option>)}</select></label>
        <label>{t('rap.scope')} <select value={f.scope} onChange={(e) => set({ scope: e.target.value })}><option value="">{t('rap.all')}</option>{Object.keys(SCOPE_LABEL).map((k) => <option key={k} value={k}>{t(`rap.scope.${k}`)}</option>)}</select></label>
        <label>{t('rap.versionsF')} <select value={f.current} onChange={(e) => set({ current: e.target.value })}><option value="true">{t('rap.latestOnly')}</option><option value="">{t('rap.everyVersion')}</option></select></label>
      </div>
      {d.rows.length === 0 ? <EmptyState title={t('rap.emptyTitle')} message={d.canCreate ? t('rap.emptyCreate') : t('rap.emptyView')} /> : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('rap.title')}><table className="grid"><thead><tr><th>{t('rap.col.analysis')}</th><th>{t('rap.col.workItem')}</th><th>{t('rap.scope')}</th><th>{t('rap.col.state')}</th><th className="num">{t('rap.col.unitRate')}</th><th>{t('rap.col.per')}</th><th>{t('rap.col.from')}</th><th>{t('rap.status')}</th></tr></thead>
          <tbody>{d.rows.map((a) => <tr key={a.id} data-testid="ra-row"><th scope="row" data-label={t('rap.col.analysis')}><Link to={`/admin/rate-analyses/analysis?id=${a.id}`}>{a.ref}</Link><div className="small">{a.title}</div></th><td data-label={t('rap.col.workItem')}>{a.workItem?.code}</td><td data-label={t('rap.scope')}>{t(`rap.scope.${a.scope}`)}{a.project ? <div className="muted small">{a.project.code}</div> : null}</td><td data-label={t('rap.col.state')}>{a.region ?? t('rap.allRegions')}</td><td className="num" data-label={t('rap.col.unitRate')}>{inr(a.unitRate)}</td><td data-label={t('rap.col.per')}>{a.basisUom}</td><td data-label={t('rap.col.from')}>{formatDate(a.effectiveFrom)}{a.effectiveTo ? <div className="muted small">{t('rap.to', { date: formatDate(a.effectiveTo) })}</div> : null}</td><td data-label={t('rap.status')}><StatusBadge status={ANALYSIS_STATUS[a.status][0]} label={t(`rap.status.${a.status}`)} /></td></tr>)}</tbody></table></div>)}
      <Pager meta={{ page, pageSize: PAGE, total: d.total, totalPages: Math.max(1, Math.ceil(d.total / PAGE)) }} page={page} setPage={setPage} noun={t('rap.noun')} />
    </section>
  );
}
