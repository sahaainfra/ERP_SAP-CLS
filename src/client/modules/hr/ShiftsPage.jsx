import { useSession } from '../core/api/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Shifts (HR, part 07.04): the List Report of shifts (search, filters, sort, saved views, export). A shift that crosses midnight is a night shift. A shift in use keeps its times, so a change of times is a new shift.
export default function ShiftsPage() {
  const t = useT('hr');
  usePageTitle(t('shifts.shifts'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const canNew = perms.includes('att.shift.edit');
  return (
    <section aria-labelledby="sh-title" data-testid="shifts">
      <PageHeader id="sh-title" srOnly title={t('shifts.shifts')} />
      <ListReport listCode="att.shifts" endpoint="/hr/att/shifts" title={t('shifts.shifts')} session={session.data}
        rowHref={(r) => `/hr/attendance/shifts/shift?id=${r.id}`} onOpen={(r) => navigateTo(`/hr/attendance/shifts/shift?id=${r.id}`)}
        cardFields={['code', 'name', 'startTime', 'endTime', 'status']} statusKey="status" dateKey="updatedAt"
        newAction={canNew ? { label: 'New shift', onClick: () => navigateTo('/hr/attendance/shifts/shift') } : undefined}
        empty={{ title: 'No shift here', text: canNew ? 'Make the first shift with New shift.' : 'Shifts appear here once HR has made them.' }} />
      <p className="small"><Link to="/hr/attendance/roster">{t('shifts.rosterPlanner')}</Link> · <Link to="/hr/attendance/policies">{t('shifts.attendancePolicies')}</Link> · <Link to="/hr/attendance/assignment">{t('shifts.policyAssignment')}</Link></p>
    </section>
  );
}
