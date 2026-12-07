import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './cls.js';

// Tender Register (business development, part 08.02, FR-01): the tenders in the person's scope with reference, authority, estimated cost, submission date, stage and registration status; the estimation manager sees all.
// P274: the list's search, sort, page, size and filters are in the address (a reload, a shared link, Back from a tender and the dashboard's drill-downs open the same rows); the links under the
// list only to pages the person may open; 44 px targets.
export default function TendersPage() {
  const t = useT('bd');
  usePageTitle(t('tenders.title'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const links = [['bd.tender.view', '/bd/tender-dashboard', t('tdash.title')], ['bd.tender.view', '/bd/tender-calendar', t('cal.title')], ['bd.bid_decision.view', '/bd/bid-decisions', t('bids.title')], ['bd.tender.import', '/import', t('act.import')]].filter(([p]) => perms.includes(p));
  return (
    <section aria-labelledby="tl-title" data-testid="tenders" className="hr-cls bd-pages">
      <PageHeader id="tl-title" srOnly title={t('tenders.title')} />
      <ListReport listCode="bd.tenders" endpoint="/bd/tenders" title={t('tenders.title')} session={session.data} address rowHref={(r) => `/bd/tender?id=${r.id}`} onOpen={(r) => navigateTo(`/bd/tender?id=${r.id}`)} cardFields={['nameOfWork', 'client', 'submission', 'stage']} statusKey="stage"
        newAction={perms.includes('bd.tender.create') ? { label: t('td.new'), onClick: () => navigateTo('/bd/tender/new') } : undefined} empty={{ title: t('tenders.emptyTitle'), text: t('tenders.emptyText') }} />
      {links.length > 0 && <p className="small hr-links" data-testid="tenders-links">{links.map(([, to, label], i) => <span key={to}>{i > 0 && ' · '}<Link to={to}>{label}</Link></span>)}</p>}
    </section>
  );
}
