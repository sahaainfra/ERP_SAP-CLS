import { useSession } from '../core/api/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';

// Transfers (HR, part 07.03): the List Report of transfers and secondments (search, filters, sort, saved views, export). Each user sees the transfers that leave or join the projects and sites their role reaches.
export default function TransfersPage() {
  const t = useT('hr');
  usePageTitle(t('transfers.transfers'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const canNew = perms.includes('hr.transfer.create');
  return (
    <section aria-labelledby="tl-title" data-testid="transfers">
      <PageHeader id="tl-title" srOnly title={t('transfers.transfers')} />
      <ListReport listCode="hr.transfers" endpoint="/hr/transfers" title={t('transfers.transfers')} session={session.data}
        rowHref={(r) => `/hr/transfers/transfer?id=${r.id}`} onOpen={(r) => navigateTo(`/hr/transfers/transfer?id=${r.id}`)}
        cardFields={['docNo', 'employee', 'toSite', 'joinDate', 'status']} statusKey="status" dateKey="updatedAt"
        newAction={canNew ? { label: 'Transfer request', onClick: () => navigateTo('/hr/transfers/new') } : undefined}
        empty={{ title: 'No transfer here', text: canNew ? 'Move a person with Transfer request.' : 'Transfers appear here once a person is moved to another site or project.' }} />
      <p className="small"><Link to="/hr/deployment-board">{t('transfers.deploymentBoard')}</Link>{perms.includes('hr.deployment.view') && <> · <Link to="/hr/deployments">{t('transfers.deployments')}</Link></>}</p>
    </section>
  );
}
