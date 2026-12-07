import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from './parts.jsx';
import '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Budget Versions (part 12.01): every budget of the projects the person may see, original and revised, with its status, totals and the margin warning.
// P356: the list's search, sort, page, size and filters in the address (a reload, a shared link and Back from a budget return to the same rows); the project of the link kept for Generate, the changes and
// the comparison, which are linked with it; Generate only with the right to create; 44 px targets. The rows, the totals and the margin warning are the server's.
export default function BudgetsPage() {
  const t = useT('bud');
  usePageTitle(t('list.title'));
  const session = useSession(); const perms = session.data?.permissions ?? [];
  const fp = Number(useSearch().get('filter[projectId]')) || null;
  const p = fp ? `?projectId=${fp}` : '';
  return (
    <section aria-labelledby="bd-list-h" data-testid="bd-budgets" className="hr-cls bd-pages">
      <PageHeader id="bd-list-h" srOnly title={t('list.title')} />
      <div className="actions-row no-print">
        {perms.includes('bud.budget.create') && <button type="button" className="btn btn-primary" onClick={() => navigateTo(`/bud/generate${p}`)} data-testid="bd-new">{t('list.generate')}</button>}
        <span className="hr-links" data-testid="bd-list-links">
          {perms.includes('bud.change.view') && <><Link to={fp ? `/bud/changes?filter[projectId]=${fp}` : '/bud/changes'}>{t('chg.listTitle')}</Link> · </>}
          <Link to={`/bud/compare${p}`}>{t('cmp.title')}</Link>
          {perms.includes('bud.ledger.view') && <> · <Link to={`/bud/ledger${p}`}>{t('led.title')}</Link></>}
        </span>
      </div>
      <ListReport listCode="bud.budgets" endpoint="/bud/budgets" title={t('list.title')} session={session.data} address rowHref={(r) => `/bud/budget?id=${r.id}`} onOpen={(r) => navigateTo(`/bud/budget?id=${r.id}`)}
        cardFields={['docNo', 'project', 'versionNo', 'status', 'total']} statusKey="status"
        empty={{ title: t('list.emptyTitle'), text: t('list.emptyBody') }} contextFilters={fp ? [{ key: 'projectId', op: 'eq', value: String(fp) }] : []} />
    </section>
  );
}
