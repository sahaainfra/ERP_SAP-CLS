import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './cls.js';

// Bid / No-Bid decisions (business development, part 08.02): the decisions in the person's scope with the tender, the score, the recommendation, the decision and the approval status. A decision is made from a registered tender.
// P277: the list's search, sort, page, size and filters are in the address (a reload, a shared link and Back from an evaluation open the same rows); a line says that a decision is made from a
// registered tender; the links under the list only to pages the person may open; 44 px targets.
export default function BidDecisionsPage() {
  const t = useT('bd');
  usePageTitle(t('bids.title'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const links = [['bd.tender.view', '/bd/tenders', t('tenders.title')], ['bd.tender.view', '/bd/tender-dashboard', t('tdash.title')]].filter(([p]) => perms.includes(p));
  return (
    <section aria-labelledby="bl-title" data-testid="bid-decisions" className="hr-cls bd-pages">
      <PageHeader id="bl-title" srOnly title={t('bids.title')} />
      <ListReport listCode="bd.bid_decisions" endpoint="/bd/bid-decisions" title={t('bids.title')} session={session.data} address rowHref={(r) => `/bd/bid-decision?id=${r.id}`} onOpen={(r) => navigateTo(`/bd/bid-decision?id=${r.id}`)} cardFields={['tender', 'nameOfWork', 'score', 'decision']} statusKey="status" empty={{ title: t('bids.emptyTitle'), text: t('bids.emptyText') }} />
      {perms.includes('bd.bid_decision.create') && <p className="small muted" data-testid="bids-hint">{t('bids.fromTender')}</p>}
      {links.length > 0 && <p className="small hr-links" data-testid="bids-links">{links.map(([, to, label], i) => <span key={to}>{i > 0 && ' · '}<Link to={to}>{label}</Link></span>)}</p>}
    </section>
  );
}
