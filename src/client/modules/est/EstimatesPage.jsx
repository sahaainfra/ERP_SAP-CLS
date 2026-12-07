import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import '../hr/hr-pages.css';

// Estimates (part 09.01): every version of every estimate, of a tender or a project, with its status, the selling total and (for estimation and management) the cost and the margin.
// P288: the list's search, sort, page and filters are in the address (Back from an estimate returns to the same rows); New estimate only with the right to create; the links under the list only to pages the person may open; 44 px targets.
export default function EstimatesPage() {
  const t = useT('est');
  usePageTitle(t('list.title'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const links = [['bd.tender.view', '/bd/tenders', t('list.tenders')]].filter(([p]) => perms.includes(p));
  return (
    <section aria-labelledby="est-list-h" data-testid="estimates" className="hr-cls bd-pages">
      <PageHeader id="est-list-h" srOnly title={t('list.title')} />
      <ListReport listCode="est.estimates" endpoint="/est/estimates" title={t('list.title')} session={session.data} address rowHref={(r) => `/est/estimate?id=${r.id}`} onOpen={(r) => navigateTo(`/est/estimate?id=${r.id}`)} cardFields={['docNo', 'title', 'status', 'totalSelling']} statusKey="status"
        newAction={perms.includes('est.estimate.create') ? { label: t('list.new'), onClick: () => navigateTo('/est/estimate/new') } : undefined} empty={{ title: t('list.emptyTitle'), text: t('list.emptyText') }} />
      {links.length > 0 && <p className="small hr-links" data-testid="estimates-links">{links.map(([, to, label], i) => <span key={to}>{i > 0 && ' · '}<Link to={to}>{label}</Link></span>)}</p>}
    </section>
  );
}
