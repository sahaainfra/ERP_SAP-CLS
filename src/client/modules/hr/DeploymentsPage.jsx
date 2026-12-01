import { useSession } from '../core/api/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Deployments (HR, part 07.03): the List Report of deployments (search, filters, sort, saved views, 25/50/100 a page, export). A person is on one primary deployment at a time; "Now" tells what is in force today.
// Each user sees the deployments of the projects and sites their role reaches. New deployment opens the form (single or bulk by Excel).
export default function DeploymentsPage() {
  const t = useT('hr');
  usePageTitle(t('deployments.deployments'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const canNew = perms.includes('hr.deployment.create');
  return (
    <section aria-labelledby="dl-title" data-testid="deployments">
      <PageHeader id="dl-title" srOnly title={t('deployments.deployments')} />
      <ListReport listCode="hr.deployments" endpoint="/hr/deployments" title={t('deployments.deployments')} session={session.data}
        rowHref={(r) => `/hr/deployments/deployment?id=${r.id}`} onOpen={(r) => navigateTo(`/hr/deployments/deployment?id=${r.id}`)}
        cardFields={['docNo', 'person', 'site', 'fromDate', 'status']} statusKey="status" dateKey="updatedAt"
        newAction={canNew ? { label: 'New deployment', onClick: () => navigateTo('/hr/deployments/new') } : undefined}
        empty={{ title: 'No deployment here', text: canNew ? 'Deploy the first person with New deployment.' : 'Deployments appear here once a person is posted to a project or site.' }} />
      <p className="small"><Link to="/hr/deployment-board">{t('deployments.deploymentBoard')}</Link>{perms.includes('hr.crew.view') && <> · <Link to="/hr/crews">{t('deployments.crewsGangs')}</Link></>}{perms.includes('hr.transfer.view') && <> · <Link to="/hr/transfers">{t('deployments.transfers')}</Link></>}</p>
    </section>
  );
}
