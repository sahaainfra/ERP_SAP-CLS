import Truncate from '../../platform/design/Truncate.jsx';
import { useSession } from '../core/api/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './hr-pages.css';

// Manpower Requisitions (HR, part 07.02): the List Report of requisitions (search, filters, sort, saved views, 25/50/100 a page, export). HR, the director and the auditor see every requisition; a hiring manager their own.
// The budgeted CTC range is shown to HR and to the person who raised it. "New requisition" opens the form.
// P180: the list's search, sort, page, size and filters are in the address (a reload, a shared link or Back from a requisition opens the list as it was); 44 px targets; the texts in en, hi and te.
export default function RequisitionsPage() {
  const t = useT('hr');
  usePageTitle(t('requisitions.manpowerRequisitions'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const canNew = perms.includes('hr.requisition.create');
  return (
    <section aria-labelledby="rq-title" data-testid="requisitions" className="hr-cls hr-workspace">
      <PageHeader id="rq-title" srOnly title={t('requisitions.manpowerRequisitions')} />
      <ListReport listCode="hr.requisitions" endpoint="/hr/requisitions" title={t('requisitions.manpowerRequisitions')} session={session.data} address
        rowHref={(r) => `/hr/requisitions/requisition?id=${r.id}`} onOpen={(r) => navigateTo(`/hr/requisitions/requisition?id=${r.id}`)}
        cardFields={['docNo', 'requiredBy', 'status', 'designation', 'department', 'positions']} statusKey="status" dateKey="requiredBy" mineFilter={{ key: 'requestedBy' }}
        newAction={canNew ? { label: t('requisitions.newRequisition'), onClick: () => navigateTo('/hr/requisitions/new') } : undefined}
        empty={{ title: t('requisitions.noRequisitionHere'), text: canNew ? t('requisitions.emptyMaker') : t('requisitions.emptyReader') }} />
      <p className="small hr-links">{perms.includes('hr.candidate.view') && <><Link to="/hr/recruitment"><Truncate text={t('requisitions.candidatePipeline')} /></Link> · </>}{perms.includes('hr.offer.view') && <><Link to="/hr/offers"><Truncate text={t('requisitions.offers')} /></Link> · </>}<Link to="/hr/employees"><Truncate text={t('requisitions.employeeDirectory')} /></Link></p>
    </section>
  );
}
