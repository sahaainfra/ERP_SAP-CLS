import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import '../hr/hr-pages.css';

// Work Packages (part 10.03, FR-03): the groupings of WBS nodes for subcontracting, procurement or self-execution, with their owner and status.
// P312: the list's search, sort, page, size and filters in the address (a reload, a shared link and Back from a work package return to the same rows); New only with the right to manage the WBS; the WBS
// and the locations linked; 44 px targets. The rows, counts and export are the server's, within the person's project scope.
export default function WorkPackagesPage() {
  const t = useT('proj');
  usePageTitle(t('wp.title'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const can = perms.includes('proj.wbs.manage');
  return (
    <section aria-labelledby="wp-list-h" data-testid="work-packages" className="hr-cls bd-pages">
      <PageHeader id="wp-list-h" srOnly title={t('wp.title')} />
      <ListReport listCode="proj.work_packages" endpoint="/proj/work-packages" title={t('wp.title')} session={session.data} address rowHref={(r) => `/proj/work-package?id=${r.id}`} onOpen={(r) => navigateTo(`/proj/work-package?id=${r.id}`)} cardFields={['code', 'name', 'type', 'status']}
        newAction={can ? { label: t('wp.new'), onClick: () => navigateTo('/proj/work-package') } : undefined} empty={{ title: t('wp.emptyTitle'), text: t('wp.emptyText') }} />
      <p className="small hr-links" data-testid="wp-links"><Link to="/proj/wbs">{t('wbs.title')}</Link> · <Link to="/proj/locations">{t('loc.title')}</Link></p>
    </section>
  );
}
