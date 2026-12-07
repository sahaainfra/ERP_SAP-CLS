import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import '../bd/cls.js';
import './bud-cls.css';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Department budgets (part 12.04): the budgets of the cost centres of head office for a financial year, with their versions and status; the Workbench opens one.
// P364: the list's search, sort, page, size and filters in the address (a reload, a shared link and Back from a budget return to the same rows); New only with the right to create; the report and the
// allocation rules links (they were buttons), each only with its right; 44 px targets. The rows, the totals and the status are the server's.
export default function DeptBudgetsPage() {
  const t = useT('bud');
  usePageTitle(t('dp.listTitle'));
  const session = useSession(); const perms = session.data?.permissions ?? [];
  return (
    <section aria-labelledby="dp-list-h" data-testid="dp-budgets" className="hr-cls bd-pages">
      <PageHeader id="dp-list-h" srOnly title={t('dp.listTitle')} />
      <div className="actions-row no-print">
        {perms.includes('bud.dept_budget.create') && <button type="button" className="btn btn-primary" onClick={() => navigateTo('/bud/dept-budget')} data-testid="dp-new">{t('dp.new')}</button>}
        <span className="hr-links" data-testid="dp-list-links">
          {perms.includes('bud.dept_report.view') && <Link to="/bud/dept-report" data-testid="dp-to-report">{t('dr.title')}</Link>}
          {perms.includes('bud.dept_report.view') && perms.includes('bud.alloc.view') && ' · '}
          {perms.includes('bud.alloc.view') && <Link to="/bud/alloc" data-testid="dp-to-alloc">{t('al.title')}</Link>}
        </span>
      </div>
      <ListReport listCode="bud.dept_budgets" endpoint="/bud/dept-budgets" title={t('dp.listTitle')} session={session.data} address rowHref={(r) => `/bud/dept-budget?id=${r.id}`} onOpen={(r) => navigateTo(`/bud/dept-budget?id=${r.id}`)}
        cardFields={['docNo', 'costCentre', 'fy', 'status', 'total']} statusKey="status"
        empty={{ title: t('dp.emptyTitle'), text: t('dp.emptyBody') }} />
    </section>
  );
}
