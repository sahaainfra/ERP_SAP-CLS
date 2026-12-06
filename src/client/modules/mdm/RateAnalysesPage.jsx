import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { formatDate, formatDateTime } from '../../platform/format.js';
import { Field, Link, Pager, downloadCsv, errorInfo, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { ANALYSIS_STATUS, SCOPE_LABEL, rates } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './RateAnalysesPage.css';

// Rate Analyses (Administration, part 06.06): the register of analysed unit rates, one row per version, with search and filters (status, scope, latest version only), New (from a template such as M25
// concrete or brickwork, from a work item's bill of resources, or blank) and the CSV export. Each row opens the analysis with its components, add-ons, SOR comparison and versions.
// PACK-29 (D-874): the text comes from the `est` catalogue (rap.*) in en, hi and te.
// P166: the filters and the page are in the address (a reload, a link or Back from an analysis keeps them); totals with the filters said; the export is the server's (every matching row, audited)
// with its progress and a failure said; a failed refresh keeps the rows with Try again; nothing matching is said with Clear filters; on a phone the filters fold into a sheet; 44 px targets.
const PAGE = 50;
const BLANK = { q: '', status: '', scope: '', current: 'true', page: 1 };
export const inr = (v) => (v == null ? '—' : Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
/** The filters of the address; anything the server would refuse is dropped. */
export const fromSearch = (search) => {
  const p = new URLSearchParams(search);
  const status = p.get('status') ?? '';
  const scope = p.get('scope') ?? '';
  return { q: (p.get('q') ?? '').slice(0, 60), status: status in ANALYSIS_STATUS ? status : '', scope: scope in SCOPE_LABEL ? scope : '', current: p.get('versions') === 'all' ? '' : 'true', page: Math.max(1, Math.floor(Number(p.get('page'))) || 1) };
};
/** The server's filters (GET /mdm/analyses and its export). */
export const query = (f) => ({ q: f.q.trim() || undefined, status: f.status || undefined, scope: f.scope || undefined, current: f.current || undefined });
/** The address of the filters: only what differs from the plain register. */
export const toSearch = (f) => {
  const p = new URLSearchParams();
  if (f.q.trim()) p.set('q', f.q.trim());
  if (f.status) p.set('status', f.status);
  if (f.scope) p.set('scope', f.scope);
  if (!f.current) p.set('versions', 'all');
  if (f.page > 1) p.set('page', String(f.page));
  return p.toString();
};
const wide = () => typeof window.matchMedia !== 'function' || window.matchMedia('(min-width: 48rem)').matches;

export default function RateAnalysesPage() {
  const t = useT('est'); usePageTitle(t('rap.title'));
  const [f, setF] = useState(() => fromSearch(window.location.search));
  const [tpl, setTpl] = useState('');
  const [error, setError] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [sheet, setSheet] = useState(wide);
  const q = useQuery({ queryKey: ['mdm', 'rates', 'analyses', query(f), f.page], queryFn: () => rates.analyses({ ...query(f), limit: PAGE, offset: (f.page - 1) * PAGE }), retry: false, placeholderData: (x) => x });
  const kept = useRef(null);
  if (q.data && !q.isPlaceholderData) kept.current = { data: q.data, at: q.dataUpdatedAt };
  useEffect(() => {
    const s = toSearch(f);
    const url = `${window.location.pathname}${s ? `?${s}` : ''}`;
    if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, '', url);
  }, [f]);
  useEffect(() => { const back = () => setF(fromSearch(window.location.search)); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  // a page past the end (an old link, or rows that went): the last page there is
  const pages = q.data && !q.isPlaceholderData ? Math.max(1, Math.ceil(q.data.total / PAGE)) : null;
  useEffect(() => { if (pages && f.page > pages) setF((x) => ({ ...x, page: pages })); }, [pages, f.page]);
  const d = q.data ?? (q.isError ? kept.current?.data : undefined);
  if (q.error?.status === 403) return <NoPermission what={t('rap.what')} permission="mdm.analyse.view" />;
  if (!d && q.isError) return <ErrorState error={q.error} onRetry={q.refetch} />;
  if (!d) return <Skeleton label={t('rap.loading')} rows={6} />;
  const set = (p) => setF({ ...f, ...p, page: 1 });
  const exportCsv = async () => {
    setError(null); setExporting(true);
    try { downloadCsv('rate-analyses.csv', await rates.fetchText(`/mdm/analyses/export?${new URLSearchParams(Object.entries(query(f)).filter(([, v]) => v))}`), undefined, d.total, query(f)); } catch (err) { setError(err?.status ? errorInfo(err) : { form: t('rap.exportFailed') }); } finally { setExporting(false); }
  };
  const changed = toSearch({ ...f, page: 1 }) !== '';
  const summary = [f.q.trim() && t('rap.sumSearch', { q: f.q.trim() }), f.status ? t(`rap.status.${f.status}`) : t('rap.allStatuses'), f.scope ? t(`rap.scope.${f.scope}`) : t('rap.allScopes'), f.current ? t('rap.latestOnly') : t('rap.everyVersion')].filter(Boolean).join(' · ');
  const first = d.total ? (f.page - 1) * PAGE + 1 : 0;
  const last = Math.min(d.total, (f.page - 1) * PAGE + d.rows.length);
  const fetched = formatDateTime(new Date(q.isError ? kept.current?.at ?? Date.now() : q.dataUpdatedAt).toISOString());
  return (
    <section aria-labelledby="ra-title" data-testid="rate-analyses" className="fin-page ra-page">
      <PageHeader id="ra-title" title={t('rap.title')} actions={<><div className="actions-row">
          {d.canCreate && <><label className="sr-only" htmlFor="ra-tpl">{t('rap.startFrom')}</label><select id="ra-tpl" value={tpl} onChange={(e) => setTpl(e.target.value)} data-testid="ra-template"><option value="">{t('rap.blankOrWork')}</option>{d.templates.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}</select>
            <button type="button" className="btn btn-primary btn-small" onClick={() => navigateTo(`/admin/rate-analyses/analysis?new=1${tpl ? `&template=${tpl}` : ''}`)} data-testid="ra-new">{t('rap.new')}</button></>}
          <Link to="/admin/rate-analyses/impact">{t('rap.impact')}</Link>
        </div></>} />
      {error?.form && <p className="field-error" role="alert" data-testid="ra-error">{error.form}</p>}
      <details className="ra-sheet" open={sheet} onToggle={(e) => setSheet(e.currentTarget.open)} data-testid="ra-sheet">
        <summary data-testid="ra-sheet-toggle">{t('rap.filters')}{changed && !sheet ? ` · ${summary}` : ''}</summary>
        <div className="filters ra-filters" role="search">
          <Field label={t('rap.search')} name="raq" error={null}><input type="search" value={f.q} maxLength={60} onChange={(e) => set({ q: e.target.value })} placeholder={t('rap.searchHint')} data-testid="ra-q" /></Field>
          <Field label={t('rap.status')} name="rastatus" error={null}><select value={f.status} onChange={(e) => set({ status: e.target.value })} data-testid="ra-status"><option value="">{t('rap.all')}</option>{Object.keys(ANALYSIS_STATUS).map((k) => <option key={k} value={k}>{t(`rap.status.${k}`)}</option>)}</select></Field>
          <Field label={t('rap.scope')} name="rascope" error={null}><select value={f.scope} onChange={(e) => set({ scope: e.target.value })} data-testid="ra-scope"><option value="">{t('rap.all')}</option>{Object.keys(SCOPE_LABEL).map((k) => <option key={k} value={k}>{t(`rap.scope.${k}`)}</option>)}</select></Field>
          <Field label={t('rap.versionsF')} name="raversions" error={null}><select value={f.current} onChange={(e) => set({ current: e.target.value })} data-testid="ra-versions"><option value="true">{t('rap.latestOnly')}</option><option value="">{t('rap.everyVersion')}</option></select></Field>
          <div className="ra-filter-actions">
            <button type="button" className="btn" onClick={() => setF(BLANK)} disabled={!changed} data-testid="ra-clear">{t('rap.clear')}</button>
            {d.canExport && <button type="button" className="btn" onClick={exportCsv} disabled={!d.total || exporting} aria-busy={exporting} data-testid="ra-export">{exporting ? t('rap.exporting') : t('rap.exportN', { n: d.total })}</button>}
          </div>
        </div>
      </details>
      <dl className="ra-totals" aria-label={t('rap.totals')} data-testid="ra-totals">
        <div><dt>{t('rap.matching')}</dt><dd data-testid="ra-total">{d.total}</dd></div>
        <div><dt>{t('rap.shown')}</dt><dd data-testid="ra-shown">{d.total ? `${first}–${last}` : '0'}</dd></div>
        <div><dt>{t('rap.filters')}</dt><dd data-testid="ra-summary">{summary}</dd></div>
      </dl>
      <p className="muted small" data-testid="ra-fetched">{t('rap.fetchedAt', { at: fetched })}</p>
      {q.isError && <div className="mdm-banner ra-stale" role="alert" data-testid="ra-stale"><p>{t('rap.stale', { at: fetched })}</p><button type="button" className="btn" onClick={() => q.refetch()} data-testid="ra-retry">{t('rap.tryAgain')}</button></div>}
      {d.rows.length === 0 ? (changed ? <div data-testid="ra-empty"><EmptyState compact title={t('rap.noneMatch')} message={t('rap.noneMatchMessage')} /></div> : <EmptyState title={t('rap.emptyTitle')} message={d.canCreate ? t('rap.emptyCreate') : t('rap.emptyView')} />) : (
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t('rap.title')}><table className="grid"><thead><tr><th>{t('rap.col.analysis')}</th><th>{t('rap.col.workItem')}</th><th>{t('rap.scope')}</th><th>{t('rap.col.state')}</th><th className="num">{t('rap.col.unitRate')}</th><th>{t('rap.col.per')}</th><th>{t('rap.col.from')}</th><th>{t('rap.status')}</th></tr></thead>
          <tbody>{d.rows.map((a) => <tr key={a.id} data-testid="ra-row"><th scope="row" data-label={t('rap.col.analysis')}><Link to={`/admin/rate-analyses/analysis?id=${a.id}`}>{a.ref}</Link><div className="small">{a.title}</div></th><td data-label={t('rap.col.workItem')}>{a.workItem?.code}</td><td data-label={t('rap.scope')}>{t(`rap.scope.${a.scope}`)}{a.project ? <div className="muted small">{a.project.code}</div> : null}</td><td data-label={t('rap.col.state')}>{a.region ?? t('rap.allRegions')}</td><td className="num" data-label={t('rap.col.unitRate')}>{inr(a.unitRate)}</td><td data-label={t('rap.col.per')}>{a.basisUom}</td><td data-label={t('rap.col.from')}>{formatDate(a.effectiveFrom)}{a.effectiveTo ? <div className="muted small">{t('rap.to', { date: formatDate(a.effectiveTo) })}</div> : null}</td><td data-label={t('rap.status')}><StatusBadge status={ANALYSIS_STATUS[a.status][0]} label={t(`rap.status.${a.status}`)} /></td></tr>)}</tbody></table></div>)}
      <Pager meta={{ page: f.page, pageSize: PAGE, total: d.total, totalPages: Math.max(1, Math.ceil(d.total / PAGE)) }} page={f.page} setPage={(page) => setF({ ...f, page })} noun={t('rap.noun')} />
    </section>
  );
}
