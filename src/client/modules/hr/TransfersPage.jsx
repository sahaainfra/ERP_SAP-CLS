import Truncate from '../../platform/design/Truncate.jsx';
import { useSession } from '../core/api/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './hr-pages.css';

// Transfers (HR, part 07.03): the List Report of transfers and secondments (search, filters, sort, saved views, export). Each user sees the transfers that leave or join the projects and sites their role reaches.
// P194: the list's search, sort, page, size and filters are in the address; 44 px targets; the texts in en, hi and te.
export default function TransfersPage() {
  const t = useT('hr');
  usePageTitle(t('transfers.transfers'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const canNew = perms.includes('hr.transfer.create');
  return (
    <section aria-labelledby="tl-title" data-testid="transfers" className="hr-cls hr-workspace">
      <PageHeader id="tl-title" srOnly title={t('transfers.transfers')} />
      <ListReport listCode="hr.transfers" endpoint="/hr/transfers" title={t('transfers.transfers')} session={session.data} address
        rowHref={(r) => `/hr/transfers/transfer?id=${r.id}`} onOpen={(r) => navigateTo(`/hr/transfers/transfer?id=${r.id}`)}
        cardFields={['employee', 'joinDate', 'status', 'docNo', 'toSite']} statusKey="status" dateKey="joinDate"
        newAction={canNew ? { label: t('transfers.transferRequest'), onClick: () => navigateTo('/hr/transfers/new') } : undefined}
        empty={{ title: t('transfers.noTransferHere'), text: canNew ? t('transfers.emptyMaker') : t('transfers.emptyReader') }} />
      <p className="small hr-links"><Link to="/hr/deployment-board"><Truncate text={t('transfers.deploymentBoard')} /></Link>{perms.includes('hr.deployment.view') && <> · <Link to="/hr/deployments"><Truncate text={t('transfers.deployments')} /></Link></>}</p>
    </section>
  );
}
