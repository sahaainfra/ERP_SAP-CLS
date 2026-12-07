import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './cls.js';

// Leads (business development, part 08.01): the leads in the person's scope (their own; the director, estimation and commercial managers see all) with their source, client, qualification score, owner and status. Export and import through the Excel engine.
// P264: the list's search, sort, page, size and filters are in the address (a reload, a shared link, Back from a record and the dashboard's drill-downs open the same rows); the links under
// the list only to pages the person may open; 44 px targets.
export default function LeadsPage() {
  const t = useT('bd');
  usePageTitle(t('leads.title'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const links = [['bd.opportunity.view', '/bd/pipeline', t('pipe.title')], ['bd.opportunity.view', '/bd/opportunities', t('opps.title')], ['bd.forecast.view', '/bd', t('dash.title')], ['bd.lead.import', '/import', t('act.import')]].filter(([p]) => perms.includes(p));
  return (
    <section aria-labelledby="ls-title" data-testid="leads" className="hr-cls bd-pages">
      <PageHeader id="ls-title" srOnly title={t('leads.title')} />
      <ListReport listCode="bd.leads" endpoint="/bd/leads" title={t('leads.title')} session={session.data} address rowHref={(r) => `/bd/lead?id=${r.id}`} onOpen={(r) => navigateTo(`/bd/lead?id=${r.id}`)} cardFields={['title', 'client', 'estValue', 'status']} statusKey="status"
        newAction={perms.includes('bd.lead.create') ? { label: t('lead.new'), onClick: () => navigateTo('/bd/lead/new') } : undefined} empty={{ title: t('leads.emptyTitle'), text: t('leads.emptyText') }} />
      {links.length > 0 && <p className="small hr-links" data-testid="leads-links">{links.map(([, to, label], i) => <span key={to}>{i > 0 && ' · '}<Link to={to}>{label}</Link></span>)}</p>}
    </section>
  );
}
