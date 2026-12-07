import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './cls.js';

// Awards and Losses (business development, part 08.03, FR-06): every tender's recorded outcome, with the letter of acceptance and value of a win or the reason of a loss, and its approval.
// P287: the list's search, sort, page and filters are in the address (Back from an award returns to the same rows); a line saying that an outcome is recorded from its submitted tender, to those who may; the links under the list
// only to pages the person may open; 44 px targets.
export default function AwardsPage() {
  const t = useT('bd');
  usePageTitle(t('aw.list'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const links = [['bd.tender.view', '/bd/tenders', t('tenders.title')], ['bd.competitor.view', '/bd/competitors', t('comp.title')], ['bd.emd.view', '/bd/emd', t('emd.register')]].filter(([p]) => perms.includes(p));
  return (
    <section aria-labelledby="aws-title" data-testid="awards" className="hr-cls bd-pages">
      <PageHeader id="aws-title" srOnly title={t('aw.list')} />
      {perms.includes('bd.award.create') && <p className="muted small" data-testid="awards-hint">{t('aw.fromTender')}</p>}
      <ListReport listCode="bd.awards" endpoint="/bd/awards" title={t('aw.list')} session={session.data} address rowHref={(r) => `/bd/award?id=${r.id}`} onOpen={(r) => navigateTo(`/bd/award?id=${r.id}`)} cardFields={['docNo', 'nameOfWork', 'outcome', 'value']} empty={{ title: t('aw.emptyTitle'), text: t('aw.emptyText') }} />
      {links.length > 0 && <p className="small hr-links" data-testid="awards-links">{links.map(([, to, label], i) => <span key={to}>{i > 0 && ' · '}<Link to={to}>{label}</Link></span>)}</p>}
    </section>
  );
}
