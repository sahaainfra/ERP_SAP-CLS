import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './cls.js';

// Clients (business development, part 08.01, FR-02): the clients and prospects of the partner master with the pipeline the person may see. A new client is registered as a prospect in the partner master.
// P271: the list's search, sort, page, size and filters are in the address (a reload, a shared link and Back from Client 360 open the same rows); the partner master is linked at its registered
// address (/admin/partners) and only for a person who may open it, like the links under the list; 44 px targets.
export default function ClientsPage() {
  const t = useT('bd');
  usePageTitle(t('clients.title'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const links = [['bd.forecast.view', '/bd', t('dash.title')], ['bd.lead.view', '/bd/leads', t('leads.title')], ['bd.opportunity.view', '/bd/opportunities', t('opps.title')], ['bd.tender.view', '/bd/tenders', t('tenders.title')]].filter(([p]) => perms.includes(p));
  return (
    <section aria-labelledby="cl-title" data-testid="clients" className="hr-cls bd-pages">
      <PageHeader id="cl-title" srOnly title={t('clients.title')} />
      <ListReport listCode="bd.clients" endpoint="/bd/clients" exportEndpoint="/ui/lists/bd.clients/export" title={t('clients.title')} session={session.data} address rowHref={(r) => `/bd/client?id=${r.id}`} onOpen={(r) => navigateTo(`/bd/client?id=${r.id}`)} cardFields={['name', 'code', 'status']} statusKey="status" empty={{ title: t('clients.emptyTitle'), text: t('clients.emptyText') }} />
      <p className="small hr-links" data-testid="clients-hint">{t('clients.registerHint')}{perms.includes('mdm.record.view') && <> <Link to="/admin/partners">{t('clients.partners')}</Link></>}</p>
      {links.length > 0 && <p className="small hr-links" data-testid="clients-links">{links.map(([, to, label], i) => <span key={to}>{i > 0 && ' · '}<Link to={to}>{label}</Link></span>)}</p>}
    </section>
  );
}
