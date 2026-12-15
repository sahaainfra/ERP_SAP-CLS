import Truncate from '../../platform/design/Truncate.jsx';
import { useSession } from '../core/api/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './hr-pages.css';

// Attendance Policies (HR, part 07.04): the List Report of policy versions with their effective date and whether they touch pay. A change is a new version; it goes to the HR manager and, when it touches pay, the director.
// P200: the list's search, sort, page, size and filters are in the address; 44 px targets; the texts in en, hi and te.
export default function PoliciesPage() {
  const t = useT('hr');
  usePageTitle(t('policies.attendancePolicies'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const canNew = perms.includes('att.policy.create');
  return (
    <section aria-labelledby="po-title" data-testid="policies" className="hr-cls hr-workspace">
      <PageHeader id="po-title" srOnly title={t('policies.attendancePolicies')} />
      <ListReport listCode="att.policies" endpoint="/hr/att/policies" title={t('policies.attendancePolicies')} session={session.data} address
        rowHref={(r) => `/hr/attendance/policies/policy?id=${r.id}`} onOpen={(r) => navigateTo(`/hr/attendance/policies/policy?id=${r.id}`)}
        cardFields={['name', 'effectiveFrom', 'status', 'code', 'version']} statusKey="status" dateKey="effectiveFrom"
        newAction={canNew ? { label: t('policies.newPolicy'), onClick: () => navigateTo('/hr/attendance/policies/policy') } : undefined}
        empty={{ title: t('policies.noPolicyHere'), text: canNew ? t('policies.emptyMaker') : t('policies.emptyReader') }} />
      <p className="small hr-links"><Link to="/hr/attendance/shifts"><Truncate text={t('policies.shifts')} /></Link> · <Link to="/hr/attendance/assignment"><Truncate text={t('policies.policyAssignment')} /></Link></p>
    </section>
  );
}
