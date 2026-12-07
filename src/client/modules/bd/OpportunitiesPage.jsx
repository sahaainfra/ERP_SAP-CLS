import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './cls.js';

// Opportunities (business development, part 08.01): the list of opportunities in the person's scope with client, stage, value, probability, weighted value, expected award and the go-ahead status; the pipeline board shows the same by stage.
// P268: the list's search, sort, page, size and filters are in the address (a reload, a shared link, Back from a record and the dashboard's drill-downs open the same rows); the links under
// the list only to pages the person may open; 44 px targets.
export default function OpportunitiesPage() {
  const t = useT('bd');
  usePageTitle(t('opps.title'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const links = [['bd.opportunity.view', '/bd/pipeline', t('pipe.title')], ['bd.lead.view', '/bd/leads', t('leads.title')], ['bd.forecast.view', '/bd', t('dash.title')], ['bd.opportunity.import', '/import', t('act.import')]].filter(([p]) => perms.includes(p));
  return (
    <section aria-labelledby="os-title" data-testid="opportunities" className="hr-cls bd-pages">
      <PageHeader id="os-title" srOnly title={t('opps.title')} />
      <ListReport listCode="bd.opportunities" endpoint="/bd/opportunities" title={t('opps.title')} session={session.data} address rowHref={(r) => `/bd/opportunity?id=${r.id}`} onOpen={(r) => navigateTo(`/bd/opportunity?id=${r.id}`)} cardFields={['name', 'client', 'stage', 'estValue']} statusKey="status"
        newAction={perms.includes('bd.opportunity.create') ? { label: t('opp.new'), onClick: () => navigateTo('/bd/opportunity/new') } : undefined} empty={{ title: t('opps.emptyTitle'), text: t('opps.emptyText') }} />
      {links.length > 0 && <p className="small hr-links" data-testid="opportunities-links">{links.map(([, to, label], i) => <span key={to}>{i > 0 && ' · '}<Link to={to}>{label}</Link></span>)}</p>}
    </section>
  );
}
