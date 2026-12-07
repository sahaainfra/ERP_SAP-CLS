import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import '../hr/hr-pages.css';

// Commercial Baseline Packs (part 10.02): every pack with its project, tender, contract value and sign-off status.
// P307: the list's search, sort, page, size and filters in the address (Back from a pack returns to the same rows); Project from Award only with the right to create; Baseline vs Current and the projects
// linked by right; 44 px targets. The rows, counts and export are the server's, costs masked as the server masks them.
export default function BaselinePacksPage() {
  const t = useT('proj');
  usePageTitle(t('bl.listTitle'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const can = perms.includes('proj.project.create');
  const links = [['proj.baseline_pack.view', '/proj/baseline-compare', t('cmp.title')], ['proj.project.view', '/proj/projects', t('list.title')]].filter(([p]) => perms.includes(p));
  return (
    <section aria-labelledby="bl-list-h" data-testid="baseline-packs" className="hr-cls bd-pages">
      <PageHeader id="bl-list-h" srOnly title={t('bl.listTitle')} />
      <ListReport listCode="proj.baseline_packs" endpoint="/proj/baseline-packs" title={t('bl.listTitle')} session={session.data} address rowHref={(r) => `/proj/baseline-pack?id=${r.id}`} onOpen={(r) => navigateTo(`/proj/baseline-pack?id=${r.id}`)} cardFields={['docNo', 'project', 'statusLabel', 'contractValue']}
        newAction={can ? { label: t('bl.fromAward'), onClick: () => navigateTo('/proj/from-award') } : undefined} empty={{ title: t('bl.emptyTitle'), text: t('bl.emptyText') }} />
      {links.length > 0 && <p className="small hr-links" data-testid="packs-links">{links.map(([, to, label], i) => <span key={to}>{i > 0 && ' · '}<Link to={to}>{label}</Link></span>)}</p>}
    </section>
  );
}
