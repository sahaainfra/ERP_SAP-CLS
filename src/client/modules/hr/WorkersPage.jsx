import Truncate from '../../platform/design/Truncate.jsx';
import { useSession } from '../core/api/index.js';
import ListReport from '../../platform/list/ListReport.jsx';
import { Link, navigateTo, usePageTitle } from '../core/pages/ui.jsx';
import PageHeader from '../../platform/design/PageHeader.jsx';
import { useT } from '../../platform/i18n/index.js';
import './hr-pages.css';

// Workers Register (HR, part 07.08): the List Report of contract workers: search, filters by contractor, trade, skill, induction, medical and status, saved views, totals and the export (masked: the ID shows its last four digits,
// the mobile number only to those who may see it). Each user sees the workers they registered or those deployed to sites their role reaches; HR and safety see all.
// P221: the list's search, sort, page, size and filters are in the address (a reload, a shared link or Back from a worker opens the same rows, and the export takes the same filters); Register worker
// only for those who may register; 44 px targets for the list's own controls and the links; the texts in en, hi and te.
export default function WorkersPage() {
  const t = useT('hr');
  usePageTitle(t('workers.workersRegister'));
  const session = useSession();
  const perms = session.data?.permissions ?? [];
  const canNew = perms.includes('hr.worker.create');
  return (
    <section aria-labelledby="wk-title" data-testid="workers" className="hr-cls hr-workspace">
      <PageHeader id="wk-title" srOnly title={t('workers.workersRegister')} />
      <ListReport listCode="hr.workers" endpoint="/hr/workers" title={t('workers.workersRegister')} session={session.data} address
        rowHref={(r) => `/labour/workers/worker?id=${r.id}`} onOpen={(r) => navigateTo(`/labour/workers/worker?id=${r.id}`)}
        cardFields={['name', 'workerCode', 'status', 'trade', 'contractor']} statusKey="status"
        newAction={canNew ? { label: t('workers.registerWorker'), onClick: () => navigateTo('/labour/workers/new') } : undefined}
        empty={{ title: t('workers.emptyTitle'), text: canNew ? t('workers.emptyCanNew') : t('workers.emptyReader') }} />
      <p className="small hr-links"><Link to="/labour/contractors"><Truncate text={t('workers.labourContractors')} /></Link>{perms.includes('hr.worker.print') && <> · <Link to="/labour/cards"><Truncate text={t('workers.printLabourIdCards')} /></Link></>} · <Link to="/labour/wages"><Truncate text={t('workers.wageRatesMinimumWages')} /></Link></p>
    </section>
  );
}
