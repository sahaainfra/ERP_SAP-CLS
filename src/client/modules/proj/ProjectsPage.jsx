import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import '../hr/hr-pages.css';

// Project Portfolio (part 10.01, FR-06): every project with its lifecycle state, approval status, contract value, dates, manager and health (the schedule from its key dates now; budget, progress and safety join as those parts arrive).
// P303: the list's search, sort, page, size and filters in the address (a reload, a shared link and Back from a project return to the same rows); New project and Project from Award only with the right to create;
// the baseline packs, the portfolio overview and the WBS linked to those who may open them; 44 px targets. The rows, counts and export are the server's, within the person's project scope.
export default function ProjectsPage() {
  const t = useT('proj');
  usePageTitle(t('list.title'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const can = perms.includes('proj.project.create');
  const links = [['proj.project.create', '/proj/from-award', t('bl.fromAward')], ['proj.baseline_pack.view', '/proj/baseline-packs', t('bl.listTitle')], ['proj.p360.view', '/proj/portfolio', t('list.overview')], ['proj.wbs.view', '/proj/wbs', t('wbs.title')]].filter(([p]) => perms.includes(p));
  return (
    <section aria-labelledby="proj-list-h" data-testid="projects" className="hr-cls bd-pages">
      <PageHeader id="proj-list-h" srOnly title={t('list.title')} />
      <ListReport listCode="proj.projects" endpoint="/proj/projects" title={t('list.title')} session={session.data} address rowHref={(r) => `/proj/project?id=${r.id}`} onOpen={(r) => navigateTo(`/proj/project?id=${r.id}`)} cardFields={['code', 'name', 'state', 'health']} statusKey="state"
        newAction={can ? { label: t('list.new'), onClick: () => navigateTo('/proj/wizard') } : undefined} empty={{ title: t('list.emptyTitle'), text: t('list.emptyText') }} />
      {links.length > 0 && <p className="small hr-links" data-testid="projects-links">{links.map(([p, to, label], i) => <span key={to} data-testid={p === 'proj.project.create' ? 'projects-from-award' : undefined}>{i > 0 && ' · '}<Link to={to}>{label}</Link></span>)}</p>}
    </section>
  );
}
