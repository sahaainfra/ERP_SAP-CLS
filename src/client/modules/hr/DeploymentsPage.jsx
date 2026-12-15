import Truncate from '../../platform/design/Truncate.jsx';
import { useSession } from '../core/api/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './hr-pages.css';

// Deployments (HR, part 07.03): the List Report of deployments (search, filters, sort, saved views, 25/50/100 a page, export). A person is on one primary deployment at a time; "Now" tells what is in force today.
// P189: the list's search, sort, page, size and filters are in the address (a reload, a shared link or Back from a deployment opens the list as it was); 44 px targets; the texts in en, hi and te.
// Each user sees the deployments of the projects and sites their role reaches. New deployment opens the form (single or bulk by Excel).
export default function DeploymentsPage() {
  const t = useT('hr');
  usePageTitle(t('deployments.deployments'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const canNew = perms.includes('hr.deployment.create');
  return (
    <section aria-labelledby="dl-title" data-testid="deployments" className="hr-cls hr-workspace">
      <PageHeader id="dl-title" srOnly title={t('deployments.deployments')} />
      <ListReport listCode="hr.deployments" endpoint="/hr/deployments" title={t('deployments.deployments')} session={session.data} address
        rowHref={(r) => `/hr/deployments/deployment?id=${r.id}`} onOpen={(r) => navigateTo(`/hr/deployments/deployment?id=${r.id}`)}
        cardFields={['person', 'fromDate', 'status', 'docNo', 'site']} statusKey="status" dateKey="fromDate"
        newAction={canNew ? { label: t('deployments.newDeployment'), onClick: () => navigateTo('/hr/deployments/new') } : undefined}
        empty={{ title: t('deployments.noDeploymentHere'), text: canNew ? t('deployments.emptyMaker') : t('deployments.emptyReader') }} />
      <p className="small hr-links"><Link to="/hr/deployment-board"><Truncate text={t('deployments.deploymentBoard')} /></Link>{perms.includes('hr.crew.view') && <> · <Link to="/hr/crews"><Truncate text={t('deployments.crewsGangs')} /></Link></>}{perms.includes('hr.transfer.view') && <> · <Link to="/hr/transfers"><Truncate text={t('deployments.transfers')} /></Link></>}</p>
    </section>
  );
}
