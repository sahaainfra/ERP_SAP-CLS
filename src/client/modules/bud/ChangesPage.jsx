import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import { useSearch } from './parts.jsx';
import '../bd/cls.js';
import PageHeader from '../../platform/design/PageHeader.jsx';

// Budget Change Requests (part 12.02): revisions, transfers, contingency drawdowns and the drafts from approved variations, with their effect on the budget and their status.
// P359: the list's search, sort, page, size and filters in the address (a reload, a shared link and Back from a request return to the same rows); the project of the link kept for a new request and the
// comparison; New only with the right to create; the comparison a link (it was a button); 44 px targets. The rows, the effect and the status are the server's.
export default function ChangesPage() {
  const t = useT('bud');
  usePageTitle(t('chg.listTitle'));
  const session = useSession(); const perms = session.data?.permissions ?? [];
  const fp = Number(useSearch().get('filter[projectId]')) || null;
  const p = fp ? `?projectId=${fp}` : '';
  return (
    <section aria-labelledby="bc-list-h" data-testid="bc-changes" className="hr-cls bd-pages">
      <PageHeader id="bc-list-h" srOnly title={t('chg.listTitle')} />
      <div className="actions-row no-print">
        {perms.includes('bud.change.create') && <button type="button" className="btn btn-primary" onClick={() => navigateTo(`/bud/change${p}`)} data-testid="bc-new">{t('chg.new')}</button>}
        <span className="hr-links" data-testid="bc-list-links">
          {perms.includes('bud.budget.view') && <><Link to={`/bud/compare${p}`} data-testid="bc-compare">{t('cmp.title')}</Link> · <Link to={fp ? `/bud/budgets?filter[projectId]=${fp}` : '/bud/budgets'}>{t('list.title')}</Link></>}
        </span>
      </div>
      <ListReport listCode="bud.changes" endpoint="/bud/changes" title={t('chg.listTitle')} session={session.data} address rowHref={(r) => `/bud/change?id=${r.id}`} onOpen={(r) => navigateTo(`/bud/change?id=${r.id}`)}
        cardFields={['docNo', 'title', 'project', 'changeType', 'status']} statusKey="status"
        empty={{ title: t('chg.emptyTitle'), text: t('chg.emptyBody') }} contextFilters={fp ? [{ key: 'projectId', op: 'eq', value: String(fp) }] : []} />
    </section>
  );
}
