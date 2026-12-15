import Truncate from '../../platform/design/Truncate.jsx';
import { useSession } from '../core/api/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './hr-pages.css';

// Leave Balance Report (HR, part 07.07, FR-05): every person's opening balance, accrual, adjustments, leave taken, lapsed, encashed and what is left, by type and year, with totals over the whole filtered set, filters, saved views and
// the export. Each user sees the people of the sites their role reaches. A person's ledger (each movement and why) is behind their balance.
// P218: the list's search, sort, page, size and filters are in the address (a reload, a shared link or Back opens the same rows, and the export takes the same filters); the year reads as a year
// (2025, not 2,025); 44 px targets for the list's own controls; the texts in en, hi and te.
export default function LeaveBalanceReportPage() {
  const t = useT('hr');
  usePageTitle(t('leaveBalanceReport.leaveBalanceReport'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  return (
    <section aria-labelledby="lb-title" data-testid="leave-balances" className="hr-cls hr-workspace">
      <PageHeader id="lb-title" srOnly title={t('leaveBalanceReport.leaveBalanceReport')} />
      <ListReport listCode="lv.balances" endpoint="/hr/leave/balances" title={t('leaveBalanceReport.leaveBalanceReport')} session={session.data} address
        cardFields={['employee', 'type', 'year', 'remaining']}
        empty={{ title: t('leaveBalanceReport.emptyTitle'), text: t('leaveBalanceReport.emptyText') }} />
      <p className="small hr-links"><Link to="/leave/calendar"><Truncate text={t('leaveBalanceReport.teamLeaveCalendar')} /></Link>{perms.includes('lv.yearend.run') && <> · <Link to="/leave/year-end"><Truncate text={t('leaveBalanceReport.yearEndProcessing')} /></Link></>}{perms.includes('lv.type.view') && <> · <Link to="/leave/types"><Truncate text={t('leaveBalanceReport.leaveTypesRules')} /></Link></>}</p>
    </section>
  );
}
