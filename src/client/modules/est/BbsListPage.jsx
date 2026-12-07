import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import '../hr/hr-pages.css';

// Bar Bending Schedules (part 09.02, FR-02): every revision of every bar bending schedule, with its member, drawing, weight and status.
// P296: the list's search, sort, page and filters in the address (Back from a schedule returns to the same rows); New schedule only with the right to create; the summary by diameter, and the take-off
// sheets to those who may open them; 44 px targets.
export default function BbsListPage() {
  const t = useT('est');
  usePageTitle(t('bbs.list'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const links = [['est.bb.view', '/est/bbs-summary', t('bbs.summary')], ['est.takeoff.view', '/est/takeoffs', t('to.list')]].filter(([p]) => !p || perms.includes(p));
  return (
    <section aria-labelledby="bbs-list-h" data-testid="bbs-list" className="hr-cls bd-pages">
      <PageHeader id="bbs-list-h" srOnly title={t('bbs.list')} />
      <ListReport listCode="est.bbs" endpoint="/est/bbs" title={t('bbs.list')} session={session.data} address rowHref={(r) => `/est/bbs/sheet?id=${r.id}`} onOpen={(r) => navigateTo(`/est/bbs/sheet?id=${r.id}`)} cardFields={['docNo', 'member', 'weightKg', 'status']} statusKey="status"
        newAction={perms.includes('est.bb.create') ? { label: t('bbs.new'), onClick: () => navigateTo('/est/bbs/sheet?new=1') } : undefined} empty={{ title: t('bbs.emptyTitle'), text: t('bbs.emptyText') }} />
      {links.length > 0 && <p className="small hr-links" data-testid="bbs-list-links">{links.map(([, to, label], i) => <span key={to}>{i > 0 && ' · '}<Link to={to}>{label}</Link></span>)}</p>}
    </section>
  );
}
