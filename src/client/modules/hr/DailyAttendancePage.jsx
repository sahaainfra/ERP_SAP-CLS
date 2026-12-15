import Truncate from '../../platform/design/Truncate.jsx';
import { useSession } from '../core/api/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './hr-pages.css';

// Daily Attendance (HR, part 07.06, FR-01 and FR-09): the List Report of the register by person and day, with the exceptions filter (missing punches, absences, late and early going, overtime not paid in full). Search, filters, sort, saved views and the
// export (the daily attendance register) come with the list. Each user sees the sites their role reaches.
// P209: the list's search, sort, page, size and filters are in the address, so a reload, a shared link or Back opens the same rows; 44 px targets for the list's own controls; the texts in en, hi and te.
export default function DailyAttendancePage() {
  const t = useT('hr');
  usePageTitle(t('dailyAttendance.dailyAttendance'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  return (
    <section aria-labelledby="da-title" data-testid="daily" className="hr-cls hr-workspace">
      <PageHeader id="da-title" srOnly title={t('dailyAttendance.dailyAttendance')} />
      <ListReport listCode="att.daily" endpoint="/att/daily" title={t('dailyAttendance.dailyAttendance')} session={session.data} address
        rowHref={(r) => `/att/register?period=${r.workDate}`} onOpen={(r) => navigateTo(`/att/register?period=${r.workDate}`)}
        cardFields={['employee', 'workDate', 'status', 'inTime', 'outTime']} statusKey="status" dateKey="workDate"
        empty={{ title: t('dailyAttendance.emptyTitle'), text: t('dailyAttendance.emptyText') }} />
      <p className="small hr-links"><Link to="/att/register"><Truncate text={t('dailyAttendance.monthlyAttendanceRegister')} /></Link>{perms.includes('hr.regularisation.view') && <> · <Link to="/att/regularisation"><Truncate text={t('dailyAttendance.regularisationRequest')} /></Link></>}</p>
    </section>
  );
}
