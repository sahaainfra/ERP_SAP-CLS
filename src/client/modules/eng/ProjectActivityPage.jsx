import Truncate from '../../platform/design/Truncate.jsx';
import './eng-pages.css';
import { useEffect, useRef, useState } from 'react';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { EventList } from '../../platform/collab/CollabTabs.jsx';
import { useProjectFeed } from '../../platform/collab/api.js';
import { formatDate } from '../../platform/format.js';
import { navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './ProjectActivityPage.css';

// Project Activity Feed (part 04.14, section 7.3): what happened across a project's records, newest first: changes, approvals, workflow steps, comments, documents and tasks, with filters. A row opens the record it is
// about, if the person may open it. The person sees only the projects they hold the right for, and only the records they may open.
// The project, kind, dates, search and page live in the address, so a reload, a shared link or Back opens the same feed. The dates are calendar days in India time (IST), as every time on the page is shown.
const PAGE = 50;
const KIND_KEYS = ['audit', 'approval', 'workflow', 'comment', 'document', 'task', 'message'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const fromUrl = () => {
  const s = new URLSearchParams(window.location.search);
  const day = (k) => (DAY.test(s.get(k) ?? '') ? s.get(k) : '');
  return {
    projectId: /^\d+$/.test(s.get('project') ?? '') ? s.get('project') : '',
    kinds: KIND_KEYS.includes(s.get('kind')) ? s.get('kind') : '',
    from: day('from'), to: day('to'),
    q: (s.get('q') ?? '').slice(0, 100),
    page: Math.max(1, Number.parseInt(s.get('page') ?? '1', 10) || 1),
  };
};
const toUrl = (f) => {
  const s = new URLSearchParams();
  if (f.projectId) s.set('project', f.projectId);
  if (f.kinds) s.set('kind', f.kinds);
  if (f.from) s.set('from', f.from);
  if (f.to) s.set('to', f.to);
  if (f.q) s.set('q', f.q);
  if (f.page > 1) s.set('page', String(f.page));
  const search = s.toString();
  return `${window.location.pathname}${search ? `?${search}` : ''}`;
};
// the first and last instant of a calendar day in IST, so "from 5 Dec" starts at 00:00 IST and not at 05:30 IST
const istStart = (d) => new Date(`${d}T00:00:00.000+05:30`).toISOString();
const istEnd = (d) => new Date(`${d}T23:59:59.999+05:30`).toISOString();

export default function ProjectActivityPage() {
  const t = useT('eng');
  usePageTitle(t('projectActivity.projectActivityFeed'));
  const initial = useRef(fromUrl()).current;
  const [filters, setFilters] = useState(initial);
  const [typed, setTyped] = useState(initial.q);
  const heading = useRef(null);
  useEffect(() => { const url = toUrl(filters); if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, '', url); }, [filters]);
  useEffect(() => { const back = () => { const u = fromUrl(); setFilters(u); setTyped(u.q); }; window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  // one request when the person stops typing, not one for each letter
  useEffect(() => { if (typed === filters.q) return undefined; const id = setTimeout(() => setFilters((f) => ({ ...f, q: typed, page: 1 })), 300); return () => clearTimeout(id); }, [typed, filters.q]);

  const badRange = Boolean(filters.from && filters.to && filters.from > filters.to);
  // the projects the person may see come from their own request, so a project they may not see does not hide the chooser
  const projectsQ = useProjectFeed({ limit: 1 });
  const projects = projectsQ.data?.projects ?? [];
  const params = {
    projectId: filters.projectId || undefined, kinds: filters.kinds || undefined, q: filters.q || undefined,
    from: filters.from ? istStart(filters.from) : undefined, to: filters.to ? istEnd(filters.to) : undefined,
    limit: PAGE, offset: (filters.page - 1) * PAGE,
  };
  const feed = useProjectFeed(params, { enabled: Boolean(filters.projectId) && !badRange, keep: true });
  useEffect(() => { if (!filters.projectId && projects.length === 1) setFilters((f) => ({ ...f, projectId: String(projects[0].id), page: 1 })); }, [projects, filters.projectId]);
  const d = badRange ? null : feed.data;
  const pages = d ? Math.max(1, Math.ceil(d.total / PAGE)) : 1;
  // a page past the end (a shared link after a filter narrowed the feed) goes to the last page
  useEffect(() => { if (d && filters.page > pages) setFilters((f) => ({ ...f, page: pages })); }, [d, filters.page, pages]);

  if (projectsQ.error?.status === 403) return <NoPermission what={t('engWhat.theProjectActivityFeed')} permission="col.activity.view" />;
  const chosen = projects.find((p) => String(p.id) === filters.projectId);
  // EventList keeps its own filter shape; the page adds the page number and resets it whenever a filter changes
  const listFilters = { kinds: filters.kinds, from: filters.from, to: filters.to, q: typed, offset: 0, limit: PAGE };
  const setListFilters = (n) => {
    if (n.q !== typed) { setTyped(n.q ?? ''); return; }
    setFilters((f) => ({ ...f, kinds: n.kinds ?? '', from: n.from ?? '', to: n.to ?? '', page: 1 }));
  };
  const goPage = (p) => { setFilters((f) => ({ ...f, page: p })); heading.current?.focus(); };
  const clear = () => { setTyped(''); setFilters((f) => ({ ...f, kinds: '', from: '', to: '', q: '', page: 1 })); };
  const kindLabel = filters.kinds ? t(`projectActivity.kind.${filters.kinds}`) : t('projectActivity.everything');
  const range = filters.from || filters.to ? t('projectActivity.range', { from: filters.from ? formatDate(istStart(filters.from)) : t('projectActivity.theStart'), to: filters.to ? formatDate(istStart(filters.to)) : t('projectActivity.today') }) : t('projectActivity.allDates');
  const filtered = Boolean(filters.kinds || filters.from || filters.to || filters.q);
  const first = d && d.total ? (filters.page - 1) * PAGE + 1 : 0;
  const last = d ? Math.min(d.total, (filters.page - 1) * PAGE + d.rows.length) : 0;

  return (
    <section aria-labelledby="paf-title" className="project-activity eng-workspace" data-testid="project-activity">
      <PageHeader id="paf-title" title={t('projectActivity.projectActivityFeed')} subtitle={t('projectActivity.whatHappenedAcrossThe')} />
      {projectsQ.isPending && <Skeleton label={t('projectActivity.loadingTheProjects')} />}
      {projectsQ.isError && <ErrorState error={projectsQ.error} onRetry={projectsQ.refetch} />}
      {projectsQ.data && projects.length === 0 && <EmptyState title={t('projectActivity.noProjectsToShow')} message={t('projectActivity.noProjectsMessage')} />}
      {projectsQ.data && projects.length > 0 && (
        <>
          <label className="field paf-project"><span>{t('projectActivity.project')}</span>
            <select value={filters.projectId} onChange={(e) => { setTyped(''); setFilters({ projectId: e.target.value, kinds: '', from: '', to: '', q: '', page: 1 }); }} data-testid="paf-project">
              <option value="">{t('projectActivity.chooseAProject')}</option>
              {filters.projectId && !chosen && <option value={filters.projectId}>{t('projectActivity.projectNumber', { id: filters.projectId })}</option>}
              {projects.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}
            </select>
          </label>
          {!filters.projectId ? <EmptyState compact title={t('projectActivity.chooseAProject')} message={t('projectActivity.oneProjectAtATime')} /> : (
            <>
              <p className="muted small" data-testid="paf-scope">{t('projectActivity.scope')}</p>
              {feed.error?.status === 403 ? <NoPermission what={t('engWhat.theActivityOfThisProject')} permission="col.activity.view" />
                : feed.isError ? <ErrorState error={feed.error} onRetry={feed.refetch} /> : null}
              {!feed.isError && (
                <>
                  <div className="paf-summary" data-testid="paf-summary">
                    <h2 id="paf-results" tabIndex={-1} ref={heading} className="paf-results-title">{chosen ? `${chosen.code} ${chosen.name}` : t('projectActivity.projectNumber', { id: filters.projectId })}</h2>
                    <dl className="paf-totals">
                      <div><dt><Truncate text={t('projectActivity.entries')} lines={2} /></dt><dd data-testid="paf-total">{d ? d.total : '…'}</dd></div>
                      <div><dt><Truncate text={t('projectActivity.showing')} lines={2} /></dt><dd>{kindLabel}</dd></div>
                      <div><dt><Truncate text={t('projectActivity.dates')} lines={2} /></dt><dd data-testid="paf-range">{range}</dd></div>
                    </dl>
                    <p className="muted small" role="status" data-testid="paf-status">
                      {feed.isFetching && d ? t('projectActivity.updating') : d && d.total > 0 ? t('projectActivity.showingRange', { first, last, total: d.total }) : ''}
                      {filters.q && d ? ` ${t('projectActivity.matching', { q: filters.q })}` : ''}
                    </p>
                    {filtered && <button type="button" className="btn" onClick={clear} data-testid="paf-clear"><Truncate text={t('projectActivity.clearFilters')} /></button>}
                  </div>
                  {badRange && <p className="field-error" role="alert" data-testid="paf-range-error">{t('projectActivity.badRange')}</p>}
                  <EventList data={d} query={badRange ? { isPending: false, isError: false } : feed} filters={listFilters} setFilters={setListFilters} withRecord navigate={navigateTo} paged />
                  {d && filtered && d.total === 0 && <p><button type="button" className="btn" onClick={clear}><Truncate text={t('projectActivity.clearFilters')} /></button></p>}
                  {d && d.total > PAGE && (
                    <nav className="pager" aria-label={t('projectActivity.pages')} data-testid="paf-pager">
                      <span>{t('projectActivity.pageOf', { page: filters.page, pages })}</span>
                      <button type="button" className="btn" disabled={filters.page <= 1} onClick={() => goPage(filters.page - 1)} data-testid="paf-newer"><Truncate text={t('projectActivity.newer')} /></button>
                      <button type="button" className="btn" disabled={filters.page >= pages} onClick={() => goPage(filters.page + 1)} data-testid="paf-older"><Truncate text={t('projectActivity.older')} /></button>
                    </nav>
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
