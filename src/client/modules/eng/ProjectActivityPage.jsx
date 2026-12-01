import { useEffect, useState } from 'react';
import { EmptyState, ErrorState, NoPermission, Skeleton } from '../../platform/feedback/states.jsx';
import { EventList } from '../../platform/collab/CollabTabs.jsx';
import { useProjectFeed } from '../../platform/collab/api.js';
import { navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Project Activity Feed (part 04.14, section 7.3): what happened across a project's records, newest first: changes, approvals, workflow steps, comments, documents and tasks, with filters. A row opens the record it is
// about, if the person may open it. The person sees only the projects they hold the right for, and only the records they may open.
export default function ProjectActivityPage() {
  const t = useT('eng');
  usePageTitle(t('projectActivity.projectActivityFeed'));
  const [filters, setFilters] = useState({ projectId: '', kinds: '', from: '', to: '', q: '', limit: 50, offset: 0 });
  const params = { ...filters, kinds: filters.kinds || undefined, projectId: filters.projectId || undefined };
  const q = useProjectFeed(params);
  const projects = q.data?.projects ?? [];
  useEffect(() => { if (!filters.projectId && projects.length === 1) setFilters((f) => ({ ...f, projectId: String(projects[0].id) })); }, [projects, filters.projectId]);
  return (
    <section aria-labelledby="paf-title" data-testid="project-activity">
      <PageHeader id="paf-title" title={t('projectActivity.projectActivityFeed')} subtitle={t('projectActivity.whatHappenedAcrossThe')} />
      {q.isPending && <Skeleton label={t('projectActivity.loadingTheProjects')} />}
      {q.isError && (q.error?.status === 403 ? <NoPermission what="the project activity feed" permission="col.activity.view" /> : <ErrorState error={q.error} onRetry={q.refetch} />)}
      {q.data && projects.length === 0 && <EmptyState title={t('projectActivity.noProjectsToShow')} message="You do not hold the right to see the activity of any project. Ask your project manager or administrator." />}
      {q.data && projects.length > 0 && (
        <>
          <label className="field"><span>{t('projectActivity.project')}</span>
            <select value={filters.projectId} onChange={(e) => setFilters({ ...filters, projectId: e.target.value, offset: 0, limit: 50 })} data-testid="paf-project">
              <option value="">{t('projectActivity.chooseAProject')}</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.code} {p.name}</option>)}
            </select>
          </label>
          {!filters.projectId ? <EmptyState compact title={t('projectActivity.chooseAProject')} message="The feed shows one project at a time." /> : <EventList data={q.data} query={q} filters={filters} setFilters={setFilters} withRecord navigate={navigateTo} />}
        </>
      )}
    </section>
  );
}
