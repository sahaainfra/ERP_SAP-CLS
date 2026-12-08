import { useT } from '../../platform/i18n/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import { useSession } from '../core/api/index.js';
import PageHeader from '../../platform/design/PageHeader.jsx';
import './site-cls.css';

// Productivity Records (part 14.06): the records behind every figure of the dashboard and the report, one a work line of an approved DPR, with the output per man-day, the variance from the norm, the man-days lost and the
// reason; a drill-down arrives here with its filter in the address.
// P406: the list's search, sort, page and the person's own filters follow into the address as well (a reload, a shared link and Back from a DPR show the same rows); the links to the dashboard and the
// report at 44 px in a labelled navigation; the page's heading shown. The rows and who may see them stay the server's.
export default function ProductivityRecordsPage() {
  const t = useT('site'); usePageTitle(t('cnd.prr.records')); const session = useSession();
  return (
    <section className="hr-cls bd-pages" aria-labelledby="prec-h" data-testid="site-productivity-records">
      <PageHeader id="prec-h" title={t('cnd.prr.records')} />
      <nav className="no-print st-row-actions st-tabs" aria-label={t('per.related')}><Link className="st-tab" to="/site/productivity" data-testid="prec-dashboard">{t('cnd.prd.title')}</Link> <Link className="st-tab" to="/site/productivity-report" data-testid="prec-report">{t('cnd.prr.title')}</Link></nav>
      <ListReport listCode="site.productivity" endpoint="/site/productivity/rows" exportEndpoint="/ui/lists/site.productivity/export" title={t('cnd.prr.records')} session={session.data} address rowHref={(x) => `/site/dprs?id=${x.dprId}`} onOpen={(x) => navigateTo(`/site/dprs?id=${x.dprId}`)}
        cardFields={['date', 'activity', 'site', 'productivity', 'variance']} empty={{ title: t('cnd.prd.emptyTitle'), text: t('cnd.prd.emptyBody') }} />
    </section>
  );
}
