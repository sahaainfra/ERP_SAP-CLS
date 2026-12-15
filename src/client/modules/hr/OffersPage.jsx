import Truncate from '../../platform/design/Truncate.jsx';
import { useSession } from '../core/api/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './hr-pages.css';

// Offers (HR, part 07.02): the List Report of offers with the candidate, designation, CTC, joining date, who approves (the HR manager, and the director above the requisition's range or for a senior grade),
// the status and the candidate's answer. Pay is shown to HR, the director and the auditor only.
// P185: the list's search, sort, page, size and filters are in the address (a reload, a shared link or Back from an offer opens the list as it was); 44 px targets; the texts in en, hi and te.
export default function OffersPage() {
  const t = useT('hr');
  usePageTitle(t('offers.offers'));
  const session = useSession();
  return (
    <section aria-labelledby="of-title" data-testid="offers" className="hr-cls hr-workspace">
      <PageHeader id="of-title" srOnly title={t('offers.offers')} />
      <ListReport listCode="hr.offers" endpoint="/hr/offers" title={t('offers.offers')} session={session.data} address rowHref={(r) => `/hr/offers/offer?id=${r.id}`} onOpen={(r) => navigateTo(`/hr/offers/offer?id=${r.id}`)}
        cardFields={['candidate', 'dojProposed', 'status', 'docNo', 'designation', 'response']} statusKey="status" dateKey="dojProposed"
        empty={{ title: t('offers.noOfferYet'), text: t('offers.emptyText') }} />
      <p className="small hr-links"><Link to="/hr/recruitment"><Truncate text={t('offers.candidatePipeline')} /></Link></p>
    </section>
  );
}
