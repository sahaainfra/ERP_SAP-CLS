import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import '../hr/hr-pages.css';

// Take-off Sheets (part 09.02, FR-01, FR-03): every revision of every take-off sheet and engineering MTO, with its drawing, discipline and status.
// P294: the list's search, sort, page and filters in the address (Back from a sheet returns to the same rows); New take-off sheet only with the right to create; the reports (revision delta, material explosion)
// and the bar bending schedules linked to those who may open them; 44 px targets.
export default function TakeoffsPage() {
  const t = useT('est');
  usePageTitle(t('to.list'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const links = [['est.bb.view', '/est/bbs', t('bbs.list')], ['est.takeoff.view', '/est/mto-delta', t('delta.title')], ['est.takeoff.view', '/est/mto-explosion', t('exp.title')]].filter(([p]) => !p || perms.includes(p));
  return (
    <section aria-labelledby="takeoffs-h" data-testid="takeoffs" className="hr-cls bd-pages">
      <PageHeader id="takeoffs-h" srOnly title={t('to.list')} />
      <ListReport listCode="est.takeoffs" endpoint="/est/takeoffs" title={t('to.list')} session={session.data} address rowHref={(r) => `/est/takeoff?id=${r.id}`} onOpen={(r) => navigateTo(`/est/takeoff?id=${r.id}`)} cardFields={['docNo', 'title', 'drawingRef', 'status']} statusKey="status"
        newAction={perms.includes('est.takeoff.create') ? { label: t('to.new'), onClick: () => navigateTo('/est/takeoff?new=1') } : undefined} empty={{ title: t('to.emptyTitle'), text: t('to.emptyText') }} />
      {links.length > 0 && <p className="small hr-links" data-testid="takeoffs-links">{links.map(([, to, label], i) => <span key={to}>{i > 0 && ' · '}<Link to={to}>{label}</Link></span>)}</p>}
    </section>
  );
}
