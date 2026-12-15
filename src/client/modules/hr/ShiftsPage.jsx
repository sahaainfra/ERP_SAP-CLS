import Truncate from '../../platform/design/Truncate.jsx';
import { useSession } from '../core/api/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './hr-pages.css';

// Shifts (HR, part 07.04): the List Report of shifts (search, filters, sort, saved views, export). A shift that crosses midnight is a night shift. A shift in use keeps its times, so a change of times is a new shift.
// P197: the list's search, sort, page, size and filters are in the address; 44 px targets; the texts in en, hi and te.
export default function ShiftsPage() {
  const t = useT('hr');
  usePageTitle(t('shifts.shifts'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const canNew = perms.includes('att.shift.edit');
  return (
    <section aria-labelledby="sh-title" data-testid="shifts" className="hr-cls hr-workspace">
      <PageHeader id="sh-title" srOnly title={t('shifts.shifts')} />
      <ListReport listCode="att.shifts" endpoint="/hr/att/shifts" title={t('shifts.shifts')} session={session.data} address
        rowHref={(r) => `/hr/attendance/shifts/shift?id=${r.id}`} onOpen={(r) => navigateTo(`/hr/attendance/shifts/shift?id=${r.id}`)}
        cardFields={['name', 'code', 'status', 'startTime', 'endTime']} statusKey="status"
        newAction={canNew ? { label: t('shifts.newShift'), onClick: () => navigateTo('/hr/attendance/shifts/shift') } : undefined}
        empty={{ title: t('shifts.noShiftHere'), text: canNew ? t('shifts.emptyMaker') : t('shifts.emptyReader') }} />
      <p className="small hr-links"><Link to="/hr/attendance/roster"><Truncate text={t('shifts.rosterPlanner')} /></Link> · <Link to="/hr/attendance/policies"><Truncate text={t('shifts.attendancePolicies')} /></Link> · <Link to="/hr/attendance/assignment"><Truncate text={t('shifts.policyAssignment')} /></Link></p>
    </section>
  );
}
