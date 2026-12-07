import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useT } from '../../platform/i18n/index.js';
import StatusBadge from '../../platform/design/StatusBadge.jsx';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { Field, Link, usePageTitle } from '../core/pages/ui.jsx';
import { RAG_TONE, p3 } from './api.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useFlagOn } from '../../platform/shell/api.js';
import { AsOf, writeParam } from '../bd/cls.js';
import './proj-cls.css';

// Portfolio Overview (part 10.08, FR-05): every project the person may see with its health, the overdue milestones, the critical risks and the open issues; the counters filter by health and every card opens Project 360.
// P333: read in India time with Refresh; the health, the search and the filters in the address (a reload, a shared link and Back from Project 360 return to the same cards); the counters say which one is
// chosen and how many projects match; the tiles and cards a stable grid from the tokens (inline pixel styles before); 44 px targets. The projects, health and counts are the server's, within the person's scope.
const FILTERS = [['state', 'states'], ['clientId', 'clients'], ['type', 'types'], ['stage', 'stages']];
export default function PortfolioPage() {
  const t = useT('proj');
  usePageTitle(t('p3.portfolioTitle'));
  const sp = new URLSearchParams(window.location.search);
  const [health, setHealth0] = useState(sp.get('health') ?? ''); const setHealth = (v) => { setHealth0(v); writeParam('health', v); };
  const [search, setSearch0] = useState(sp.get('q') ?? ''); const setSearch = (v) => { setSearch0(v); writeParam('q', v.trim()); };
  // PACK-16 (ff.proj.pack16): filters by state (the GST state of the project's registrations), client, type and stage
  const pack16 = useFlagOn('ff.proj.pack16');
  const [flt, setFlt0] = useState(() => Object.fromEntries(FILTERS.map(([k]) => [k, sp.get(k) ?? ''])));
  const setFlt = (v) => { setFlt0(v); for (const [k] of FILTERS) writeParam(k, v[k]); };
  const chosen = pack16 ? Object.fromEntries(Object.entries(flt).filter(([, v]) => v)) : {};
  const d = useQuery({ queryKey: ['proj', 'portfolio', health, search.trim(), chosen], queryFn: () => p3.portfolio({ ...(health ? { health } : {}), ...(search.trim() ? { q: search.trim() } : {}), ...chosen }), retry: false, placeholderData: (p) => p });
  if (d.error?.status === 403) return <NoPermission what={t('p3.portfolioTitle')} permission="proj.p360.view" />;
  if (d.isPending) return <Skeleton label={t('p3.portfolioTitle')} rows={6} />;
  if (d.isError) return <ErrorState error={d.error} onRetry={d.refetch} />;
  const { projects, summary } = d.data;
  const tile = (k, n) => (
    <li key={k}><button type="button" className={`btn pf-tile${health === k ? ' btn-primary' : ''}`} aria-pressed={health === k} onClick={() => setHealth(health === k ? '' : k)} data-testid={`pf-tile-${k}`}>
      <strong className="pf-tile-value">{n}</strong> {t(`p3.health.${k}`)}</button></li>
  );
  return (
    <section aria-labelledby="pf-h" data-testid="portfolio" className="hr-cls bd-pages">
      <header><PageHeader id="pf-h" title={t('p3.portfolioTitle')} /></header>
      <AsOf query={d} t={t} testid="pf-asof" />
      <ul className="pf-tiles" aria-label={t('p3.healthTitle')}>{[['RED', summary.red], ['AMBER', summary.amber], ['GREEN', summary.green], ['NONE', summary.none]].map(([k, n]) => tile(k, n))}</ul>
      <div className="actions-row no-print">
        <Field label={t('p3.search')} name="q"><input id="pf-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} data-testid="pf-search" /></Field>
        {pack16 && d.data.options && FILTERS.map(([k, list]) => (
          <Field key={k} label={t(`p3.f.${k}`)} name={`pf-${k}`}><select value={flt[k]} onChange={(e) => setFlt({ ...flt, [k]: e.target.value })} data-testid={`pf-filter-${k}`}>
            <option value="">{t('p3.f.any')}</option>{d.data.options[list].map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></Field>))}
        {(health || search || Object.keys(chosen).length > 0) && <button type="button" className="btn" onClick={() => { setHealth(''); setSearch(''); setFlt(Object.fromEntries(FILTERS.map(([k]) => [k, '']))); }} data-testid="pf-clear">{t('p3.clear')}</button>}
      </div>
      <p className="muted small" role="status" data-testid="pf-count">{t('p3.showing', { n: projects.length })}</p>
      {projects.length === 0 ? <EmptyState title={t('p3.noProjects')} message={t('p3.noProjectsText')} /> : (
        <div className="p3-grid" data-testid="pf-grid">
          {projects.map((p) => (
            <article key={p.projectId} className="mdm-panel" data-testid={`pf-card-${p.code}`} data-health={p.health} aria-labelledby={`pf-${p.code}`}>
              <h2 id={`pf-${p.code}`} className="pf-card-title"><Link to={`/proj/project-360?projectId=${p.projectId}`}>{p.code}</Link> · {p.name}</h2>
              <p><StatusBadge status={RAG_TONE[p.health]} label={p.health === 'NONE' ? t('p3.noData') : t(`p3.health.${p.health}`)} /> <span className="muted">{p.lifecycleLabel} · {p.pm ?? '—'}</span></p>
              <ul className="muted small pf-health">{p.healthItems.map((h) => <li key={h.code}><StatusBadge status={RAG_TONE[h.level]} label={h.label} /></li>)}</ul>
              <dl className="p3-figures"><div><dt>{t('p3.overdueMilestones')}</dt><dd>{p.overdueMilestones}</dd></div>{p.criticalRisks != null && <div><dt>{t('p3.criticalRisks')}</dt><dd>{p.criticalRisks}</dd></div>}{p.openIssues != null && <div><dt>{t('p3.openIssues')}</dt><dd>{p.openIssues}</dd></div>}</dl>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
